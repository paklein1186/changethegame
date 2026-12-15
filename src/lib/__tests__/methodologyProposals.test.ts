import { describe, expect, it, vi } from "vitest";
import {
  createProposedMethodology, methodologyCreateArgs, normalizeName, resolveThemes, variantNeedsUpdate, variantUpdateArgs,
  withInitialPublisher,
} from "@/lib/methodologyProposals";
import { applyProposal, appliedHref, mayAutoApply, type AssistantProposal } from "@/lib/assistantProposals";

const topics = [
  { id: "t-eau", name: "Eau", slug: "eau" },
  { id: "t-alim", name: "Alimentation durable", slug: "alimentation-durable" },
];

describe("méthodologies proposées par l'assistant", () => {
  it("compare les noms sans casse, accents ni ponctuation", () => {
    expect(normalizeName("Fresque du Climat !")).toBe(normalizeName("fresque du climat"));
    expect(normalizeName("Écologie & Œuvre")).toBe("ecologie oeuvre");
  });

  it("retrouve les maisons par nom, adresse ou id et dit lesquelles sont inconnues", () => {
    expect(resolveThemes(["eau", "Alimentation-durable", "t-eau", "Météo"], topics)).toEqual({ ids: ["t-eau", "t-alim"], unknown: ["Météo"] });
    expect(resolveThemes([], topics)).toEqual({ ids: [], unknown: [] });
  });

  it("prépare create_methodology avec la structure éditrice et la licence par défaut", () => {
    expect(methodologyCreateArgs({ title: " Fresque ", publisher_type: "GUILD", publisher_id: "g1", facets: [{ kind: "hazard", code: "eau" }] })).toEqual({
      p_title: "Fresque", p_summary: null, p_description: null, p_license: "CC BY-SA 4.0", p_topic_ids: [],
      p_facets: [{ kind: "hazard", code: "eau" }], p_audiences: [], p_publisher_guild_id: "g1", p_publisher_company_id: null, p_language: null,
    });
    expect(methodologyCreateArgs({ title: "Guide", language: "en" }).p_language).toBe("en");
    expect(methodologyCreateArgs({ title: "Guide", publisher_type: "COMPANY", publisher_id: "c1", license: "CC BY 4.0" }))
      .toMatchObject({ p_license: "CC BY 4.0", p_publisher_guild_id: null, p_publisher_company_id: "c1" });
  });

  it("complète une variante seulement de ce que la proposition apporte, dans sa langue, sans toucher la licence", () => {
    expect(variantNeedsUpdate({ title: "V", summary: "s" })).toBe(false);
    expect(variantNeedsUpdate({ title: "V", facets: [{ kind: "scale", code: "collectif" }] })).toBe(true);
    const variant = {
      id: "v1", current_version: 1, source_language: "fr", cover_image_url: null as string | null, audiences: ["Élus"],
      summary_i18n: { fr: "résumé", en: "summary" }, description_i18n: { fr: "texte de l'original", en: "original text" },
    };
    const args = variantUpdateArgs(variant, ["t-eau"], [{ kind: "hazard", code: "inondation" }],
      { title: "V", facets: [{ kind: "scale", code: "collectif" }] });
    expect(args).toMatchObject({
      p_methodology_id: "v1", p_expected_version: 1, p_language: "fr", p_title: "V", p_summary: "résumé",
      p_description: "texte de l'original", p_license: null,
      p_topic_ids: ["t-eau"], p_facets: [{ kind: "scale", code: "collectif" }], p_audiences: ["Élus"],
    });
    // Une proposition en anglais reprend le texte anglais, jamais le français.
    expect(variantUpdateArgs(variant, [], [], { title: "V", language: "en", audiences: ["Farmers"] }))
      .toMatchObject({ p_language: "en", p_summary: "summary", p_description: "original text", p_audiences: ["Farmers"] });
  });

  it("garde l'éditrice préremplie même absente de la liste, sans doublon", () => {
    const list = [{ value: "GUILD:g1", label: "Réseau" }];
    expect(withInitialPublisher(list, { type: "GUILD", id: "g1", name: "Réseau" })).toEqual(list);
    expect(withInitialPublisher(list, { type: "COMPANY", id: "c1", name: "Coop" })[0]).toEqual({ value: "COMPANY:c1", label: "Coop" });
    expect(withInitialPublisher(list, undefined)).toBe(list);
  });
});

