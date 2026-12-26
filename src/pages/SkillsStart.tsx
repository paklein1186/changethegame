import { useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { Link, useNavigate } from "react-router-dom";
import { ArrowLeft, ArrowRight, Plus, X } from "lucide-react";
import logoImg from "@/assets/logo.png";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { StartAccount } from "@/components/start/StartAccount";
import { TerritoryPick, type PickedPlace } from "@/components/start/TerritoryPick";
import { useAuth } from "@/hooks/useAuth";
import { useDocumentTitle } from "@/hooks/useDocumentTitle";
import {
  addSkill, cleanLinkedinUrl, clearPendingSkills, CV_MAX, hasSomething, readPendingSkills, savePendingSkills, SKILL_MAX, SKILLS_FINISH_PATH, SKILLS_MAX,
} from "@/lib/skillsStart";

/**
 * Porte « Je contribue » (décisions de PA du 11/12) : ce que la personne sait faire d'abord, le compte ensuite.
 * Rien n'est écrit en base avant le compte ; l'enregistrement se fait sur /competences/creer.
 */
export default function SkillsStart() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { session } = useAuth();
  useDocumentTitle(t("skillsStart.pageTitle"));
  const saved = useMemo(() => readPendingSkills(), []);
  const [step, setStep] = useState<"what" | "account">("what");
  const [skills, setSkills] = useState<string[]>(saved?.skills ?? []);
  const [draft, setDraft] = useState("");
  const [linkedinUrl, setLinkedinUrl] = useState(saved?.linkedinUrl ?? "");
  const [cvText, setCvText] = useState(saved?.cvText ?? "");
  const [territory, setTerritory] = useState<PickedPlace>(saved?.territoryId ? { id: saved.territoryId, name: saved.territoryName ?? "" } : null);

  const linkedinBad = linkedinUrl.trim() !== "" && !cleanLinkedinUrl(linkedinUrl);
  const pushDraft = () => { setSkills((l) => addSkill(l, draft)); setDraft(""); };
  // Une compétence tapée sans Entrée compte aussi : « Continuer » restait grisé alors qu'elle était écrite.
  const ready = hasSomething({ skills: draft.trim() ? addSkill(skills, draft) : skills, linkedinUrl, cvText }) && !linkedinBad;

  const goOn = () => {
    const all = draft.trim() ? addSkill(skills, draft) : skills;
    savePendingSkills({
      skills: all, linkedinUrl: cleanLinkedinUrl(linkedinUrl), cvText: cvText.trim().slice(0, CV_MAX),
      territoryId: territory?.id ?? null, territoryName: territory?.name ?? null, saved: false,
    });
    if (session) navigate(SKILLS_FINISH_PATH);
    else setStep("account");
  };

  return (
    <div className="min-h-screen bg-background px-4 py-8">
      <div className="mx-auto w-full max-w-xl">
        <Link to="/home" className="inline-flex items-center gap-2 font-display text-lg font-bold">
          <img src={logoImg} alt="" className="h-6 w-6" /> changethegame
        </Link>

        {step === "what" ? (
          <section className="mt-8 space-y-6" aria-labelledby="skills-what">
            <div>
              <h1 id="skills-what" className="font-display text-2xl font-bold text-balance">{t("skillsStart.title")}</h1>
              <p className="mt-1 text-sm text-muted-foreground">{t("skillsStart.hint")}</p>
            </div>

            <div className="space-y-2">
              <Label htmlFor="skill-input">{t("skillsStart.skillsLabel")}</Label>
              <div className="flex gap-2">
                <Input
                  id="skill-input" value={draft} maxLength={SKILL_MAX} disabled={skills.length >= SKILLS_MAX}
                  onChange={(e) => setDraft(e.target.value)}
                  onKeyDown={(e) => { if (e.key === "Enter" || e.key === ",") { e.preventDefault(); pushDraft(); } }}
                  placeholder={t("skillsStart.skillsPlaceholder")}
                />
                <Button type="button" variant="outline" onClick={pushDraft} disabled={!draft.trim() || skills.length >= SKILLS_MAX} aria-label={t("skillsStart.add")}>
                  <Plus className="h-4 w-4" />
                </Button>
              </div>
              {skills.length > 0 && (
                <ul className="flex flex-wrap gap-1.5" aria-label={t("skillsStart.skillsLabel")}>
                  {skills.map((s) => (
                    <li key={s} className="inline-flex items-center gap-1 rounded-full border border-border bg-muted/50 px-2.5 py-1 text-sm">
                      {s}
                      <button type="button" onClick={() => setSkills((l) => l.filter((x) => x !== s))} aria-label={t("skillsStart.remove", { skill: s })}><X className="h-3.5 w-3.5" /></button>
                    </li>
                  ))}
                </ul>
              )}
              <p className="text-xs text-muted-foreground">{t("skillsStart.skillsHint", { max: SKILLS_MAX })}</p>
            </div>

            <div className="space-y-2">
              <Label htmlFor="skills-linkedin">{t("skillsStart.linkedinLabel")}</Label>
              <Input id="skills-linkedin" value={linkedinUrl} onChange={(e) => setLinkedinUrl(e.target.value)} placeholder={t("skillsStart.linkedinPlaceholder")} aria-invalid={linkedinBad} />
              {linkedinBad && <p className="text-xs text-destructive">{t("skillsStart.linkedinBad")}</p>}
            </div>

            <div className="space-y-2">
              <Label htmlFor="skills-cv">{t("skillsStart.cvLabel")}</Label>
              <Textarea id="skills-cv" value={cvText} maxLength={CV_MAX} onChange={(e) => setCvText(e.target.value)} className="min-h-[96px]" placeholder={t("skillsStart.cvPlaceholder")} />
              <p className="text-xs text-muted-foreground">{t("skillsStart.cvHint")}</p>
            </div>

            <TerritoryPick value={territory} onChange={setTerritory} />

            <div className="flex items-center justify-between gap-3">
              {session ? (
                <Link to="/" onClick={clearPendingSkills} className="text-sm text-muted-foreground hover:text-foreground">{t("initiativeStart.notNow")}</Link>
              ) : (
                <Link to="/home" className="text-sm text-muted-foreground hover:text-foreground"><ArrowLeft className="mr-1 inline h-3.5 w-3.5" />{t("initiativeStart.back")}</Link>
              )}
              <Button onClick={goOn} disabled={!ready}>{t("initiativeStart.continue")}<ArrowRight className="ml-1.5 h-4 w-4" /></Button>
            </div>
          </section>
        ) : (
          <StartAccount
            title={t("skillsStart.accountTitle")}
            sentHint={(email) => t("skillsStart.sentHint", { email })}
            finishPath={SKILLS_FINISH_PATH}
            onBack={() => setStep("what")}
          />
        )}
      </div>
    </div>
  );
}
