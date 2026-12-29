import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import fr from "@/i18n/fr.json";
import en from "@/i18n/en.json";
import { stewardableId, stewardshipChanges, type StewardableCompany } from "@/lib/guildStewardship";
import { questsOutsideStewarded, withoutStewardedCompanies } from "@/lib/stewardship";

// Décisions de PA, 2026-12-29 : les organisations qu'il ne gère pas passent à Pi comme les guildes, et les quêtes de
// ces fiches sortent de son profil.
const FILE = "supabase/migrations/20270119710000_company_stewardship.sql";
const sql = readFileSync(FILE, "utf8");
const rollback = readFileSync("supabase/rollbacks/20270119710000_company_stewardship.sql", "utf8");

function raw(text: string, name: string, end: string): string {
  const i = text.indexOf(`CREATE OR REPLACE FUNCTION public.${name}(`);
  if (i < 0) throw new Error(`${name} absente`);
  return text.slice(i, text.indexOf(end, i) + end.length);
}

/** La version reprise, moins les lignes ajoutées, doit redonner exactement la précédente. */
function onlyAdds(name: string, previous: string, end: string, added: string[], replaced: [string, string][] = []) {
  let now = raw(sql, name, end);
  for (const [before, after] of replaced) {
    expect(now, name).toContain(after);
    now = now.split(after).join(before);
  }
  for (const line of added) {
    expect(now, name).toContain(line);
    now = now.split(line).join("");
  }
  expect(now).toBe(raw(readFileSync(previous, "utf8"), name, end));
}

describe("intendance des organisations : migration", () => {
  it("decide_company_claim ne fait que mettre fin à l'intendance à l'acceptation", () => {
    onlyAdds("decide_company_claim", "supabase/migrations/20270116160000_actor_companies.sql", "END $$;", [
      "\n    -- Une organisation tenue pour Pi : l'intendant redevient simple membre (20270119710000).\n    PERFORM public.end_company_stewardship(c.id, r.user_id);",
    ]);
  });

  it("my_home_profile ne compte plus les fiches tenues pour Pi", () => {
    onlyAdds("my_home_profile", "supabase/migrations/20270119500000_home_profile_intent_private.sql", "\n$$;", [
      "\n         -- Fiches tenues pour Pi : ni leurs quêtes, ni la guilde, ni l'organisation ne comptent (PA, 2026-12-29).\n         AND NOT public.guild_stewarded_by_me(q.guild_id) AND NOT public.company_stewarded_by_me(q.company_id)",
      "\n         AND NOT public.guild_stewarded_by_me(g.id)",
      "\n       AND NOT public.company_stewarded_by_me(cm.company_id)",
    ]);
  });

  it("my_journeys ne propose plus le parcours d'une organisation tenue pour Pi", () => {
    onlyAdds("my_journeys", "supabase/migrations/20270119590000_guild_stewardship.sql", "\n$$;", [
      "\n      AND NOT public.company_stewarded_by_me(c.id)",
    ]);
  });

  it("get_opportunities : ni les compétences ni les quêtes des fiches de Pi ne sont « pour moi »", () => {
    onlyAdds("get_opportunities_before_demo_feve", "supabase/migrations/20270119690000_stewarded_guilds_for_me.sql", "$function$;", [
      "\n           public.guild_stewarded_by(q.guild_id, (SELECT uid FROM me))\n             OR public.company_stewarded_by(q.company_id, (SELECT uid FROM me)) AS quest_held_for_pi,",
      "      -- « Pour moi » : l'aide pour une quête que l'on tient pour Pi n'est pas pour soi (PA, 2026-12-29).\n",
    ], [
      ["  my_guilds AS (SELECT gm.guild_id FROM public.guild_members gm, me WHERE gm.user_id = me.uid),\n  my_companies AS (SELECT cm.company_id FROM public.company_members cm, me WHERE cm.user_id = me.uid),",
        "  -- Les guildes et organisations tenues pour Pi ne sont pas les siennes : leurs compétences ne sont pas les siennes\n  -- (PA, 2026-12-29 ; 66 des 94 « vous pouvez aider » passaient par elles).\n  my_guilds AS (SELECT gm.guild_id FROM public.guild_members gm, me WHERE gm.user_id = me.uid\n                  AND NOT public.guild_stewarded_by(gm.guild_id, me.uid)),\n  my_companies AS (SELECT cm.company_id FROM public.company_members cm, me WHERE cm.user_id = me.uid\n                     AND NOT public.company_stewarded_by(cm.company_id, me.uid)),"],
      ["      WHEN p_scope = 'me' THEN v.i_am_helper OR v.i_manage_quest",
        "      WHEN p_scope = 'me' THEN v.i_am_helper OR (v.i_manage_quest AND NOT v.quest_held_for_pi)"],
    ]);
  });

  it("passer à Pi : admins de la plateforme qui gèrent la fiche, sans argent en cours ; la fin, par la décision seule", () => {
    const release = raw(sql, "release_company_to_pi", "END $$;");
    expect(release).toContain("public.has_role(v_uid, 'admin') OR public.is_platform_superadmin(v_uid)");
    expect(release).toContain("IF NOT public.is_company_admin(c.id, v_uid)");
    expect(release).toContain("IF public.company_has_money(c.id) THEN RAISE EXCEPTION 'stewardship.paid_members'");
    expect(release).toContain("UPDATE companies SET awaiting_claim = true WHERE id = c.id;");
    expect(sql).toContain("REVOKE ALL ON FUNCTION public.end_company_stewardship(uuid, uuid) FROM PUBLIC, anon, authenticated;");
    expect(sql).toContain("REVOKE ALL ON FUNCTION public.company_stewarded_by(uuid, uuid) FROM PUBLIC, anon;");
    const end = raw(sql, "end_company_stewardship", "END $$;");
    expect(end).toContain("UPDATE company_members SET role = 'MEMBER'");
    expect(end).toContain("set_config('ctg.quest_cadre_rpc', 'on', true)");
  });

  it("ne verrouille aucune table existante et se défait", () => {
    expect(sql).not.toMatch(/ALTER TABLE public\.(?!company_stewardships)/);
    expect(sql).not.toMatch(/REFERENCES|CREATE TRIGGER|DROP TRIGGER/);
    expect(sql.match(/CREATE POLICY[^\n]*ON public\.(\w+)/g)).toEqual([
      'CREATE POLICY "Steward and platform admins read company stewardships" ON public.company_stewardships',
    ]);
    for (const name of ["decide_company_claim", "my_home_profile", "my_journeys", "get_opportunities_before_demo_feve"]) {
      expect(rollback, name).toContain(`CREATE OR REPLACE FUNCTION public.${name}(`);
    }
    expect(rollback).toContain("DROP TABLE IF EXISTS public.company_stewardships;");
  });
});

