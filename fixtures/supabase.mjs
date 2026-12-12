export function supabaseFixture() {
  const timestamps = { created_at: "2026-05-01T00:00:00Z" };
  const id = (n) => `00000000-0000-0000-0000-${String(n).padStart(12, "0")}`;
  const rows = (count, row) => Array.from({ length: count }, (_, index) => ({
    id: id(index + 1), ...timestamps, ...row(index + 1),
  }));
  const needle = 'Néedle (a,b) ".*%" \\';
  const tables = {
    produits: rows(2300, (n) => ({
      nom: n === 1 ? needle : n === 1200 ? needle.normalize("NFD") : `Produit ${n}`,
      categorie: n === 1200 ? "mode" : "maison",
      prix: 1500,
      images: n === 1199 ? [
        "https://fixture.supabase.co/storage/photo-1.png",
        "https://fixture.supabase.co/storage/photo-2.png",
      ] : [],
      telephone_commercant: "22901020304",
      description: "Produit disponible à Cotonou.",
      statut: n > 1200 ? "pending" : "published",
    })),
    commercants: rows(1400, (n) => ({
      nom: `Commerçant ${n}`, boutique: `Boutique ${n}`, secteur: "Commerce", telephone: "22901020304", zone: "Cotonou",
    })),
    operateurs: rows(1300, (n) => ({
      nom: `Opérateur ${n}`, role: "Livreur", disponibilite: "Disponible", telephone: "22901020304", zone: "Cotonou",
    })),
  };
  const requests = [];

  async function fetch(input, { method = "GET", headers, body } = {}) {
    const uri = new URL(input);
    const table = uri.pathname.split("/").at(-1);
    const params = uri.searchParams;
    const prefer = new Headers(headers).get("prefer");
    const exact = prefer?.includes("count=exact");
    let matching = [...tables[table]].reverse();
    for (const column of ["statut", "categorie", "id"]) {
      if (params.has(column)) {
        matching = matching.filter((row) => `eq.${row[column]}` === params.get(column));
      }
    }
    if (params.has("or")) {
      const filters = [...params.get("or").matchAll(/(nom|categorie)\.imatch\.("(?:[^"\\]|\\.)*")/g)];
      if (filters.length !== 2) throw new Error("Filtres de recherche invalides");
      const patterns = filters.map(([, column, pattern]) => [column, new RegExp(JSON.parse(pattern), "i")]);
      matching = matching.filter((row) => patterns.some(([column, pattern]) => pattern.test(row[column])));
    }
    if (params.get("order")?.includes("id.desc")) {
      matching.sort((a, b) => b.created_at.localeCompare(a.created_at) || b.id.localeCompare(a.id));
    }
    const offset = Number(params.get("offset") || 0);
    const limit = Math.min(Number(params.get("limit") || 1000), 1000);
    const page = matching.slice(offset, offset + limit);
    if (method === "PATCH") {
      Object.assign(page[0], JSON.parse(body));
    }
    const fields = params.get("select");
    const data = !fields || fields === "*" ? page : page.map((row) =>
      Object.fromEntries(fields.split(",").map((field) => [field, row[field]])));
    const payload = method === "HEAD" ? null : JSON.stringify(method === "PATCH" ? data[0] : data);
    requests.push({ method, table, params, prefer, rows: payload ? data.length : 0, bytes: Buffer.byteLength(payload || "") });

    return new Response(payload, {
      headers: {
        "content-type": "application/json",
        "content-range": `${data.length ? `${offset}-${offset + data.length - 1}` : "*"}/${exact ? matching.length : "*"}`,
      },
    });
  }

  return { fetch, requests, needle, id };
}
