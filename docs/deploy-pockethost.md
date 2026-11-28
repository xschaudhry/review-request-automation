# Deploy the live demo on PocketHost (free tier)

PocketHost runs PocketBase for you. Our app is just three folders (`pb_hooks`, `pb_migrations`, `pb_public`), so a deploy means creating an instance, uploading the folders and setting two variables.

PocketHost's screens and version list change over time. If a step below doesn't match what you see, follow PocketHost's own docs at pockethost.io/docs and keep the same idea.

## 1. Create the instance (you)
1. Sign up at **pockethost.io** with chaudhry@trxmode.com and choose the free plan.
2. Create a new instance and name it, for example `peak-comfort-demo`. Your URL becomes `https://peak-comfort-demo.pockethost.io`.
3. Pick the **PocketBase version**. Choose **0.40.x** if it's offered. If not, pick the newest version and tell me which one, because the hook code targets 0.40.

## 2. Set the environment variables
In the instance settings, under environment variables or secrets, add:

| Name | Value |
|---|---|
| `MESSAGE_MODE` | `demo` |
| `APP_BASE_URL` | `https://peak-comfort-demo.pockethost.io` (your real instance URL, no slash at the end) |

Don't add Twilio keys. The public demo stays in demo mode, so texts are logged, never sent.

## 3. Upload the app
Upload the three folders from `dist/pockethost-upload.zip` (or from the repo) into the instance, using PocketHost's FTP access (shown in the instance dashboard):

```
pb_hooks/        → pb_hooks/
pb_migrations/   → pb_migrations/
pb_public/       → pb_public/
```
Don't upload `pb_data`. PocketHost creates it, and the migrations fill it with the demo data on first start.

Then **restart the instance** so the hooks and migrations load.

## 4. Create the admin account
Open `https://<your-instance>.pockethost.io/_/` and create the superuser. Use a new, strong password that you don't use anywhere else. Never paste it into chat or into a file.

## 5. Check it (then tell me the URL and I'll verify)
- `https://<your-instance>.pockethost.io/api/health` returns "API is healthy".
- `https://<your-instance>.pockethost.io/` opens the sign-in page. Sign in, and the dashboard shows the Peak Comfort demo data.
- On **Jobs**, mark a job done, open the rating link from Review activity **on your phone**, and rate it.
- On **Settings**, the business name shows Peak Comfort HVAC.

## Notes
- The free tier can sleep when idle, so the first visit after a while may be slow.
- Visitors without the admin login only see the sign-in page and rating links. For portfolio viewers, share the demo video and the repo, or a fresh rating link.
- To reset the demo data: stop the instance, delete its `pb_data`, start it again.
