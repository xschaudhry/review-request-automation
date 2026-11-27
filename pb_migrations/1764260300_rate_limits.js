/// <reference path="../pb_data/types.d.ts" />
// M5: turn on PocketBase's built-in rate limiter. The public rating routes get a tight
// per-IP limit; the rest keep PocketBase's own defaults.
migrate((app) => {
  const s = app.settings();
  s.rateLimits.enabled = true;
  s.rateLimits.rules = [
    { label: "/api/rate/", maxRequests: 20, duration: 60, audience: "@guest" }, // customers: 20 per minute per IP
    { label: "*:auth", maxRequests: 5, duration: 15 },                         // sign-in attempts
    { label: "*:create", maxRequests: 20, duration: 5 },
    { label: "/api/batch", maxRequests: 3, duration: 1 },
    { label: "/api/", maxRequests: 300, duration: 10 },
  ];
  app.save(s);
}, (app) => {
  const s = app.settings();
  s.rateLimits.enabled = false;
  app.save(s);
});
