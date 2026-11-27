/// <reference path="../pb_data/types.d.ts" />
// Public rating routes (M3). No login: the 40-character link token is the only key.
// Responses never include the token, the customer's contact details or record ids.

routerAdd("GET", "/api/rate/{token}", (e) => {
  const lib = require(`${__hooks}/lib/reviews.js`);
  e.response.header().set("Cache-Control", "no-store");
  const r = lib.rateView(e.app, e.request.pathValue("token"));
  return e.json(r.code, r.body);
});

routerAdd("POST", "/api/rate/{token}", (e) => {
  const lib = require(`${__hooks}/lib/reviews.js`);
  const body = e.requestInfo().body || {};
  e.response.header().set("Cache-Control", "no-store");
  const r = lib.submitRating(e.app, e.request.pathValue("token"), body.rating);
  return e.json(r.code, r.body);
});

routerAdd("POST", "/api/rate/{token}/feedback", (e) => {
  const lib = require(`${__hooks}/lib/reviews.js`);
  e.response.header().set("Cache-Control", "no-store");
  const r = lib.submitFeedback(e.app, e.request.pathValue("token"), e.requestInfo().body);
  return e.json(r.code, r.body);
});

routerAdd("POST", "/api/rate/{token}/google", (e) => {
  const lib = require(`${__hooks}/lib/reviews.js`);
  e.response.header().set("Cache-Control", "no-store");
  const r = lib.googleClick(e.app, e.request.pathValue("token"));
  return e.json(r.code, r.body);
});
