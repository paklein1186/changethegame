/**
 * Validation d'un dossier d'intégration : crée la guilde, son territoire, ses quêtes et leurs besoins avec les
 * mêmes écritures qu'une création à la main (useCreateGuild, QuestCreate), donc avec les règles d'accès de la
 * personne. Après chaque création, l'avancement est enregistré dans le brouillon : une reprise après une erreur
 * ne recrée rien. finish_integration garde ensuite la trace et supprime le brouillon.
 */
import type { SupabaseClient } from "@supabase/supabase-js";
import { autoFollowEntity } from "@/hooks/useFollow";
import { guildTypeFor, questNatureFor, questStatusFor, type IntegrationDossier, type IntegrationProgress } from "./format";
import type { OrgDecision } from "./plan";

export interface QuestChoice {
  on: boolean;
  visible: boolean;
  /** Reprendre l'image publiée pour ce projet (cochée par la personne). */
  image?: boolean;
  title: string;
  description: string;
  needs: boolean[];
  /** Projet rattaché à une quête ou une guilde qui existe déjà, au lieu d'être créé. */
  link?: { kind: "quest" | "guild"; id: string; i_am_admin: boolean } | null;
}

export interface IntegrationSelection {
  presentation: boolean;
  /** Reprendre le logo publié par l'organisation (cochée par la personne). */
  logo?: boolean;
  /** Reprendre ses pages LinkedIn, Instagram et X. */
  socials?: boolean;
  /** Reprendre les thèmes proposés pour l'organisation et ses projets. */
  themes?: boolean;
  territory: boolean;
  quests: QuestChoice[];
}

export interface ApplyInput {
  client: SupabaseClient;
  userId: string;
  draftId: string;
  rawPayload: Record<string, unknown>;
  dossier: IntegrationDossier;
  progress: IntegrationProgress;
  decision: Extract<OrgDecision, { kind: "create" } | { kind: "link" }>;
  territoryId: string | null;
  selection: IntegrationSelection;
  onStep?: (done: number, total: number) => void;
}

/** Nombre d'écritures à faire, pour la barre d'avancement. */
export function countSteps(selection: IntegrationSelection, withTerritory: boolean): number {
  return 1 + (withTerritory ? 1 : 0) + selection.quests.reduce((n, q) => n + (q.on ? 1 + (addsNeeds(q) ? q.needs.filter(Boolean).length : 0) : 0), 0);
}

/** Les besoins vont dans une quête créée, ou dans une quête existante que la personne administre ; jamais ailleurs. */
export function addsNeeds(q: QuestChoice): boolean {
  return !q.link || (q.link.kind === "quest" && q.link.i_am_admin);
}

