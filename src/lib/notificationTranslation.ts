import type { TFunction } from "i18next";
import type { Notification } from "@/types";
import i18n from "@/i18n/config";

/**
 * Une notification écrite avec une clé notif.* (data.i18n) est déjà traduite par localizeNotification : son titre
 * et son corps ne repassent pas par la traduction par type, qui remplaçait « Nouvelle demande pour Ashoka » par le
 * gabarit « Nouvelle demande pour {{name}} » sans son paramètre.
 */
function hasNotifKey(n: Notification): boolean {
  const key = ((n as { data?: { i18n?: { key?: unknown } } }).data?.i18n?.key);
  return typeof key === "string" && i18n.exists(`notif.${key}.title`);
}

/**
 * Titres anglais enregistrés tels quels (anciennes notifications, déclencheurs SQL, fonctions) :
 * on les reconnaît pour les afficher dans la langue de l'écran. Les groupes deviennent les variables nommées.
 */
const TITLE_PATTERNS: [RegExp, string, string[]][] = [
  [/^New role assigned$/, "roleAssigned", []],
  [/^Partnership accepted!?$/, "partnershipAccepted", []],
  [/^Contribution recorded$/, "contributionRecorded", []],
  [/^New decision in (.+)$/, "newDecisionIn", ["name"]],
  [/^New ritual in (.+)$/, "newRitualIn", ["name"]],
  [/^New post in (.+)$/, "newPostIn", ["name"]],
  [/^New event in (.+)$/, "newEventIn", ["name"]],
  [/^New service in (.+)$/, "newServiceIn", ["name"]],
  [/^(.+) updated their profile$/, "profileUpdated", ["name"]],
  [/^New course from (.+)$/, "newCourseFrom", ["name"]],
  [/^New service from (.+)$/, "newServiceFrom", ["name"]],
  [/^All members were mentioned$/, "allMembersMentioned", []],
  [/^All followers were mentioned$/, "allFollowersMentioned", []],
  [/^You were mentioned in a comment$/, "mentionedYou", []],
  [/^Your entity was mentioned in a comment$/, "entityMentioned", []],
  [/^New membership request$/, "membershipRequest", []],
  [/^New partnership proposal$/, "partnershipProposal", []],
  [/^Affiliation approved$/, "affiliationApproved", []],
  [/^Affiliation declined$/, "affiliationDeclined", []],
  [/^Quest affiliation request$/, "questAffiliationRequest", []],
  [/^🌱 \+([\d.,]+) \$CTG earned!$/, "ctgEarned", ["amount"]],
  [/^New paid membership$/, "paidMembership", []],
  [/^💰 Credit purchase: (.+)$/, "creditPurchase", ["name"]],
  [/^New quest from someone you follow$/, "questFromFollowed", []],
  [/^\+(\d+) credits received$/, "creditsReceived", ["amount"]],
];

/**
 * Corps anglais enregistrés : même principe. Les plus précis d'abord.
 */
