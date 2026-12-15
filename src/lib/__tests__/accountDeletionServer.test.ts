import { describe, expect, it, vi } from "vitest";
import {
  deleteAccount, ownAvatarPath, IMAGE_BUCKET, type AccountDeletionDb,
} from "../../../supabase/functions/_shared/account-deletion";

const USER = "11111111-1111-4111-8111-111111111111";
const AVATAR = `https://x.supabase.co/storage/v1/object/public/${IMAGE_BUCKET}/${USER}/avatar.png`;

interface Script {
  blockers?: unknown;
  blockersError?: string;
  perform?: unknown;
  performError?: string;
  authError?: string;
}

function fakeDb(s: Script) {
  const calls: string[] = [];
  const removed: string[][] = [];
  const db: AccountDeletionDb = {
    rpc: async (fn, args) => {
      calls.push(fn);
      expect(args).toEqual({ p_user: USER });
      if (fn === "account_deletion_blockers") {
        return { data: s.blockers ?? [], error: s.blockersError ? { message: s.blockersError } : null };
      }
      return { data: s.perform ?? { status: "deleted" }, error: s.performError ? { message: s.performError } : null };
    },
    auth: {
      admin: {
        deleteUser: async () => {
          calls.push("deleteUser");
          return { error: s.authError ? { message: s.authError } : null };
        },
      },
    },
    storage: {
      from: () => ({
        remove: async (paths: string[]) => {
          removed.push(paths);
          return { error: null };
        },
      }),
    },
  };
  return { db, calls, removed };
}

describe("deleteAccount (partagé par delete-my-account et admin-delete-user)", () => {
  it("refuse avec 409 et la liste tant qu'il reste quelque chose à régler, sans rien effacer", async () => {
    const blockers = [{ kind: "sole_guild_admin", entity_type: "guild", entity_id: "g1", label: "Guilde" }];
    const { db, calls } = fakeDb({ blockers });
    const res = await deleteAccount(db, USER);
    expect(res.status).toBe(409);
    expect(res.body).toMatchObject({ code: "blocked", blockers });
    expect(calls).toEqual(["account_deletion_blockers"]);
  });

  it("relaie un refus de la base (blocage apparu entre-temps)", async () => {
    const blockers = [{ kind: "upcoming_booking", entity_type: "booking", entity_id: "b1", label: "Atelier" }];
    const { db, calls } = fakeDb({ perform: { status: "blocked", blockers } });
    const res = await deleteAccount(db, USER);
    expect(res.status).toBe(409);
    expect(res.body.blockers).toEqual(blockers);
    expect(calls).not.toContain("deleteUser");
  });

  it("efface les données, la photo envoyée par la personne, puis le compte de connexion", async () => {
    const { db, calls, removed } = fakeDb({ perform: { status: "deleted", avatar_url: AVATAR } });
    const res = await deleteAccount(db, USER);
    expect(res).toEqual({ status: 200, body: { success: true } });
    expect(calls).toEqual(["account_deletion_blockers", "perform_account_deletion", "deleteUser"]);
    expect(removed).toEqual([[`${USER}/avatar.png`]]);
  });

  it("dit clairement et journalise l'échec du compte de connexion", async () => {
    const log = vi.fn();
    const { db } = fakeDb({ authError: "boom" });
    const res = await deleteAccount(db, USER, log);
    expect(res.status).toBe(500);
    expect(res.body.code).toBe("auth_delete_failed");
    expect(log).toHaveBeenCalledWith("auth deleteUser failed after data deletion", expect.objectContaining({ userId: USER }));
  });

  it("recommencer après un compte de connexion déjà effacé réussit", async () => {
    const { db } = fakeDb({ authError: "User not found" });
    expect((await deleteAccount(db, USER)).status).toBe(200);
  });

  it("une erreur de la base répond 500 sans toucher au compte de connexion", async () => {
    const { db, calls } = fakeDb({ performError: "fk" });
    const res = await deleteAccount(db, USER);
    expect(res.status).toBe(500);
    expect(res.body.code).toBe("deletion_failed");
    expect(calls).not.toContain("deleteUser");
    const read = fakeDb({ blockersError: "down" });
    expect((await deleteAccount(read.db, USER)).body.code).toBe("blockers_failed");
  });
});

describe("ownAvatarPath", () => {
  it("ne retire que les fichiers de la personne dans entity-images", () => {
    expect(ownAvatarPath(AVATAR, USER)).toBe(`${USER}/avatar.png`);
    expect(ownAvatarPath(AVATAR.replace(`/${USER}/`, "/someone-else/"), USER)).toBeNull();
    expect(ownAvatarPath("https://lh3.googleusercontent.com/a/photo", USER)).toBeNull();
    expect(ownAvatarPath(`https://x.supabase.co/storage/v1/object/public/${IMAGE_BUCKET}/${USER}/%2E%2E/other/a.png`, USER)).toBeNull();
    expect(ownAvatarPath(null, USER)).toBeNull();
    expect(ownAvatarPath("not a url", USER)).toBeNull();
  });
});
