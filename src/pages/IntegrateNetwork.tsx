import { useQuery } from "@tanstack/react-query";
import { Link } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { Check, Copy, ExternalLink, FileText, Network } from "lucide-react";
import { toast } from "sonner";
import { PageShell } from "@/components/PageShell";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/hooks/useAuth";
import { useDocumentTitle } from "@/hooks/useDocumentTitle";
import { supabase } from "@/integrations/supabase/client";
import { claudeNewChatUrl, connectorUrl, integrationInvite } from "@/lib/integration/landing";

/**
 * /integrer : page publique pour qu'un réseau sache brancher son assistant IA et préparer son dossier
 * (décision de PA, 11/12). L'adresse du connecteur ne donne aucun accès sans compte ; les dossiers restent lus
 * par leur seul auteur, ici listés pour la personne connectée.
 */
function CopyBlock({ text, label }: { text: string; label: string }) {
  const { t } = useTranslation();
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(text);
      toast.success(t("integrateNetwork.copied"));
    } catch {
      toast.error(t("integrateNetwork.copyFailed"));
    }
  };
  return (
    <div className="flex items-start gap-2 rounded-lg border border-border bg-muted/40 p-3">
      <pre className="min-w-0 flex-1 whitespace-pre-wrap break-words font-sans text-sm text-foreground">{text}</pre>
      <Button size="sm" variant="outline" onClick={copy} aria-label={label} className="shrink-0">
        <Copy className="mr-1.5 h-3.5 w-3.5" />{t("integrateNetwork.copy")}
      </Button>
    </div>
  );
}

type DraftRow = { id: string; payload: { organisation?: { nom?: string } }; updated_at: string; held_at: string | null };

function useMyDrafts(userId: string | undefined) {
  return useQuery({
    queryKey: ["integration-drafts-mine", userId],
    enabled: !!userId,
    queryFn: async () => {
      const { data, error } = await (supabase as any).from("integration_drafts")
        .select("id, payload, updated_at, held_at").eq("user_id", userId).order("updated_at", { ascending: false });
      if (error) throw error;
      return (data ?? []) as DraftRow[];
    },
  });
}