const BODY_PATTERNS: [RegExp, string, string[]][] = [
  [/^You were assigned the "(.+)" role$/, "roleAssigned", ["role"]],
  [/^Your partnership with (.+) was accepted$/, "partnershipAccepted", ["name"]],
  [/^You received (\d+) credits\.?\s*(.*)$/, "creditsReceived", ["amount", "source"]],
  [/^Reason: (.+?)(?: — (.+))?$/, "reportReason", ["reason", "detail"]],
  [/^(.+) paid (\d+) Coins to join (.+?)\.?$/, "paidCoinsToJoin", ["name", "amount", "guild"]],
  [/^(.+) invited you to "(.+)"$/, "invitedTo", ["name", "entity"]],
  [/^Trust score is now ([\d.,]+)\. Keep it up!?$/, "trustScore", ["score"]],
  [/^Your trust attestation for (.+) has been marked as outdated/, "trustEdgeOutdated", ["name"]],
  [/^"(.+)" wants to partner with "(.+)"$/, "partnershipProposed", ["from", "to"]],
  [/^Your quest has been accepted by (.+)$/, "questAffiliationApproved", ["name"]],
  [/^Your affiliation request was declined by (.+)$/, "questAffiliationDeclined", ["name"]],
  [/^The quest "(.+)" wants to affiliate with "(.+)"$/, "questAffiliationRequest", ["quest", "entity"]],
  [/^"(.+)" has been created$/, "created", ["title"]],
  [/^"(.+)" is now available$/, "nowAvailable", ["title"]],
  [/^"(.+)" — book a session$/, "bookASession", ["title"]],
  [/^(.+) has a new member$/, "hasNewMember", ["name"]],
  [/^The guild you follow has new information$/, "followedGuildUpdated", []],
  [/^The organization you follow has new information$/, "followedOrgUpdated", []],
  [/^(.+?) replied: "(.+)"$/, "replied", ["actor", "snippet"]],
  [/^(.+?) commented: "(.+)"$/, "commented", ["actor", "snippet"]],
  [/^(.+?) mentioned you in a comment on a (.+?): "(.+)"$/, "mentionedYou", ["actor", "entity", "snippet"]],
  [/^(.+?) mentioned @(members|followers) in a comment: "(.+)"$/, "mentionedAll", ["actor", "who", "snippet"]],
  [/^(.+?) mentioned (.+?) in a comment: "(.+)"$/, "mentionedEntity", ["actor", "entity", "snippet"]],
  [/^A new quest "(.+)" was created$/, "newQuest", ["quest"]],
  [/^For: (.+)$/, "forNote", ["note"]],
  [/^([\d.,]+) (.+?) logged for "(.+)" in (.+)$/, "contributionLogged", ["amount", "unit", "quest", "entity"]],
  [/^(.+) bought (\d+) credits \((.+)\) for (.+)$/, "boughtCredits", ["name", "amount", "bundle", "paid"]],
];

/** Valeurs enregistrées en anglais (motif de signalement, genre d'objet commenté) traduites à l'affichage. */
const STORED_WORDS: Record<string, string> = {
  "Spam or irrelevant": "spam", "Offensive or harmful": "offensive", Misinformation: "misinformation",
  "Copyright violation": "copyright", Other: "other",
  quest: "quest", guild: "guild", company: "company", post: "post", event: "event", service: "service",
  course: "course", pod: "pod", comment: "comment", territory: "territory", "feed post": "post",
};
const TRANSLATED_VARS = new Set(["reason", "entity"]);

function storedWord(name: string, value: string, t: TFunction): string {
  return TRANSLATED_VARS.has(name) && STORED_WORDS[value] ? t(`notifications.words.${STORED_WORDS[value]}`) : value;
}

function fromPatterns(text: string, patterns: [RegExp, string, string[]][], prefix: string, t: TFunction): string | null {
  for (const [re, key, names] of patterns) {
    const m = text.match(re);
    if (!m) continue;
    const vars: Record<string, string> = {};
    names.forEach((name, i) => {
      const v = (m[i + 1] ?? "").trim();
      vars[name] = storedWord(name, v, t);
    });
    const out = t(`${prefix}.${key}`, vars);
    // Morceaux facultatifs (« — détail », source des crédits) : on les ajoute seulement s'ils existent.
    if (key === "reportReason" && vars.detail) return `${out} — ${vars.detail}`;
    if (key === "creditsReceived" && prefix.endsWith("bodies") && vars.source) return `${out} ${vars.source}`;
    return out;
  }
  return null;
}

/**
 * Translate a notification's title based on its type using i18n keys.
 * Falls back to the stored title if no translation key exists.
 */
