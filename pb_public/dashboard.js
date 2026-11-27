// Owner dashboard (screen S5, FR-10 and FR-11).
(() => {
  const { $, el, api, toast, parse, ago, stars, initials, colorFor } = PC;
  let days = 30;
  try { days = Number(localStorage.getItem("pc_days")) || 30; } catch (_) {}

  const pct = (x) => (x == null ? "–" : Math.round(x * 100) + "%");
  const one = (x) => (x == null ? "–" : x.toFixed(1));

  function delta(cur, prev, kind) {
    if (cur == null || prev == null) return el("em", { class: "flat" }, "no earlier data");
    if (kind === "count") {
      // Plain difference: percentages swing wildly on small numbers.
      const d = cur - prev;
      if (!d) return el("em", { class: "flat" }, `same as previous ${days} days`);
      return el("em", { class: d > 0 ? "" : "dn" }, `${d > 0 ? "+" : ""}${d} vs previous ${days} days`);
    }
    if (kind === "pts") { const d = Math.round((cur - prev) * 100); return el("em", { class: d >= 0 ? "" : "dn" }, (d >= 0 ? "+" : "") + d + " pts"); }
    const d = cur - prev;
    return el("em", { class: d >= 0 ? "" : "dn" }, (d >= 0 ? "+" : "") + d.toFixed(1));
  }

  function kpis(s) {
    const c = s.current, p = s.previous;
    const tiles = [
      ["Requests sent", c.requests_sent, delta(c.requests_sent, p.requests_sent, "count")],
      ["Response rate", pct(c.response_rate), delta(c.response_rate, p.response_rate, "pts")],
      ["Average rating", c.avg_rating == null ? "–" : [one(c.avg_rating), " ", el("span", { class: "star" }, "★")], delta(c.avg_rating, p.avg_rating, "avg")],
      ["Google clicks", c.google_clicks, el("em", { class: "flat" }, c.happy ? pct(c.happy_google_clicks / c.happy) + " of 4–5★" : "no 4–5★ yet")],
      ["Open private feedback", s.open_feedback, el("em", { class: s.needs_call ? "dn" : "flat" }, s.needs_call ? s.needs_call + " need a call" : "none waiting")],
    ];
    $("#kpis").replaceChildren(...tiles.map(([k, v, d]) => el("div", { class: "k" }, el("small", {}, k), el("div", { class: "v" }, v), d)));
  }

  function chart(weeks) {
    const max = Math.max(1, ...weeks.map((w) => w.happy + w.low));
    const box = $("#chart");
    box.setAttribute("aria-label", "Ratings per week: " + weeks.map((w) => `${w.happy} happy and ${w.low} low`).join("; "));
    box.replaceChildren(...weeks.map((w) => {
      const d = new Date(w.week_end);
      const h = (n) => Math.round((n / max) * 100) + "%";
      return el("div", { class: "bar", title: `${w.happy} × 4–5★, ${w.low} × 1–3★` },
        el("div", { class: "stack" },
          w.low ? el("i", { class: "low", style: "height:" + h(w.low) }) : null,
          w.happy ? el("i", { class: "happy", style: "height:" + h(w.happy) }) : null,
          !w.low && !w.happy ? el("i", { class: "zero" }) : null),
        el("span", { class: "n" }, w.happy + w.low),
        el("span", { class: "lbl" }, d.toLocaleDateString([], { month: "short", day: "numeric" })));
    }));
  }

  function recentRow(r) {
    const c = (r.expand && r.expand.customer) || {};
    const job = (r.expand && r.expand.job) || {};
    const outcome = r.rating >= 4
      ? el("span", { class: "pill p-good" }, r.google_clicked ? "Clicked Google" : "Happy")
      : el("span", { class: "pill p-bad" }, "Private feedback");
    return el("tr", {},
      el("td", {}, el("span", { class: "av lg", style: "background:" + colorFor(c.name) }, initials(c.name)), c.name || "Customer"),
      el("td", {}, job.service_type || ""), el("td", {}, job.tech_name || ""),
      el("td", {}, stars(r.rating), el("span", { class: "when" }, ago(parse(r.rated_at)))), el("td", {}, outcome));
  }

  async function load() {
    for (const b of document.querySelectorAll(".range button")) b.classList.toggle("on", Number(b.dataset.days) === days);
    const [s, recent, queue] = await Promise.all([
      api(`/api/board/stats?days=${days}`),
      api(`/api/collections/review_requests/records?perPage=6&sort=-rated_at&filter=${encodeURIComponent("status = 'rated'")}&expand=customer,job&fields=id,rating,rated_at,google_clicked,expand.customer.name,expand.job.service_type,expand.job.tech_name`),
      api(`/api/collections/feedback/records?perPage=4&sort=-status,-created&filter=${encodeURIComponent("status != 'resolved'")}&expand=${FeedbackCard.EXPAND}`),
    ]);
    kpis(s);
    chart(s.weeks);
    $("#recent").replaceChildren(...(recent.items.length ? recent.items.map(recentRow) : [el("tr", {}, el("td", { colspan: 5, class: "empty" }, "No ratings yet"))]));
    $("#queue").replaceChildren(...(queue.items.length
      ? queue.items.map((f) => FeedbackCard.render(f, { compact: true, onChange: load }))
      : [el("div", { class: "empty" }, "Nothing waiting. Nice work.")]));
  }

  for (const b of document.querySelectorAll(".range button")) {
    b.addEventListener("click", () => {
      days = Number(b.dataset.days);
      try { localStorage.setItem("pc_days", String(days)); } catch (_) {}
      load().catch((e) => toast(e.message));
    });
  }
  PC.boot("dashboard", load);
})();