describe("intendance des organisations : écrans", () => {
  const c = (id: string, over: Partial<StewardableCompany> = {}): StewardableCompany => ({
    company_id: id, name: id, logo_url: null, stewarded: false, claimable_elsewhere: false, paid: false,
    members: 1, quests: 0, open_needs: 0, pending_claims: 0, created_at: "2026-12-01", ...over,
  });

  it("calcule les changements pour des organisations comme pour des guildes", () => {
    expect(stewardableId(c("x"))).toBe("x");
    const list = [c("mine"), c("held", { stewarded: true }), c("money", { paid: true })];
    expect(stewardshipChanges(list, new Set(["mine", "money"]))).toEqual({ release: ["mine"], restore: ["held"] });
  });

  it("le profil retire les organisations et les quêtes des fiches de Pi", () => {
    expect(withoutStewardedCompanies([{ companyId: "a" }, { companyId: "b" }], ["a"])).toEqual([{ companyId: "b" }]);
    const quests = [{ id: 1, guild_id: "g1" }, { id: 2, company_id: "c1" }, { id: 3, guild_id: "g2" }, { id: 4 }];
    expect(questsOutsideStewarded(quests, (q) => q, ["g1"], ["c1"]).map((q) => q.id)).toEqual([3, 4]);
    expect(questsOutsideStewarded(quests, (q) => q, [], [])).toBe(quests);

    const page = readFileSync("src/pages/UserProfile.tsx", "utf8");
    expect(page).toContain('rpc("stewarded_company_ids", { p_user_id: id })');
    expect(page).toContain("<EntityGrid items={ownCompanies}");
    expect(page).toContain("questsCreated={ownQuestsCreated}");
    expect(readFileSync("src/hooks/useProfileData.tsx", "utf8")).toContain("guild_id, company_id, guilds(id, name, logo_url)");
  });

  it("Admin › Organisations a son onglet « Fiches que je tiens », traduit", () => {
    expect(readFileSync("src/pages/admin/AdminOrganizations.tsx", "utf8")).toContain('key: "intendance"');
    const keys = (o: object): string[] => Object.entries(o).flatMap(([k, v]) => (typeof v === "object" ? keys(v).map((x) => `${k}.${x}`) : [k]));
    expect(keys(fr.stewardship.company).sort()).toEqual(keys(en.stewardship.company).sort());
    expect(fr.stewardship.explain).not.toContain("on ne vous propose pas leurs besoins");
  });
});
