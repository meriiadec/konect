import { selectPage } from "./pagination.mjs";

const latinVariants = new Map();
for (const [first, last] of [[0x00c0, 0x024f], [0x1e00, 0x1eff], [0x212b, 0x212b]]) {
  for (let codePoint = first; codePoint <= last; codePoint++) {
    const letter = String.fromCodePoint(codePoint);
    const base = letter.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
    if (/^[a-z]$/.test(base)) {
      latinVariants.set(base, (latinVariants.get(base) || base) + letter);
    }
  }
}

function searchPattern(text) {
  return Array.from(text.normalize("NFD").replace(/\p{M}/gu, ""), (character) => {
    const variants = latinVariants.get(character.toLowerCase());
    return variants ? `[${variants}]` : character.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  }).join("[\u0300-\u036f]*");
}

export function selectCatalogue(supabase, { page, recherche, categorie }) {
  let query = supabase
    .from("produits")
    .select("id,nom,categorie,prix,description,images,telephone_commercant", { count: "exact" })
    .eq("statut", "published");

  if (categorie) {
    query = query.eq("categorie", categorie);
  }

  const regex = recherche && searchPattern(recherche);
  if (regex) {
    const pattern = regex.replace(/["\\]/g, "\\$&");
    query = query.or(`nom.imatch."${pattern}",categorie.imatch."${pattern}"`);
  }

  return selectPage(query, page);
}
