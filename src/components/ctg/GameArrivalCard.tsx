import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { useLocation, useNavigate } from "react-router-dom";
import { Gamepad2, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/hooks/useAuth";

// Visitors who arrive from the discovery game (/territorygame/) carry ?from=territorygame and a
// short summary of their game (territory, role, ending). We keep it for the session and greet them
// with what they played and a direct path to create their profile, before they meet the platform as is.
const KEY = "ctg-game-arrival";
const HIDE = "ctg-game-arrival-min";

export interface GameArrival {
  territory: string;
  role: string;
  ending: string;
}

const clean = (v: string | null) => (v ?? "").replace(/[\u0000-\u001f<>]/g, "").slice(0, 80);

export function readGameArrival(search: string): GameArrival | null {
  const q = new URLSearchParams(search);
  if (q.get("from") !== "territorygame") return null;
  return { territory: clean(q.get("gt")), role: clean(q.get("gr")), ending: clean(q.get("ge")) };
}

function stored(): GameArrival | null {
  try { return JSON.parse(sessionStorage.getItem(KEY) || "null"); } catch { return null; }
}

export function GameArrivalCard() {
  const { t } = useTranslation();
  const { user, loading } = useAuth();
  const location = useLocation();
  const navigate = useNavigate();
  const [arrival, setArrival] = useState<GameArrival | null>(stored);
  const [min, setMin] = useState(() => { try { return sessionStorage.getItem(HIDE) === "1"; } catch { return false; } });

  useEffect(() => {
    const a = readGameArrival(location.search);
    if (!a) return;
    try { sessionStorage.setItem(KEY, JSON.stringify(a)); sessionStorage.removeItem(HIDE); } catch { /* private mode */ }
    setArrival(a);
    setMin(false);
  }, [location.search]);

  // Wait for the session before deciding: a member used to see the card flash and vanish once their session loaded.
  if (loading || !arrival || location.pathname.startsWith("/signup") || location.pathname.startsWith("/login")) return null;
  const member = !!user;
  const close = () => { setArrival(null); try { sessionStorage.removeItem(KEY); sessionStorage.removeItem(HIDE); } catch { /* private mode */ } };

  const back = location.pathname + location.search.replace(/([?&])(from|gt|gr|ge)=[^&]*/g, "$1").replace(/[?&]+$/, "");
  const join = () => navigate(`/signup?redirect=${encodeURIComponent(back)}`);
  const minimize = () => { setMin(true); try { sessionStorage.setItem(HIDE, "1"); } catch { /* private mode */ } };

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
    <div className="fixed inset-x-3 bottom-3 z-40 sm:inset-x-auto sm:left-4 sm:bottom-4 sm:w-[380px] rounded-2xl border border-primary/30 bg-background/95 p-4 shadow-2xl backdrop-blur">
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
      {member ? (
        <div className="mt-3 flex flex-wrap gap-2">
          <Button size="sm" onClick={close}>{t("gameArrival.gotIt")}</Button>
        </div>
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
