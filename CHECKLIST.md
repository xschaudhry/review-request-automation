# Project 09: Review Request automation: checklist

Source repo: https://github.com/pocketbase/pocketbase · Offer it proves: Google Review Request Automation ($1,500 setup, $500/mo) · Started: 2026-11-27 · Finished: <date>

## 0. FRD
- [x] FRD with mockups written and approved by owner (27 Nov 2026): `docs/09-review-requests-FRD.pdf`

## 1. Plan
- [x] Source running, folder map written (`docs/folder-map.md`). PocketBase used as the official v0.40.6 binary, checksum-verified; Go source not cloned since we don't change it
- [x] Scope written (in the approved FRD, sections 4, 5 and 11)
- [x] `PLAN.md` with 5 steps
- [x] Repo created, first commit

## 2. Build
- [x] Branding, demo data and copy replaced (Peak Comfort HVAC seed, Dribbble-informed original UI)
- [x] Feature 1 working end to end: job done → request → text logged (AC-01, AC-02, AC-06 + invalid number pass, 27 Nov 2026)
- [x] Feature 2 working: rating page, 4–5 → Google, 1–3 → private form + manager alert, one rating per link, 7-day expiry (AC-03, AC-04, AC-05 pass, 27 Nov 2026)
- [x] Feature 3 working: dashboard, private feedback queue, message log, settings (AC-07 numbers match a hand count, AC-08 no overflow at 390px, 27 Nov 2026)
- [x] Commits are small and clearly named (one per milestone, each with what changed and what was tested)

## 3. Quality
- [x] Validation and error handling (ratings, feedback, tokens, settings; friendly 400/404/409/410/429 screens)
- [x] 5+ automated tests passing: 23 (14 unit, 9 end-to-end), `npm test`
- [x] Code review pass done, messiest file refactored (7 findings, 3 real bugs fixed; reviews.js split into rules.js + reviews.js; see docs/quality.md)
- [x] Desktop + mobile tested, 12 defects logged, all fixed (docs/quality.md)

## 4. Publish
- [x] No secrets or dead code in the repo, `.env.example` only (scanned 27 Nov 2026)
- [ ] README: what, stack, install, screenshots, live link, source credit (done except the live link, which waits for deploy approval)
- [x] Install steps tested in a clean folder (fresh clone → get-pocketbase.ps1 → 23/23 tests pass)
- [ ] Deployed (owner approved), checked on a phone: WAITING FOR OWNER (GitHub account + host, decision D-4)
- [x] Demo recorded: docs/demo.mp4, 47 sec with captions

## 5. Document
- [x] Case study drafted (7 sections), every claim checked (price re-checked on trxmode.com 27 Nov 2026; timings measured on demo data and labelled)
- [x] `docs/09-review-requests-case-study.pdf` exported (5 pages, from docs/case-study.html)

## 6. Portfolio + CV
- [x] `portfolio/projects.json` entry added (live and code links pending deploy)
- [x] `cv/master-cv.md` bullet(s) added, ATS check done (3 bullets; plain text, standard headings, no symbols, untested Twilio left out)
- [x] CV PDF re-exported (cv/master-cv.pdf, 1 page, text-based; personal details still placeholders for the owner)
- [x] `portfolio/CHANGELOG.md` line added

## 7. Share + review
- [x] LinkedIn post drafted (owner posts): docs/linkedin-post.md, attach docs/demo.mp4
- [x] Review note in `REVIEWS.md` (week ending 29 Nov 2026)
