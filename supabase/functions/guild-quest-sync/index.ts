// Publication automatique des projets Trois-Tiers en quêtes de la guilde (palier 2, étape B1).
//
//   POST /functions/v1/guild-quest-sync
//   X-Site-Key: <clé du site>                                (toujours)
//   Authorization: Bearer <jeton CTG de la personne>         (create : coordination, ou référent attesté ;
//                                                             meeting, decision : responsable de la quête ou coordination)
//   { "action": "create" | "update" | "withdraw" | "status" | "guild_quests" | "create_auto" | "news" | "needs" | "needs_push" | "proposals" | "proposal_decide"
//              | "tasks_push" | "register_push" | "cadre_push" | "liens_push" | "meeting" | "decision" | "changes" | "notify", "projet_id": "<uuid>", "quest_id"?: "<uuid>", "face": { … },
//     "visibilite"?: { "mode": "public" } | { "mode": "membres", "niveau_minimum": "N2" | "N3" } | { "mode": "equipe" },
//     "classe"?: "missions" | "projet_structurant" | "groupe_de_travail" | "socle" | …,
//     "cadre"?: { version, intention, modalites, pressenties, publie_le }, "mode_entree"?: "ouvert" | "sous_validation" | "ferme",
//     "face.territoires"?: [id], "face.entites"?: [{ type: "GUILD" | "COMPANY", id, role }] }
// Le cadre se verse une seule fois, avec create (activation) ou cadre_push (quête déjà activée sans cadre). Lieux,
// organisations et territoires (identifiants CTG seulement) : dans la face, avec create ou liens_push, ajout seul.
//
// Process des chantiers du 8/12 (remplace le 4/12) : la quête fait foi une fois activée. tasks_push déménage les tâches
// absentes sans jamais modifier celles de la quête ; register_push ajoute les parties prenantes sans retirer personne ni
// imposer de classe ; create_auto est retirée (410). changes lit ce qui a bougé sur CTG depuis une date.
//
// Chaque réponse porte "visibilite_appliquee_par_la_base" : vrai seulement si la base empêche vraiment la lecture
// des quêtes réservées (mesuré à chaque appel). Tant qu'il est faux, une visibilité « membres » est refusée (422).
//
// Création (activation explicite d'un chantier) : au nom de la personne qui active, admin de la guilde (coordination)
// ou référent·e que le site atteste ("referent": true), validé·e par la coordination sur le site et membre de la
// guilde ; le ou la référent·e entre au registre comme lead. Mises à jour : par la clé du site seule,
// et seulement sur une quête que cette fonction a reliée au projet (quest_external_links), dans la guilde.
// Fermée tant que SITE_SYNC_KEY, SITE_SYNC_GUILD_ID et SITE_SYNC_ORIGINS ne sont pas posés.
import { serve } from "https://deno.land/std@0.190.0/http/server.ts";
import { createClient } from "npm:@supabase/supabase-js@2.57.2";
import { accessEnforced, createQuest, guildQuestsForSite, publishNews, questFields, registerLead, sameKey, SyncError, updateQuest, visibilityFields, whoActivates, withdrawQuest } from "../_shared/guild-quest-sync.ts";
import { decideProposal, listNeeds, listProposals, pushNeeds, questOf } from "../_shared/guild-quest-needs.ts";
import { parseEntryMode, parseSiteCadre, pushCadre } from "../_shared/guild-quest-cadre.ts";
import { parseSiteLinks, pushLinks } from "../_shared/guild-quest-links.ts";
import { parseDecision, parseMeeting, parseRef, writeAsPerson } from "../_shared/guild-quest-meetings.ts";
import { changesSince, classId, pushRegister, pushTasks } from "../_shared/guild-quest-tasks.ts";
import { pushSiteNotifications } from "../_shared/guild-site-notify.ts";

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
// Chaque refus laisse une ligne dans les journaux : sans elle, un envoi du site refusé (clé, adresse de retour, droits)
// ne laissait aucune trace et on ne pouvait pas savoir si l'appel arrivait. Jamais la clé ni le contenu du projet :
// l'action, le code, le détail et l'origine de l'adresse de retour seulement.
const refusal = (status: number, action: unknown, body: Record<string, unknown>, lien?: unknown) => {
  let origine = "";
  try { origine = typeof lien === "string" ? new URL(lien).origin : ""; } catch { origine = "illisible"; }
  console.log(`[GUILD-QUEST-SYNC] refus ${status} action=${typeof action === "string" ? action.slice(0, 40) : "?"}`
    + ` erreur=${String(body.error ?? "")}${body.detail ? ` detail=${String(body.detail).slice(0, 120)}` : ""}${origine ? ` retour=${origine}` : ""}`);
};
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

