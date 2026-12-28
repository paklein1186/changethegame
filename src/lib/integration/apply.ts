/**
 * Validation d'un dossier d'intégration : crée le porteur (guilde, organisation ou les deux, décision de PA du
 * 2026-12-12), son territoire, ses quêtes et leurs besoins, ses collectifs et lieux (des guildes), et relie les
 * acteurs extérieurs qui ont déjà une fiche, en attente de leur accord. Le tout avec les
 * mêmes écritures qu'une création à la main (useCreateGuild, QuestCreate), donc avec les règles d'accès de la
 * personne. Après chaque création, l'avancement est enregistré dans le brouillon : une reprise après une erreur
 * ne recrée rien. finish_integration garde ensuite la trace et supprime le brouillon.
 */
import { holdGuildForPi } from "@/lib/guildStewardship";
import type { SupabaseClient } from "@supabase/supabase-js";
import { autoFollowEntity } from "@/hooks/useFollow";
import { companyTypeFor, guildTypeFor, questNatureFor, questStatusFor, questText, type IntegrationDossier, type IntegrationProgress } from "./format";
import type { PageValues } from "./pageUpdate";
import { ACTOR_LINK_TYPE, holderHasCompany, holderHasGuild, type CompanyDecision, type Holder, type OrgDecision } from "./plan";

export interface QuestChoice {
  on: boolean;
  visible: boolean;
  /** Reprendre l'image publiée pour ce projet (cochée par la personne). */
  image?: boolean;
  title: string;
  description: string;
  needs: boolean[];
  /** Projet rattaché à une quête ou une guilde qui existe déjà, au lieu d'être créé. */
  link?: { kind: "quest" | "guild"; id: string; i_am_admin: boolean } | null;
  /** Une quête (mission à objectif), ou un collectif ou un lieu, créés comme guildes. Quête par défaut. */
  form?: "quete" | "collectif" | "lieu";
  /** L'objectif de la mission, proposé par l'assistant et complété ou corrigé par la personne. */
  objective?: string;
}

/** Un acteur extérieur : relié aux quêtes qu'il soutient s'il a une fiche, sinon sa fiche est créée sans gestionnaire. */
export interface ActorChoice {
  on: boolean;
  link: { entity_type: "GUILD" | "COMPANY"; id: string } | null;
  /** Index des projets du dossier qu'il soutient. */
  projects: number[];
  /** Sans fiche : l'id choisi pour la fiche à créer (le texte d'invitation y mène déjà). */
  newId?: string;
  /** « Ce n'est pas la même » : une fiche de même nom existe, mais c'est une autre structure. */
  distinct?: boolean;
}

export interface IntegrationSelection {
  presentation: boolean;
  /** Reprendre le logo publié par l'organisation (cochée par la personne). */
  logo?: boolean;
  /** Reprendre ses pages LinkedIn, Instagram et X. */
  socials?: boolean;
  /** Reprendre les thèmes proposés pour l'organisation et ses projets. */
  themes?: boolean;
  territory: boolean;
  quests: QuestChoice[];
  holder?: Holder;
  actors?: ActorChoice[];
  /** Champs à écrire sur la guilde ou l'organisation porteuse qui existent déjà et que la personne administre. */
  pageUpdates?: { guild?: PageValues; company?: PageValues };
}

export interface ApplyInput {
  client: SupabaseClient;
  userId: string;
  draftId: string;
  rawPayload: Record<string, unknown>;
  dossier: IntegrationDossier;
  progress: IntegrationProgress;
  /** La guilde porteuse ; ignorée quand le porteur est une organisation seule. */
  decision: Extract<OrgDecision, { kind: "create" } | { kind: "link" }>;
  /** L'organisation porteuse ; ignorée quand le porteur est une guilde seule. */
  company?: Extract<CompanyDecision, { kind: "create" } | { kind: "link" }>;
  territoryId: string | null;
  selection: IntegrationSelection;
  /** Admins de la plateforme : les guildes créées par ce dossier sont tenues pour Pi (fiches à reprendre, PA 28/12). */
  holdForPi?: boolean;
  onStep?: (done: number, total: number) => void;
}

