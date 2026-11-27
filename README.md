# Review Request Automation (TRXmode portfolio, project 09)

When a job is marked done, the customer gets a one-tap rating link. Happy customers get a Google review button. Unhappy customers get a private feedback form, and the manager is alerted. An owner dashboard shows the numbers.

**Status:** in progress (milestone 1 of 5). Demo data only: "Peak Comfort HVAC" is a fictional company.

## Built on
[PocketBase](https://github.com/pocketbase/pocketbase) by Gani Georgiev and contributors, MIT licence (`bin/POCKETBASE-LICENSE.md`). PocketBase supplies the database, auth, admin UI and hook runtime. The hooks, schema, pages and dashboard in this repo are our own work.

## Run it (Windows)
```powershell
.\scripts\get-pocketbase.ps1   # downloads PocketBase v0.40.6 and checks its SHA-256
.\scripts\run.ps1              # http://127.0.0.1:8090  ·  admin UI at /_/
```
Copy `.env.example` to `.env` for local settings. Messages are only logged unless `MESSAGE_MODE=live`.

## Docs
- Requirements: `docs/09-review-requests-FRD.pdf`
- Folder map: `docs/folder-map.md`
- Plan: `PLAN.md`
