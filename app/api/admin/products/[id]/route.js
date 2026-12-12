import { NextResponse } from "next/server";
import { COOKIE_NAME, verifyAdminSessionValue } from "../../../../../lib/adminAuth";
import { createAdminSupabaseClient } from "../../../../../lib/adminSupabase";

export const runtime = "nodejs";

const statutsAutorises = new Set(["pending", "published", "rejected"]);

export async function PATCH(request, { params }) {
  const session = request.cookies.get(COOKIE_NAME)?.value;

  if (!verifyAdminSessionValue(session)) {
    return NextResponse.json({ message: "Non autorisé." }, { status: 401 });
  }

  const { id } = await params;
  const { statut } = await request.json();

  if (!statutsAutorises.has(statut)) {
    return NextResponse.json({ message: "Statut invalide." }, { status: 400 });
  }

  try {
    const supabase = createAdminSupabaseClient();
    const { data, error } = await supabase
      .from("produits")
      .update({ statut })
      .eq("id", id)
      .select("*")
      .single();

    if (error) throw error;

    return NextResponse.json({ produit: data });
  } catch (error) {
    return NextResponse.json(
      { message: error?.message || "Impossible de modifier le produit." },
      { status: 500 },
    );
  }
}
