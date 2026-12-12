export const MAX_PRODUCT_PHOTOS = 4;
export const MAX_PRODUCT_PHOTO_SIZE = 3 * 1024 * 1024;
export const PRODUCT_PHOTOS_BUCKET = "produits";

export function validateProductPhotos(files, { required = true } = {}) {
  const list = Array.from(files || []);

  if (required && list.length === 0) {
    return "Ajoute au moins une photo du produit.";
  }

  if (list.length > MAX_PRODUCT_PHOTOS) {
    return `Tu peux ajouter ${MAX_PRODUCT_PHOTOS} photos maximum.`;
  }

  for (const file of list) {
    if (!file || typeof file.type !== "string" || !file.type.startsWith("image/")) {
      return "Ajoute uniquement des images.";
    }

    if (typeof file.size !== "number" || file.size > MAX_PRODUCT_PHOTO_SIZE) {
      return "Chaque image doit faire moins de 3 Mo.";
    }
  }

  return null;
}

export function buildProductPhotoPath(file, generateId = () => crypto.randomUUID()) {
  const name = typeof file?.name === "string" ? file.name : "";
  const dotIndex = name.lastIndexOf(".");
  const rawNameExt = dotIndex > 0 ? name.slice(dotIndex + 1).toLowerCase() : "";

  if (/^[a-z0-9]{1,10}$/.test(rawNameExt)) {
    return `${generateId()}.${rawNameExt}`;
  }

  const type = typeof file?.type === "string" ? file.type : "";
  const mimeSubtype = type.startsWith("image/")
    ? type.slice("image/".length).split("+")[0].toLowerCase()
    : "";

  const extension = /^[a-z0-9]{1,10}$/.test(mimeSubtype) ? mimeSubtype : "jpg";
  return `${generateId()}.${extension}`;
}

async function cleanupUploadedPhotos(storage, uploadedPaths) {
  if (uploadedPaths.length === 0) {
    return;
  }

  try {
    const { error } = await storage.remove(uploadedPaths);
    if (error) {
      console.error("Failed to remove uploaded product photos:", error);
    }
  } catch (cleanupError) {
    console.error("Failed to remove uploaded product photos:", cleanupError);
  }
}

export async function submitProductWithPhotos({
  supabaseClient,
  product,
  files,
  generateId = () => crypto.randomUUID(),
}) {
  const list = Array.from(files || []);
  const validationError = validateProductPhotos(list, { required: true });

  if (validationError) {
    return { ok: false, fieldError: validationError };
  }

  const storage = supabaseClient.storage.from(PRODUCT_PHOTOS_BUCKET);
  const uploadedPaths = [];
  const imageUrls = [];

  for (const image of list) {
    const filePath = buildProductPhotoPath(image, generateId);
    let uploadError = null;

    try {
      const { error } = await storage.upload(filePath, image, {
        cacheControl: "3600",
        contentType: image.type || undefined,
        upsert: false,
      });
      uploadError = error;
    } catch (err) {
      uploadError = err;
    }

    if (uploadError) {
      await cleanupUploadedPhotos(storage, uploadedPaths);
      return {
        ok: false,
        error: "Une image n'a pas pu être envoyée. Réessaie.",
        cause: uploadError,
      };
    }

    uploadedPaths.push(filePath);
    const { data } = storage.getPublicUrl(filePath);
    imageUrls.push(data.publicUrl);
  }

  let insertError = null;
  try {
    const { error } = await supabaseClient.from("produits").insert([
      {
        ...product,
        images: imageUrls,
        statut: "pending",
      },
    ]);
    insertError = error;
  } catch (err) {
    insertError = err;
  }

  if (insertError) {
    await cleanupUploadedPhotos(storage, uploadedPaths);
    return {
      ok: false,
      error: "Erreur lors de la publication. Réessaie.",
      cause: insertError,
    };
  }

  return { ok: true, imageUrls, uploadedPaths };
}
