# Starts PocketBase with this project's folders. Admin UI: http://127.0.0.1:8090/_/
# Jobs board: http://127.0.0.1:8090/jobs.html
$Root = Split-Path -Parent $PSScriptRoot
Set-Location $Root

# Load .env (KEY=value lines) into this process only, so the hooks can read it.
$envFile = Join-Path $Root '.env'
if (Test-Path $envFile) {
  foreach ($line in Get-Content $envFile) {
    if ($line -match '^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)\s*$') {
      [Environment]::SetEnvironmentVariable($Matches[1], $Matches[2].Trim('"', "'"), 'Process')
    }
  }
}

& .\bin\pocketbase.exe serve `
  --dir=pb_data `
  --hooksDir=pb_hooks `
  --migrationsDir=pb_migrations `
  --publicDir=pb_public `
  --http=127.0.0.1:8090
