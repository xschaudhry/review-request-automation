// Jobs board (screen S6). Talks to the PocketBase REST API as a signed-in superuser.
(() => {
  const KEY = "pc_admin_token";
  const $ = (s) => document.querySelector(s);
  let token = "";
  try { token = sessionStorage.getItem(KEY) || ""; } catch (_) {}
  let data = { jobs: [], requests: {}, messages: [] };

  const COLORS = ["#3056d3", "#12855a", "#c2410c", "#7c3aed", "#0e7490", "#b45309"];
  const colorFor = (s) => COLORS[[...String(s)].reduce((a, c) => a + c.charCodeAt(0), 0) % COLORS.length];
  const initials = (n) => String(n || "?").split(" ").map((p) => p[0]).join("").slice(0, 2).toUpperCase();
  const parse = (s) => (s ? new Date(String(s).replace(" ", "T")) : null);
  const ago = (d) => {
    if (!d) return "";
    const m = Math.round((Date.now() - d) / 60000);
    if (m < 1) return "just now"; if (m < 60) return m + " min ago";
    const h = Math.round(m / 60); if (h < 24) return h + "h ago";
    return Math.round(h / 24) + "d ago";
  };
  const when = (d) => d ? d.toLocaleString([], { weekday: "short", hour: "numeric", minute: "2-digit" }) : "";

  function el(tag, attrs, ...kids) {
    const e = document.createElement(tag);
    for (const k in attrs || {}) {
      if (k === "class") e.className = attrs[k];
      else if (k.startsWith("on")) e.addEventListener(k.slice(2), attrs[k]);
      else e.setAttribute(k, attrs[k]);
    }
    for (const kid of kids.flat()) if (kid != null && kid !== false) e.append(kid.nodeType ? kid : document.createTextNode(String(kid)));
    return e;
  }

  async function api(path, opts = {}) {
    const res = await fetch(path, {
      ...opts,
      headers: { "Content-Type": "application/json", ...(token ? { Authorization: token } : {}), ...(opts.headers || {}) },
    });
    if (res.status === 401 || res.status === 403) { signOut(); throw new Error("Please sign in again."); }
    const body = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(body.message || "Request failed (" + res.status + ")");
    return body;
  }

  function toast(msg) {
    const t = $("#toast"); t.textContent = msg; t.hidden = false;
    clearTimeout(toast.h); toast.h = setTimeout(() => (t.hidden = true), 3800);
  }

  // ---------- auth ----------
  function showLogin() { $("#app").hidden = true; $("#login").hidden = false; }
  function signOut() { token = ""; try { sessionStorage.removeItem(KEY); } catch (_) {} showLogin(); }
  $("#loginForm").addEventListener("submit", async (ev) => {
    ev.preventDefault();
    const f = new FormData(ev.target);
    $("#loginErr").textContent = "";
    try {
      const r = await api("/api/collections/_superusers/auth-with-password", {
        method: "POST", body: JSON.stringify({ identity: f.get("email"), password: f.get("password") }),
      });
      token = r.token;
      try { sessionStorage.setItem(KEY, token); } catch (_) {}
      ev.target.reset();
      start();
    } catch (e) { $("#loginErr").textContent = "Sign-in failed. Check the email and password."; }
  });
  $("#logout").addEventListener("click", signOut);

  // ---------- data ----------
  async function load() {
    const since = new Date(Date.now() - 14 * 86400000).toISOString().replace("T", " ");
    const [jobs, reqs, msgs, mode] = await Promise.all([
      api(`/api/collections/jobs/records?perPage=200&sort=scheduled_at&expand=customer&filter=${encodeURIComponent(`status != 'cancelled' && (status != 'done' || done_at >= '${since}')`)}`),
      api(`/api/collections/review_requests/records?perPage=500&fields=id,job,status,rating,skip_reason,sent_at,rated_at,google_clicked`),
      api(`/api/collections/messages/records?perPage=12&sort=-sent_at,-created&expand=review_request.customer`),
      api(`/api/board/mode`).catch(() => ({ mode: "demo" })),
    ]);
    data.jobs = jobs.items;
    data.requests = Object.fromEntries(reqs.items.map((r) => [r.job, r]));
    data.messages = msgs.items;
    data.allRequests = reqs.items;
    const badge = $("#modeBadge");
    badge.classList.toggle("live", mode.mode === "live");
    badge.lastChild.textContent = mode.mode === "live" ? "Live mode: texts are sent by SMS" : "Demo mode: texts are logged, not sent";
    render();
  }

  // ---------- render ----------
  function reviewPill(job) {
    const r = data.requests[job.id];
    if (!r) return null;
    const map = {
      queued: ["p-info", "Text queued"], sent: ["p-warn", "Waiting for rating"], expired: ["p-mute", "Link expired"],
      skipped: ["p-mute", "Skipped: " + String(r.skip_reason || "").replace("_", " ")],
    };
    if (r.status === "rated") {
      const n = r.rating;
      return el("span", { class: "pill " + (n >= 4 ? "p-good" : "p-bad") },
        el("span", { class: "stars" }, "★".repeat(n), el("s", {}, "★".repeat(5 - n))), " ", n >= 4 ? (r.google_clicked ? "Google" : "Happy") : "Private");
    }
    const [cls, txt] = map[r.status] || ["p-mute", r.status];
    return el("span", { class: "pill " + cls }, txt);
  }

  function card(job) {
    const c = (job.expand && job.expand.customer) || {};
    const d = parse(job.status === "done" ? job.done_at : job.scheduled_at);
    let action = null;
    if (job.status === "scheduled") action = el("button", { class: "act soft", onclick: (e) => move(job, "in_progress", e.target) }, "Start job");
    if (job.status === "in_progress") action = el("button", { class: "act", onclick: (e) => move(job, "done", e.target) }, "Mark done");
    return el("article", { class: "card" },
      el("div", { class: "top" },
        el("div", {}, el("div", { class: "who" }, c.name || "Unknown"), el("div", { class: "svc" }, job.service_type)),
        job.status === "done" ? reviewPill(job) : null),
      el("div", { class: "meta" },
        el("span", { class: "tech" }, el("span", { class: "av", style: "background:" + colorFor(job.tech_name) }, initials(job.tech_name)), job.tech_name || "Unassigned"),
        el("span", {}, job.status === "done" ? "Done " + ago(d) : when(d))),
      action);
  }

  function feedItem(m) {
    const rr = m.expand && m.expand.review_request;
    const who = (rr && rr.expand && rr.expand.customer && rr.expand.customer.name) || m.to || "Customer";
    const kinds = {
      request: ["#eaf0ff", "#3056d3", "✉", "Rating text " + (m.status === "logged" ? "logged" : m.status) + " · " + who],
      reminder: ["#fff4dd", "#9a6200", "↻", "Reminder · " + who],
      alert: ["#fdeee6", "#c2410c", "!", "Manager alert"],
    };
    let [bg, fg, icon, title] = kinds[m.purpose] || kinds.request;
    if (m.status === "skipped") { bg = "#eef1f6"; fg = "#475066"; icon = "–"; title = "Skipped · " + who; }
    if (m.status === "failed") { bg = "#fdeee6"; fg = "#c2410c"; icon = "×"; title = "Send failed · " + who; }
    const body = m.status === "skipped" ? "Reason: " + String(m.error || "").replace("_", " ") : m.status === "failed" ? m.error : m.body;
    return el("li", {},
      el("span", { class: "dot", style: `background:${bg};color:${fg}` }, icon),
      el("div", {}, el("div", { class: "t" }, title), el("div", { class: "b" }, body.length > 140 ? body.slice(0, 140) + "…" : body),
        el("div", { class: "w" }, ago(parse(m.sent_at || m.created)) + " · " + m.mode)));
  }

  function render() {
    const q = $("#search").value.trim().toLowerCase();
    const jobs = data.jobs.filter((j) => !q || [j.service_type, j.tech_name, j.expand && j.expand.customer && j.expand.customer.name].join(" ").toLowerCase().includes(q));
    for (const col of document.querySelectorAll(".col")) {
      const s = col.dataset.status;
      let list = jobs.filter((j) => j.status === s);
      if (s === "done") list = list.sort((a, b) => (b.done_at || "").localeCompare(a.done_at || ""));
      col.querySelector("h2 b").textContent = list.length;
      const box = col.querySelector(".cards");
      box.replaceChildren(...(list.length ? list.map(card) : [el("div", { class: "empty" }, q ? "No matches" : "Nothing here")]));
    }
    const reqs = data.allRequests;
    const sent = reqs.filter((r) => ["sent", "rated", "expired"].includes(r.status)).length;
    const rated = reqs.filter((r) => r.status === "rated");
    const avg = rated.length ? (rated.reduce((a, r) => a + r.rating, 0) / rated.length).toFixed(1) : "–";
    $("#stats").replaceChildren(
      ...[["Open jobs", data.jobs.filter((j) => j.status !== "done").length], ["Rating texts sent", sent],
        ["Ratings received", rated.length], ["Average rating", avg === "–" ? avg : avg + " ★"]]
        .map(([k, v]) => el("div", { class: "stat" }, el("small", {}, k), el("div", {}, v))));
    $("#sub").textContent = "Peak Comfort HVAC · demo data · mark a job done to send its rating text";
    $("#feed").replaceChildren(...(data.messages.length ? data.messages.map(feedItem) : [el("li", {}, el("span"), el("div", { class: "b" }, "No messages yet"))]));
  }

  async function move(job, status, btn) {
    btn.disabled = true;
    try {
      await api(`/api/collections/jobs/records/${job.id}`, { method: "PATCH", body: JSON.stringify({ status }) });
      await load();
      const name = (job.expand && job.expand.customer && job.expand.customer.name) || "the customer";
      if (status === "done") {
        const r = data.requests[job.id];
        toast(r && r.status === "skipped" ? `Job done. No text: ${name} is ${String(r.skip_reason).replace("_", " ")}.` : `Job done. Rating text logged for ${name}.`);
      } else toast(`Job started for ${name}.`);
    } catch (e) { toast(e.message); btn.disabled = false; }
  }

  $("#search").addEventListener("input", render);
  $("#refresh").addEventListener("click", () => load().catch((e) => toast(e.message)));

  async function start() {
    $("#login").hidden = true; $("#app").hidden = false;
    try { await load(); } catch (e) { toast(e.message); }
  }
  if (token) start(); else showLogin();
})();
