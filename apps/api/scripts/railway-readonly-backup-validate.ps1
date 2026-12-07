# Read-only backup + isolated restore + migration validate.
# Production source: set AFTER_READONLY_DATABASE_URL (Railway public URL, read-only user if available).
# If unset, falls back to apps/api/.env DATABASE_URL (must not be used as production proof).

$ErrorActionPreference = 'Stop'
$PgBin = 'C:\Program Files\PostgreSQL\17\bin'
$ApiRoot = Split-Path $PSScriptRoot -Parent
$Work = Join-Path $env:TEMP 'after-railway-backup-validate'
New-Item -ItemType Directory -Force -Path $Work | Out-Null

function Strip-PrismaQuery([string]$Url) {
  return ($Url -split '\?', 2)[0]
}

function Load-DatabaseUrl {
  if ($env:AFTER_READONLY_DATABASE_URL) {
    return (Strip-PrismaQuery $env:AFTER_READONLY_DATABASE_URL.Trim())
  }
  $envFile = Join-Path $ApiRoot '.env'
  $line = Get-Content $envFile | Where-Object { $_ -match '^\s*DATABASE_URL\s*=' } | Select-Object -First 1
  if (-not $line) { throw 'DATABASE_URL ausente' }
  $v = ($line -replace '^\s*DATABASE_URL\s*=\s*', '').Trim().Trim('"').Trim("'")
  return (Strip-PrismaQuery $v)
}

function Parse-Target([string]$Url) {
  $norm = $Url -replace '^postgresql://', 'http://' -replace '^postgres://', 'http://'
  $u = [Uri]$norm
  $db = $u.AbsolutePath.TrimStart('/').Split('?')[0]
  return @{
    Host = $u.Host
    Port = if ($u.Port -gt 0) { $u.Port } else { 5432 }
    Database = $db
    User = [Uri]::UnescapeDataString($u.UserInfo.Split(':')[0])
    Remote = ($u.Host -match 'railway|rlwy|amazonaws|neon|supabase|render')
    Local = ($u.Host -eq 'localhost' -or $u.Host -eq '127.0.0.1')
  }
}

$sourceUrl = Load-DatabaseUrl
$source = Parse-Target $sourceUrl
$stamp = Get-Date -Format 'yyyyMMdd-HHmmss'
$dumpFile = Join-Path $Work "after-readonly-$stamp.dump"
$restoreDb = "after_migration_validate_$stamp".Replace('-', '_').ToLower()

Write-Host ("SOURCE host={0} port={1} db={2} remote={3}" -f $source.Host, $source.Port, $source.Database, $source.Remote)

& "$PgBin\pg_dump.exe" --format=custom --no-owner --no-acl --dbname=$sourceUrl --file=$dumpFile
if ($LASTEXITCODE -ne 0) { throw 'pg_dump falhou' }

$listFile = Join-Path $Work 'restore-list.txt'
& "$PgBin\pg_restore.exe" --list $dumpFile | Set-Content -Encoding utf8 $listFile
if ($LASTEXITCODE -ne 0) { throw 'pg_restore --list falhou' }
$tocLines = (Get-Content $listFile | Measure-Object -Line).Lines

if (-not $source.Local) {
  throw 'Restauração só é permitida após copiar o dump para PostgreSQL local loopback'
}

$adminUrl = ($sourceUrl -replace [regex]::Escape("/$($source.Database)"), '/postgres')
& "$PgBin\psql.exe" $adminUrl -v ON_ERROR_STOP=1 -c "SELECT 1 FROM pg_database WHERE datname = '$restoreDb'" | Out-Null
$exists = & "$PgBin\psql.exe" $adminUrl -tAc "SELECT 1 FROM pg_database WHERE datname = '$restoreDb'"
if ($exists -match '1') { throw "Banco $restoreDb já existe; escolha outro stamp" }
& "$PgBin\psql.exe" $adminUrl -v ON_ERROR_STOP=1 -c "CREATE DATABASE `"$restoreDb`";"

$restoreUrl = ($sourceUrl -replace [regex]::Escape("/$($source.Database)"), "/$restoreDb")
& "$PgBin\pg_restore.exe" --no-owner --no-acl --dbname=$restoreUrl $dumpFile 2>&1 | Out-File (Join-Path $Work 'restore.log')
# pg_restore may exit 1 with warnings; continue if DB has tables
$tableCount = & "$PgBin\psql.exe" $restoreUrl -tAc "SELECT COUNT(*) FROM information_schema.tables WHERE table_schema='public'"
if ([int]$tableCount -lt 5) { throw 'Restauração não criou tabelas suficientes' }

$env:MIGRATION_VALIDATE = 'authorized'
$env:MIGRATION_VALIDATE_DATABASE_URL = $restoreUrl
Push-Location $ApiRoot
node --require ts-node/register/transpile-only (Join-Path $PSScriptRoot 'migration-validate-local.ts')
Pop-Location

Write-Host ("DUMP_FILE={0}" -f $dumpFile)
Write-Host ("RESTORE_DB={0}" -f $restoreDb)
Write-Host ("TOC_LINES={0}" -f $tocLines)
