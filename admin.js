// ==========================================
// CONFIGURASI SUPABASE & STATE
// ==========================================
const SUPABASE_URL = 'https://gqzhxazflckgjknempdq.supabase.co'; 
const SUPABASE_KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Imdxemh4YXpmbGNrZ2prbmVtcGRxIiwicm9sZSI6ImFub24iLCJpYXQiOjE3ODQ5MDU4MTgsImV4cCI6MjEwMDQ4MTgxOH0.Djf8y5PY3vStI_kccW5VX0k_cwPU7LaVVSGuZUdp2_M'; 

const supabaseClient = supabase.createClient(SUPABASE_URL, SUPABASE_KEY);
const ADMIN_PIN = '123456'; 
let selectedTicketId = null;

// ==========================================
// 1. VERIFIKASI PIN ADMIN
// ==========================================
function verifyPin(event) {
    event.preventDefault();
    const inputPin = document.getElementById('adminPinInput').value;
    const errorMsg = document.getElementById('pinErrorMsg');
    const pinModal = document.getElementById('pinModal');

    if (inputPin === ADMIN_PIN) {
        pinModal.classList.add('hidden');
        showToast('Berhasil masuk sebagai Admin!', 'success');
        loadTickets();
    } else {
        errorMsg.classList.remove('hidden');
        document.getElementById('adminPinInput').value = '';
    }
}

// ==========================================
// 2. LOAD DAFTAR TIKET (FILTER & SEARCH PASTI SAMA)
// ==========================================
async function loadTickets() {
    const tableBody = document.getElementById('ticketTableBody');
    const filterStatus = document.getElementById('filterStatus') ? document.getElementById('filterStatus').value : 'ALL';
    const searchQuery = document.getElementById('searchAdminInput') ? document.getElementById('searchAdminInput').value.trim() : '';

    if (!tableBody) return;

    tableBody.innerHTML = `<tr><td colspan="7" class="p-8 text-center text-slate-400 italic">Memuat data aduan...</td></tr>`;

    try {
        // Ambil semua data urut berdasarkan tanggal dibuat (terbaru di atas)
        let query = supabaseClient
            .from('tickets')
            .select('*')
            .order('created_at', { ascending: false });

        // Jika filter bukan 'ALL', baru lakukan penyaringan
        if (filterStatus !== 'ALL') {
            query = query.eq('status', filterStatus);
        }

        // Jika ada query pencarian
        if (searchQuery !== '') {
            query = query.or(`ticket_code.ilike.%${searchQuery}%,title.ilike.%${searchQuery}%`);
        }

        const { data: tickets, error } = await query;

        if (error) throw error;

        if (!tickets || tickets.length === 0) {
            tableBody.innerHTML = `<tr><td colspan="7" class="p-8 text-center text-slate-400 italic">Data aduan tidak ditemukan.</td></tr>`;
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
                    <td class="p-4 font-semibold text-slate-700">
                        ${ticket.full_name || 'Tanpa Nama'} 
                        <span class="block text-[10px] text-slate-400 font-normal">${ticket.faculty || '-'} / ${ticket.nim || '-'}</span>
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
// 3. OPEN & CLOSE MODAL DETAIL TIKET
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
        document.getElementById('modalStatusBadge').innerText = ticket.status;
        document.getElementById('modalTitle').innerText = ticket.title;
        
        // Rincian Identitas Pelapor di Modal
        document.getElementById('modalCategory').innerHTML = `
            <div class="mt-2 p-3 bg-brand-50 border border-brand-100 rounded-xl space-y-1 text-slate-700 text-xs">
                <div><strong>Pelapor:</strong> ${ticket.full_name || '-'} (${ticket.nim || 'NIM Belum Ada'})</div>
                <div><strong>Fakultas / Prodi:</strong> ${ticket.faculty || '-'} - ${ticket.study_program || '-'}</div>
                <div><strong>Kategori:</strong> ${ticket.category}</div>
            </div>
        `;

        document.getElementById('modalDescription').innerText = ticket.description;

        const badgeColor = {
            'PENDING': 'bg-amber-100 text-amber-800',
            'IN_REVIEW': 'bg-blue-100 text-blue-800',
            'AUDIENSI': 'bg-purple-100 text-purple-800',
            'RESOLVED': 'bg-emerald-100 text-emerald-800',
            'REJECTED': 'bg-red-100 text-red-800'
        }[ticket.status] || 'bg-slate-100 text-slate-800';

        document.getElementById('modalStatusBadge').className = `text-[10px] font-bold px-2.5 py-1 rounded-full ${badgeColor}`;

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

    } catch (err) {
        showToast('Gagal memuat detail tiket: ' + err.message, 'error');
    }
}

function closeModal() {
    document.getElementById('detailModal').classList.add('hidden');
    selectedTicketId = null;
}

// ==========================================
// 4. HANDLE UPDATE STATUS & BALASAN
// ==========================================
async function handleUpdateStatus(event) {
    event.preventDefault();

    if (!selectedTicketId) return;

    const newStatus = document.getElementById('updateStatusSelect').value;
    const newNotes = document.getElementById('updateNotesInput').value;
    const btnSave = document.getElementById('btnSaveUpdate');

    btnSave.disabled = true;
    btnSave.innerText = 'Menyimpan...';

    try {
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
// 5. TOAST NOTIFICATION HELPER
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
        <span>${message}</span>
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
