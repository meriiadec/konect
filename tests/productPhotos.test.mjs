import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import {
  MAX_PRODUCT_PHOTO_SIZE,
  PRODUCT_PHOTOS_BUCKET,
  buildProductPhotoPath,
  submitProductWithPhotos,
  validateProductPhotos,
} from "../lib/productPhotos.mjs";

function makeFile({ name = "photo.jpg", type = "image/jpeg", size = 1024 } = {}) {
  return { name, type, size };
}

function createFakeSupabase({ uploadImpl, removeImpl, insertImpl } = {}) {
  const uploads = [];
  const removed = [];
  const inserts = [];

  const storageBucket = {
    async upload(path, file, options) {
      uploads.push({ path, file, options });
      if (uploadImpl) {
        return uploadImpl(path, file, options, uploads.length);
      }
      return { data: { path }, error: null };
    },
    getPublicUrl(path) {
      return {
        data: {
          publicUrl: `https://example.supabase.co/storage/v1/object/public/${PRODUCT_PHOTOS_BUCKET}/${path}`,
        },
      };
    },
    async remove(paths) {
      removed.push(paths);
      if (removeImpl) {
        return removeImpl(paths);
      }
      return { data: paths, error: null };
    },
  };

  const client = {
    storage: {
      from(bucket) {
        assert.equal(bucket, PRODUCT_PHOTOS_BUCKET);
        return storageBucket;
      },
    },
    from(table) {
      assert.equal(table, "produits");
      return {
        async insert(rows) {
          inserts.push(rows);
          if (insertImpl) {
            return insertImpl(rows);
          }
          return { data: rows, error: null };
        },
      };
    },
  };

  return { client, uploads, removed, inserts };
}

const sampleProduct = {
  nom: "Sac en cuir",
  prix: 15000,
  description: "Fait main",
  categorie: "mode",
  telephone_commercant: "22997000000",
};

test("validateProductPhotos blocks non-image and oversized files", () => {
  assert.equal(
    validateProductPhotos([], { required: true }),
    "Ajoute au moins une photo du produit.",
  );
  assert.equal(validateProductPhotos([], { required: false }), null);

  assert.equal(
    validateProductPhotos([makeFile({ name: "doc.pdf", type: "application/pdf", size: 512 })]),
    "Ajoute uniquement des images.",
  );

  assert.equal(
    validateProductPhotos([
      makeFile({ name: "large.jpg", type: "image/jpeg", size: MAX_PRODUCT_PHOTO_SIZE + 1 }),
    ]),
    "Chaque image doit faire moins de 3 Mo.",
  );

  assert.equal(
    validateProductPhotos([
      makeFile({ name: "1.jpg" }),
      makeFile({ name: "2.jpg" }),
      makeFile({ name: "3.jpg" }),
      makeFile({ name: "4.jpg" }),
      makeFile({ name: "5.jpg" }),
    ]),
    "Tu peux ajouter 4 photos maximum.",
  );

  assert.equal(
    validateProductPhotos([
      makeFile({ name: "ok.png", type: "image/png", size: MAX_PRODUCT_PHOTO_SIZE }),
    ]),
    null,
  );
});

test("submitProductWithPhotos blocks upload when a selected photo fails type or size validation", async () => {
  const { client, uploads, inserts } = createFakeSupabase();

  const nonImageResult = await submitProductWithPhotos({
    supabaseClient: client,
    product: sampleProduct,
    files: [makeFile({ name: "notes.txt", type: "text/plain", size: 100 })],
  });

  assert.equal(nonImageResult.ok, false);
  assert.equal(nonImageResult.fieldError, "Ajoute uniquement des images.");
  assert.equal(uploads.length, 0);
  assert.equal(inserts.length, 0);

  const oversizedResult = await submitProductWithPhotos({
    supabaseClient: client,
    product: sampleProduct,
    files: [makeFile({ name: "huge.png", type: "image/png", size: MAX_PRODUCT_PHOTO_SIZE + 10 })],
  });

  assert.equal(oversizedResult.ok, false);
  assert.equal(oversizedResult.fieldError, "Chaque image doit faire moins de 3 Mo.");
  assert.equal(uploads.length, 0);
  assert.equal(inserts.length, 0);
});

test("submitProductWithPhotos removes already-uploaded files when a later upload fails", async () => {
  let seq = 0;
  const { client, uploads, removed, inserts } = createFakeSupabase({
    async uploadImpl(_path, _file, _options, callIndex) {
      if (callIndex === 2) {
        return { data: null, error: new Error("storage failure") };
      }
      return { data: { path: _path }, error: null };
    },
  });

  const result = await submitProductWithPhotos({
    supabaseClient: client,
    product: sampleProduct,
    files: [
      makeFile({ name: "first.jpg", type: "image/jpeg" }),
      makeFile({ name: "second.png", type: "image/png" }),
    ],
    generateId: () => `id-${++seq}`,
  });

  assert.equal(result.ok, false);
  assert.equal(result.error, "Une image n'a pas pu être envoyée. Réessaie.");
  assert.equal(uploads.length, 2);
  assert.deepEqual(removed, [["id-1.jpg"]]);
  assert.equal(inserts.length, 0);
});

