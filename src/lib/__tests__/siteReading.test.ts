import { afterEach, describe, expect, it, vi } from "vitest";
import {
  firstParagraph, isBlockedHost, isReadableUrl, pagesToRead, readSite, safeFetch, usableDescription,
  type FetchedPage,
} from "../../../supabase/functions/_shared/site-reading";

// Lecture des sites partagée par scrape-entity et enrich-actor-company (2026-12-14).
describe("protection SSRF", () => {
  it("garde les listes de blocage existantes et ferme toute la boucle locale", () => {
    for (const h of ["localhost", "127.0.0.1", "127.0.0.2", "0.0.0.0", "10.1.2.3", "172.16.0.1", "192.168.1.1",
      "169.254.169.254", "169.254.1.1", "100.64.0.1", "metadata.google.internal", "[::1]", "fd12:3456::1", "LOCALHOST."]) {
      expect(isBlockedHost(h), h).toBe(true);
    }
    for (const h of ["example.org", "172.32.0.1", "100.128.0.1", "fermes-test.fr"]) expect(isBlockedHost(h), h).toBe(false);
  });

  it("ne lit que du http(s) vers un hôte public", () => {
    expect(isReadableUrl("https://ferme.example/accueil")).toBe(true);
    expect(isReadableUrl("http://[::1]:8080/")).toBe(false);
    expect(isReadableUrl("file:///etc/passwd")).toBe(false);
    expect(isReadableUrl("ftp://ferme.example")).toBe(false);
    expect(isReadableUrl("pas une adresse")).toBe(false);
  });

  afterEach(() => vi.unstubAllGlobals());

  it("refuse une redirection vers une adresse interne", async () => {
    const fetchMock = vi.fn(async () => new Response(null, { status: 302, headers: { location: "http://169.254.169.254/latest/meta-data" } }));
    vi.stubGlobal("fetch", fetchMock);
    expect(await safeFetch("https://ferme.example/")).toBeNull();
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("suit les redirections publiques et rend l'adresse finale", async () => {
    const fetchMock = vi.fn(async (url: string) => url === "http://ferme.example/"
      ? new Response(null, { status: 301, headers: { location: "https://www.ferme.example/fr/" } })
      : new Response("<html></html>", { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);
    const out = await safeFetch("http://ferme.example/");
    expect(out?.url).toBe("https://www.ferme.example/fr/");
    expect(out?.res.status).toBe(200);
  });
});

describe("description utilisable", () => {
  it("écarte portes, gabarits et bandeaux de cookies", () => {
    for (const t of ["Just another WordPress site", "Bienvenue !", "Accueil", "Log in", "Site en construction",
      "Ce site utilise des cookies pour améliorer votre expérience de navigation.", "We use cookies to give you the best experience."]) {
      expect(usableDescription(t), t).toBeNull();
    }
    expect(usableDescription("Ferme pédagogique en maraîchage biologique dans l'Yonne.")).toBe("Ferme pédagogique en maraîchage biologique dans l'Yonne.");
  });

  it("prend le premier vrai paragraphe, hors en-tête, menu, pied de page et cookies", () => {
    const html = `<header><p>Nous sommes une association qui ouvre ses portes à tous les habitants du quartier.</p></header>
      <p>Nous utilisons des cookies pour mesurer l'audience de ce site et améliorer votre navigation.</p>
      <main><p>La Ferme des Possibles est un tiers-lieu agricole qui forme de nouveaux paysans et accueille le public.</p></main>
      <footer><p>Mentions légales, plan du site, contact et politique de confidentialité de l'association.</p></footer>`;
    expect(firstParagraph(html)).toBe("La Ferme des Possibles est un tiers-lieu agricole qui forme de nouveaux paysans et accueille le public.");
  });
});

describe("pages lues avec l'accueil", () => {
  it("lit d'abord les pages de présentation liées depuis l'accueil, puis les chemins connus", () => {
    const html = `<a href="/contact">Contact</a><a href="/qui-sommes-nous">Qui sommes-nous</a><a href="https://autre.example/about">x</a>`;
    expect(pagesToRead(html, "https://ferme.example/", 4)).toEqual([
      "https://ferme.example/qui-sommes-nous", "https://ferme.example/about", "https://ferme.example/about-us", "https://ferme.example/mission",
    ]);
  });

  it("lit l'accueil et ses pages, avec l'adresse finale comme base", async () => {
    const pages: Record<string, FetchedPage> = {
      "http://ferme.example/": {
        url: "https://www.ferme.example/",
        html: `<title>Ferme des Possibles &amp; Co</title><meta name="description" content="Tiers-lieu agricole et école de paysans dans l&#39;Yonne.">
          <h1>Nos activités</h1><a href="/a-propos">À propos</a><p>Un lieu qui forme aux métiers agricoles et accueille des chantiers participatifs.</p>`,
      },
      "https://www.ferme.example/a-propos": { url: "https://www.ferme.example/a-propos", html: "<p>Maraîchage et permaculture.</p>" },
    };
    const site = await readSite("http://ferme.example/", async (u) => pages[u] ?? null);
    expect(site.ok).toBe(true);
    expect(site.url).toBe("https://www.ferme.example/");
    expect(site.name).toBe("Ferme des Possibles & Co");
    expect(site.metaDescription).toBe("Tiers-lieu agricole et école de paysans dans l'Yonne.");
    expect(site.headings).toEqual(["Nos activités"]);
    expect(site.text).toContain("Maraîchage et permaculture");
    expect(site.pagesVisited).toBe(2);
  });

  it("ne lit rien d'une adresse interne", async () => {
    const fetcher = vi.fn(async (): Promise<FetchedPage | null> => ({ url: "", html: "" }));
    const site = await readSite("http://127.0.0.1/admin", fetcher);
    expect(site.ok).toBe(false);
    expect(fetcher).not.toHaveBeenCalled();
  });
});
