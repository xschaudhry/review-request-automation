# Starts PocketBase with this project's folders. Admin UI: http://127.0.0.1:8090/_/
$Root = Split-Path -Parent $PSScriptRoot
Set-Location $Root
& .\bin\pocketbase.exe serve `
  --dir=pb_data `
  --hooksDir=pb_hooks `
  --migrationsDir=pb_migrations `
  --publicDir=pb_public `
  --http=127.0.0.1:8090
