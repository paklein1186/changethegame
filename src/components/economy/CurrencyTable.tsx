import { useTranslation } from "react-i18next";
import { CURRENCIES } from "@/lib/aboutContent";

/**
 * Le tableau des monnaies, l'euro d'abord : un seul texte (`howItWorksV2.pay.*`), lu dans « Comment ça marche »
 * (À propos) et en tête d'Économie › Monnaies & valeur.
 */
export function CurrencyTable() {
  const { t } = useTranslation();
  const h = (key: string) => t(`howItWorksV2.pay.${key}`);

  return (
    <div className="overflow-x-auto">
      <table className="w-full text-sm border-collapse">
        <caption className="text-left font-semibold text-foreground mb-2">{h("tableTitle")}</caption>
        <thead>
          <tr className="border-b border-border text-left text-foreground">
            <th scope="col" className="py-2 pr-3 font-semibold">{h("columns.currency")}</th>
            <th scope="col" className="py-2 pr-3 font-semibold">{h("columns.use")}</th>
            <th scope="col" className="py-2 font-semibold">{h("columns.note")}</th>
          </tr>
        </thead>
        <tbody>
          {CURRENCIES.map((c) => (
            <tr key={c} className="border-b border-border/60 align-top">
              <th scope="row" className="py-2 pr-3 text-left font-semibold text-foreground whitespace-nowrap">
                {h(`currencies.${c}.name`)}
              </th>
              <td className="py-2 pr-3">{h(`currencies.${c}.use`)}</td>
              <td className="py-2">{h(`currencies.${c}.note`)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
