import { describe, expect, it, vi } from "vitest";

vi.mock("@/integrations/supabase/client", () => ({ supabase: {} }));

import type { TFunction } from "i18next";
import fr from "@/i18n/fr.json";
import en from "@/i18n/en.json";
import { type AccountDeletionBlocker, BLOCKER_KINDS, blockerHref, isKnownBlocker, shareholderMailto } from "@/lib/accountDeletion";
import { deletedAccountLabel, isDeletedAccount, personInitial, personName } from "@/lib/deletedAccount";

const t = ((k: string) => (k === "deletedAccount.name" ? "Compte supprimé" : k)) as unknown as TFunction;

function keys(node: unknown, prefix = ""): string[] {
  if (node && typeof node === "object" && !Array.isArray(node)) {
    return Object.entries(node as Record<string, unknown>).flatMap(([k, v]) => keys(v, prefix ? `${prefix}.${k}` : k));
  }
  return [prefix];
}

describe("blocages de suppression", () => {
  it("chaque blocage mène à l'écran qui le règle", () => {
    const b = (kind: string, entity_id: string | null = "x1"): AccountDeletionBlocker => ({ kind, entity_type: null, entity_id, label: null });
    expect(blockerHref(b("sole_guild_admin"))).toBe("/guilds/x1/settings?tab=members");
    expect(blockerHref(b("sole_company_admin"))).toBe("/companies/x1/settings?tab=members");
    expect(blockerHref(b("sole_quest_lead"))).toBe("/quests/x1/settings?tab=register");
    expect(blockerHref(b("guild_membership"))).toBe("/rejoindre/x1");
    expect(blockerHref(b("seat_order"))).toBe("/rejoindre/x1");
    expect(blockerHref(b("platform_subscription", null))).toBe("/work?tab=wallet");
    expect(blockerHref(b("upcoming_booking"))).toBe("/bookings/x1");
    expect(blockerHref(b("last_superadmin", null))).toBe("/admin/community/users?tab=roles");
    expect(blockerHref(b("shareholder"))).toBeNull();
    expect(blockerHref(b("sole_guild_admin", null))).toBeNull();
    expect(blockerHref(b("something_new"))).toBeNull();
  });

  it("un blocage inconnu de l'écran reste affichable", () => {
    expect(isKnownBlocker("seat_order")).toBe(true);
    expect(isKnownBlocker("something_new")).toBe(false);
  });

  it("les sociétaires écrivent à la coopérative", () => {
    expect(shareholderMailto("Sujet", "Corps")).toMatch(/^mailto:hello@changethegame\.xyz\?/);
  });

  it("chaque blocage a son texte, et les clés sont les mêmes en français et en anglais", () => {
    for (const kind of BLOCKER_KINDS) {
      expect(fr.accountDeletion.blockers).toHaveProperty(kind);
      expect(en.accountDeletion.blockers).toHaveProperty(kind);
    }
    expect(keys(fr.accountDeletion).sort()).toEqual(keys(en.accountDeletion).sort());
    expect(keys(fr.deletedAccount)).toEqual(keys(en.deletedAccount));
  });
});

describe("« Compte supprimé »", () => {
  it("s'affiche quand l'auteur n'a plus de profil, jamais à la place d'un nom", () => {
    expect(personName(undefined, t)).toBe("Compte supprimé");
    expect(personName(null, t)).toBe("Compte supprimé");
    expect(personName({ name: "Alex" }, t)).toBe("Alex");
    expect(personName({ name: "  " }, t, "Sans nom")).toBe("Sans nom");
    expect(personName({ name: null }, t)).toBe("?");
    expect(deletedAccountLabel(t)).toBe("Compte supprimé");
    expect(isDeletedAccount(undefined)).toBe(true);
    expect(isDeletedAccount({ name: "Alex" })).toBe(false);
    expect(personInitial({ name: "Alex" })).toBe("A");
    expect(personInitial(undefined)).toBe("?");
  });

  it("est traduit", () => {
    expect(fr.deletedAccount.name).toBe("Compte supprimé");
    expect(en.deletedAccount.name).toBe("Deleted account");
  });
});
