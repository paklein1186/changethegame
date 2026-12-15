import { describe, expect, it } from "vitest";
import { companyTypeFor, INTEGRATION_EXAMPLE, parseDossier, porteurFor, questReady, questText } from "@/lib/integration/format";
import {
  actorProjectIndexes, canValidateHolder, decideActor, decideCompany, INVITE_ACTOR, type ActorMatch, type OrgMatch,
} from "@/lib/integration/plan";
import { actorJoinsGuild, actorTargets, addsNeeds, countSteps, type IntegrationSelection, type QuestChoice } from "@/lib/integration/apply";

const quest = (over: Partial<QuestChoice> = {}): QuestChoice => ({ on: true, visible: true, title: "Q", description: "", needs: [true], ...over });
const match = (over: Partial<ActorMatch>): ActorMatch => ({ idx: 0, entity_type: "GUILD", id: "x", name: "X", i_am_admin: false, ...over });
const guild = (over: Partial<OrgMatch> = {}): OrgMatch => ({ id: "g1", name: "R", website_url: null, town: null, same: true, i_am_admin: false, claimable: false, ...over });

describe("porteur du dossier", () => {
  it("une banque, une fondation ou une collectivité est une organisation, jamais une guilde", () => {
    expect(porteurFor({ type: "banque_finance" })).toBe("organisation");
    expect(porteurFor({ type: "fondation" })).toBe("organisation");
    expect(porteurFor({ type: "collectivite" })).toBe("organisation");
    expect(porteurFor({ type: "reseau_apprenant" })).toBe("guilde");
    expect(porteurFor({ type: "cooperative" })).toBe("les_deux");
    expect(porteurFor({ type: "banque_finance", porteur: "les_deux" })).toBe("les_deux");
  });

  it("donne un type d'organisation reconnu", () => {
    expect(companyTypeFor("banque_finance")).toBe("corporation");
    expect(companyTypeFor("collectivite")).toBe("public_sector");
    expect(companyTypeFor("reseau_apprenant")).toBe("other");
  });

  it("une organisation existante que la personne n'administre pas bloque la forme organisation, pas la forme guilde", () => {
    const company = decideCompany([match({ idx: 3, entity_type: "COMPANY", id: "c1" })]);
    expect(company.kind).toBe("ask_admins");
    expect(canValidateHolder("organisation", { kind: "create" }, company)).toBe(false);
    expect(canValidateHolder("guilde", { kind: "create" }, company)).toBe(true);
    expect(canValidateHolder("organisation", { kind: "ask_admins", guild: guild() }, { kind: "create" })).toBe(true);
    expect(canValidateHolder("les_deux", { kind: "ask_admins", guild: guild() }, { kind: "create" })).toBe(false);
    expect(decideCompany([match({ entity_type: "GUILD" })]).kind).toBe("create");
  });
});

describe("quêtes : des missions précises", () => {
  it("une quête sans objectif, un lieu ou un collectif ne se crée pas comme quête cochée d'office", () => {
    expect(questReady({ forme: "quete", objectif: "Recruter 40 coopérateurs d'ici juin" })).toBe(true);
    expect(questReady({ forme: "quete", objectif: "  " })).toBe(false);
    expect(questReady({ forme: "lieu", objectif: "Jardin" })).toBe(false);
  });

  it("met l'objectif et l'échéance en tête de la description", () => {
    expect(questText({ objectif: "Ouvrir 5 jardins", echeance: "juin 2027" }, "Texte repris."))
      .toBe("Objectif : Ouvrir 5 jardins\nÉchéance : juin 2027\n\nTexte repris.");
    expect(questText({}, "Texte")).toBe("Texte");
  });

  it("un projet sans forme reste une quête, et l'exemple publié a un objectif et un acteur", () => {
    const r = parseDossier({ ...INTEGRATION_EXAMPLE, quetes: [{ titre: "Sans forme" }] });
    expect(r.ok && r.dossier.quetes[0].forme).toBe("quete");
    const ex = parseDossier(INTEGRATION_EXAMPLE);
    expect(ex.ok && questReady(ex.dossier.quetes[0])).toBe(true);
    expect(ex.ok && ex.dossier.acteurs[0].role).toBe("financeur");
  });

  it("un collectif ou un lieu ne reçoit pas de besoins", () => {
    expect(addsNeeds(quest({ form: "lieu" }))).toBe(false);
    expect(addsNeeds(quest({ form: "quete" }))).toBe(true);
  });
});

