import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import type { FacetKind, FacetValue, MethodologyFacet, MethodologyListItem, PracticeStatus } from "@/lib/methodologies";

/* Les tables des méthodologies ne sont pas encore dans les types générés : lecture par `as any`, écriture par RPC. */
const db = supabase as any;

export const METHODOLOGY_KEYS = {
  all: ["methodologies"] as const,
  list: ["methodologies", "list"] as const,
  facets: ["methodologies", "facets"] as const,
  detail: (slug: string) => ["methodologies", "detail", slug] as const,
  ofUser: (userId: string) => ["methodologies", "user", userId] as const,
  ofEntity: (type: string, id: string) => ["methodologies", "entity", type, id] as const,
};

export function useMethodologyFacets() {
  return useQuery({
    queryKey: METHODOLOGY_KEYS.facets,
    staleTime: 10 * 60_000,
    queryFn: async (): Promise<MethodologyFacet[]> => {
      const { data, error } = await db.from("methodology_facets").select("kind, code, label_i18n, sort_order")
        .order("kind").order("sort_order");
      if (error) throw error;
      return (data ?? []) as MethodologyFacet[];
    },
  });
}

/** Toutes les méthodologies lisibles (quelques centaines au plus) : le filtre se fait à l'écran. */
export function useMethodologyList(enabled = true) {
  return useQuery({
    queryKey: METHODOLOGY_KEYS.list,
    enabled,
    staleTime: 60_000,
    retry: false,
    queryFn: async (): Promise<MethodologyListItem[]> => {
      const { data, error } = await db.from("methodologies")
        .select("id, slug, title, summary, cover_image_url, parent_id, audiences, methodology_topics(topic_id), methodology_facet_values(kind, code), methodology_practitioners(status)")
        .eq("is_deleted", false)
        .order("title")
        .limit(1000);
      if (error) throw error;
      return (data ?? []).map((m: any) => {
        const practitioners = (m.methodology_practitioners ?? []) as { status: PracticeStatus }[];
        return {
          id: m.id, slug: m.slug, title: m.title, summary: m.summary, cover_image_url: m.cover_image_url,
          parent_id: m.parent_id, audiences: m.audiences ?? [],
          topic_ids: (m.methodology_topics ?? []).map((t: any) => t.topic_id),
          facets: (m.methodology_facet_values ?? []) as FacetValue[],
          practitioners: practitioners.length,
          recognised: practitioners.filter((p) => p.status === "recognised").length,
        };
      });
    },
  });
}

export interface PersonLite { user_id: string; name: string | null; avatar_url: string | null }

export interface MethodologyDetail {
  id: string;
  slug: string;
  title: string;
  summary: string | null;
  description: string | null;
  cover_image_url: string | null;
  license: string;
  audiences: string[];
  parent_id: string | null;
  detached_from_id: string | null;
  source_quest_id: string | null;
  publisher_guild_id: string | null;
  publisher_company_id: string | null;
  created_by: string | null;
  current_version: number;
  is_deleted: boolean;
  created_at: string;
  updated_at: string;
  topic_ids: string[];
  facets: FacetValue[];
  parent: { id: string; slug: string; title: string } | null;
  detachedFrom: { id: string; slug: string; title: string } | null;
  variants: { id: string; slug: string; title: string; summary: string | null }[];
  versions: { id: string; version: number; title: string; note: string | null; edited_by: string | null; created_at: string }[];
  documents: {
    id: string; kind: "file" | "link"; storage_path: string | null; url: string | null; title: string;
    excerpt: string | null; license: string; created_at: string;
  }[];
  stewards: PersonLite[];
  practitioners: (PersonLite & { status: PracticeStatus; note: string | null; recognised_at: string | null; show_on_entities: boolean; recognised_by: string | null })[];
  entityUses: { entity_type: "GUILD" | "COMPANY"; entity_id: string; note: string | null; name: string; logo_url: string | null }[];
  publisher: { type: "GUILD" | "COMPANY"; id: string; name: string } | null;
}

async function profilesById(ids: string[]): Promise<Map<string, PersonLite>> {
  const unique = [...new Set(ids.filter(Boolean))];
  if (unique.length === 0) return new Map();
  const { data } = await supabase.from("profiles").select("user_id, name, avatar_url").in("user_id", unique);
  return new Map((data ?? []).map((p: any) => [p.user_id, p as PersonLite]));
}