export function translateNotificationTitle(n: Notification, t: TFunction): string {
  if (hasNotifKey(n)) return n.title;
  const typeKey = `notifications.titles.${n.type}`;

  // Milestones: keep the concrete milestone name in the title
  if ((n.type as string) === "milestone_completed") {
    const name = (n.title || "").replace(/^Milestone unlocked:\s*/i, "").trim();
    if (name) return t(typeKey, { name, defaultValue: name });
  }

  const translated = t(typeKey, { defaultValue: "" });

  // If we got a real translation (not the key itself), use it
  if (translated && translated !== typeKey) {
    // Handle XP_GAINED which needs interpolation
    if (n.type === "XP_GAINED" && n.title) {
      const amountMatch = n.title.match(/\+(\d+)/);
      if (amountMatch) {
        return t("notifications.titles.XP_GAINED", { amount: amountMatch[1] });
      }
    }
    if ((n.type as string) === "AGENT_PLACES_WITHOUT_PRESENTATION") {
      const d = ((n as any).data ?? {}) as { agent?: string };
      if (d.agent) return t(typeKey, { agent: d.agent });
      return n.title || translated;
    }
    // Rappels de cotisation écrits avant 20270119440000 : le nom de la guilde est dans le titre enregistré.
    if ((n.type as string) === "GUILD_DUES_REMINDER" && n.title) {
      const m = n.title.match(/^Cotisation de (.+) : à décider$/);
      if (m) return t("notifications.titles.guildDuesReminderFor", { name: m[1] });
    }
    // Handle join requests that contain entity name
    if ((n.type === "UNIT_NEW_GUILD_JOIN_REQUEST" || n.type === "UNIT_NEW_POD_JOIN_REQUEST") && n.title) {
      const nameMatch = n.title.match(/New join request for (.+)/);
      if (nameMatch) {
        return t(`notifications.titles.${n.type}`, { name: nameMatch[1] });
      }
    }
    return translated;
  }

  if (n.title) return fromPatterns(n.title, TITLE_PATTERNS, "notifications.storedTitles", t) ?? n.title;
  return t("nav.notifications");
}


/**
 * Translate a notification's body using pattern matching and i18n templates.
 * Falls back to the stored body if no pattern matches.
 */
