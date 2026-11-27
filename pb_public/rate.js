// Customer rating page: one link, every state (S1 to S4).
(() => {
  const $ = (s) => document.querySelector(s);
  const token = new URLSearchParams(location.search).get("t") || "";
  const api = `/api/rate/${encodeURIComponent(token)}`;
  const WORDS = ["", "Poor", "Fair", "Okay", "Good", "Excellent"];
  let view = null;
  let choice = 0;
  let justRated = false; // FR-09: only the visit that rated sees the thank-you screen

  const starText = (n) => "★".repeat(n);
  function setStars(el, n) {
    el.replaceChildren(document.createTextNode(starText(n)), Object.assign(document.createElement("s"), { textContent: starText(5 - n) }));
    el.setAttribute("aria-label", `${n} out of 5 stars`);
  }
  function toast(msg) {
    const t = $("#toast"); t.textContent = msg; t.hidden = false;
    clearTimeout(toast.h); toast.h = setTimeout(() => (t.hidden = true), 3500);
  }
  function show(id) {
    for (const s of document.querySelectorAll(".view")) s.hidden = s.id !== id;
    window.scrollTo(0, 0);
  }

  async function call(path, body) {
    const res = await fetch(api + path, {
      method: body === undefined ? "GET" : "POST",
      headers: body === undefined ? {} : { "Content-Type": "application/json" },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    const data = await res.json().catch(() => ({}));
    return { ok: res.ok, status: res.status, data };
  }

  function note({ badge = "✓", tone = "", title, text, phone = false, google = false }) {
    $("#note-badge").textContent = badge;
    $("#note-badge").className = "badge " + tone;
    $("#note-title").textContent = title;
    $("#note-text").textContent = text;
    const callBtn = $("#call-btn");
    callBtn.hidden = !(phone && view && view.business_phone);
    if (!callBtn.hidden) { callBtn.href = "tel:" + view.business_phone; callBtn.textContent = "Call " + (view.business_name || "us"); }
    $("#note-google").hidden = !(google && view && view.google_review_url);
    show("s-note");
  }

  function render() {
    $("#biz").textContent = view.business_name;
    $("#mark").textContent = (view.business_name || "?")[0];
    document.title = `How did we do? · ${view.business_name}`;
    const first = view.first_name;

    if (view.state === "expired") {
      return note({ badge: "⏱", tone: "mute", title: "This link has expired", text: `Rating links last 7 days. If something still needs fixing, give ${view.business_name} a call and we'll sort it out.`, phone: true });
    }
    if (view.state === "rated") {
      if (view.path === "recovery" && !view.feedback_sent) return recovery();
      if (view.path === "happy" && justRated) return happyView();
      return note({
        title: `Thanks${first ? ", " + first : ""}, we already have your rating`,
        text: view.path === "happy" ? "Glad it went well. If you haven't yet, a Google review helps other homeowners find us." : "The manager has your message and will be in touch.",
        google: view.path === "happy",
      });
    }

    // S1
    $("#rate-title").textContent = `How did we do${first ? ", " + first : ""}?`;
    $("#job-line").textContent = view.tech_name ? `${view.service} with ${view.tech_name}` : view.service;
    $("#tech-av").textContent = (view.tech_name || view.business_name || "?")[0];
    const d = view.done_at ? new Date(view.done_at.replace(" ", "T")) : null;
    $("#job-when").textContent = d ? d.toLocaleString([], { weekday: "long", hour: "numeric", minute: "2-digit" }) : "";
    $("#rate-fine").textContent = `One rating per visit · your answer goes to ${view.business_name}`;
    show("s-rate");
  }

  function happyView() {
    setStars($("#happy-stars"), view.rating);
    $("#happy-title").textContent = `Thanks${view.first_name ? ", " + view.first_name : ""}!`;
    $("#happy-text").textContent = `Glad ${view.tech_name || "we"} looked after you. Would you share that on Google? It helps other local homeowners find a crew they can trust.`;
    $("#google-btn").hidden = !view.google_review_url;
    show("s-happy");
  }

  function recovery() {
    $("#rec-title").textContent = `Sorry it wasn't great${view.first_name ? ", " + view.first_name : ""}.`;
    $("#public-link").parentElement.hidden = !view.google_review_url;
    show("s-recovery");
  }

  // ----- S1 interactions -----
  const starBtns = [...document.querySelectorAll(".stars button")];
  function pick(n) {
    choice = n;
    starBtns.forEach((b) => { const on = +b.dataset.n <= n; b.classList.toggle("lit", on); b.setAttribute("aria-checked", String(+b.dataset.n === n)); });
    $("#star-word").textContent = WORDS[n];
    $("#star-word").classList.add("on");
    const send = $("#send-rating");
    send.disabled = false;
    send.textContent = `Send ${n} star${n > 1 ? "s" : ""}`;
  }
  starBtns.forEach((b) => b.addEventListener("click", () => pick(+b.dataset.n)));
  document.querySelector(".stars").addEventListener("keydown", (e) => {
    if (e.key === "ArrowRight" || e.key === "ArrowLeft") {
      e.preventDefault();
      const n = Math.min(5, Math.max(1, (choice || 0) + (e.key === "ArrowRight" ? 1 : -1)));
      pick(n); starBtns[n - 1].focus();
    }
  });

  $("#send-rating").addEventListener("click", async (e) => {
    if (!choice) return;
    e.target.disabled = true; e.target.textContent = "Sending…";
    const r = await call("", { rating: choice }).catch(() => null);
    const reset = () => { e.target.disabled = false; e.target.textContent = `Send ${choice} star${choice > 1 ? "s" : ""}`; };
    if (!r) { toast("No connection. Please try again."); return reset(); }
    if (r.ok || r.status === 409 || r.status === 410) { justRated = r.ok; view = r.data; render(); return; }
    if (r.status === 404) return invalid();
    toast(r.status === 429 ? "Too many tries. Please wait a minute and try again." : r.data.message || "Something went wrong. Please try again.");
    reset();
  });

  // ----- S2 / Google -----
  async function goGoogle(btn) {
    btn.disabled = true;
    const r = await call("/google", {}).catch(() => null);
    btn.disabled = false;
    if (r && r.ok && r.data.url) { location.href = r.data.url; return; }
    toast((r && r.data.message) || "Couldn't open Google right now.");
  }
  $("#google-btn").addEventListener("click", (e) => goGoogle(e.currentTarget));
  $("#note-google").addEventListener("click", (e) => goGoogle(e.currentTarget));
  $("#public-link").addEventListener("click", (e) => goGoogle(e.currentTarget));
  $("#no-thanks").addEventListener("click", () => note({ title: "All done, thank you!", text: `Thanks for choosing ${view.business_name}. You can close this page.` }));

  // ----- S3 form -----
  $("#fb-form").addEventListener("input", () => { $("#fb-err").textContent = ""; });
  $("#fb-form").addEventListener("submit", async (e) => {
    e.preventDefault();
    const f = e.target;
    const body = {
      issues: [...f.querySelectorAll('input[name="issues"]:checked')].map((i) => i.value),
      what_went_wrong: f.what_went_wrong.value.trim(),
      best_time: (f.querySelector('input[name="best_time"]:checked') || {}).value || "",
      ok_to_call: f.ok_to_call.checked,
    };
    $("#fb-err").textContent = "";
    if (!body.issues.length && !body.what_went_wrong) { $("#fb-err").textContent = "Pick at least one option or tell us what happened."; return; }
    const btn = $("#fb-send"); btn.disabled = true; btn.textContent = "Sending…";
    const r = await call("/feedback", body).catch(() => null);
    btn.disabled = false; btn.textContent = "Send to the manager";
    if (r && (r.ok || r.status === 409)) {
      view.feedback_sent = true;
      return note({
        title: "Thank you. The manager has your message.",
        text: body.ok_to_call ? `Expect a call${body.best_time ? " in the " + body.best_time : ""} so we can make this right.` : "We'll look into it and use it to do better.",
      });
    }
    if (r && r.status === 404) return invalid();
    $("#fb-err").textContent = (r && r.data.message) || "No connection. Please try again.";
  });

  function invalid() {
    $("#biz").textContent = "Review link";
    note({ badge: "?", tone: "warn", title: "This link isn't valid", text: "Please check you opened the full link from the text message." });
  }

  // ----- start -----
  (async () => {
    if (!/^[A-Za-z0-9]{32,64}$/.test(token)) return invalid();
    const r = await call("").catch(() => null);
    if (!r) { $("#biz").textContent = "Review link"; return note({ badge: "!", tone: "warn", title: "Can't connect", text: "Please check your signal and reload the page." }); }
    if (r.status === 429) { $("#biz").textContent = "Review link"; return note({ badge: "⏱", tone: "mute", title: "One moment", text: "Too many tries from this connection. Please wait a minute and reload." }); }
    if (!r.ok) return invalid();
    view = r.data;
    render();
  })();
})();
