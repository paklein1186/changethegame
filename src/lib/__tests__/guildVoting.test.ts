import { describe, expect, it } from "vitest";
import { guildVotingAccess, type GuildMembershipRow } from "@/hooks/useGuildMembership";

const paidCoins = { role: "member", status: "active", current_period_end: "2999-01-01T00:00:00Z" } as GuildMembershipRow;
const access = (guild: Parameters<typeof guildVotingAccess>[0], opts: Partial<Parameters<typeof guildVotingAccess>[1]> = {}) =>
  guildVotingAccess(guild, { isAdmin: false, membership: null, duesInOrder: undefined, ...opts });

describe("vote réservé aux adhérents à jour", () => {
  it("laisse voter tout le monde quand la règle n'est pas posée, et les admins toujours", () => {
    expect(access({ members_only_voting: false, euro_membership_enabled: true })).toBe("allowed");
    expect(access({ members_only_voting: true, euro_membership_enabled: true }, { isAdmin: true })).toBe("allowed");
  });

  it("en euros, lit la cotisation dans les formules, même sans adhésion en Coins", () => {
    const guild = { members_only_voting: true, euro_membership_enabled: true, enable_membership: false };
    expect(access(guild)).toBe("dues_required");
    expect(access(guild, { duesInOrder: false, membership: paidCoins })).toBe("dues_required");
    expect(access(guild, { duesInOrder: true })).toBe("allowed");
  });

  it("en Coins, garde l'adhésion en Coins", () => {
    const guild = { members_only_voting: true, enable_membership: true };
    expect(access(guild)).toBe("dues_required");
    expect(access(guild, { membership: paidCoins })).toBe("allowed");
  });

  it("sans cotisation, il n'y a rien à payer", () => {
    expect(access({ members_only_voting: true })).toBe("allowed");
  });
});
