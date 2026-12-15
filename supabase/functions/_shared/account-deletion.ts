/**
 * Suppression d'un compte (décisions de PA du 2026-12-15), partagée par delete-my-account (la personne) et
 * admin-delete-user (un admin de la plateforme) :
 *   1. account_deletion_blockers : s'il reste quelque chose à régler, rien n'est fait (409 et la liste) ;
 *   2. perform_account_deletion (clé de service) efface ce qui décrit la personne et garde sans elle ce dont les
 *      autres dépendent, en une transaction, et relit elle-même les blocages ;
 *   3. la photo de profil est retirée du stockage, puis auth.admin.deleteUser efface le compte de connexion.
 * Si l'étape 3 échoue, la réponse le dit (code « auth_delete_failed ») et recommencer est sans effet de bord :
 * l'étape 2 ne trouve plus rien à effacer.
 *
 * Sans dépendance Deno : testé par src/lib/__tests__/accountDeletionServer.test.ts. Les fonctions fournissent le
 * client (clé de service).
 */

export interface AccountDeletionBlocker {
  kind: string;
  entity_type: string | null;
  entity_id: string | null;
  label: string | null;
}

interface DbError {
  message?: string;
}

/** Le minimum dont on a besoin d'un client Supabase avec la clé de service. */
export interface AccountDeletionDb {
  rpc(fn: string, args: Record<string, unknown>): PromiseLike<{ data: unknown; error: DbError | null }>;
  auth: { admin: { deleteUser(id: string): PromiseLike<{ error: DbError | null }> } };
  storage: { from(bucket: string): { remove(paths: string[]): PromiseLike<{ error: DbError | null }> } };
}

export interface AccountDeletionResult {
  status: number;
  body: Record<string, unknown>;
}

/** Le bucket où ImageUpload range les images, chacune sous le dossier de la personne qui l'a envoyée. */
export const IMAGE_BUCKET = "entity-images";

/**
 * Le chemin dans le stockage d'une photo de profil envoyée par la personne elle-même (`<son id>/…` dans
 * entity-images), ou null : une adresse extérieure (Google, LinkedIn) ou le fichier de quelqu'un d'autre ne se
 * retire pas.
 */
export function ownAvatarPath(avatarUrl: unknown, userId: string): string | null {
  if (typeof avatarUrl !== "string" || !avatarUrl) return null;
  let path: string;
  try {
    path = decodeURIComponent(new URL(avatarUrl).pathname);
  } catch {
    return null;
  }
  const marker = `/storage/v1/object/public/${IMAGE_BUCKET}/`;
  const at = path.indexOf(marker);
  if (at < 0) return null;
  const inBucket = path.slice(at + marker.length);
  if (!inBucket.startsWith(`${userId}/`) || inBucket.includes("..")) return null;
  return inBucket;
}

function blockersOf(data: unknown): AccountDeletionBlocker[] {
  return Array.isArray(data) ? (data as AccountDeletionBlocker[]) : [];
}

export async function deleteAccount(
  db: AccountDeletionDb,
  userId: string,
  log: (step: string, details?: unknown) => void = () => {},
): Promise<AccountDeletionResult> {
  const { data: found, error: readError } = await db.rpc("account_deletion_blockers", { p_user: userId });
  if (readError) {
    log("blockers failed", { userId, error: readError.message });
    return { status: 500, body: { error: readError.message ?? "blockers failed", code: "blockers_failed" } };
  }
  const blockers = blockersOf(found);
  if (blockers.length > 0) {
    return { status: 409, body: { error: "Account deletion is blocked", code: "blocked", blockers } };
  }

  const { data: done, error: deleteError } = await db.rpc("perform_account_deletion", { p_user: userId });
  if (deleteError) {
    log("perform_account_deletion failed", { userId, error: deleteError.message });
    return { status: 500, body: { error: deleteError.message ?? "deletion failed", code: "deletion_failed" } };
  }
  const outcome = (done ?? {}) as { status?: string; blockers?: unknown; avatar_url?: unknown; counts?: unknown };
  if (outcome.status === "blocked") {
    return { status: 409, body: { error: "Account deletion is blocked", code: "blocked", blockers: blockersOf(outcome.blockers) } };
  }
  log("data deleted", { userId, counts: outcome.counts });

  const avatar = ownAvatarPath(outcome.avatar_url, userId);
  if (avatar) {
    const { error } = await db.storage.from(IMAGE_BUCKET).remove([avatar]);
    if (error) log("avatar removal failed", { userId, error: error.message });
  }

  const { error: authError } = await db.auth.admin.deleteUser(userId);
  if (authError && !/not.?found/i.test(authError.message ?? "")) {
    log("auth deleteUser failed after data deletion", { userId, error: authError.message });
    return {
      status: 500,
      body: {
        error: authError.message ?? "auth deletion failed",
        code: "auth_delete_failed",
      },
    };
  }
  return { status: 200, body: { success: true } };
}
