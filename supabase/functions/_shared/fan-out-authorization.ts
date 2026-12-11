// Qui peut prévenir les abonnés et les membres d'une entité (notify-fan-out).
//
// La fonction écrit avec la clé de service : sans ce contrôle, n'importe quel
// compte envoyait le texte et le lien de son choix à tous les abonnés et membres
// de n'importe quelle guilde ou organisation. On exige donc que l'appelant puisse
// parler au nom de l'entité :
//   - formation publiée : la formation du lien existe, est publiée, appartient à
//     l'appelant et à l'entité prévenue (sa guilde, son organisation ou lui-même) ;
//   - GUILD : admin de la guilde, ou auteur de l'objet annoncé (événement, décision, réunion) ;
//   - QUEST : admin de la quête, ou auteur de la réunion annoncée ;
//   - COMPANY : admin de l'organisation ;
//   - USER : la personne elle-même.
// Un objet annoncé par son auteur doit être récent et ne pas avoir déjà été
// annoncé, pour qu'une seule création n'ouvre pas un canal de diffusion.
// Le lien reste un chemin interne qui mène à l'entité ou à l'objet : jamais une adresse extérieure.

type Db = {
  rpc: (fn: string, args: Record<string, unknown>) => PromiseLike<{ data: unknown; error: unknown }>;
  from: (table: string) => any;
};

export type FanOutRequest = {
  entityType: unknown;
  entityId: unknown;
  notifType: unknown;
  title: unknown;
  notifBody: unknown;
  deepLinkUrl: unknown;
  /** `data` de la notification (clé de traduction `i18n`…) : un objet borné, ou rien. */
  data?: unknown;
};

export type FanOutDecision =
  | { ok: true; via: "admin" | "self" | "author" | "course" }
  | { ok: false; status: 400 | 403 | 409; reason: string };

const COURSE_TYPES = ["FOLLOWED_ENTITY_NEW_COURSE", "FOLLOWED_USER_NEW_COURSE"];

/** Types de notification que la diffusion accepte : ceux qu'émettent les écrans. */
export const FAN_OUT_TYPES = [
  "FOLLOWED_ENTITY_NEW_EVENT",
  "FOLLOWED_ENTITY_NEW_SERVICE",
  "FOLLOWED_ENTITY_NEW_MEMBER",
  "FOLLOWED_ENTITY_UPDATE",
  "ENTITY_NEW_DECISION",
  "ENTITY_NEW_RITUAL",
  ...COURSE_TYPES,
];

/** Un objet créé il y a plus longtemps ne justifie plus une annonce par son auteur. */
export const AUTHOR_WINDOW_MINUTES = 15;

const UUID_SRC = "[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}";
const UUID = new RegExp(`^${UUID_SRC}$`, "i");
const COURSE_LINK = new RegExp(`^/courses/(${UUID_SRC})$`, "i");
const ENTITY_PATH: Record<string, string> = { GUILD: "guilds", COMPANY: "companies", QUEST: "quests" };

/** Chemin interne (« /… »), sans « // », barre oblique inverse ni caractère de contrôle. */
export function isInternalPath(url: unknown): url is string {
  return typeof url === "string" && url.length <= 500 && /^\/(?![/\\])/.test(url) &&
    !/[\\\u0000-\u001f\u007f]/.test(url);
}

/** Le lien mène à la page de l'entité elle-même (ou à une de ses sous-pages). */
export function linksToEntity(url: string, entityType: string, entityId: string): boolean {
  const base = ENTITY_PATH[entityType];
  if (!base) return true;
  const prefix = `/${base}/${entityId}`;
  if (!url.startsWith(prefix)) return false;
  const next = url.charAt(prefix.length);
  return next === "" || next === "/" || next === "?" || next === "#";
}

const refuse = (status: 400 | 403 | 409, reason: string): FanOutDecision => ({ ok: false, status, reason });

function fail(what: string, error: unknown): never {
  throw new Error(`${what}: ${(error as { message?: string })?.message ?? error}`);
}

async function isTrue(db: Db, fn: string, args: Record<string, unknown>): Promise<boolean> {
  const { data, error } = await db.rpc(fn, args);
  if (error) fail(fn, error);
  return data === true;
}

/** Une notification de ce type a-t-elle déjà été envoyée pour l'entité (depuis `since`, vers `link`) ? */
async function alreadySent(db: Db, entityType: string, entityId: string, notifType: string,
  opts: { since?: string; link?: string }): Promise<boolean> {
  let q = db.from("notifications").select("id")
    .eq("related_entity_id", entityId).eq("type", notifType).eq("related_entity_type", entityType);
  if (opts.since) q = q.gt("created_at", opts.since);
  if (opts.link) q = q.eq("deep_link_url", opts.link);
  const { data, error } = await q.limit(1).maybeSingle();
  if (error) fail("previous notifications", error);
  return !!data;
}

