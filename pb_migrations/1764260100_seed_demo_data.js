/// <reference path="../pb_data/types.d.ts" />
// Demo data for "Peak Comfort HVAC" (fictional, FR-16). Phone numbers use the
// reserved 555-01xx fictional range. Dates are relative to the first run.

migrate((app) => {
  const DAY = 86400000;
  const now = Date.now();
  const iso = (ms) => new Date(ms).toISOString();
  const col = (n) => app.findCollectionByNameOrId(n);
  const make = (name, data) => {
    const r = new Record(col(name));
    for (const k in data) r.set(k, data[k]);
    app.save(r);
    return r;
  };

  make("settings", {
    business_name: "Peak Comfort HVAC",
    business_phone: "+13135550100",
    google_review_url: "https://example.com/peak-comfort-hvac-google-review-demo",
    delay_minutes: 0,          // demo: send straight away (FRD D-3: 120 in real use)
    send_start_hour: 0,        // demo: any hour (real default 9 to 20, BR-06)
    send_end_hour: 24,
    utc_offset_minutes: -300,  // US Eastern, standard time
    manager_phone: "+13135550101",
    manager_email: "manager@example.com",
    tpl_request: "Hi {first_name}, thanks for choosing {business_name} today. How did {tech_name} do? Tap to rate (takes 5 sec): {link}  Reply STOP to opt out.",
    tpl_reminder: "Hi {first_name}, quick one: how was your {service} visit? {link}",
    tpl_alert: "Low rating: {rating}/5 from {customer} ({service}, {tech_name}). Details: {dashboard_link}",
  });

  // [name, opted_out, mobile override]
  const people = [
    ["Maria Rodriguez"], ["James Turner"], ["Aisha Khan"], ["Ben Walker"], ["Priya Shah"],
    ["Tom Hughes"], ["Grace Lee"], ["Omar Haddad"], ["Lucy Bennett"], ["Daniel Kim"],
    ["Nora Fischer"], ["Sam Ortiz"], ["Hannah Price"], ["Victor Mensah"], ["Ella Novak"],
    ["Ravi Patel"], ["Chloe Martin"], ["Marcus Reed", true], ["Ivy Chen", false, "12345"], ["Leo Brooks"],
  ];
  const customers = people.map((p, i) => make("customers", {
    name: p[0],
    mobile: p[2] || "+1313555" + String(110 + i).padStart(4, "0"),
    email: p[0].toLowerCase().replace(" ", ".") + "@example.com",
    opted_out: !!p[1],
  }));

  const services = ["AC tune-up", "Furnace repair", "New install", "Duct cleaning", "Thermostat install", "Heat pump service", "AC repair"];
  const techs = ["Dev", "Luis", "Sam", "Ana"];

  // Finished jobs with history: [customer idx, days ago, outcome, rating, feedback text]
  const history = [
    [0, 1, "rated", 5], [1, 2, "rated", 2, "Tech was two hours late and didn't call ahead. Furnace works now though."],
    [2, 3, "rated", 4], [3, 4, "sent"], [4, 6, "rated", 3, "Quote was higher than the phone estimate. Would like someone to explain it."],
    [5, 8, "rated", 1, "Left a mess in the garage."], [6, 10, "rated", 5], [7, 13, "rated", 5],
    [8, 17, "rated", 4], [9, 20, "rated", 5], [10, 24, "rated", 5], [11, 29, "expired"],
    [12, 33, "rated", 4], [13, 38, "sent"],
  ];
  const fbStatus = ["new", "new", "contacted"];
  let fbCount = 0;

  history.forEach((h, i) => {
    const [ci, daysAgo, outcome, rating, text] = h;
    const c = customers[ci];
    const doneAt = now - daysAgo * DAY - 3 * 3600000;
    const job = make("jobs", {
      customer: c.id, service_type: services[i % services.length], tech_name: techs[i % techs.length],
      scheduled_at: iso(doneAt - 2 * 3600000), status: "done", done_at: iso(doneAt),
    });
    const rr = make("review_requests", {
      job: job.id, customer: c.id, token: $security.randomString(40),
      status: outcome, send_at: iso(doneAt), sent_at: iso(doneAt),
      rating: rating || 0, rated_at: rating ? iso(doneAt + 40 * 60000) : "",
      google_clicked: rating >= 4 && i % 5 !== 2,
    });
    c.set("last_asked_at", iso(doneAt));
    app.save(c);
    const first = c.getString("name").split(" ")[0];
    make("messages", {
      review_request: rr.id, to: c.getString("mobile"), channel: "sms", purpose: "request", mode: "demo", status: "logged", sent_at: iso(doneAt),
      body: `Hi ${first}, thanks for choosing Peak Comfort HVAC today. How did ${job.getString("tech_name")} do? Tap to rate (takes 5 sec): [demo link]  Reply STOP to opt out.`,
    });
    if (rating && rating <= 3) {
      make("feedback", {
        review_request: rr.id, what_went_wrong: text, best_time: ["evening", "morning", "afternoon"][fbCount],
        ok_to_call: true, status: fbStatus[fbCount],
        manager_note: fbStatus[fbCount] === "contacted" ? "Refund on cleaning fee offered." : "",
      });
      make("messages", {
        review_request: rr.id, to: "+13135550101", channel: "sms", purpose: "alert", mode: "demo", status: "logged", sent_at: iso(doneAt + 40 * 60000),
        body: `Low rating: ${rating}/5 from ${c.getString("name")} (${job.getString("service_type")}, ${job.getString("tech_name")}). Details: [dashboard link]`,
      });
      fbCount++;
    }
  });

  // Open jobs to try "Mark done" on. Index 17 is opted out, 18 has an invalid number (AC-06, BR-05).
  const open = [[14, "in_progress", 0], [15, "in_progress", 0], [17, "in_progress", 0], [18, "scheduled", 1], [16, "scheduled", 1], [19, "scheduled", 2]];
  open.forEach((o, i) => {
    make("jobs", {
      customer: customers[o[0]].id, service_type: services[(i + 3) % services.length], tech_name: techs[(i + 1) % techs.length],
      scheduled_at: iso(now + o[2] * DAY + (i - 2) * 3600000), status: o[1],
    });
  });
}, (app) => {
  for (const name of ["messages", "feedback", "review_requests", "jobs", "customers", "settings"]) {
    app.db().newQuery(`DELETE FROM ${name}`).execute();
  }
});
