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

module.exports = { normaliseMobile, parseDate, skipReason, inSendWindow, render, base64, onJobDone, sendDue, sendSms, getSettings };