// Client simulé : réponses par RPC, lectures fixes, note chaque écriture.
function fakeClient(rpcAnswers: Record<string, { data: any; error: any }>) {
  const calls: { name: string; args: any }[] = [];
  const rpc = vi.fn(async (name: string, args: any) => { calls.push({ name, args }); return rpcAnswers[name] ?? { data: null, error: null }; });
  const reads: Record<string, any> = {
    methodologies: { id: "v1", current_version: 1, source_language: "fr", summary_i18n: { fr: "s" }, description_i18n: { fr: "original" }, cover_image_url: null, audiences: [] },
    methodology_topics: [{ topic_id: "t-eau" }],
    methodology_facet_values: [{ kind: "hazard", code: "inondation" }],
  };
  const from = (table: string) => {
    let values: any = null;
    const answer = () => {
      if (table === "assistant_proposals") { calls.push({ name: "mark", args: values }); return { data: [{ id: "p1" }], error: null }; }
      return { data: reads[table], error: null as any };
    };
    const b: any = {
      select: () => b, eq: () => b, update: (v: any) => { values = v; return b; },
      single: () => Promise.resolve(answer()),
      then: (ok: any, ko: any) => Promise.resolve(answer()).then(ok, ko),
    };
    return b;
  };
  return { client: { rpc, from }, calls };
}

const proposal = (payload: AssistantProposal["payload"]): AssistantProposal => ({
  id: "p1", quest_id: null, guild_id: null, kind: "methodologie", payload, source: null, assistant: "Claude",
  origin: "conversation", status: "pending", applied_id: null, created_at: "2026-12-14T10:00:00Z",
});

describe("validation d'une méthodologie proposée", () => {
  it("crée par create_methodology avec les droits de la personne, puis garde l'adresse de la fiche", async () => {
    const { client, calls } = fakeClient({ create_methodology: { data: { id: "m1", slug: "atelier-des-crues" }, error: null } });
    const id = await applyProposal(client, "u1", proposal({ title: "Atelier des crues", publisher_type: "COMPANY", publisher_id: "c1" }));
    expect(id).toBe("m1");
    expect(calls[0]).toMatchObject({ name: "create_methodology", args: { p_title: "Atelier des crues", p_publisher_company_id: "c1" } });
    expect(calls[1].args).toMatchObject({ status: "applied", applied_id: "m1", payload: { slug: "atelier-des-crues" } });
    expect(appliedHref({ kind: "methodologie", quest_id: null, payload: { title: "x", slug: "atelier-des-crues" } })).toBe("/methodologies/atelier-des-crues");
  });

  it("ne marque rien quand la base refuse (limite du jour, structure non administrée)", async () => {
    const { client, calls } = fakeClient({ create_methodology: { data: null, error: { message: "methodology_rate_limited" } } });
    await expect(applyProposal(client, "u1", proposal({ title: "Atelier" }))).rejects.toMatchObject({ message: "methodology_rate_limited" });
    expect(calls.some((c) => c.name === "mark")).toBe(false);
  });

  it("une variante passe par create_variant puis complète sa fiche", async () => {
    const { client, calls } = fakeClient({
      create_variant: { data: { id: "v1", slug: "variante" }, error: null },
      update_methodology: { data: 2, error: null },
    });
    await createProposedMethodology(client, { title: "Variante", variant_of: "m0", description: "pour les enfants", publisher_type: "GUILD", publisher_id: "g1" });
    expect(calls.map((c) => c.name)).toEqual(["create_variant", "update_methodology"]);
    // L'éditrice choisie est transmise : create_variant vérifie que la personne administre la structure.
    expect(calls[0].args).toMatchObject({ p_parent_id: "m0", p_publisher_guild_id: "g1", p_publisher_company_id: null });
    expect(calls[1].args).toMatchObject({ p_methodology_id: "v1", p_description: "pour les enfants", p_topic_ids: ["t-eau"], p_license: null });
  });

  it("n'est jamais publiée par l'assistant seul", async () => {
    expect(mayAutoApply({ kind: "methodologie" }, { auto_kinds: ["besoin", "methodologie"], auto_internal: true })).toBe(false);
    const { client } = fakeClient({});
    await expect(applyProposal(client, "u1", proposal({ title: "Atelier" }), true)).rejects.toThrow(/by hand/);
  });
});
