// ===================================================
// KONEKSI SUPABASE & KONFIGURASI ADMIN
// ===================================================
const SUPABASE_URL = 'https://gqzhxazflckgjknempdq.supabase.co'; 
// ⚠️ PASTIKAN KODE DI BAWAH DISAMAKAN DENGAN ANON KEY ASLI LU DI APP.JS!
const SUPABASE_ANON_KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Imdxemh4YXpmbGNrZ2prbmVtcGRxIiwicm9sZSI6ImFub24iLCJpYXQiOjE3ODQ5MDU4MTgsImV4cCI6MjEwMDQ4MTgxOH0.Djf8y5PY3vStI_kccW5VX0k_cwPU7LaVVSGuZUdp2_M'; 
const supabaseClient = window.supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY);

// 🔑 SETTING PIN ADMIN
const ADMIN_PIN = "1977"; 

let currentSelectedTicketId = null;

// ==========================================
// LOGIKA VERIFIKASI PIN
// ==========================================
function verifyPin(event) {
    event.preventDefault();
    const inputPin = document.getElementById('adminPinInput').value.trim();
    const errorMsg = document.getElementById('pinErrorMsg');
    const modal = document.getElementById('pinModal');

    if (inputPin === ADMIN_PIN) {
        errorMsg.classList.add('hidden');
        modal.classList.add('hidden'); // Sembunyikan modal proteksi PIN
        loadTickets(); // Muat data tiket setelah PIN benar
    } else {
        errorMsg.classList.remove('hidden');
        document.getElementById('adminPinInput').value = '';
        document.getElementById('adminPinInput').focus();
    }
}

// ==========================================
// 1. FETCH & DISPLAY DAFTAR TIKET
// ==========================================
async function loadTickets() {
    const tableBody = document.getElementById('ticketTableBody');
    const filterStatus = document.getElementById('filterStatus') ? document.getElementById('filterStatus').value : 'ALL';

    if (!tableBody) return;

    tableBody.innerHTML = `<tr><td colspan="7" class="p-8 text-center text-slate-400 italic">Memuat data aduan...</td></tr>`;

    try {
        let query = supabaseClient
            .from('tickets')
            .select('*')
            .order('created_at', { ascending: false });

        if (filterStatus !== 'ALL') {
            query = query.eq('status', filterStatus);
        }

        const { data: tickets, error } = await query;

        if (error) throw error;

        if (!tickets || tickets.length === 0) {
            tableBody.innerHTML = `<tr><td colspan="7" class="p-8 text-center text-slate-400 italic">Belum ada aduan masuk.</td></tr>`;
            return;
        }

        tableBody.innerHTML = tickets.map(ticket => {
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
                    <td class="p-4 font-bold text-brand-800">${ticket.ticket_code}</td>
                    <td class="p-4 text-slate-500">${createdDate}</td>
                    <td class="p-4 font-medium text-slate-700">${ticket.category}</td>
                    <td class="p-4 font-bold text-slate-800 max-w-xs truncate">${ticket.title}</td>
                    <td class="p-4">
                        ${ticket.is_anonymous ? '<span class="text-purple-700 bg-purple-50 px-2 py-0.5 rounded font-bold">Anonim</span>' : '<span class="text-slate-600 font-semibold">Terbuka</span>'}
                    </td>
                    <td class="p-4">
                        <span class="text-[10px] font-bold px-2 py-1 rounded-full ${badgeColor}">${ticket.status}</span>
                    </td>
                    <td class="p-4 text-right">
                        <button onclick="openDetailModal('${ticket.id}')" class="bg-brand-700 hover:bg-brand-800 text-white font-bold text-[11px] px-3 py-1.5 rounded-lg transition shadow-sm">
                            Kelola
                        </button>
                    </td>
                </tr>
            `;
        }).join('');

    } catch (err) {
        console.error('Error loading tickets:', err);
        tableBody.innerHTML = `<tr><td colspan="7" class="p-8 text-center text-red-500 font-medium">Gagal memuat data: ${err.message}</td></tr>`;
    }
}

// ==========================================
// 2. BUKA MODAL DETAIL TIKET
// ==========================================
async function openDetailModal(ticketId) {
    currentSelectedTicketId = ticketId;
    const modal = document.getElementById('detailModal');

    try {
        const { data: ticket, error } = await supabaseClient
            .from('tickets')
            .select('*')
            .eq('id', ticketId)
            .single();

        if (error || !ticket) throw new Error('Data tiket tidak ditemukan');

        document.getElementById('modalTicketCode').innerText = ticket.ticket_code;
        document.getElementById('modalStatusBadge').innerText = ticket.status;
        document.getElementById('modalTitle').innerText = ticket.title;
        document.getElementById('modalCategory').innerText = `Kategori: ${ticket.category}`;
        document.getElementById('modalDescription').innerText = ticket.description;
        document.getElementById('updateStatusSelect').value = ticket.status;
        document.getElementById('updateNotesInput').value = '';

        const attachmentWrapper = document.getElementById('modalAttachmentWrapper');
        if (ticket.attachment_url) {
            document.getElementById('modalAttachmentLink').href = ticket.attachment_url;
            attachmentWrapper.classList.remove('hidden');
        } else {
            attachmentWrapper.classList.add('hidden');
        }

        modal.classList.remove('hidden');

    } catch (err) {
        alert('Gagal membuka detail: ' + err.message);
    }
}

function closeModal() {
    document.getElementById('detailModal').classList.add('hidden');
    currentSelectedTicketId = null;
}

// ==========================================
// 3. HANDLE UPDATE STATUS & INSERT LOG
// ==========================================
async function handleUpdateStatus(event) {
    event.preventDefault();

    if (!currentSelectedTicketId) return;

    const newStatus = document.getElementById('updateStatusSelect').value;
    const notes = document.getElementById('updateNotesInput').value;
    const btnSave = document.getElementById('btnSaveUpdate');

    btnSave.innerText = 'Menyimpan...';
    btnSave.disabled = true;

    try {
        const { error: updateError } = await supabaseClient
            .from('tickets')
            .update({ status: newStatus })
            .eq('id', currentSelectedTicketId);

        if (updateError) throw updateError;

        const { error: logError } = await supabaseClient
            .from('ticket_logs')
            .insert([
                {
                    ticket_id: currentSelectedTicketId,
                    status_to: newStatus,
                    notes: notes,
                    is_public: true
                }
            ]);

        if (logError) throw logError;

        showToast('Status aduan berhasil diperbarui!', 'success');
        closeModal();
        loadTickets();

    } catch (err) {
        console.error('Error updating status:', err);
        alert('❌ Gagal memperbarui status: ' + err.message);
    } finally {
        btnSave.innerText = 'Simpan Perubahan';
        btnSave.disabled = false;
    }
}