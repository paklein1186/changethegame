import { useEffect } from "react";
import { useSearchParams } from "react-router-dom";
import type { JoinEntityType } from "@/lib/joinEntity";
import { inviteTokenFromRef, rememberInvite } from "@/lib/inviteToken";

/** Garde le jeton d'un lien d'invitation (`?ref=invite.<jeton>`) le temps que la personne se connecte et rejoigne. */
export function useRememberInviteRef(type: JoinEntityType, id: string | undefined) {
  const [params] = useSearchParams();
  const token = inviteTokenFromRef(params.get("ref"));
  useEffect(() => {
    if (id && token) rememberInvite(type, id, token);
  }, [type, id, token]);
}
