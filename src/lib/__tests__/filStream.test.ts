import { describe, expect, it, vi } from "vitest";

vi.mock("@/integrations/supabase/client", () => ({ supabase: {} }));

import {
  DEFAULT_FIL_FILTERS, FIL_KIND_FILTERS, FIL_PAGE_SIZE, countFilFilters, dedupeFilItems, filActionKey, filGroupKey, filSearchFromState, filStateFromSearch,
  filTargetLink, groupFilItems, nextFilCursor, onlyPosts, toggleFilKind, type FilItem,
} from "../filStream";

let seq = 0;
function item(partial: Partial<FilItem>): FilItem {
  seq += 1;
  return {
    item_key: partial.item_key ?? `${partial.kind ?? "interaction"}:${seq}`,
    kind: "interaction",
    item_id: String(seq),
    created_at: "2026-12-14T10:00:00Z",
    actor_id: "alice",
    actor_name: "Alice",
    actor_avatar: null,
    action: null,
    title: null,
    target_type: null,
    target_id: null,
    target_name: null,
    parent_id: null,
    excerpt: null,
    image_url: null,
    place_type: null,
    place_id: null,
    place_name: null,
    ...partial,
  };
}

const at = (minutes: number) => new Date(Date.UTC(2026, 11, 14, 10, minutes)).toISOString();

describe("filStateFromSearch", () => {
  it("reads the default Fil: everywhere, every kind", () => {
    expect(filStateFromSearch(new URLSearchParams())).toEqual({ scope: "all", kinds: [...FIL_KIND_FILTERS] });
  });

  it("maps the old ?view=following to the « Mes suivis » scope", () => {
    expect(filStateFromSearch(new URLSearchParams("view=following"))).toEqual({ scope: "following", kinds: [...FIL_KIND_FILTERS] });
  });

  it("maps the old ?view=activity to interactions only", () => {
    expect(filStateFromSearch(new URLSearchParams("view=activity"))).toEqual({ scope: "all", kinds: ["interactions"] });
  });

  it("maps the old ?view=posts to publications only", () => {
    expect(filStateFromSearch(new URLSearchParams("view=posts")).kinds).toEqual(["posts"]);
  });

  it("prefers the new parameters and ignores unknown kinds", () => {
    expect(filStateFromSearch(new URLSearchParams("view=activity&scope=following&kinds=entities,bogus,quests")))
      .toEqual({ scope: "following", kinds: ["quests", "entities"] });
    expect(filStateFromSearch(new URLSearchParams("kinds=bogus")).kinds).toEqual([...FIL_KIND_FILTERS]);
  });
});

describe("filSearchFromState", () => {
  it("writes nothing for the default Fil and keeps a ?post= link", () => {
    expect(filSearchFromState({ scope: "all", kinds: [...FIL_KIND_FILTERS] }).toString()).toBe("");
    expect(filSearchFromState({ scope: "all", kinds: [...FIL_KIND_FILTERS] }, new URLSearchParams("post=p1&view=activity")).toString())
      .toBe("post=p1");
  });

  it("round-trips scope and kinds", () => {
    const params = filSearchFromState({ scope: "following", kinds: ["entities", "posts"] });
    expect(params.toString()).toBe("scope=following&kinds=posts%2Centities");
    expect(filStateFromSearch(params)).toEqual({ scope: "following", kinds: ["posts", "entities"] });
  });
});

describe("toggleFilKind and onlyPosts", () => {
  it("adds and removes kinds in a stable order, never the last one", () => {
    expect(toggleFilKind(["posts"], "entities")).toEqual(["posts", "entities"]);
    expect(toggleFilKind(["posts", "entities"], "posts")).toEqual(["entities"]);
    expect(toggleFilKind(["posts"], "posts")).toEqual(["posts"]);
  });

  it("knows when only publications are shown", () => {
    expect(onlyPosts(["posts"])).toBe(true);
    expect(onlyPosts(["posts", "quests"])).toBe(false);
  });
});

