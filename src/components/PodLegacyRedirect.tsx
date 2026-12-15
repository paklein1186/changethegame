import { useEffect, useState } from "react";
import { Navigate, useLocation } from "react-router-dom";
import { supabase } from "@/integrations/supabase/client";
import { podIdFromPath, podRedirectTarget, POD_FALLBACK_PATH } from "@/lib/hiddenPods";

/** Ancienne adresse de pod (`/pods`, `/pods/<id>`, `/pods/<id>/settings`) → quête liée au pod, sinon Mon espace. */
export default function PodLegacyRedirect() {
  const { pathname } = useLocation();
  const podId = podIdFromPath(pathname);
  const [resolved, setResolved] = useState<{ podId: string; target: string } | null>(null);

  useEffect(() => {
    if (!podId) return;
    let cancelled = false;
    supabase.from("pods").select("quest_id").eq("id", podId).maybeSingle()
      .then(({ data }) => { if (!cancelled) setResolved({ podId, target: podRedirectTarget(data?.quest_id) }); },
        () => { if (!cancelled) setResolved({ podId, target: POD_FALLBACK_PATH }); });
    return () => { cancelled = true; };
  }, [podId]);

  if (!podId) return <Navigate to={POD_FALLBACK_PATH} replace />;
  return resolved?.podId === podId ? <Navigate to={resolved.target} replace /> : null;
}