serve(async (req) => {
  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405);
  const key = Deno.env.get("SITE_SYNC_KEY") ?? "";
  const guildId = Deno.env.get("SITE_SYNC_GUILD_ID") ?? "";
  const origins = (Deno.env.get("SITE_SYNC_ORIGINS") ?? "").split(",").map((o) => o.trim()).filter(Boolean);
  if (key.length < 32 || !UUID.test(guildId) || !origins.length) {
    refusal(503, undefined, { error: "disabled" });
    return json({ error: "disabled" }, 503);
  }
  if (!sameKey(req.headers.get("x-site-key") ?? "", key)) {
    refusal(401, undefined, { error: "Not authenticated", detail: req.headers.get("x-site-key") ? "clé du site différente" : "clé du site absente" });
    return json({ error: "Not authenticated" }, 401);
  }

  const url = Deno.env.get("SUPABASE_URL") ?? "";
  const admin = createClient(url, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "", { auth: { persistSession: false } });
  const enforced = await accessEnforced(admin);
  let body: any = null;
  const reply = (out: Record<string, unknown>, status = 200) => {
    if (status >= 400) refusal(status, body?.action, out, body?.face?.lien_retour);
    else if (["create", "create_auto", "update", "withdraw"].includes(body?.action)) {
      console.log(`[GUILD-QUEST-SYNC] ok action=${body.action} quest=${String(out.quest_id ?? "")}`);
    }
    return json({ ...out, visibilite_appliquee_par_la_base: enforced }, status);
  };
  try {
    body = await req.json().catch(() => null);
    // Lire seulement l'état de la protection, sans rien publier.
    if (body?.action === "status") return reply({ ok: true });
    // Création automatique : retirée par le process des chantiers du 8/12. Une quête ne naît que d'une activation
    // explicite (référent ou coordination, avec un cadre publié), au nom de la personne qui active.
    if (body?.action === "create_auto") {
      return reply({ error: "action_retiree", detail: "create_auto est retirée (process du 8/12) : une quête naît d'une activation explicite" }, 410);
    }
    // Quêtes de la guilde pour la file « à classer » du site (B5) : clé du site seule, lecture seule.
    if (body?.action === "guild_quests") return reply(await guildQuestsForSite(admin, guildId));
    // Ce qui a changé depuis une date (résumé hebdomadaire du site) : clé du site seule, lecture seule.
    if (body?.action === "changes") {
      const p = body?.projet_id === undefined ? undefined : String(body.projet_id);
      const q = body?.quest_id === undefined ? undefined : String(body.quest_id);
      if ((p !== undefined && !UUID.test(p)) || (q !== undefined && !UUID.test(q))) return reply({ error: "invalid id" }, 400);
      return reply(await changesSince(admin, guildId, body?.depuis, p, q));
    }
    // Rappels « À valider » (décision du 8/12) : clé du site seule ; membres de la guilde, liens du site, une clé = une fois.
    if (body?.action === "notify") return reply(await pushSiteNotifications(admin, guildId, origins, body?.notifications));
    const projetId = String(body?.projet_id ?? "");
    if (!UUID.test(projetId)) return reply({ error: "invalid projet_id" }, 400);
    if (body?.action === "withdraw") {
      const questId = String(body?.quest_id ?? "");
      if (!UUID.test(questId)) return reply({ error: "invalid quest_id" }, 400);
      return reply(await withdrawQuest(admin, guildId, projetId, questId, body?.prive === true));
    }
    // Nouvelle de quête (B3) : clé du site seule, sur une quête reliée au projet.
    if (body?.action === "news") {
      const questId = String(body?.quest_id ?? "");
      if (!UUID.test(questId)) return reply({ error: "invalid quest_id" }, 400);
      return reply(await publishNews(admin, guildId, projetId, questId, body?.nouvelle ?? {}, body?.auteur));
    }
    // Besoins et propositions d'aide (B4) : clé du site seule, sur une quête reliée au projet.
    if (["needs", "needs_push", "proposals", "proposal_decide", "tasks_push", "register_push", "cadre_push", "liens_push",
         "meeting", "decision"].includes(body?.action)) {
      const questId = String(body?.quest_id ?? "");
      if (!UUID.test(questId)) return reply({ error: "invalid quest_id" }, 400);
      // Réunion ou décision (point 3) : écrite avec le jeton de la personne, la base applique ses règles.
      if (body.action === "meeting" || body.action === "decision") {
        const ref = parseRef(body?.ref);
        const args = body.action === "meeting" ? parseMeeting(body?.reunion) : parseDecision(body?.decision);
        const token = (req.headers.get("Authorization") ?? "").replace(/^Bearer\s+/i, "");
        if (!token) return reply({ error: "Not authenticated", detail: "jeton CTG de la personne attendu" }, 401);
        await questOf(admin, guildId, projetId, questId);
        const personne = createClient(url, Deno.env.get("SUPABASE_ANON_KEY") ?? "", {
          auth: { persistSession: false }, global: { headers: { Authorization: `Bearer ${token}` } },
        });
        const fn = body.action === "meeting" ? "site_quest_meeting" : "site_quest_decision";
        return reply({ quest_id: questId, ref, ...(await writeAsPerson(personne, fn, questId, ref, args)) });
      }
      if (body.action === "cadre_push") {
        const cadre = parseSiteCadre(body?.cadre);
        const mode = parseEntryMode(body?.mode_entree) ?? cadre.mode_entree;
        const q = await questOf(admin, guildId, projetId, questId);
        // Sans personne qui active : le brouillon de contrat revient à qui a créé la quête.
        return reply({ quest_id: questId, cadre: await pushCadre(admin, questId, cadre, mode, null, q.created_by_user_id ?? null) });
      }
      if (body.action === "liens_push") {
        const liens = parseSiteLinks(body?.face?.entites ?? [], body?.face?.territoires, guildId)!;
        await questOf(admin, guildId, projetId, questId);
        return reply({ quest_id: questId, ...(await pushLinks(admin, guildId, questId, liens, null)) });
      }
      if (body.action === "tasks_push") return reply(await pushTasks(admin, guildId, projetId, questId, body?.taches));
      if (body.action === "register_push") return reply(await pushRegister(admin, guildId, projetId, questId, body?.personnes, body?.classe));
      if (body.action === "needs") return reply(await listNeeds(admin, guildId, projetId, questId));
      if (body.action === "needs_push") return reply(await pushNeeds(admin, guildId, projetId, questId, body?.besoins, body?.auteur));
      if (body.action === "proposals") return reply(await listProposals(admin, guildId, projetId, questId));
      const proposalId = String(body?.proposal_id ?? "");
      if (!UUID.test(proposalId)) return reply({ error: "invalid proposal_id" }, 400);
      return reply(await decideProposal(admin, guildId, projetId, questId, proposalId, body?.decision, body?.auteur));
    }
    const visibility = visibilityFields(body?.visibilite);
    // Une quête réservée aux membres n'est publiée que si la base en empêche vraiment la lecture.
    if ((visibility?.access_mode === "members" || visibility?.access_mode === "hidden") && !enforced) {
      return reply({ error: "visibility_not_enforced", detail: "la base ne protège pas encore les quêtes réservées" }, 422);
    }
    const fields: Record<string, unknown> = { ...questFields(body?.face ?? {}, origins), ...(visibility ?? {}) };
    if (body?.classe !== undefined) fields.class_id = body.classe === null ? null : await classId(admin, guildId, body.classe);

    if (body?.action === "create") {
      // Cadre et mode vérifiés avant tout : un cadre refusé ne laisse pas de quête sans cadre.
      const cadre = body?.cadre === undefined ? null : parseSiteCadre(body.cadre);
      const mode = parseEntryMode(body?.mode_entree) ?? cadre?.mode_entree ?? null;
      const liens = parseSiteLinks(body?.face?.entites, body?.face?.territoires, guildId);
      const token = (req.headers.get("Authorization") ?? "").replace(/^Bearer\s+/i, "");
      const anon = createClient(url, Deno.env.get("SUPABASE_ANON_KEY") ?? "", { auth: { persistSession: false } });
      const { data } = token ? await anon.auth.getUser(token) : { data: null };
      const user = data?.user;
      if (!user) return reply({ error: "Not authenticated" }, 401);
      const qui = await whoActivates(admin, guildId, user.id, body?.referent === true);
      if (!qui) {
        return reply({ error: "coordination_ou_referent", detail: "activation réservée à la coordination ou au référent attesté par le site, membre de la guilde" }, 403);
      }
      if (fields.public_visibility !== "public" && fields.access_mode !== "members" && fields.access_mode !== "hidden") {
        return reply({ error: "only a public, members-only or team-only face can be published" }, 422);
      }
      const out = await createQuest(admin, guildId, user.id, projetId, fields);
      if (qui === "referent" && out.created) await registerLead(admin, out.quest_id, user.id);
      const versement = cadre ? await pushCadre(admin, out.quest_id, cadre, mode, user.id) : null;
      const relies = liens ? await pushLinks(admin, guildId, out.quest_id, liens, user.id) : null;
      return reply({ ...out, active_par: qui, ...(versement ? { cadre: versement } : {}), ...(relies ?? {}) });
    }
    if (body?.action === "update") {
      const questId = String(body?.quest_id ?? "");
      if (!UUID.test(questId)) return reply({ error: "invalid quest_id" }, 400);
      return reply(await updateQuest(admin, guildId, projetId, questId, fields, body?.validee === true));
    }
    return reply({ error: "unknown action" }, 400);
  } catch (e) {
    if (e instanceof SyncError) return reply({ error: e.code, detail: e.message }, e.status);
    console.log(`[GUILD-QUEST-SYNC] ERROR - ${e instanceof Error ? e.message : String(e)}`);
    return reply({ error: "sync failed" }, 500);
  }
});
