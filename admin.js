// ==========================================
// STATE
// ==========================================
let selectedTicketId = null;
let currentFilter = 'ALL';
let allTickets = [];
let adminPresenceTimer = null;
let adminChatPollTimer = null;
let sessionCheckTimer = null;
let adminPage = 0;
const ADMIN_PAGE_SIZE = 50;
let paginationHTML = '';
let detailModalLoading = false;
let adminRole = null;

function attachmentObjectPath(value) {
    if (!value) return '';
    const base = String(value).split('?')[0].split('/').pop();
    return String(base).replace(/\.\./g, '').replace(/\0/g, '').replace(/^\/+/, '');
}

// escapeHtml & showToast moved to shared.js


// ==========================================
// 1. LOGIN ADMIN (PHP SESSION)
// ==========================================
async function loginAdmin(event) {
    event.preventDefault();
    const email = document.getElementById('adminEmailInput').value;
    const password = document.getElementById('adminPasswordInput').value;
    const errorMsg = document.getElementById('loginErrorMsg');
    const btnLogin = document.getElementById('btnLoginAdmin');

    errorMsg.classList.add('hidden');
    btnLogin.disabled = true;
    btnLogin.innerText = 'Memverifikasi...';

    try {
        const data = await apiFetch('/login.php', {
            method: 'POST',
            body: { email: email, password: password }
        });

        if (!data?.session?.user?.id) throw new Error('Sesi login tidak valid. Silakan coba lagi.');

        adminRole = data.session.role;
        window._adminRole = adminRole;

        document.getElementById('loginModal').classList.add('hidden');
        showToast('Berhasil masuk sebagai Admin!', 'success');

        initAdminPresence();
        loadTickets();

    } catch (err) {
        errorMsg.innerText = err.message;
        errorMsg.classList.remove('hidden');
    } finally {
        btnLogin.disabled = false;
        btnLogin.innerText = 'Masuk Dashboard';
    }
}

// Cek apakah admin sudah login sebelumnya (session cookie PHP)
async function checkExistingSession() {
    try {
        const data = await apiFetch('/session.php');

        if (!data || !data.session) {
            document.getElementById('loginModal').classList.remove('hidden');
            return;
        }

        adminRole = data.session.role;
        window._adminRole = adminRole;
        document.getElementById('loginModal').classList.add('hidden');
        initAdminPresence();
        loadTickets();
    } catch (err) {
        console.error('Session check gagal:', err);
        showToast('Gagal memeriksa sesi login. Coba refresh halaman.', 'error');
        document.getElementById('loginModal')?.classList.remove('hidden');
    }
}

async function logoutAdmin() {
    try {
        await apiFetch('/logout.php', { method: 'POST' });
    } catch (err) {
        console.error('Logout gagal:', err);
    }
    stopAdminPresence();
    location.reload();
}

