import { describe, expect, it } from "vitest";
import {
  bboxTileUrl, climateSummary, dateLabel, datedPlaces, defaultView, distanceKm, freeLicence, geologicPeriod, historySection, introduction,
  normalizePoint, planningFrom, pointFromParams, risksFrom, shorten, terrariumAltitude, tilePixel, viewsFor,
} from "@/lib/placePoint";

describe("le point choisi", () => {
  it("se lit dans l'adresse, et un point absent ou faux est ignoré", () => {
    expect(pointFromParams(new URLSearchParams("lat=47.79&lon=3.57"))).toEqual({ lat: 47.79, lon: 3.57 });
    expect(pointFromParams(new URLSearchParams("lat=&lon="))).toBeNull();
    expect(pointFromParams(new URLSearchParams("lat=abc&lon=3"))).toBeNull();
    expect(pointFromParams(new URLSearchParams("lat=95&lon=3"))).toBeNull();
  });
  it("ramène une longitude au-delà de 180° quand la carte s'est répétée", () => {
    expect(normalizePoint(10, 363.57)).toEqual({ lat: 10, lon: 3.57 });
    expect(normalizePoint(10, -190)).toEqual({ lat: 10, lon: 170 });
  });
  it("mesure les distances", () => {
    expect(distanceKm({ lat: 48.8566, lon: 2.3522 }, { lat: 50.8503, lon: 4.3517 })).toBeCloseTo(264, -1);
  });
});

describe("les vues", () => {
  const now = new Date("2027-01-02T10:00:00Z");
  const ids = (country: string | null, codes: string[]) => viewsFor({ country, codes }, now).map((v) => v.id);
  it("suivent le pays : archives de l'IGN en France, du SPW en Wallonie, satellite partout", () => {
    expect(ids("FR", ["FR-89", "FR"])).toContain("fr1950");
    expect(ids("BE", ["BE-WNA", "BE-WAL", "BE"])).toContain("ferraris");
    expect(ids("BE", ["BE-BRU", "BE"])).toEqual(["sentinel2016", "sentinel2017", "daily"]);
    expect(viewsFor(null, now)).toHaveLength(3);
  });
  it("ouvrent sur la photo récente, sinon le satellite", () => {
    expect(defaultView(viewsFor({ country: "FR", codes: [] }, now)).id).toBe("latest");
    expect(defaultView(viewsFor(null, now)).id).toBe("sentinel2017");
  });
  it("prennent l'image quotidienne d'il y a deux jours", () => {
    expect(viewsFor(null, now).at(-1)?.url).toContain("/2026-12-31/");
  });
  it("calculent l'emprise d'une tuile", () => {
    const bbox = new URL(bboxTileUrl("https://x.test/export", 1, 0, 1)).searchParams.get("bbox")!.split(",").map(Number);
    expect(bbox[0]).toBeCloseTo(0); expect(bbox[1]).toBeCloseTo(0); expect(bbox[2]).toBeCloseTo(20037508.34, 1); expect(bbox[3]).toBeCloseTo(20037508.34, 1);
  });
});

describe("l'histoire", () => {
  const text = "Auxerre est une commune.\n\n\n== Géographie ==\nAu nord.\n\n== Histoire ==\n\n=== Antiquité ===\nUne ville gallo-romaine.\n\n=== Moyen Âge ===\nUn comté.\n\n== Économie ==\nDu vin.";
  it("garde la partie Histoire, sous-parties comprises, et rien d'autre", () => {
    expect(historySection(text)).toBe("Une ville gallo-romaine.\nUn comté.");
    expect(historySection("Sans titre")).toBe("");
    expect(introduction(text)).toBe("Auxerre est une commune.");
  });
  it("coupe à une phrase entière", () => {
    expect(shorten("Une première phrase. Une seconde bien trop longue", 30)).toBe("Une première phrase.");
  });
  it("garde une date par lieu et écarte les lieux sans nom ou à date trop vague", () => {
    const row = (i: string, label: string, d: string, p: string) => ({ i: { value: `http://www.wikidata.org/entity/${i}` }, iLabel: { value: label }, d: { value: d }, p: { value: p } });
    expect(datedPlaces([
      row("Q1", "Abbaye", "1215-01-01T00:00:00Z", "9"), row("Q1", "Abbaye", "1100-01-01T00:00:00Z", "7"),
      row("Q2", "Q2", "1900-01-01T00:00:00Z", "9"), row("Q3", "Grotte", "-0500-01-01T00:00:00Z", "6"), row("Q4", "Temple", "-0050-01-01T00:00:00Z", "9"),
    ]).map((d) => [d.label, d.year])).toEqual([["Temple", -50], ["Abbaye", 1100]]);
  });
  it("n'affiche pas un siècle comme une année exacte", () => {
    expect(dateLabel({ year: 801, precision: 7 }, "fr")).toBe("IXe s.");
    expect(dateLabel({ year: 1200, precision: 7 }, "fr")).toBe("XIIe s.");
    expect(dateLabel({ year: 1101, precision: 7 }, "en")).toBe("12th c.");
    expect(dateLabel({ year: 1890, precision: 8 }, "fr")).toBe("vers 1890");
    expect(dateLabel({ year: -50, precision: 9 }, "fr")).toBe("50 av. J.-C.");
  });
});