export function useMethodology(slug: string | undefined) {
  return useQuery({
    queryKey: METHODOLOGY_KEYS.detail(slug ?? ""),
    enabled: !!slug,
    retry: false,
    queryFn: async (): Promise<MethodologyDetail | null> => {
      const { data: m, error } = await db.from("methodologies").select("*").eq("slug", slug).maybeSingle();
      if (error) throw error;
      if (!m) return null;
      const [topics, facets, versions, documents, stewards, practitioners, uses, variants, related] = await Promise.all([
        db.from("methodology_topics").select("topic_id").eq("methodology_id", m.id),
        db.from("methodology_facet_values").select("kind, code").eq("methodology_id", m.id),
        db.from("methodology_versions").select("id, version, title, note, edited_by, created_at").eq("methodology_id", m.id)
          .order("version", { ascending: false }).limit(100),
        db.from("methodology_documents").select("id, kind, storage_path, url, title, excerpt, license, created_at")
          .eq("methodology_id", m.id).order("created_at"),
        db.from("methodology_stewards").select("user_id").eq("methodology_id", m.id).order("created_at"),
        db.from("methodology_practitioners").select("user_id, status, note, recognised_at, recognised_by, show_on_entities")
          .eq("methodology_id", m.id).limit(500),
        db.from("methodology_entity_uses").select("entity_type, entity_id, note").eq("methodology_id", m.id).limit(200),
        db.from("methodologies").select("id, slug, title, summary").eq("parent_id", m.id).eq("is_deleted", false).order("title"),
        [m.parent_id, m.detached_from_id].some(Boolean)
          ? db.from("methodologies").select("id, slug, title").in("id", [m.parent_id, m.detached_from_id].filter(Boolean))
          : Promise.resolve({ data: [] }),
      ]);
      const people = await profilesById([
        ...(stewards.data ?? []).map((s: any) => s.user_id),
        ...(practitioners.data ?? []).map((p: any) => p.user_id),
      ]);
      const person = (id: string): PersonLite => people.get(id) ?? { user_id: id, name: null, avatar_url: null };

      const useRows = (uses.data ?? []) as { entity_type: "GUILD" | "COMPANY"; entity_id: string; note: string | null }[];
      const guildIds = useRows.filter((u) => u.entity_type === "GUILD").map((u) => u.entity_id);
      const companyIds = useRows.filter((u) => u.entity_type === "COMPANY").map((u) => u.entity_id);
      if (m.publisher_guild_id) guildIds.push(m.publisher_guild_id);
      if (m.publisher_company_id) companyIds.push(m.publisher_company_id);
      const [guilds, companies] = await Promise.all([
        guildIds.length ? supabase.from("guilds").select("id, name, logo_url").in("id", guildIds).eq("is_deleted", false) : Promise.resolve({ data: [] as any[] }),
        companyIds.length ? supabase.from("companies").select("id, name, logo_url").in("id", companyIds).eq("is_deleted", false) : Promise.resolve({ data: [] as any[] }),
      ]);
      const entityName = new Map<string, { name: string; logo_url: string | null }>();
      for (const g of guilds.data ?? []) entityName.set(`GUILD:${g.id}`, g);
      for (const c of companies.data ?? []) entityName.set(`COMPANY:${c.id}`, c);
      const relatedRows = (related.data ?? []) as { id: string; slug: string; title: string }[];

      const publisherKey = m.publisher_guild_id ? `GUILD:${m.publisher_guild_id}` : m.publisher_company_id ? `COMPANY:${m.publisher_company_id}` : null;
      const publisherEntity = publisherKey ? entityName.get(publisherKey) : undefined;

      return {
        ...m,
        audiences: m.audiences ?? [],
        topic_ids: (topics.data ?? []).map((t: any) => t.topic_id),
        facets: (facets.data ?? []) as { kind: FacetKind; code: string }[],
        parent: relatedRows.find((r) => r.id === m.parent_id) ?? null,
        detachedFrom: relatedRows.find((r) => r.id === m.detached_from_id) ?? null,
        variants: variants.data ?? [],
        versions: versions.data ?? [],
        documents: documents.data ?? [],
        stewards: (stewards.data ?? []).map((s: any) => person(s.user_id)),
        practitioners: (practitioners.data ?? []).map((p: any) => ({ ...person(p.user_id), ...p })),
        entityUses: useRows
          .filter((u) => entityName.has(`${u.entity_type}:${u.entity_id}`))
          .map((u) => ({ ...u, ...entityName.get(`${u.entity_type}:${u.entity_id}`)! })),
        publisher: publisherKey && publisherEntity
          ? { type: publisherKey.startsWith("GUILD") ? "GUILD" : "COMPANY", id: publisherKey.split(":")[1], name: publisherEntity.name }
          : null,
      } as MethodologyDetail;
    },
  });
}

export interface UserPractice {
  methodology_id: string;
  slug: string;
  title: string;
  /** null : gardien·ne sans pratique déclarée. */
  status: PracticeStatus | null;
  show_on_entities: boolean;
  is_steward: boolean;
}

