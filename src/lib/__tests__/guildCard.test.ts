import { describe, expect, it } from "vitest";
import { cleanDescription, guildAwaitingClaim, guildCardView, guildDescriptionIsPublic, guildInitials, guildLocation, sharedTopicIds } from "@/lib/guildCard";

const tiersLieux = { id: "t1", name: "Third Spaces" };
const agri = { id: "t2", name: "Urban agriculture" };

describe("guildCard", () => {
  it("retire la phrase provisoire des fiches importées sans toucher au reste", () => {
    const old = "Tiers-lieu situé à Forest - Vorst (Bruxelles-Capitale, Belgique).\n\nFiche en cours de complétion sur Space2 — Bibliothèque Tiers-lieux : la présentation détaillée du lieu apparaîtra ici dès qu'elle sera disponible.";
    expect(cleanDescription(old)).toBe("Tiers-lieu situé à Forest - Vorst (Bruxelles-Capitale, Belgique).");
    expect(cleanDescription("Tiers-lieu. Fiche en cours de complétion sur Space2 — Bibliothèque Tiers-lieux : la présentation détaillée du lieu apparaîtra ici dès qu'elle sera disponible.")).toBe("Tiers-lieu.");
    expect(cleanDescription("Un vrai texte.")).toBe("Un vrai texte.");
    expect(cleanDescription(null)).toBe("");
  });

  it("donne des initiales parlantes, sans les petits mots", () => {
    expect(guildInitials("Foster Farm")).toBe("FF");
    expect(guildInitials("Le Colombier")).toBe("C");
    expect(guildInitials("Esprit de l’âne asbl")).toBe("EÂ");
    expect(guildInitials("ferme du bout du monde asbl")).toBe("FB");
    expect(guildInitials("Le")).toBe("L");
    expect(guildInitials("!!!")).toBe("?");
  });

  it("place la commune avant la région et le pays", () => {
    expect(guildLocation([
      { territories: { id: "be", name: "Belgium", level: "NATIONAL" } },
      { territories: { id: "bx", name: "Brussels", level: "REGION" } },
      { is_primary: true, territories: { id: "fv", name: "Forest - Vorst", level: "TOWN" } },
    ])).toEqual(["Forest - Vorst", "Brussels"]);
    expect(guildLocation(null)).toEqual([]);
  });

  it("ne garde ni logo généré ni motif, et sert la photo d'un lieu importé de couverture", () => {
    const generated = guildCardView({ name: "Maxima", logo_url: "https://api.dicebear.com/7.x/shapes/svg?seed=maxima" });
    expect(generated.logoUrl).toBeNull();
    expect(generated.coverUrl).toBeNull();
    expect(generated.initials).toBe("M");

    const imported = guildCardView({
      name: "Foster", logo_url: "https://x/photo.jpg", is_physical_place: true, auto_created_by_agent_id: "a1",
      guild_members: [{}],
    });
    expect(imported.coverUrl).toBe("https://x/photo.jpg");
    expect(imported.logoUrl).toBeNull();
    expect(imported.unclaimedImport).toBe(true);

    const claimed = guildCardView({ name: "Foster", banner_url: "https://x/b.jpg", logo_url: "https://x/l.png", auto_created_by_agent_id: "a1", claimed_at: "2026-11-30" });
    expect(claimed).toMatchObject({ coverUrl: "https://x/b.jpg", logoUrl: "https://x/l.png", unclaimedImport: false });
  });

  it("masque les thèmes filtrés ou partagés par toutes les cartes", () => {
    const g = (topics: { id: string; name: string }[]) => ({ name: "x", guild_topics: topics.map((topics) => ({ topics })) });
    const list = [g([tiersLieux]), g([tiersLieux, agri]), g([tiersLieux]), g([tiersLieux])];
    const shared = sharedTopicIds(list);
    expect([...shared]).toEqual(["t1"]);
    expect(sharedTopicIds(list.slice(0, 3)).size).toBe(0);
    expect(guildCardView(list[1], { hideTopicIds: shared }).topics).toEqual([agri]);
    const many = guildCardView(g([1, 2, 3, 4, 5, 6].map((n) => ({ id: `n${n}`, name: `T${n}` }))));
    expect(many.topics).toHaveLength(4);
    expect(many.hiddenTopicCount).toBe(2);
  });
  it("montre la description aux visiteurs sauf pour une guilde sur invitation", () => {
    expect(guildDescriptionIsPublic("OPEN")).toBe(true);
    expect(guildDescriptionIsPublic("APPROVAL_REQUIRED")).toBe(true);
    expect(guildDescriptionIsPublic(null)).toBe(true);
    expect(guildDescriptionIsPublic("INVITE_ONLY")).toBe(false);
    expect(guildCardView({ name: "Cercle", description: "Texte", join_policy: "INVITE_ONLY" }).descriptionPublic).toBe(false);
  });

  it("prend le nombre public de membres quand la liste n'est pas lisible", () => {
    expect(guildCardView({ name: "Trois-Tiers", guild_members: [] }, { memberCount: 42 }).memberCount).toBe(42);
    expect(guildCardView({ name: "Trois-Tiers", guild_members: [{ id: "a" }, { id: "b" }] }).memberCount).toBe(2);
  });

  it("une guilde issue d'une organisation sans responsable est à revendiquer comme une fiche importée", () => {
    expect(guildAwaitingClaim({ auto_created_by_agent_id: "a1" })).toBe(true);
    expect(guildAwaitingClaim({ claim_origin_company_id: "c1" })).toBe(true);
    expect(guildAwaitingClaim({ claim_origin_company_id: "c1", claimed_at: "2026-12-14" })).toBe(false);
    expect(guildAwaitingClaim({ auto_created_by_agent_id: null, claim_origin_company_id: null })).toBe(false);
    expect(guildCardView({ name: "Collectif", claim_origin_company_id: "c1" }).unclaimedImport).toBe(true);
  });
});