export function translateNotificationBody(n: Notification, t: TFunction): string {
  const body = n.body || "";
  if (!body) return "";
  if (hasNotifKey(n)) return body;

  if ((n.type as string) === "AGENT_PLACES_WITHOUT_PRESENTATION") {
    const d = ((n as any).data ?? {}) as { agent?: string; count?: number; names?: string[] };
    if (d.agent && d.count) return t("notifications.bodies.placesWithoutPresentation", { agent: d.agent, count: d.count, names: (d.names ?? []).join(", ") });
    return body;
  }

  // Milestone rewards: '+20 XP for "Name" — description'
  const msXp = body.match(/^\+(\d+) XP for "(.+?)"(?: — (.+))?$/);
  if (msXp) {
    const base = t("notifications.bodies.milestoneXp", { amount: msXp[1], name: msXp[2] });
    return msXp[3] ? `${base} — ${msXp[3]}` : base;
  }
  const msCr = body.match(/^\+(\d+) Credits for "(.+?)"(?: — (.+))?$/);
  if (msCr) {
    const base = t("notifications.bodies.milestoneCredits", { amount: msCr[1], name: msCr[2] });
    return msCr[3] ? `${base} — ${msCr[3]}` : base;
  }
  // Legacy bodies: "You earned +20 XP!" — enrich with the milestone name from the title
  const legacyXp = body.match(/^You earned \+(\d+) (XP|Credits)!$/);
  if (legacyXp) {
    const name = (n.title || "").replace(/^Milestone unlocked:\s*/i, "").trim();
    const key = legacyXp[2] === "XP" ? "notifications.bodies.milestoneXp" : "notifications.bodies.milestoneCredits";
    return t(key, { amount: legacyXp[1], name: name || "—" });
  }



  // Try pattern matching for known body formats
  // "X commented on your entity: "snippet""
  const commentMatch = body.match(/^(.+?) commented on your (.+?): "(.+)"$/);
  if (commentMatch) {
    return t("notifications.bodies.commentedOn", { actor: commentMatch[1], entity: storedWord("entity", commentMatch[2], t), snippet: commentMatch[3] });
  }

  // "X upvoted your comment: "snippet""
  const upvoteMatch = body.match(/^(.+?) upvoted your comment: "(.+)"$/);
  if (upvoteMatch) {
    return t("notifications.bodies.upvotedComment", { actor: upvoteMatch[1], snippet: upvoteMatch[2] });
  }

  // 'New update: "title"'
  const updateMatch = body.match(/^New update: "(.+)"$/);
  if (updateMatch) {
    return t("notifications.bodies.questUpdate", { title: updateMatch[1] });
  }

  // "X requested "service""
  const bookingReqMatch = body.match(/^(.+?) requested "(.+)"$/);
  if (bookingReqMatch) {
    return t("notifications.bodies.bookingRequested", { requester: bookingReqMatch[1], service: bookingReqMatch[2] });
  }

  // 'Booking for "service" was action'
  const bookingActionMatch = body.match(/^Booking for "(.+)" was (.+)$/);
  if (bookingActionMatch) {
    return t("notifications.bodies.bookingAction", { service: bookingActionMatch[1], action: bookingActionMatch[2] });
  }

  // "You were added to guild"
  const addedMatch = body.match(/^You were added to (.+)$/);
  if (addedMatch) {
    return t("notifications.bodies.addedToGuild", { guild: addedMatch[1] });
  }

  // "Your role in guild was changed to role"
  const roleMatch = body.match(/^Your role in (.+?) was changed to (.+)$/);
  if (roleMatch) {
    return t("notifications.bodies.roleChanged", { guild: roleMatch[1], role: roleMatch[2] });
  }

  // 'Quest "title" was created in your guild'
  const guildQuestMatch = body.match(/^Quest "(.+)" was created in your guild$/);
  if (guildQuestMatch) {
    return t("notifications.bodies.questCreatedInGuild", { quest: guildQuestMatch[1] });
  }

  // "You were invited to pod"
  const podInviteMatch = body.match(/^You were invited to (.+)$/);
  if (podInviteMatch) {
    return t("notifications.bodies.invitedToPod", { pod: podInviteMatch[1] });
  }

  // "X started following you"
  const followerMatch = body.match(/^(.+?) started following you$/);
  if (followerMatch) {
    return t("notifications.bodies.newFollower", { actor: followerMatch[1] });
  }

  // "X upvoted your post"
  const postUpvoteMatch = body.match(/^(.+?) upvoted your post$/);
  if (postUpvoteMatch) {
    return t("notifications.bodies.upvotedPost", { actor: postUpvoteMatch[1] });
  }

  // "X wants to join entity"
  const joinMatch = body.match(/^(.+?) wants to join (.+)$/);
  if (joinMatch) {
    return t("notifications.bodies.wantsToJoin", { applicant: joinMatch[1], entity: joinMatch[2] });
  }

  // "Your application to join entity was approved!"
  const approvedMatch = body.match(/^Your application to join (.+) was approved!$/);
  if (approvedMatch) {
    return t("notifications.bodies.applicationApproved", { entity: approvedMatch[1] });
  }

  // "Your application to join entity was not accepted"
  const rejectedMatch = body.match(/^Your application to join (.+) was not accepted$/);
  if (rejectedMatch) {
    return t("notifications.bodies.applicationRejected", { entity: rejectedMatch[1] });
  }

  // "Do you still vouch for X?"
  const trustRenewalMatch = body.match(/^Do you still vouch for (.+)\?/);
  if (trustRenewalMatch) {
    return t("notifications.bodies.trustRenewalDue", { name: trustRenewalMatch[1] });
  }

  // "Your trust attestation for X has expired"
  const trustOutdatedMatch = body.match(/^Your trust attestation for (.+) has expired/);
  if (trustOutdatedMatch) {
    return t("notifications.bodies.trustEdgeOutdated", { name: trustOutdatedMatch[1] });
  }

  // Other stored English bodies (table above); otherwise the original body
  return fromPatterns(body, BODY_PATTERNS, "notifications.bodies", t) ?? body;
}
