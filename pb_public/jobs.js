// Jobs board (screen S6).
(() => {
  const { $, el, api, toast, parse, ago, when, initials, colorFor, label, stars } = PC;
  const data = { jobs: [], requests: {}, allRequests: [], messages: [] };

  async function load() {
    const since = new Date(Date.now() - 14 * 86400000).toISOString().replace("T", " ");
    const [jobs, reqs, msgs] = await Promise.all([
      api(`/api/collections/jobs/records?perPage=200&sort=scheduled_at&expand=customer&filter=${encodeURIComponent(`status != 'cancelled' && (status != 'done' || done_at >= '${since}')`)}`),
      api(`/api/collections/review_requests/records?perPage=500&fields=id,job,status,rating,skip_reason,sent_at,rated_at,google_clicked`),
      api(`/api/collections/messages/records?perPage=12&sort=-sent_at,-created&expand=review_request.customer`),
    ]);
    data.jobs = jobs.items;
    data.allRequests = reqs.items;
    data.requests = Object.fromEntries(reqs.items.map((r) => [r.job, r]));
    data.messages = msgs.items;
    render();
  }

  function reviewPill(job) {
    const r = data.requests[job.id];
    if (!r) return null;
    if (r.status === "rated") {
      const n = r.rating;
      return el("span", { class: "pill " + (n >= 4 ? "p-good" : "p-bad") }, stars(n), " ", n >= 4 ? (r.google_clicked ? "Google" : "Happy") : "Private");
    }
    const map = { queued: ["p-info", "Text queued"], sent: ["p-warn", "Waiting for rating"], expired: ["p-mute", "Link expired"], skipped: ["p-mute", "Skipped: " + label(r.skip_reason)] };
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
    const body = m.status === "skipped" ? "Reason: " + label(m.error) : m.status === "failed" ? m.error : m.body;
    return el("li", {},
      el("span", { class: "dot", style: `background:${bg};color:${fg}`, "aria-hidden": "true" }, icon),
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
      col.querySelector(".cards").replaceChildren(...(list.length ? list.map(card) : [el("div", { class: "empty" }, q ? "No matches" : "Nothing here")]));
    }
    const reqs = data.allRequests;
    const rated = reqs.filter((r) => r.status === "rated");
    const avg = rated.length ? (rated.reduce((a, r) => a + r.rating, 0) / rated.length).toFixed(1) + " ★" : "–";
    $("#stats").replaceChildren(...[
      ["Open jobs", data.jobs.filter((j) => j.status !== "done").length],
      ["Rating texts sent", reqs.filter((r) => ["sent", "rated", "expired"].includes(r.status)).length],
      ["Ratings received", rated.length],
      ["Average rating", avg],
    ].map(([k, v]) => el("div", { class: "stat" }, el("small", {}, k), el("div", {}, v))));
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
        toast(r && r.status === "skipped" ? `Job done. No text: ${name} is ${label(r.skip_reason)}.` : `Job done. Rating text logged for ${name}.`);
      } else toast(`Job started for ${name}.`);
    } catch (e) { toast(e.message); btn.disabled = false; }
  }

  $("#search").addEventListener("input", render);
  $("#refresh").addEventListener("click", () => load().catch((e) => toast(e.message)));
  PC.boot("jobs", load);
})();
