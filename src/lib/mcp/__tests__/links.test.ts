import { describe, expect, it } from "vitest";
import { guildUrl, questUrl, withUrls } from "../links";

describe("MCP links", () => {
  it("adds the changethegame address of each row without dropping what the database returned", () => {
    expect(withUrls([{ id: "q1", title: "Jardin" }], questUrl)).toEqual([
      { id: "q1", title: "Jardin", url: "https://changethegame.xyz/quests/q1" },
    ]);
    expect(withUrls([{ quest_id: "q2", title: "Tâche" }], (id = "") => questUrl(id, "work"), "quest_id")[0].url)
      .toBe("https://changethegame.xyz/quests/q2?tab=work");
    expect(withUrls(null, guildUrl)).toEqual([]);
  });
});
