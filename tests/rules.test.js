// Unit tests for the pure business rules (pb_hooks/lib/rules.js). Run: npm test
const test = require("node:test");
const assert = require("node:assert/strict");
const R = require("../pb_hooks/lib/rules.js");

const NOW = Date.parse("2026-11-27T15:00:00Z");
const DAY = R.DAY_MS;
const iso = (ms) => new Date(ms).toISOString();

test("normaliseMobile accepts real formats and rejects junk", () => {
  assert.equal(R.normaliseMobile("+1 (313) 555-0110"), "+13135550110");
  assert.equal(R.normaliseMobile("313.555.0110"), "3135550110");
  assert.equal(R.normaliseMobile("12345"), "");
  assert.equal(R.normaliseMobile(""), "");
  assert.equal(R.normaliseMobile(null), "");
  assert.equal(R.normaliseMobile("+1313555O110"), ""); // letter O
});

test("skipReason: opted out, invalid number, asked recently (BR-02, BR-05)", () => {
  const ok = { opted_out: false, mobile: "+13135550110", last_asked_at: "" };
  assert.equal(R.skipReason(ok, NOW), "");
  assert.equal(R.skipReason({ ...ok, opted_out: true }, NOW), "opted_out");
  assert.equal(R.skipReason({ ...ok, mobile: "12345" }, NOW), "invalid_mobile");
  assert.equal(R.skipReason({ ...ok, last_asked_at: iso(NOW - 89 * DAY) }, NOW), "asked_recently");
  assert.equal(R.skipReason({ ...ok, last_asked_at: iso(NOW - 91 * DAY) }, NOW), "");
  // PocketBase stores dates with a space instead of "T"
  assert.equal(R.skipReason({ ...ok, last_asked_at: "2026-11-20 10:00:00.000Z" }, NOW), "asked_recently");
});

test("opted-out wins over every other reason", () => {
  assert.equal(R.skipReason({ opted_out: true, mobile: "bad", last_asked_at: iso(NOW) }, NOW), "opted_out");
});

test("inSendWindow respects local hours from a UTC offset (BR-06)", () => {
  // 15:00 UTC = 10:00 US Eastern (-300)
  assert.equal(R.inSendWindow(NOW, 9, 20, -300), true);
  assert.equal(R.inSendWindow(NOW, 11, 20, -300), false);
  // 02:00 UTC = 21:00 Eastern the day before: outside 9 to 20
  assert.equal(R.inSendWindow(Date.parse("2026-11-28T02:00:00Z"), 9, 20, -300), false);
  // window end is exclusive
  assert.equal(R.inSendWindow(Date.parse("2026-11-28T01:00:00Z"), 9, 20, -300), false); // 20:00 local
  assert.equal(R.inSendWindow(Date.parse("2026-11-28T00:59:00Z"), 9, 20, -300), true);  // 19:59 local
  // 0 to 24 always sends
  assert.equal(R.inSendWindow(Date.parse("2026-11-28T08:00:00Z"), 0, 24, -300), true);
});

test("render fills placeholders and leaves unknown ones visible", () => {
  assert.equal(R.render("Hi {first_name}, rate {tech_name}: {link}", { first_name: "Maria", tech_name: "Dev", link: "L" }), "Hi Maria, rate Dev: L");
  assert.equal(R.render("Hi {nope}", {}), "Hi {nope}");
  assert.equal(R.render(null, {}), "");
});

test("base64 matches Node's encoder (Twilio auth header)", () => {
  for (const s of ["", "a", "ab", "abc", "ACxxxx:token-123", "naïve ✓"]) {
    assert.equal(R.base64(s), Buffer.from(s, "utf8").toString("base64"), s);
  }
});

test("routeFor: 4–5 happy, 1–3 recovery (BR-03)", () => {
  assert.deepEqual([1, 2, 3, 4, 5].map(R.routeFor), ["recovery", "recovery", "recovery", "happy", "happy"]);
});

test("cleanRating only accepts whole numbers 1 to 5", () => {
  assert.equal(R.cleanRating(5), 5);
  assert.equal(R.cleanRating("3"), 3);
  for (const bad of [0, 6, 2.5, "abc", null, undefined, -1, "", [], {}]) assert.equal(R.cleanRating(bad), 0, String(bad));
});

