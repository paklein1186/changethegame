import { LanguageSwitcher } from "@/components/LanguageSwitcher";

/** Choix de la langue sur les pages sans menu (arrivée depuis le site d'une guilde : portail, connexion, adhésion). */
export function PageLanguageSwitcher() {
  return (
    <div className="fixed right-3 top-3 z-20">
      <LanguageSwitcher variant="full" />
    </div>
  );
}
