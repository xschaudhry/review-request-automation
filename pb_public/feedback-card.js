// Private feedback card, shared by the dashboard queue and the feedback page (FR-11).
window.FeedbackCard = (() => {
  const { el, api, toast, parse, ago, stars, ISSUE_LABELS, label } = PC;
  const NEXT = { new: ["contacted", "Mark contacted"], contacted: ["resolved", "Resolve"], resolved: ["new", "Reopen"] };
  const PILL = { new: "p-bad", contacted: "p-warn", resolved: "p-good" };

  // fb has expand.review_request.expand.{customer,job}
  function render(fb, { compact = false, onChange } = {}) {
    const rr = (fb.expand && fb.expand.review_request) || {};
    const c = (rr.expand && rr.expand.customer) || {};
    const job = (rr.expand && rr.expand.job) || {};
    const issues = (fb.issues || []).map((i) => el("span", { class: "chip" }, ISSUE_LABELS[i] || i));
    const hasDetails = fb.what_went_wrong || issues.length;
    const contact = [fb.ok_to_call ? "OK to call" : "Don't call", fb.best_time ? label(fb.best_time) + "s" : null, ago(parse(rr.rated_at || fb.created))].filter(Boolean).join(" · ");

    const [nextStatus, nextLabel] = NEXT[fb.status] || NEXT.new;
    const btn = el("button", { class: "act" + (fb.status === "resolved" ? " soft" : "") }, nextLabel);
    btn.addEventListener("click", () => save({ status: nextStatus }, btn));

    let note = null;
    if (!compact) {
      const ta = el("textarea", { rows: 2, maxlength: 2000, placeholder: "Manager note (what you did, refund, follow-up)", "aria-label": "Manager note" });
      ta.value = fb.manager_note || "";
      const saveNote = el("button", { class: "act soft" }, "Save note");
      saveNote.addEventListener("click", () => save({ manager_note: ta.value.trim() }, saveNote));
      note = el("div", { class: "note" }, ta, saveNote);
    } else if (fb.manager_note) {
      note = el("div", { class: "m" }, "Manager note: " + fb.manager_note);
    }

    async function save(patch, b) {
      b.disabled = true;
      try {
        await api(`/api/collections/feedback/records/${fb.id}`, { method: "PATCH", body: JSON.stringify(patch) });
        toast(patch.status ? `${c.name || "Feedback"} marked ${patch.status}.` : "Note saved.");
        PC.refreshFeedbackCount();
        onChange && onChange();
      } catch (e) { toast(e.message); b.disabled = false; }
    }

    const phone = c.mobile ? el("a", { class: "tel", href: "tel:" + c.mobile }, c.mobile) : null;
    return el("article", { class: "fb" },
      el("div", { class: "t" },
        el("span", {}, c.name || "Customer", " · ", stars(rr.rating || 0)),
        el("span", { class: "pill " + (PILL[fb.status] || "p-mute") }, label(fb.status))),
      el("div", { class: "svc" }, [job.service_type, job.tech_name].filter(Boolean).join(" · ")),
      hasDetails
        ? [issues.length ? el("div", { class: "chips" }, issues) : null, fb.what_went_wrong ? el("p", {}, "“" + fb.what_went_wrong + "”") : null]
        : el("p", { class: "none" }, "Rated low, no details given yet."),
      note,
      el("div", { class: "m" }, el("span", {}, contact, compact ? null : phone ? [" · ", phone] : null), btn));
  }

  const EXPAND = "review_request.customer,review_request.job";
  return { render, EXPAND };
})();
