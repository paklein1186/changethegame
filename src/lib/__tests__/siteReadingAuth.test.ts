import { describe, expect, it, vi } from "vitest";
import {
  authorizeSiteReading, bearerToken, SITE_READING_ACTION, SITE_READINGS_PER_HOUR, type QuotaDb,
} from "../../../supabase/functions/_shared/site-reading-auth";
import { nameFromSiteAddress, siteReadingErrorKey, siteReadingErrorText } from "@/lib/siteReading";

/** Une table rate_limit_entries en mémoire, avec la même chaîne d'appels que supabase-js. */
function fakeDb(existing: number, opts: { failCount?: boolean } = {}) {
  const inserted: Record<string, unknown>[] = [];
  const filters: [string, unknown][] = [];
  const db: QuotaDb = {
    from: () => ({
      select: () => {
        const q = {
          eq: (col: string, v: unknown) => { filters.push([col, v]); return q; },
          gte: (col: string, v: unknown) => {
            filters.push([col, v]);
            return Promise.resolve(opts.failCount ? { count: null, error: { message: "boom" } } : { count: existing + inserted.length, error: null });
          },
        };
        return q;
      },
      insert: (row: Record<string, unknown>) => { inserted.push(row); return Promise.resolve({ error: null }); },
    }),
  };
  return { db, inserted, filters };
}

describe("lecture d'un site : compte requis", () => {
  it("lit le jeton d'un en-tête Bearer", () => {
    expect(bearerToken("Bearer abc.def")).toBe("abc.def");
    expect(bearerToken("bearer   xyz")).toBe("xyz");
    expect(bearerToken("Basic abc")).toBeNull();
    expect(bearerToken("Bearer")).toBeNull();
    expect(bearerToken(null)).toBeNull();
  });

  it("refuse sans en-tête, sans vérifier quoi que ce soit", async () => {
    const getUser = vi.fn();
    const { db, inserted } = fakeDb(0);
    expect(await authorizeSiteReading(null, { getUser, db })).toMatchObject({ ok: false, status: 401, code: "sign_in_required" });
    expect(getUser).not.toHaveBeenCalled();
    expect(inserted).toHaveLength(0);
  });

  it("refuse un jeton que le service d'authentification ne reconnaît pas (clé publique, jeton expiré)", async () => {
    const { db, inserted } = fakeDb(0);
    expect(await authorizeSiteReading("Bearer cle-publique", { getUser: async () => null, db })).toMatchObject({ status: 401 });
    expect(await authorizeSiteReading("Bearer x", { getUser: async () => { throw new Error("réseau"); }, db })).toMatchObject({ status: 401 });
    expect(inserted).toHaveLength(0);
  });

  it("accepte une personne connectée et compte sa lecture", async () => {
    const { db, inserted, filters } = fakeDb(3);
    const out = await authorizeSiteReading("Bearer jeton", { getUser: async (t) => (t === "jeton" ? "u1" : null), db });
    expect(out).toEqual({ ok: true, userId: "u1" });
    expect(inserted).toEqual([{ user_id: "u1", action_type: SITE_READING_ACTION }]);
    expect(filters).toContainEqual(["user_id", "u1"]);
    expect(filters).toContainEqual(["action_type", SITE_READING_ACTION]);
  });

  it(`refuse au-delà de ${SITE_READINGS_PER_HOUR} lectures par heure, ou si le quota ne se lit pas`, async () => {
    const full = fakeDb(SITE_READINGS_PER_HOUR);
    expect(await authorizeSiteReading("Bearer j", { getUser: async () => "u1", db: full.db })).toMatchObject({ ok: false, status: 429, code: "rate_limited" });
    expect(full.inserted).toHaveLength(0);
    const broken = fakeDb(0, { failCount: true });
    expect(await authorizeSiteReading("Bearer j", { getUser: async () => "u1", db: broken.db })).toMatchObject({ status: 429 });
  });
});

describe("côté écran", () => {
  const t = ((k: string) => `«${k}»`) as never;

  it("montre le refus connu, sinon le message reçu, sinon le texte par défaut", () => {
    expect(siteReadingErrorKey({ code: "sign_in_required" })).toBe("siteReading.signInRequired");
    expect(siteReadingErrorKey({ code: "rate_limited" })).toBe("siteReading.rateLimited");
    expect(siteReadingErrorKey({ code: null })).toBeNull();
    expect(siteReadingErrorText(t, { code: "rate_limited", message: "x" }, "défaut")).toBe("«siteReading.rateLimited»");
    expect(siteReadingErrorText(t, { code: null, message: "URL not allowed" }, "défaut")).toBe("URL not allowed");
    expect(siteReadingErrorText(t, { code: null, message: null }, "défaut")).toBe("défaut");
  });

  it("l'assistant des visiteurs tire un nom de l'adresse, sans lire le site", () => {
    expect(nameFromSiteAddress("https://www.ferme-des-possibles.fr/accueil")).toBe("Ferme des possibles");
    expect(nameFromSiteAddress("ferme-nouvelle.example")).toBe("Ferme nouvelle");
    expect(nameFromSiteAddress("https://collectif.co.uk")).toBe("Collectif");
    expect(nameFromSiteAddress("pas une adresse")).toBeNull();
    expect(nameFromSiteAddress("localhost")).toBeNull();
  });
});
