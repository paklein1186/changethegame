import { useEffect, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { motion } from "framer-motion";
import { LogIn, Loader2, ArrowLeft, Mail } from "lucide-react";
import { useTranslation } from "react-i18next";
import { useDocumentTitle } from "@/hooks/useDocumentTitle";
import logoImg from "@/assets/logo.png";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Separator } from "@/components/ui/separator";
import { useAuth } from "@/hooks/useAuth";
import { useToast } from "@/hooks/use-toast";
import { lovable } from "@/integrations/lovable/index";
import { supabase } from "@/integrations/supabase/client";
import { loginErrorKey, loginValues, withLoginTimeout } from "@/lib/loginForm";
import { savePostAuthRedirect } from "@/lib/postAuthRedirect";

export default function Login() {
  const { signIn, user } = useAuth();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const { toast } = useToast();
  const { t } = useTranslation();
  useDocumentTitle(t("pageTitles.login"));
  const redirectTo = searchParams.get("redirect") || "";
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [linkBusy, setLinkBusy] = useState(false);
  const [linkSentTo, setLinkSentTo] = useState<string | null>(null);

  useEffect(() => {
    if (redirectTo) savePostAuthRedirect(redirectTo);
  }, [redirectTo]);


  const handleSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const values = loginValues(e.currentTarget, { email, password });
    if (!values.email || !values.password) {
      toast({ title: t("auth.loginErrors.missing"), variant: "destructive" });
      return;
    }
    setEmail(values.email);
    setLoading(true);
    let error: string | null;
    try {
      ({ error } = await withLoginTimeout(signIn(values.email, values.password)));
    } catch (err) {
      error = err instanceof Error ? err.message : String(err);
    }
    setLoading(false);
    if (error) {
      const key = loginErrorKey(error);
      toast({ title: t("auth.loginFailed"), description: key ? t(key) : error, variant: "destructive" });
    }
  };

  // Comptes créés depuis le site d'une guilde (/portail) : connectés par lien e-mail, ils n'ont pas de mot de passe.
  // Le lien ne crée jamais de compte ici, et la réponse est la même que l'adresse existe ou non.
  const sendLink = async () => {
    const typed = (document.getElementById("email") as HTMLInputElement | null)?.value ?? "";
    const address = (typed || email).trim();
    if (!address || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(address)) {
      toast({ title: t("auth.magicLink.needEmail"), variant: "destructive" });
      document.getElementById("email")?.focus();
      return;
    }
    setLinkBusy(true);
    const { error } = await supabase.auth.signInWithOtp({ email: address, options: { emailRedirectTo: window.location.origin, shouldCreateUser: false } });
    setLinkBusy(false);
    if (error && /rate|security purposes|seconds/i.test(error.message)) {
      toast({ title: t("auth.magicLink.tooSoon"), variant: "destructive" });
      return;
    }
    setLinkSentTo(address);
  };

  return (
    <div className="min-h-screen flex items-center justify-center bg-background p-4 relative">
      <Button
        variant="ghost"
        size="sm"
        className="absolute top-4 left-4"
        onClick={() => navigate(-1)}
      >
        <ArrowLeft className="h-4 w-4 mr-1.5" />
        {t("common.back", "Back")}
      </Button>
      <motion.div
        initial={{ opacity: 0, y: 20 }}
        animate={{ opacity: 1, y: 0 }}
        className="w-full max-w-md"
      >
        <div className="text-center mb-8">
          <Link to="/" className="inline-flex items-center gap-2 font-display text-2xl font-bold">
            <img src={logoImg} alt="changethegame" className="h-7 w-7" /> changethegame
          </Link>
          <p className="text-muted-foreground mt-2">{t("auth.welcomeBack")}</p>
        </div>

        <div className="rounded-2xl border border-border bg-card p-8 space-y-5">
          <Button
            type="button"
            variant="outline"
            className="w-full"
            onClick={async () => {
              const { error } = await lovable.auth.signInWithOAuth("google", {
                redirect_uri: window.location.origin,
              });
              if (error) {
                toast({ title: t("auth.googleSignInFailed"), description: String(error), variant: "destructive" });
              }
            }}
          >
            <svg className="h-4 w-4 mr-2" viewBox="0 0 24 24"><path d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92a5.06 5.06 0 0 1-2.2 3.32v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.1z" fill="#4285F4"/><path d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z" fill="#34A853"/><path d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z" fill="#FBBC05"/><path d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z" fill="#EA4335"/></svg>
            {t("auth.continueWithGoogle")}
          </Button>

          <div className="flex items-center gap-3">
            <Separator className="flex-1" />
            <span className="text-xs text-muted-foreground">{t("common.or")}</span>
            <Separator className="flex-1" />
          </div>

          <form onSubmit={handleSubmit} className="space-y-5">
            <div className="space-y-2">
              <Label htmlFor="email">{t("auth.email")}</Label>
              <Input id="email" name="email" type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder={t("uiLogin.youExampleCom")} required autoComplete="email" />
            </div>
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <Label htmlFor="password">{t("auth.password")}</Label>
                <Link to="/forgot-password" className="text-xs text-primary hover:underline">{t("auth.forgotPassword")}</Link>
              </div>
              <Input id="password" name="password" type="password" value={password} onChange={(e) => setPassword(e.target.value)} placeholder="••••••••" required autoComplete="current-password" />
            </div>
            <Button type="submit" className="w-full" disabled={loading}>
              {loading ? <Loader2 className="h-4 w-4 animate-spin mr-2" /> : <LogIn className="h-4 w-4 mr-2" />}
              {t("auth.signIn")}
            </Button>
          </form>

          {linkSentTo ? (
            <p className="rounded-lg bg-muted/60 p-3 text-sm" role="status">{t("auth.magicLink.sent", { email: linkSentTo })}</p>
          ) : (
            <div className="space-y-1.5 text-center">
              <Button type="button" variant="ghost" className="w-full" disabled={linkBusy} onClick={sendLink}>
                {linkBusy ? <Loader2 className="h-4 w-4 animate-spin mr-2" /> : <Mail className="h-4 w-4 mr-2" />}
                {t("auth.magicLink.button")}
              </Button>
              <p className="text-xs text-muted-foreground">{t("auth.magicLink.hint")}</p>
            </div>
          )}
        </div>

        <p className="text-center text-sm text-muted-foreground mt-6">
          {t("auth.noAccountYet")}{" "}
          <Link to={`/signup${redirectTo ? `?redirect=${encodeURIComponent(redirectTo)}` : ""}`} className="text-primary font-medium hover:underline">{t("nav.signup")}</Link>
        </p>
      </motion.div>
    </div>
  );
}