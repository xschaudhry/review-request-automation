// Settings (screen S7, FR-13).
(() => {
  const { $, api, toast } = PC;
  const form = $("#form");
  const NUM = ["delay_minutes", "send_start_hour", "send_end_hour", "utc_offset_minutes"];
  const FIELDS = ["business_name", "business_phone", "google_review_url", "manager_phone", "manager_email", "tpl_request", "tpl_reminder", "tpl_alert", ...NUM];
  let id = "";

  const SAMPLE = { first_name: "Maria", business_name: "", tech_name: "Dev", service: "AC tune-up", link: location.origin + "/r.html?t=XXXXXXXX" };
  const fill = (t, v) => String(t || "").replace(/\{(\w+)\}/g, (m, k) => (k in v ? v[k] : m));

  function updatePreview() {
    SAMPLE.business_name = form.business_name.value || "Your business";
    $("#preview").textContent = fill(form.tpl_request.value, SAMPLE);
    for (const c of document.querySelectorAll(".count")) {
      const n = fill(form[c.dataset.for].value, SAMPLE).length;
      c.textContent = `${n} characters · about ${Math.max(1, Math.ceil(n / 153))} SMS segment${n > 160 ? "s" : ""}`;
    }
  }

  function validate(d) {
    if (!d.business_name.trim()) return "Business name is required.";
    if (d.google_review_url && !/^https:\/\//.test(d.google_review_url)) return "The Google review link should start with https://";
    if (!(d.send_start_hour === 0 && d.send_end_hour === 24) && d.send_start_hour >= d.send_end_hour) return "'Send from' must be earlier than 'Send until'.";
    if (d.tpl_request && !d.tpl_request.includes("{link}")) return "The rating text needs {link}, or customers can't rate.";
    return "";
  }

  async function load() {
    const r = await api("/api/collections/settings/records?perPage=1&sort=created");
    const s = r.items[0];
    if (!s) { $("#err").textContent = "No settings record found. Restart the server to run the seed."; return; }
    id = s.id;
    const tz = form.utc_offset_minutes;
    if (![...tz.options].some((o) => Number(o.value) === s.utc_offset_minutes)) {
      const h = s.utc_offset_minutes / 60;
      tz.add(new Option(`UTC${h >= 0 ? "+" : "−"}${Math.abs(h)}`, String(s.utc_offset_minutes)));
    }
    for (const f of FIELDS) if (form[f]) form[f].value = s[f] ?? "";
    updatePreview();
  }

  form.addEventListener("input", () => { $("#err").textContent = ""; updatePreview(); });
  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    const d = {};
    for (const f of FIELDS) d[f] = NUM.includes(f) ? Number(form[f].value || 0) : form[f].value.trim();
    const problem = validate(d);
    if (problem) { $("#err").textContent = problem; return; }
    const btn = $("#save"); btn.disabled = true; btn.textContent = "Saving…";
    try {
      await api(`/api/collections/settings/records/${id}`, { method: "PATCH", body: JSON.stringify(d) });
      toast("Settings saved.");
    } catch (err) {
      const field = Object.keys(err.data || {})[0];
      $("#err").textContent = field ? `${field.replace(/_/g, " ")}: ${err.data[field].message}` : err.message;
    } finally { btn.disabled = false; btn.textContent = "Save settings"; }
  });

  PC.boot("settings", load);
})();
