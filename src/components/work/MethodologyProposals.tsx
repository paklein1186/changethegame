import { useState } from "react";
import { Link } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { Check, Compass, ExternalLink, Loader2, Lock, Pencil, Radar, X } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { useMethodologyFacets } from "@/hooks/useMethodologies";
import { facetLabel } from "@/lib/methodologies";
import { METHODOLOGY_LICENSE } from "@/lib/methodologyProposals";
import type { AssistantProposal } from "@/lib/assistantProposals";

export interface MethodologyEdit { title: string; summary: string; description: string }

/**
 * Méthodologies que l'assistant propose (outil MCP propose_methodology) : la personne les relit, les corrige et les crée
 * d'un clic, avec ses droits (create_methodology ou create_variant) ; elle en devient gardien·ne. Rien n'est créé sans elle.
 */
export function MethodologyProposals({ proposals, busy, onCreate, onDismiss }: {
  proposals: AssistantProposal[];
  busy: string | null;
  onCreate: (p: AssistantProposal, edit?: MethodologyEdit) => void;
  onDismiss: (p: AssistantProposal) => void;
}) {
  const { t, i18n } = useTranslation();
  const { data: facets = [] } = useMethodologyFacets();
  const [editing, setEditing] = useState<Record<string, MethodologyEdit>>({});
  if (proposals.length === 0) return null;

  return (
    <section className="rounded-2xl border border-border p-4 sm:p-5 space-y-3" aria-labelledby="assistant-methodologies">
      <h3 id="assistant-methodologies" className="font-display font-semibold flex items-center gap-2">
        <Compass className="h-4 w-4 text-primary" />{t("methodologyProposals.title", { count: proposals.length })}
      </h3>
      <p className="text-sm text-muted-foreground">{t("methodologyProposals.hint")}</p>
      <ul className="space-y-2">
        {proposals.map((p) => {
          const edit = editing[p.id];
          const m = p.payload;
          return (
            <li key={p.id} className="rounded-xl border border-dashed border-border p-3 space-y-2">
              <div className="flex flex-wrap items-center gap-1.5">
                <Badge variant="secondary" className="text-[10px]">{t(m.variant_of ? "methodologyProposals.variant" : "assistantTab.kinds.methodologie")}</Badge>
                {p.origin === "veille" && <Badge variant="outline" className="text-[10px] gap-1"><Radar className="h-3 w-3" />{t("assistantTab.watch")}</Badge>}
                {p.source_visibility === "interne" && <Badge variant="outline" className="text-[10px] gap-1"><Lock className="h-3 w-3" />{t("assistantTab.internal")}</Badge>}
                {(m.facets ?? []).map((v) => {
                  const facet = facets.find((f) => f.kind === v.kind && f.code === v.code);
                  return <Badge key={`${v.kind}:${v.code}`} variant="outline" className="text-[10px]">{facet ? facetLabel(facet, i18n.language) : v.code}</Badge>;
                })}
              </div>
              {edit ? (
                <div className="space-y-2">
                  <Input value={edit.title} maxLength={200} aria-label={t("methodologies.edit.title")}
                    onChange={(e) => setEditing({ ...editing, [p.id]: { ...edit, title: e.target.value } })} />
                  <Textarea rows={2} maxLength={600} value={edit.summary} aria-label={t("methodologies.edit.summary")}
                    onChange={(e) => setEditing({ ...editing, [p.id]: { ...edit, summary: e.target.value } })} />
                  <Textarea rows={6} maxLength={20000} value={edit.description} aria-label={t("methodologies.edit.description")}
                    onChange={(e) => setEditing({ ...editing, [p.id]: { ...edit, description: e.target.value } })} />
                </div>
              ) : (
                <div className="space-y-1">
                  <p className="text-sm font-medium">{m.title}</p>
                  {m.summary && <p className="text-sm">{m.summary}</p>}
                  {m.description && <p className="text-sm text-muted-foreground whitespace-pre-line line-clamp-6">{m.description}</p>}
                </div>
              )}
              <div className="text-[11px] text-muted-foreground space-y-0.5">
                {m.variant_of && m.variant_of_slug && (
                  <p>{t("methodologyProposals.variantOf")} <Link to={`/methodologies/${m.variant_of_slug}`} className="text-primary hover:underline">{m.variant_of_title}</Link></p>
                )}
                <p>
                  {m.publisher_name ? t("methodologyProposals.publishedBy", { name: m.publisher_name }) : t("methodologyProposals.inMyName")}
                  {!m.variant_of && ` · ${t("methodologies.edit.license")} : ${m.license || METHODOLOGY_LICENSE}`}
                  {(m.audiences ?? []).length > 0 && ` · ${(m.audiences ?? []).join(", ")}`}
                </p>
                {p.source && <p>{t("assistantTab.source")} {/^https:\/\//.test(p.source)
                  ? <a href={p.source} target="_blank" rel="noopener noreferrer" className="underline inline-flex items-center gap-0.5">{p.source.replace(/^https:\/\//, "").slice(0, 60)}<ExternalLink className="h-3 w-3" /></a>
                  : p.source}</p>}
              </div>
              <div className="flex flex-wrap gap-2">
                <Button size="sm" className="h-8 gap-1" disabled={busy !== null || (edit && edit.title.trim().length < 2)}
                  onClick={() => { onCreate(p, edit); setEditing(({ [p.id]: _, ...rest }) => rest); }}>
                  {busy === p.id ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Check className="h-3.5 w-3.5" />}
                  {t(m.variant_of ? "methodologyProposals.createVariant" : "methodologyProposals.create")}
                </Button>
                {!edit && (
                  <Button size="sm" variant="outline" className="h-8 gap-1"
                    onClick={() => setEditing({ ...editing, [p.id]: { title: m.title, summary: m.summary ?? "", description: m.description ?? "" } })}>
                    <Pencil className="h-3.5 w-3.5" />{t("assistantTab.edit")}
                  </Button>
                )}
                <Button size="sm" variant="ghost" className="h-8 gap-1" disabled={busy !== null} onClick={() => onDismiss(p)}>
                  <X className="h-3.5 w-3.5" />{t("assistantTab.dismiss")}
                </Button>
              </div>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
