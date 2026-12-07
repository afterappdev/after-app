param(
  [string]$Target = "D:\ARQUIVOS PEPE\AFTER\publicacao-site-bootstrap"
)

$ErrorActionPreference = "Stop"
$Repo = Resolve-Path (Join-Path $PSScriptRoot "..\..\..")
$MobileWeb = Join-Path $Repo "apps\mobile\build\web"
$AdminWeb = Join-Path $Repo "apps\admin_mobile\build\web"
$BaixarSrc = Join-Path $Repo "apps\mobile\web\baixar"
$AppWeb = "D:\ARQUIVOS PEPE\AFTER\codigo\AFTER-after-web-bootstrap\apps\web\dist"

foreach ($p in @($MobileWeb, $AdminWeb, $BaixarSrc, $AppWeb, $Target)) {
  if (-not (Test-Path $p)) { throw "Missing path: $p" }
}

function Sync-Robocopy($src, $dest) {
  robocopy $src $dest /E /NFL /NDL /NJH /NJS /nc /ns /np | Out-Null
  if ($LASTEXITCODE -ge 8) { throw "robocopy failed $src -> $dest (exit $LASTEXITCODE)" }
}

# Raiz = landing Flutter (não apaga admin/app/baixar no destino)
Get-ChildItem $MobileWeb -File | ForEach-Object {
  Copy-Item $_.FullName (Join-Path $Target $_.Name) -Force
}
Sync-Robocopy (Join-Path $MobileWeb "assets") (Join-Path $Target "assets")
Sync-Robocopy (Join-Path $MobileWeb "canvaskit") (Join-Path $Target "canvaskit")
Sync-Robocopy (Join-Path $MobileWeb "icons") (Join-Path $Target "icons")

Sync-Robocopy $AdminWeb (Join-Path $Target "admin")
Sync-Robocopy $AppWeb (Join-Path $Target "app")
Sync-Robocopy $BaixarSrc (Join-Path $Target "baixar")

$redirects = "/admin /admin/ 301`n/baixar /baixar/ 301`n"
Set-Content -Path (Join-Path $Target "_redirects") -Value $redirects -Encoding utf8 -NoNewline

$ts = Get-Date -Format "yyyy-MM-dd HH:mm"
Set-Content -Path (Join-Path $Target "PACKAGE_STAMP.txt") -Value @(
  "publicacao-site-bootstrap conjunto"
  "$ts -03:00"
  "root=apps/mobile flutter landing"
  "app=AFTER-after-web-bootstrap vite (perfis-padrao)"
  "admin=apps/admin_mobile"
) -Encoding utf8

Set-Content -Path (Join-Path $Target "app\BUILD_STAMP.txt") -Value @(
  "after web vite"
  "$ts -03:00"
  "perfis-padrao-reivindicar-home-legenda"
) -Encoding utf8

Set-Content -Path (Join-Path $Target "admin\BUILD_STAMP.txt") -Value @(
  "admin_mobile web build"
  "$ts -03:00"
  "base-href=/admin/"
  "perfis-padrao-api-admin"
) -Encoding utf8

Write-Host "Assembled -> $Target"