/**
 * Ce qu'une fiche d'acteur sans gestionnaire reçoit de son propre site (PA, 2026-12-14 : « une brève description,
 * une image (logo) et des catégories »). Sans dépendance Deno : testé par src/lib/__tests__/actorEnrichment.test.ts.
 *
 * Règles (AGENTS.md, champs de contenu) : uniquement ce que le site dit de lui-même, jamais de phrase type ni
 * d'image générée ; sans rien d'utilisable, le champ reste vide. Les catégories sont choisies parmi les thèmes
 * existants (`topics`), jamais créées.
 */
import { decodeEntities, GENERATED_IMAGE, getMetaContent, type SiteReading, usableDescription } from "./site-reading.ts";

// ---------------------------------------------------------------------------------------------------------------
// Brève description
// ---------------------------------------------------------------------------------------------------------------

export const BRIEF_MAX = 300;

/** Coupe un texte à la dernière fin de phrase avant `max` signes, sinon au dernier mot, avec « … ». */
export function clipToSentence(text: string, max = BRIEF_MAX): string {
  const t = text.replace(/\s+/g, " ").trim();
  if (t.length <= max) return t;
  const head = t.slice(0, max);
  const ends = [...head.matchAll(/[.!?…](\s|$)/g)].map((m) => (m.index ?? 0) + 1);
  const lastEnd = ends.length ? ends[ends.length - 1] : 0;
  if (lastEnd >= 60) return head.slice(0, lastEnd).trim();
  return `${head.slice(0, max - 1).replace(/\s+\S*$/, "")}…`;
}

const norm = (s: string | null | undefined) => (s ?? "").toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();

/**
 * La brève description : la description que le site donne de lui-même (balise description ou og:description), sinon
 * son premier vrai paragraphe ; jamais un menu (« Accueil | Contact | … »), un bandeau ou le seul nom du site.
 */
export function briefDescription(site: Pick<SiteReading, "metaDescription" | "paragraph" | "name" | "titleTag">): string | null {
  const candidates = [site.metaDescription, site.paragraph];
  // Une balise description courte ne vaut que s'il n'y a pas de paragraphe.
  if (site.metaDescription && site.metaDescription.length < 40 && site.paragraph) candidates.reverse();
  for (const raw of candidates) {
    const text = usableDescription(decodeEntities(raw ?? null)?.replace(/<[^>]+>/g, " ") ?? null);
    if (!text) continue;
    if ((text.match(/[|•·]/g) ?? []).length >= 2) continue;
    const n = norm(text);
    if (n === norm(site.name) || n === norm(site.titleTag)) continue;
    if (n.split(" ").length < 5) continue;
    return clipToSentence(text);
  }
  return null;
}

// ---------------------------------------------------------------------------------------------------------------
// Logo
// ---------------------------------------------------------------------------------------------------------------

/** Images de partenaires, financeurs ou réseaux sociaux : pas le logo de la structure. */
const NOT_OWN_LOGO = /(partenaire|partner|sponsor|financeur|funder|mecene|client|label|facebook|twitter|instagram|linkedin|youtube|whatsapp|tiktok|payment|paypal|visa|mastercard)/i;

const absolute = (raw: string | null | undefined, baseUrl: string): string | null => {
  if (!raw || raw.startsWith("data:")) return null;
  try {
    const abs = new URL(decodeEntities(raw) ?? raw, baseUrl).href;
    if (!/^https?:/i.test(abs) || GENERATED_IMAGE.test(abs)) return null;
    if (/(pixel|tracking|spacer|blank|1x1|gravatar|emoji|sprite)/i.test(abs)) return null;
    return abs;
  } catch {
    return null;
  }
};

const attr = (tag: string, name: string): string | null =>
  (tag.match(new RegExp(`\\s${name}=["']([^"']+)["']`, "i")) ?? [])[1] ?? null;

/**
 * Les images qui peuvent être le logo, de la plus sûre à la moins sûre : une image marquée « logo » dans l'en-tête,
 * puis ailleurs (hors partenaires et réseaux sociaux), l'icône haute définition (apple-touch-icon), une icône déclarée
 * en SVG ou PNG d'au moins 96 px, puis l'image de partage (og:image). Jamais /favicon.ico deviné : une adresse qu'on
 * n'a pas lue dans la page n'est pas proposée. Chaque adresse est vérifiée avant d'être écrite (imageLoads).
 */
