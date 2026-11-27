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
- [ ] Commits are small and clearly named

## 3. Quality
- [ ] Validation and error handling
- [ ] 5+ automated tests passing
- [ ] Code review pass done, messiest file refactored
- [ ] Desktop + mobile tested, 5 defects logged, top 3 fixed

## 4. Publish
- [ ] No secrets or dead code in the repo, `.env.example` only
- [ ] README: what, stack, install, screenshots, live link, source credit
- [ ] Install steps tested in a clean folder
- [ ] Deployed (owner approved), checked on a phone
- [ ] 60-second demo recorded

## 5. Document
- [ ] Case study drafted (7 sections), every claim checked
- [ ] `docs/09-review-requests-case-study.pdf` exported

## 6. Portfolio + CV
- [ ] `portfolio/projects.json` entry added
- [ ] `cv/master-cv.md` bullet(s) added, ATS check done
- [ ] CV PDF re-exported
- [ ] `portfolio/CHANGELOG.md` line added

## 7. Share + review
- [ ] LinkedIn post drafted (owner posts)
- [ ] Review note in `REVIEWS.md`
