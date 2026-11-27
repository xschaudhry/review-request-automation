# Quality notes: project 09

## Tests (`npm test`)
- **Unit, 14 tests** (`tests/rules.test.js`): phone numbers, skip reasons (BR-02, BR-05), send window and time zones (BR-06), template filling, Twilio auth encoding, happy/recovery routing (BR-03), rating and token validation, 7-day expiry (FR-09), feedback cleaning, dashboard maths (FR-10).
- **End to end, 9 tests** (`tests/e2e.test.js`): start a real PocketBase on a throwaway database with the seed, then run AC-01 to AC-07 through the HTTP API, check that the collections are closed to the public, and check the rate limit.
- Last run 27 Nov 2026: 23 passed, 0 failed.

## Code review (27 Nov 2026)
| # | Finding | Severity | Fix |
|---|---|---|---|
| R1 | The immediate send (delay 0) and the every-minute cron could both pick up the same queued request and text the customer twice | Bug | Each request is now claimed in a transaction (`claim()`), and only the first claim sends |
| R2 | A failed send still marked the customer as "asked", which blocked them for 90 days | Bug | On failure the request is marked `skipped / send_failed` and `last_asked_at` is cleared |
| R3 | Settings: if the saved time zone wasn't in the dropdown, saving silently switched it to UTC | Bug | The saved value is added to the list |
| R4 | The public rating routes had no abuse protection | Risk | PocketBase rate limiter on: 20 requests per minute per IP on `/api/rate/` |
| R5 | A 429 response showed "link isn't valid" | UX | Rating page shows "wait a minute" instead |
| R6 | `pb_hooks/lib/reviews.js` (396 lines) mixed pure rules with database code, so it couldn't be unit tested | Messiest file | Split into `rules.js` (pure, tested in Node) and `reviews.js` (PocketBase) |
| R7 | Variable `call` shadowed a function in `rate.js` | Tidy | Renamed |

Known limits, accepted for the demo:
- In live mode the Twilio call runs inside the "mark done" request, so a slow provider slows that click. A queue worker would fix it.
- Time zones are fixed offsets with no daylight-saving shift.
- The Jobs board loads up to 500 requests at once. That's fine for one small business; larger accounts would need paging.
- The admin session token is kept in `sessionStorage` (cleared when the tab closes). A real deployment should add staff accounts with roles.

## Desktop + mobile defects (found in screenshots, all fixed)
| # | Where | Defect | Fix |
|---|---|---|---|
| D1 | Jobs board | Dark sidebar stopped halfway down on long pages | Sidebar colour runs the full page height |
| D2 | Jobs board | Seeded texts all showed "2 min ago" | Messages get a real `sent_at` |
| D3 | Rating page | "Pick any" hint looked like an option chip | Styled as a hint |
| D4 | Rating page | "Tell us more (optional)" broke onto two lines | Label kept on one line |
| D5 | Rating page | "Pick at least one" error stayed after filling the form | Clears on input |
| D6 | Rating page | "Loved it / Excellent" shown twice when 5 picked | One live label under the stars |
| D7 | Rating page | Fresh page showed all five stars lit | Stars start neutral |
| D8 | Dashboard | "+500% vs last period" on small numbers | Plain difference: "+11 vs previous 30 days" |
| D9 | Message log, phone | Table squeezed the message text to a sliver | Stacked cards on phones |
| D10 | Admin, phone | "Settings" link off-screen | Nav links wrap |
| D11 | Dashboard, phone | Chart panel wider than the screen | Grid column capped |
| D12 | Dashboard, phone | Recent ratings table cramped | Service and tech columns hidden on phones |

Checked at 1440×900 and 390×844 in Edge: no horizontal overflow on any page, no console errors.
