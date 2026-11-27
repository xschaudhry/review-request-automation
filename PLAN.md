# Project 09: Review Request automation: plan

Built on: [PocketBase](https://github.com/pocketbase/pocketbase) (MIT), credited in the README.
Offer it proves: Google Review Request Automation ($1,500 setup, $500/mo; re-check trxmode.com/home-page before quoting).
Demo company: Peak Comfort HVAC (fictional). Demo data only.

## The flow
1. A tech marks a job **done** in the admin/dashboard.
2. PocketBase hook creates a `review_request` and sends the customer a text: "How did we do? Reply 1–5" (or a link to a 1-tap rating page).
3. Customer rates.
   - **4–5 stars** → gets the Google review link.
   - **1–3 stars** → gets a private feedback form; the manager gets an alert. No Google link.
4. Dashboard shows sent / rated / sent-to-Google / private-feedback counts and the average rating.

## Scope
In:
- PocketBase single binary as backend + admin UI. Collections: `customers`, `jobs`, `review_requests`, `feedback`, `outbox` (every message the system "sends").
- JS hooks in `pb_hooks/` for the job-done trigger and the rating routing.
- Static pages in `pb_public/`: rating page (1–5 tap), private feedback form, owner dashboard. Mobile first.
- Messaging behind one adapter: **mock by default** (writes to `outbox`, shown in the dashboard), Twilio optional via `.env`.
- Seed script with ~20 fictional jobs.

Out (for now): real SMS sending in the public demo, multi-location, review-reply AI, reminders for non-responders (listed as next step).

## 5 milestones
1. **Setup**: download PocketBase, run it, write `docs/folder-map.md`, git init, first commit.
2. **Feature 1: trigger**: collections + migration, job→done hook creates the request and an outbox message, seed data.
3. **Feature 2: routing**: rating page and endpoint; 4–5 → Google link, 1–3 → private form + manager alert; one rating per request (token, expiry).
4. **Feature 3: dashboard**: counts, average rating, outbox log, private feedback list.
5. **Quality + publish prep**: 5+ tests on the routing logic, validation, mobile check, README, `.env.example`. Deploy and push only after owner OK.

## Decisions (FRD approved 27 Nov 2026, defaults accepted)
- D-1: low-rating screen keeps a small public review link (BR-04, avoids review gating).
- D-2: simulated messaging in the demo.
- D-3: 2-hour send delay (0 in demo mode).
- D-4: GitHub account and host decided at milestone 5.

Full requirements: `docs/09-review-requests-FRD.pdf`.
