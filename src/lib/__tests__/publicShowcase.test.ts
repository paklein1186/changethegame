import { describe, expect, it } from "vitest";
import { isShowcaseQuest, hasRealCover, PLATFORM_GUILD_ID } from "@/lib/showcaseQuests";
import { showsInternalEconomy } from "@/lib/publicEconomy";

const good = { cover_image_url: "https://example.org/photo.jpg", description: "Une quête qui restaure une zone humide avec les habitants du village.", guild_id: "g1" };

describe("quêtes mises en avant sur l'accueil public", () => {
  it("garde une quête complète et suivie", () => expect(isShowcaseQuest(good, 2)).toBe(true));
  it("écarte une quête sans couverture réelle", () => {
    expect(isShowcaseQuest({ ...good, cover_image_url: null }, 5)).toBe(false);
    expect(hasRealCover("https://api.dicebear.com/7.x/shapes/svg?seed=x")).toBe(false);
  });
  it("écarte une quête sans description", () => expect(isShowcaseQuest({ ...good, description: "Test" }, 5)).toBe(false));
  it("écarte une quête à un seul participant", () => expect(isShowcaseQuest(good, 1)).toBe(false));
  it("écarte les quêtes internes à la plateforme", () => expect(isShowcaseQuest({ ...good, guild_id: PLATFORM_GUILD_ID }, 9)).toBe(false));
});

describe("économie interne et visiteurs", () => {
  it("un visiteur ne voit ni XP, ni $CTG, ni Coins", () => expect(showsInternalEconomy({ signedIn: false })).toBe(false));
  it("une personne connectée les voit, sauf sur une guilde en euros", () => {
    expect(showsInternalEconomy({ signedIn: true })).toBe(true);
    expect(showsInternalEconomy({ signedIn: true, euroGuild: true })).toBe(false);
  });
});
