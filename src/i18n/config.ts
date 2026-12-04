import i18n from "i18next";
import { initReactI18next } from "react-i18next";
import LanguageDetector from "i18next-browser-languagedetector";
import { setDefaultOptions } from "date-fns";
import { enUS, fr as frLocale } from "date-fns/locale";

import en from "./en.json";
import fr from "./fr.json";

i18n
  .use(LanguageDetector)
  .use(initReactI18next)
  .init({
    resources: {
      en: { translation: en },
      fr: { translation: fr },
    },
    fallbackLng: "en",
    supportedLngs: ["en", "fr"],
    interpolation: { escapeValue: false },
    detection: {
      // ?lang=fr : un site de guilde peut transmettre sa langue (lien vers /rejoindre, par exemple).
      // Sinon le dernier choix sur cet appareil, sinon la langue du navigateur.
      order: ["querystring", "localStorage", "navigator"],
      lookupQuerystring: "lang",
      lookupLocalStorage: "i18nextLng",
      caches: ["localStorage"],
    },
  });

// Keep <html lang> in step with the UI language, and tell browsers not to machine-translate an
// interface that already has its own translations (they used to re-translate parts of it).
const applyDocumentLanguage = (lng: string) => {
  document.documentElement.lang = lng.split("-")[0];
  document.documentElement.setAttribute("translate", "no");
};
applyDocumentLanguage(i18n.language || "en");
i18n.on("languageChanged", applyDocumentLanguage);

// Dates in the screen language everywhere ("il y a 3 jours", "4 déc."), including the many
// format/formatDistanceToNow calls that pass no locale of their own.
const applyDateLocale = (lng: string) => setDefaultOptions({ locale: lng?.startsWith("fr") ? frLocale : enUS });
applyDateLocale(i18n.language || "en");
i18n.on("languageChanged", applyDateLocale);

export default i18n;
