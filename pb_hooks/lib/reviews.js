/// <reference path="../../pb_data/types.d.ts" />
// Core logic for review requests. Loaded with require() from the *.pb.js hook files.
// Kept free of PocketBase globals where possible so the pure parts can be unit tested.

const DAY_MS = 86400000;
const ASK_AGAIN_AFTER_DAYS = 90; // BR-02

// ---------- pure helpers (tested in tests/) ----------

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

// BR-06. Local hour from a fixed UTC offset. end_hour 24 = until midnight.
function inSendWindow(nowMs, startHour, endHour, utcOffsetMinutes) {
  if (startHour === 0 && endHour === 24) return true;
  const minutes = (((Math.floor(nowMs / 60000) + utcOffsetMinutes) % 1440) + 1440) % 1440;
  const hour = minutes / 60;
  return hour >= startHour && hour < endHour;
}

function render(template, vars) {
  return String(template || "").replace(/\{(\w+)\}/g, (m, k) => (k in vars ? String(vars[k]) : m));
}

// ---------- PocketBase-bound parts ----------

function getSettings(app) {
  const list = app.findRecordsByFilter("settings", "", "created", 1, 0);
  if (!list.length) throw new Error("settings record missing");
  return list[0];
}

function baseUrl() {
  return ($os.getenv("APP_BASE_URL") || "http://127.0.0.1:8090").replace(/\/+$/, "");
}

function messageMode() {
  return $os.getenv("MESSAGE_MODE") === "live" ? "live" : "demo";
}

function logMessage(app, data) {
  const r = new Record(app.findCollectionByNameOrId("messages"));
  for (const k in data) r.set(k, data[k]);
  if (!data.sent_at) r.set("sent_at", new Date().toISOString());
  app.save(r);
  return r;
}

// FR-04: one adapter. demo = log only. live = Twilio SMS, retried once.
function sendSms(app, to, body, purpose, requestId) {
  const mode = messageMode();
  const base = { review_request: requestId || "", to, channel: "sms", body, purpose, mode };
  if (mode === "demo") return logMessage(app, Object.assign(base, { status: "logged" }));

  const sid = $os.getenv("TWILIO_ACCOUNT_SID");
  const token = $os.getenv("TWILIO_AUTH_TOKEN");
  const from = $os.getenv("TWILIO_FROM_NUMBER");
  let lastError = "";
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const res = $http.send({
        url: `https://api.twilio.com/2010-04-01/Accounts/${sid}/Messages.json`,
        method: "POST",
        headers: {
          "Authorization": "Basic " + base64(`${sid}:${token}`),
          "Content-Type": "application/x-www-form-urlencoded",
        },
        body: `To=${encodeURIComponent(to)}&From=${encodeURIComponent(from)}&Body=${encodeURIComponent(body)}`,
        timeout: 15,
      });
      if (res.statusCode >= 200 && res.statusCode < 300) return logMessage(app, Object.assign(base, { status: "sent" }));
      lastError = `Twilio HTTP ${res.statusCode}`;
    } catch (err) {
      lastError = String(err).slice(0, 300);
    }
  }
  return logMessage(app, Object.assign(base, { status: "failed", error: lastError }));
}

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

// FR-02 + BR-01/02/05: called when a job changes to "done".
function onJobDone(app, job) {
  const now = Date.now();
  if (!job.getString("done_at")) {
    job.set("done_at", new Date(now).toISOString());
    app.save(job);
  }

  // BR-01: one request per job (also enforced by a unique index)
  try {
    app.findFirstRecordByData("review_requests", "job", job.id);
    return null;
  } catch (_) { /* none yet */ }

  const customer = app.findRecordById("customers", job.getString("customer"));
  const settings = getSettings(app);
  const reason = skipReason({
    opted_out: customer.getBool("opted_out"),
    mobile: customer.getString("mobile"),
    last_asked_at: customer.getString("last_asked_at"),
  }, now);

  const rr = new Record(app.findCollectionByNameOrId("review_requests"));
  rr.set("job", job.id);
  rr.set("customer", customer.id);
  rr.set("token", $security.randomString(40));

  if (reason) {
    rr.set("status", "skipped");
    rr.set("skip_reason", reason);
    app.save(rr);
    logMessage(app, {
      review_request: rr.id, to: customer.getString("mobile"), channel: "sms", purpose: "request",
      mode: messageMode(), status: "skipped", error: reason, body: "",
    });
    return rr;
  }

  const delay = settings.getInt("delay_minutes");
  rr.set("status", "queued");
  rr.set("send_at", new Date(now + delay * 60000).toISOString());
  app.save(rr);
  customer.set("last_asked_at", new Date(now).toISOString());
  app.save(customer);

  if (delay === 0) sendDue(app);
  return rr;
}

