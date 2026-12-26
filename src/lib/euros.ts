import i18n from "@/i18n/config";

/** Un montant en euros dans la langue de l'écran : « 12 € » en français, « €12 » en anglais (pas « €12 » partout). */
export function euros(amount: number | string | null | undefined, lang: string = i18n.language || "fr"): string {
  const n = Number(amount) || 0;
  return new Intl.NumberFormat(lang.startsWith("fr") ? "fr-FR" : "en-GB", {
    style: "currency", currency: "EUR", maximumFractionDigits: Number.isInteger(n) ? 0 : 2,
  }).format(n);
}