/** Nombre d'écritures à faire, pour la barre d'avancement. */
export function countSteps(selection: IntegrationSelection, withTerritory: boolean): number {
  const holder = selection.holder ?? "guilde";
  const holders = (holderHasGuild(holder) ? 1 : 0) + (holderHasCompany(holder) ? 1 : 0) + (holder === "les_deux" ? 1 : 0);
  const quests = selection.quests.reduce((n, q) => n + (q.on ? 1 + (addsNeeds(q) ? q.needs.filter(Boolean).length : 0) : 0), 0);
  // Un acteur coché sans fiche : sa fiche, puis ses liens (ses quêtes, ou à défaut la guilde porteuse).
  const actors = (selection.actors ?? []).reduce((n, a) => n + (a.on ? (a.link ? 0 : 1) + actorTargets(selection, a).length + (actorJoinsGuild(selection, a) ? 1 : 0) : 0), 0);
  return holders + pageUpdateSteps(selection) + (withTerritory ? 1 : 0) + quests + actors;
}

const hasFields = (values?: PageValues) => !!values && Object.keys(values).length > 0;

/** Une écriture par fiche existante à mettre à jour. */
function pageUpdateSteps(selection: IntegrationSelection): number {
  const holder = selection.holder ?? "guilde";
  return (holderHasGuild(holder) && hasFields(selection.pageUpdates?.guild) ? 1 : 0)
    + (holderHasCompany(holder) && hasFields(selection.pageUpdates?.company) ? 1 : 0);
}

/** Les quêtes auxquelles un acteur est relié : créées ici (une quête sans guilde ne reçoit pas de lien), ou existantes que la personne administre. */
export function actorTargets(selection: IntegrationSelection, actor: ActorChoice): number[] {
  const withGuild = holderHasGuild(selection.holder ?? "guilde");
  return actor.projects.filter((qi) => {
    const q = selection.quests[qi];
    if (!q?.on || (q.form ?? "quete") !== "quete") return false;
    return q.link ? q.link.kind === "quest" && q.link.i_am_admin : withGuild;
  });
}

/** Un acteur qu'aucune quête retenue ne nomme rejoint le réseau de la guilde porteuse, comme partenaire. */
export function actorJoinsGuild(selection: IntegrationSelection, actor: ActorChoice): boolean {
  return actor.on && holderHasGuild(selection.holder ?? "guilde") && actorTargets(selection, actor).length === 0;
}

/** Les besoins vont dans une quête créée, ou dans une quête existante que la personne administre ; jamais ailleurs. */
export function addsNeeds(q: QuestChoice): boolean {
  if ((q.form ?? "quete") !== "quete" && !q.link) return false;
  return !q.link || (q.link.kind === "quest" && q.link.i_am_admin);
}

/** La guilde d'une quête, dans l'ordre de quest_primary_guild : sa guilde, sinon sa première guilde hôte, sinon son propriétaire. */
async function questGuildId(client: SupabaseClient, questId: string): Promise<string | null> {
  const { data: q } = await client.from("quests").select("guild_id, owner_type, owner_id").eq("id", questId).maybeSingle();
  const quest = q as { guild_id: string | null; owner_type: string | null; owner_id: string | null } | null;
  if (quest?.guild_id) return quest.guild_id;
  const { data: hosts } = await client.from("quest_hosts").select("entity_id").eq("quest_id", questId)
    .ilike("entity_type", "guild").order("created_at").limit(1);
  const host = (hosts as { entity_id: string }[] | null)?.[0]?.entity_id;
  if (host) return host;
  return quest?.owner_type?.toUpperCase() === "GUILD" ? quest.owner_id : null;
}

