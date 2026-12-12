import { selectPage } from "./pagination.mjs";

const columns = {
  produits: "id,nom,categorie,prix,description,images,telephone_commercant,statut,created_at",
  commercants: "id,nom,boutique,secteur,telephone,zone,created_at",
  operateurs: "id,nom,telephone,role,zone,disponibilite,created_at",
};

export function isAdminTab(tab) {
  return Object.hasOwn(columns, tab);
}

export function selectAdminPage(supabase, tab, page) {
  return selectPage(supabase.from(tab).select(columns[tab], { count: "exact" }), page);
}

export async function selectAdminCounts(supabase) {
  const totals = await Promise.all([
    ...Object.keys(columns).map((tab) => supabase.from(tab).select("id", { count: "exact", head: true })),
    supabase.from("produits").select("id", { count: "exact", head: true }).eq("statut", "pending"),
  ]);

  const error = totals.find((result) => result.error)?.error;
  if (error || totals.some(({ count }) => count === null)) {
    throw new Error(error?.message || "Impossible de calculer les totaux.");
  }

  const [produits, commercants, operateurs, pending] = totals.map(({ count }) => count);
  return { produits, commercants, operateurs, pending };
}
