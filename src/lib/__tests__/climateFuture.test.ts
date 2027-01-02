import { afterEach, describe, expect, it, vi } from "vitest";
import { cellIndex, fetchClimateFuture, netcdfOffsets } from "@/lib/climateFuture";

/** Petit fichier NetCDF classique : une dimension, un attribut global, deux variables. */
function sample(version: 1 | 2): ArrayBuffer {
  const out: number[] = [];
  const int = (v: number) => out.push((v >>> 24) & 255, (v >>> 16) & 255, (v >>> 8) & 255, v & 255);
  const text = (s: string) => { int(s.length); [...s].forEach((c) => out.push(c.charCodeAt(0))); while (out.length % 4) out.push(0); };
  const attribute = (k: string, v: string) => { text(k); int(2); text(v); };
  const begin = (v: number) => { if (version === 2) int(0); int(v); };
  out.push(67, 68, 70, version); int(0);
  int(10); int(1); text("lat"); int(721);
  int(12); int(1); attribute("title", "essai");
  int(11); int(2);
  text("lat"); int(1); int(0); int(0); int(0); int(5); int(4); begin(4000);
  text("anomaly-tas"); int(1); int(0); int(12); int(1); attribute("units", "degC"); int(5); int(4); begin(9000);
  return new Uint8Array(out).buffer;
}

describe("climat à venir", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("trouve où commencent les données, dans les deux formats", () => {
    for (const version of [1, 2] as const) expect([...netcdfOffsets(sample(version))]).toEqual([["lat", 4000], ["anomaly-tas", 9000]]);
    expect(() => netcdfOffsets(new TextEncoder().encode("\u0089HDF-------------").buffer as ArrayBuffer)).toThrow();
  });

  it("choisit la maille la plus proche, aux pôles et à l'antiméridien aussi", () => {
    expect(cellIndex({ lat: -90, lon: -180 })).toBe(0);
    expect(cellIndex({ lat: 48, lon: 3.75 })).toBe(552 * 1440 + 735);
    expect(cellIndex({ lat: 90, lon: 179.99 })).toBe(720 * 1440);
  });

  it("refuse le fichier entier au lieu de le télécharger", async () => {
    vi.stubGlobal("AbortSignal", { timeout: (): undefined => undefined }); // absent de jsdom
    vi.stubGlobal("fetch", vi.fn(async () => new Response("x", { status: 200 })));
    await expect(fetchClimateFuture({ lat: 48, lon: 3 })).rejects.toThrow("cckp: 200");
  });
});
