import { describe, expect, it, vi } from "vitest";
import {
  INVITE_SENT_MESSAGE, inviteTerritorySteward, normaliseInviteEmail, type InviteDb,
} from "../../../supabase/functions/_shared/territory-steward-invite";

const TERRITORY = "5e000000-0000-4000-8000-0000000000c1";
const CALLER = "5e000000-0000-4000-8000-000000000001";
const INVITEE = "5e000000-0000-4000-8000-000000000006";

type Answer = { data: unknown; error: { message?: string; code?: string } | null };

/** Un client qui répond selon la fonction appelée, et garde la trace des appels. */
function db(answers: Record<string, Answer>) {
  const rpc = vi.fn(async (fn: string): Promise<Answer> => answers[fn] ?? { data: null, error: { message: `unexpected ${fn}` } });
  return { rpc, client: { rpc } as InviteDb };
}

const sent = { status: 200, body: { ok: true, message: INVITE_SENT_MESSAGE } };

function setup(over: { allowed?: Answer; lookup?: Answer; invite?: Answer } = {}) {
  const caller = db({
    can_manage_territory_stewards: over.allowed ?? { data: true, error: null },
    invite_territory_steward: over.invite ?? { data: "invited", error: null },
  });
  const service = db({ get_user_id_by_email: over.lookup ?? { data: [{ id: INVITEE }], error: null } });
  return { caller, service, run: (input: Record<string, unknown>) => inviteTerritorySteward({ caller: caller.client, service: service.client }, CALLER, input) };
}

describe("invite-territory-steward", () => {
  it("normalise l'adresse et refuse ce qui n'en est pas une", () => {
    expect(normaliseInviteEmail("  Marie@Exemple.ORG ")).toBe("marie@exemple.org");
    expect(normaliseInviteEmail("pas une adresse")).toBeNull();
    expect(normaliseInviteEmail(42)).toBeNull();
  });

  it("refuse une requête incomplète sans rien lire", async () => {
    const { caller, service, run } = setup();
    await expect(run({ email: "a@b.org" })).resolves.toMatchObject({ status: 400 });
    await expect(run({ email: "nope", territory_id: TERRITORY })).resolves.toMatchObject({ status: 400 });
    expect(caller.rpc).not.toHaveBeenCalled();
    expect(service.rpc).not.toHaveBeenCalled();
  });

  it("vérifie le droit d'inviter avec les droits de l'appelant avant de chercher l'adresse", async () => {
    const { caller, service, run } = setup({ allowed: { data: false, error: null } });
    await expect(run({ email: "a@b.org", territory_id: TERRITORY })).resolves.toMatchObject({ status: 403, body: { code: "not_allowed" } });
    expect(caller.rpc).toHaveBeenCalledWith("can_manage_territory_stewards", { p_territory: TERRITORY, p_user: CALLER });
    expect(service.rpc).not.toHaveBeenCalled();
  });

  it("la clé de service ne sert qu'à retrouver le compte ; l'invitation est écrite avec les droits de l'appelant", async () => {
    const { caller, service, run } = setup();
    await expect(run({ email: " A@B.org", territory_id: TERRITORY })).resolves.toEqual(sent);
    expect(service.rpc.mock.calls.map((c) => c[0])).toEqual(["get_user_id_by_email"]);
    expect(service.rpc).toHaveBeenCalledWith("get_user_id_by_email", { lookup_email: "a@b.org" });
    expect(caller.rpc).toHaveBeenLastCalledWith("invite_territory_steward", { p_territory_id: TERRITORY, p_user_id: INVITEE });
  });

  it("répond pareil qu'un compte existe ou non, qu'il soit déjà steward ou déjà invité", async () => {
    const unknown = setup({ lookup: { data: [], error: null } });
    await expect(unknown.run({ email: "a@b.org", territory_id: TERRITORY })).resolves.toEqual(sent);
    expect(unknown.caller.rpc).not.toHaveBeenCalledWith("invite_territory_steward", expect.anything());
    for (const message of ["already_steward", "own_invitation", "Profile not found"]) {
      const { run } = setup({ invite: { data: null, error: { code: "22023", message } } });
      await expect(run({ email: "a@b.org", territory_id: TERRITORY })).resolves.toEqual(sent);
    }
  });

  it("dit le plafond et les refus de droit, cache le reste derrière une erreur", async () => {
    const tooMany = setup({ invite: { data: null, error: { code: "54000", message: "too_many_invitations" } } });
    await expect(tooMany.run({ email: "a@b.org", territory_id: TERRITORY })).resolves.toMatchObject({ status: 429 });
    const refused = setup({ invite: { data: null, error: { code: "42501", message: "not_allowed" } } });
    await expect(refused.run({ email: "a@b.org", territory_id: TERRITORY })).resolves.toMatchObject({ status: 403 });
    const broken = setup({ invite: { data: null, error: { message: "boom" } } });
    await expect(broken.run({ email: "a@b.org", territory_id: TERRITORY })).resolves.toMatchObject({ status: 500 });
  });
});
