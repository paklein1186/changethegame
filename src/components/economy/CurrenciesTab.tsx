import { useEffect } from "react";
import { useLocation } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { CurrencyTable } from "@/components/economy/CurrencyTable";
import { CURRENCIES_SECTIONS } from "@/lib/economyRedirects";
import RevenueModelsPage from "@/pages/RevenueModelsPage";
import CreditEconomyPage from "@/pages/CreditEconomyPage";
import OpenValueNetworkPage from "@/pages/OpenValueNetworkPage";

/**
 * Économie › Monnaies & valeur (lot 7 de l'audit « À propos ») : le tableau des monnaies, l'euro d'abord, puis
 * Revenus, Crédits et Réseau de valeur ouvert sans ce que le tableau dit déjà. Les anciens onglets arrivent sur
 * leur section par une ancre (`#revenue`, `#credits`, `#ovn`).
 */
export default function CurrenciesTab() {
  const { t } = useTranslation();
  const { hash } = useLocation();

  // Ancre d'un ancien onglet : les sections n'existent qu'une fois l'onglet chargé, le navigateur ne la suit pas seul.
  useEffect(() => {
    if (!hash) return;
    const target = document.getElementById(decodeURIComponent(hash.slice(1)));
    target?.scrollIntoView?.({ block: "start" });
  }, [hash]);

  return (
    <div className="space-y-12">
      <section className="space-y-4">
        <p className="text-muted-foreground">{t("economyHub.currenciesIntro")}</p>
        <CurrencyTable />
      </section>
      <hr className="border-border" />
      <div id={CURRENCIES_SECTIONS.revenue} className="scroll-mt-28">
        <RevenueModelsPage embedded />
      </div>
      <hr className="border-border" />
      <CreditEconomyPage embedded />
      <hr className="border-border" />
      <div id={CURRENCIES_SECTIONS.ovn} className="scroll-mt-28">
        <OpenValueNetworkPage embedded />
      </div>
    </div>
  );
}
