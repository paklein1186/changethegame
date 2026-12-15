import type { JoinEntityType } from "@/lib/joinEntity";

/**
 * Jeton d'invitation porté par le lien : `?ref=invite.<jeton>`. og-share ne transmet que `ref` à la page, d'où ce
 * format (l'ancien `?ref=invite`, sans jeton, n'ouvre plus rien). La page le garde dans le navigateur le temps de
 * se connecter, puis join_entity le consomme.
 */
const PREFIX = "invite.";
const KEY = "pendingInvites";
const TTL_MS = 7 * 86_400_000;

type Stored = Record<string, { token: string; at: number }>;

/** Le jeton d'un paramètre `ref`, ou null. */
export function inviteTokenFromRef(ref: string | null | undefined): string | null {
  if (!ref || !ref.startsWith(PREFIX)) return null;
  const token = ref.slice(PREFIX.length).trim();
  return /^[0-9a-f]{32,128}$/i.test(token) ? token : null;
}

/** Valeur du paramètre `ref` d'un lien d'invitation. */
export const inviteRef = (token: string) => `${PREFIX}${token}`;

const entityKey = (type: JoinEntityType, id: string) => `${type}:${id}`;

function read(storage: Storage | undefined): Stored {
  try {
    const raw = storage?.getItem(KEY);
    const all = raw ? (JSON.parse(raw) as Stored) : {};
    const now = Date.now();
    return Object.fromEntries(Object.entries(all).filter(([, v]) => v && typeof v.token === "string" && now - v.at < TTL_MS));
  } catch {
    return {};
  }
}

function write(storage: Storage | undefined, value: Stored) {
  try {
    storage?.setItem(KEY, JSON.stringify(value));
  } catch {
    // Stockage indisponible (navigation privée) : le jeton reste valable dans l'adresse.
  }
}

const local = () => (typeof window === "undefined" ? undefined : window.localStorage);

export function rememberInvite(type: JoinEntityType, id: string, token: string, storage: Storage | undefined = local()) {
  write(storage, { ...read(storage), [entityKey(type, id)]: { token, at: Date.now() } });
}

export function pendingInvite(type: JoinEntityType, id: string, storage: Storage | undefined = local()): string | null {
  return read(storage)[entityKey(type, id)]?.token ?? null;
}

export function forgetInvite(type: JoinEntityType, id: string, storage: Storage | undefined = local()) {
  const all = read(storage);
  delete all[entityKey(type, id)];
  write(storage, all);
}
