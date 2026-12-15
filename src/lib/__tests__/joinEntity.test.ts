import { describe, expect, it, vi } from "vitest";

const rpc = vi.fn(async () => ({ data: { status: "member" } as unknown, error: null as { message: string } | null }));
vi.mock("@/integrations/supabase/client", () => ({ supabase: { rpc: (...a: unknown[]) => rpc(...(a as [])) } }));

import { joinEntity, joinedNow, joinMessageKey, readJoinResult, decideJoinApplication, createInvitation } from "../joinEntity";
import { forgetInvite, inviteRef, inviteTokenFromRef, pendingInvite, rememberInvite } from "../inviteToken";
import { getInviteUrl } from "../shareUrl";
import fr from "@/i18n/fr.json";
import en from "@/i18n/en.json";

const TOKEN = "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef";

function memoryStorage(): Storage {
  const m = new Map<string, string>();
  return {
    getItem: (k) => m.get(k) ?? null,
    setItem: (k, v) => { m.set(k, v); },
    removeItem: (k) => { m.delete(k); },
    clear: () => m.clear(),
    key: () => null,
    get length() { return m.size; },
  } as Storage;
}

describe("readJoinResult : le message suit ce que la base a fait", () => {
  it("inscrit, déjà membre, candidature envoyée, déjà en attente", () => {
    expect(readJoinResult({ status: "member" }, null)).toEqual({ ok: true, outcome: "member", invited: false });
    expect(readJoinResult({ status: "member", invited: true }, null)).toEqual({ ok: true, outcome: "member", invited: true });
    expect(readJoinResult({ status: "already_member" }, null)).toMatchObject({ ok: true, outcome: "already_member" });
    expect(readJoinResult({ status: "applied", application_id: "a" }, null)).toMatchObject({ ok: true, outcome: "applied" });
    expect(readJoinResult({ status: "pending" }, null)).toMatchObject({ ok: true, outcome: "pending" });
  });

  it("les refus de la base gardent leur raison, le reste est un échec", () => {
    expect(readJoinResult(null, { message: "invite_required" })).toMatchObject({ ok: false, refusal: "invite_required" });
    expect(readJoinResult(null, { message: "invite_invalid" })).toMatchObject({ ok: false, refusal: "invite_invalid" });
    expect(readJoinResult(null, { message: "not_found" })).toMatchObject({ ok: false, refusal: "not_found" });
    expect(readJoinResult(null, { message: "new row violates row-level security policy" })).toMatchObject({ ok: false, refusal: "failed" });
    expect(readJoinResult({ status: "bizarre" }, null)).toMatchObject({ ok: false, refusal: "failed" });
    expect(readJoinResult(null, null)).toMatchObject({ ok: false, refusal: "failed" });
  });

  it("seuls membre et déjà membre comptent comme rejoint", () => {
    expect(joinedNow(readJoinResult({ status: "member" }, null))).toBe(true);
    expect(joinedNow(readJoinResult({ status: "already_member" }, null))).toBe(true);
    expect(joinedNow(readJoinResult({ status: "applied" }, null))).toBe(false);
    expect(joinedNow(readJoinResult(null, { message: "invite_required" }))).toBe(false);
  });

  it("chaque issue a son texte en français et en anglais", () => {
    const results = [
      ...["member", "already_member", "applied", "pending"].map((s) => readJoinResult({ status: s }, null)),
      ...["invite_required", "invite_invalid", "not_found", "sign_in", "autre"].map((m) => readJoinResult(null, { message: m })),
    ];
    for (const r of results) {
      const path = joinMessageKey(r).split(".");
      for (const dict of [fr, en]) {
        const text = path.reduce<unknown>((o, k) => (o as Record<string, unknown>)?.[k], dict);
        expect(typeof text, joinMessageKey(r)).toBe("string");
      }
    }
  });
});

describe("appels à la base", () => {
  it("join_entity reçoit le type, l'entité, les réponses et le jeton, jamais un rôle ni une personne", async () => {
    rpc.mockResolvedValueOnce({ data: { status: "applied" }, error: null });
    const r = await joinEntity("guild", "g1", { answers: [{ question: "Pourquoi ?", answer: "Pour aider" }], inviteToken: TOKEN });
    expect(rpc).toHaveBeenLastCalledWith("join_entity", {
      p_entity_type: "guild", p_entity_id: "g1", p_answers: [{ question: "Pourquoi ?", answer: "Pour aider" }], p_invite_token: TOKEN,
    });
    expect(r).toMatchObject({ ok: true, outcome: "applied" });
  });

  it("decide_join_application et create_entity_invitation", async () => {
    rpc.mockResolvedValueOnce({ data: { status: "approved" }, error: null });
    expect((await decideJoinApplication("pod", "app1", true, "  Bienvenue ")).status).toBe("approved");
    expect(rpc).toHaveBeenLastCalledWith("decide_join_application", { p_entity_type: "pod", p_application_id: "app1", p_approve: true, p_note: "Bienvenue" });
    rpc.mockResolvedValueOnce({ data: { id: "i1", token: TOKEN, expires_at: "2027-01-01" }, error: null });
    expect((await createInvitation("company", "c1")).token).toBe(TOKEN);
    expect(rpc).toHaveBeenLastCalledWith("create_entity_invitation", { p_entity_type: "company", p_entity_id: "c1", p_user_id: null });
  });
});

describe("lien d'invitation", () => {
  it("le jeton voyage dans ref (og-share ne transmet que lui)", () => {
    const url = getInviteUrl("guild", "g1", TOKEN);
    expect(new URL(url).searchParams.get("ref")).toBe(inviteRef(TOKEN));
    expect(inviteTokenFromRef(new URL(url).searchParams.get("ref"))).toBe(TOKEN);
    expect(new URL(getInviteUrl("quest", "q1")).searchParams.get("ref")).toBe("invite");
  });

  it("l'ancien marqueur, une valeur trafiquée ou vide ne donnent aucun jeton", () => {
    expect(inviteTokenFromRef("invite")).toBeNull();
    expect(inviteTokenFromRef("invite.")).toBeNull();
    expect(inviteTokenFromRef("invite.<script>")).toBeNull();
    expect(inviteTokenFromRef(null)).toBeNull();
  });

  it("le jeton est gardé par entité le temps de se connecter, puis oublié", () => {
    const s = memoryStorage();
    rememberInvite("guild", "g1", TOKEN, s);
    expect(pendingInvite("guild", "g1", s)).toBe(TOKEN);
    expect(pendingInvite("guild", "g2", s)).toBeNull();
    expect(pendingInvite("pod", "g1", s)).toBeNull();
    forgetInvite("guild", "g1", s);
    expect(pendingInvite("guild", "g1", s)).toBeNull();
  });

  it("un jeton gardé plus de 7 jours est oublié", () => {
    const s = memoryStorage();
    s.setItem("pendingInvites", JSON.stringify({ "guild:g1": { token: TOKEN, at: Date.now() - 8 * 86_400_000 } }));
    expect(pendingInvite("guild", "g1", s)).toBeNull();
  });
});
