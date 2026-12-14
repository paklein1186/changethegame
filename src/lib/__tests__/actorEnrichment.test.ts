import { describe, expect, it } from "vitest";
import {
  briefDescription, clipToSentence, isImageResponse, keywordPattern, logoCandidates, matchTopics, needsOf,
  normalizeForMatch, topicTexts, TOPIC_KEYWORDS, type TopicRow,
} from "../../../supabase/functions/_shared/actor-enrichment";
import { chunked } from "@/lib/actorEnrichment";

// Les thèmes tels qu'ils sont en base (slugs réels), plus une Maison de l'univers créatif et un thème supprimé.
const TOPICS: TopicRow[] = [
  { id: "t-agri", slug: "new-agriculture", name: "New Agriculture", universe_type: "impact" },
  { id: "t-tiers", slug: "third-spaces", name: "Third Spaces", universe_type: "impact" },
  { id: "t-edu", slug: "transformative-education", name: "Transformative Education", universe_type: "impact" },
  { id: "t-arts", slug: "arts-culture", name: "Arts & Culture", universe_type: "impact" },
  { id: "t-energy", slug: "energy", name: "Energy", universe_type: "impact" },
  { id: "t-water", slug: "water-soils", name: "Water & Soils", universe_type: "impact" },
  { id: "t-open", slug: "open-data-technology", name: "Open Data & Technology", universe_type: "impact" },
  { id: "t-sound", slug: "house-of-sound", name: "House of Sound", universe_type: "creative" },
  { id: "t-old", slug: "old-theme", name: "Permaculture", universe_type: "impact", is_deleted: true },
  { id: "t-new", slug: "mobilites-douces", name: "Mobilités douces", universe_type: "impact" },
];

type SiteTexts = Parameters<typeof topicTexts>[0];
const site = (over: Partial<SiteTexts> = {}): SiteTexts => ({
  name: null, titleTag: null, ogTitle: null, metaDescription: null, metaKeywords: null, headings: [], text: "", ...over,
});

describe("brève description", () => {
  it("prend la description que le site donne de lui-même, coupée à la phrase", () => {
    const long = "La Ferme des Possibles forme de nouveaux paysans en maraîchage biologique. " +
      "Elle accueille des chantiers participatifs, des classes et des stages tout au long de l'année. " +
      "Son école propose des parcours longs pour les personnes en reconversion, avec des fermes partenaires dans tout le département. " +
      "Elle vend aussi ses légumes en circuit court.";
    const d = briefDescription({ metaDescription: long, paragraph: null, name: "Ferme des Possibles", titleTag: null });
    expect(d!.length).toBeLessThanOrEqual(300);
    expect(d!.endsWith(".")).toBe(true);
    expect(long.startsWith(d!)).toBe(true);
  });

  it("préfère un vrai paragraphe à une balise description trop courte", () => {
    expect(briefDescription({
      metaDescription: "Ferme des Possibles, Yonne.",
      paragraph: "Un tiers-lieu agricole qui forme de nouveaux paysans et accueille le public toute l'année.",
      name: "Ferme des Possibles", titleTag: null,
    })).toBe("Un tiers-lieu agricole qui forme de nouveaux paysans et accueille le public toute l'année.");
  });

  it("n'écrit ni menu, ni bandeau, ni le seul nom du site : sinon rien", () => {
    expect(briefDescription({ metaDescription: "Accueil | Nos actions | Contact | Adhérer à l'association", paragraph: null, name: null, titleTag: null })).toBeNull();
    expect(briefDescription({ metaDescription: "Just another WordPress site", paragraph: null, name: null, titleTag: null })).toBeNull();
    expect(briefDescription({ metaDescription: "Association Ferme des Possibles de l'Yonne", paragraph: null, name: "Association Ferme des Possibles de l'Yonne", titleTag: null })).toBeNull();
    expect(briefDescription({ metaDescription: null, paragraph: null, name: "X", titleTag: null })).toBeNull();
  });

  it("coupe au dernier mot quand aucune phrase ne finit assez tôt", () => {
    const t = clipToSentence("mot ".repeat(100), 50);
    expect(t.length).toBeLessThanOrEqual(50);
    expect(t.endsWith("…")).toBe(true);
  });
});

