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
function useNeedField(needId: string, field: "title" | "description", text: string | null | undefined) {
  const { i18n } = useTranslation();
  const lang = (i18n.language || "en").split("-")[0];
  const { client, scope, key } = useDataClient();
  const qc = useQueryClient();
  const asked = useRef("");
  const qk = key(["need-translation", needId, field, lang]);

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
    enabled: !!text && !!needId,
    staleTime: 10 * 60_000,
  });

  useEffect(() => {
    if (!text || isLoading || cached || scope) return;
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
  }, [text, lang, isLoading, cached, scope, needId, field]); // eslint-disable-line react-hooks/exhaustive-deps

  return { text: cached || text || "", translated: !!cached && cached !== text };
}

export function NeedTitle({ needId, text }: { needId: string; text: string }) {
  const f = useNeedField(needId, "title", text);
  return <span className="font-medium text-sm">{f.text}</span>;
}

export function NeedDescription({ needId, text }: { needId: string; text: string }) {
  const { t } = useTranslation();
  const f = useNeedField(needId, "description", text);
  return (
    <p className="text-xs text-muted-foreground leading-relaxed">
      {f.text}
      {f.translated && <span className="ml-1 italic opacity-70">· {t("uiQuestDetail.autoTranslated")}</span>}
    </p>
  );
}
