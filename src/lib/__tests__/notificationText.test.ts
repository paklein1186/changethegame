import { describe, expect, it } from "vitest";
import { localizeNotification, notifColumns, notifText } from "../notificationText";

describe("notification text", () => {
  it("stores a French fallback with the key and its parameters", () => {
    const text = notifText("newFollower", { actor: "Camille" });
    expect(text.title).toBe("Nouvel abonné·e");
    expect(text.body).toBe("Camille vous suit");
    expect(notifColumns(text, { targetId: "x" }).data).toEqual({ targetId: "x", i18n: { key: "newFollower", params: { actor: "Camille" } } });
  });

  it("translates for the person who reads, whatever language it was written in", () => {
    const stored = { title: "Nouvel abonné·e", body: "Camille vous suit", data: { i18n: { key: "newFollower", params: { actor: "Camille" } } } };
    expect(localizeNotification(stored, "en")).toMatchObject({ title: "New follower", body: "Camille started following you" });
    expect(localizeNotification(stored, "fr")).toMatchObject({ title: "Nouvel abonné·e", body: "Camille vous suit" });
  });

  it("keeps the stored text of older notifications and unknown keys", () => {
    const old = { title: "New comment", body: "Old text", data: { targetId: "x" } };
    expect(localizeNotification(old, "fr")).toBe(old);
    const unknown = { title: "T", body: "B", data: { i18n: { key: "nope", params: {} } } };
    expect(localizeNotification(unknown, "fr")).toBe(unknown);
  });

  it("keeps a body written by a person when the key has no body", () => {
    const post = { title: "Nouvelle publication dans Trois-Tiers", body: "Texte libre", data: { i18n: { key: "entityPost", params: { entity: "Trois-Tiers" } } } };
    expect(localizeNotification(post, "en")).toMatchObject({ title: "New post in Trois-Tiers", body: "Texte libre" });
  });
});