// FR-03: send every queued request whose time has come, inside the send window.
function sendDue(app) {
  const settings = getSettings(app);
  if (!inSendWindow(Date.now(), settings.getInt("send_start_hour"), settings.getInt("send_end_hour"), settings.getInt("utc_offset_minutes"))) return 0;

  const due = app.findRecordsByFilter("review_requests", "status = 'queued' && send_at <= @now", "send_at", 50, 0);
  let sent = 0;
  for (const rr of due) {
    const customer = app.findRecordById("customers", rr.getString("customer"));
    const job = app.findRecordById("jobs", rr.getString("job"));
    const body = render(settings.getString("tpl_request"), {
      first_name: customer.getString("name").split(" ")[0],
      business_name: settings.getString("business_name"),
      tech_name: job.getString("tech_name") || "our tech",
      service: job.getString("service_type"),
      link: `${baseUrl()}/r.html?t=${rr.getString("token")}`,
    });
    const msg = sendSms(app, normaliseMobile(customer.getString("mobile")), body, "request", rr.id);
    if (msg.getString("status") !== "failed") {
      rr.set("status", "sent");
      rr.set("sent_at", new Date().toISOString());
      app.save(rr);
      sent++;
    }
  }
  return sent;
}

// ---------- M3: rating flow (FR-05 to FR-09) ----------

const LINK_DAYS = 7; // FR-09
const ISSUES = ["late", "price", "quality", "mess", "communication", "other"];
const BEST_TIMES = ["morning", "afternoon", "evening"];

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

const fail = (code, message) => ({ code, body: { message } });

function findRequest(app, token) {
  if (!validToken(token)) return null;
  try { return app.findFirstRecordByData("review_requests", "token", token); } catch (_) { return null; }
}

function findFeedback(app, rr) {
  try { return app.findFirstRecordByData("feedback", "review_request", rr.id); } catch (_) { return null; }
}

// What the rating page needs. Never returns the token, phone numbers or ids.
function viewFor(app, rr) {
  const status = rr.getString("status");
  let state;
  if (status === "rated") state = "rated";
  else if (status === "expired") state = "expired";
  else if (status === "sent") {
    state = "open";
    if (isExpired(rr.getString("sent_at"), Date.now())) {
      rr.set("status", "expired");
      app.save(rr);
      state = "expired";
    }
  } else return null; // queued or skipped: the customer never got a link

  const settings = getSettings(app);
  const job = app.findRecordById("jobs", rr.getString("job"));
  const customer = app.findRecordById("customers", rr.getString("customer"));
  const rating = rr.getInt("rating");
  const fb = state === "rated" && rating <= 3 ? findFeedback(app, rr) : null;
  return {
    state,
    business_name: settings.getString("business_name"),
    business_phone: settings.getString("business_phone"),
    first_name: customer.getString("name").split(" ")[0],
    service: job.getString("service_type"),
    tech_name: job.getString("tech_name"),
    done_at: job.getString("done_at"),
    rating: state === "rated" ? rating : 0,
    path: state === "rated" ? routeFor(rating) : "",
    google_review_url: state === "rated" ? settings.getString("google_review_url") : "",
    feedback_sent: !!(fb && (fb.getString("what_went_wrong") || fb.get("issues").length)),
  };
}

function rateView(app, token) {
  const rr = findRequest(app, token);
  const view = rr && viewFor(app, rr);
  return view ? { code: 200, body: view } : fail(404, "This link isn't valid.");
}