describe("logo", () => {
  const base = "https://www.ferme.example/fr/";
  it("propose d'abord le logo de l'en-tête, jamais ceux des partenaires, ni une image générée ou devinée", () => {
    const html = `<head><link rel="icon" href="/favicon.ico"><link rel="apple-touch-icon" href="/apple.png">
      <link rel="icon" type="image/svg+xml" href="/icon.svg"><meta property="og:image" content="https://cdn.example/partage.jpg"></head>
      <body><header><img class="site-logo" src="img/logo-ferme.png"></header>
      <img src="/partenaires/logo-region.png" alt="Logo partenaire Région">
      <img src="https://api.dicebear.com/7.x/initials/svg?seed=F" alt="logo">
      <footer><img src="/logo-footer.png" alt="logo"></footer></body>`;
    expect(logoCandidates(html, base)).toEqual([
      "https://www.ferme.example/fr/img/logo-ferme.png",
      "https://www.ferme.example/apple.png",
      "https://www.ferme.example/icon.svg",
      "https://cdn.example/partage.jpg",
    ]);
  });

  it("sans rien dans la page, ne devine pas /favicon.ico", () => {
    expect(logoCandidates("<html><body><p>Rien</p></body></html>", base)).toEqual([]);
  });

  it("ne retient qu'une vraie image", () => {
    expect(isImageResponse(200, "image/png", "5120")).toBe(true);
    expect(isImageResponse(200, "image/svg+xml", null)).toBe(true);
    expect(isImageResponse(200, "text/html", "5120")).toBe(false);
    expect(isImageResponse(404, "image/png", "5120")).toBe(false);
    expect(isImageResponse(200, "image/gif", "43")).toBe(false);
  });
});

describe("thèmes : correspondance avec les thèmes existants", () => {
  it("chaque slug de la table a ses mots, et les mots se lisent entiers ou comme racines", () => {
    expect(Object.keys(TOPIC_KEYWORDS)).toHaveLength(30);
    const art = keywordPattern("arts");
    expect(normalizeForMatch("Nos articles").match(art)).toBeNull();
    expect(normalizeForMatch("Les arts vivants").match(art)).not.toBeNull();
    expect(normalizeForMatch("Agriculture et agricultural").match(keywordPattern("agricultur*"))).toHaveLength(2);
    expect(normalizeForMatch("Un tiers-lieu rural").match(keywordPattern("tiers lieu*"))).not.toBeNull();
    expect(normalizeForMatch("L'énergie citoyenne").match(keywordPattern("energ*"))).not.toBeNull();
  });

  it("reconnaît une ferme-école en tiers-lieu", () => {
    const m = matchTopics(topicTexts(site({
      name: "Ferme des Possibles",
      metaDescription: "Tiers-lieu agricole et ferme-école en agroécologie.",
      headings: ["Nos formations", "Le maraîchage"],
      text: "La ferme forme des paysans. Maraîchage biologique, permaculture, circuits courts. Le tiers-lieu accueille un café associatif.",
    })), TOPICS);
    expect(m[0].slug).toBe("new-agriculture");
    expect(m.map((x) => x.slug).sort()).toEqual(["new-agriculture", "third-spaces", "transformative-education"]);
  });

  it("ne lit pas un thème dans un mot voisin ni dans les mentions légales", () => {
    const m = matchTopics(topicTexts(site({
      name: "Cabinet comptable", metaDescription: "Nos articles et actualités",
      text: "Protection des données personnelles. Agriculture mentionnée une fois.",
    })), TOPICS);
    expect(m).toEqual([]);
  });

  it("ne garde que les thèmes nettement présents, trois au plus", () => {
    const m = matchTopics(topicTexts(site({
      metaDescription: "Coopérative d'énergie solaire citoyenne",
      headings: ["Photovoltaïque", "Énergie renouvelable"],
      text: "énergie énergie énergie solaire photovoltaïque. Une fois : école.",
    })), TOPICS);
    expect(m.map((x) => x.slug)).toEqual(["energy"]);
  });

  it("ne choisit que dans la liste fournie : ni Maison créative, ni thème supprimé ; un thème sans mots se lit à son nom", () => {
    const m = matchTopics(topicTexts(site({
      metaDescription: "Mobilités douces et musique : permaculture pour tous.",
      headings: ["Mobilités douces"], text: "musique musique",
    })), TOPICS);
    expect(m.map((x) => x.id)).not.toContain("t-sound");
    expect(m.map((x) => x.id)).not.toContain("t-old");
    expect(m.map((x) => x.id)).toContain("t-new");
    expect(matchTopics(topicTexts(site({ metaDescription: "Agriculture paysanne" })), [])).toEqual([]);
  });
});

describe("ce qui manque à une fiche", () => {
  it("un champ vide, des espaces ou une image générée sont à compléter ; un champ rempli jamais", () => {
    expect(needsOf({ description: "  ", logo_url: "https://api.dicebear.com/7.x/x.svg" }, 0)).toEqual({ description: true, logo: true, topics: true });
    expect(needsOf({ description: "Déjà écrite par la structure.", logo_url: "https://ferme.example/logo.png" }, 2))
      .toEqual({ description: false, logo: false, topics: false });
  });
});

describe("lot des admins", () => {
  it("découpe les fiches par appels de dix", () => {
    const ids = Array.from({ length: 23 }, (_, i) => `c${i}`);
    expect(chunked(ids, 10).map((c) => c.length)).toEqual([10, 10, 3]);
    expect(chunked([], 10)).toEqual([]);
  });
});
