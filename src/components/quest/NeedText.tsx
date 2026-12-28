import { useEffect, useRef } from "react";
import { useTranslation } from "react-i18next";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useDataClient } from "@/components/viewAs/ViewAsContext";
import { detectLanguage } from "@/lib/detectLanguage";

// A need's title and description in the reader's language. Needs can be written in any language
// (a Spanish project's needs are in Spanish): when the text is not plainly in the reader's language
// and no translation is cached, a signed-in reader asks for one once; everyone then reads the cached one.
// Previews (« Voir en tant que ») only read.
function useNeedField(needId: string, field: "title" | "description", text: string | null | undefined, i18nMap?: Partial<Record<string, string>> | null) {
  const { i18n } = useTranslation();
  const lang = (i18n.language || "en").split("-")[0];
  const { client, scope, key } = useDataClient();
  const qc = useQueryClient();
  const asked = useRef("");
  const qk = key(["need-translation", needId, field, lang]);
  // Traduction écrite par le moteur (PA, 28/12) : relue en base et effacée quand le texte change, elle passe avant le cache.
  const engine = typeof i18nMap?.[lang] === "string" && i18nMap[lang]!.trim() ? i18nMap[lang]!.trim() : null;

  const { data: cached, isLoading } = useQuery({
    queryKey: qk,
    queryFn: async () => {
      const { data } = await client
        .from("content_translations")
        .select("translated_text")
        .eq("entity_type", "QUEST_NEED")
        .eq("entity_id", needId)
        .eq("field_name", field)
        .eq("language_code", lang)
        .maybeSingle();
      return (data as { translated_text: string | null } | null)?.translated_text ?? null;
    },
    enabled: !!text && !!needId && !engine,
    staleTime: 10 * 60_000,
  });

  useEffect(() => {
    if (!text || engine || isLoading || cached || scope) return;
    if (detectLanguage(text) === lang) return;
    const k = `${needId}:${field}:${lang}`;
    if (asked.current === k) return;
    asked.current = k;
    (async () => {
      try {
        const { data: { session } } = await supabase.auth.getSession();
        if (!session) return;
        const { error } = await supabase.functions.invoke("translate-content", {
          body: { entityType: "QUEST_NEED", entityId: needId, fieldName: field, text, targetLanguage: lang },
        });
        if (!error) qc.invalidateQueries({ queryKey: qk });
      } catch { /* translation is a nicety: the original stays */ }
    })();
  }, [text, engine, lang, isLoading, cached, scope, needId, field]); // eslint-disable-line react-hooks/exhaustive-deps

  const shown = engine || cached;
  return { text: shown || text || "", translated: !!shown && shown !== text };
}

type I18nMap = Partial<Record<string, string>> | null;

export function NeedTitle({ needId, text, i18n }: { needId: string; text: string; i18n?: I18nMap }) {
  const f = useNeedField(needId, "title", text, i18n);
  return <span className="font-medium text-sm">{f.text}</span>;
}

export function NeedDescription({ needId, text, i18n }: { needId: string; text: string; i18n?: I18nMap }) {
  const { t } = useTranslation();
  const f = useNeedField(needId, "description", text, i18n);
  return (
    <p className="text-xs text-muted-foreground leading-relaxed">
      {f.text}
      {f.translated && <span className="ml-1 italic opacity-70">· {t("uiQuestDetail.autoTranslated")}</span>}
    </p>
  );
}