export function logoCandidates(html: string, baseUrl: string, max = 5): string[] {
  const out: string[] = [];
  const add = (raw: string | null | undefined) => {
    const abs = absolute(raw, baseUrl);
    if (abs && !out.includes(abs)) out.push(abs);
  };
  const imgSrc = (tag: string) => attr(tag, "data-src") ?? attr(tag, "src");
  const isLogo = (tag: string) => /logo/i.test(tag) && !NOT_OWN_LOGO.test(tag);

  const header = html.match(/<header\b[\s\S]*?<\/header>/i)?.[0] ?? "";
  for (const m of header.matchAll(/<img\b[^>]*>/gi)) if (isLogo(m[0])) add(imgSrc(m[0]));
  const body = html.replace(/<footer\b[\s\S]*?<\/footer>/gi, " ");
  for (const m of body.matchAll(/<img\b[^>]*>/gi)) if (isLogo(m[0])) add(imgSrc(m[0]));

  for (const m of html.matchAll(/<link\b[^>]*>/gi)) {
    const rel = (attr(m[0], "rel") ?? "").toLowerCase();
    if (rel.includes("apple-touch-icon")) add(attr(m[0], "href"));
  }
  for (const m of html.matchAll(/<link\b[^>]*>/gi)) {
    const rel = (attr(m[0], "rel") ?? "").toLowerCase().split(/\s+/);
    if (!rel.includes("icon")) continue;
    const href = attr(m[0], "href") ?? "";
    const size = Number(((attr(m[0], "sizes") ?? "").match(/(\d+)x\d+/) ?? [])[1] ?? 0);
    if (/\.svg(\?|$)/i.test(href) || /svg/i.test(attr(m[0], "type") ?? "") || size >= 96) add(href);
  }
  add(getMetaContent(html, "og:image"));
  return out.slice(0, max);
}

