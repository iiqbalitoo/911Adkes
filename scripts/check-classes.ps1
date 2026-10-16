# Cek: semua kelas yang dipakai di markup/JS harus ada di public/assets/app.css
# Jalankan: npm run check:css
# Kenapa perlu: Tailwind membuang diam-diam kelas yang tidak dikenali (mis. opacity
# di luar skala seperti bg-black/88) atau kelas yang lupa didefinisikan.
$ErrorActionPreference = 'Stop'

$root   = Split-Path -Parent $PSScriptRoot   # folder project (parent dari scripts/)
$cssPath = Join-Path $root 'public\assets\app.css'
if (-not (Test-Path $cssPath)) {
    Write-Host "public/assets/app.css belum ada. Jalankan: npm run build:css" -ForegroundColor Red
    exit 1
}
$css = Get-Content -LiteralPath $cssPath -Raw

$astroFiles = Get-ChildItem -Path (Join-Path $root 'src') -Recurse -Include *.astro,*.html -File
$jsFiles    = Get-ChildItem -Path (Join-Path $root 'public') -Recurse -Include *.js -File
$tokens     = [System.Collections.Generic.HashSet[string]]::new()

# Kelas yang didefinisikan sendiri di blok <style> halaman (Astro scoped) => sah
$local = [System.Collections.Generic.HashSet[string]]::new()
foreach ($f in $astroFiles) {
    $txt = Get-Content -LiteralPath $f.FullName -Raw
    foreach ($st in [regex]::Matches($txt, '(?s)<style[^>]*>(.*?)</style>')) {
        foreach ($sel in [regex]::Matches($st.Groups[1].Value, '\.([A-Za-z][\w-]*)')) {
            [void]$local.Add($sel.Groups[1].Value)
        }
    }
}

# class="..." / class:list="..." di markup
foreach ($f in $astroFiles) {
    $txt = Get-Content -LiteralPath $f.FullName -Raw
    foreach ($m in [regex]::Matches($txt, 'class(?::list)?="([^"]*)"')) {
        foreach ($t in ($m.Groups[1].Value -split '\s+')) {
            $t = $t.Trim("'", '"')
            if ($t -and $t -notmatch "[`$`{}<>|]") { [void]$tokens.Add($t) }
        }
    }
}
# kelas dinamis di JS
foreach ($f in $jsFiles) {
    $txt = Get-Content -LiteralPath $f.FullName -Raw
    foreach ($m in [regex]::Matches($txt, "classList\.(?:add|remove|toggle)\('([^']+)'")) {
        foreach ($t in ($m.Groups[1].Value -split '\s+')) { $t = $t.Trim("'", '"'); if ($t) { [void]$tokens.Add($t) } }
    }
}

$missing = [System.Collections.Generic.List[string]]::new()
foreach ($t in $tokens) {
    if ($local.Contains($t)) { continue }
    $esc = $t -replace '(\[|\]|\.|/|:|%|#|\+|\(|\))', '\$1'
    if ($css.IndexOf('.' + $esc) -lt 0) { $missing.Add($t) }
}

# Diketahui sah: pihak ketiga (Swiper, Cloudflare) dan hook yang belum dipakai
$known = @('swiper-', 'cf-turnstile', 'adkesnewsSwiper', 'instagram-media', 'reveal-group')
$real  = @($missing | Where-Object { $bad = $false; foreach ($k in $known) { if ($_ -like "*$k*") { $bad = $true } }; -not $bad } | Sort-Object)

Write-Host "token kelas      : $($tokens.Count)"
Write-Host "kelas lokal      : $($local.Count)"
Write-Host "hilang           : $($missing.Count)"
if ($real.Count -eq 0) {
    Write-Host "CSS coverage     : OK (semua kelas terpetakan)" -ForegroundColor Green
    exit 0
}
Write-Host "HARUS DITAMBAH   : $($real.Count)" -ForegroundColor Red
$real | ForEach-Object { Write-Host "  - $_" -ForegroundColor Red }
exit 1
