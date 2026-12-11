import { describe, expect, it } from "vitest";
import { coverPhotos, coversSearched, randomCover, type CoverCredit } from "@/lib/coverCredit";

const credit: CoverCredit = { author: "Zairon", license: "CC BY-SA 4.0", license_url: null as string | null, source_url: "https://commons.wikimedia.org/wiki/File:Namur.jpg" };

describe("territory cover photos", () => {
  it("reads the free photos found on Wikidata and Commons", () => {
    const stats = { cover_photos: [{ url: "a.jpg", credit }, { url: "b.jpg", credit }, { url: "c.jpg" }], cover_version: 4 };
    expect(coverPhotos(stats).map((p) => p.url)).toEqual(["a.jpg", "b.jpg"]);
    expect(coversSearched(stats)).toBe(true);
  });

  it("keeps an older credited photo but never an AI-generated cover", () => {
    expect(coverPhotos({ cover_url: "old.jpg", cover_credit: credit, cover_version: 3 })).toEqual([{ url: "old.jpg", credit }]);
    expect(coverPhotos({ cover_url: "ai.png", cover_source: "ai", cover_brief: "a river" })).toEqual([]);
    expect(coverPhotos({ cover_url: "legacy.png" })).toEqual([]);
    expect(coversSearched({ cover_url: "ai.png", cover_version: 3 })).toBe(false);
  });

  it("an empty search means a plain background, not a retry on every visit", () => {
    const stats = { cover_photos: [] as unknown[], cover_version: 4, cover_source: "none" };
    expect(coverPhotos(stats)).toEqual([]);
    expect(coversSearched(stats)).toBe(true);
  });

  it("draws one photo at random", () => {
    const photos = [{ url: "a", credit }, { url: "b", credit }, { url: "c", credit }];
    expect(randomCover(photos, 0)?.url).toBe("a");
    expect(randomCover(photos, 0.5)?.url).toBe("b");
    expect(randomCover(photos, 0.9999)?.url).toBe("c");
    expect(randomCover(photos, 1)?.url).toBe("c");
    expect(randomCover([], 0.3)).toBeNull();
  });
});
