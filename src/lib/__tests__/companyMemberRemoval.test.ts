import { describe, expect, it, vi } from "vitest";

const result = { data: [{ id: "m1" }] as unknown[] | null, error: null as { message: string } | null };
const calls: string[] = [];
vi.mock("@/integrations/supabase/client", () => {
  const chain = {
    delete: () => { calls.push("delete"); return chain; },
    eq: (col: string, v: string) => { calls.push(`eq:${col}=${v}`); return chain; },
    select: (cols: string) => { calls.push(`select:${cols}`); return Promise.resolve(result); },
  };
  return { supabase: { from: (t: string) => { calls.push(`from:${t}`); return chain; } } };
});

import { readCompanyMemberRemoval, removalErrorKey, removeCompanyMember } from "../companyMemberRemoval";
import fr from "@/i18n/fr.json";
import en from "@/i18n/en.json";

describe("retrait d'un membre d'organisation", () => {
  it("ne dit « retiré » que si la base a rendu la ligne", () => {
    expect(readCompanyMemberRemoval([{ id: "m1" }], null)).toEqual({ ok: true });
    expect(readCompanyMemberRemoval([], null)).toEqual({ ok: false, reason: "not_allowed" });
    expect(readCompanyMemberRemoval(null, null)).toEqual({ ok: false, reason: "not_allowed" });
  });

  it("reconnaît les refus de la garde", () => {
    expect(readCompanyMemberRemoval(null, { message: "contact_person" })).toEqual({ ok: false, reason: "contact_person" });
    expect(readCompanyMemberRemoval(null, { message: "owner_only" })).toEqual({ ok: false, reason: "owner_only" });
    expect(readCompanyMemberRemoval(null, { message: "last_owner" })).toEqual({ ok: false, reason: "last_owner" });
    expect(readCompanyMemberRemoval(null, { message: "boom" })).toEqual({ ok: false, reason: "failed" });
  });

  it("efface la ligne et demande son retour", async () => {
    calls.length = 0;
    expect(await removeCompanyMember("m1")).toEqual({ ok: true });
    expect(calls).toEqual(["from:company_members", "delete", "eq:id=m1", "select:id"]);
    result.data = [];
    expect(await removeCompanyMember("m1")).toEqual({ ok: false, reason: "not_allowed" });
  });

  it("chaque refus a son message en français et en anglais", () => {
    const frTexts = (fr as unknown as Record<string, Record<string, string>>).uiCompanySettings;
    const enTexts = (en as unknown as Record<string, Record<string, string>>).uiCompanySettings;
    for (const reason of ["contact_person", "owner_only", "last_owner", "not_allowed", "failed"] as const) {
      const leaf = removalErrorKey(reason).split(".")[1];
      expect(frTexts[leaf]).toBeTruthy();
      expect(enTexts[leaf]).toBeTruthy();
    }
  });
});
