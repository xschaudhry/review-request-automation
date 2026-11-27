// Shared admin code for the owner pages: sign-in, sidebar, API calls, small helpers.
// Each page calls PC.boot("<page>", start) and gets start() once signed in.
window.PC = (() => {
  const KEY = "pc_admin_token";
  let token = "";
  try { token = sessionStorage.getItem(KEY) || ""; } catch (_) {}
  let onReady = null;

  const $ = (s, root = document) => root.querySelector(s);

  function el(tag, attrs, ...kids) {
    const e = document.createElement(tag);
    for (const k in attrs || {}) {
      const v = attrs[k];
      if (v == null || v === false) continue;
      if (k === "class") e.className = v;
      else if (k.startsWith("on")) e.addEventListener(k.slice(2), v);
      else e.setAttribute(k, v === true ? "" : v);
    }
    for (const kid of kids.flat()) if (kid != null && kid !== false) e.append(kid.nodeType ? kid : document.createTextNode(String(kid)));
    return e;
  }

  async function api(path, opts = {}) {
    const res = await fetch(path, {
      ...opts,
      headers: { "Content-Type": "application/json", ...(token ? { Authorization: token } : {}), ...(opts.headers || {}) },
    });
    if (res.status === 401 || (res.status === 403 && token)) { signOut(); throw new Error("Please sign in again."); }
    const body = await res.json().catch(() => ({}));
    if (!res.ok) {
      const err = new Error(body.message || "Request failed (" + res.status + ")");
      err.data = body.data || {};
      throw err;
    }
    return body;
  }

  function toast(msg) {
    let t = $("#toast");
    if (!t) { t = el("div", { id: "toast", class: "toast", role: "status" }); document.body.append(t); }
    t.textContent = msg; t.hidden = false;
    clearTimeout(toast.h); toast.h = setTimeout(() => (t.hidden = true), 3800);
  }

  // ----- dates and labels -----
  const parse = (s) => (s ? new Date(String(s).replace(" ", "T")) : null);
  function ago(d) {
    if (!d) return "";
    const m = Math.round((Date.now() - d) / 60000);
    if (m < 1) return "just now"; if (m < 60) return m + " min ago";
    const h = Math.round(m / 60); if (h < 24) return h + "h ago";
    const days = Math.round(h / 24); return days === 1 ? "yesterday" : days + "d ago";
  }
  const when = (d) => (d ? d.toLocaleString([], { weekday: "short", hour: "numeric", minute: "2-digit" }) : "");
  const initials = (n) => String(n || "?").split(" ").map((p) => p[0]).join("").slice(0, 2).toUpperCase();
  const COLORS = ["#3056d3", "#12855a", "#c2410c", "#7c3aed", "#0e7490", "#b45309"];
  const colorFor = (s) => COLORS[[...String(s)].reduce((a, c) => a + c.charCodeAt(0), 0) % COLORS.length];
  const label = (s) => String(s || "").replace(/_/g, " ");
  const ISSUE_LABELS = { late: "Late or no-show", price: "Price", quality: "Quality of work", mess: "Mess left behind", communication: "Communication", other: "Something else" };

  function stars(n) {
    return el("span", { class: "stars", "aria-label": `${n} out of 5 stars` }, "★".repeat(n), el("s", {}, "★".repeat(5 - n)));
  }

  // ----- sign-in -----
  function loginView() {
    const err = el("div", { class: "err", role: "alert" });
    const form = el("form", { class: "login-card" },
      el("div", { class: "logo" }, el("i", {}, "P"), "Peak Comfort"),
      el("h1", {}, "Sign in"),
      el("p", {}, "Use your PocketBase admin account."),
      el("label", {}, "Email", el("input", { type: "email", name: "email", autocomplete: "username", required: true })),
      el("label", {}, "Password", el("input", { type: "password", name: "password", autocomplete: "current-password", required: true })),
      el("button", { type: "submit" }, "Sign in"), err);
    form.addEventListener("submit", async (ev) => {
      ev.preventDefault();
      err.textContent = "";
      const f = new FormData(form);
      try {
        const r = await api("/api/collections/_superusers/auth-with-password", {
          method: "POST", body: JSON.stringify({ identity: f.get("email"), password: f.get("password") }),
        });
        token = r.token;
        try { sessionStorage.setItem(KEY, token); } catch (_) {}
        form.reset();
        show();
      } catch (_) { err.textContent = "Sign-in failed. Check the email and password."; }
    });
    return el("div", { id: "login", class: "login" }, form);
  }

  function signOut() {
    token = "";
    try { sessionStorage.removeItem(KEY); } catch (_) {}
    $("#app").hidden = true;
    ($("#login") || document.body.appendChild(loginView())).hidden = false;
  }

  // ----- sidebar -----
  const NAV = [
    ["dashboard", "Dashboard", "dashboard.html"],
    ["jobs", "Jobs", "jobs.html"],
    ["feedback", "Private feedback", "feedback.html"],
    ["messages", "Message log", "messages.html"],
    ["settings", "Settings", "settings.html"],
  ];
  function sidebar(active) {
    const side = $("#side");
    const badge = el("span", { class: "mode" }, el("span"), "Demo mode: texts are logged, not sent");
    side.replaceChildren(
      el("div", { class: "logo" }, el("i", {}, "P"), "Peak Comfort"),
      el("nav", { "aria-label": "Main" }, NAV.map(([id, text, href]) =>
        el("a", { class: "nav" + (id === active ? " on" : ""), href, "aria-current": id === active ? "page" : null },
          text, id === "feedback" ? el("b", { id: "fb-count", hidden: true }) : null))),
      el("div", { class: "sp" }), badge,
      el("button", { class: "out", onclick: signOut }, "Sign out"));
    api("/api/board/mode").then((m) => {
      if (m.mode === "live") { badge.classList.add("live"); badge.lastChild.textContent = "Live mode: texts are sent by SMS"; }
    }).catch(() => {});
    refreshFeedbackCount();
  }
  function refreshFeedbackCount() {
    api("/api/collections/feedback/records?perPage=1&fields=id&filter=" + encodeURIComponent("status = 'new'"))
      .then((r) => { const b = $("#fb-count"); if (b) { b.textContent = r.totalItems; b.hidden = !r.totalItems; } })
      .catch(() => {});
  }

  let page = "";
  function show() {
    const l = $("#login"); if (l) l.hidden = true;
    $("#app").hidden = false;
    sidebar(page); // after sign-in, so its API calls are authorised
    onReady().catch((e) => toast(e.message));
  }

  function boot(name, start) {
    page = name;
    onReady = start;
    if (token) show(); else signOut();
  }

  return { $, el, api, toast, parse, ago, when, initials, colorFor, label, stars, ISSUE_LABELS, boot, refreshFeedbackCount };
})();
