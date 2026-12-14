import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import fr from "@/i18n/fr.json";
import en from "@/i18n/en.json";
import {
  EMPTY_FILTERS, FACET_KINDS, audienceOptions, canEditMethodology, documentPath, facetCounts, usedFacetKeys, facetLabel, filterMethodologies, methodologyErrorKey, parseAudiences,
  sortPractitioners, toggleFacet, type MethodologyListItem, type PractitionerRow,
} from "../methodologies";

const SQL = readFileSync("supabase/migrations/20270117230000_methodologies.sql", "utf8");

const item = (over: Partial<MethodologyListItem>): MethodologyListItem => ({
  id: "m", slug: "m", title: "Fresque", summary: null, cover_image_url: null, parent_id: null, audiences: [],
  topic_ids: [], facets: [], practitioners: 0, recognised: 0, ...over,
});

describe("méthodologies : filtres de la liste", () => {
  const items = [
    item({ id: "a", title: "Fresque des inondations", topic_ids: ["t1"], audiences: ["Élus"],
      facets: [{ kind: "hazard", code: "inondation" }, { kind: "scale", code: "collectif" }] }),
    item({ id: "b", title: "Atelier sécheresse", topic_ids: ["t2"], facets: [{ kind: "hazard", code: "secheresse" }] }),
  ];

  it("cherche sans casse ni accents", () => {
    expect(filterMethodologies(items, { ...EMPTY_FILTERS, search: "secheresse" }).map((m) => m.id)).toEqual(["b"]);
  });

  it("une valeur parmi celles d'une même sorte, toutes les sortes choisies", () => {
    const either = [{ kind: "hazard" as const, code: "inondation" }, { kind: "hazard" as const, code: "secheresse" }];
    expect(filterMethodologies(items, { ...EMPTY_FILTERS, facets: either })).toHaveLength(2);
    expect(filterMethodologies(items, { ...EMPTY_FILTERS, facets: [...either, { kind: "scale", code: "collectif" }] })
      .map((m) => m.id)).toEqual(["a"]);
  });

  it("maisons et public visé", () => {
    expect(filterMethodologies(items, { ...EMPTY_FILTERS, topicIds: ["t2"] }).map((m) => m.id)).toEqual(["b"]);
    expect(filterMethodologies(items, { ...EMPTY_FILTERS, audience: "elus" }).map((m) => m.id)).toEqual(["a"]);
  });

  it("toggleFacet ajoute puis retire", () => {
    const one = toggleFacet([], { kind: "scale", code: "individu" });
    expect(one).toHaveLength(1);
    expect(toggleFacet(one, { kind: "scale", code: "individu" })).toEqual([]);
  });
});

describe("méthodologies : saisie", () => {
  it("public visé : dédoublonné sans casse, 12 au plus", () => {
    expect(parseAudiences("Élus, élus ; Habitants\n, ")).toEqual(["Élus", "Habitants"]);
    expect(parseAudiences(Array.from({ length: 20 }, (_, i) => `p${i}`).join(","))).toHaveLength(12);
  });

  it("un fichier se range toujours sous le dossier de la méthodologie", () => {
    expect(documentPath("abc", "Guide d'Animation (v2).PDF", 1)).toBe("abc/1-guide-d-animation-v2-.pdf");
    expect(documentPath("abc", "../../x", 1).startsWith("abc/1-")).toBe(true);
  });

  it("libellé d'une facette dans la langue de l'écran", () => {
    const f = { code: "canicule", label_i18n: { fr: "Canicule", en: "Heatwave" } };
    expect(facetLabel(f, "en")).toBe("Heatwave");
    expect(facetLabel(f, "fr-FR")).toBe("Canicule");
    expect(facetLabel({ code: "x", label_i18n: null }, "en")).toBe("x");
  });

  it("chaque erreur de la base a son texte, en français et en anglais", () => {
    const codes = [...new Set(SQL.match(/'(methodology_[a-z_]+)'/g)!.map((s) => s.slice(1, -1)))]
      .filter((c) => !c.startsWith("methodology_is_") && !["methodology_quests"].includes(c));
    const frErrors = (fr as any).methodologies.errors as Record<string, string>;
    const enErrors = (en as any).methodologies.errors as Record<string, string>;
    for (const code of codes) {
      expect(methodologyErrorKey(`ERROR: ${code}`)).toBe(`methodologies.errors.${code}`);
      expect(frErrors[code], code).toBeTruthy();
      expect(enErrors[code], code).toBeTruthy();
    }
    expect(methodologyErrorKey("boom")).toBe("methodologies.errors.generic");
  });
});

describe("méthodologies : droits affichés (la base décide)", () => {
  const original: { created_by: string; parent_id: string | null; detached_from_id: string | null } = { created_by: "c", parent_id: null, detached_from_id: null };
  it("l'original : ses gardien·nes, pas son créateur retiré", () => {
    expect(canEditMethodology(original, ["s"], "s")).toBe(true);
    expect(canEditMethodology(original, ["s"], "c")).toBe(false);
    expect(canEditMethodology(original, ["s"], "x", true)).toBe(true);
    expect(canEditMethodology(original, ["s"], null)).toBe(false);
  });
  it("une variante : aussi sa créatrice ou son créateur, même détachée", () => {
    expect(canEditMethodology({ ...original, parent_id: "p" }, [], "c")).toBe(true);
    expect(canEditMethodology({ ...original, detached_from_id: "p" }, [], "c")).toBe(true);
  });
  it("praticien·nes : reconnu·es d'abord", () => {
    const rows: PractitionerRow[] = [
      { user_id: "a", status: "declared", note: null, recognised_at: null, show_on_entities: false },
      { user_id: "b", status: "recognised", note: null, recognised_at: "2026-12-01", show_on_entities: false },
    ];
    expect(sortPractitioners(rows).map((r) => r.user_id)).toEqual(["b", "a"]);
  });
});