/** Méthodologies pratiquées (déclarées ou reconnues) et gardées par une personne, pour son profil. */
export function useUserMethodologies(userId: string | undefined) {
  return useQuery({
    queryKey: METHODOLOGY_KEYS.ofUser(userId ?? ""),
    enabled: !!userId,
    staleTime: 60_000,
    retry: false,
    queryFn: async (): Promise<UserPractice[]> => {
      const [practices, stewardships] = await Promise.all([
        db.from("methodology_practitioners").select("status, show_on_entities, methodologies!inner(id, slug, title, is_deleted)")
          .eq("user_id", userId).eq("methodologies.is_deleted", false),
        db.from("methodology_stewards").select("methodologies!inner(id, slug, title, is_deleted)")
          .eq("user_id", userId).eq("methodologies.is_deleted", false),
      ]);
      if (practices.error) throw practices.error;
      const out = new Map<string, UserPractice>();
      for (const p of practices.data ?? []) {
        const m = p.methodologies;
        out.set(m.id, { methodology_id: m.id, slug: m.slug, title: m.title, status: p.status, show_on_entities: p.show_on_entities, is_steward: false });
      }
      for (const s of stewardships.data ?? []) {
        const m = s.methodologies;
        const row = out.get(m.id);
        if (row) row.is_steward = true;
        else out.set(m.id, { methodology_id: m.id, slug: m.slug, title: m.title, status: null, show_on_entities: false, is_steward: true });
      }
      return [...out.values()].sort((a, b) => a.title.localeCompare(b.title));
    },
  });
}

export interface EntityMethodologies {
  uses: { methodology_id: string; slug: string; title: string; summary: string | null; note: string | null }[];
  members: { methodology_id: string; slug: string; title: string; people: { user_id: string; name: string | null; avatar_url: string | null; status: PracticeStatus }[] }[];
}

/** Ce qu'une guilde ou une organisation déclare utiliser, et ce que ses membres pratiquent avec leur accord. */
export function useEntityMethodologies(entityType: "GUILD" | "COMPANY", entityId: string | undefined) {
  return useQuery({
    queryKey: METHODOLOGY_KEYS.ofEntity(entityType, entityId ?? ""),
    enabled: !!entityId,
    staleTime: 60_000,
    retry: false,
    queryFn: async (): Promise<EntityMethodologies> => {
      const [uses, members] = await Promise.all([
        db.from("methodology_entity_uses").select("note, methodologies!inner(id, slug, title, summary, is_deleted)")
          .eq("entity_type", entityType).eq("entity_id", entityId).eq("methodologies.is_deleted", false),
        db.rpc("entity_member_methodologies", { p_entity_type: entityType, p_entity_id: entityId }),
      ]);
      if (uses.error) throw uses.error;
      const grouped = new Map<string, EntityMethodologies["members"][number]>();
      for (const r of (members.data ?? []) as any[]) {
        if (!grouped.has(r.methodology_id)) grouped.set(r.methodology_id, { methodology_id: r.methodology_id, slug: r.slug, title: r.title, people: [] });
        grouped.get(r.methodology_id)!.people.push({ user_id: r.user_id, name: r.name, avatar_url: r.avatar_url, status: r.status });
      }
      return {
        uses: (uses.data ?? []).map((u: any) => ({
          methodology_id: u.methodologies.id, slug: u.methodologies.slug, title: u.methodologies.title,
          summary: u.methodologies.summary, note: u.note,
        })),
        members: [...grouped.values()],
      };
    },
  });
}

/** Appelle une fonction des méthodologies et rafraîchit toutes les vues qui en dépendent. */
export function useMethodologyRpc<TArgs extends Record<string, unknown>, TResult = unknown>(fn: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (args: TArgs): Promise<TResult> => {
      const { data, error } = await db.rpc(fn, args);
      if (error) throw error;
      return data as TResult;
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: METHODOLOGY_KEYS.all }),
  });
}

/** Guildes et organisations que la personne administre, pour « Publier au nom de ». */
export function usePublishableEntities(userId: string | undefined, enabled: boolean) {
  return useQuery({
    queryKey: ["methodologies", "publishable", userId],
    enabled: !!userId && enabled,
    staleTime: 5 * 60_000,
    queryFn: async () => {
      const [guilds, companies] = await Promise.all([
        supabase.from("guild_members").select("guild_id, guilds!inner(name, is_deleted)").eq("user_id", userId!).eq("role", "ADMIN"),
        supabase.from("company_members").select("company_id, role, companies!inner(name, is_deleted)").eq("user_id", userId!),
      ]);
      const out: { value: string; label: string }[] = [];
      for (const g of (guilds.data ?? []) as any[]) if (!g.guilds?.is_deleted) out.push({ value: `GUILD:${g.guild_id}`, label: g.guilds.name });
      for (const c of (companies.data ?? []) as any[]) {
        if (["ADMIN", "OWNER"].includes(String(c.role).toUpperCase()) && !c.companies?.is_deleted) {
          out.push({ value: `COMPANY:${c.company_id}`, label: c.companies.name });
        }
      }
      return out.sort((a, b) => a.label.localeCompare(b.label));
    },
  });
}
