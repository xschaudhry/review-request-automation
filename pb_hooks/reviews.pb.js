/// <reference path="../pb_data/types.d.ts" />
// Hook wiring. Each handler runs in its own JS context, so require() goes inside it.

// FR-02: a job moving to "done" creates its review request.
onRecordAfterUpdateSuccess((e) => {
  const before = e.record.original().getString("status");
  const after = e.record.getString("status");
  if (after === "done" && before !== "done") {
    try {
      require(`${__hooks}/lib/reviews.js`).onJobDone(e.app, e.record);
    } catch (err) {
      e.app.logger().error("review request failed", "job", e.record.id, "error", String(err));
    }
  }
  e.next();
}, "jobs");

// FR-03: send anything queued once its delay has passed.
cronAdd("send_due_review_requests", "* * * * *", () => {
  try {
    require(`${__hooks}/lib/reviews.js`).sendDue($app);
  } catch (err) {
    $app.logger().error("sendDue failed", "error", String(err));
  }
});

// FR-10: dashboard numbers for the last 7, 30 or 90 days, plus the period before.
routerAdd("GET", "/api/board/stats", (e) => {
  const n = Number(e.request.url.query().get("days"));
  const days = [7, 30, 90].includes(n) ? n : 30;
  return e.json(200, require(`${__hooks}/lib/reviews.js`).boardStats(e.app, days));
}, $apis.requireSuperuserAuth());

// Jobs board helper: current message mode, so the page can show the demo badge.
routerAdd("GET", "/api/board/mode", (e) => {
  return e.json(200, { mode: $os.getenv("MESSAGE_MODE") === "live" ? "live" : "demo" });
}, $apis.requireSuperuserAuth());
