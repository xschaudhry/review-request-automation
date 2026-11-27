/// <reference path="../pb_data/types.d.ts" />
// Schema for project 09 (FRD section 8). All API rules are null = superuser only.
// Customers never call the collection APIs directly; the rating page goes through
// custom routes in pb_hooks (milestone 3).

const created = () => ({ name: "created", type: "autodate", onCreate: true, onUpdate: false });
const updated = () => ({ name: "updated", type: "autodate", onCreate: true, onUpdate: true });

migrate((app) => {
  const customers = new Collection({
    type: "base",
    name: "customers",
    fields: [
      { name: "name", type: "text", required: true, max: 120 },
      { name: "mobile", type: "text", max: 30 },
      { name: "email", type: "email" },
      { name: "opted_out", type: "bool" },
      { name: "last_asked_at", type: "date" },
      created(), updated(),
    ],
  });
  app.save(customers);

  const jobs = new Collection({
    type: "base",
    name: "jobs",
    fields: [
      { name: "customer", type: "relation", required: true, collectionId: customers.id, maxSelect: 1 },
      { name: "service_type", type: "text", required: true, max: 80 },
      { name: "tech_name", type: "text", max: 60 },
      { name: "scheduled_at", type: "date" },
      { name: "status", type: "select", required: true, maxSelect: 1, values: ["scheduled", "in_progress", "done", "cancelled"] },
      { name: "done_at", type: "date" },
      created(), updated(),
    ],
    indexes: ["CREATE INDEX idx_jobs_status ON jobs (status)"],
  });
  app.save(jobs);

  const requests = new Collection({
    type: "base",
    name: "review_requests",
    fields: [
      { name: "job", type: "relation", required: true, collectionId: jobs.id, maxSelect: 1 },
      { name: "customer", type: "relation", required: true, collectionId: customers.id, maxSelect: 1 },
      { name: "token", type: "text", required: true, hidden: true, min: 32, max: 64 },
      { name: "status", type: "select", required: true, maxSelect: 1, values: ["queued", "sent", "rated", "expired", "skipped"] },
      { name: "skip_reason", type: "text", max: 120 },
      { name: "send_at", type: "date" },
      { name: "sent_at", type: "date" },
      { name: "rating", type: "number", min: 1, max: 5, onlyInt: true },
      { name: "rated_at", type: "date" },
      { name: "google_clicked", type: "bool" },
      { name: "reminder_sent", type: "bool" },
      created(), updated(),
    ],
    indexes: [
      // BR-01: one review request per job
      "CREATE UNIQUE INDEX idx_rr_job ON review_requests (job)",
      "CREATE UNIQUE INDEX idx_rr_token ON review_requests (token)",
      "CREATE INDEX idx_rr_status_send_at ON review_requests (status, send_at)",
    ],
  });
  app.save(requests);

  const feedback = new Collection({
    type: "base",
    name: "feedback",
    fields: [
      { name: "review_request", type: "relation", required: true, collectionId: requests.id, maxSelect: 1 },
      { name: "what_went_wrong", type: "text", max: 2000 },
      { name: "best_time", type: "select", maxSelect: 1, values: ["morning", "afternoon", "evening"] },
      { name: "ok_to_call", type: "bool" },
      { name: "status", type: "select", required: true, maxSelect: 1, values: ["new", "contacted", "resolved"] },
      { name: "manager_note", type: "text", max: 2000 },
      created(), updated(),
    ],
  });
  app.save(feedback);

  const messages = new Collection({
    type: "base",
    name: "messages",
    fields: [
      { name: "review_request", type: "relation", collectionId: requests.id, maxSelect: 1 },
      { name: "to", type: "text", max: 120 },
      { name: "channel", type: "select", required: true, maxSelect: 1, values: ["sms", "email"] },
      { name: "body", type: "text", max: 1600 },
      { name: "purpose", type: "select", required: true, maxSelect: 1, values: ["request", "reminder", "alert"] },
      { name: "mode", type: "select", required: true, maxSelect: 1, values: ["demo", "live"] },
      { name: "status", type: "select", required: true, maxSelect: 1, values: ["logged", "sent", "failed", "skipped"] },
      { name: "error", type: "text", max: 500 },
      { name: "sent_at", type: "date" },
      created(),
    ],
    indexes: ["CREATE INDEX idx_messages_sent_at ON messages (sent_at)"],
  });
  app.save(messages);

  const settings = new Collection({
    type: "base",
    name: "settings",
    fields: [
      { name: "business_name", type: "text", required: true, max: 120 },
      { name: "business_phone", type: "text", max: 30 },
      { name: "google_review_url", type: "url" },
      { name: "delay_minutes", type: "number", min: 0, max: 10080, onlyInt: true },
      { name: "send_start_hour", type: "number", min: 0, max: 24, onlyInt: true },
      { name: "send_end_hour", type: "number", min: 0, max: 24, onlyInt: true },
      { name: "utc_offset_minutes", type: "number", min: -720, max: 840, onlyInt: true },
      { name: "manager_phone", type: "text", max: 30 },
      { name: "manager_email", type: "email" },
      { name: "tpl_request", type: "text", max: 480 },
      { name: "tpl_reminder", type: "text", max: 480 },
      { name: "tpl_alert", type: "text", max: 480 },
      created(), updated(),
    ],
  });
  app.save(settings);
}, (app) => {
  for (const name of ["settings", "messages", "feedback", "review_requests", "jobs", "customers"]) {
    try { app.delete(app.findCollectionByNameOrId(name)); } catch (_) {}
  }
});
