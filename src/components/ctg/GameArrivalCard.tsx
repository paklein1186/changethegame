import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { Gamepad2, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/hooks/useAuth";
import { useToast } from "@/hooks/use-toast";
import { supabase } from "@/integrations/supabase/client";
import { translateTopicName } from "@/lib/entityLabels";

// Visitors who arrive from the discovery game (/territorygame/) carry ?from=territorygame and a short summary
// of their game: territory and role played, ending, the countries they ticked (gti), real quests close to their
// choices (gq), the fictional territory letter (gsc) and the game's anonymous session (gs). We keep it for the
// browser session, greet them with what they played and the page they reached, show the real projects, and once
// they are signed in offer to put the game's countries and themes on their profile in one click.
const KEY = "ctg-game-arrival";
const HIDE = "ctg-game-arrival-min";
const DONE = "ctg-game-arrival-profile";
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

// Platform themes closest to each fictional territory of the game.
const GAME_TOPICS: Record<string, string[]> = {
  a: ["New Agriculture", "Land Regeneration"],
  b: ["Water & Soils", "Bioregions"],
  c: ["Territorial Innovation", "Transformative Education"],
  d: ["Adaptability", "Third Spaces"],
  e: ["Third Spaces", "Impact Real Estate"],
  f: ["AI", "Open Data & Technology"],
};

export interface GameArrival {
  territory: string;
  role: string;
  ending: string;
  session?: string;
  scenario?: string;
  territoryIds?: string[];
  questIds?: string[];
}

// Sans caractères de contrôle ni chevrons (même effet que l'ancienne expression, que le lint refusait).
const clean = (v: string | null) => [...(v ?? "")].filter((c) => c.charCodeAt(0) > 31 && c !== "<" && c !== ">").join("").slice(0, 80);
const ids = (v: string | null) => (v ?? "").split(",").filter((x) => UUID.test(x)).slice(0, 3);

export function readGameArrival(search: string): GameArrival | null {
  const q = new URLSearchParams(search);
  if (q.get("from") !== "territorygame") return null;
  const gs = q.get("gs") ?? "";
  const gsc = (q.get("gsc") ?? "").replace(/[^a-f]/g, "").slice(0, 1);
  return {
    territory: clean(q.get("gt")), role: clean(q.get("gr")), ending: clean(q.get("ge")),
    session: UUID.test(gs) ? gs : undefined, scenario: gsc || undefined,
    territoryIds: ids(q.get("gti")), questIds: ids(q.get("gq")),
  };
}

function stored(): GameArrival | null {
  try { return JSON.parse(sessionStorage.getItem(KEY) || "null"); } catch { return null; }
}

// Anonymous measure shared with the game (territorygame_track); never blocks anything.
function track(arrival: GameArrival, event: "platform_arrival" | "platform_member") {
  if (!arrival.session) return;
  const flag = `ctg-game-track-${event}-${arrival.session}`;
  try { if (localStorage.getItem(flag)) return; localStorage.setItem(flag, "1"); } catch { /* private mode */ }
  supabase.rpc("territorygame_track", {
    p_session: arrival.session, p_event: event, p_territory: arrival.scenario ?? undefined,
  }).then((): void => {}, (): void => {});
}

export function GameArrivalCard() {
  const { t } = useTranslation();
  const { user, loading } = useAuth();
  const { toast } = useToast();
  const location = useLocation();
  const navigate = useNavigate();
  const [arrival, setArrival] = useState<GameArrival | null>(stored);
  const [min, setMin] = useState(() => { try { return sessionStorage.getItem(HIDE) === "1"; } catch { return false; } });
  const [profileDone, setProfileDone] = useState(() => { try { return localStorage.getItem(DONE) === "1"; } catch { return false; } });
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    const a = readGameArrival(location.search);
    if (!a) return;
    try { sessionStorage.setItem(KEY, JSON.stringify(a)); sessionStorage.removeItem(HIDE); } catch { /* private mode */ }
    setArrival(a);
    setMin(false);
    track(a, "platform_arrival");
  }, [location.search]);

  useEffect(() => {
    if (arrival && user) track(arrival, "platform_member");
  }, [arrival, user]);

  const questIds = arrival?.questIds ?? [];
  const { data: quests = [] } = useQuery({
    queryKey: ["game-arrival-quests", questIds.join(",")],
    queryFn: async () => {
      const { data } = await supabase.from("quests").select("id, title").in("id", questIds);
      return (data ?? []) as { id: string; title: string }[];
    },
    enabled: questIds.length > 0,
    staleTime: 10 * 60_000,
  });

  const territoryIds = arrival?.territoryIds ?? [];
  const topicNames = arrival?.scenario ? GAME_TOPICS[arrival.scenario] ?? [] : [];
  const { data: profileBits } = useQuery({
    queryKey: ["game-arrival-profile", territoryIds.join(","), topicNames.join(",")],
    queryFn: async () => {
      const [terr, top] = await Promise.all([
        territoryIds.length ? supabase.from("territories").select("id, name").in("id", territoryIds) : Promise.resolve({ data: [] }),
        topicNames.length ? supabase.from("topics").select("id, name").in("name", topicNames).eq("is_deleted", false) : Promise.resolve({ data: [] }),
      ]);
      return { territories: (terr.data ?? []) as { id: string; name: string }[], topics: (top.data ?? []) as { id: string; name: string }[] };
    },
    enabled: !!user && !profileDone && (territoryIds.length > 0 || topicNames.length > 0),
    staleTime: 10 * 60_000,
  });

  // Wait for the session before deciding: a member used to see the card flash and vanish once their session loaded.
  if (loading || !arrival || location.pathname.startsWith("/signup") || location.pathname.startsWith("/login")) return null;
  const member = !!user;
  const close = () => { setArrival(null); try { sessionStorage.removeItem(KEY); sessionStorage.removeItem(HIDE); } catch { /* private mode */ } };

  const back = location.pathname + location.search.replace(/([?&])(from|gt|gr|ge|gs|gsc|gti|gq|lang)=[^&]*/g, "$1").replace(/[?&]+$/, "");
  const join = () => navigate(`/signup?redirect=${encodeURIComponent(back)}`);
  const minimize = () => { setMin(true); try { sessionStorage.setItem(HIDE, "1"); } catch { /* private mode */ } };

  const bits = profileBits && (profileBits.territories.length || profileBits.topics.length) ? profileBits : null;
  const addToProfile = async () => {
    if (!user || !bits) return;
    setSaving(true);
    const ops = [];
    if (bits.territories.length) ops.push(supabase.from("user_territories").upsert(
      bits.territories.map((x) => ({ user_id: user.id, territory_id: x.id })), { onConflict: "user_id,territory_id", ignoreDuplicates: true }));
    if (bits.topics.length) ops.push(supabase.from("user_topics").upsert(
      bits.topics.map((x) => ({ user_id: user.id, topic_id: x.id })), { onConflict: "user_id,topic_id", ignoreDuplicates: true }));
    const res = await Promise.all(ops);
    setSaving(false);
    if (res.some((r) => r.error)) { toast({ title: t("gameArrival.profileFailed"), variant: "destructive" }); return; }
    setProfileDone(true);
    try { localStorage.setItem(DONE, "1"); } catch { /* private mode */ }
    toast({ title: t("gameArrival.profileSaved") });
  };

  if (min && !member) {
    return (
      <button
        type="button"
        onClick={() => setMin(false)}
        className="fixed bottom-4 left-4 z-40 flex items-center gap-2 rounded-full bg-gradient-to-r from-primary to-secondary px-4 py-2 text-sm font-semibold text-primary-foreground shadow-lg"
      >
        <Gamepad2 className="h-4 w-4" /> {t("gameArrival.pill")}
      </button>
    );
  }

  return (
    <div className="fixed inset-x-3 bottom-3 z-40 max-h-[80vh] overflow-y-auto sm:inset-x-auto sm:left-4 sm:bottom-4 sm:w-[400px] rounded-2xl border border-primary/30 bg-background/95 p-4 shadow-2xl backdrop-blur">
      <button type="button" onClick={member ? close : minimize} aria-label={t("gameArrival.later")} className="absolute right-3 top-3 text-muted-foreground hover:text-foreground">
        <X className="h-4 w-4" />
      </button>
      <div className="mb-1 flex items-center gap-2 text-xs font-semibold uppercase tracking-wide text-primary">
        <Gamepad2 className="h-4 w-4" /> {t("gameArrival.kicker")}
      </div>
      <p className="pr-6 text-base font-bold leading-snug">{t(member ? "gameArrival.titleMember" : "gameArrival.title")}</p>
      {arrival.territory && (
        <p className="mt-1 text-sm text-muted-foreground">
          {t("gameArrival.summary", { role: arrival.role || "—", territory: arrival.territory, ending: arrival.ending || "—" })}
        </p>
      )}
      <p className="mt-2 text-sm font-medium">
        {t(location.pathname.startsWith("/quests/") ? "gameArrival.onQuest"
          : location.pathname.startsWith("/territories/") ? "gameArrival.onTerritory"
          : location.pathname.startsWith("/methodologies/") ? "gameArrival.onMethod"
          : "gameArrival.onOther")}
      </p>

      {quests.length > 0 && (
        <div className="mt-3">
          <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">{t("gameArrival.closeProjects")}</p>
          <ul className="mt-1 space-y-1">
            {quests.map((q) => (
              <li key={q.id}>
                <Link to={`/quests/${q.id}`} className="block rounded-lg border border-border px-3 py-2 text-sm hover:border-primary">{q.title}</Link>
              </li>
            ))}
          </ul>
        </div>
      )}

      {member ? (
        <>
          {bits && !profileDone && (
            <div className="mt-3 rounded-xl bg-primary/5 p-3">
              <p className="text-sm font-semibold">{t("gameArrival.profileTitle")}</p>
              <div className="mt-2 flex flex-wrap gap-1">
                {bits.territories.map((x) => <span key={x.id} className="rounded-full border border-border px-2 py-0.5 text-xs">📍 {x.name}</span>)}
                {bits.topics.map((x) => <span key={x.id} className="rounded-full border border-border px-2 py-0.5 text-xs">{translateTopicName(x.name, t)}</span>)}
              </div>
              <Button size="sm" className="mt-2" onClick={addToProfile} disabled={saving}>{t("gameArrival.profileAdd")}</Button>
            </div>
          )}
          <div className="mt-3 flex flex-wrap gap-2">
            <Button size="sm" variant={bits && !profileDone ? "ghost" : "default"} onClick={close}>{t("gameArrival.gotIt")}</Button>
          </div>
        </>
      ) : (
        <>
          <p className="mt-2 text-sm text-muted-foreground">{t("gameArrival.body")}</p>
          <div className="mt-3 flex flex-wrap gap-2">
            <Button size="sm" onClick={join}>{t("gameArrival.join")}</Button>
            <Button size="sm" variant="ghost" onClick={minimize}>{t("gameArrival.later")}</Button>
          </div>
        </>
      )}
    </div>
  );
}
