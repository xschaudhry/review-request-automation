# Review Request Automation

*Built a review request system for home-service businesses so they stop losing Google reviews to "nobody remembered to ask" and catch unhappy customers before they post 1 star. Used PocketBase, JavaScript hooks and plain HTML/CSS. Result: a working, tested demo in which a finished job triggers the rating text in a median of 5 ms (demo data), and every acceptance test passes.*

Live: not deployed yet · Code: github.com/xschaudhry/review-request-automation (MIT) · Demo video: `docs/demo.mp4` (47 sec)
Built on: [PocketBase](https://github.com/pocketbase/pocketbase) (MIT), credited · TRXmode offer: Google Review Request Automation, $1,500 setup + $500/mo (trxmode.com, checked 27 Nov 2026)

![Owner dashboard](../screenshots/dashboard-desktop.png)

## 1. Context
Home-service businesses such as HVAC, plumbing and electrical win most new customers from Google. Their review count and star rating decide whether they get the call. The work is done at the customer's house, by a tech who is already driving to the next job, so asking for a review depends on someone remembering.

This is portfolio project 9 of 10 at TRXmode AI Systems. Each project is a working demo of one paid TRXmode offer. The demo client, "Peak Comfort HVAC", is fictional, and every number below comes from demo data.

## 2. Problem
- **Reviews aren't asked for consistently.** Asking happens when someone remembers, so happy customers leave without being asked.
- **Unhappy customers go public first.** The owner hears about a late tech or a mess in the garage when the 1-star review appears.
- **No numbers.** The owner can't see how many customers were asked, how many replied, or what's going wrong.
- **The obvious fix is against Google's rules.** Many tools only send happy customers to Google ("review gating"), which Google's review policy doesn't allow.

## 3. Our role
**What we built (our own work):**
- The schema, the demo seed and the rate-limit settings, all as migrations
- Server hooks for the job-done trigger, sending, rating, feedback and stats
- The customer rating page
- Five owner pages: dashboard, jobs, private feedback, message log and settings
- 23 automated tests
- The FRD and the screen designs

**What came from PocketBase:** the database, the REST API, the admin UI, auth, the rate limiter and the JS hook runtime. We use the official binary unchanged.

**Tools:** AI-assisted development with Claude Code. For design research we studied seven Dribbble shots for layout patterns; nothing was copied, and they're credited in the repo. Testing used Edge and Playwright for screenshots and the demo video, and Node's test runner.

## 4. Process
1. **Requirements first.** A Functional Requirements Document with 17 requirements, 7 business rules, 8 acceptance tests and approved mockups came before any code.
2. **Five milestones:** setup → job-done trigger → rating split → dashboard → quality. Each one was tested on a throwaway database and committed separately.

**Decisions and trade-offs**
- **PocketBase instead of a Node + Postgres stack.** One 34 MB binary gives a database, API, admin UI and hooks, so a client install is a download and a script. *Trade-off:* hooks run in an embedded JS engine, not Node, so the pure rules were moved into their own file to be unit tested in Node.
- **No review gating.** Low ratings see the private form first and the manager is alerted, but a small "post publicly" link stays. *Trade-off:* a few unhappy customers may still post publicly. In return the offer stays inside Google's policy, which matters more for a client's listing.
- **Demo mode behind one sending adapter.** Every message goes through a single function: demo mode logs it, live mode sends it with Twilio and retries once. *Trade-off:* the live path is written but not yet tested against a real Twilio account.
- **Tap, then confirm.** Ratings can't be changed once sent, so tapping a star only selects it and the customer presses "Send 5 stars" to submit. This costs one extra tap and prevents accidental 1-star ratings.

**Architecture**

```
Tech marks job done ──▶ PocketBase hook ──▶ checks: opted out? bad number? asked < 90 days?
                                            │ no                     │ yes
                                            ▼                        ▼
                                    queue request (delay, hours)   skip + log reason
                                            ▼
                                 sending adapter (demo log | Twilio)
                                            ▼
                     customer opens /r.html?t=<40-char token>  (rate limited)
                          4–5 ★ ─▶ Google review button      1–3 ★ ─▶ private form + manager alert
                                            ▼
                                 owner dashboard + feedback queue
```

## 5. Solution
- **Jobs board:** kanban columns (Scheduled, In progress, Done). "Mark done" sends the rating text, and the activity feed shows every text logged, skipped or failed.
- **Rating page (phone):** five big stars with a live label and one "Send" button. 4–5 stars lead to a thank-you and a Google button. 1–3 stars lead to one-tap problem chips (late, price, quality, mess, communication), a note, the best time to call and "OK to call me".
- **Owner dashboard:** requests sent, response rate, average rating, Google clicks and open feedback, each compared with the previous period. There's a 6-week chart, recent ratings and the follow-up queue.
- **Private feedback:** new → contacted → resolved, with manager notes and a tap-to-call number.
- **Settings:** business details, the Google link, send delay and hours, time zone, manager contact, and message wording with a live SMS preview.
- **Safety:** one request per job and one rating per link (transactions plus unique indexes), 7-day link expiry, and no customer contact details in public responses. The rating route allows 20 requests per minute per IP, and opted-out customers and invalid numbers are skipped.

![Customer screens](../screenshots/rate-screens.png)

## 6. Result
All figures come from demo data on a local laptop. There are no real customers.

| What | Result |
|---|---|
| Job marked done → request created and text logged | median **5 ms**, max 49 ms (8 runs, demo mode, excludes SMS delivery) |
| Open the rating link and submit a rating | median **6 ms** (8 runs) |
| Automated tests | **23 / 23 pass** (14 unit, 9 end-to-end covering AC-01 to AC-07, closed data, rate limit) |
| Dashboard accuracy (AC-07) | Matches a hand count of the raw records for 7, 30 and 90 days |
| Bugs found in code review and fixed | 3: a possible double text, a failed send blocking a customer for 90 days, a silent time-zone reset |
| Layout defects found on desktop and phone, fixed | 12, with no sideways scrolling at 390 px and no console errors |
| Fresh install from the README | Works: clone → download script → 23/23 tests pass |

**Not measured yet:** real response rates, how many more Google reviews a business gets, SMS delivery in live mode, and behaviour under real traffic. All of these need a pilot with a real business.

## 7. Next steps
- Pilot with one real business and measure reviews per month before and after.
- Test live mode against a Twilio account, then add inbound "STOP" handling (FR-15).
- Send one reminder after 2 days with no rating (FR-14), and add CSV export (FR-17).
- Add staff accounts with roles (tech, office, owner) instead of one admin login.
- Move sending to a background queue so a slow SMS provider never slows the "Mark done" click.
- Handle daylight saving time properly, instead of fixed UTC offsets.
