# ==========================================
# deploy.ps1 — Siapkan paket upload ke cPanel Rumahweb
# Jalankan : .\deploy.ps1
# Output   : deploy-rumahweb/  +  deploy-rumahweb.zip
# ==========================================
# Catatan: isi public/ (css, js, gambar, robots.txt, sitemap.xml, favicon)
# sudah ikut ke dist/ lewat `astro build`, jadi tidak perlu disalin manual.
# ==========================================

$ErrorActionPreference = 'Stop'
$deployDir = 'deploy-rumahweb'

# --- 1. Build ---
Write-Host "`n[1/4] Building Astro + Tailwind..." -ForegroundColor Cyan
npm run build   # prebuild otomatis menjalankan build:css
if ($LASTEXITCODE -ne 0) { Write-Host "Build gagal!" -ForegroundColor Red; exit 1 }

# --- 2. Susun folder deploy ---
Write-Host "[2/4] Menyiapkan folder deploy..." -ForegroundColor Cyan
if (Test-Path $deployDir) { Remove-Item $deployDir -Recurse -Force }
New-Item -ItemType Directory -Path $deployDir | Out-Null

# Hasil build Astro
Copy-Item -Path dist\* -Destination $deployDir -Recurse -Force

# Backend PHP API
Copy-Item -Path api -Destination $deployDir -Recurse -Force
Remove-Item -Path "$deployDir\api\setup-admin.php" -Force -ErrorAction SilentlyContinue

# Halaman preview gaya: hanya untuk pengembangan, jangan tayang di produksi
$previewPaths = @("$deployDir\preview", "$deployDir\preview-realtime", "$deployDir\previews")
foreach ($p in $previewPaths) { if (Test-Path $p) { Remove-Item $p -Recurse -Force } }

# Folder lampiran + proteksinya (tanpa syarat — ini pengaman PII)
New-Item -ItemType Directory -Path "$deployDir\uploads\attachments" -Force | Out-Null
Copy-Item -Path "uploads\attachments\.htaccess" -Destination "$deployDir\uploads\attachments\.htaccess" -Force

# Konfigurasi Apache
Copy-Item -Path .htaccess -Destination $deployDir -Force
Copy-Item -Path api\.htaccess -Destination "$deployDir\api\.htaccess" -Force

# --- 3. Template environment ---
Write-Host "[3/4] Menyalin .env.example..." -ForegroundColor Cyan
if (Test-Path .env.example) { Copy-Item .env.example "$deployDir\.env.example" -Force }

# --- 4. Zip ---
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
Write-Host "⚠  Folder & zip deploy masuk .gitignore — JANGAN pernah di-commit" -ForegroundColor DarkYellow
