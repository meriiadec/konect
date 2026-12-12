import { NextResponse } from "next/server";
import { COOKIE_NAME, verifyAdminSessionValue } from "../../../../lib/adminAuth";
import { createAdminSupabaseClient } from "../../../../lib/adminSupabase";

export const runtime = "nodejs";

export async function GET(request) {
  const session = request.cookies.get(COOKIE_NAME)?.value;

  if (!verifyAdminSessionValue(session)) {
    return NextResponse.json({ authenticated: false }, { status: 401 });
  }

  try {
    const supabase = createAdminSupabaseClient();

    const [commercantsResult, operateursResult, produitsResult] = await Promise.all([
      supabase.from("commercants").select("*").order("created_at", { ascending: false }),
      supabase.from("operateurs").select("*").order("created_at", { ascending: false }),
      supabase.from("produits").select("*").order("created_at", { ascending: false }),
    ]);

    const error = commercantsResult.error || operateursResult.error || produitsResult.error;
    if (error) throw error;

    return NextResponse.json({
      authenticated: true,
      commercants: commercantsResult.data || [],
      operateurs: operateursResult.data || [],
      produits: produitsResult.data || [],
    });
  } catch (error) {
    return NextResponse.json(
      { authenticated: true, message: error?.message || "Impossible de charger les données." },
      { status: 500 },
    );
  }
}
