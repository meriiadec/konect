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
    if (specifier.startsWith("../") && specifier.includes("/lib/") && !specifier.endsWith(".js")) {
      return nextResolve(specifier + ".js", context);
    }
    return nextResolve(specifier, context);
  },
});
const { GET } = await import("../app/api/admin/session/route.js");
const { PATCH } = await import("../app/api/admin/products/[id]/route.js");
const { POST } = await import("../app/api/admin-login/route.js");
hooks.deregister();

process.env.ADMIN_SESSION_SECRET = "test-secret";
const testSecret = process.env.ADMIN_SESSION_SECRET;
const testPassword = "test-password";
process.env.ADMIN_PASSWORD = testPassword;
delete process.env.VERCEL;
process.env.NEXT_PUBLIC_SUPABASE_URL = "https://test.supabase.co";
process.env.SUPABASE_SERVICE_ROLE_KEY = "test-key";

function sessionRequest(cookie) {
  return new NextRequest("http://localhost/api/admin/session", {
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

function login(password, headers = {}) {
  return POST(new NextRequest("http://localhost/api/admin-login", {
    method: "POST",
    headers: { "Content-Type": "application/json", ...headers },
    body: JSON.stringify({ password }),
  }));
}

for (const [name, invalidSecret] of [
  ["missing", undefined],
  ["equal to the admin password", testPassword],
]) {
  test(`login returns a configuration error when the session secret is ${name}`, async () => {
    if (invalidSecret === undefined) delete process.env.ADMIN_SESSION_SECRET;
    else process.env.ADMIN_SESSION_SECRET = invalidSecret;

    try {
      const response = await login(testPassword);
      assert.equal(response.status, 500);
      assert.match((await response.json()).message, /ADMIN_SESSION_SECRET/);
      assert.equal(response.cookies.get(COOKIE_NAME), undefined);
    } finally {
      process.env.ADMIN_SESSION_SECRET = testSecret;
    }
  });

  test(`session signing fails and password-signed sessions are rejected when the secret is ${name}`, () => {
    process.env.ADMIN_PASSWORD = "different-test-password";
    process.env.ADMIN_SESSION_SECRET = testPassword;
    try {
      const cookie = createAdminSessionValue();
      process.env.ADMIN_PASSWORD = testPassword;
      if (invalidSecret === undefined) delete process.env.ADMIN_SESSION_SECRET;
      else process.env.ADMIN_SESSION_SECRET = invalidSecret;

      assert.throws(() => createAdminSessionValue(), /ADMIN_SESSION_SECRET/);
      assert.equal(verifyAdminSessionValue(cookie), false);
    } finally {
      process.env.ADMIN_PASSWORD = testPassword;
      process.env.ADMIN_SESSION_SECRET = testSecret;
    }
  });
}

test("login throttles repeated failures until the window expires", async (t) => {
  const windowMs = 15 * 60 * 1000;
  let now = Date.now();
  t.mock.method(Date, "now", () => now);

  for (let attempt = 1; attempt <= 5; attempt++) {
    const response = await login("incorrect", { "x-forwarded-for": `192.0.2.${attempt}` });
    assert.equal(response.status, 401);
    assert.equal(response.cookies.get(COOKIE_NAME), undefined);
  }

  const blocked = await login(testPassword, { "x-vercel-forwarded-for": "192.0.2.6" });
  assert.equal(blocked.status, 429);
  assert.equal(blocked.headers.get("Retry-After"), "900");
  assert.equal(blocked.cookies.get(COOKIE_NAME), undefined);

  now += windowMs;
  const allowed = await login(testPassword);
  assert.equal(allowed.status, 200);
  assert.equal(verifyAdminSessionValue(allowed.cookies.get(COOKIE_NAME)?.value), true);
});

test("login separates Vercel IPs and clears failures after a successful login", async () => {
  process.env.VERCEL = "1";
  const first = { "x-vercel-forwarded-for": "192.0.2.1" };
  const second = { "x-vercel-forwarded-for": "192.0.2.2" };
  try {
    for (let attempt = 0; attempt < 4; attempt++) {
      assert.equal((await login("incorrect", first)).status, 401);
    }
    assert.equal((await login(testPassword, first)).status, 200);

    for (let attempt = 0; attempt < 5; attempt++) {
      assert.equal((await login("incorrect", first)).status, 401);
    }
    assert.equal((await login("incorrect", first)).status, 429);
    assert.equal((await login(testPassword, second)).status, 200);
  } finally {
    delete process.env.VERCEL;
  }
});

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
    return Response.json(init.method === "PATCH" ? produit : []);
  });
  const cookie = createAdminSessionValue();

  const session = await GET(sessionRequest(cookie));
  assert.equal(session.status, 200);
  assert.deepEqual(await session.json(), {
    authenticated: true,
    commercants: [],
    operateurs: [],
    produits: [],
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
