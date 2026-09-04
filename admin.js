// ==========================================
// STATE
// ==========================================
let selectedTicketId = null;
let currentFilter = 'ALL';
let allTickets = [];
let adminPresenceChannel = null;
let adminPage = 0;
const ADMIN_PAGE_SIZE = 50;
let paginationHTML = '';
let detailModalLoading = false;
let adminRole = null; // diset dari respons RPC, bukan window object (anti-spoof)

function attachmentObjectPath(value) {
    if (!value) return '';
    const marker = '/attachments/';
    const markerIndex = value.indexOf(marker);
    let rawPath = markerIndex >= 0 ? decodeURIComponent(value.slice(markerIndex + marker.length).split('?')[0]) : value;
    // Strip any path traversal attempts (.., leading slashes, null bytes)
    rawPath = rawPath.replace(/\.\./g, '').replace(/\0/g, '').replace(/^\/+/, '');
    return rawPath;
}

// escapeHtml & showToast moved to shared.js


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
        if (!data?.session?.user?.id) throw new Error('Sesi login tidak valid. Silakan coba lagi.');

        const { data: adminCheck, error: adminError } = await supabaseClient
            .from('admin_users')
            .select('role')
            .eq('user_id', data.session.user.id)
            .maybeSingle();
        if (adminError) throw adminError;
        if (!adminCheck) throw new Error('Akun ini tidak terdaftar sebagai admin.');

        window._adminRole = adminCheck.role;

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

// Cek apakah admin sudah login sebelumnya (session tersimpan)
async function checkExistingSession() {
    try {
        const { data: { session }, error: sessionError } = await supabaseClient.auth.getSession();
        if (sessionError) throw sessionError;

        if (!session) {
            document.getElementById('loginModal').classList.remove('hidden');
            return;
        }

        const { data: adminCheck, error: adminError } = await supabaseClient
            .from('admin_users')
            .select('role')
            .eq('user_id', session.user.id)
            .maybeSingle();

        if (adminError) throw adminError;

        if (adminCheck) {
            window._adminRole = adminCheck.role;
            adminRole = adminCheck.role;
            document.getElementById('loginModal').classList.add('hidden');
            initAdminPresence();
            loadTickets();
        } else {
            await supabaseClient.auth.signOut();
            document.getElementById('loginModal').classList.remove('hidden');
            document.getElementById('loginErrorMsg').innerText = 'Akun ini tidak terdaftar sebagai admin.';
            document.getElementById('loginErrorMsg').classList.remove('hidden');
        }
    } catch (err) {
        console.error('Session check gagal:', err);
        showToast('Gagal memeriksa sesi login. Coba refresh halaman.', 'error');
        document.getElementById('loginModal')?.classList.remove('hidden');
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
        updateStatusCounts();

        const totalPages = Math.ceil((count || 0) / ADMIN_PAGE_SIZE);
        paginationHTML = `<tr><td colspan="7" class="p-3 text-center text-xs text-slate-400">Halaman ${adminPage + 1} dari ${totalPages || 1}${adminPage > 0 ? ' · <button onclick="adminPage--; loadTickets()" class="text-brand-700 font-bold hover:underline">← Sebelumnya</button>' : ''}${adminPage + 1 < totalPages ? ' · <button onclick="adminPage++; loadTickets()" class="text-brand-700 font-bold hover:underline">Selanjutnya →</button>' : ''}</td></tr>`;

        renderTickets();

    } catch (err) {
        console.error('Error loading tickets:', err);
        paginationHTML = '';
        tableBody.innerHTML = `<tr><td colspan="7" class="p-8 text-center text-red-500 font-medium">Gagal memuat data: ${escapeHtml(err.message)}</td></tr>`;
    }
}

async function updateStatusCounts() {
    try {
        const statuses = ['PENDING', 'IN_REVIEW', 'AUDIENSI', 'RESOLVED'];
        const results = await Promise.all(statuses.map(s =>
            supabaseClient.from('tickets').select('id', { count: 'exact', head: true }).eq('status', s)
        ));
        const pendingEl = document.getElementById('statPending');
        const processEl = document.getElementById('statProcess');
        const resolvedEl = document.getElementById('statResolved');
        if (pendingEl) pendingEl.innerText = results[0].count || 0;
        if (processEl) processEl.innerText = (results[1].count || 0) + (results[2].count || 0);
        if (resolvedEl) resolvedEl.innerText = results[3].count || 0;
    } catch (err) {
        console.error('Gagal memuat statistik status:', err);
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
        const { data, error } = await supabaseClient
            .from('tickets')
            .select('*')
            .order('created_at', { ascending: false })
            .range(exportPage * ADMIN_PAGE_SIZE, (exportPage + 1) * ADMIN_PAGE_SIZE - 1);
        if (error) { showToast('Gagal menyiapkan ekspor: ' + error.message, 'error'); return; }
        exportRows.push(...(data || []));
        if (!data || data.length < ADMIN_PAGE_SIZE) break;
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
        const { data: ticket, error } = await supabaseClient
            .from('tickets')
            .select('*')
            .eq('id', ticketId)
            .single();

        if (error) throw error;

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
            const { data: signedAttachment, error: signedAttachmentError } = await supabaseClient.storage
                .from('attachments')
                .createSignedUrl(attachmentObjectPath(ticket.attachment_url), 300);
            if (signedAttachmentError) throw signedAttachmentError;
            attachmentLink.href = signedAttachment.signedUrl;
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
        const { error } = await supabaseClient.rpc('admin_update_ticket', {
            p_ticket_id: selectedTicketId,
            p_status: newStatus,
            p_admin_notes: newNotes
        });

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
// Toast helper moved to shared.js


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
        const { error } = await supabaseClient.rpc('admin_send_message', {
            p_ticket_code: ticketCode,
            p_message: messageText
        });

        if (error) throw error;

    } catch (err) {
        console.error('Gagal kirim pesan admin:', err);
        input.value = messageText;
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

            const senderLabel = isAdmin ? 'Tim Pengurus (Anda)' : (isAi ? 'Asisten AI' : 'Mahasiswa');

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

    // Listen for session expiry (token refresh failure, manual signout from other tab, etc.)
    supabaseClient.auth.onAuthStateChange((event, session) => {
        if (event === 'SIGNED_OUT' || (event === 'TOKEN_REFRESHED' && !session)) {
            window._adminRole = null;
            adminRole = null;
            if (adminPresenceChannel) {
                supabaseClient.removeChannel(adminPresenceChannel);
                adminPresenceChannel = null;
            }
            const loginModal = document.getElementById('loginModal');
            if (loginModal) loginModal.classList.remove('hidden');
            showToast('Sesi login berakhir. Silakan masuk kembali.', 'error');
        }
    });
});