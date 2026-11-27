// End-to-end tests: starts a real PocketBase on a throwaway database (seed included),
// then runs the FRD acceptance criteria through the HTTP API. Run: npm run test:e2e
// Needs bin/pocketbase(.exe): run scripts/get-pocketbase.ps1 first.
const test = require("node:test");
const assert = require("node:assert/strict");
const { spawn, execFileSync } = require("node:child_process");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const crypto = require("node:crypto");

const ROOT = path.join(__dirname, "..");
const BIN = path.join(ROOT, "bin", process.platform === "win32" ? "pocketbase.exe" : "pocketbase");
const PORT = 8092;
const B = `http://127.0.0.1:${PORT}`;
const DIRS = ["--hooksDir", path.join(ROOT, "pb_hooks"), "--migrationsDir", path.join(ROOT, "pb_migrations")];

let server, dataDir, token;
const H = () => ({ Authorization: token, "Content-Type": "application/json" });

async function req(method, url, body, auth = true) {
  const res = await fetch(B + url, { method, headers: auth ? H() : { "Content-Type": "application/json" }, body: body === undefined ? undefined : JSON.stringify(body) });
  return { status: res.status, body: await res.json().catch(() => ({})) };
}
const list = async (col, filter = "", extra = "") =>
  (await req("GET", `/api/collections/${col}/records?perPage=500${filter ? "&filter=" + encodeURIComponent(filter) : ""}${extra}`)).body;
const setJob = (id, status) => req("PATCH", `/api/collections/jobs/records/${id}`, { status });
async function openJob(firstName) {
  const r = await list("jobs", `status != 'done' && customer.name ~ '${firstName}'`);
  assert.ok(r.items.length, `open job for ${firstName}`);
  return r.items[0].id;
}
async function requestFor(jobId) {
  const r = await list("review_requests", `job = '${jobId}'`);
  return r.items;
}
async function finish(firstName) {
  const id = await openJob(firstName);
  await setJob(id, "in_progress");
  assert.equal((await setJob(id, "done")).status, 200);
  return id;
}

test.before(async () => {
  assert.ok(fs.existsSync(BIN), "PocketBase binary missing: run scripts/get-pocketbase.ps1");
  dataDir = fs.mkdtempSync(path.join(os.tmpdir(), "pb-e2e-"));
  const email = "e2e@example.test";
  const password = crypto.randomBytes(18).toString("base64url");
  execFileSync(BIN, ["superuser", "upsert", email, password, "--dir", dataDir, ...DIRS], { stdio: "ignore" });
  server = spawn(BIN, ["serve", "--dir", dataDir, ...DIRS, "--publicDir", path.join(ROOT, "pb_public"), "--http", `127.0.0.1:${PORT}`],
    { stdio: "ignore", env: { ...process.env, MESSAGE_MODE: "demo" } });
  for (let i = 0; i < 50; i++) {
    try { if ((await fetch(B + "/api/health")).ok) break; } catch (_) {}
    await new Promise((r) => setTimeout(r, 200));
  }
  const auth = await req("POST", "/api/collections/_superusers/auth-with-password", { identity: email, password }, false);
  assert.equal(auth.status, 200);
  token = auth.body.token;
});

test.after(() => {
  if (server) server.kill();
  try { fs.rmSync(dataDir, { recursive: true, force: true }); } catch (_) {}
});

test("seed data loads (FR-16)", async () => {
  for (const [col, n] of [["customers", 20], ["jobs", 20], ["review_requests", 14], ["feedback", 3], ["settings", 1]]) {
    assert.equal((await list(col)).totalItems, n, col);
  }
});

test("collections are closed to the public", async () => {
  for (const col of ["customers", "jobs", "review_requests", "feedback", "messages", "settings"]) {
    assert.notEqual((await req("GET", `/api/collections/${col}/records`, undefined, false)).status, 200, col);
  }
  assert.equal((await req("GET", "/api/board/stats", undefined, false)).status, 401);
});

test("AC-01 + AC-02: job done creates one request and one text, only once", async () => {
  const id = await finish("Ella");
  let rr = await requestFor(id);
  assert.equal(rr.length, 1);
  assert.equal(rr[0].status, "sent");
  const msgs = (await list("messages", `review_request = '${rr[0].id}'`)).items;
  assert.equal(msgs.length, 1);
  assert.match(msgs[0].body, /^Hi Ella, .*r\.html\?t=[A-Za-z0-9]{40}/);
  await setJob(id, "in_progress");
  await setJob(id, "done");
  rr = await requestFor(id);
  assert.equal(rr.length, 1);
  assert.equal((await list("messages", `review_request = '${rr[0].id}'`)).totalItems, 1);
});

