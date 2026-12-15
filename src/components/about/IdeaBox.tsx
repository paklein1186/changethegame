import { useState } from "react";
import { Link } from "react-router-dom";
import { Textarea } from "@/components/ui/textarea";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/hooks/useAuth";
import { usePersona } from "@/hooks/usePersona";
import { supabase } from "@/integrations/supabase/client";
import { toast } from "sonner";
import { useTranslation } from "react-i18next";

/**
 * La boîte à idées de la feuille de route (venue de « Et après ? », réservée aux comptes depuis le lot 1 de l'audit
 * « À propos ») : une idée part dans `feature_suggestions` avec le profil de la personne. Un visiteur sans compte
 * est invité à se connecter ou à écrire au contact.
 */
export function IdeaBox() {
  const { t } = useTranslation();
  const { user } = useAuth();
  const { persona } = usePersona();
  const [text, setText] = useState("");
  const [sending, setSending] = useState(false);

  const handleSubmit = async () => {
    // Réservée aux comptes : la base refuse les visiteurs, et l'ancien écran affichait quand même « merci ».
    if (!text.trim() || !user) return;
    setSending(true);
    try {
      const { error } = await supabase.from("feature_suggestions").insert({
        user_id: user?.id ?? null,
        original_text: text.trim(),
        source: "OTHER",
        persona_at_time: persona !== "UNSET" ? persona.toLowerCase() : null,
        status: "NEW",
        user_explicit: true,
      } as any);
      if (error) throw error;
      toast.success(t("whatComesNextPage.successToast"));
      setText("");
    } catch {
      toast.error(t("whatComesNextPage.errorToast"));
    } finally {
      setSending(false);
    }
  };

  return (
    <section className="rounded-2xl border border-border bg-card p-5 sm:p-6 space-y-4">
      <div className="space-y-2 text-foreground/90">
        <p className="font-display text-lg font-semibold">{t("whatComesNextPage.haveIdea")}</p>
        <p>
          {t("whatComesNextPage.tellUs")}<br />
          {t("whatComesNextPage.weListen")}
        </p>
      </div>

      {!user ? (
        <div className="space-y-3">
          <p className="text-sm text-muted-foreground">{t("whatComesNextPage.signInToSuggest")}</p>
          <div className="flex flex-wrap items-center gap-3">
            <Button asChild variant="outline" size="sm"><Link to="/login">{t("whatComesNextPage.signIn")}</Link></Button>
            <span className="text-sm text-muted-foreground">
              {t("roadmap.ideas.noAccount")}{" "}
              <Link to="/contact" className="font-medium text-primary hover:underline">{t("roadmap.ideas.contact")}</Link>
            </span>
          </div>
        </div>
      ) : (
        <div className="space-y-4">
          <Textarea
            value={text}
            onChange={(e) => setText(e.target.value)}
            placeholder={t("whatComesNextPage.placeholder")}
            className="min-h-[120px] border-border/40 bg-transparent resize-none text-base"
          />
          <Button
            onClick={handleSubmit}
            disabled={sending || !text.trim()}
            variant="outline"
            size="sm"
          >
            {sending ? t("whatComesNextPage.sending") : t("whatComesNextPage.sendButton")}
          </Button>
        </div>
      )}
    </section>
  );
}
