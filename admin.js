// ==========================================
// CONFIGURASI SUPABASE & STATE
// ==========================================
const SUPABASE_URL = 'https://gqzhxazflckgjknempdq.supabase.co'; 
const SUPABASE_KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Imdxemh4YXpmbGNrZ2prbmVtcGRxIiwicm9sZSI6ImFub24iLCJpYXQiOjE3ODQ5MDU4MTgsImV4cCI6MjEwMDQ4MTgxOH0.Djf8y5PY3vStI_kccW5VX0k_cwPU7LaVVSGuZUdp2_M'; 

const supabaseClient = supabase.createClient(SUPABASE_URL, SUPABASE_KEY);
let selectedTicketId = null;
let currentFilter = 'ALL';
let allTickets = [];
let adminPresenceChannel = null;
let adminPage = 0;
const ADMIN_PAGE_SIZE = 50;

// ==========================================
// 1. LOGIN ADMIN PAKAI SUPABASE AUTH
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
        const { data, error } = await supabaseClient.auth.signInWithPassword({
            email: email,
            password: password
        });

        if (error) throw error;

        const { data: adminCheck, error: adminError } = await supabaseClient
            .from('admin_users')
            .select('role')
            .eq('email', email)
            .maybeSingle();
        if (adminError) throw adminError;
        if (!adminCheck) throw new Error('Email tidak terdaftar sebagai admin.');

        window._adminRole = adminCheck.role;

        document.getElementById('loginModal').classList.add('hidden');
        showToast('Berhasil masuk sebagai Admin!', 'success');

        initAdminPresence();
        loadTickets();

    } catch (err) {
        errorMsg.innerText = '❌ ' + err.message;
        errorMsg.classList.remove('hidden');
    } finally {
        btnLogin.disabled = false;
        btnLogin.innerText = 'Masuk Dashboard';
    }
}

// Cek apakah admin sudah login sebelumnya (session tersimpan)
async function checkExistingSession() {
    const { data: { session } } = await supabaseClient.auth.getSession();

    if (!session) {
        document.getElementById('loginModal').classList.remove('hidden');
        return;
    }

    const { data: adminCheck } = await supabaseClient
        .from('admin_users')
        .select('role')
        .eq('email', session.user.email)
        .maybeSingle();

    if (adminCheck) {
        window._adminRole = adminCheck.role;
        document.getElementById('loginModal').classList.add('hidden');
        initAdminPresence();
        loadTickets();
    } else {
        await supabaseClient.auth.signOut();
        document.getElementById('loginModal').classList.remove('hidden');
        document.getElementById('loginErrorMsg').innerText = '❌ Email tidak terdaftar sebagai admin.';
        document.getElementById('loginErrorMsg').classList.remove('hidden');
    }
}

async function logoutAdmin() {
    await supabaseClient.auth.signOut();
    if (adminPresenceChannel) {
        supabaseClient.removeChannel(adminPresenceChannel);
        adminPresenceChannel = null;
    }
    location.reload();
}

