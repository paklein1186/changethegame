import { describe, expect, it } from "vitest";
import { homeBlocks, showIntegrateLink, type HomeProfile } from "@/lib/homeLayout";

const none: HomeProfile = { leads_quests: 0, admin_guilds: 0, admin_companies: 0, stewarded_territories: 0, active_services: 0, intent: null };

describe("accueil selon ce que la personne porte", () => {
  it("garde À traiter et Mes parcours en tête pour tout le monde", () => {
    for (const p of [null, none, { ...none, leads_quests: 2 }, { ...none, admin_guilds: 1 }, { ...none, intent: "skills" }]) {
      expect(homeBlocks(p).slice(0, 2)).toEqual(["pending", "journeys"]);
    }
  });

  it("montre d'abord des inspirations à qui ne porte rien", () => {
    expect(homeBlocks(none)[2]).toBe("inspirations");
    expect(homeBlocks({ ...none, intent: "discover" })[2]).toBe("inspirations");
  });

  it("suit l'intention d'inscription tant que la personne ne porte rien", () => {
    expect(homeBlocks({ ...none, intent: "skills" })[2]).toBe("opportunities");
    expect(homeBlocks({ ...none, intent: "join_guild" })[2]).toBe("guildShortcuts");
    // Dès qu'elle porte quelque chose, l'état réel décide.
    expect(homeBlocks({ ...none, intent: "skills", leads_quests: 1 })[2]).toBe("quests");
  });

  it("met les guildes d'un admin et les opportunités d'un contributeur avant ses quêtes", () => {
    expect(homeBlocks({ ...none, admin_guilds: 2 })[2]).toBe("guildsActivity");
    expect(homeBlocks({ ...none, active_services: 3 })[2]).toBe("opportunities");
    expect(homeBlocks({ ...none, leads_quests: 1, admin_guilds: 1 })[2]).toBe("quests");
  });

  it("garde chaque bloc une seule fois", () => {
    const order = homeBlocks({ ...none, admin_guilds: 1, active_services: 1 });
    expect(new Set(order).size).toBe(order.length);
    expect(order).toHaveLength(10);
  });

  it("montre le lien d'intégration aux admins et à qui en a l'intention", () => {
    expect(showIntegrateLink(none)).toBe(false);
    expect(showIntegrateLink({ ...none, admin_companies: 1 })).toBe(true);
    expect(showIntegrateLink({ ...none, intent: "network" })).toBe(true);
  });
});
