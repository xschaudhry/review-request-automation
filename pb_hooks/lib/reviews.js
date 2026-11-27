/// <reference path="../../pb_data/types.d.ts" />
// PocketBase-bound logic: reads and writes records, sends messages.
// The pure rules live in rules.js (unit tested in Node); this file wires them to the data.
// Loaded with require() from the *.pb.js hook files.

const R = require(`${__hooks}/lib/rules.js`);
const { DAY_MS, normaliseMobile, skipReason, inSendWindow, render, base64, routeFor, validToken, isExpired, cleanRating, cleanFeedback, computeStats } = R;

const nowIso = (ms) => new Date(ms === undefined ? Date.now() : ms).toISOString();
const fail = (code, message) => ({ code, body: { message } });

// ---------- settings, config, message log ----------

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
  if (!data.sent_at) r.set("sent_at", nowIso());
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
        headers: { "Authorization": "Basic " + base64(`${sid}:${token}`), "Content-Type": "application/x-www-form-urlencoded" },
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

// ---------- M2: job done → request → text ----------

// FR-02 + BR-01/02/05: called when a job changes to "done".
function onJobDone(app, job) {
  const now = Date.now();
  if (!job.getString("done_at")) {
    job.set("done_at", nowIso(now));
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
  rr.set("send_at", nowIso(now + delay * 60000));
  app.save(rr);
  // Marked at queue time so a second job within the delay can't queue a second ask (BR-02).
  customer.set("last_asked_at", nowIso(now));
  app.save(customer);

  if (delay === 0) sendDue(app);
  return rr;
}

// Claims one queued request so the cron and an immediate send can't both text it.
function claim(app, id) {
  let ok = false;
  app.runInTransaction((tx) => {
    const fresh = tx.findRecordById("review_requests", id);
    if (fresh.getString("status") !== "queued") return;
    fresh.set("status", "sent");
    fresh.set("sent_at", nowIso());
    tx.save(fresh);
    ok = true;
  });
  return ok;
}

// FR-03: send every queued request whose time has come, inside the send window.
function sendDue(app) {
  const settings = getSettings(app);
  if (!inSendWindow(Date.now(), settings.getInt("send_start_hour"), settings.getInt("send_end_hour"), settings.getInt("utc_offset_minutes"))) return 0;

  const due = app.findRecordsByFilter("review_requests", "status = 'queued' && send_at <= @now", "send_at", 50, 0);
  let sent = 0;
  for (const queued of due) {
    if (!claim(app, queued.id)) continue;
    const rr = app.findRecordById("review_requests", queued.id);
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
    if (msg.getString("status") === "failed") {
      // Already retried once in sendSms. Stop here, and don't count it as an ask (BR-02):
      // the previous value was empty or over 90 days old, so clearing it changes nothing else.
      rr.set("status", "skipped");
      rr.set("skip_reason", "send_failed");
      rr.set("sent_at", "");
      app.save(rr);
      customer.set("last_asked_at", "");
      app.save(customer);
    } else sent++;
  }
  return sent;
}

// ---------- M3: rating flow (FR-05 to FR-09) ----------

function findRequest(app, token) {
  if (!validToken(token)) return null;
  try { return app.findFirstRecordByData("review_requests", "token", token); } catch (_) { return null; }
}

function findFeedback(app, rr) {
  try { return app.findFirstRecordByData("feedback", "review_request", rr.id); } catch (_) { return null; }
}

// What the rating page needs. Never returns the token, customer contact details or ids.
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
    rr.set("rated_at", nowIso());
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
    const body = render(s.getString("tpl_alert"), Object.assign({ dashboard_link: `${baseUrl()}/feedback.html` }, alert));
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

function boardStats(app, days) {
  const nowMs = Date.now();
  const from = nowIso(nowMs - Math.max(2 * days, 42) * DAY_MS).replace("T", " ");
  const rows = app.findRecordsByFilter("review_requests", "sent_at >= {:from} || rated_at >= {:from}", "", 100000, 0, { from })
    .map((r) => ({
      status: r.getString("status"), sent_at: r.getString("sent_at"), rated_at: r.getString("rated_at"),
      rating: r.getInt("rating"), google_clicked: r.getBool("google_clicked"),
    }));
  const feedback = app.findRecordsByFilter("feedback", "status != 'resolved'", "", 100000, 0)
    .map((f) => ({ status: f.getString("status"), ok_to_call: f.getBool("ok_to_call") }));
  return computeStats(rows, feedback, nowMs, days);
}

module.exports = Object.assign({}, R, {
  getSettings, sendSms, onJobDone, sendDue, rateView, submitRating, submitFeedback, googleClick, boardStats,
});