export async function applyIntegration(input: ApplyInput): Promise<{ guildId: string | null; companyId: string | null; recordId: string; questIds: string[]; heldFailed: string[] }> {
  const { client, userId, draftId, dossier, decision, selection } = input;
  // La reprise part de ce que la base a enregistré, jamais de la copie gardée par la page : après un échec, la page
  // repassait l'ancienne progression, et chaque nouveau clic recréait l'organisation et son lien (makesense en trois
  // exemplaires, 2026-12-13).
  const { data: stored } = await client.from("integration_drafts" as any).select("payload").eq("id", draftId).maybeSingle();
  const basePayload = ((stored as { payload?: Record<string, unknown> } | null)?.payload ?? input.rawPayload) as Record<string, unknown>;
  const savedProgress = (basePayload?._progress && typeof basePayload._progress === "object" ? basePayload._progress : {}) as IntegrationProgress;
  const progress: IntegrationProgress = { quests: {}, needs: {}, ...input.progress, ...savedProgress };
  progress.quests = { ...(progress.quests ?? {}) };
  progress.needs = { ...(progress.needs ?? {}) };
  progress.links = { ...(progress.links ?? {}) };
  progress.guilds = { ...(progress.guilds ?? {}) };
  progress.actor_links = { ...(progress.actor_links ?? {}) };
  progress.actor_companies = { ...(progress.actor_companies ?? {}) };
  const holder = selection.holder ?? "guilde";
  const hasGuild = holderHasGuild(holder);
  const hasCompany = holderHasCompany(holder);
  const withTerritory = selection.territory && !!input.territoryId;
  const total = countSteps(selection, withTerritory);
  let done = 0;
  const step = async () => {
    done += 1;
    input.onStep?.(done, total);
    const { error } = await client.from("integration_drafts" as any)
      .update({ payload: { ...basePayload, _progress: progress }, updated_at: new Date().toISOString() })
      .eq("id", draftId);
    if (error) throw error;
  };

  // Thèmes du catalogue (topics) : les slugs inconnus sont ignorés. Une erreur ici ne bloque pas la validation.
  const themeIds = new Map<string, string>();
  if (selection.themes) {
    const slugs = [...new Set([...(dossier.organisation.thematiques ?? []), ...dossier.quetes.flatMap((q) => q.thematiques ?? [])])];
    if (slugs.length) {
      const { data } = await client.from("topics").select("id, slug").in("slug", slugs).eq("is_deleted", false);
      for (const row of (data ?? []) as { id: string; slug: string }[]) themeIds.set(row.slug, row.id);
    }
  }
  const idsOf = (slugs: string[] = []) => [...new Set(slugs.map((s) => themeIds.get(s)).filter((id): id is string => !!id))];

  const org = dossier.organisation;
  // 1. La guilde porteuse
  let guildId: string | null = !hasGuild ? null : decision.kind === "link" ? decision.guild.id : progress.guild_id ?? null;
  if (hasGuild && !guildId) {
    const { data: guild, error } = await client.from("guilds").insert({
      name: org.nom,
      description: selection.presentation ? org.presentation?.texte ?? null : null,
      logo_url: selection.logo ? org.logo?.url ?? null : null,
      linkedin_url: selection.socials ? org.reseaux?.linkedin ?? null : null,
      instagram_url: selection.socials ? org.reseaux?.instagram ?? null : null,
      twitter_url: selection.socials ? org.reseaux?.x ?? null : null,
      website_url: org.site ?? null,
      type: guildTypeFor(org.type),
      is_draft: false,
      is_approved: false,
      created_by_user_id: userId,
    } as any).select("id").single();
    if (error) throw error;
    guildId = (guild as { id: string }).id;
    const { error: memErr } = await client.from("guild_members").insert({ guild_id: guildId, user_id: userId, role: "ADMIN" } as any);
    if (memErr) throw memErr;
    // Tenue pour Pi : ni suivi ni $CTG de création (le passage à Pi se fait à la fin, voir plus bas).
    if (!input.holdForPi) await autoFollowEntity(userId, "GUILD", guildId);
    const guildThemes = idsOf(org.thematiques);
    if (guildThemes.length) await client.from("guild_topics").insert(guildThemes.map((topic_id) => ({ guild_id: guildId!, topic_id })));
    if (!input.holdForPi) client.rpc("emit_ctg_for_contribution", {
      p_user_id: userId, p_contribution_type: "guild_created", p_related_entity_id: guildId, p_related_entity_type: "guild",
    } as any).then(() => {});
  }
  if (hasGuild) {
    progress.guild_id = guildId!;
    await step();
  }
  // 1 a. La guilde existait déjà : les champs du dossier que la personne a cochés. RLS refuse sans erreur une
  //      écriture qu'elle n'autorise pas : la ligne relue le prouve.
  const guildPatch = selection.pageUpdates?.guild;
  if (hasGuild && decision.kind === "link" && hasFields(guildPatch) && !progress.guild_updated) {
    const { data, error } = await client.from("guilds").update(guildPatch as any).eq("id", guildId!).select("id");
    if (error) throw error;
    if (!data?.length) throw new Error("La fiche de la guilde n'a pas été mise à jour");
    progress.guild_updated = Object.keys(guildPatch!);
    await step();
  }

  // 1 bis. L'organisation porteuse : une banque, une fondation, une collectivité, une entreprise…
  let companyId: string | null = !hasCompany ? null : input.company?.kind === "link" ? input.company.company.id : progress.company_id ?? null;
  if (hasCompany && !companyId) {
    const { data: company, error } = await client.from("companies").insert({
      name: org.nom,
      description: selection.presentation ? org.presentation?.texte ?? null : null,
      logo_url: selection.logo ? org.logo?.url ?? null : null,
      linkedin_url: selection.socials ? org.reseaux?.linkedin ?? null : null,
      instagram_url: selection.socials ? org.reseaux?.instagram ?? null : null,
      twitter_url: selection.socials ? org.reseaux?.x ?? null : null,
      website_url: org.site ?? null,
      contact_user_id: userId,
      org_type: companyTypeFor(org.type),
    } as any).select("id").single();
    if (error) throw error;
    companyId = (company as { id: string }).id;
    const { error: memErr } = await client.from("company_members").insert({ company_id: companyId, user_id: userId, role: "owner" } as any);
    if (memErr) throw memErr;
    const companyThemes = idsOf(org.thematiques);
    if (companyThemes.length) await client.from("company_topics" as any).insert(companyThemes.map((topic_id) => ({ company_id: companyId!, topic_id })) as any);
  }
  if (hasCompany) {
    progress.company_id = companyId!;
    await step();
  }
  const companyPatch = selection.pageUpdates?.company;
  if (hasCompany && input.company?.kind === "link" && hasFields(companyPatch) && !progress.company_updated) {
    const { data, error } = await client.from("companies").update(companyPatch as any).eq("id", companyId!).select("id");
    if (error) throw error;
    if (!data?.length) throw new Error("La fiche de l'organisation n'a pas été mise à jour");
    progress.company_updated = Object.keys(companyPatch!);
    await step();
  }

  // 1 ter. « Les deux » : l'organisation devient la structure porteuse de la guilde de sa communauté (pas un membre).
  if (holder === "les_deux" && !progress.holder_link) {
    const { data: status, error } = await client.rpc("request_guild_link" as any, { p_guild_id: guildId, p_entity_type: "COMPANY", p_entity_id: companyId, p_link_type: "holder" } as any);
    if (error) throw error;
    progress.holder_link = String(status);
    await step();
  }
  // Ce qui porte les quêtes : la guilde quand il y en a une, sinon l'organisation.
  const host = hasGuild ? { type: "GUILD", id: guildId! } : { type: "COMPANY", id: companyId! };

  // 2. Son territoire
  if (withTerritory && !progress.territory_linked) {
    if (hasGuild) {
      const { data: linked } = await client.from("guild_territories").select("id")
        .eq("guild_id", guildId!).eq("territory_id", input.territoryId!).limit(1);
      if (!linked?.length) {
        const { error } = await client.from("guild_territories").insert({ guild_id: guildId!, territory_id: input.territoryId!, is_primary: decision.kind === "create" });
        if (error) throw error;
      }
    }
    if (hasCompany) {
      const { data: linked } = await client.from("company_territories" as any).select("id")
        .eq("company_id", companyId!).eq("territory_id", input.territoryId!).limit(1);
      if (!(linked as unknown[] | null)?.length) {
        const { error } = await client.from("company_territories" as any).insert({ company_id: companyId!, territory_id: input.territoryId! } as any);
        if (error) throw error;
      }
    }
    progress.territory_linked = true;
    await step();
  }

  // 3. Les quêtes et leurs besoins
  for (const [qi, choice] of selection.quests.entries()) {
    if (!choice.on) continue;
    const source = dossier.quetes[qi];
    let questId = progress.quests[String(qi)];
    if (choice.link && !questId) {
      // Rattacher : la guilde du dossier devient partenaire de la quête, ou membre du réseau de la guilde.
      // Directement si la personne administre les deux côtés, sinon les responsables de l'autre côté décident.
      const link = choice.link;
      if (!progress.links[String(qi)]) {
        // Une quête qui appartient déjà à la guilde porteuse n'a pas besoin de lien : la guilde ne peut pas être
        // partenaire de sa propre quête (guild_entity_links_check, Trois-Tiers le 2026-12-13).
        const own = link.kind === "quest" && host.type === "GUILD" && (await questGuildId(client, link.id)) === host.id;
        let status: unknown = "own";
        if (!own) {
          const { data, error } = link.kind === "quest"
            ? await client.rpc("request_quest_link" as any, { p_quest_id: link.id, p_entity_type: host.type, p_entity_id: host.id, p_link_type: "partner" } as any)
            : await client.rpc("request_guild_link" as any, { p_guild_id: link.id, p_entity_type: host.type, p_entity_id: host.id, p_link_type: "member" } as any);
          if (error) throw error;
          status = data;
        }
        progress.links[String(qi)] = `${link.kind}:${link.id}:${String(status)}`;
        await step();
      }
      if (!addsNeeds(choice)) continue;
      questId = link.id;
    }
    if (!questId && !choice.link && (choice.form ?? "quete") !== "quete") {
      // Un collectif ou un lieu n'est pas une quête : il devient une guilde, reliée au réseau de la guilde porteuse.
      if (!progress.guilds[String(qi)]) {
        const place = choice.form === "lieu";
        const { data: g, error } = await client.from("guilds").insert({
          name: choice.title.trim() || source.titre,
          description: choice.description.trim() || null,
          logo_url: null,
          type: place ? "GUILD" : "COLLECTIVE",
          is_physical_place: place,
          is_draft: false,
          is_approved: false,
          created_by_user_id: userId,
        } as any).select("id").single();
        if (error) throw error;
        const newId = (g as { id: string }).id;
        const { error: memErr } = await client.from("guild_members").insert({ guild_id: newId, user_id: userId, role: "ADMIN" } as any);
        if (memErr) throw memErr;
        if (!input.holdForPi) await autoFollowEntity(userId, "GUILD", newId);
        if (withTerritory) await client.from("guild_territories").insert({ guild_id: newId, territory_id: input.territoryId!, is_primary: true });
        if (hasGuild) {
          const { error: linkErr } = await client.rpc("request_guild_link" as any, { p_guild_id: guildId, p_entity_type: "GUILD", p_entity_id: newId, p_link_type: place ? "network_place" : "member" } as any);
          if (linkErr) throw linkErr;
        }
        progress.guilds[String(qi)] = newId;
        await step();
      }
      continue;
    }
    if (!questId) {
      const { data: quest, error } = await client.from("quests").insert({
        title: choice.title.trim() || source.titre,
        description: questText({ objectif: choice.objective ?? source.objectif, echeance: source.echeance }, choice.description) || null,
        status: questStatusFor(source.statut),
        monetization_type: "FREE",
        reward_xp: 100,
        is_featured: false,
        created_by_user_id: userId,
        guild_id: guildId,
        company_id: hasGuild ? null : companyId,
        is_draft: !choice.visible,
        cover_image_url: choice.image ? source.image?.url ?? null : null,
        quest_nature: questNatureFor(source.nature),
        payout_user_id: userId,
        price_currency: "EUR",
      } as any).select("id").single();
      if (error) throw error;
      questId = (quest as { id: string }).id;
      if (withTerritory) await client.from("quest_territories").insert({ quest_id: questId, territory_id: input.territoryId! });
      await client.from("quest_hosts").insert({ quest_id: questId, entity_type: host.type, entity_id: host.id, role: "PRIMARY", created_by_user_id: userId } as any);
      await client.from("quest_affiliations" as any).insert({ quest_id: questId, entity_type: host.type, entity_id: host.id, created_by_user_id: userId } as any);
      if (holder === "les_deux") {
        // L'organisation porte la quête avec la guilde de sa communauté.
        await client.from("quest_hosts").insert({ quest_id: questId, entity_type: "COMPANY", entity_id: companyId, role: "CO_HOST", created_by_user_id: userId } as any);
        await client.from("quest_affiliations" as any).insert({ quest_id: questId, entity_type: "COMPANY", entity_id: companyId, created_by_user_id: userId } as any);
      }
      const questThemes = idsOf(source.thematiques);
      if (questThemes.length) await client.from("quest_topics").insert(questThemes.map((topic_id) => ({ quest_id: questId!, topic_id })));
      progress.quests[String(qi)] = questId;
      await step();
    }
    for (const [ni, keep] of choice.needs.entries()) {
      const key = `${qi}.${ni}`;
      if (!keep || progress.needs[key]) continue;
      const need = source.besoins[ni];
      const { data: row, error } = await client.from("quest_needs" as any).insert({
        quest_id: questId,
        title: need.titre,
        description: need.description ?? null,
        category: need.categorie,
        status: "OPEN",
        created_by_user_id: userId,
      } as any).select("id").single();
      if (error) throw error;
      progress.needs[key] = (row as unknown as { id: string }).id;
      await step();
    }
  }

  // 4. Les acteurs extérieurs cochés : reliés aux quêtes qu'ils soutiennent, en attente de leur accord (sauf si la
  //    personne les administre aussi). Celui qui n'a pas de fiche en reçoit une, sans gestionnaire : la structure
  //    demande à la gérer, un admin de la plateforme décide (PA, 2026-12-13) ; ses liens attendent qu'elle la gère.
  for (const [ai, actor] of (selection.actors ?? []).entries()) {
    if (!actor.on) continue;
    let link = actor.link;
    if (!link) {
      let companyId = progress.actor_companies[String(ai)];
      if (!companyId) {
        const a = dossier.acteurs[ai];
        const { data, error } = await client.rpc("create_actor_company" as any, {
          p_draft: draftId, p_name: a?.nom ?? "", p_website: a?.site ?? null, p_guild: guildId, p_id: actor.newId ?? null,
          ...(actor.distinct ? { p_distinct: true } : {}),
        } as any);
        if (error) throw error;
        companyId = String(data);
        progress.actor_companies[String(ai)] = companyId;
        await step();
      }
      link = { entity_type: "COMPANY", id: companyId };
    }
    const role = ACTOR_LINK_TYPE[dossier.acteurs[ai]?.role ?? "partenaire"] ?? "partner";
    const targets = actorTargets(selection, actor);
    // Aucune quête ne le nomme : partenaire de la guilde porteuse, pour qu'il paraisse dans son réseau (PA, 2026-12-15).
    // La base refuse ('skipped') une structure qui a des gestionnaires : elle n'est jamais déclarée sans son accord.
    if (actorJoinsGuild(selection, actor) && guildId && !progress.actor_links[`${ai}.guild`]) {
      const { data: status, error } = await client.rpc("link_dossier_actor" as any, { p_guild_id: guildId, p_entity_type: link.entity_type, p_entity_id: link.id } as any);
      if (error) throw error;
      progress.actor_links[`${ai}.guild`] = String(status);
      await step();
    }
    for (const qi of targets) {
      const key = `${ai}.${qi}`;
      const questId = progress.quests[String(qi)] ?? selection.quests[qi]?.link?.id;
      if (progress.actor_links[key] || !questId) continue;
      const { data: status, error } = await client.rpc("request_quest_link" as any, { p_quest_id: questId, p_entity_type: link.entity_type, p_entity_id: link.id, p_link_type: role } as any);
      if (error) throw error;
      progress.actor_links[key] = String(status);
      await step();
    }
  }

  // 5. La trace : ids créés et leurs sources, jamais le contenu du dossier
  const created = {
    guild: guildId ? { id: guildId, created: decision.kind === "create", updated: progress.guild_updated ?? [] } : null,
    company: companyId ? { id: companyId, created: input.company?.kind !== "link", updated: progress.company_updated ?? [] } : null,
    holder,
    project_guilds: Object.entries(progress.guilds).map(([qi, id]) => ({ id, form: selection.quests[Number(qi)]?.form ?? null, source: dossier.quetes[Number(qi)]?.source ?? null })),
    actors: (selection.actors ?? []).map((a, ai) => ({
      name: dossier.acteurs[ai]?.nom ?? null,
      role: dossier.acteurs[ai]?.role ?? null,
      linked: a.on && a.link ? { entity_type: a.link.entity_type, id: a.link.id } : null,
      created: a.on && !a.link ? progress.actor_companies?.[String(ai)] ?? null : null,
    })).filter((a) => a.linked || a.created),
    territory_id: withTerritory ? input.territoryId : null,
    quests: Object.entries(progress.quests).map(([qi, id]) => ({ id, source: dossier.quetes[Number(qi)]?.source ?? null })),
    linked: Object.entries(progress.links).map(([qi, value]) => {
      const [kind, id, status] = value.split(":");
      return { kind, id, status, source: dossier.quetes[Number(qi)]?.source ?? null };
    }),
    needs: Object.entries(progress.needs).map(([key, id]) => {
      const [qi, ni] = key.split(".").map(Number);
      return { id, source: dossier.quetes[qi]?.besoins[ni]?.source ?? null };
    }),
    missing: dossier.manquant,
  };
  const { data: recordId, error } = hasGuild
    ? await client.rpc("finish_integration" as any, { p_draft_id: draftId, p_guild_id: guildId, p_created: created } as any)
    : await client.rpc("finish_integration_org" as any, { p_draft_id: draftId, p_company_id: companyId, p_created: created } as any);
  if (error) throw error;
  // Les quêtes créées ou reliées : ce que la veille de l'assistant suivra, si la personne la prépare.
  const questIds = [...created.quests.map((q) => q.id), ...created.linked.filter((l) => l.kind === "quest").map((l) => l.id)];
  // Fiches à reprendre : chaque guilde créée par ce dossier passe à Pi, une fois tout écrit (sans effet si déjà fait,
  // donc aussi à la reprise d'un dossier interrompu). Une guilde déjà là (rattachée) ne change pas.
  const heldFailed: string[] = [];
  if (input.holdForPi) {
    const created = [...(decision.kind === "create" && guildId ? [guildId] : []), ...Object.values(progress.guilds ?? {})];
    for (const id of [...new Set(created)]) {
      const failure = await holdGuildForPi(client as any, id);
      if (failure) heldFailed.push(failure);
    }
  }
  return { guildId, companyId, recordId: recordId as unknown as string, questIds, heldFailed };
}