describe("terrain, climat et licences", () => {
  it("compare les dix dernières années à 1981-2000, sans les valeurs manquantes", () => {
    const t: Record<string, number> = {}, r: Record<string, number> = {};
    for (let y = 1981; y <= 2025; y++) { t[`${y}13`] = y <= 2000 ? 10 : 11.5; t[`${y}01`] = 2; r[`${y}13`] = 2; }
    t["202613"] = -999;
    const c = climateSummary(t, r)!;
    expect([c.from, c.to]).toEqual([2016, 2025]);
    expect(c.warming).toBeCloseTo(1.5); expect(c.rain).toBeCloseTo(730.5);
    expect(climateSummary({}, {})).toBeNull();
  });
  it("nomme la période géologique", () => {
    expect(geologicPeriod(163.5, 145)).toBe("jurassic");
    expect(geologicPeriod(2000, 1800)).toBe("precambrian");
  });
  it("trouve la tuile de relief et lit l'altitude", () => {
    expect(tilePixel({ lat: 47.79, lon: 3.57 }, 14)).toMatchObject({ x: 8354, y: 5709 });
    expect(terrariumAltitude(128, 119, 0)).toBe(119);
  });
  it("écarte les photos non commerciales ou sans licence", () => {
    expect(["cc-by", "CC BY-SA 4.0", "cc0", "Public domain"].map(freeLicence)).toEqual([true, true, true, true]);
    expect(["cc-by-nc", "CC BY-ND 2.0", null, "", "GFDL"].map(freeLicence)).toEqual([false, false, false, false, false]);
  });
});

describe("urbanisme et risques", () => {
  const f = (id: string, properties: Record<string, unknown>) => ({ id, properties });
  it("lit la zone, le document et regroupe les servitudes sans doublon, risques d'abord", () => {
    const u = planningFrom([
      f("zone_urba.1", { libelle: "UM", libelong: "UM : Zone urbaine mixte, faubourgs", typezone: "U", datvalid: "20250626", gpu_doc_id: "abc" }),
      f("document.1", { du_type: "PLU", gpu_doc_id: "abc" }), f("municipality.1", { is_rnu: false }),
      f("assiette_sup_s.1", { suptype: "ac1", nomsuplitt: "Temple" }), f("assiette_sup_s.2", { suptype: "ac1", nomsuplitt: "Abbaye" }), f("assiette_sup_s.3", { suptype: "ac1", nomsuplitt: "Temple" }),
      f("assiette_sup_s.4", { suptype: "pm1", nomsuplitt: null }), f("assiette_sup_s.5", { suptype: "PT2", nomsuplitt: "" }),
    ]);
    expect(u.zone).toEqual({ code: "UM", name: "Zone urbaine mixte, faubourgs", type: "U" });
    expect(u.approved).toBe("2025-06-26");
    expect(u.document?.url).toContain("documentId=abc");
    expect(u.easements).toEqual([{ type: "pm1", known: true, names: [] }, { type: "ac1", known: true, names: ["Abbaye", "Temple"] }, { type: "pt2", known: false, names: [] }]);
  });
  it("distingue l'absence de document du règlement national", () => {
    expect(planningFrom([])).toMatchObject({ zone: null, document: null, nationalRules: false });
    expect(planningFrom([f("municipality.1", { is_rnu: true })]).nationalRules).toBe(true);
  });
  it("met d'abord les risques à l'adresse et ne prend pas une réponse vide pour « aucun risque »", () => {
    const list = risksFrom({
      risquesNaturels: { inondation: { present: true, libelle: "Inondation", libelleStatutCommune: "Risque Existant", libelleStatutAdresse: "Risque Inexistant" }, seisme: { present: false, libelle: "Séisme" } },
      risquesTechnologiques: { icpe: { present: true, libelle: "Installations classées", libelleStatutCommune: "Risque Existant", libelleStatutAdresse: "Risque Existant" } },
    });
    expect(list.map((r) => [r.key, r.here])).toEqual([["icpe", true], ["inondation", false]]);
    expect(() => risksFrom({})).toThrow();
  });
});
