import assert from "node:assert/strict";
import test from "node:test";
import { createClient } from "@supabase/supabase-js";
import { isAdminTab, selectAdminCounts, selectAdminPage } from "../lib/adminData.mjs";
import { selectCatalogue } from "../lib/catalogue.mjs";
import { PAGE_SIZE } from "../lib/pagination.mjs";
import { supabaseFixture } from "../fixtures/supabase.mjs";

function setup() {
  const fixture = supabaseFixture();
  const supabase = createClient("https://fixture.example", "test-key", {
    global: { fetch: fixture.fetch },
  });
  return { ...fixture, supabase };
}

test("catalogue searches the entire published set, before applying the cap and category", async () => {
  const { supabase, needle, id, requests } = setup();
  const recherche = needle.replace("é", "e").toLowerCase();
  const before = await supabase.from("produits").select("*").eq("statut", "published")
    .order("created_at", { ascending: false });
  assert.equal(before.data.length, 1000);
  assert.ok(before.data.every((row) => row.id !== id(1)));

  const { data, count, error } = await selectCatalogue(supabase, {
    page: 1, recherche, categorie: "maison",
  });
  assert.equal(error, null);
  assert.equal(count, 1);
  assert.deepEqual(data.map((row) => row.id), [id(1)]);
  assert.equal(requests.at(-1).params.get("limit"), String(PAGE_SIZE));

  const accents = await selectCatalogue(supabase, { page: 1, recherche });
  assert.deepEqual(accents.data.map((row) => row.id), [id(1200), id(1)]);

  const category = await selectCatalogue(supabase, { page: 1, recherche: "MAISON" });
  assert.equal(category.count, 1199);
  assert.equal(category.data.length, PAGE_SIZE);

  const empty = await selectCatalogue(supabase, { page: 1, recherche: "Introuvable" });
  assert.equal(empty.count, 0);
  assert.deepEqual(empty.data, []);
});

test("catalogue paging crosses 1,000 rows and breaks timestamp ties by ID", async () => {
  const { supabase, id, requests } = setup();
  const [first, last] = await Promise.all([
    selectCatalogue(supabase, { page: 1 }),
    selectCatalogue(supabase, { page: 50 }),
  ]);
  assert.equal(first.count, 1200);
  assert.equal(last.count, 1200);
  assert.equal(first.data.length, PAGE_SIZE);
  assert.equal(last.data.length, PAGE_SIZE);
  assert.equal(first.data[0].id, id(1200));
  assert.equal(last.data.at(-1).id, id(1));
  assert.ok(requests.every(({ params }) => params.get("order") === "created_at.desc,id.desc"));
});

test("admin totals are exact, pending is filtered, and only the requested tab sends rows", async () => {
  const { supabase, requests, id } = setup();
  assert.equal(isAdminTab("produits"), true);
  assert.equal(isAdminTab("toString"), false);

  const before = await supabase.from("produits").select("*").order("created_at", { ascending: false });
  assert.equal(before.data.length, 1000);
  assert.equal(before.data.filter((row) => row.statut === "pending").length, 1000);
  requests.length = 0;

  assert.deepEqual(await selectAdminCounts(supabase), {
    produits: 2300, commercants: 1400, operateurs: 1300, pending: 1100,
  });
  const counts = requests.splice(0);
  assert.equal(counts.length, 4);
  assert.ok(counts.every(({ method, prefer, rows }) => method === "HEAD" && prefer === "count=exact" && rows === 0));
  assert.equal(counts.filter(({ params }) => params.get("statut") === "eq.pending").length, 1);

  const { data, count, error } = await selectAdminPage(supabase, "commercants", 45);
  assert.equal(error, null);
  assert.equal(count, 1400);
  assert.equal(data[0].id, id(344));
  assert.deepEqual(requests.map(({ method, table, rows }) => [method, table, rows]), [["GET", "commercants", PAGE_SIZE]]);
});
