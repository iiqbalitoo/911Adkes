let allTickets = [];
let filteredIds = [];
let superadminPage = 0;
const SUPERADMIN_PAGE_SIZE = 50;
let saRole = null;
let saPresenceTimer = null;

async function loginSuperadmin(e) {
    e.preventDefault();
    const email = document.getElementById('superadminEmailInput').value;
    const password = document.getElementById('superadminPasswordInput').value;
    const errorMsg = document.getElementById('superadminLoginError');
    const btnLogin = document.getElementById('btnSuperadminLogin');
    errorMsg.classList.add('hidden');
    btnLogin.disabled = true;
    btnLogin.innerText = 'Memverifikasi...';
    try {
        const data = await apiFetch('/login.php', {
            method: 'POST',
            body: { email: email, password: password }
        });
        if (!data?.session?.user?.id) throw new Error('Sesi login tidak valid. Silakan coba lagi.');
        if (data.session.role !== 'superadmin') throw new Error('Akses ditolak. Hanya superadmin yang bisa masuk.');

        saRole = 'superadmin';

        document.getElementById('superadminLoginModal').classList.add('hidden');
        showToast('Berhasil masuk sebagai Superadmin!', 'success');
        initAdminPresence();
        loadSuperadminData();
    } catch (err) {
        errorMsg.innerText = err.message;
        errorMsg.classList.remove('hidden');
    } finally {
        btnLogin.disabled = false;
        btnLogin.innerText = 'Masuk Dashboard';
    }
}

async function checkExistingSession() {
    try {
        const data = await apiFetch('/session.php');
        if (!data || !data.session) return;
        if (data.session.role === 'superadmin') {
            saRole = 'superadmin';
            document.getElementById('superadminLoginModal').classList.add('hidden');
            initAdminPresence();
            loadSuperadminData();
        } else {
            await apiFetch('/logout.php', { method: 'POST' });
        }
    } catch (err) {
        console.error('Session check gagal:', err);
        showToast('Gagal memeriksa sesi. Coba refresh halaman.', 'error');
    }
}

function initAdminPresence() {
    if (saPresenceTimer) return;
    function heartbeat() {
        apiFetch('/admin/presence.php', { method: 'POST' }).catch(function() {});
    }
    heartbeat();
    saPresenceTimer = setInterval(heartbeat, 30000);
}

async function logoutSuperadmin() {
    try { await apiFetch('/logout.php', { method: 'POST' }); } catch (err) {}
    saRole = null;
    if (saPresenceTimer) { clearInterval(saPresenceTimer); saPresenceTimer = null; }
    document.getElementById('superadminTableBody').innerHTML = '<tr><td colspan="7" class="py-8 text-center text-slate-400 text-xs">Sesi berakhir.</td></tr>';
    document.getElementById('superadminLoginModal').classList.remove('hidden');
}

function getFilters() {
    return {
        dateFrom: document.getElementById('filterDateFrom').value,
        dateTo: document.getElementById('filterDateTo').value,
        faculty: document.getElementById('filterFaculty').value,
        category: document.getElementById('filterCategory').value,
        status: document.getElementById('filterStatus').value,
        search: document.getElementById('filterSearch').value.trim().toLowerCase()
    };
}

function resetFilter() {
    document.getElementById('filterDateFrom').value = '';
    document.getElementById('filterDateTo').value = '';
    document.getElementById('filterFaculty').value = '';
    document.getElementById('filterCategory').value = '';
    document.getElementById('filterStatus').value = '';
    document.getElementById('filterSearch').value = '';
    superadminPage = 0;
    loadSuperadminData();
}

function buildQueryParams(filters) {
    const params = new URLSearchParams();
    params.set('page', String(superadminPage));
    if (filters.dateFrom) params.set('dateFrom', filters.dateFrom);
    if (filters.dateTo) params.set('dateTo', filters.dateTo);
    if (filters.faculty) params.set('faculty', filters.faculty);
    if (filters.category) params.set('category', filters.category);
    if (filters.status) params.set('status', filters.status);
    if (filters.search) params.set('search', filters.search);
    return params.toString();
}

