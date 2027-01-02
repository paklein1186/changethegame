/**
 * Crédits d'un système naturel détecté : son texte vient de Wikipédia (CC BY-SA) et sa photo de Wikimedia Commons,
 * dont la page de fichier donne l'auteur et la licence.
 */
export function naturalSystemCredits(ns: { wikidata_id?: string | null; source_url?: string | null; picture_url?: string | null } | null | undefined) {
  const file = ns?.picture_url?.match(/^https:\/\/commons\.wikimedia\.org\/wiki\/Special:FilePath\/([^?]+)/)?.[1];
  return {
    text: ns?.wikidata_id && /^https:\/\/\w+\.wikipedia\.org\//.test(ns.source_url ?? "") ? ns.source_url! : null,
    photo: file ? `https://commons.wikimedia.org/wiki/File:${file}` : null,
  };
}