test("AC-06 + BR-05: opted-out and invalid numbers are skipped and logged", async () => {
  for (const [name, reason] of [["Marcus", "opted_out"], ["Ivy", "invalid_mobile"]]) {
    const rr = await requestFor(await finish(name));
    assert.equal(rr[0].status, "skipped");
    assert.equal(rr[0].skip_reason, reason);
    const m = (await list("messages", `review_request = '${rr[0].id}'`)).items;
    assert.deepEqual([m[0].status, m[0].error], ["skipped", reason]);
  }
});

test("AC-03: 5 stars → Google path, click recorded; AC-05: second rating refused", async () => {
  const [rr] = await requestFor(await finish("Chloe"));
  const t = rr.token;
  const view = await req("GET", `/api/rate/${t}`, undefined, false);
  assert.equal(view.status, 200);
  assert.equal(view.body.state, "open");
  assert.ok(!JSON.stringify(view.body).includes(t), "token must not be echoed");
  assert.ok(!JSON.stringify(view.body).includes("+1313555012"), "customer phone must not be exposed");
  const rated = await req("POST", `/api/rate/${t}`, { rating: 5 }, false);
  assert.deepEqual([rated.status, rated.body.path], [200, "happy"]);
  assert.equal((await req("POST", `/api/rate/${t}/google`, {}, false)).status, 200);
  const [after] = await requestFor(rr.job);
  assert.deepEqual([after.status, after.rating, after.google_clicked], ["rated", 5, true]);
  assert.equal((await req("POST", `/api/rate/${t}`, { rating: 1 }, false)).status, 409);
  assert.equal((await requestFor(rr.job))[0].rating, 5);
});

test("AC-04: 2 stars → private feedback + manager alert; form accepted once", async () => {
  const [rr] = await requestFor(await finish("Leo"));
  const t = rr.token;
  assert.equal((await req("POST", `/api/rate/${t}`, { rating: 2.5 }, false)).status, 400);
  const rated = await req("POST", `/api/rate/${t}`, { rating: 2 }, false);
  assert.deepEqual([rated.status, rated.body.path], [200, "recovery"]);
  const alerts = (await list("messages", `review_request = '${rr.id}' && purpose = 'alert'`)).items;
  assert.equal(alerts.length, 1);
  assert.match(alerts[0].body, /Low rating: 2\/5 from Leo Brooks/);
  assert.equal((await req("POST", `/api/rate/${t}/feedback`, {}, false)).status, 400);
  assert.equal((await req("POST", `/api/rate/${t}/feedback`, { issues: ["late"], what_went_wrong: "Late", ok_to_call: true, best_time: "evening" }, false)).status, 200);
  const fb = (await list("feedback", `review_request = '${rr.id}'`)).items[0];
  assert.deepEqual([fb.status, fb.issues, fb.what_went_wrong, fb.best_time], ["new", ["late"], "Late", "evening"]);
  assert.equal((await req("POST", `/api/rate/${t}/feedback`, { what_went_wrong: "again" }, false)).status, 409);
});

test("AC-05: expired and unknown links", async () => {
  const old = (await list("review_requests", "status = 'sent'", "&sort=sent_at")).items[0]; // seeded 38 days ago
  assert.equal((await req("GET", `/api/rate/${old.token}`, undefined, false)).body.state, "expired");
  assert.equal((await req("POST", `/api/rate/${old.token}`, { rating: 5 }, false)).status, 410);
  assert.equal((await req("GET", `/api/rate/${"a".repeat(40)}`, undefined, false)).status, 404);
  const skipped = (await list("review_requests", "status = 'skipped'")).items[0];
  assert.equal((await req("GET", `/api/rate/${skipped.token}`, undefined, false)).status, 404);
});

test("AC-07: dashboard numbers match a manual count", async () => {
  const rows = (await list("review_requests")).items;
  const now = Date.now();
  const stats = (await req("GET", "/api/board/stats?days=30")).body;
  const ts = (s) => (s ? Date.parse(s.replace(" ", "T")) : null);
  const sent = rows.filter((r) => ["sent", "rated", "expired"].includes(r.status) && ts(r.sent_at) > now - 30 * 864e5);
  const rated = sent.filter((r) => r.status === "rated");
  assert.equal(stats.current.requests_sent, sent.length);
  assert.equal(stats.current.ratings_received, rated.length);
  assert.equal(stats.current.google_clicks, rated.filter((r) => r.google_clicked).length);
  assert.ok(Math.abs(stats.current.avg_rating - rated.reduce((a, r) => a + r.rating, 0) / rated.length) < 1e-9);
  const fb = (await list("feedback")).items;
  assert.equal(stats.open_feedback, fb.filter((f) => f.status !== "resolved").length);
});

test("public rating route is rate limited (20 per minute per IP)", async () => {
  const codes = [];
  for (let i = 0; i < 30; i++) codes.push((await req("GET", `/api/rate/${"b".repeat(40)}`, undefined, false)).status);
  assert.ok(codes.includes(429), "expected a 429 within 30 requests");
  assert.equal((await req("GET", "/api/board/stats?days=7")).status, 200, "signed-in admin not blocked");
});