function MyDrafts({ data }: { data: DraftRow[] }) {
  const { t, i18n } = useTranslation();
  if (!data.length) return null;
  return (
    <section id="mes-dossiers" className="scroll-mt-20 rounded-2xl border border-primary/30 bg-primary/[0.04] p-5">
      <h2 className="mb-3 font-display text-lg font-semibold">{t("integrateNetwork.drafts.title")}</h2>
      <ul className="space-y-2">
        {data.map((d) => (
          <li key={d.id}>
            <Link to={`/integrer/${d.id}`} className="flex items-center gap-3 rounded-lg border border-border bg-card px-3 py-2.5 hover:border-primary/40">
              <FileText className="h-4 w-4 shrink-0 text-primary" />
              <span className="min-w-0 flex-1 truncate text-sm font-medium">{d.payload?.organisation?.nom || t("integrateNetwork.drafts.untitled")}</span>
              {d.held_at && <span className="shrink-0 rounded-full border border-border px-2 py-0.5 text-[11px] text-muted-foreground">{t("integrateNetwork.drafts.held")}</span>}
              <span className="shrink-0 text-xs text-muted-foreground">{new Date(d.updated_at).toLocaleDateString(i18n.language, { day: "numeric", month: "short" })}</span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}

export default function IntegrateNetwork() {
  const { t } = useTranslation();
  useDocumentTitle(t("integrateNetwork.title"));
  const { session } = useAuth();
  const userId = session?.user?.id;
  const url = connectorUrl(import.meta.env.VITE_SUPABASE_URL);
  const prompt = t("integrateNetwork.steps.ask.prompt");
  const creates = t("integrateNetwork.creates.items", { returnObjects: true }) as string[];
  const later = t("integrateNetwork.creates.later", { returnObjects: true }) as string[];
  const data = t("integrateNetwork.data.items", { returnObjects: true }) as string[];
  const { data: drafts = [] } = useMyDrafts(userId);
  // Qui a déjà des dossiers a déjà branché son assistant : le mode d'emploi passe sous ses dossiers, replié.
  const returning = drafts.length > 0;

  const steps = [
    {
      key: "account",
      body: userId ? (
        <p className="flex items-center gap-1.5 text-sm text-foreground"><Check className="h-4 w-4 text-primary" />{t("integrateNetwork.steps.account.done")}</p>
      ) : (
        <div className="flex flex-wrap gap-2">
          <Button asChild size="sm"><Link to="/signup?redirect=%2Fintegrer">{t("integrateNetwork.steps.account.signup")}</Link></Button>
          <Button asChild size="sm" variant="outline"><Link to="/login?redirect=%2Fintegrer">{t("integrateNetwork.steps.account.login")}</Link></Button>
        </div>
      ),
    },
    {
      key: "connect",
      body: (
        <>
          <CopyBlock text={url} label={t("integrateNetwork.steps.connect.copyLabel")} />
          <p className="text-sm text-muted-foreground">{t("integrateNetwork.steps.connect.claude")}</p>
          <p className="text-sm text-muted-foreground">{t("integrateNetwork.steps.connect.others")}</p>
        </>
      ),
    },
    {
      key: "ask",
      body: (
        <>
          {/* Claude ouvre une nouvelle discussion avec la demande déjà écrite (rien n'est envoyé) ; le plug-in, lui, ne
              s'active qu'à la main, d'où la consigne juste dessous. */}
          <div className="space-y-1">
            <Button asChild size="sm">
              <a href={claudeNewChatUrl(prompt)} target="_blank" rel="noopener noreferrer">
                <ExternalLink className="mr-1.5 h-3.5 w-3.5" />{t("integrateNetwork.steps.ask.newChat")}
              </a>
            </Button>
            <p className="text-xs text-muted-foreground">{t("integrateNetwork.steps.ask.newChatHint")}</p>
          </div>
          <p className="rounded-lg border border-primary/30 bg-primary/5 p-3 text-sm text-foreground">{t("integrateNetwork.steps.ask.enable")}</p>
          <p className="text-sm text-muted-foreground">{t("integrateNetwork.steps.ask.hint")}</p>
          <p className="text-sm text-muted-foreground">{t("integrateNetwork.steps.ask.otherAssistant")}</p>
          <CopyBlock text={prompt} label={t("integrateNetwork.steps.ask.copyLabel")} />
        </>
      ),
    },
    { key: "review", body: <p className="text-sm text-muted-foreground">{t("integrateNetwork.steps.review.body")}</p> },
  ];

  const howto = (
    <>
      <ol className="space-y-6">
        {steps.map((s, i) => (
          <li key={s.key} className="grid grid-cols-[2rem_minmax(0,1fr)] gap-3">
            <span className="flex h-8 w-8 items-center justify-center rounded-full bg-primary text-sm font-semibold text-primary-foreground">{i + 1}</span>
            <div className="space-y-2.5 pt-1">
              <h2 className="font-display text-lg font-semibold text-foreground">{t(`integrateNetwork.steps.${s.key}.title`)}</h2>
              {s.body}
            </div>
          </li>
        ))}
      </ol>
      <section className="grid gap-6 sm:grid-cols-2">
        <div>
          <h2 className="mb-2 font-display text-lg font-semibold">{t("integrateNetwork.creates.title")}</h2>
          <ul className="list-disc space-y-1 pl-5 text-sm text-muted-foreground">{creates.map((x) => <li key={x}>{x}</li>)}</ul>
          <p className="mt-3 text-sm text-muted-foreground">{t("integrateNetwork.creates.laterIntro")}</p>
          <ul className="list-disc space-y-1 pl-5 text-sm text-muted-foreground">{later.map((x) => <li key={x}>{x}</li>)}</ul>
        </div>
        <div>
          <h2 className="mb-2 font-display text-lg font-semibold">{t("integrateNetwork.data.title")}</h2>
          <ul className="list-disc space-y-1 pl-5 text-sm text-muted-foreground">{data.map((x) => <li key={x}>{x}</li>)}</ul>
        </div>
      </section>
    </>
  );

  return (
    <PageShell>
      <article className="mx-auto max-w-3xl space-y-10 pb-12">
        <header className="space-y-3">
          <p className="flex items-center gap-2 text-sm font-medium text-primary"><Network className="h-4 w-4" />{t("integrateNetwork.kicker")}</p>
          <h1 className="font-display text-3xl font-bold leading-tight text-foreground">{t("integrateNetwork.title")}</h1>
          <p className="text-lg text-muted-foreground">{t("integrateNetwork.subtitle")}</p>
        </header>

        {returning && <MyDrafts data={drafts} />}

        {returning ? (
          <details className="group rounded-2xl border border-border p-5">
            <summary className="cursor-pointer font-display text-lg font-semibold text-foreground">{t("integrateNetwork.howto")}</summary>
            <div className="mt-6 space-y-10">{howto}</div>
          </details>
        ) : howto}

        <section className="space-y-2.5">
          <h2 className="font-display text-lg font-semibold">{t("integrateNetwork.invite.title")}</h2>
          <p className="text-sm text-muted-foreground">{t("integrateNetwork.invite.body")}</p>
          <CopyBlock text={integrationInvite(t("integrateNetwork.invite.message"), window.location.origin)} label={t("integrateNetwork.invite.copyLabel")} />
        </section>
      </article>
    </PageShell>
  );
}