test("submitProductWithPhotos removes all uploaded files when product insert fails", async () => {
  let seq = 0;
  const { client, uploads, removed, inserts } = createFakeSupabase({
    async insertImpl() {
      return { data: null, error: new Error("insert rejected") };
    },
  });

  const result = await submitProductWithPhotos({
    supabaseClient: client,
    product: sampleProduct,
    files: [
      makeFile({ name: "a.jpg", type: "image/jpeg" }),
      makeFile({ name: "b.webp", type: "image/webp" }),
    ],
    generateId: () => `id-${++seq}`,
  });

  assert.equal(result.ok, false);
  assert.equal(result.error, "Erreur lors de la publication. Réessaie.");
  assert.equal(uploads.length, 2);
  assert.equal(inserts.length, 1);
  assert.deepEqual(removed, [["id-1.jpg", "id-2.webp"]]);
});

test("submitProductWithPhotos does not call remove when the first upload fails", async () => {
  const { client, uploads, removed, inserts } = createFakeSupabase({
    async uploadImpl() {
      return { data: null, error: new Error("first upload failed") };
    },
  });

  const result = await submitProductWithPhotos({
    supabaseClient: client,
    product: sampleProduct,
    files: [makeFile({ name: "first.jpg", type: "image/jpeg" })],
    generateId: () => "id-1",
  });

  assert.equal(result.ok, false);
  assert.equal(uploads.length, 1);
  assert.equal(removed.length, 0);
  assert.equal(inserts.length, 0);
});

test("submitProductWithPhotos preserves the original error if cleanup remove fails", async () => {
  let seq = 0;
  const { client, removed } = createFakeSupabase({
    async insertImpl() {
      return { data: null, error: new Error("db error") };
    },
    async removeImpl() {
      throw new Error("remove error");
    },
  });

  const result = await submitProductWithPhotos({
    supabaseClient: client,
    product: sampleProduct,
    files: [makeFile({ name: "a.jpg", type: "image/jpeg" })],
    generateId: () => `id-${++seq}`,
  });

  assert.equal(result.ok, false);
  assert.equal(result.error, "Erreur lors de la publication. Réessaie.");
  assert.deepEqual(removed, [["id-1.jpg"]]);
});

test("submitProductWithPhotos succeeds without removing files when uploads and insert succeed", async () => {
  let seq = 0;
  const { client, uploads, removed, inserts } = createFakeSupabase();

  const result = await submitProductWithPhotos({
    supabaseClient: client,
    product: sampleProduct,
    files: [makeFile({ name: "photo", type: "image/png" })],
    generateId: () => `id-${++seq}`,
  });

  assert.equal(result.ok, true);
  assert.equal(uploads.length, 1);
  assert.equal(uploads[0].path, "id-1.png");
  assert.equal(uploads[0].options.contentType, "image/png");
  assert.equal(removed.length, 0);
  assert.equal(inserts.length, 1);
  assert.deepEqual(inserts[0][0].images, [
    "https://example.supabase.co/storage/v1/object/public/produits/id-1.png",
  ]);
  assert.equal(inserts[0][0].statut, "pending");
});

test("buildProductPhotoPath derives a safe extension", () => {
  assert.equal(
    buildProductPhotoPath({ name: "My Photo.PNG", type: "image/png" }, () => "abc"),
    "abc.png",
  );
  assert.equal(
    buildProductPhotoPath({ name: "noext", type: "image/webp" }, () => "abc"),
    "abc.webp",
  );
  assert.equal(
    buildProductPhotoPath({ name: "weird.tar!", type: "image/jpeg" }, () => "abc"),
    "abc.jpeg",
  );
});

test("supabase/schema.sql allows anon photo upload, public read, and safe unreferenced cleanup", () => {
  const schema = readFileSync(new URL("../supabase/schema.sql", import.meta.url), "utf8");

  assert.match(schema, /file_size_limit/i);
  assert.match(schema, /allowed_mime_types/i);
  assert.match(schema, /on storage\.objects for select\s+to anon/i);
  assert.match(schema, /on storage\.objects for insert\s+to anon/i);
  assert.match(schema, /on storage\.objects for delete\s+to anon/i);
  assert.match(schema, /bucket_id\s*=\s*'produits'/i);
});