export async function applyIntegration(input: ApplyInput): Promise<{ guildId: string; recordId: string; questIds: string[] }> {
  const { client, userId, draftId, dossier, decision, selection } = input;
  const progress: IntegrationProgress = { quests: {}, needs: {}, ...input.progress };
  progress.quests = { ...(progress.quests ?? {}) };
  progress.needs = { ...(progress.needs ?? {}) };
  progress.links = { ...(progress.links ?? {}) };
  const withTerritory = selection.territory && !!input.territoryId;
  const total = countSteps(selection, withTerritory);
  let done = 0;
  const step = async () => {
    done += 1;
    input.onStep?.(done, total);
    const { error } = await client.from("integration_drafts" as any)
      .update({ payload: { ...input.rawPayload, _progress: progress }, updated_at: new Date().toISOString() })
      .eq("id", draftId);
    if (error) throw error;
  };

  // Thèmes du catalogue (topics) : les slugs inconnus sont ignorés. Une erreur ici ne bloque pas la validation.
  const themeIds = new Map<string, string>();
  if (selection.themes) {
    const slugs = [...new Set([...(dossier.organisation.thematiques ?? []), ...dossier.quetes.flatMap((q) => q.thematiques ?? [])])];
    if (slugs.length) {
      const { data } = await client.from("topics").select("id, slug").in("slug", slugs).eq("is_deleted", false);
      for (const row of (data ?? []) as { id: string; slug: string }[]) themeIds.set(row.slug, row.id);
    }
  }
  const idsOf = (slugs: string[] = []) => [...new Set(slugs.map((s) => themeIds.get(s)).filter((id): id is string => !!id))];

  // 1. La guilde
  let guildId = decision.kind === "link" ? decision.guild.id : progress.guild_id;
  if (!guildId) {
    const org = dossier.organisation;
    const { data: guild, error } = await client.from("guilds").insert({
      name: org.nom,
      description: selection.presentation ? org.presentation?.texte ?? null : null,
      logo_url: selection.logo ? org.logo?.url ?? null : null,
      linkedin_url: selection.socials ? org.reseaux?.linkedin ?? null : null,
      instagram_url: selection.socials ? org.reseaux?.instagram ?? null : null,
      twitter_url: selection.socials ? org.reseaux?.x ?? null : null,
      website_url: org.site ?? null,
      type: guildTypeFor(org.type),
      is_draft: false,
      is_approved: false,
      created_by_user_id: userId,
    } as any).select("id").single();
    if (error) throw error;
    guildId = (guild as { id: string }).id;
    const { error: memErr } = await client.from("guild_members").insert({ guild_id: guildId, user_id: userId, role: "ADMIN" } as any);
    if (memErr) throw memErr;
    await autoFollowEntity(userId, "GUILD", guildId);
    const guildThemes = idsOf(org.thematiques);
    if (guildThemes.length) await client.from("guild_topics").insert(guildThemes.map((topic_id) => ({ guild_id: guildId!, topic_id })));
    client.rpc("emit_ctg_for_contribution", {
      p_user_id: userId, p_contribution_type: "guild_created", p_related_entity_id: guildId, p_related_entity_type: "guild",
    } as any).then(() => {});
  }
  progress.guild_id = guildId;
  await step();

  // 2. Son territoire
  if (withTerritory && !progress.territory_linked) {
    const { data: linked } = await client.from("guild_territories").select("id")
      .eq("guild_id", guildId).eq("territory_id", input.territoryId!).limit(1);
    if (!linked?.length) {
      const { error } = await client.from("guild_territories").insert({ guild_id: guildId, territory_id: input.territoryId!, is_primary: decision.kind === "create" });
      if (error) throw error;
    }
    progress.territory_linked = true;
    await step();
  }

  // 3. Les quêtes et leurs besoins
  for (const [qi, choice] of selection.quests.entries()) {
    if (!choice.on) continue;
    const source = dossier.quetes[qi];
    let questId = progress.quests[String(qi)];
    if (choice.link && !questId) {
      // Rattacher : la guilde du dossier devient partenaire de la quête, ou membre du réseau de la guilde.
      // Directement si la personne administre les deux côtés, sinon les responsables de l'autre côté décident.
      const link = choice.link;
      if (!progress.links[String(qi)]) {
        const { data: status, error } = link.kind === "quest"
          ? await client.rpc("request_quest_link" as any, { p_quest_id: link.id, p_entity_type: "GUILD", p_entity_id: guildId, p_link_type: "partner" } as any)
          : await client.rpc("request_guild_link" as any, { p_guild_id: link.id, p_entity_type: "GUILD", p_entity_id: guildId, p_link_type: "member" } as any);
        if (error) throw error;
        progress.links[String(qi)] = `${link.kind}:${link.id}:${String(status)}`;
        await step();
      }
      if (!addsNeeds(choice)) continue;
      questId = link.id;
    }
    if (!questId) {
      const { data: quest, error } = await client.from("quests").insert({
        title: choice.title.trim() || source.titre,
        description: choice.description.trim() || null,
        status: questStatusFor(source.statut),
        monetization_type: "FREE",
        reward_xp: 100,
        is_featured: false,
        created_by_user_id: userId,
        guild_id: guildId,
        is_draft: !choice.visible,
        cover_image_url: choice.image ? source.image?.url ?? null : null,
        quest_nature: questNatureFor(source.nature),
        payout_user_id: userId,
        price_currency: "EUR",
      } as any).select("id").single();
      if (error) throw error;
      questId = (quest as { id: string }).id;
      if (withTerritory) await client.from("quest_territories").insert({ quest_id: questId, territory_id: input.territoryId! });
      await client.from("quest_hosts").insert({ quest_id: questId, entity_type: "GUILD", entity_id: guildId, role: "PRIMARY", created_by_user_id: userId } as any);
      await client.from("quest_affiliations" as any).insert({ quest_id: questId, entity_type: "GUILD", entity_id: guildId, created_by_user_id: userId } as any);
      const questThemes = idsOf(source.thematiques);
      if (questThemes.length) await client.from("quest_topics").insert(questThemes.map((topic_id) => ({ quest_id: questId!, topic_id })));
      progress.quests[String(qi)] = questId;
      await step();
    }
    for (const [ni, keep] of choice.needs.entries()) {
      const key = `${qi}.${ni}`;
      if (!keep || progress.needs[key]) continue;
      const need = source.besoins[ni];
      const { data: row, error } = await client.from("quest_needs" as any).insert({
        quest_id: questId,
        title: need.titre,
        description: need.description ?? null,
        category: need.categorie,
        status: "OPEN",
        created_by_user_id: userId,
      } as any).select("id").single();
      if (error) throw error;
      progress.needs[key] = (row as unknown as { id: string }).id;
      await step();
    }
  }

  // 4. La trace : ids créés et leurs sources, jamais le contenu du dossier
  const created = {
    guild: { id: guildId, created: decision.kind === "create" },
    territory_id: withTerritory ? input.territoryId : null,
    quests: Object.entries(progress.quests).map(([qi, id]) => ({ id, source: dossier.quetes[Number(qi)]?.source ?? null })),
    linked: Object.entries(progress.links).map(([qi, value]) => {
      const [kind, id, status] = value.split(":");
      return { kind, id, status, source: dossier.quetes[Number(qi)]?.source ?? null };
    }),
    needs: Object.entries(progress.needs).map(([key, id]) => {
      const [qi, ni] = key.split(".").map(Number);
      return { id, source: dossier.quetes[qi]?.besoins[ni]?.source ?? null };
    }),
    missing: dossier.manquant,
  };
  const { data: recordId, error } = await client.rpc("finish_integration" as any, { p_draft_id: draftId, p_guild_id: guildId, p_created: created } as any);
  if (error) throw error;
  // Les quêtes créées ou reliées : ce que la veille de l'assistant suivra, si la personne la prépare.
  const questIds = [...created.quests.map((q) => q.id), ...created.linked.filter((l) => l.kind === "quest").map((l) => l.id)];
  return { guildId, recordId: recordId as unknown as string, questIds };
}
