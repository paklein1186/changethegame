import { describe, expect, it } from "vitest";
import { connectorUrl, integrationInvite } from "../integration/landing";

describe("integration landing", () => {
  it("builds the personal connector address from the project URL", () => {
    expect(connectorUrl("https://abc.supabase.co")).toBe("https://abc.supabase.co/functions/v1/mcp");
    expect(connectorUrl("https://abc.supabase.co/")).toBe("https://abc.supabase.co/functions/v1/mcp");
  });

  it("puts the page link in the invitation", () => {
    expect(integrationInvite("Voir : {link}", "https://changethegame.xyz/")).toBe("Voir : https://changethegame.xyz/integrer");
  });
});
