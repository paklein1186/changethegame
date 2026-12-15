import { describe, expect, it } from "vitest";
import {
  GUILD_GUEST_TABS, SIMULATED_QUEST_LEVEL, VIEW_AS_PARAM, canWriteInView, contributorCanReadTask, currentViewAs,
  guildMainTabs, guildMoreItems, guildViewer, parseViewAs, previewModeFor, questMainTabs, questMoreItems, questViewer,
  simulateQuestAccess, withViewAs, type GuildViewer, type QuestViewer,
} from "../viewAs";

// « Voir en tant que » (PA, 2026-12-15) : Admin · Membre · Public, pour qui administre la guilde ou la quête.

const adminGuild: GuildViewer = { isLoggedIn: true, isMember: true, isAdmin: true, role: "ADMIN", duesInOrder: undefined };
const leadQuest: QuestViewer = {
  isLoggedIn: true, isOwner: true, isParticipant: true, isCollaborator: true, canAdminister: true,
  isLead: true, isGuildAdmin: true, isCompanyAdmin: false, isGlobalAdmin: false,
};

describe("paramètre ?vue=", () => {
  it("lit admin, membre et public, et rien d'autre", () => {
    expect(VIEW_AS_PARAM).toBe("vue");
    expect(parseViewAs("membre")).toBe("membre");
    expect(parseViewAs(" Public ")).toBe("public");
    expect(parseViewAs("admin")).toBe("admin");
    expect(parseViewAs("member")).toBeNull();
    expect(parseViewAs(null)).toBeNull();
  });

  it("n'a aucun effet pour qui n'administre pas l'entité", () => {
    expect(previewModeFor("membre", false)).toBeNull();
    expect(previewModeFor("public", false)).toBeNull();
  });

  it("met l'admin en aperçu, et Admin le ramène à sa vue", () => {
    expect(previewModeFor("membre", true)).toBe("membre");
    expect(previewModeFor("public", true)).toBe("public");
    expect(previewModeFor("admin", true)).toBeNull();
    expect(previewModeFor("n'importe quoi", true)).toBeNull();
    expect(currentViewAs(null)).toBe("admin");
    expect(currentViewAs("public")).toBe("public");
  });

  it("vit dans l'adresse sans toucher aux autres paramètres", () => {
    const base = new URLSearchParams("tab=work&vue=public");
    expect(withViewAs(base, "membre").toString()).toBe("tab=work&vue=membre");
    expect(withViewAs(base, "admin").toString()).toBe("tab=work");
    expect(base.get("vue")).toBe("public");
  });

  it("n'autorise aucune écriture en aperçu", () => {
    expect(canWriteInView(null)).toBe(true);
    expect(canWriteInView("membre")).toBe(false);
    expect(canWriteInView("public")).toBe(false);
  });
});

describe("guilde", () => {
  it("vue Membre : un membre ordinaire de niveau 2, sans droit d'admin", () => {
    const v = guildViewer("membre", adminGuild, { hasDuesRules: false });
    expect(v).toEqual({ isLoggedIn: true, isMember: true, isAdmin: false, role: "MEMBER", duesInOrder: undefined });
    expect(guildViewer("membre", adminGuild, { hasDuesRules: true }).duesInOrder).toBe(true);
  });

  it("vue Public : personne", () => {
    const v = guildViewer("public", adminGuild, { hasDuesRules: true });
    expect(v).toEqual({ isLoggedIn: false, isMember: false, isAdmin: false, role: null, duesInOrder: false });
  });

  it("hors aperçu, les droits de la personne", () => {
    expect(guildViewer(null, adminGuild, { hasDuesRules: false })).toBe(adminGuild);
  });

  it("vue Membre : ni réglages ni onglet méthodologies vide réservé aux admins", () => {
    const opts = { hasMethodologies: false, publicDiscussions: false };
    expect(guildMainTabs(adminGuild, opts)).toContain("methodologies");
    const member = guildViewer("membre", adminGuild, { hasDuesRules: false });
    expect(guildMainTabs(member, opts)).toEqual(["overview", "network", "work", "activity", "ai"]);
    expect(guildMoreItems(adminGuild)).toContain("settings");
    expect(guildMoreItems(member)).toEqual(["ovn", "contribution-map", "living", "graph"]);
  });

  it("vue Public : ni activité réservée, ni atelier IA, ni carte de valeur", () => {
    const visitor = guildViewer("public", adminGuild, { hasDuesRules: false });
    expect(guildMainTabs(visitor, { hasMethodologies: false, publicDiscussions: false })).toEqual(["overview", "network", "work"]);
    expect(guildMainTabs(visitor, { hasMethodologies: false, publicDiscussions: true })).toContain("activity");
    expect(guildMoreItems(visitor)).toEqual(["ovn", "living", "graph"]);
    expect(GUILD_GUEST_TABS).toEqual(["overview", "work", "methodologies"]);
  });
});

describe("quête", () => {
  it("vue Membre : un contributeur, ni responsable ni équipe", () => {
    const v = questViewer("membre", leadQuest);
    expect(v.isParticipant).toBe(true);
    expect(v.isLoggedIn).toBe(true);
    for (const k of ["isOwner", "isCollaborator", "canAdminister", "isLead", "isGuildAdmin", "isCompanyAdmin", "isGlobalAdmin"] as const) {
      expect(v[k]).toBe(false);
    }
  });

  it("vue Public : un visiteur sans compte", () => {
    expect(Object.values(questViewer("public", leadQuest)).every((x) => x === false)).toBe(true);
  });

  it("vue Membre : plus d'outils d'administration dans le menu", () => {
    const opts = { completed: false, cancelled: false };
    expect(questMoreItems(leadQuest, opts)).toEqual(expect.arrayContaining(["memory", "fundraising-ai", "settings", "cancel", "delete"]));
    const member = questViewer("membre", leadQuest);
    expect(questMoreItems(member, opts)).toEqual(["living", "agents", "ai-chat"]);
    expect(questMainTabs(member)).toEqual(["explore", "work", "activity"]);
  });

  it("vue Public : pas d'onglet Travail", () => {
    const visitor = questViewer("public", leadQuest);
    expect(questMainTabs(visitor)).toEqual(["explore", "activity"]);
    expect(questMoreItems(visitor, { completed: true, cancelled: false })).toEqual(["living", "trust"]);
  });

  it("vue Membre : my_quest_access d'un contributeur, sans droit de responsable", () => {
    const real = { level: "full" as const, is_admin: true, pending_request: false, has_grant: true, quest_level: 5, access_mode: "public" };
    const sim = simulateQuestAccess(real, "membre");
    expect(sim).toMatchObject({ level: "full", is_admin: false, has_grant: false, quest_level: SIMULATED_QUEST_LEVEL, access_mode: "public" });
    expect(simulateQuestAccess(real, "public")).toBe(real);
    expect(simulateQuestAccess(real, null)).toBe(real);
    expect(simulateQuestAccess(null, "membre")).toBeNull();
  });

  it("vue Membre : les tâches internes à l'équipe sont masquées (can_read_quest_task)", () => {
    expect(contributorCanReadTask("interne")).toBe(false);
    expect(contributorCanReadTask("ouverte")).toBe(true);
    expect(contributorCanReadTask(null)).toBe(true);
  });
});
