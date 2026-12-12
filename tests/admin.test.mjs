import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import { test } from "node:test";
import { NextRequest } from "next/server.js";
import { COOKIE_NAME, createAdminSessionValue, verifyAdminSessionValue } from "../lib/adminAuth.js";

const hooks = registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier === "next/server") return nextResolve("next/server.js", context);
    if (specifier === "server-only") {
      return nextResolve("next/dist/compiled/server-only/empty.js", context);
    }
    if (specifier.startsWith("../") && specifier.includes("/lib/") && !/\.m?js$/.test(specifier)) {
      return nextResolve(specifier + ".js", context);
    }
    return nextResolve(specifier, context);
  },
});
const { GET } = await import("../app/api/admin/session/route.js");
const { PATCH } = await import("../app/api/admin/products/[id]/route.js");
hooks.deregister();

process.env.ADMIN_SESSION_SECRET = "test-secret";
process.env.NEXT_PUBLIC_SUPABASE_URL = "https://test.supabase.co";
process.env.SUPABASE_SERVICE_ROLE_KEY = "test-key";

function sessionRequest(cookie, query = "") {
  return new NextRequest(`http://localhost/api/admin/session${query}`, {
    headers: cookie ? { Cookie: `${COOKIE_NAME}=${cookie}` } : {},
  });
}

function updateProduct(cookie, statut = "published") {
  const request = new NextRequest("http://localhost/api/admin/products/1", {
    method: "PATCH",
    headers: cookie ? { Cookie: `${COOKIE_NAME}=${cookie}` } : {},
    body: JSON.stringify({ statut }),
  });
  return PATCH(request, { params: Promise.resolve({ id: "1" }) });
}

test("missing and malformed cookies return 401 from both admin routes", async (t) => {
  t.mock.method(globalThis, "fetch", async () => Response.json([]));
  const valid = createAdminSessionValue();
  for (const [name, cookie] of [
    ["missing", undefined],
    ["short signature", "payload.short"],
    ["wrong signature", `${valid.split(".")[0]}.${"x".repeat(43)}`],
    ["extra segment", `${valid}.extra`],
  ]) {
    await t.test(`GET: ${name}`, async () => {
      assert.equal((await GET(sessionRequest(cookie))).status, 401);
    });
    await t.test(`PATCH: ${name}`, async () => {
      assert.equal((await updateProduct(cookie)).status, 401);
    });
  }
  assert.equal(verifyAdminSessionValue(valid), true);
});

test("valid sessions return empty dashboard data and can update a product", async (t) => {
  const produit = { id: 1, statut: "published" };
  t.mock.method(globalThis, "fetch", async (_url, init) => {
    assert.equal(new Headers(init.headers).get("apikey"), "test-key");
    if (init.method === "HEAD") {
      return new Response(null, { headers: { "content-range": "*/0" } });
    }
    if (init.method === "GET") {
      return Response.json([], { headers: { "content-range": "*/0" } });
    }
    return Response.json(init.method === "PATCH" ? produit : []);
  });
  const cookie = createAdminSessionValue();

  const session = await GET(sessionRequest(cookie));
  assert.equal(session.status, 200);
  assert.deepEqual(await session.json(), {
    authenticated: true,
    counts: { commercants: 0, operateurs: 0, produits: 0, pending: 0 },
  });
  const page = await GET(sessionRequest(cookie, "?tab=produits"));
  assert.equal(page.status, 200);
  assert.deepEqual(await page.json(), {
    authenticated: true,
    rows: [],
    count: 0,
  });

  const updated = await updateProduct(cookie);
  assert.equal(updated.status, 200);
  assert.deepEqual(await updated.json(), { produit });
  assert.equal((await updateProduct(cookie, "unknown")).status, 400);
});

test("Supabase failures return 500 without marking the session unauthenticated", async (t) => {
  const cookie = createAdminSessionValue();
  t.mock.method(globalThis, "fetch", async () => Response.json(
    { message: "Backend unavailable" },
    { status: 503 },
  ));

  const session = await GET(sessionRequest(cookie));
  assert.equal(session.status, 500);
  assert.deepEqual(await session.json(), {
    authenticated: true,
    message: "Backend unavailable",
  });

  const update = await updateProduct(cookie);
  assert.equal(update.status, 500);
  assert.deepEqual(await update.json(), { message: "Backend unavailable" });
});

test("both routes report a missing server key without falling back to the public key", async () => {
  const cookie = createAdminSessionValue();
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  delete process.env.SUPABASE_SERVICE_ROLE_KEY;
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = "public-test-key";
  try {
    const session = await GET(sessionRequest(cookie));
    assert.equal(session.status, 500);
    assert.equal((await session.json()).authenticated, true);
    const update = await updateProduct(cookie);
    assert.equal(update.status, 500);
    assert.match((await update.json()).message, /SUPABASE_SERVICE_ROLE_KEY/);
  } finally {
    process.env.SUPABASE_SERVICE_ROLE_KEY = key;
    if (anonKey === undefined) delete process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
    else process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = anonKey;
  }
});
