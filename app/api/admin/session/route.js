import { NextResponse } from "next/server";
import { COOKIE_NAME, verifyAdminSessionValue } from "../../../../lib/adminAuth";
import { isAdminTab, selectAdminCounts, selectAdminPage } from "../../../../lib/adminData.mjs";
import { createAdminSupabaseClient } from "../../../../lib/adminSupabase";
import { PAGE_SIZE } from "../../../../lib/pagination.mjs";

export const runtime = "nodejs";

export async function GET(request) {
  const session = request.cookies.get(COOKIE_NAME)?.value;

  if (!verifyAdminSessionValue(session)) {
    return NextResponse.json({ authenticated: false }, { status: 401 });
  }

  const tab = request.nextUrl.searchParams.get("tab");
  const pageParam = request.nextUrl.searchParams.get("page");
  const page = Number(pageParam ?? "1");

  if ((tab !== null && !isAdminTab(tab)) ||
    (pageParam !== null && (tab === null || !/^\d+$/.test(pageParam))) ||
    !Number.isSafeInteger(page * PAGE_SIZE) || page < 1) {
    return NextResponse.json(
      { authenticated: true, message: "Onglet ou page invalide." },
      { status: 400 },
    );
  }

  try {
    const supabase = createAdminSupabaseClient();
    if (tab === null) {
      const counts = await selectAdminCounts(supabase);
      return NextResponse.json({ authenticated: true, counts });
    }

    const { data, count, error } = await selectAdminPage(supabase, tab, page);
    if (error?.code === "PGRST103") {
      return NextResponse.json(
        { authenticated: true, message: "Cette page n’est plus disponible." },
        { status: 416 },
      );
    }
    if (error || count === null) {
      throw new Error(error?.message || "Impossible de calculer le total de cet onglet.");
    }

    return NextResponse.json({ authenticated: true, rows: data, count });
  } catch (error) {
    return NextResponse.json(
      { authenticated: true, message: error?.message || "Impossible de charger les données." },
      { status: 500 },
    );
  }
}
