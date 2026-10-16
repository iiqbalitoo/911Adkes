# Ganti salinan <nav>/<footer> di 5 halaman publik dengan komponen bersama.
# Pakai: powershell -File scripts\extract-nav-footer.ps1
$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
$pages = @('index', 'profil', 'bank-risu', 'dekap', 'transparansi')
$utf8NoBom = New-Object System.Text.UTF8Encoding($false)

$navRe    = '(?s)[ \t]*<nav\b.*?</nav>\r?\n?'
$footRe   = '(?s)[ \t]*<footer\b.*?</footer>\r?\n?'
$menuRe   = '(?s)[ \t]*function toggleMobileMenu\(\).*?[ \t]*function closeMobileMenu\(\).*?\r?\n[ \t]*\}\r?\n?'

foreach ($name in $pages) {
    $path = Join-Path $root "src\pages\$name.astro"
    $text = [System.IO.File]::ReadAllText($path)

    $navCount    = ([regex]::Matches($text, '<nav\b')).Count
    $footCount   = ([regex]::Matches($text, '<footer\b')).Count
    $menuCount   = ([regex]::Matches($text, 'function toggleMobileMenu\(\)')).Count
    $importCount = ([regex]::Matches($text, "import SiteNav from")).Count

    if ($navCount -ne 1 -or $footCount -ne 1 -or $menuCount -ne 1) {
        Write-Host ("{0,-14} DILEWATI: nav={1} footer={2} menu={3} (harus 1/1/1)" -f $name, $navCount, $footCount, $menuCount) -ForegroundColor Yellow
        continue
    }

    $active = if ($name -eq 'index') { '/' } else { '/' + $name }

    # Impor komponen (Astro butuh frontmatter di baris paling atas)
    if ($importCount -eq 0) {
        $text = "---`nimport SiteNav from '../components/SiteNav.astro';`nimport SiteFooter from '../components/SiteFooter.astro';`n---`n" + $text
    }

    $text = [regex]::Replace($text, $navRe, "    <SiteNav active=`"$active`" />`n", 1)
    $text = [regex]::Replace($text, $footRe, "    <SiteFooter />`n", 1)
    # Fungsi menu mobile pindah ke dalam komponen SiteNav
    $text = [regex]::Replace($text, $menuRe, '', 1)

    [System.IO.File]::WriteAllText($path, $text, $utf8NoBom)
    Write-Host ("{0,-14} nav+footer+menu diganti (aktif: {1})" -f $name, $active) -ForegroundColor Green
}
