// Pure business rules for review requests. No PocketBase globals, so this file runs
// both inside PocketBase (via require) and in Node for the unit tests in tests/.

const DAY_MS = 86400000;
const ASK_AGAIN_AFTER_DAYS = 90; // BR-02
const LINK_DAYS = 7;             // FR-09
const ISSUES = ["late", "price", "quality", "mess", "communication", "other"];
const BEST_TIMES = ["morning", "afternoon", "evening"];

function normaliseMobile(raw) {
  const s = String(raw || "").replace(/[\s().-]/g, "");
  return /^\+?[1-9]\d{9,14}$/.test(s) ? s : "";
}

function parseDate(s) {
  if (!s) return null;
  const ms = Date.parse(String(s).replace(" ", "T"));
  return isNaN(ms) ? null : ms;
}

// BR-02 and BR-05. Returns a reason string, or "" if the customer can be asked.
function skipReason(customer, nowMs) {
  if (customer.opted_out) return "opted_out";
  if (!normaliseMobile(customer.mobile)) return "invalid_mobile";
  const last = parseDate(customer.last_asked_at);
  if (last !== null && nowMs - last < ASK_AGAIN_AFTER_DAYS * DAY_MS) return "asked_recently";
  return "";
}

// BR-06. Local hour from a fixed UTC offset (no daylight saving). 0 to 24 = any time.
function inSendWindow(nowMs, startHour, endHour, utcOffsetMinutes) {
  if (startHour === 0 && endHour === 24) return true;
  const minutes = (((Math.floor(nowMs / 60000) + utcOffsetMinutes) % 1440) + 1440) % 1440;
  const hour = minutes / 60;
  return hour >= startHour && hour < endHour;
}

// Fills {placeholders}; unknown ones are left as they are so mistakes are visible.
function render(template, vars) {
  return String(template || "").replace(/\{(\w+)\}/g, (m, k) => (k in vars ? String(vars[k]) : m));
}

// Basic auth header for Twilio (the PocketBase JS engine has no btoa).
function base64(str) {
  const chars = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
  const bytes = unescape(encodeURIComponent(str));
  let out = "";
  for (let i = 0; i < bytes.length; i += 3) {
    const a = bytes.charCodeAt(i), b = bytes.charCodeAt(i + 1), c = bytes.charCodeAt(i + 2);
    const n = (a << 16) | ((b || 0) << 8) | (c || 0);
    out += chars[(n >> 18) & 63] + chars[(n >> 12) & 63] + (isNaN(b) ? "=" : chars[(n >> 6) & 63]) + (isNaN(c) ? "=" : chars[n & 63]);
  }
  return out;
}

// ----- rating flow -----
const routeFor = (rating) => (rating >= 4 ? "happy" : "recovery"); // BR-03
const validToken = (t) => /^[A-Za-z0-9]{32,64}$/.test(String(t || ""));

function isExpired(sentAt, nowMs) {
  const t = parseDate(sentAt);
  return t !== null && nowMs - t > LINK_DAYS * DAY_MS;
}

function cleanRating(v) {
  const n = Number(v);
  return Number.isInteger(n) && n >= 1 && n <= 5 ? n : 0;
}

function cleanFeedback(body) {
  body = body || {};
  const text = String(body.what_went_wrong || "").trim().slice(0, 2000);
  const issues = Array.isArray(body.issues) ? body.issues.filter((x, i, a) => ISSUES.includes(x) && a.indexOf(x) === i) : [];
  const best = BEST_TIMES.includes(body.best_time) ? body.best_time : "";
  return { what_went_wrong: text, issues, best_time: best, ok_to_call: body.ok_to_call === true };
}

// ----- dashboard numbers (FR-10) -----
// rows: [{status, sent_at, rated_at, rating, google_clicked}]. A request counts in a
// period by when its text was sent; "sent" includes rated and expired ones.
function periodStats(rows, fromMs, toMs) {
  const sent = rows.filter((r) => {
    const t = parseDate(r.sent_at);
    return ["sent", "rated", "expired"].includes(r.status) && t !== null && t > fromMs && t <= toMs;
  });
  const rated = sent.filter((r) => r.status === "rated" && r.rating >= 1);
  const happy = rated.filter((r) => r.rating >= 4);
  const sum = rated.reduce((a, r) => a + r.rating, 0);
  return {
    requests_sent: sent.length,
    ratings_received: rated.length,
    response_rate: sent.length ? rated.length / sent.length : null,
    avg_rating: rated.length ? sum / rated.length : null,
    happy: happy.length,
    low: rated.length - happy.length,
    google_clicks: rated.filter((r) => r.google_clicked).length,
    happy_google_clicks: happy.filter((r) => r.google_clicked).length,
  };
}

// feedback: [{status, ok_to_call}]
function computeStats(rows, feedback, nowMs, days) {
  const span = days * DAY_MS;
  const weeks = [];
  for (let i = 5; i >= 0; i--) {
    const to = nowMs - i * 7 * DAY_MS;
    const from = to - 7 * DAY_MS;
    const inWeek = rows.filter((r) => {
      const t = parseDate(r.rated_at);
      return r.status === "rated" && t !== null && t > from && t <= to;
    });
    weeks.push({ week_end: new Date(to).toISOString(), happy: inWeek.filter((r) => r.rating >= 4).length, low: inWeek.filter((r) => r.rating <= 3).length });
  }
  return {
    days,
    current: periodStats(rows, nowMs - span, nowMs),
    previous: periodStats(rows, nowMs - 2 * span, nowMs - span),
    weeks,
    open_feedback: feedback.filter((f) => f.status !== "resolved").length,
    needs_call: feedback.filter((f) => f.status === "new" && f.ok_to_call).length,
  };
}

module.exports = {
  DAY_MS, ASK_AGAIN_AFTER_DAYS, LINK_DAYS, ISSUES, BEST_TIMES,
  normaliseMobile, parseDate, skipReason, inSendWindow, render, base64,
  routeFor, validToken, isExpired, cleanRating, cleanFeedback, periodStats, computeStats,
};
