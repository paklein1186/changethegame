import { readdirSync, readFileSync } from "node:fs";

/**
 * La dernière migration qui définit une fonction avant `beforeFile`, quelle que soit sa forme (CREATE ou CREATE OR
 * REPLACE) : une fonction reprise doit partir de là. Le 28/12, my_active_quests a été reprise d'une version plus
 * ancienne parce que la dernière était écrite « CREATE FUNCTION » ; Lovable a refusé la migration (42P13).
 */
export function latestDefinitionFile(name: string, beforeFile: string, dir = "supabase/migrations"): string | null {
  const re = new RegExp(`CREATE (OR REPLACE )?FUNCTION public\\.${name}\\(`);
  const files = readdirSync(dir).filter((f) => f.endsWith(".sql") && f < beforeFile).sort();
  let last: string | null = null;
  for (const f of files) if (re.test(readFileSync(`${dir}/${f}`, "utf8"))) last = `${dir}/${f}`;
  return last;
}

/** Le corps d'une définition, ramené à « CREATE OR REPLACE » pour comparer une reprise à son original. */
export function functionBody(sql: string, name: string): string {
  const m = new RegExp(`CREATE (OR REPLACE )?FUNCTION public\\.${name}\\(`).exec(sql);
  if (!m) throw new Error(`${name} absente`);
  return sql.slice(m.index, sql.indexOf("$$;", m.index)).replace(/^CREATE FUNCTION/, "CREATE OR REPLACE FUNCTION");
}
