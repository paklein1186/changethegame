import { describe, expect, it } from "vitest";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";

// Paiement des agents (20270119280000) : un seul chemin, pay_agent, au nom de la personne connectée.
const root = join(__dirname, "../../..");
const read = (p: string) => readFileSync(join(root, p), "utf8");
const walk = (dir: string): string[] =>
  readdirSync(join(root, dir)).flatMap((f) => {
    const p = join(dir, f);
    return statSync(join(root, p)).isDirectory() ? walk(p) : [p];
  });

describe("paiement des agents", () => {
  it("l'écran n'appelle plus process_agent_payment ni n'inscrit un engagement lui-même", () => {
    for (const f of walk("src").filter((p) => /\.(ts|tsx)$/.test(p) && !p.includes("__tests__") && !p.includes("integrations/supabase"))) {
      const code = read(f);
      expect(code, f).not.toMatch(/process_agent_payment|processAgentPayment/);
      expect(code, f).not.toMatch(/from\("agent_hires"\)\.insert/);
    }
  });

  it("agent-chat et unit-agent-chat paient avec la session de la personne, jamais en débitant sous la clé serveur", () => {
    for (const f of ["supabase/functions/agent-chat/index.ts", "supabase/functions/unit-agent-chat/index.ts"]) {
      const code = read(f);
      expect(code, f).toMatch(/payAgentUse\(callerClient\(authHeader\)/);
      expect(code, f).not.toMatch(/spend_user_credits|spend_user_coins|revenue_share_records|ctg_commons_wallet/);
      expect(code, f).not.toMatch(/from\("profiles"\)[\s\S]{0,120}\.eq\("id", user\.id\)/);
    }
  });

  it("pay_agent lit l'appelant, verse dans la monnaie payée et ferme process_agent_payment aux comptes", () => {
    const sql = read("supabase/migrations/20270119280000_agent_payments.sql");
    expect(sql).toMatch(/v_uid uuid := auth\.uid\(\)/);
    expect(sql).toMatch(/set_config\('ctg\.credits_debit', 'on', true\)/);
    // Une part en crédits ne devient jamais des Coins : chaque versement suit v_currency.
    expect(sql).toMatch(/IF v_currency = 'credits' THEN\s+UPDATE profiles SET credits_balance = coalesce\(credits_balance, 0\) \+ v_creator/);
    expect(sql).toMatch(/REVOKE ALL ON FUNCTION %s FROM PUBLIC, anon, authenticated/);
    expect(sql).toMatch(/REVOKE ALL ON FUNCTION public\.spend_user_coins\(integer, text, text, text, text\) FROM PUBLIC, anon/);
    expect(sql).toMatch(/WHERE user_id = _user_id AND coalesce\(coins_balance, 0\) >= _amount/);
  });

  it("la boutique de crédits n'affiche que ce qui s'achète vraiment", () => {
    const code = read("src/pages/CreditShopPage.tsx");
    expect(code).toMatch(/extraQuestCost, extraGuildCost, extraCourseCost/);
    expect(code).not.toMatch(/BOOST_|FEATURE_QUEST|ENABLE_AI_PRO|REDUCE_COMMISSION/);
  });

  it("la facturation à l'action reste neutralisée tant qu'elle n'est pas reconstruite dans la base", () => {
    const code = read("supabase/functions/charge-agent-action/index.ts");
    expect(code).toMatch(/status: 410/);
    expect(code).not.toMatch(/SERVICE_ROLE_KEY|creator_id|\.rpc\(/);
  });
});