describe("méthodologies : la base", () => {
  it("aucune écriture directe : lecture seule pour les comptes et les visiteurs", () => {
    expect(SQL).toContain("REVOKE INSERT, UPDATE, DELETE, TRUNCATE ON public.methodology_facets, public.methodologies");
    expect(SQL).not.toMatch(/CREATE POLICY [^;]+ON public\.methodolog[a-z_]+ FOR (INSERT|UPDATE|DELETE|ALL)/);
  });

  it("l'historique est en ajout seul et la conversion réservée aux admins de la plateforme", () => {
    expect(SQL).toContain("CREATE TRIGGER methodology_versions_append_only BEFORE UPDATE ON public.methodology_versions");
    expect(SQL).toMatch(/convert_methodology_quests\(\)[\s\S]+?methodology_is_platform_admin\(v_uid\)/);
    expect(SQL).toContain("result := 'skipped_not_public'");
  });

  it("l'affichage sur les pages des structures suit l'accord de la personne", () => {
    expect(SQL).toContain("show_on_entities boolean NOT NULL DEFAULT false");
    expect(SQL).toContain("JOIN public.methodology_practitioners pr ON pr.user_id = mb.user_id AND pr.show_on_entities");
  });

  it("le repli français des notifications suit fr.json", () => {
    const notif = fr.notif as unknown as Record<string, { title: string; body: string }>;
    const notifEn = en.notif as unknown as Record<string, { title: string; body: string }>;
    for (const key of ["methodologyPracticeDeclared", "methodologyPracticeRecognised", "methodologyStewardAdded"]) {
      const line = SQL.match(new RegExp(`\\('${key}', '((?:[^']|'')*)', '((?:[^']|'')*)'\\)`));
      expect(line, key).not.toBeNull();
      expect(line![1].replace(/''/g, "'")).toBe(notif[key].title);
      expect(line![2].replace(/''/g, "'")).toBe(notif[key].body);
      expect(notifEn[key]?.title, key).toBeTruthy();
      expect(SQL).toContain(`'${key}'`);
    }
  });

  it("les textes des notifications reprennent ceux de 20270117200000", () => {
    const previous = readFileSync("supabase/migrations/20270117200000_college_seats.sql", "utf8");
    for (const key of ["collegeDesignated", "collegeSeatsEnded", "opportunityLead", "comment"]) {
      const line = previous.match(new RegExp(`\\('${key}', '(?:[^']|'')*', '(?:[^']|'')*'\\)`))![0];
      expect(SQL).toContain(line);
    }
  });
});

describe("facettes ajoutées le 2026-12-14", () => {
  const MORE = readFileSync("supabase/migrations/20270118190000_methodology_facets_more.sql", "utf8");
  it("rapport au climat et conditions d'usage existent côté base et côté écran", () => {
    expect(FACET_KINDS).toEqual(["approach", "hazard", "scale", "duration", "usage"]);
    expect(MORE).toMatch(/CHECK \(kind IN \('hazard', 'scale', 'duration', 'approach', 'usage'\)\)/);
    for (const code of ["comprendre", "attenuer", "adapter", "emotions", "decider", "libre", "licence", "commercial", "lieu"]) {
      expect(MORE).toContain(`'${code}'`);
    }
  });
});

describe("méthodologies : nombres derrière les filtres", () => {
  const row = (id: string, facets: { kind: string; code: string }[], audiences: string[] = []) =>
    ({ id, slug: id, title: id, summary: null, cover_image_url: null, parent_id: null, audiences, topic_ids: [],
      facets, practitioners: 0, recognised: 0 }) as any;
  const list = [
    row("a", [{ kind: "scale", code: "collectif" }, { kind: "usage", code: "libre" }], ["enfants", "jeunes"]),
    row("b", [{ kind: "scale", code: "individu" }, { kind: "usage", code: "libre" }], ["Enfants"]),
    row("c", [{ kind: "scale", code: "collectif" }, { kind: "usage", code: "commercial" }], ["élus"]),
  ];

  it("compte chaque valeur sans tenir compte de la sélection de sa propre facette", () => {
    const f = { ...EMPTY_FILTERS, facets: [{ kind: "scale", code: "collectif" }] } as any;
    const counts = facetCounts(list, f);
    expect(counts.get("scale:collectif")).toBe(2);
    expect(counts.get("scale:individu")).toBe(1);
    expect(counts.get("usage:libre")).toBe(1);
    expect(counts.get("usage:commercial")).toBe(1);
  });

  it("ne propose que les valeurs portées par une fiche", () => {
    expect([...usedFacetKeys(list)].sort()).toEqual(["scale:collectif", "scale:individu", "usage:commercial", "usage:libre"]);
  });

  it("liste les publics réels, une fois chacun, du plus fréquent au moins fréquent", () => {
    const options = audienceOptions(list, { ...EMPTY_FILTERS, facets: [{ kind: "usage", code: "libre" }] } as any);
    expect(options.map((o) => [o.value, o.total, o.count])).toEqual([["enfants", 2, 2], ["élus", 1, 0], ["jeunes", 1, 1]]);
  });
});