// ==========================================
// KODE REALTIME ADMIN PRESENCE
// ==========================================
function initAdminPresence() {
    if (adminPresenceChannel) return;

    adminPresenceChannel = supabaseClient.channel('adkesma_admin_presence', {
        config: {
            presence: {
                key: 'admin_session_' + Math.random().toString(36).substring(2, 9)
            }
        }
    });

    adminPresenceChannel.subscribe(async (status) => {
        if (status === 'SUBSCRIBED') {
            await adminPresenceChannel.track({
                online_at: new Date().toISOString(),
                role: 'Tim Pengurus Adkesma Standby'
            });
        }
    });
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
// 3. LOAD DAFTAR TIKET DARI SUPABASE
// ==========================================
async function loadTickets() {
    const tableBody = document.getElementById('ticketTableBody');
    if (!tableBody) return;

        tableBody.innerHTML = `<tr><td colspan="7" class="p-8 text-center text-slate-400 italic">Memuat data aduan...</td></tr>`;

    try {
        const { count } = await supabaseClient.from('tickets').select('id', { count: 'exact', head: true });
        const { data: tickets, error } = await supabaseClient
            .from('tickets')
            .select('*')
            .order('created_at', { ascending: false })
            .range(adminPage * ADMIN_PAGE_SIZE, (adminPage + 1) * ADMIN_PAGE_SIZE - 1);

        if (error) throw error;

        allTickets = tickets || [];

        updateKPIStats(count || 0);
        renderTickets();

        const totalPages = Math.ceil((count || 0) / ADMIN_PAGE_SIZE);
        const paginationRow = document.createElement('tr');
        paginationRow.innerHTML = `<td colspan="7" class="p-3 text-center text-xs text-slate-400">Halaman ${adminPage + 1} dari ${totalPages || 1}${adminPage > 0 ? ' — <button onclick="adminPage--; loadTickets()" class="text-brand-700 font-bold hover:underline">← Sebelumnya</button>' : ''}${adminPage + 1 < totalPages ? ' — <button onclick="adminPage++; loadTickets()" class="text-brand-700 font-bold hover:underline">Selanjutnya →</button>' : ''}</td></tr>`;
        tableBody.innerHTML += paginationRow.outerHTML;

    } catch (err) {
        console.error('Error loading tickets:', err);
        tableBody.innerHTML = `<tr><td colspan="7" class="p-8 text-center text-red-500 font-medium">Gagal memuat data: ${escapeHtml(err.message)}</td></tr>`;
    }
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
    const total = totalCount || allTickets.length;
    const pending = allTickets.filter(t => t.status === 'PENDING').length;
    const process = allTickets.filter(t => t.status === 'IN_REVIEW' || t.status === 'AUDIENSI').length;
    const resolved = allTickets.filter(t => t.status === 'RESOLVED').length;

    const elTotal = document.getElementById('statTotal');
    const elPending = document.getElementById('statPending');
    const elProcess = document.getElementById('statProcess');
    const elResolved = document.getElementById('statResolved');

    if (elTotal) elTotal.innerText = total;
    if (elPending) elPending.innerText = pending;
    if (elProcess) elProcess.innerText = process;
    if (elResolved) elResolved.innerText = resolved;
}

// ==========================================
// HELPER: ESCAPE HTML (CEGAH XSS)
// ==========================================
function escapeHtml(str) {
    if (str === null || str === undefined) return '';
    return String(str)
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#039;');
}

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
                    <div class="text-[10px] text-slate-400">NIM: ${escapeHtml(ticket.nim || '-')} (${escapeHtml(ticket.faculty || '-')})</div>
                    ${ticket.line_id ? `<span class="inline-flex items-center gap-1 text-[10px] text-slate-600 mt-0.5">LINE: ${escapeHtml(ticket.line_id)}</span>` : ''}
                    ${ticket.email ? `<span class="inline-flex items-center gap-1 text-[10px] text-slate-600 mt-0.5">${escapeHtml(ticket.email)}</span>` : ''}
                </td>
                <td class="p-4 font-medium text-slate-700">${escapeHtml(ticket.category)}</td>
                <td class="p-4 font-bold text-slate-800 max-w-xs truncate">${escapeHtml(ticket.title)}</td>
                <td class="p-4">
                    <span class="text-[10px] font-bold px-2.5 py-1 rounded-full ${badgeColor}">${escapeHtml(ticket.status)}</span>
                </td>
                <td class="p-4 text-right">
                    <button onclick="openDetailModal('${ticket.id}')" class="bg-brand-700 hover:bg-brand-800 text-white font-bold text-[11px] px-3 py-1.5 rounded-lg transition shadow-sm">
                        Kelola
                    </button>
                </td>
            </tr>
        `;
    }).join('');
}

// ==========================================
// 7. EKSPOR DATA REKAPITULASI KE CSV
// ==========================================
function exportToCSV() {
    if (!allTickets || allTickets.length === 0) {
        showToast('Tidak ada data aduan untuk diekspor!', 'error');
        return;
    }

    let csvContent = "data:text/csv;charset=utf-8,";
        csvContent += "Kode Tiket,Tanggal,Nama Pelapor,NIM,Fakultas,Program Studi,LINE ID,Email,Kategori,Judul Masalah,Status\n";

    function csvSafe(v) { var s = String(v || ''); if (s.match(/^[=+\-@]/)) s = "'" + s; return s.replace(/"/g, '""'); }

    allTickets.forEach(t => {
        const date = new Date(t.created_at).toLocaleDateString('id-ID');
        const row = [
            csvSafe(t.ticket_code),
            csvSafe(date),
            `"${csvSafe(t.full_name || 'Tanpa Nama')}"`,
            csvSafe(t.nim),
            csvSafe(t.faculty),
            `"${csvSafe(t.study_program)}"`,
            csvSafe(t.line_id),
            csvSafe(t.email),
            csvSafe(t.category),
            `"${csvSafe(t.title)}"`,
            csvSafe(t.status)
        ].join(",");

        csvContent += row + "\r\n";
    });

    const encodedUri = encodeURI(csvContent);
    const link = document.createElement("a");
    link.setAttribute("href", encodedUri);
    link.setAttribute("download", `Rekap_Aduan_Adkesma_${new Date().toISOString().slice(0, 10)}.csv`);
    document.body.appendChild(link);

    link.click();
    document.body.removeChild(link);

    showToast('Data rekapitulasi berhasil diunduh!', 'success');
}

// ==========================================
// 8. OPEN & CLOSE MODAL DETAIL TIKET
// ==========================================
async function openDetailModal(ticketId) {
    selectedTicketId = ticketId;
    const modal = document.getElementById('detailModal');

    try {
        const { data: ticket, error } = await supabaseClient
            .from('tickets')
            .select('*')
            .eq('id', ticketId)
            .single();

        if (error) throw error;

        document.getElementById('modalTicketCode').innerText = ticket.ticket_code;
        document.getElementById('modalTitle').innerText = ticket.title;
        document.getElementById('modalCategory').innerText = `Kategori: ${ticket.category}`;
        document.getElementById('modalDescription').innerText = ticket.description;

        document.getElementById('modalName').innerText = ticket.full_name || '-';
        document.getElementById('modalNim').innerText = ticket.nim || 'Maba / Belum Ada';
        document.getElementById('modalFacultyProdi').innerText = `${ticket.faculty || '-'} / ${ticket.study_program || '-'}`;
        document.getElementById('modalLineId').innerText = ticket.line_id || '-';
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
            attachmentLink.href = ticket.attachment_url;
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
    if (!window._adminRole) { showToast('Akses ditolak. Silakan login ulang.', 'error'); return; }

    const newStatus = document.getElementById('updateStatusSelect').value;
    const newNotes = document.getElementById('updateNotesInput').value;
    const btnSave = document.getElementById('btnSaveUpdate');

    btnSave.disabled = true;
    btnSave.innerText = 'Menyimpan...';

    try {
        const { data: ticketData, error: fetchError } = await supabaseClient
            .from('tickets')
            .select('ticket_code, line_id, title')
            .eq('id', selectedTicketId)
            .single();
        if (fetchError) throw fetchError;

        const { error } = await supabaseClient
            .from('tickets')
            .update({
                status: newStatus,
                admin_notes: newNotes,
                updated_at: new Date().toISOString()
            })
            .eq('id', selectedTicketId);

        if (error) throw error;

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
function showToast(message, type = 'success') {
    const container = document.getElementById('toastContainer');
    if (!container) return;

    const toast = document.createElement('div');
    toast.className = `pointer-events-auto flex items-center gap-2 px-4 py-3 rounded-2xl text-xs font-bold text-white shadow-xl transition-all duration-300 transform translate-y-2 opacity-0 ${
        type === 'success' ? 'bg-emerald-600' : 'bg-red-600'
    }`;

    toast.innerHTML = `
        <span>${type === 'success' ? '✅' : '❌'}</span>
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

// ==========================================
// 11. LIVE CHAT ADMIN (MEMBALAS PESAN MAHASISWA)
// ==========================================
let adminChatSubscription = null;

async function openAdminChat(ticketCode) {
    const chatContainer = document.getElementById('modalAdminChatSection');
    if (!chatContainer) return;

    chatContainer.classList.remove('hidden');
    document.getElementById('adminChatTicketCode').innerText = ticketCode;

    await loadAdminMessages(ticketCode);
    subscribeAdminRealtimeChat(ticketCode);
}

function closeAdminChat() {
    const chatContainer = document.getElementById('modalAdminChatSection');
    if (chatContainer) chatContainer.classList.add('hidden');

    if (adminChatSubscription) {
        supabaseClient.removeChannel(adminChatSubscription);
        adminChatSubscription = null;
    }
}

async function loadAdminMessages(ticketCode) {
    const chatList = document.getElementById('adminChatMessagesList');
    if (!chatList) return;

    try {
        const { data: messages, error } = await supabaseClient
            .from('messages')
            .select('*')
            .eq('ticket_code', ticketCode)
            .order('created_at', { ascending: true });

        if (error) throw error;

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

        const senderLabel = isAdmin ? '🛡️ Tim Pengurus (Anda)' : (isAi ? '🤖 Asisten AI' : '👤 Mahasiswa');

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
        const { error } = await supabaseClient
            .from('messages')
            .insert([
                {
                    ticket_code: ticketCode,
                    sender_type: 'admin',
                    sender_name: 'Tim Pengurus Adkesma',
                    message: messageText
                }
            ]);

        if (error) throw error;

        await supabaseClient
            .from('tickets')
            .update({ status: 'IN_REVIEW' })
            .eq('ticket_code', ticketCode)
            .eq('status', 'PENDING');

    } catch (err) {
        console.error('Gagal kirim pesan admin:', err);
        showToast('Gagal mengirim balasan chat.', 'error');
    }
}

function subscribeAdminRealtimeChat(ticketCode) {
    if (adminChatSubscription) {
        supabaseClient.removeChannel(adminChatSubscription);
        adminChatSubscription = null;
    }

    adminChatSubscription = supabaseClient
        .channel(`admin_chat_${ticketCode}`)
        .on('postgres_changes', {
            event: 'INSERT',
            schema: 'public',
            table: 'messages',
            filter: `ticket_code=eq.${ticketCode}`
        }, payload => {
            const chatList = document.getElementById('adminChatMessagesList');
            if (!chatList) return;

            if (chatList.querySelector('.text-center')) {
                chatList.innerHTML = '';
            }

            const m = payload.new;
            const isAdmin = m.sender_type === 'admin';
            const isAi = m.sender_type === 'ai';

            let bubbleAlign = 'mr-auto bg-white text-slate-800 border border-slate-200';
            if (isAdmin) bubbleAlign = 'ml-auto bg-brand-700 text-white';
            else if (isAi) bubbleAlign = 'mr-auto bg-purple-50 text-purple-900 border border-purple-200';

            const senderLabel = isAdmin ? '🛡️ Tim Pengurus (Anda)' : (isAi ? '🤖 Asisten AI' : '👤 Mahasiswa');

            const newBubble = document.createElement('div');
            newBubble.className = `max-w-[85%] ${isAdmin ? 'text-right' : 'text-left'}`;
            newBubble.innerHTML = `
                <span class="text-[9px] font-bold text-slate-400 block mb-0.5">${senderLabel}</span>
                <div class="p-3 rounded-2xl shadow-sm text-xs leading-relaxed ${bubbleAlign}">
                    ${escapeHtml(m.message)}
                </div>
            `;
            chatList.appendChild(newBubble);
            chatList.scrollTop = chatList.scrollHeight;
        })
        .subscribe();
}

// ==========================================
// 12. CEK SESSION SAAT HALAMAN DIBUKA
// ==========================================
document.addEventListener('DOMContentLoaded', () => {
    checkExistingSession();
});