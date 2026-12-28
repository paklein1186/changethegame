import { describe, expect, it } from "vitest";
import { exploreDefaultTab, homeBlocks, networkSections, orbitScore, showIntegrateLink, type HomeProfile } from "@/lib/homeLayout";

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

  it("ouvre l'Explorer sur ce que la personne vient y chercher", () => {
    expect(exploreDefaultTab(null)).toBe("entities");
    expect(exploreDefaultTab({ ...none, intent: "skills" })).toBe("needs");
    expect(exploreDefaultTab({ ...none, admin_guilds: 1, leads_quests: 3 })).toBe("entities");
    expect(exploreDefaultTab({ ...none, leads_quests: 1 })).toBe("users");
    expect(exploreDefaultTab({ ...none, active_services: 2 })).toBe("needs");
    expect(exploreDefaultTab({ ...none, stewarded_territories: 1 })).toBe("territories");
  });

  it("met en tête du Réseau la section qui concerne la personne", () => {
    expect(networkSections(null, "IMPACT")[0]).toBe("guilds");
    expect(networkSections({ ...none, leads_quests: 1 }, "IMPACT")[0]).toBe("people");
    expect(networkSections({ ...none, stewarded_territories: 1 }, null)[0]).toBe("territories");
    expect(networkSections({ ...none, admin_guilds: 1 }, "CREATIVE")).toHaveLength(5);
  });

  it("rapproche davantage une quête partagée qu'une guilde partagée", () => {
    const base = { sharedGuilds: 0, sharedCompanies: 0, sharedQuests: 0, isFollowed: false };
    expect(orbitScore({ ...base, sharedQuests: 1 })).toBeGreaterThan(orbitScore({ ...base, sharedGuilds: 2 }));
  });
});
