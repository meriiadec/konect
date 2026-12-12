import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { after, before, describe, test } from "node:test";
import { PGlite } from "@electric-sql/pglite";
import { normalizeBeninPhone } from "../lib/beninPhone.mjs";
import { buildProductPhotoPath } from "../lib/productPhotos.mjs";

const schema = await readFile(new URL("../supabase/schema.sql", import.meta.url), "utf8");

// Minimal stand-ins for what Supabase provides before schema.sql runs.
const supabaseStubs = `
  create role anon nologin;
  create schema storage;
  create table storage.buckets (
    id text primary key,
    name text not null,
    public boolean,
    file_size_limit bigint,
    allowed_mime_types text[]
  );
  create table storage.objects (
    id uuid primary key default gen_random_uuid(),
    bucket_id text,
    name text,
    created_at timestamptz not null default now()
  );
  alter table storage.objects enable row level security;
`;

const telephone = normalizeBeninPhone("+229 01 97 00 00 00");
const imageUrl = (name = "photo.jpg") =>
  `https://abcd.supabase.co/storage/v1/object/public/produits/${buildProductPhotoPath({ name })}`;

const validRows = {
  commercants: {
    nom: "Adjoua Koffi",
    boutique: "Boutique Grâce",
    secteur: "mode",
    telephone,
    zone: "Cadjehoun",
  },
  operateurs: {
    nom: "Kofi Mensah",
    telephone,
    role: "livreur",
    zone: "Akpakpa",
    disponibilite: "weekend",
  },
  produits: {
    nom: "Sac en cuir marron",
    prix: 15000,
    description: "",
    categorie: "mode",
    telephone_commercant: telephone,
    images: [imageUrl(), imageUrl("dos.png")],
    statut: "pending",
  },
};

const invalidChanges = {
  commercants: {
    "blank nom": { nom: "   " },
    "untrimmed nom": { nom: " Adjoua Koffi" },
    "too short nom": { nom: "Al" },
    "too long nom": { nom: "a".repeat(101) },
    "blank boutique": { boutique: "" },
    "too long boutique": { boutique: "b".repeat(101) },
    "unknown secteur": { secteur: "piratage" },
    "unnormalized telephone": { telephone: "+229 01 97 00 00 00" },
    "legacy 8-digit telephone": { telephone: "22997000000" },
    "local-only telephone": { telephone: "0197000000" },
    "telephone with trailing junk": { telephone: `${telephone}9` },
    "blank zone": { zone: " " },
    "too long zone": { zone: "z".repeat(101) },
  },
  operateurs: {
    "blank nom": { nom: "" },
    "untrimmed nom": { nom: "Kofi Mensah\n" },
    "too long nom": { nom: "k".repeat(101) },
    "invalid telephone": { telephone: "call me" },
    "unknown role": { role: "admin" },
    "blank zone": { zone: "" },
    "unknown disponibilite": { disponibilite: "jamais" },
  },
  produits: {
    "published statut": { statut: "published" },
    "blank nom": { nom: " " },
    "too long nom": { nom: "p".repeat(121) },
    "zero prix": { prix: 0 },
    "negative prix": { prix: -5 },
    "NaN prix": { prix: "NaN" },
    "absurd prix": { prix: 1e12 },
    "too long description": { description: "d".repeat(1001) },
    "untrimmed description": { description: " cuir " },
    "unknown categorie": { categorie: "armes" },
    "invalid telephone": { telephone_commercant: "" },
    "no images": { images: [] },
    "five images": { images: Array.from({ length: 5 }, () => imageUrl()) },
    "null image": { images: [null] },
    "non-URL image": { images: ["photo.jpg"] },
    "javascript image": { images: ["javascript:alert(1)"] },
    "image outside the produits bucket": {
      images: ["https://abcd.supabase.co/storage/v1/object/public/autre/x.jpg"],
    },
    "image on another site": { images: ["https://evil.example/produits/x.jpg"] },
    "image path traversal": {
      images: ["https://abcd.supabase.co/storage/v1/object/public/produits/../secret.jpg"],
    },
  },
};

let db;

async function insertAsAnon(table, row) {
  const columns = Object.keys(row);
  const sql = `insert into public.${table} (${columns.join(", ")}) values (${columns
    .map((_, i) => `$${i + 1}`)
    .join(", ")})`;

  await db.transaction(async (tx) => {
    await tx.exec("set local role anon");
    await tx.query(sql, Object.values(row));
  });
}

before(async () => {
  db = new PGlite();
  await db.exec(supabaseStubs);
  await db.exec(schema);
  await db.exec("grant usage on schema public to anon; grant insert on all tables in schema public to anon;");
});

after(async () => {
  await db?.close();
});

test("schema.sql can be re-applied to an existing database", async () => {
  await db.exec(schema);
});

for (const [table, validRow] of Object.entries(validRows)) {
  describe(`public ${table} inserts`, () => {
    test("accept a row shaped like the app's form submission", async () => {
      await insertAsAnon(table, validRow);
    });

    for (const [label, change] of Object.entries(invalidChanges[table])) {
      test(`reject ${label}`, async () => {
        await assert.rejects(
          insertAsAnon(table, { ...validRow, ...change }),
          /row-level security/,
        );
      });
    }
  });
}

test("existing rows can still be moderated by the service role", async () => {
  await db.exec(`
    insert into public.produits (nom, prix, telephone_commercant, images, statut)
    values ('Ancien produit', 0, '97 00 00 00', '{}', 'pending');
    update public.produits set statut = 'published' where nom = 'Ancien produit';
  `);
});

test("schema.sql still converts a legacy text prix column to numeric", async () => {
  const legacy = new PGlite();
  try {
    await legacy.exec(supabaseStubs);
    await legacy.exec(`
      create table public.produits (id uuid primary key default gen_random_uuid(), nom text not null, prix text);
      insert into public.produits (nom, prix) values ('Ancien', '15 000 FCFA'), ('Sans prix', null);
    `);
    await legacy.exec(schema);

    const { rows } = await legacy.query("select nom, prix::text as prix from public.produits order by nom");
    assert.deepEqual(rows, [
      { nom: "Ancien", prix: "15000" },
      { nom: "Sans prix", prix: "0" },
    ]);
  } finally {
    await legacy.close();
  }
});
