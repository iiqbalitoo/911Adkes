const SHEET_ID = '1XmixY-Z6Sk8yqVrGJjF95uGTttKEPbROrfGUAFTBCp8';
const TABS = {
    FEB: { gid: 0, nama: 'Fakultas Ekonomi & Bisnis' },
    FH: { gid: 1066133468, nama: 'Fakultas Hukum' },
    Fikes: { gid: 884577119, nama: 'Fakultas Ilmu Kesehatan' },
    FIK: { gid: 1323530312, nama: 'Fakultas Ilmu Komputer' },
    Fisip: { gid: 1778327406, nama: 'Fakultas Ilmu Sosial & Politik' },
    FT: { gid: 814044156, nama: 'Fakultas Teknik' },
    FK: { gid: 1894874408, nama: 'Fakultas Kedokteran' }
};
const KATEGORI = ['Akademik', 'Keuangan/UKT', 'Fasilitas', 'Layanan Kemahasiswaan', 'Administrasi', 'Kebijakan Universitas', 'Kebijakan Fakultas', 'Transparansi', 'Lainnya', 'Isu Lainnya'];
const STATUS = ['Sudah Audiensi', 'Akan Audiensi', 'Belum Audiensi'];
const REFRESH_MS = 30000;

let jsonpSeq = 0;
let timer = null;

function fetchTab(tabKey, cb) {
    const tab = TABS[tabKey];
    const cbName = '__gviz_cb_' + (jsonpSeq++);
    let done = false;
    const cleanup = function () {
        delete window[cbName];
        const s = document.getElementById('jsonp-' + cbName);
        if (s) s.remove();
    };
    const to = setTimeout(function () {
        if (done) return;
        done = true;
        cleanup();
        cb(new Error('timeout'));
    }, 15000);
    window[cbName] = function (resp) {
        if (done) return;
        done = true;
        clearTimeout(to);
        cleanup();
        cb(null, resp);
    };
    const s = document.createElement('script');
    s.id = 'jsonp-' + cbName;
    s.src = 'https://docs.google.com/spreadsheets/d/' + SHEET_ID + '/gviz/tq?tqx=out:json;responseHandler:' + cbName + ';reqId:' + jsonpSeq + '&headers=1&gid=' + tab.gid;
    s.onerror = function () {
        if (done) return;
        done = true;
        clearTimeout(to);
        cleanup();
        cb(new Error('gagal dimuat'));
    };
    document.head.appendChild(s);
}

function cellVal(c) {
    return c && c.v !== undefined && c.v !== null ? String(c.v).trim() : '';
}

function parseIssues(resp) {
    const rows = (resp && resp.table && resp.table.rows) || [];
    const issues = [];
    let section = 'isu';
    for (let i = 0; i < rows.length; i++) {
        const cells = (rows[i].c || []).map(cellVal);
        if (!cells.some(Boolean)) continue;
        if (cells.some(function (c) { return c === 'Tuntutan'; })) { section = 'tuntutan'; continue; }
        if (cells.some(function (c) { return c === 'Kategori'; })) { section = 'isu'; continue; }
        if (section !== 'isu') continue;
        const catIdx = cells.findIndex(function (c) { return KATEGORI.indexOf(c) > -1; });
        if (catIdx === -1) continue;
        const permasalahan = cells[catIdx + 1] || '';
        if (permasalahan.length < 5) continue;
        let status = 'Tanpa Status';
        for (let j = 0; j < cells.length; j++) {
            if (STATUS.indexOf(cells[j]) > -1) { status = cells[j]; break; }
        }
        issues.push({ kategori: cells[catIdx], status: status });
    }
    return issues;
}

function loadAll() {
    const chip = document.getElementById('liveChip');
    if (chip) chip.textContent = 'Menyinkronkan\u2026';
    const keys = Object.keys(TABS);
    let pending = keys.length;
    const data = {};
    const failed = [];
    keys.forEach(function (k) {
        fetchTab(k, function (err, resp) {
            pending--;
            if (err) failed.push(k);
            else data[k] = parseIssues(resp);
            if (pending === 0) render(data, failed);
        });
    });
}

function render(data, failed) {
    const chip = document.getElementById('liveChip');
    const waktu = new Date().toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit', second: '2-digit' });
    if (chip) {
        chip.textContent = failed.length > 0
            ? 'Update ' + waktu + ' \u00b7 ' + failed.length + ' fakultas gagal dimuat'
            : 'Update ' + waktu + ' \u00b7 tersinkron';
    }
    renderStats(data);
    renderKategori(data);
    renderFakultas(data);
    renderStatus(data);
}