describe("nextFilCursor", () => {
  it("stops after a short page and continues from the last row otherwise", () => {
    expect(nextFilCursor([item({})])).toBeNull();
    const page = Array.from({ length: FIL_PAGE_SIZE }, (_, i) => item({ created_at: at(59 - i) }));
    expect(nextFilCursor(page)).toEqual({ before: page[FIL_PAGE_SIZE - 1].created_at, beforeKey: page[FIL_PAGE_SIZE - 1].item_key });
  });
});

describe("dedupeFilItems", () => {
  const guild = { target_type: "guild", target_id: "oasis", target_name: "Coopérative Oasis" };

  it("shows one row when someone follows and joins the same guild at the same time: the join", () => {
    const follow = item({ action: "followed", ...guild, created_at: at(5) });
    const join = item({ action: "guild_joined", ...guild, created_at: at(5) });
    expect(dedupeFilItems([follow, join])).toEqual([join]);
    expect(dedupeFilItems([join, follow])).toEqual([join]);
  });

  it("keeps a follow and a join far apart: two separate pieces of news", () => {
    const follow = item({ action: "followed", ...guild, created_at: at(0) });
    const join = item({ action: "guild_joined", ...guild, created_at: "2026-12-16T10:00:00Z" });
    expect(dedupeFilItems([join, follow])).toHaveLength(2);
  });

  it("keeps follows and joins of different people or different guilds", () => {
    const follow = item({ action: "followed", ...guild, actor_id: "bruno" });
    const join = item({ action: "guild_joined", ...guild });
    const other = item({ action: "followed", target_type: "guild", target_id: "autre" });
    expect(dedupeFilItems([follow, join, other])).toHaveLength(3);
  });

  it("hides the creator's join behind the new guild", () => {
    const created = item({ kind: "new_entity", item_key: "guild:oasis", action: "guild", title: "Coopérative Oasis", ...guild, created_at: at(1) });
    const join = item({ action: "guild_joined", ...guild, created_at: at(1) });
    expect(dedupeFilItems([created, join])).toEqual([created]);
  });

  it("keeps only the latest of the same action twice within the hour", () => {
    const latest = item({ action: "post_upvoted", target_type: "post", target_id: "p1", created_at: at(30) });
    const earlier = item({ action: "post_upvoted", target_type: "post", target_id: "p1", created_at: at(2) });
    expect(dedupeFilItems([latest, earlier])).toEqual([latest]);
  });

  it("keeps every comment, even on the same target", () => {
    const a = item({ action: "comment_created", target_type: "quest", target_id: "q1", excerpt: "Un", created_at: at(3) });
    const b = item({ action: "comment_created", target_type: "quest", target_id: "q1", excerpt: "Deux", created_at: at(2) });
    expect(dedupeFilItems([a, b])).toEqual([a, b]);
  });

  it("drops a row repeated across two pages", () => {
    const a = item({ item_key: "interaction:same", action: "followed", target_type: "user", target_id: "u2" });
    expect(dedupeFilItems([a, { ...a }])).toHaveLength(1);
  });

  it("never merges publications", () => {
    const p1 = item({ kind: "post", item_key: "post:1" });
    const p2 = item({ kind: "post", item_key: "post:2" });
    expect(dedupeFilItems([p1, p2])).toHaveLength(2);
  });

  it("hides every pod row: pods are hidden everywhere (PA, 2026-12-15)", () => {
    const joined = item({ action: "pod_joined", target_type: "pod", target_id: "pd1" });
    const followed = item({ action: "followed", target_type: "POD", target_id: "pd1" });
    const post = item({ kind: "post", item_key: "post:pod", action: "POD", place_type: "POD", place_id: "pd1" });
    const kept = item({ action: "guild_joined", ...guild });
    expect(dedupeFilItems([joined, followed, post, kept])).toEqual([kept]);
  });
});