describe("acteurs extérieurs", () => {
  it("retrouve les projets d'un acteur par leur titre, sans accents ni casse", () => {
    expect(actorProjectIndexes(["ouvrir un jardin-école"], ["Ouvrir un jardin-école", "Autre"])).toEqual([0]);
    expect(actorProjectIndexes(["Inconnu"], ["A"])).toEqual([]);
  });

  it("préfère une organisation à une guilde de même nom, et peut rester « à inviter »", () => {
    const all = [match({ id: "g", entity_type: "GUILD" }), match({ id: "c", entity_type: "COMPANY" }), match({ idx: 1, id: "o" })];
    expect(decideActor(all, 0)).toMatchObject({ kind: "link", match: { id: "c" } });
    expect(decideActor(all, 0, "g")).toMatchObject({ kind: "link", match: { id: "g" } });
    expect(decideActor(all, 0, INVITE_ACTOR).kind).toBe("invite");
    expect(decideActor(all, 2).kind).toBe("invite");
  });

  it("relie un acteur aux quêtes créées sous une guilde, ou existantes que la personne administre", () => {
    const sel: IntegrationSelection = {
      presentation: true, territory: false, holder: "guilde",
      quests: [quest(), quest({ form: "lieu" }), quest({ link: { kind: "quest", id: "q", i_am_admin: false } }), quest({ link: { kind: "quest", id: "q2", i_am_admin: true } }), quest({ on: false })],
      actors: [{ on: true, link: { entity_type: "COMPANY", id: "c" }, projects: [0, 1, 2, 3, 4] }],
    };
    expect(actorTargets(sel, sel.actors![0])).toEqual([0, 3]);
    // Une quête portée par une organisation seule n'a pas de guilde : pas de lien d'acteur possible.
    expect(actorTargets({ ...sel, holder: "organisation" }, sel.actors![0])).toEqual([3]);
  });

  it("un acteur qu'aucune quête retenue ne nomme rejoint le réseau de la guilde porteuse", () => {
    const sel: IntegrationSelection = {
      presentation: true, territory: false, holder: "guilde",
      quests: [quest(), quest({ on: false })],
      actors: [
        { on: true, link: null, projects: [0] },
        { on: true, link: null, projects: [] },
        { on: true, link: null, projects: [1] },
        { on: false, link: null, projects: [] },
      ],
    };
    expect(sel.actors!.map((a) => actorJoinsGuild(sel, a))).toEqual([false, true, true, false]);
    // Sans guilde porteuse, rien à rejoindre.
    expect(actorJoinsGuild({ ...sel, holder: "organisation" }, sel.actors![1])).toBe(false);
    // 1 quête + 1 besoin ; trois fiches ; un lien de quête et deux liens à la guilde.
    expect(countSteps(sel, false)).toBe(1 + 2 + 3 + 1 + 2);
  });

  it("compte les écritures du porteur, des quêtes et des liens d'acteurs", () => {
    const sel: IntegrationSelection = {
      presentation: true, territory: false, holder: "les_deux",
      quests: [quest(), quest({ form: "collectif", needs: [true, true] })],
      actors: [{ on: true, link: { entity_type: "COMPANY", id: "c" }, projects: [0] }, { on: true, link: null, projects: [0] }],
    };
    // guilde + organisation + lien entre elles, 1 quête + 1 besoin, 1 collectif, 1 lien d'acteur,
    // et l'acteur sans fiche : sa fiche (sans gestionnaire) puis son lien
    expect(countSteps(sel, false)).toBe(3 + 2 + 1 + 1 + 2);
  });
});