test("validToken: 32 to 64 letters and digits only", () => {
  assert.equal(R.validToken("a".repeat(40)), true);
  assert.equal(R.validToken("a".repeat(31)), false);
  assert.equal(R.validToken("a".repeat(65)), false);
  assert.equal(R.validToken("a".repeat(39) + "'"), false);
  assert.equal(R.validToken(""), false);
});

test("isExpired after 7 days (FR-09)", () => {
  assert.equal(R.isExpired(iso(NOW - 6 * DAY), NOW), false);
  assert.equal(R.isExpired(iso(NOW - 7 * DAY - 1000), NOW), true);
  assert.equal(R.isExpired("", NOW), false);
});

test("cleanFeedback drops unknown chips, duplicates and bad values", () => {
  const f = R.cleanFeedback({ issues: ["late", "late", "hack", "mess"], what_went_wrong: "  Late  ", best_time: "midnight", ok_to_call: "yes" });
  assert.deepEqual(f, { what_went_wrong: "Late", issues: ["late", "mess"], best_time: "", ok_to_call: false });
  assert.equal(R.cleanFeedback({ what_went_wrong: "x".repeat(3000) }).what_went_wrong.length, 2000);
  assert.deepEqual(R.cleanFeedback(null), { what_went_wrong: "", issues: [], best_time: "", ok_to_call: false });
});

test("periodStats counts by send time and ignores skipped/queued", () => {
  const rows = [
    { status: "rated", sent_at: iso(NOW - 1 * DAY), rated_at: iso(NOW - 1 * DAY), rating: 5, google_clicked: true },
    { status: "rated", sent_at: iso(NOW - 2 * DAY), rated_at: iso(NOW - 2 * DAY), rating: 2, google_clicked: false },
    { status: "sent", sent_at: iso(NOW - 3 * DAY), rated_at: "", rating: 0, google_clicked: false },
    { status: "expired", sent_at: iso(NOW - 6 * DAY), rated_at: "", rating: 0, google_clicked: false },
    { status: "skipped", sent_at: "", rated_at: "", rating: 0, google_clicked: false },
    { status: "queued", sent_at: "", rated_at: "", rating: 0, google_clicked: false },
    { status: "rated", sent_at: iso(NOW - 10 * DAY), rated_at: iso(NOW - 10 * DAY), rating: 4, google_clicked: false }, // outside 7 days
  ];
  const s = R.periodStats(rows, NOW - 7 * DAY, NOW);
  assert.equal(s.requests_sent, 4);
  assert.equal(s.ratings_received, 2);
  assert.equal(s.response_rate, 0.5);
  assert.equal(s.avg_rating, 3.5);
  assert.equal(s.happy, 1);
  assert.equal(s.low, 1);
  assert.equal(s.google_clicks, 1);
  assert.equal(s.happy_google_clicks, 1);
});

test("periodStats with no data returns nulls, not NaN", () => {
  const s = R.periodStats([], NOW - 7 * DAY, NOW);
  assert.equal(s.requests_sent, 0);
  assert.equal(s.response_rate, null);
  assert.equal(s.avg_rating, null);
});

test("computeStats: previous period, 6 weekly buckets, feedback counts", () => {
  const rows = [
    { status: "rated", sent_at: iso(NOW - 2 * DAY), rated_at: iso(NOW - 2 * DAY), rating: 5, google_clicked: true },
    { status: "rated", sent_at: iso(NOW - 9 * DAY), rated_at: iso(NOW - 9 * DAY), rating: 1, google_clicked: false },
    { status: "rated", sent_at: iso(NOW - 50 * DAY), rated_at: iso(NOW - 50 * DAY), rating: 4, google_clicked: false }, // older than 6 weeks
  ];
  const feedback = [{ status: "new", ok_to_call: true }, { status: "new", ok_to_call: false }, { status: "contacted", ok_to_call: true }, { status: "resolved", ok_to_call: true }];
  const s = R.computeStats(rows, feedback, NOW, 7);
  assert.equal(s.current.requests_sent, 1);
  assert.equal(s.previous.requests_sent, 1);
  assert.equal(s.weeks.length, 6);
  assert.deepEqual(s.weeks[5], { week_end: iso(NOW), happy: 1, low: 0 });
  assert.deepEqual([s.weeks[4].happy, s.weeks[4].low], [0, 1]);
  assert.equal(s.weeks.reduce((a, w) => a + w.happy + w.low, 0), 2);
  assert.equal(s.open_feedback, 3);
  assert.equal(s.needs_call, 1);
});