/** Formation publiée : celle du lien, publiée, à l'appelant et à l'entité prévenue. */
async function authorizeCourse(db: Db, callerId: string, entityType: string, entityId: string,
  notifType: string, link: string): Promise<FanOutDecision> {
  const m = COURSE_LINK.exec(link);
  if (!m) return refuse(400, "a course notification links to the course");
  if (notifType === "FOLLOWED_USER_NEW_COURSE" ? entityType !== "USER" : entityType === "USER" || entityType === "QUEST") {
    return refuse(400, "notification type does not match the entity");
  }
  const { data: course, error } = await db.from("courses")
    .select("id, owner_user_id, owner_guild_id, owner_company_id, is_published")
    .eq("id", m[1]).maybeSingle();
  if (error) fail("course", error);
  if (!course || course.owner_user_id !== callerId || course.is_published !== true) {
    return refuse(403, "the course must exist, be published and belong to the caller");
  }
  const owner = entityType === "GUILD" ? course.owner_guild_id
    : entityType === "COMPANY" ? course.owner_company_id
    : (course.owner_guild_id || course.owner_company_id) ? null : callerId;
  if (owner !== entityId) return refuse(403, "the course does not belong to this entity");
  if (await alreadySent(db, entityType, entityId, notifType, { link })) return refuse(409, "already announced");
  return { ok: true, via: "course" };
}

/** Objet récent créé par l'appelant dans l'entité, pour les types qui en annoncent un. */
function authoredObjectQuery(db: Db, entityType: string, entityId: string, notifType: string, callerId: string) {
  if (notifType === "FOLLOWED_ENTITY_NEW_EVENT" && entityType === "GUILD") {
    return db.from("guild_events").select("id, created_at")
      .eq("guild_id", entityId).eq("created_by_user_id", callerId);
  }
  if (notifType === "ENTITY_NEW_DECISION" && entityType === "GUILD") {
    return db.from("decision_polls").select("id, created_at")
      .eq("entity_type", entityType).eq("entity_id", entityId).eq("created_by", callerId).eq("status", "OPEN");
  }
  if (notifType === "ENTITY_NEW_RITUAL" && (entityType === "GUILD" || entityType === "QUEST")) {
    return db.from("rituals").select("id, created_at")
      .eq(entityType === "GUILD" ? "guild_id" : "quest_id", entityId).eq("created_by_user_id", callerId);
  }
  return null;
}

export async function authorizeFanOut(
  db: Db,
  callerId: string,
  req: FanOutRequest,
  now: Date = new Date(),
): Promise<FanOutDecision> {
  const { entityType, entityId, notifType, title, notifBody, deepLinkUrl, data } = req;
  if (typeof entityType !== "string" || !["GUILD", "COMPANY", "QUEST", "USER"].includes(entityType)) {
    return refuse(400, "unsupported entity type");
  }
  if (typeof entityId !== "string" || !UUID.test(entityId)) return refuse(400, "invalid entity id");
  if (typeof notifType !== "string" || !FAN_OUT_TYPES.includes(notifType)) {
    return refuse(400, "unsupported notification type");
  }
  if (typeof title !== "string" || !title.trim() || title.length > 300) return refuse(400, "invalid title");
  if (notifBody != null && (typeof notifBody !== "string" || notifBody.length > 1000)) return refuse(400, "invalid body");
  if (!isInternalPath(deepLinkUrl)) return refuse(400, "link must be an internal path");
  if (data != null && (typeof data !== "object" || Array.isArray(data) || JSON.stringify(data).length > 8000)) {
    return refuse(400, "invalid data");
  }

  if (COURSE_TYPES.includes(notifType)) {
    return await authorizeCourse(db, callerId, entityType, entityId, notifType, deepLinkUrl);
  }
  if (!linksToEntity(deepLinkUrl, entityType, entityId)) return refuse(400, "link must stay on the entity's page");

  if (entityType === "USER") {
    return entityId === callerId ? { ok: true, via: "self" } : refuse(403, "only the person themself");
  }
  if (entityType === "COMPANY") {
    return await isTrue(db, "is_company_admin", { _company_id: entityId, _user_id: callerId })
      ? { ok: true, via: "admin" }
      : refuse(403, "organisation admins only");
  }
  const admin = entityType === "GUILD"
    ? await isTrue(db, "is_guild_admin", { _guild_id: entityId, _user_id: callerId })
    : await isTrue(db, "is_quest_admin", { _quest_id: entityId, _user_id: callerId });
  if (admin) return { ok: true, via: "admin" };

  // Pas admin : il faut l'objet annoncé, créé par l'appelant il y a peu.
  const q = authoredObjectQuery(db, entityType, entityId, notifType, callerId);
  if (!q) return refuse(403, "admins only for this notification");
  const since = new Date(now.getTime() - AUTHOR_WINDOW_MINUTES * 60_000).toISOString();
  const { data: obj, error } = await q.gt("created_at", since).order("created_at", { ascending: false })
    .limit(1).maybeSingle();
  if (error) fail("authored object", error);
  if (!obj) return refuse(403, "no recent object created by the caller in this entity");

  // Une seule annonce par objet : rien de ce type pour l'entité depuis sa création.
  if (await alreadySent(db, entityType, entityId, notifType, { since: obj.created_at })) {
    return refuse(409, "already announced");
  }
  return { ok: true, via: "author" };
}