async function loadSuperadminData() {
    const tbody = document.getElementById('superadminTableBody');
    tbody.innerHTML = '<tr><td colspan="7" class="py-8 text-center text-slate-400 text-xs">Memuat data...</td></tr>';
    clearSelection();
    try {
        const filters = getFilters();
        const qs = buildQueryParams(filters);
        const data = await apiFetch('/admin/tickets.php?' + qs);
        const tickets = data.tickets || [];
        const count = data.total || 0;
        allTickets = tickets;
        filteredIds = allTickets.map(t => t.id);

        document.getElementById('saStatTotal').innerText = count;
        const sc = data.status_counts || {};
        document.getElementById('saStatPending').innerText = sc.PENDING || 0;
        document.getElementById('saStatProcess').innerText = (sc.IN_REVIEW || 0) + (sc.AUDIENSI || 0);
        document.getElementById('saStatResolved').innerText = sc.RESOLVED || 0;
        document.getElementById('saStatRejected').innerText = sc.REJECTED || 0;

        if (allTickets.length === 0) {
            tbody.innerHTML = '<tr><td colspan="7" class="py-8 text-center text-slate-400 text-xs">Tidak ada data yang cocok dengan filter.</td></tr>';
            return;
        }

        tbody.innerHTML = allTickets.map((t) => {
            const badgeColor = {
                'PENDING': 'bg-amber-100 text-amber-800',
                'IN_REVIEW': 'bg-blue-100 text-blue-800',
                'AUDIENSI': 'bg-purple-100 text-purple-800',
                'RESOLVED': 'bg-emerald-100 text-emerald-800',
                'REJECTED': 'bg-red-100 text-red-800'
            }[t.status] || 'bg-slate-100 text-slate-800';
            const date = new Date(t.created_at).toLocaleDateString('id-ID', { day: 'numeric', month: 'short', year: 'numeric' });
            return `
                <tr class="hover:bg-slate-50 transition group">
                    <td class="py-4 px-4"><input type="checkbox" value="${t.id}" onchange="updateBatchBar()" class="rounded row-checkbox"></td>
                    <td class="py-4 px-6 font-bold text-brand-700">${escapeHtml(t.ticket_code)}</td>
                    <td class="py-4 px-6 text-slate-500 text-xs">${date}</td>
                    <td class="py-4 px-6">
                        <div class="font-bold text-slate-900 text-sm">${escapeHtml(t.full_name)}</div>
                        <div class="text-[11px] text-slate-500">${escapeHtml(t.faculty || '-')}</div>
                    </td>
                    <td class="py-4 px-6">
                        <div class="text-[10px] font-extrabold text-slate-400 uppercase">${escapeHtml(t.category)}</div>
                        <div class="font-bold text-slate-900 text-xs mt-0.5">${escapeHtml(t.title)}</div>
                    </td>
                    <td class="py-4 px-6"><span class="text-[10px] font-bold px-2.5 py-1 rounded-full ${badgeColor}">${escapeHtml(t.status)}</span></td>
                    <td class="py-4 px-6 text-right">
                        <button onclick="hapus('${t.id}')" class="bg-white border border-red-200 text-red-600 hover:bg-red-50 font-bold text-[11px] px-3 py-2 rounded-lg transition shadow-sm inline-flex items-center gap-1.5">
                            <svg class="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16"></path></svg>
                            Hapus
                        </button>
                    </td>
                </tr>
            `;
        }).join('');

        const totalPages = Math.ceil(count / SUPERADMIN_PAGE_SIZE);
        tbody.innerHTML += `<tr><td colspan="7" class="p-3 text-center text-xs text-slate-400">Halaman ${superadminPage + 1} dari ${totalPages || 1}${superadminPage > 0 ? ' · <button onclick="superadminPage--; loadSuperadminData()" class="text-brand-700 font-bold hover:underline">← Sebelumnya</button>' : ''}${superadminPage + 1 < totalPages ? ' · <button onclick="superadminPage++; loadSuperadminData()" class="text-brand-700 font-bold hover:underline">Selanjutnya →</button>' : ''}</td></tr>`;
    } catch (err) {
        tbody.innerHTML = '<tr><td colspan="7" class="py-8 text-center text-red-500 text-xs">Gagal memuat data: ' + escapeHtml(err.message) + '</td></tr>';
    }
}

function toggleAllCheckbox() {
    const checked = document.getElementById('checkAll').checked;
    document.querySelectorAll('.row-checkbox').forEach(cb => cb.checked = checked);
    updateBatchBar();
}

