/**
 * 911Adkes Shared Utilities & Configuration
 * Backend: PHP API at /api (session cookie auth for admin).
 */

const API_BASE = '/api';

async function apiFetch(path, options = {}) {
    const opts = Object.assign({ method: 'GET', credentials: 'same-origin' }, options);
    if (opts.body && !(opts.body instanceof FormData)) {
        opts.headers = Object.assign({ 'Content-Type': 'application/json' }, opts.headers || {});
        if (typeof opts.body !== 'string') opts.body = JSON.stringify(opts.body);
    }
    const resp = await fetch(API_BASE + path, opts);
    const text = await resp.text();
    let data = null;
    try { data = text ? JSON.parse(text) : null; } catch (e) { data = null; }
    if (!resp.ok) {
        const message = (data && data.error) ? data.error : ('HTTP ' + resp.status);
        const err = new Error(message);
        err.status = resp.status;
        throw err;
    }
    return data;
}

function escapeHtml(str) {
    if (str === null || str === undefined) return '';
    return String(str)
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#039;');
}

// Escape karakter berbahaya pada nilai CSV (formula injection: =, +, -, @, tab, CR).
function csvSafe(v) {
    let s = String(v ?? '');
    if (/^[=+\-@\t\r]/.test(s)) s = "'" + s;
    return '"' + s.replace(/"/g, '""') + '"';
}

// Heartbeat presence admin (pengganti realtime Supabase) — dipakai admin & superadmin.
let adminPresenceTimer = null;

function initAdminPresence() {
    if (adminPresenceTimer) return;
    function heartbeat() {
        apiFetch('/admin/presence.php', { method: 'POST' }).catch(function () {});
    }
    heartbeat();
    adminPresenceTimer = setInterval(heartbeat, 30000);
}

function stopAdminPresence() {
    if (adminPresenceTimer) {
        clearInterval(adminPresenceTimer);
        adminPresenceTimer = null;
    }
}

function showToast(message, type = 'success') {
    const container = document.getElementById('toastContainer');
    if (!container) {
        console.log(`[${type.toUpperCase()}] ${message}`);
        return;
    }

    const toast = document.createElement('div');
    toast.className = `pointer-events-auto flex items-center gap-2 px-4 py-3 rounded-2xl text-xs font-bold text-white shadow-xl transition-all duration-300 transform translate-y-2 opacity-0 ${
        type === 'success' ? 'bg-emerald-600' : 'bg-red-600'
    }`;

    toast.innerHTML = `
        <span class="text-[10px] uppercase tracking-wider">${type === 'success' ? 'Berhasil' : 'Gagal'}</span>
        <span>${escapeHtml(message)}</span>
    `;

    container.appendChild(toast);

    setTimeout(() => {
        toast.classList.remove('translate-y-2', 'opacity-0');
    }, 10);

    setTimeout(() => {
        toast.classList.add('opacity-0', 'translate-y-2');
        setTimeout(() => toast.remove(), 300);
    }, 3000);
}