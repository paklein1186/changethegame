import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Link } from "react-router-dom";
import { ArrowLeft, Loader2, Mail } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Separator } from "@/components/ui/separator";
import { useAuth } from "@/hooks/useAuth";
import { useToast } from "@/hooks/use-toast";
import { supabase } from "@/integrations/supabase/client";
import { lovable } from "@/integrations/lovable/index";

/**
 * Le compte, en dernier, dans les parcours commencés avant lui : Google, lien par e-mail ou mot de passe, sans
 * demander le nom (décision de PA du 11/12). Google et le lien reviennent sur la home, qui mène à `finishPath`.
 */
export function StartAccount({ title, sentHint, finishPath, onBack }: {
  title: string; sentHint: (email: string) => string; finishPath: string; onBack: () => void;
}) {
  const { t } = useTranslation();
  const { toast } = useToast();
  const { signUp } = useAuth();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [sentTo, setSentTo] = useState<string | null>(null);

  const google = async () => {
    const { error } = await lovable.auth.signInWithOAuth("google", { redirect_uri: window.location.origin });
    if (error) toast({ title: t("auth.googleSignUpFailed"), description: String(error), variant: "destructive" });
  };

  const magicLink = async () => {
    const address = email.trim();
    if (!address) return;
    setBusy(true);
    const { error } = await supabase.auth.signInWithOtp({ email: address, options: { emailRedirectTo: window.location.origin } });
    setBusy(false);
    if (error) {
      toast({ title: /rate|security purposes|seconds/i.test(error.message) ? t("auth.magicLink.tooSoon") : t("auth.signupFailed"), variant: "destructive" });
      return;
    }
    setSentTo(address);
  };

  const withPassword = async () => {
    const address = email.trim();
    if (!address || password.length < 6) {
      toast({ title: t("auth.passwordMinLength"), variant: "destructive" });
      return;
    }
    setBusy(true);
    const { error } = await signUp(address, password, "", "GAMECHANGER");
    setBusy(false);
    if (error) { toast({ title: t("auth.signupFailed"), description: error, variant: "destructive" }); return; }
    setSentTo(address);
  };

  if (sentTo) {
    return (
      <section className="mt-8 rounded-2xl border border-border bg-card p-6 text-center" aria-live="polite">
        <Mail className="mx-auto h-8 w-8 text-primary" />
        <h1 className="mt-3 font-display text-xl font-bold">{t("initiativeStart.account.sentTitle")}</h1>
        <p className="mt-2 text-sm text-muted-foreground">{sentHint(sentTo)}</p>
      </section>
    );
  }

  return (
    <section className="mt-8 space-y-5" aria-labelledby="start-account">
      <div>
        <h1 id="start-account" className="font-display text-2xl font-bold text-balance">{title}</h1>
        <p className="mt-1 text-sm text-muted-foreground">{t("initiativeStart.account.hint")}</p>
      </div>
      <div className="space-y-4 rounded-2xl border border-border bg-card p-6">
        <Button type="button" variant="outline" className="w-full" onClick={google}>{t("auth.continueWithGoogle")}</Button>
        <div className="flex items-center gap-3"><Separator className="flex-1" /><span className="text-xs text-muted-foreground">{t("common.or")}</span><Separator className="flex-1" /></div>
        <div className="space-y-2">
          <Label htmlFor="start-email">{t("auth.email")}</Label>
          <Input id="start-email" type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder={t("uiSignup.youExampleCom")} />
        </div>
        <Button className="w-full" onClick={magicLink} disabled={busy || !email.trim()}>
          {busy ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Mail className="mr-2 h-4 w-4" />}{t("initiativeStart.account.magicLink")}
        </Button>
        <details className="text-sm">
          <summary className="cursor-pointer text-muted-foreground">{t("initiativeStart.account.withPassword")}</summary>
          <div className="mt-3 space-y-2">
            <Label htmlFor="start-password">{t("auth.password")}</Label>
            <Input id="start-password" type="password" autoComplete="new-password" value={password} onChange={(e) => setPassword(e.target.value)} placeholder={t("auth.minChars", { n: 6 })} />
            <Button variant="secondary" className="w-full" onClick={withPassword} disabled={busy || !email.trim()}>{t("auth.createAccount")}</Button>
          </div>
        </details>
      </div>
      <p className="text-center text-sm text-muted-foreground">
        {t("auth.alreadyHaveAccount")}{" "}
        <Link to={`/login?redirect=${encodeURIComponent(finishPath)}`} className="font-medium text-primary hover:underline">{t("nav.login")}</Link>
      </p>
      <Button variant="ghost" onClick={onBack}><ArrowLeft className="mr-1 h-4 w-4" />{t("initiativeStart.back")}</Button>
    </section>
  );
}