// FR-06 to FR-09. One rating per link, inside a transaction so two taps can't both count.
function submitRating(app, token, rawRating) {
  const rating = cleanRating(rawRating);
  if (!rating) return fail(400, "Rating must be a whole number from 1 to 5.");
  let result = null;
  let alert = null;
  app.runInTransaction((tx) => {
    const rr = findRequest(tx, token);
    const view = rr && viewFor(tx, rr);
    if (!view) { result = fail(404, "This link isn't valid."); return; }
    if (view.state === "rated") { result = { code: 409, body: Object.assign(view, { message: "Thanks, we already have your rating." }) }; return; }
    if (view.state === "expired") { result = { code: 410, body: Object.assign(view, { message: "This link has expired." }) }; return; }

    rr.set("rating", rating);
    rr.set("rated_at", new Date().toISOString());
    rr.set("status", "rated");
    tx.save(rr);

    if (routeFor(rating) === "recovery") {
      const fb = new Record(tx.findCollectionByNameOrId("feedback"));
      fb.set("review_request", rr.id);
      fb.set("status", "new");
      tx.save(fb);
      const job = tx.findRecordById("jobs", rr.getString("job"));
      const customer = tx.findRecordById("customers", rr.getString("customer"));
      alert = { rr: rr.id, rating, customer: customer.getString("name"), service: job.getString("service_type"), tech_name: job.getString("tech_name") || "unassigned" };
    }
    result = { code: 200, body: viewFor(tx, rr) };
  });

  // FR-08: alert the manager straight away (outside the transaction, since live mode calls Twilio).
  if (alert) {
    const s = getSettings(app);
    const body = render(s.getString("tpl_alert"), Object.assign({ dashboard_link: `${baseUrl()}/jobs.html` }, alert));
    sendSms(app, normaliseMobile(s.getString("manager_phone")), body, "alert", alert.rr);
  }
  return result;
}

// FR-07: the private form. Accepted once, only after a 1 to 3 rating.
function submitFeedback(app, token, rawBody) {
  const data = cleanFeedback(rawBody);
  if (!data.what_went_wrong && !data.issues.length) return fail(400, "Tell us what went wrong, or pick at least one option.");
  let result = null;
  app.runInTransaction((tx) => {
    const rr = findRequest(tx, token);
    const view = rr && viewFor(tx, rr);
    if (!view || view.state !== "rated" || view.path !== "recovery") { result = fail(404, "This link isn't valid."); return; }
    const fb = findFeedback(tx, rr);
    if (!fb) { result = fail(404, "This link isn't valid."); return; }
    if (view.feedback_sent) { result = fail(409, "Thanks, we already have your message."); return; }
    for (const k in data) fb.set(k, data[k]);
    tx.save(fb);
    result = { code: 200, body: viewFor(tx, rr) };
  });
  return result;
}

// FR-06 + BR-04: record a Google button click (shown on both paths), return where to go.
function googleClick(app, token) {
  const rr = findRequest(app, token);
  const view = rr && viewFor(app, rr);
  if (!view || view.state !== "rated") return fail(404, "This link isn't valid.");
  if (!view.google_review_url) return fail(404, "No review link set up yet.");
  if (!rr.getBool("google_clicked")) { rr.set("google_clicked", true); app.save(rr); }
  return { code: 200, body: { url: view.google_review_url } };
}

// ---------- M4: dashboard numbers (FR-10) ----------
// rows: [{status, sent_at, rated_at, rating, google_clicked}], feedback: [{status, ok_to_call}]
// A request counts in a period by when its text was sent. "Sent" includes rated and expired.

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

function boardStats(app, days) {
  const nowMs = Date.now();
  const from = new Date(nowMs - Math.max(2 * days, 42) * DAY_MS).toISOString().replace("T", " ");
  const rows = app.findRecordsByFilter("review_requests", "sent_at >= {:from} || rated_at >= {:from}", "", 100000, 0, { from })
    .map((r) => ({
      status: r.getString("status"), sent_at: r.getString("sent_at"), rated_at: r.getString("rated_at"),
      rating: r.getInt("rating"), google_clicked: r.getBool("google_clicked"),
    }));
  const feedback = app.findRecordsByFilter("feedback", "status != 'resolved'", "", 100000, 0)
    .map((f) => ({ status: f.getString("status"), ok_to_call: f.getBool("ok_to_call") }));
  return computeStats(rows, feedback, nowMs, days);
}

module.exports = {
  normaliseMobile, parseDate, skipReason, inSendWindow, render, base64, onJobDone, sendDue, sendSms, getSettings,
  routeFor, validToken, isExpired, cleanRating, cleanFeedback, rateView, submitRating, submitFeedback, googleClick,
  periodStats, computeStats, boardStats,
};
