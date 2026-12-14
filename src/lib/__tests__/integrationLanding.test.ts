import { describe, expect, it } from "vitest";
import { claudeNewChatUrl, connectorUrl, integrationInvite } from "../integration/landing";

describe("integration landing", () => {
  it("builds the personal connector address from the project URL", () => {
    expect(connectorUrl("https://abc.supabase.co")).toBe("https://abc.supabase.co/functions/v1/mcp");
    expect(connectorUrl("https://abc.supabase.co/")).toBe("https://abc.supabase.co/functions/v1/mcp");
  });

  it("puts the page link in the invitation", () => {
    expect(integrationInvite("Voir : {link}", "https://changethegame.xyz/")).toBe("Voir : https://changethegame.xyz/integrer");
  });
});

describe("claudeNewChatUrl", () => {
  it("opens a new Claude chat with the request written, encoded", () => {
    expect(claudeNewChatUrl("Intègre notre réseau & nos projets ?")).toBe(
      "https://claude.ai/new?q=Int%C3%A8gre%20notre%20r%C3%A9seau%20%26%20nos%20projets%20%3F",
    );
  });
});
