# ==========================================
# deploy.ps1 — Siapkan folder deploy untuk Rumahweb cPanel
# Jalankan: .\deploy.ps1
# Output:  deploy-rumahweb/ (siap zip & upload ke public_html)
# ==========================================

$ErrorActionPreference = 'Stop'
$deployDir = 'deploy-rumahweb'

Write-Host "`n[1/4] Building Astro..." -ForegroundColor Cyan
npm run build
if ($LASTEXITCODE -ne 0) { Write-Host "Build gagal!" -ForegroundColor Red; exit 1 }

Write-Host "[2/4] Menyiapkan folder deploy..." -ForegroundColor Cyan
if (Test-Path $deployDir) { Remove-Item $deployDir -Recurse -Force }
New-Item -ItemType Directory -Path $deployDir | Out-Null

# Copy Astro build output (HTML, JS, CSS, images)
Copy-Item -Path dist\* -Destination $deployDir -Recurse -Force

# Copy backend PHP API
Copy-Item -Path api -Destination $deployDir -Recurse -Force

# Copy uploads folder (kosong, tapi struktur harus ada)
New-Item -ItemType Directory -Path "$deployDir\uploads\attachments" -Force | Out-Null

# Copy .htaccess production
Copy-Item -Path .htaccess -Destination $deployDir -Force

# Copy robots.txt dan sitemap jika ada di public/
if (Test-Path public\robots.txt) { Copy-Item public\robots.txt $deployDir -Force }
if (Test-Path public\sitemap.xml) { Copy-Item public\sitemap.xml $deployDir -Force }

# Copy favicon
if (Test-Path public\favicon.png) { Copy-Item public\favicon.png $deployDir -Force }
if (Test-Path favicon.png) { Copy-Item favicon.png $deployDir -Force }

Write-Host "[3/4] Membuat .env.example di folder deploy..." -ForegroundColor Cyan
if (Test-Path .env.example) { Copy-Item .env.example "$deployDir\.env.example" -Force }

Write-Host "[4/4] Membuat zip..." -ForegroundColor Cyan
$zipFile = "deploy-rumahweb.zip"
if (Test-Path $zipFile) { Remove-Item $zipFile -Force }
Compress-Archive -Path "$deployDir\*" -DestinationPath $zipFile -Force

Write-Host "`n✅ Deploy siap!" -ForegroundColor Green
Write-Host "   Folder : $deployDir/"
Write-Host "   Zip    : $zipFile"
Write-Host ""
Write-Host "Langkah selanjutnya:" -ForegroundColor Yellow
Write-Host "  1. Upload $zipFile ke public_html di cPanel Rumahweb"
Write-Host "  2. Extract zip di cPanel File Manager"
Write-Host "  3. Pastikan .env sudah ada di public_html (isi dari .env.example)"
Write-Host "  4. Pastikan uploads/attachments/ writeable (chmod 755)"
Write-Host ""