function statCard(label, value, colorCls, sub) {
    return '<div class="glass-card bg-white rounded-3xl border border-slate-200/80 p-5 shadow-sm">' +
        '<p class="text-[10px] font-bold text-slate-400 uppercase tracking-wider">' + label + '</p>' +
        '<p class="text-3xl font-extrabold text-slate-900 mt-1">' + value + '</p>' +
        '<span class="inline-block mt-2 text-[10px] font-bold ' + colorCls + ' bg-slate-50 px-2.5 py-1 rounded-full border border-transparent">' + sub + '</span>' +
        '</div>';
}

function renderStats(data) {
    const grid = document.getElementById('statsGrid');
    let total = 0, sudah = 0, faks = 0;
    Object.keys(data).forEach(function (k) {
        const arr = data[k] || [];
        if (arr.length > 0) faks++;
        arr.forEach(function (it) {
            total++;
            if (it.status === 'Sudah Audiensi') sudah++;
        });
    });
    const persen = total > 0 ? Math.round((sudah / total) * 100) : 0;
    grid.innerHTML =
        statCard('Total Isu Tercatat', total, 'text-brand-700 border-brand-100', '7 fakultas') +
        statCard('Fakultas Terdata', faks, 'text-sky-700 border-sky-100', 'dengan isu masuk') +
        statCard('Sudah Diaudiensi', sudah, 'text-emerald-700 border-emerald-100', persen + '% dari total') +
        statCard('Dalam Proses', total - sudah, 'text-amber-700 border-amber-100', 'akan / belum / tanpa status');
}

function barRow(label, count, max, colorCls, sub) {
    const pct = max > 0 ? Math.max(2, Math.round((count / max) * 100)) : 0;
    return '<div class="flex items-center gap-3">' +
        '<span class="w-32 md:w-40 shrink-0 text-[11px] font-bold text-slate-700 truncate" title="' + escapeHtml(label) + '">' + escapeHtml(label) + '</span>' +
        '<div class="flex-1 h-3 bg-slate-100 rounded-full overflow-hidden">' +
        '<div class="h-full rounded-full ' + colorCls + ' transition-all duration-700" style="width:' + pct + '%"></div>' +
        '</div>' +
        '<span class="w-8 text-right text-[11px] font-extrabold text-slate-900">' + count + '</span>' +
        '</div>' +
        (sub ? '<div class="text-[10px] text-slate-400 -mt-2 mb-2 pl-[9.75rem] hidden md:block">' + sub + '</div>' : '');
}

function renderKategori(data) {
    const card = document.getElementById('kategoriCard');
    const counts = {};
    KATEGORI.forEach(function (k) { counts[k] = 0; });
    Object.keys(data).forEach(function (k) {
        (data[k] || []).forEach(function (it) {
            counts[it.kategori] = (counts[it.kategori] || 0) + 1;
        });
    });
    const rows = Object.keys(counts)
        .filter(function (k) { return counts[k] > 0; })
        .sort(function (a, b) { return counts[b] - counts[a]; });
    if (rows.length === 0) {
        card.innerHTML = '<h2 class="text-sm font-extrabold text-slate-900 mb-1">Isu per Kategori</h2><p class="text-[11px] text-slate-400 py-8 text-center">Belum ada data.</p>';
        return;
    }
    const max = counts[rows[0]];
    let html = '<h2 class="text-sm font-extrabold text-slate-900 mb-1">Isu per Kategori</h2>' +
        '<p class="text-[11px] text-slate-400 mb-5">Agregat semua fakultas</p><div class="space-y-3">';
    rows.forEach(function (k) {
        html += barRow(k, counts[k], max, 'bg-brand-600');
    });
    html += '</div>';
    card.innerHTML = html;
}

function renderFakultas(data) {
    const card = document.getElementById('fakultasCard');
    const counts = {};
    Object.keys(TABS).forEach(function (k) {
        counts[k] = (data[k] || []).length;
    });
    const keys = Object.keys(TABS);
    keys.sort(function (a, b) { return counts[b] - counts[a]; });
    const max = counts[keys[0]] || 0;
    let html = '<h2 class="text-sm font-extrabold text-slate-900 mb-1">Isu per Fakultas</h2>' +
        '<p class="text-[11px] text-slate-400 mb-5">Dari inventaris isu resmi tiap fakultas</p><div class="space-y-3">';
    keys.forEach(function (k) {
        html += barRow(TABS[k].nama, counts[k], max, counts[k] === max && max > 0 ? 'bg-brand-700' : 'bg-brand-400');
    });
    html += '</div>';
    card.innerHTML = html;
}

