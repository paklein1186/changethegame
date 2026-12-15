/**
 * Connexion par mot de passe (src/pages/Login.tsx).
 *
 * - Les gestionnaires de mots de passe des téléphones (iOS, Brave…) remplissent parfois les champs sans prévenir React :
 *   l'écran montre l'adresse et les points, l'état reste vide et le bouton ne faisait rien (remarque de PA, 2026-12-15).
 *   On lit donc les valeurs dans le formulaire au moment de l'envoi, l'état React ne servant que de repli.
 * - Une connexion qui ne répond pas finit par un message au lieu d'un bouton qui tourne sans fin.
 * - « Invalid login credentials » est traduit, avec la piste la plus fréquente : un compte ouvert par Google ou par un
 *   lien e-mail (site d'une guilde) n'a pas de mot de passe.
 */
export const LOGIN_TIMEOUT_MS = 20_000;

export function loginValues(form: HTMLFormElement | null, fallback: { email: string; password: string }) {
  const read = (name: string) => {
    const el = form?.elements.namedItem(name);
    return el instanceof HTMLInputElement ? el.value : "";
  };
  return {
    email: (read("email") || fallback.email).trim(),
    password: read("password") || fallback.password,
  };
}

/** Clé i18n du message à montrer pour une erreur de connexion, ou null pour montrer le message brut. */
export function loginErrorKey(message: string | null | undefined): string | null {
  const m = String(message ?? "");
  if (/invalid login credentials|invalid_credentials/i.test(m)) return "auth.loginErrors.invalid";
  if (/email not confirmed/i.test(m)) return "auth.loginErrors.notConfirmed";
  if (/rate limit|too many|security purposes/i.test(m)) return "auth.loginErrors.tooMany";
  if (/failed to fetch|network|load failed/i.test(m)) return "auth.loginErrors.network";
  if (m === LOGIN_TIMEOUT) return "auth.loginErrors.timeout";
  return null;
}

export const LOGIN_TIMEOUT = "login-timeout";

/** La promesse, ou une erreur LOGIN_TIMEOUT si elle ne répond pas à temps. */
export function withLoginTimeout<T>(promise: Promise<T>, ms = LOGIN_TIMEOUT_MS): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(LOGIN_TIMEOUT)), ms);
    promise.then((v) => { clearTimeout(timer); resolve(v); }, (e) => { clearTimeout(timer); reject(e); });
  });
}
