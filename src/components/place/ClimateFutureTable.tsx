import { useTranslation } from "react-i18next";
import { HORIZONS, INDICATORS, type ClimateFuture, type Indicator, type Projection } from "@/lib/climateFuture";

const UNIT: Record<Indicator, "degrees" | "days" | "percent"> = { tas: "degrees", hd30: "days", prpercnt: "percent", cdd: "days" };

/** Écarts attendus avec 1995-2014 ; un désaccord entre modèles s'écrit au lieu d'un chiffre qui paraîtrait sûr. */
export function ClimateFutureTable({ future }: { future: ClimateFuture }) {
  const { t, i18n } = useTranslation();
  const signed = (n: number, digits: number) => n.toLocaleString(i18n.language, { maximumFractionDigits: digits, minimumFractionDigits: digits, signDisplay: "exceptZero" });
  const cell = (indicator: Indicator, p: Projection | null) => {
    if (!p) return <span className="text-muted-foreground">{t("place.future.unknown")}</span>;
    if (p.agreement !== "robust") return <span className="text-muted-foreground">{t(`place.future.${p.agreement}`)}</span>;
    const digits = indicator === "tas" ? 1 : 0;
    return (
      <>
        <span className="font-medium">{t(`place.future.${UNIT[indicator]}`, { value: signed(p.value, digits) })}</span>
        {p.low !== null && p.high !== null && (
          <span className="block text-xs text-muted-foreground">{t("place.future.range", { low: signed(p.low, digits), high: signed(p.high, digits) })}</span>
        )}
      </>
    );
  };
  return (
    <div className="space-y-2">
      <table className="w-full table-fixed text-sm">
        <thead>
          <tr className="align-bottom text-xs text-muted-foreground">
            <th scope="col" className="w-[34%] py-1.5 pr-2 text-left font-normal">{t("place.future.indicator")}</th>
            {HORIZONS.map((h) => <th key={h.key} scope="col" className="py-1.5 pl-2 text-right font-normal">{t(`place.future.${h.key}`)}</th>)}
          </tr>
        </thead>
        <tbody className="divide-y divide-border border-t border-border">
          {INDICATORS.map((i) => (
            <tr key={i} className="align-top">
              <th scope="row" className="py-1.5 pr-2 text-left font-normal text-muted-foreground">{t(`place.future.${i}`)}</th>
              {HORIZONS.map((h) => <td key={h.key} className="py-1.5 pl-2 text-right tabular-nums">{cell(i, future[h.key][i])}</td>)}
            </tr>
          ))}
        </tbody>
      </table>
      <p className="text-xs text-muted-foreground">{t("place.future.note")}</p>
    </div>
  );
}
