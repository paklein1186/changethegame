import { describe, expect, it } from "vitest";
import i18next from "i18next";
import fr from "@/i18n/fr.json";
import en from "@/i18n/en.json";
import { translateNotificationBody, translateNotificationTitle } from "../notificationTranslation";
import type { Notification } from "@/types";

const i18n = i18next.createInstance();
await i18n.init({ lng: "fr", resources: { fr: { translation: fr }, en: { translation: en } }, interpolation: { escapeValue: false } });
const t = i18n.getFixedT("fr");
const tEn = i18n.getFixedT("en");
const n = (type: string, title: string, body: string) => ({ type, title, body }) as unknown as Notification;

describe("notifications enregistrées en anglais, affichées en français", () => {
  it("badge attribué depuis les réglages de la guilde", () => {
    expect(translateNotificationBody(n("GUILD_ROLE_CHANGED", "New role assigned", 'You were assigned the "Membre de l\'OA" role'), t))
      .toBe("Vous avez reçu le badge « Membre de l'OA »");
    expect(translateNotificationTitle(n("GUILD_ROLE_CHANGED", "New role assigned", ""), t)).toBe("Rôle modifié");
  });

  it("titre dynamique sans clé de type", () => {
    expect(translateNotificationTitle(n("ENTITY_NEW_DECISION", "New decision in Trois-Tiers", '"Budget"'), t))
      .toBe("Nouvelle décision dans Trois-Tiers");
    expect(translateNotificationTitle(n("FOLLOWED_ENTITY_UPDATE", "Trois-Tiers updated their profile", ""), t))
      .toBe("Trois-Tiers a mis à jour sa fiche");
  });

  it("motif de signalement traduit, détail conservé", () => {
    expect(translateNotificationBody(n("excerpt_report", "x", "Reason: Other — doublon"), t)).toBe("Motif : Autre — doublon");
    expect(translateNotificationBody(n("excerpt_report", "x", "Reason: Misinformation"), t)).toBe("Motif : Désinformation");
  });

  it("crédits reçus avec leur source", () => {
    expect(translateNotificationBody(n("CREDIT_RECEIVED", "+5 credits received", "You received 5 credits. Quest reward"), t))
      .toBe("Vous avez reçu 5 crédits. Quest reward");
  });

  it("genre d'objet commenté traduit", () => {
    expect(translateNotificationBody(n("COMMENT", "New comment", 'Léa commented on your quest: "bravo"'), t))
      .toBe('Léa a commenté votre quête : "bravo"');
  });

  it("un texte déjà en français ou inconnu reste tel quel", () => {
    expect(translateNotificationBody(n("GUILD_ROLE_GRANTED", "Badge accordé : Actif", "Votre demande a été acceptée."), t))
      .toBe("Votre demande a été acceptée.");
  });

  it("en anglais, le texte reste lisible", () => {
    expect(translateNotificationBody(n("GUILD_ROLE_CHANGED", "New role assigned", 'You were assigned the "Actif" role'), tEn))
      .toBe("You were assigned the “Actif” role");
  });
});

describe("notifications écrites avec une clé notif.*", () => {
  it("gardent le texte déjà traduit au lieu du gabarit du type", () => {
    const joined = {
      type: "UNIT_NEW_GUILD_JOIN_REQUEST", title: "Nouvelle demande pour Ashoka", body: "Léa demande à rejoindre Ashoka",
      data: { i18n: { key: "joinRequest", params: { entity: "Ashoka", applicant: "Léa" } } },
    } as unknown as Notification;
    expect(translateNotificationTitle(joined, t)).toBe("Nouvelle demande pour Ashoka");
    expect(translateNotificationBody(joined, t)).toBe("Léa demande à rejoindre Ashoka");
  });
});

describe("rappel de cotisation", () => {
  it("garde le nom de la guilde des anciens rappels, dans les deux langues", () => {
    const old = n("GUILD_DUES_REMINDER", "Cotisation de Crakus : à décider", "Votre guilde n'a pas encore de règle de cotisation.");
    expect(translateNotificationTitle(old, t)).toBe("Cotisation de Crakus à décider");
    expect(translateNotificationTitle(old, tEn)).toBe("Dues for Crakus to decide");
    expect(translateNotificationTitle(n("GUILD_DUES_REMINDER", "", ""), t)).toBe("Cotisation à décider");
  });
});
