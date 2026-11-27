# Folder map

PocketBase is used as a prebuilt single binary (v0.40.6, from the official GitHub release, SHA-256 checked against `checksums.txt`). We don't change its Go source. Our code lives in the folders PocketBase loads at startup.

```
09-review-requests/
├── bin/
│   ├── pocketbase.exe          PocketBase v0.40.6, Windows amd64 (not committed; see scripts/get-pocketbase.ps1)
│   └── POCKETBASE-LICENSE.md   MIT licence that ships with PocketBase
├── pb_hooks/                   OUR server code: JS hooks (*.pb.js)
│                                 - job → done trigger (FR-02, FR-03)
│                                 - rating endpoint + routing (FR-06 to FR-09)
│                                 - sending adapter: demo log / Twilio (FR-04)
├── pb_migrations/              OUR schema: collections + API rules as JS migrations (committed)
├── pb_public/                  OUR static pages, served at /
│                                 - rating, thank-you, private feedback (S1 to S4)
│                                 - owner dashboard (S5 to S7)
├── pb_data/                    PocketBase runtime data: SQLite DB, uploads, logs (NOT committed)
├── scripts/
│   ├── get-pocketbase.ps1      downloads + checksum-verifies the binary into bin/
│   └── run.ps1                 starts PocketBase with the folders above
├── tests/                      automated tests for the routing logic (M5)
├── docs/
│   ├── 09-review-requests-FRD.pdf   approved functional requirements (+ FRD.html source)
│   ├── mockups/                original dashboard + phone mockups (HTML source + PNG)
│   ├── folder-map.md           this file
│   └── case-study.md           filled in at the end
├── screenshots/                desktop + mobile proof screenshots
├── PLAN.md · CHECKLIST.md      plan and done-checklist
└── .env.example                placeholders only; real keys go in a local .env
```

## How PocketBase is wired (what matters for this project)
- `serve` starts the API at `http://127.0.0.1:8090/api/`, the admin UI at `/_/`, and serves `pb_public/` at `/`.
- Files in `pb_hooks/` ending in `.pb.js` run inside PocketBase (an embedded JS engine, not Node). They can hook record events (for example "after a job record is updated") and add routes such as `/api/rate/{token}`. On Windows the hooks don't auto-reload, so restart after editing.
- Files in `pb_migrations/` run once, in order, and record the schema in git, so a fresh clone gets the same collections.
- `pb_data/` is created on the first run and holds the database. Delete it to start clean (then re-run the seed).

## Checked on 27 Nov 2026
- `pocketbase.exe --version` → 0.40.6
- `serve` started, `GET /api/health` → `{"message":"API is healthy.","code":200}`