function renderStatus(data) {
    const card = document.getElementById('statusCard');
    const keys = Object.keys(TABS);
    const totals = { 'Sudah Audiensi': 0, 'Akan Audiensi': 0, 'Belum Audiensi': 0, 'Tanpa Status': 0 };
    let html = '<h2 class="text-sm font-extrabold text-slate-900 mb-1">Status Pengadvokasian</h2>' +
        '<p class="text-[11px] text-slate-400 mb-5">Per fakultas, berdasarkan kolom proses pengadvokasian</p>' +
        '<div class="flex flex-wrap gap-4 mb-5 text-[10px] font-bold text-slate-500">' +
        '<span class="inline-flex items-center gap-1.5"><span class="w-2.5 h-2.5 rounded-full bg-emerald-600"></span>Sudah Audiensi</span>' +
        '<span class="inline-flex items-center gap-1.5"><span class="w-2.5 h-2.5 rounded-full bg-amber-500"></span>Akan Audiensi</span>' +
        '<span class="inline-flex items-center gap-1.5"><span class="w-2.5 h-2.5 rounded-full bg-red-500"></span>Belum Audiensi</span>' +
        '<span class="inline-flex items-center gap-1.5"><span class="w-2.5 h-2.5 rounded-full bg-slate-300"></span>Tanpa Status</span>' +
        '</div><div class="space-y-3">';
    keys.forEach(function (k) {
        const arr = data[k] || [];
        const c = { 'Sudah Audiensi': 0, 'Akan Audiensi': 0, 'Belum Audiensi': 0, 'Tanpa Status': 0 };
        arr.forEach(function (it) { c[it.status] = (c[it.status] || 0) + 1; });
        Object.keys(c).forEach(function (s) { totals[s] += c[s]; });
        const total = arr.length;
        const seg = function (n, cls) {
            if (total === 0 || n === 0) return '';
            return '<div class="h-full ' + cls + '" style="width:' + ((n / total) * 100).toFixed(1) + '%"></div>';
        };
        const track = total === 0
            ? '<div class="flex-1 h-6 bg-slate-100 rounded-lg"></div>'
            : '<div class="flex-1 h-6 bg-slate-100 rounded-lg overflow-hidden flex">' + seg(c['Sudah Audiensi'], 'bg-emerald-600') + seg(c['Akan Audiensi'], 'bg-amber-500') + seg(c['Belum Audiensi'], 'bg-red-500') + seg(c['Tanpa Status'], 'bg-slate-300') + '</div>';
        html += '<div class="flex items-center gap-3">' +
            '<span class="w-32 md:w-40 shrink-0 text-[11px] font-bold text-slate-700 truncate" title="' + escapeHtml(TABS[k].nama) + '">' + escapeHtml(TABS[k].nama) + '</span>' +
            track +
            '<span class="w-20 text-right text-[10px] font-bold text-slate-500">' + c['Sudah Audiensi'] + ' \u00b7 ' + c['Akan Audiensi'] + ' \u00b7 ' + c['Belum Audiensi'] + '</span>' +
            '</div>';
    });
    html += '</div>' +
        '<p class="text-[10px] text-slate-400 mt-5">Total: <strong class="text-emerald-700">' + totals['Sudah Audiensi'] + '</strong> sudah \u00b7 <strong class="text-amber-700">' + totals['Akan Audiensi'] + '</strong> akan \u00b7 <strong class="text-red-600">' + totals['Belum Audiensi'] + '</strong> belum \u00b7 <strong class="text-slate-500">' + totals['Tanpa Status'] + '</strong> tanpa status</p>';
    card.innerHTML = html;
}

document.addEventListener('DOMContentLoaded', function () {
    if (!document.getElementById('statsGrid') || !document.getElementById('liveChip')) return;
    const btn = document.getElementById('refreshBtn');
    if (btn) btn.addEventListener('click', loadAll);
    loadAll();
    timer = setInterval(loadAll, REFRESH_MS);
    window.addEventListener('beforeunload', function () {
        if (timer) clearInterval(timer);
    });
});