/** Une réponse d'image réelle : statut correct, type image/*, et pas un pixel vide. */
export function isImageResponse(status: number, contentType: string | null, contentLength: string | null): boolean {
  if (status < 200 || status >= 300) return false;
  if (!/^image\//i.test(contentType ?? "")) return false;
  const len = Number(contentLength ?? NaN);
  return Number.isNaN(len) || len >= 100;
}

// ---------------------------------------------------------------------------------------------------------------
// Catégories : correspondance avec les thèmes existants
// ---------------------------------------------------------------------------------------------------------------

/**
 * Mots qui signalent chaque thème du site (slug de `topics`), en français et en anglais, sans accents. Un mot qui
 * finit par « * » est une racine (« agricultur* » : agriculture, agricultural, agriculteurs) ; les autres se lisent
 * comme des mots ou expressions entiers, pour que « art » ne se lise pas dans « article ». Les mots trop vagues
 * (« accueil », qui est le nom de la page d'accueil, « culture », qui désigne aussi les cultures agricoles,
 * « données », présent dans toutes les mentions légales) sont écartés.
 */
export const TOPIC_KEYWORDS: Record<string, string[]> = {
  adaptability: ["resilien*", "adaptation au changement climatique", "adaptation climatique", "climate adaptation", "adaptabilit*", "adaptive capacity"],
  ai: ["intelligence artificielle", "artificial intelligence", "machine learning", "apprentissage automatique", "deep learning", "llm", "llms", "ia generative", "generative ai", "chatgpt"],
  "arts-culture": ["arts et culture", "art et culture", "arts culture", "culturel*", "arts", "arts vivants", "artist*", "theatre*", "spectacle*", "musique*", "music", "musicien*", "musician*", "danse", "dance", "patrimoine", "heritage", "cinema*", "concert*", "festival*", "musee*", "museum*", "exposition*", "exhibition*", "creation artistique"],
  bioregions: ["bioregion*", "bassin versant", "bassins versants", "watershed*"],
  "carbon-capture": ["captage du carbone", "capture du carbone", "carbon capture", "sequestration du carbone", "sequestration carbone", "carbon sequestration", "stockage du carbone", "stockage de carbone", "puits de carbone", "carbon sink*", "carbon removal", "biochar"],
  "commons-dao": ["communs", "bien commun", "biens communs", "commons", "dao", "daos", "organisation autonome decentralisee", "decentralized autonomous organization"],
  "complex-systems": ["systemes complexes", "complex systems", "complexite", "complexity", "pensee systemique", "systems thinking", "approche systemique", "systemic"],
  csr: ["rse", "responsabilite societale", "responsabilite sociale des entreprises", "corporate social responsibility", "csr", "esg", "b corp", "bcorp", "entreprise a mission", "societe a mission"],
  energy: ["energ*", "photovolta*", "solaire*", "solar", "eolien*", "wind power", "hydrogene", "hydrogen", "biomasse", "biomass", "methanisation", "chaleur renouvelable"],
  governance: ["gouvernance", "governance", "democrat*", "democratie*", "democracy", "participation citoyenne", "citizen participation", "citoyennete", "civic", "civique*", "sociocratie", "holacratie", "sociocracy", "holacracy", "intelligence collective", "politiques publiques", "public policy"],
  healthcare: ["sante", "health*", "soins", "soignant*", "medical*", "medecin*", "hopital*", "hospital*", "bien etre", "well being", "wellbeing", "therap*", "sante mentale", "mental health"],
  "hosting-facilitation": ["facilitat*", "animation d ateliers", "animation de groupe*", "art of hosting", "hospitalite", "hospitality", "lieu d accueil", "accueil de groupes", "seminaires", "retreat*", "co developpement", "cercles de parole"],
  "impact-real-estate": ["immobilier*", "real estate", "fonciere*", "habitat participatif", "habitat partage", "habitat groupe", "habitat leger", "logement*", "housing", "cohousing", "co housing", "community land trust", "bail reel solidaire"],
  "investments-philanthropy": ["philanthrop*", "mecenat", "mecene*", "investissement*", "investment*", "investor*", "investisseur*", "finance solidaire", "finance a impact", "impact investing", "capital risque", "venture capital", "financement participatif", "crowdfunding", "fonds de dotation", "levee de fonds", "fundraising"],
  "journalism-medias": ["journalis*", "media", "medias", "presse", "magazine*", "podcast*", "radio*", "webradio", "television", "documentaire*", "documentary", "reportage*", "maison d edition"],
  "land-regeneration": ["regeneration des sols", "regenerati*", "agroforest*", "reforest*", "reboisement", "restauration ecologique", "ecological restoration", "renaturation", "rewild*", "plantation d arbres", "tree planting", "land restoration", "haies"],
  leadership: ["leadership", "coaching", "coach*", "developpement personnel", "personal development", "mentorat", "mentoring", "management", "dirigeant*"],
  "low-tech": ["low tech", "lowtech", "sobriete*", "sufficiency", "reparation", "repair*", "reemploi", "reuse", "recyclerie*", "ressourcerie*", "fablab*", "fab lab", "atelier velo", "upcycling", "zero dechet", "zero waste"],
  metrics: ["indicateur*", "indicator*", "metrics", "mesure d impact", "mesure de l impact", "evaluation d impact", "impact measurement", "measuring impact", "bilan carbone", "comptabilite ecologique", "comptabilite environnementale", "triple comptabilite", "reporting extra financier", "observatoire*", "kpi", "kpis"],
  "narratives-storytelling": ["recit*", "storytelling", "narrati*", "conteur*", "conteuse*", "imaginaires", "nouveaux imaginaires", "fiction*", "ecriture", "writing"],
  "new-agriculture": ["agricultur*", "agriculteur*", "agricole*", "agroecolog*", "agro ecolog*", "permaculture*", "maraich*", "paysan*", "ferme", "fermes", "farm*", "alimentation", "food", "circuit court", "circuits courts", "semence*", "elevage*", "viticult*", "apicult*", "potager*", "jardin*", "amap", "amaps", "souverainete alimentaire", "food system*", "systemes alimentaires", "projet alimentaire territorial"],
  "new-economic-models": ["economie sociale et solidaire", "ess", "economie circulaire", "circular economy", "cooperative*", "scic", "scop", "monnaie locale", "monnaies locales", "local currency", "economie de la fonctionnalite", "economie collaborative", "sharing economy", "commerce equitable", "fair trade", "entrepreneuriat social", "social entrepreneur*", "social enterprise*", "entreprise sociale", "economie regenerative", "regenerative economy", "doughnut economics", "economie du donut", "post croissance", "decroissance", "degrowth"],
  "new-gatherings": ["rassemblement*", "gathering*", "forum ouvert", "open space technology", "unconference", "barcamp", "hackathon*", "universite d ete", "summer camp", "rencontres"],
  "open-data-technology": ["open data", "donnees ouvertes", "open source", "logiciel libre", "logiciels libres", "free software", "numerique*", "digital", "technolog*", "civic tech", "civictech", "data science", "science des donnees", "cartographie*", "mapping"],
  "regenerative-crypto": ["blockchain*", "crypto*", "web3", "token*", "refi", "regenerative finance", "nft", "nfts", "smart contract*", "defi"],
  "symbiotic-living": ["biodiversit*", "vivant", "living systems", "nature", "faune", "flore", "wildlife", "especes", "species", "biomimet*", "biomimicry", "ecolog*", "naturaliste*", "protection de la nature", "pollinisat*", "pollinat*", "abeille*"],
  "territorial-innovation": ["territoire*", "territorial*", "territory", "territories", "developpement local", "local development", "revitalisation", "ruralite", "rural*", "collectivite*", "projet de territoire", "attractivite", "smart city", "urbanisme", "mobilit*"],
  "third-spaces": ["tiers lieu*", "tiers lieux", "third place*", "third space*", "coworking*", "co working", "fablab*", "fab lab", "makerspace*", "hackerspace*", "friche*", "lieu hybride", "lieux hybrides", "espace partage", "cafe associatif", "repair cafe"],
  "transformative-education": ["education*", "educati*", "pedagog*", "formation*", "apprentissage*", "learning", "school*", "ecole*", "enseign*", "teaching", "teacher*", "universit*", "etudiant*", "student*", "education populaire", "mooc", "training"],
  "water-soils": ["eau", "eaux", "water", "sols", "sol vivant", "vie du sol", "qualite des sols", "soil*", "riviere*", "river*", "zone humide", "zones humides", "wetland*", "hydrolog*", "assainissement", "nappe phreatique", "irrigation", "ruissellement", "erosion", "compost*", "milieux aquatiques", "ocean*", "littoral"],
};

/** Minuscules, sans accents, signes remplacés par des espaces : la forme sous laquelle textes et mots se comparent. */
export function normalizeForMatch(text: string): string {
  return ` ${text
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim()} `;
}

const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** L'expression d'un mot-clé : mot ou expression entière, ou racine si elle finit par « * ». */
export function keywordPattern(keyword: string): RegExp {
  const stem = keyword.endsWith("*");
  const body = normalizeForMatch(stem ? keyword.slice(0, -1) : keyword).trim().split(" ").map(escapeRe).join(" ");
  return new RegExp(` ${body}${stem ? "[a-z0-9]*" : ""}(?= )`, "g");
}

const countIn = (text: string, re: RegExp, cap: number): number => {
  re.lastIndex = 0;
  let n = 0;
  while (n < cap && re.exec(text)) n++;
  return n;
};

export interface TopicRow {
  id: string;
  slug: string;
  name: string;
  universe_type?: string | null;
  is_deleted?: boolean | null;
}

export interface TopicMatch {
  id: string;
  slug: string;
  score: number;
}

/** Ce qui compte pour reconnaître les thèmes : le texte « fort » (nom, titre, description, mots-clés, titres h1/h2) et le texte des pages lues. */
export function topicTexts(site: Pick<SiteReading, "name" | "titleTag" | "ogTitle" | "metaDescription" | "metaKeywords" | "headings" | "text">): { strong: string; body: string } {
  const strong = [site.name, site.titleTag, site.ogTitle, site.metaDescription, site.metaKeywords, ...(site.headings ?? [])]
    .filter(Boolean).join(" . ");
  return { strong: normalizeForMatch(strong), body: normalizeForMatch(site.text ?? "") };
}

export const STRONG_WEIGHT = 3;
export const MIN_TOPIC_SCORE = 4;
export const MAX_TOPICS = 3;

/**
 * Les thèmes d'une structure, parmi ceux qui existent (`topics`, univers « impact », non supprimés) :
 *   - chaque thème a ses mots (TOPIC_KEYWORDS, par slug) ; un thème sans liste se reconnaît à son nom ;
 *   - un mot compte 3 points par apparition dans le texte fort (2 au plus) et 1 point par apparition dans les pages
 *     (3 au plus), pour qu'un mot répété ne suffise pas ;
 *   - un thème est retenu à partir de 4 points et d'au moins un quart du score du meilleur ; 3 thèmes au plus.
 * Jamais un thème qui n'est pas dans `topics` : la liste vient de la base.
 */
export function matchTopics(texts: { strong: string; body: string }, topics: TopicRow[], max = MAX_TOPICS): TopicMatch[] {
  const scored: TopicMatch[] = [];
  for (const t of topics) {
    if (t.is_deleted || (t.universe_type && t.universe_type !== "impact")) continue;
    const keywords = TOPIC_KEYWORDS[t.slug] ?? [t.name];
    let score = 0;
    for (const kw of keywords) {
      const re = keywordPattern(kw);
      score += STRONG_WEIGHT * countIn(texts.strong, re, 2) + countIn(texts.body, re, 3);
    }
    if (score >= MIN_TOPIC_SCORE) scored.push({ id: t.id, slug: t.slug, score });
  }
  scored.sort((a, b) => b.score - a.score || a.slug.localeCompare(b.slug));
  const best = scored[0]?.score ?? 0;
  return scored.filter((m) => m.score * 4 >= best).slice(0, max);
}

// ---------------------------------------------------------------------------------------------------------------
// Ce qui manque à la fiche
// ---------------------------------------------------------------------------------------------------------------

export interface EnrichmentNeeds {
  description: boolean;
  logo: boolean;
  topics: boolean;
}

/** Un champ vide : rien, des espaces, ou une image générée (qui n'est pas une image de la structure). */
export function needsOf(company: { description?: string | null; logo_url?: string | null }, topicCount: number): EnrichmentNeeds {
  return {
    description: !(company.description ?? "").trim(),
    logo: !(company.logo_url ?? "").trim() || GENERATED_IMAGE.test(company.logo_url ?? ""),
    topics: topicCount === 0,
  };
}