describe("groupFilItems", () => {
  const followUser = (id: string, actor = "alice") => item({ action: "followed", target_type: "user", target_id: id, actor_id: actor });

  it("groups three or more consecutive people followed by the same person", () => {
    const entries = groupFilItems([followUser("a"), followUser("b"), followUser("c")]);
    expect(entries).toHaveLength(1);
    expect(entries[0].type).toBe("group");
    if (entries[0].type === "group") {
      expect(entries[0].groupKind).toBe("followed_user");
      expect(entries[0].items).toHaveLength(3);
    }
  });

  it("keeps two similar rows apart, and a different row breaks the run", () => {
    expect(groupFilItems([followUser("a"), followUser("b")]).map((e) => e.type)).toEqual(["item", "item"]);
    const post = item({ kind: "post", item_key: "post:x" });
    expect(groupFilItems([followUser("a"), followUser("b"), post, followUser("c")]).map((e) => e.type))
      .toEqual(["item", "item", "item", "item"]);
    expect(groupFilItems([followUser("a"), followUser("b"), followUser("c", "bruno")]).map((e) => e.type))
      .toEqual(["item", "item", "item"]);
  });

  it("groups a batch of new structures (an import) whoever created them", () => {
    const entities = ["a", "b", "c", "d"].map((id) => item({ kind: "new_entity", item_key: `guild:${id}`, actor_id: null, action: "place" }));
    const entries = groupFilItems(entities);
    expect(entries).toHaveLength(1);
    if (entries[0].type === "group") expect(entries[0].groupKind).toBe("new_entity");
  });

  it("groups new quests of the same guild, never publications", () => {
    const quests = ["a", "b", "c"].map((id) => item({ kind: "new_quest", item_key: `quest:${id}`, parent_id: "g1" }));
    expect(groupFilItems(quests)[0].type).toBe("group");
    expect(filGroupKey(item({ kind: "post" }))).toBeNull();
    expect(filGroupKey(item({ kind: "quest_update" }))).toBeNull();
  });
});

describe("links and labels", () => {
  it("builds links for every target with a page", () => {
    expect(filTargetLink({ target_type: "guild", target_id: "g1", parent_id: null })).toBe("/guilds/g1");
    expect(filTargetLink({ target_type: "post", target_id: "p1", parent_id: null })).toBe("/feed?post=p1");
    expect(filTargetLink({ target_type: "quest_update", target_id: "u1", parent_id: "q1" })).toBe("/quests/q1?tab=updates");
    expect(filTargetLink({ target_type: "event", target_id: "e1", parent_id: "g1" })).toBe("/events/e1");
    expect(filTargetLink({ target_type: "achievement", target_id: "a1", parent_id: null })).toBeNull();
  });

  it("uses translated verbs, never the raw action", () => {
    expect(filActionKey({ action: "guild_joined", target_type: "guild" })).toBe("fil.action.guild_joined");
    expect(filActionKey({ action: "followed", target_type: "user" })).toBe("fil.action.followed_user");
    expect(filActionKey({ action: "followed", target_type: "guild" })).toBe("fil.action.followed");
    expect(filActionKey({ action: "subtask_deleted", target_type: "subtask" })).toBe("fil.action.other");
  });
});

describe("active filters", () => {
  it("counts nothing on the default Fil, a blank search included", () => {
    expect(countFilFilters(DEFAULT_FIL_FILTERS)).toBe(0);
    expect(countFilFilters({ ...DEFAULT_FIL_FILTERS, search: "  " })).toBe(0);
  });

  it("counts every filter that hides something, scope, kinds and search included", () => {
    expect(countFilFilters({ ...DEFAULT_FIL_FILTERS, scope: "following" })).toBe(1);
    expect(countFilFilters({
      scope: "following", kinds: ["posts", "quests"], search: "eau", source: "GUILD", media: "image",
      topicIds: ["a", "b"], territoryIds: ["c"],
    })).toBe(8);
  });
});