function updateBatchBar() {
    const checked = document.querySelectorAll('.row-checkbox:checked').length;
    document.getElementById('selectedCount').innerText = checked;
    document.getElementById('batchBar').classList.toggle('hidden', checked === 0);
}

function clearSelection() {
    document.querySelectorAll('.row-checkbox').forEach(cb => cb.checked = false);
    document.getElementById('checkAll').checked = false;
    updateBatchBar();
}

function getSelectedIds() {
    return Array.from(document.querySelectorAll('.row-checkbox:checked')).map(cb => cb.value);
}

function checkSaRole() { if (!saRole) { showToast('Akses ditolak. Login ulang.', 'error'); return false; } return true; }

async function batchUpdateStatus() {
    if (!checkSaRole()) return;
    const ids = getSelectedIds();
    if (!ids.length) return;
    const status = document.getElementById('batchStatusSelect').value;
    if (!confirm('Ubah status ' + ids.length + ' tiket menjadi ' + status + '?')) return;
    try {
        for (const id of ids) {
            await apiFetch('/admin/update-ticket.php', {
                method: 'POST',
                body: { p_ticket_id: id, p_status: status, p_admin_notes: null }
            });
        }
        showToast(ids.length + ' tiket berhasil diubah ke ' + status, 'success');
        clearSelection();
        loadSuperadminData();
    } catch (err) {
        showToast('Gagal: ' + err.message, 'error');
    }
}

async function hapus(id) {
    if (!checkSaRole()) return;
    if (!confirm('Hapus tiket + semua chat secara PERMANEN?')) return;
    try {
        await apiFetch('/admin/delete-ticket.php', {
            method: 'POST',
            body: { ids: [id] }
        });
        showToast('Tiket berhasil dihapus!', 'success');
        loadSuperadminData();
    } catch (err) {
        showToast('Gagal: ' + err.message, 'error');
    }
}

async function batchDelete() {
    if (!checkSaRole()) return;
    const ids = getSelectedIds();
    if (!ids.length) return;
    if (!confirm('Hapus PERMANEN ' + ids.length + ' tiket? Semua chat terkait juga akan dihapus?')) return;
    try {
        await apiFetch('/admin/delete-ticket.php', {
            method: 'POST',
            body: { ids: ids }
        });
        showToast(ids.length + ' tiket + chat berhasil dihapus!', 'success');
        clearSelection();
        loadSuperadminData();
    } catch (err) {
        showToast('Gagal: ' + err.message, 'error');
    }
}

async function exportFilteredCSV() {
    if (!checkSaRole()) return;
    const filters = getFilters();
    let exportPage = 0;
    const exportRows = [];
    while (true) {
        const params = buildQueryParams(filters);
        const url = '/admin/tickets.php?' + params.replace('page=' + superadminPage, 'page=' + exportPage);
        let pageData;
        try {
            pageData = await apiFetch(url);
        } catch (err) {
            showToast('Gagal menyiapkan ekspor: ' + err.message, 'error');
            return;
        }
        const data = pageData.tickets || [];
        exportRows.push(...data);
        if (data.length < SUPERADMIN_PAGE_SIZE) break;
        exportPage++;
    }
    if (!exportRows.length) { showToast('Tidak ada data untuk diekspor.', 'error'); return; }
    function csvSafe(v) {
        var s = String(v ?? '');
        if (s.match(/^[=+\-@\t\r]/)) s = "'" + s;
        return '"' + s.replace(/"/g, '""') + '"';
    }
    const rows = [["Kode Tiket","Tanggal","Nama","Fakultas","Prodi","Kategori","Judul","Status"]];
    exportRows.forEach(t => {
        rows.push([
            t.ticket_code,
            new Date(t.created_at).toLocaleDateString('id-ID'),
            t.full_name || '',
            t.faculty || '',
            t.study_program || '',
            t.category || '',
            t.title || '',
            t.status || ''
        ].map(csvSafe));
    });
    const blob = new Blob(['\ufeff' + rows.map(r => r.join(',')).join('\r\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.setAttribute("href", url);
    link.setAttribute("download", "Rekap_Superadmin_" + new Date().toISOString().slice(0,10) + ".csv");
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
    showToast(exportRows.length + ' tiket diekspor!', 'success');
}

document.addEventListener('DOMContentLoaded', () => {
    checkExistingSession();
});
