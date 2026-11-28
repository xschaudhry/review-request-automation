# Review Request Automation

**Turn finished jobs into Google reviews, and catch unhappy customers before they post.**

When a tech marks a job done, the customer gets a text with a one-tap rating link. Happy customers (4–5 stars) get a Google review button. Unhappy customers (1–3 stars) get a short private form, and the manager is alerted straight away so they can call and fix it. An owner dashboard shows requests, response rate, average rating, Google clicks and open feedback.

Built by TRXmode AI Systems as portfolio project 09 of 10. It's a working demo of our *Google Review Request Automation* offer for service businesses. **All data is demo data:** "Peak Comfort HVAC" is a fictional company and the phone numbers use the reserved 555-01xx range.

![Owner dashboard](screenshots/dashboard-desktop.png)

| Customer screens (phone) | Jobs board |
|---|---|
| ![Rating screens](screenshots/rate-screens.png) | ![Jobs board](screenshots/jobs-desktop.png) |

Demo video (60 sec): [`docs/demo.mp4`](docs/demo.mp4) · Live demo: *not deployed yet* · Requirements: [`docs/09-review-requests-FRD.pdf`](docs/09-review-requests-FRD.pdf)

## How it works

```mermaid
flowchart LR
  A[Tech marks job done] --> B{Can we ask?}
  B -- opted out / bad number / asked in last 90 days --> S[Skip and log reason]
  B -- yes --> C[Queue request<br/>after send delay, inside send hours]
  C --> D[Text with one-tap link]
  D --> E{Customer rating}
  E -- 4-5 stars --> G[Thank-you + Google review button]
  E -- 1-3 stars --> P[Private feedback form]
  P --> M[Manager alert + feedback queue]
  G --> K[Dashboard]
  M --> K
```

- **One request per job, one rating per link.** A unique index and a transaction stop doubles, even if a customer taps twice.
- **Links expire after 7 days.** Tokens are 40 random characters. The public routes never return the token, the customer's contact details or record ids, and they're rate limited to 20 requests per minute per IP.
- **No review gating.** Unhappy customers see the private form first, but a small "post publicly" link stays. Google's review policy doesn't allow asking only happy customers.
- **Demo mode by default.** Texts are written to the message log instead of being sent. Set `MESSAGE_MODE=live` with Twilio keys to send real SMS (this path is written but hasn't been tested against a live Twilio account).

## Stack
- [PocketBase](https://github.com/pocketbase/pocketbase) v0.40.6: SQLite database, REST API, admin UI and a JS hook runtime in one binary
- Server logic: PocketBase JS hooks (`pb_hooks/`), schema and seed as migrations (`pb_migrations/`)
- Front end: plain HTML, CSS and JavaScript (`pb_public/`), no build step
- Tests: Node's built-in test runner, no dependencies

## Run it locally (Windows)
```powershell
.\scripts\get-pocketbase.ps1   # downloads PocketBase v0.40.6 into bin/ and checks its SHA-256
.\scripts\run.ps1              # starts on http://127.0.0.1:8090
```
1. The first start prints a setup link in the terminal. Open it and create your admin account.
2. Open http://127.0.0.1:8090 and sign in. The demo data loads on first run.
3. On **Jobs**, press **Mark done** on a job in progress. The rating text appears in Review activity. Open its link to rate.

On macOS or Linux, download the matching PocketBase build into `bin/` and run the same `serve` command as `scripts/run.ps1`.

### Configuration
Copy `.env.example` to `.env` (it's git-ignored). `run.ps1` loads it.

| Variable | Default | Purpose |
|---|---|---|
| `MESSAGE_MODE` | `demo` | `demo` logs texts; `live` sends with Twilio |
| `TWILIO_ACCOUNT_SID`, `TWILIO_AUTH_TOKEN`, `TWILIO_FROM_NUMBER` | none | Only for live mode |
| `APP_BASE_URL` | `http://127.0.0.1:8090` | Base of the rating links in texts |

Business name, Google review link, send delay and hours, manager contact and message wording are edited on the **Settings** page.

## Tests
```powershell
npm test            # all 23 tests
npm run test:unit   # 14 unit tests on the business rules
npm run test:e2e    # 9 end-to-end tests: starts PocketBase on a throwaway database
```
The end-to-end tests cover every acceptance criterion in the FRD (AC-01 to AC-07), plus closed collections and the rate limit. Review findings and fixed defects are in [`docs/quality.md`](docs/quality.md).

## Project layout
```
pb_hooks/lib/rules.js     pure business rules (unit tested)
pb_hooks/lib/reviews.js   database + messaging logic
pb_hooks/*.pb.js          hook and route wiring
pb_migrations/            schema, demo seed, rate limits
pb_public/                rating page (r.html) and owner pages (dashboard, jobs, feedback, messages, settings)
tests/                    unit + end-to-end tests
docs/                     FRD, mockups, folder map, quality notes, demo video
```
More detail: [`docs/folder-map.md`](docs/folder-map.md).

## Credits
- **PocketBase** by Gani Georgiev and contributors, MIT licence (`bin/POCKETBASE-LICENSE.md`). PocketBase provides the database, API, admin UI and hook runtime. The hooks, schema, pages, tests and design in this repo are our own work.
- **Design references:** the screens are original designs. Layout patterns were studied from Dribbble shots, listed in [`docs/folder-map.md`](docs/folder-map.md). Nothing was copied.

## Not built yet
- Reminder for customers who don't rate within 2 days (FR-14)
- Opt-out by replying STOP to the text (FR-15): needs an inbound SMS webhook in live mode. The opt-out flag can be set by hand today.
- CSV export (FR-17)
- Staff accounts with roles (only the admin account can sign in today)

## Licence
[MIT](LICENSE) © 2026 TRXmode AI Systems (Wolfpack Ventures LLC). PocketBase keeps its own MIT licence.