// ==========================================
// HEARTBEAT PRESENCE (PENGGANTI REALTIME)
// ==========================================
function initAdminPresence() {
    if (adminPresenceTimer) return;

    function heartbeat() {
        apiFetch('/admin/presence.php', { method: 'POST' }).catch(function() {});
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

// ==========================================
// 2. FILTER BERDASARKAN TAB STATUS
// ==========================================
function filterByTab(status) {
    currentFilter = status;

    const statuses = ['ALL', 'PENDING', 'IN_REVIEW', 'AUDIENSI', 'RESOLVED', 'REJECTED'];
    statuses.forEach(s => {
        const btn = document.getElementById(`tab-${s}`);
        if (btn) {
            if (s === status) {
                btn.className = "px-4 py-2 rounded-xl text-xs font-bold transition whitespace-nowrap bg-brand-700 text-white shadow-sm";
            } else {
                btn.className = "px-4 py-2 rounded-xl text-xs font-bold transition whitespace-nowrap bg-white text-slate-600 border border-slate-200 hover:bg-slate-50";
            }
        }
    });

    renderTickets();
}

// ==========================================
// 3. LOAD DAFTAR TIKET DARI API
// ==========================================
async function loadTickets() {
    const tableBody = document.getElementById('ticketTableBody');
    if (!tableBody) return;

        tableBody.innerHTML = `<tr><td colspan="7" class="p-8 text-center text-slate-400 italic">Memuat data aduan...</td></tr>`;

    try {
        const data = await apiFetch('/admin/tickets.php?page=' + adminPage);
        const tickets = data.tickets || [];
        const count = data.total || 0;

        allTickets = tickets;

        updateKPIStats(count);
        updateStatusCounts(data.status_counts || {});

        const totalPages = Math.ceil(count / ADMIN_PAGE_SIZE);
        paginationHTML = `<tr><td colspan="7" class="p-3 text-center text-xs text-slate-400">Halaman ${adminPage + 1} dari ${totalPages || 1}${adminPage > 0 ? ' · <button onclick="adminPage--; loadTickets()" class="text-brand-700 font-bold hover:underline">← Sebelumnya</button>' : ''}${adminPage + 1 < totalPages ? ' · <button onclick="adminPage++; loadTickets()" class="text-brand-700 font-bold hover:underline">Selanjutnya →</button>' : ''}</td></tr>`;

        renderTickets();

    } catch (err) {
        console.error('Error loading tickets:', err);
        paginationHTML = '';
        tableBody.innerHTML = `<tr><td colspan="7" class="p-8 text-center text-red-500 font-medium">Gagal memuat data: ${escapeHtml(err.message)}</td></tr>`;
    }
}

function updateStatusCounts(counts) {
    const pendingEl = document.getElementById('statPending');
    const processEl = document.getElementById('statProcess');
    const resolvedEl = document.getElementById('statResolved');
    if (pendingEl) pendingEl.innerText = counts.PENDING || 0;
    if (processEl) processEl.innerText = (counts.IN_REVIEW || 0) + (counts.AUDIENSI || 0);
    if (resolvedEl) resolvedEl.innerText = counts.RESOLVED || 0;
}

// ==========================================
// 4. MANUAL REFRESH DATA LAPORAN
// ==========================================
async function manualRefresh() {
    const icon = document.getElementById('refreshIcon');
    if (icon) icon.classList.add('animate-spin');

    try {
        await loadTickets();
        showToast('Data aduan berhasil diperbarui!', 'success');
    } catch (err) {
        showToast('Gagal memperbarui data.', 'error');
    } finally {
        setTimeout(() => {
            if (icon) icon.classList.remove('animate-spin');
        }, 500);
    }
}

// ==========================================
// 5. UPDATE STATISTIK KPI
// ==========================================
function updateKPIStats(totalCount) {
    const elTotal = document.getElementById('statTotal');
    if (elTotal) elTotal.innerText = totalCount || allTickets.length;
}

// helper: escapeHtml moved to shared.js


// ==========================================
// 6. RENDER TABEL DENGAN FILTER & SEARCH
// ==========================================
function renderTickets() {
    const tableBody = document.getElementById('ticketTableBody');
    const searchQuery = document.getElementById('searchAdminInput') ? document.getElementById('searchAdminInput').value.trim().toLowerCase() : '';

    if (!tableBody) return;

    let filtered = allTickets;

    if (currentFilter !== 'ALL') {
        filtered = filtered.filter(t => t.status === currentFilter);
    }

    if (searchQuery !== '') {
        filtered = filtered.filter(t =>
            (t.ticket_code && t.ticket_code.toLowerCase().includes(searchQuery)) ||
            (t.title && t.title.toLowerCase().includes(searchQuery)) ||
            (t.full_name && t.full_name.toLowerCase().includes(searchQuery))
        );
    }

    if (filtered.length === 0) {
        tableBody.innerHTML = `<tr><td colspan="7" class="p-8 text-center text-slate-400 italic">Data aduan tidak ditemukan.</td></tr>`;
        return;
    }

    tableBody.innerHTML = filtered.map(ticket => {
        const badgeColor = {
            'PENDING': 'bg-amber-100 text-amber-800',
            'IN_REVIEW': 'bg-blue-100 text-blue-800',
            'AUDIENSI': 'bg-purple-100 text-purple-800',
            'RESOLVED': 'bg-emerald-100 text-emerald-800',
            'REJECTED': 'bg-red-100 text-red-800'
        }[ticket.status] || 'bg-slate-100 text-slate-800';

        const createdDate = new Date(ticket.created_at).toLocaleDateString('id-ID', {
            day: 'numeric', month: 'short', year: 'numeric'
        });

        return `
            <tr class="hover:bg-slate-50/80 transition">
                <td class="p-4 font-bold text-brand-800">${escapeHtml(ticket.ticket_code)}</td>
                <td class="p-4 text-slate-500">${createdDate}</td>
                <td class="p-4">
                    <div class="font-bold text-slate-800">${escapeHtml(ticket.full_name || 'Tanpa Nama')}</div>
                    <div class="text-[10px] text-slate-400">${escapeHtml(ticket.faculty || '-')}</div>
                    ${ticket.email ? `<span class="inline-flex items-center gap-1 text-[10px] text-slate-600 mt-0.5">EMAIL: ${escapeHtml(ticket.email)}</span>` : ''}
                </td>
                <td class="p-4 font-medium text-slate-700">${escapeHtml(ticket.category)}</td>
                <td class="p-4 font-bold text-slate-800 max-w-xs truncate">${escapeHtml(ticket.title)}</td>
                <td class="p-4">
                    <span class="text-[10px] font-bold px-2.5 py-1 rounded-full ${badgeColor}">${escapeHtml(ticket.status)}</span>
                </td>
                <td class="p-4 text-right">
                    <button onclick="openDetailModal('${escapeHtml(ticket.id)}')" class="bg-brand-700 hover:bg-brand-800 text-white font-bold text-[11px] px-3 py-1.5 rounded-lg transition shadow-sm">
                        Kelola
                    </button>
                </td>
            </tr>
        `;
    }).join('');

    tableBody.innerHTML += paginationHTML;
}

// ==========================================
// 7. EKSPOR DATA REKAPITULASI KE CSV
// ==========================================
async function exportToCSV() {
    if (!allTickets || allTickets.length === 0) {
        showToast('Tidak ada data aduan untuk diekspor!', 'error');
        return;
    }

    // Ekspor SEMUA tiket, bukan hanya halaman aktif — loop semua page.
    const exportRows = [];
    let exportPage = 0;
    while (true) {
        let pageData;
        try {
            pageData = await apiFetch('/admin/tickets.php?page=' + exportPage);
        } catch (err) {
            showToast('Gagal menyiapkan ekspor: ' + err.message, 'error');
            return;
        }
        const data = pageData.tickets || [];
        exportRows.push(...data);
        if (data.length < ADMIN_PAGE_SIZE) break;
        exportPage++;
    }

    if (exportRows.length === 0) {
        showToast('Tidak ada data aduan untuk diekspor!', 'error');
        return;
    }

    function csvSafe(v) {
        var s = String(v ?? '');
        if (s.match(/^[=+\-@\t\r]/)) s = "'" + s;
        return '"' + s.replace(/"/g, '""') + '"';
    }

    const csvRows = [["Kode Tiket","Tanggal","Nama Pelapor","Fakultas","Program Studi","Kategori","Judul Masalah","Status"]];
    exportRows.forEach(t => {
        csvRows.push([
            t.ticket_code,
            new Date(t.created_at).toLocaleDateString('id-ID'),
            t.full_name || 'Tanpa Nama',
            t.faculty || '',
            t.study_program || '',
            t.category || '',
            t.title || '',
            t.status || ''
        ].map(csvSafe));
    });

    const blob = new Blob(['\ufeff' + csvRows.map(r => r.join(',')).join('\r\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.setAttribute("href", url);
    link.setAttribute("download", `Rekap_Aduan_Adkesma_${new Date().toISOString().slice(0, 10)}.csv`);
    document.body.appendChild(link);

    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);

    showToast('Data rekapitulasi berhasil diunduh!', 'success');
}

// ==========================================
// 8. OPEN & CLOSE MODAL DETAIL TIKET
// ==========================================
async function openDetailModal(ticketId) {
    if (detailModalLoading) return;
    detailModalLoading = true;
    selectedTicketId = ticketId;
    const modal = document.getElementById('detailModal');

    try {
        const ticket = allTickets.find(function(t) { return t.id === ticketId; });
        if (!ticket) throw new Error('Tiket tidak ditemukan.');

        modal.dataset.ticketCode = ticket.ticket_code;

        document.getElementById('modalTicketCode').innerText = ticket.ticket_code;
        document.getElementById('modalTitle').innerText = ticket.title;
        document.getElementById('modalCategory').innerText = `Kategori: ${ticket.category}`;
        document.getElementById('modalDescription').innerText = ticket.description;

        document.getElementById('modalName').innerText = ticket.full_name || '-';
        document.getElementById('modalFacultyProdi').innerText = `${ticket.faculty || '-'} / ${ticket.study_program || '-'}`;
        document.getElementById('modalEmail').innerText = ticket.email || '-';

        const badgeColor = {
            'PENDING': 'bg-amber-100 text-amber-800',
            'IN_REVIEW': 'bg-blue-100 text-blue-800',
            'AUDIENSI': 'bg-purple-100 text-purple-800',
            'RESOLVED': 'bg-emerald-100 text-emerald-800',
            'REJECTED': 'bg-red-100 text-red-800'
        }[ticket.status] || 'bg-slate-100 text-slate-800';

        const badgeEl = document.getElementById('modalStatusBadge');
        badgeEl.innerText = ticket.status;
        badgeEl.className = `text-[10px] font-bold px-2.5 py-1 rounded-full ${badgeColor}`;

        const attachmentWrapper = document.getElementById('modalAttachmentWrapper');
        const attachmentLink = document.getElementById('modalAttachmentLink');

        if (ticket.attachment_url) {
            attachmentLink.href = '/api/admin/download-attachment.php?file=' + encodeURIComponent(attachmentObjectPath(ticket.attachment_url));
            attachmentWrapper.classList.remove('hidden');
        } else {
            attachmentWrapper.classList.add('hidden');
        }

        document.getElementById('updateStatusSelect').value = ticket.status;
        document.getElementById('updateNotesInput').value = ticket.admin_notes || '';

        modal.classList.remove('hidden');

        openAdminChat(ticket.ticket_code);

    } catch (err) {
        showToast('Gagal memuat detail tiket: ' + err.message, 'error');
    } finally {
        detailModalLoading = false;
    }
}

function closeModal() {
    document.getElementById('detailModal').classList.add('hidden');
    selectedTicketId = null;
    closeAdminChat();
}

// ==========================================
// 9. HANDLE UPDATE STATUS & BALASAN
// ==========================================
async function handleUpdateStatus(event) {
    event.preventDefault();

    if (!selectedTicketId) return;
    // Otorisasi dipegang server-side (RPC admin_update_ticket cek admin_users via RLS).
    // Kalau bukan admin, RPC akan return error 403.
    // Tidak lagi mengandalkan window._adminRole yang bisa dipalsukan via console.

    const newStatus = document.getElementById('updateStatusSelect').value;
    const newNotes = document.getElementById('updateNotesInput').value;
    const btnSave = document.getElementById('btnSaveUpdate');

    btnSave.disabled = true;
    btnSave.innerText = 'Menyimpan...';

    try {
        await apiFetch('/admin/update-ticket.php', {
            method: 'POST',
            body: {
                p_ticket_id: selectedTicketId,
                p_status: newStatus,
                p_admin_notes: newNotes
            }
        });

        showToast('Status tiket berhasil diperbarui!', 'success');
        closeModal();
        loadTickets();

    } catch (err) {
        showToast('Gagal memperbarui status: ' + err.message, 'error');
    } finally {
        btnSave.disabled = false;
        btnSave.innerText = 'Simpan Perubahan';
    }
}

// ==========================================
// 10. TOAST NOTIFICATION HELPER
// ==========================================
// Toast helper moved to shared.js


// ==========================================
// 11. LIVE CHAT ADMIN (POLLING 5 DETIK)
// ==========================================
async function openAdminChat(ticketCode) {
    const chatContainer = document.getElementById('modalAdminChatSection');
    if (!chatContainer) return;

    chatContainer.classList.remove('hidden');
    document.getElementById('adminChatTicketCode').innerText = ticketCode;

    await loadAdminMessages(ticketCode);
    startAdminChatPolling(ticketCode);
}

function closeAdminChat() {
    const chatContainer = document.getElementById('modalAdminChatSection');
    if (chatContainer) chatContainer.classList.add('hidden');

    if (adminChatPollTimer) {
        clearInterval(adminChatPollTimer);
        adminChatPollTimer = null;
    }
}

async function loadAdminMessages(ticketCode) {
    const chatList = document.getElementById('adminChatMessagesList');
    if (!chatList) return;

    try {
        const messages = await apiFetch('/admin/messages.php?ticket_code=' + encodeURIComponent(ticketCode));

        if (!messages || messages.length === 0) {
            chatList.innerHTML = `<div class="text-center text-slate-400 py-6 text-xs">Belum ada riwayat percakapan pada tiket ini.</div>`;
            return;
        }

        renderAdminMessagesList(messages);
    } catch (err) {
        console.error('Gagal memuat chat admin:', err);
        chatList.innerHTML = `<div class="text-center text-red-500 py-4 text-xs">Gagal memuat pesan.</div>`;
    }
}

function renderAdminMessagesList(messages) {
    const chatList = document.getElementById('adminChatMessagesList');
    if (!chatList) return;

    chatList.innerHTML = messages.map(m => {
        const isAdmin = m.sender_type === 'admin';
        const isAi = m.sender_type === 'ai';

        let bubbleAlign = 'mr-auto bg-white text-slate-800 border border-slate-200';
        if (isAdmin) bubbleAlign = 'ml-auto bg-brand-700 text-white';
        else if (isAi) bubbleAlign = 'mr-auto bg-purple-50 text-purple-900 border border-purple-200';

        const senderLabel = isAdmin ? 'Tim Pengurus (Anda)' : (isAi ? 'Asisten AI' : 'Mahasiswa');

        return `
            <div class="max-w-[85%] ${isAdmin ? 'text-right' : 'text-left'}">
                <span class="text-[9px] font-bold text-slate-400 block mb-0.5">${senderLabel}</span>
                <div class="p-3 rounded-2xl shadow-sm text-xs leading-relaxed ${bubbleAlign}">
                    ${escapeHtml(m.message)}
                </div>
            </div>
        `;
    }).join('');

    chatList.scrollTop = chatList.scrollHeight;
}

async function sendAdminMessage(event, ticketCode) {
    event.preventDefault();
    const input = document.getElementById('adminChatInput');
    if (!input) return;

    const messageText = input.value.trim();
    if (!messageText) return;

    input.value = '';

    try {
        await apiFetch('/admin/send-message.php', {
            method: 'POST',
            body: { p_ticket_code: ticketCode, p_message: messageText }
        });
        await loadAdminMessages(ticketCode);
    } catch (err) {
        console.error('Gagal kirim pesan admin:', err);
        input.value = messageText;
        showToast('Gagal mengirim balasan chat.', 'error');
    }
}

function startAdminChatPolling(ticketCode) {
    if (adminChatPollTimer) clearInterval(adminChatPollTimer);
    adminChatPollTimer = setInterval(function() {
        loadAdminMessages(ticketCode);
    }, 5000);
}

// ==========================================
// 12. CEK SESSION SAAT HALAMAN DIBUKA
// ==========================================
document.addEventListener('DOMContentLoaded', () => {
    checkExistingSession();

    if (sessionCheckTimer) clearInterval(sessionCheckTimer);
    sessionCheckTimer = setInterval(async function() {
        try {
            const data = await apiFetch('/session.php');
            if (!data || !data.session) {
                window._adminRole = null;
                adminRole = null;
                stopAdminPresence();
                const loginModal = document.getElementById('loginModal');
                if (loginModal) loginModal.classList.remove('hidden');
                showToast('Sesi login berakhir. Silakan masuk kembali.', 'error');
                clearInterval(sessionCheckTimer);
            }
        } catch (err) {
            // silent
        }
    }, 60000);
});