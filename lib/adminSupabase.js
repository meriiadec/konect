import "server-only";
import { createClient } from "@supabase/supabase-js";

export function createAdminSupabaseClient() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;

  if (!url) {
    throw new Error("NEXT_PUBLIC_SUPABASE_URL est manquante dans Vercel.");
  }

  if (!key) {
    throw new Error("SUPABASE_SERVICE_ROLE_KEY est manquante dans Vercel. Ajoute la clé service_role de Supabase puis redéploie.");
  }

  return createClient(url, key, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
    },
  });
}
