# Downloads PocketBase into bin/ and checks its SHA-256 against the official checksums.txt.
$ErrorActionPreference = 'Stop'
$Version = '0.40.6'
$Root = Split-Path -Parent $PSScriptRoot
$Bin = Join-Path $Root 'bin'
$Tmp = Join-Path ([IO.Path]::GetTempPath()) "pocketbase-$Version"
$Zip = "pocketbase_${Version}_windows_amd64.zip"
$Base = "https://github.com/pocketbase/pocketbase/releases/download/v$Version"

New-Item -ItemType Directory -Force $Bin, $Tmp | Out-Null
Invoke-WebRequest "$Base/$Zip" -OutFile (Join-Path $Tmp $Zip)
Invoke-WebRequest "$Base/checksums.txt" -OutFile (Join-Path $Tmp 'checksums.txt')

$expected = (Select-String -Path (Join-Path $Tmp 'checksums.txt') -Pattern $Zip).Line.Split(' ')[0]
$actual = (Get-FileHash (Join-Path $Tmp $Zip) -Algorithm SHA256).Hash.ToLower()
if ($expected -ne $actual) { throw "Checksum mismatch for $Zip" }

Expand-Archive (Join-Path $Tmp $Zip) -DestinationPath $Tmp -Force
Copy-Item (Join-Path $Tmp 'pocketbase.exe') $Bin -Force
Copy-Item (Join-Path $Tmp 'LICENSE.md') (Join-Path $Bin 'POCKETBASE-LICENSE.md') -Force
Remove-Item $Tmp -Recurse -Force
& (Join-Path $Bin 'pocketbase.exe') --version
