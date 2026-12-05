# Prints the CV and cover letter sources in cv-src/ to the PDFs linked from the website.
# Usage (from the repo root):  pwsh scripts/build-pdfs.ps1
$ErrorActionPreference = 'Stop'

$root = Split-Path -Parent $PSScriptRoot
$edge = @(
  "${env:ProgramFiles(x86)}\Microsoft\Edge\Application\msedge.exe",
  "$env:ProgramFiles\Microsoft\Edge\Application\msedge.exe"
) | Where-Object { Test-Path $_ } | Select-Object -First 1
if (-not $edge) { throw 'Microsoft Edge not found.' }

$profileDir = Join-Path ([IO.Path]::GetTempPath()) 'cv-pdf-edge-profile'

$jobs = [ordered]@{
  'cv-en.html'     = 'assets/pdf/ResumeMattia.pdf'
  'cv-it.html'     = 'assets/pdf/CV-MeneghinMattia.pdf'
  'letter-en.html' = 'assets/pdf/PresentationLetter-EN.pdf'
  'letter-it.html' = 'assets/pdf/Lettera-Presentazione-IT.pdf'
}

foreach ($src in $jobs.Keys) {
  $in = Join-Path $root "cv-src/$src"
  $out = Join-Path $root $jobs[$src]
  $tmp = "$out.tmp"
  $url = ([Uri]$in).AbsoluteUri
  Remove-Item $tmp -ErrorAction SilentlyContinue
  $p = Start-Process -FilePath $edge -PassThru -Wait -ArgumentList @(
    '--headless', '--disable-gpu', '--no-first-run', '--no-default-browser-check',
    "--user-data-dir=$profileDir", '--no-pdf-header-footer', '--print-to-pdf-no-header',
    "--print-to-pdf=$tmp", $url
  )
  if (-not (Test-Path $tmp) -or (Get-Item $tmp).Length -lt 10KB) { throw "Failed to print $src (exit $($p.ExitCode))" }
  Move-Item -Force $tmp $out
  Write-Host ("{0} -> {1} ({2:N0} KB)" -f $src, $jobs[$src], ((Get-Item $out).Length / 1KB))
}
