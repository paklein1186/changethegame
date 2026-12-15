import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
  XP_REWARD_KINDS, claimXpRewardArgs, creditedPeople, readXpRewardClaim, unpaidCredits, xpLinesToAnnounce,
} from "@/lib/xpRewardClaims";

const claim = readXpRewardClaim({
  kind: "quest_completed",
  lines: [
    { user_id: "c", type: "QUEST_COMPLETED_CREATOR", xp: 40, credits: 0 },
    { user_id: "a", type: "QUEST_COMPLETED_USER", xp: 30, credits: 0 },
    { user_id: "a", type: "QUEST_REWARD_EARNED", xp: 0, credits: 5 },
    { user_id: "b", type: "QUEST_REWARD_EARNED", xp: 0, credits: 5 },
  ],
  xp: 30,
  credits: 5,
});

describe("gains demandés à la base", () => {
  it("ne transmet qu'un genre et un identifiant, jamais un montant ni un bénéficiaire", () => {
    expect(claimXpRewardArgs("subtask_completed", "t1")).toEqual({ p_kind: "subtask_completed", p_entity_id: "t1" });
    for (const kind of XP_REWARD_KINDS) expect(Object.keys(claimXpRewardArgs(kind, "x")).sort()).toEqual(["p_entity_id", "p_kind"]);
  });

  it("relit la réponse, même vide ou mal formée", () => {
    expect(readXpRewardClaim(null)).toEqual({ kind: "", lines: [], xp: 0, credits: 0, unpaid: [], unpaidCredits: 0 });
    expect(claim.lines).toHaveLength(4);
    expect(claim.xp).toBe(30);
  });

  it("relit les crédits que le séquestre de la quête n'a pas couverts, et les additionne sur plusieurs réponses", () => {
    const task = readXpRewardClaim({ kind: "subtask_completed", lines: [], unpaid: [{ user_id: "a", type: "QUEST_REWARD_EARNED", credits: 4 }, { user_id: "z", credits: 0 }] });
    const closing = readXpRewardClaim({ kind: "quest_completed", lines: [], unpaid: [{ user_id: "a", credits: 6 }, { user_id: "b", credits: 6 }] });
    expect(task.unpaid).toEqual([{ user_id: "a", type: "QUEST_REWARD_EARNED", credits: 4 }]);
    expect(closing.unpaidCredits).toBe(12);
    expect(unpaidCredits([task, closing, null])).toEqual({ credits: 16, people: 2 });
    expect(unpaidCredits([claim])).toEqual({ credits: 0, people: 0 });
  });

  it("annonce toutes les lignes d'XP, aucune, ou seulement les types demandés", () => {
    expect(xpLinesToAnnounce(claim, true).map((l) => l.type)).toEqual(["QUEST_COMPLETED_CREATOR", "QUEST_COMPLETED_USER"]);
    expect(xpLinesToAnnounce(claim, false)).toEqual([]);
    expect(xpLinesToAnnounce(claim, ["QUEST_COMPLETED_CREATOR"]).map((l) => l.xp)).toEqual([40]);
  });

  it("compte les personnes payées en crédits", () => {
    expect(creditedPeople(claim)).toBe(2);
  });
});

// Plus aucun écran ni le connecteur n'accorde d'XP ou de crédits lui-même (la base refuse de toute façon).
function sources(dir: string): string[] {
  const out: string[] = [];
  for (const name of readdirSync(dir)) {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) out.push(...sources(path));
    else if (/\.(ts|tsx)$/.test(name) && !/\.test\.tsx?$/.test(name) && !path.includes("integrations/supabase/types")) out.push(path);
  }
  return out;
}

describe("aucun appel direct depuis le navigateur", () => {
  it("n'appelle ni grant_user_xp ni grant_user_credits", () => {
    const offenders = sources("src").filter((f) => /rpc\(\s*["'`]grant_user_(xp|credits)/.test(readFileSync(f, "utf8")));
    expect(offenders).toEqual([]);
  });

  it("demande chaque gain avec un genre connu et un identifiant", () => {
    const calls: string[] = [];
    for (const f of sources("src")) {
      for (const m of readFileSync(f, "utf8").matchAll(/claimReward\(\s*"([a-z_]+)"\s*,\s*([^,)]+)/g)) {
        calls.push(m[1]);
        expect(m[2].trim()).not.toMatch(/^\d/);
      }
    }
    expect(calls.length).toBeGreaterThanOrEqual(8);
    for (const kind of calls) expect(XP_REWARD_KINDS).toContain(kind);
  });
});
