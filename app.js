// ==========================================
// CONFIGURASI SUPABASE & STATE
// ==========================================
const SUPABASE_URL = 'https://gqzhxazflckgjknempdq.supabase.co'; 
const SUPABASE_KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Imdxemh4YXpmbGNrZ2prbmVtcGRxIiwicm9sZSI6ImFub24iLCJpYXQiOjE3ODQ5MDU4MTgsImV4cCI6MjEwMDQ4MTgxOH0.Djf8y5PY3vStI_kccW5VX0k_cwPU7LaVVSGuZUdp2_M'; 

const supabaseClient = supabase.createClient(SUPABASE_URL, SUPABASE_KEY);
let generatedTicketCode = '';
let userChatSubscription = null;

// ==========================================
// 1. SUBMIT LAPORAN BARU
// ==========================================
async function submitLaporan(event) {
    event.preventDefault();
    const btnSubmit = document.getElementById('btnSubmitLaporan');
    btnSubmit.disabled = true;
    btnSubmit.innerHTML = 'Memproses Aduan... <span class="animate-pulse">⏳</span>';

    try {
        const name = document.getElementById('formName').value;
        const phone = document.getElementById('formPhone').value;
        const nim = document.getElementById('formNIM').value || null;
        const faculty = document.getElementById('formFaculty').value;
        const studyProgram = document.getElementById('formStudyProgram').value;
        const category = document.getElementById('formCategory').value;
        const title = document.getElementById('formTitle').value;
        const description = document.getElementById('formDescription').value;
        const fileInput = document.getElementById('formAttachment');
        let attachmentUrl = null;

        if (fileInput && fileInput.files.length > 0) {
            const file = fileInput.files[0];
            const fileExt = file.name.split('.').pop();
            const fileName = `lampiran_${Date.now()}.${fileExt}`;
            
            const { error: uploadError } = await supabaseClient.storage.from('attachments').upload(fileName, file);
            if (uploadError) throw uploadError;

            const { data: publicUrlData } = supabaseClient.storage.from('attachments').getPublicUrl(fileName);
            attachmentUrl = publicUrlData.publicUrl;
        }

        const { data: insertedData, error: insertError } = await supabaseClient
            .from('tickets')
            .insert([{ full_name: name, phone: phone, nim: nim, faculty: faculty, study_program: studyProgram, category: category, title: title, description: description, attachment_url: attachmentUrl, status: 'PENDING' }])
            .select().single();

        if (insertError) throw insertError;

        generatedTicketCode = insertedData.ticket_code;
        saveTicketToLocal(generatedTicketCode);

        document.getElementById('displayTicketCode').innerText = generatedTicketCode;
        document.getElementById('successTicketModal').classList.remove('hidden');
        document.getElementById('formAduanMain').reset();

    } catch (err) {
        showToast('Gagal mengirim laporan: ' + err.message, 'error');
    } finally {
        btnSubmit.disabled = false;
        btnSubmit.innerHTML = `<span>Kirim Laporan & Buat Tiket</span><svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M14 5l7 7m0 0l-7 7m7-7H3"></path></svg>`;
    }
}

// ==========================================
// 2. TRACKING STATUS TIKET & LIVE CHAT USER
// ==========================================
async function trackLaporan(event) {
    if(event) event.preventDefault();
    const ticketCodeInput = document.getElementById('inputTicketCode').value.trim().toUpperCase();
    const resultContainer = document.getElementById('trackingResultContainer');
    const btnTrack = document.getElementById('btnTrackCode');

    if (!ticketCodeInput) return;
    btnTrack.disabled = true;
    btnTrack.innerText = 'Mencari Tiket...';
    resultContainer.classList.add('hidden');

    if (userChatSubscription) {
        supabaseClient.removeChannel(userChatSubscription);
        userChatSubscription = null;
    }

    try {
        const { data: tickets, error } = await supabaseClient.from('tickets').select('*').ilike('ticket_code', `%${ticketCodeInput}%`);

        if (error || !tickets || tickets.length === 0) {
            resultContainer.innerHTML = `<div class="p-4 bg-red-50 border border-red-200 rounded-2xl text-xs text-red-600 font-bold text-center shadow-sm">❌ Kode Tiket <strong>"${ticketCodeInput}"</strong> tidak ditemukan.</div>`;
            resultContainer.classList.remove('hidden');
            return;
        }

        renderTrackingResult(tickets[0]);
        loadUserMessages(tickets[0].ticket_code);
        subscribeUserRealtimeChat(tickets[0].ticket_code);

    } catch (err) {
        showToast('Terjadi kesalahan saat melacak tiket.', 'error');
    } finally {
        btnTrack.disabled = false;
        btnTrack.innerHTML = `<span>Cek Progres Laporan</span><svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z"></path></svg>`;
    }
}

function renderTrackingResult(ticket) {
    const resultContainer = document.getElementById('trackingResultContainer');
    if(!resultContainer) return;

    const badgeColor = {
        'PENDING': 'bg-amber-100 text-amber-800 border-amber-200',
        'IN_REVIEW': 'bg-sky-100 text-sky-800 border-sky-200',
        'AUDIENSI': 'bg-indigo-100 text-indigo-800 border-indigo-200',
        'RESOLVED': 'bg-emerald-100 text-emerald-800 border-emerald-200',
        'REJECTED': 'bg-red-100 text-red-800 border-red-200'
    }[ticket.status] || 'bg-slate-100 text-slate-800 border-slate-200';

    const createdDate = new Date(ticket.created_at).toLocaleDateString('id-ID', { day: 'numeric', month: 'long', year: 'numeric' });

    resultContainer.innerHTML = `
        <div class="p-5 bg-white border border-slate-200 rounded-3xl text-xs space-y-4 text-left shadow-lg shadow-slate-200/50" id="currentTrackedTicket" data-code="${ticket.ticket_code}">
            <div class="flex items-center justify-between border-b border-slate-100 pb-3">
                <div>
                    <span class="text-[10px] text-slate-400 uppercase font-extrabold tracking-wider block mb-0.5">Kode Tiket Ditemukan</span>
                    <span class="font-black text-brand-800 text-base tracking-wide">${ticket.ticket_code}</span>
                </div>
                <span class="px-3 py-1.5 rounded-full text-[10px] font-extrabold border ${badgeColor}">${ticket.status}</span>
            </div>
            <div class="bg-slate-50 p-4 rounded-2xl border border-slate-100">
                <span class="text-[10px] text-slate-400 uppercase font-bold tracking-wider block mb-1">Judul & Kategori</span>
                <p class="font-bold text-slate-800 text-sm mb-1">${ticket.title}</p>
                <p class="text-[11px] text-slate-500 font-medium">Kategori: ${ticket.category} • ${createdDate}</p>
            </div>
            <div class="p-4 bg-brand-50/50 rounded-2xl border border-brand-100/50">
                <span class="text-[10px] text-brand-700 font-extrabold uppercase tracking-wider block mb-1.5">⚡ Tindak Lanjut Tim Adkesma:</span>
                <p class="text-slate-700 text-xs font-medium italic leading-relaxed">${ticket.admin_notes || 'Belum ada catatan pembaruan dari pengurus. Aduan kamu sedang dalam antrean peninjauan.'}</p>
            </div>
            <div class="mt-2 pt-4 border-t border-slate-100">
                <h4 class="text-sm font-extrabold text-slate-800 mb-3 flex items-center gap-1.5">💬 Live Chat Diskusi</h4>
                <div id="userChatMessagesList" class="h-56 overflow-y-auto p-4 bg-slate-50 border border-slate-200 rounded-2xl space-y-3 mb-3 flex flex-col shadow-inner custom-scrollbar"></div>
                <div class="flex gap-2">
                    <input type="text" id="userChatInput" placeholder="Ketik pesan..." class="flex-1 text-xs p-3.5 bg-white border border-slate-300 rounded-xl focus:border-brand-500 outline-none transition-all shadow-sm">
                    <button type="button" onclick="sendUserMessageDirect('${ticket.ticket_code}')" class="bg-brand-700 hover:bg-brand-800 text-white font-bold text-xs px-5 py-3.5 rounded-xl transition shadow-md">Kirim</button>
                </div>
            </div>
        </div>
    `;
    resultContainer.classList.remove('hidden');
}


// ==========================================
// 3. LIVE CHAT MAHASISWA & ADMIN PRESENCE
// ==========================================
async function sendUserMessageDirect(ticketCode) {
    const input = document.getElementById('userChatInput');
    if (!input || !input.value.trim()) return;
    const messageText = input.value.trim();
    input.value = '';
    try {
        await supabaseClient.from('messages').insert([{ ticket_code: ticketCode, sender_type: 'student', sender_name: 'Mahasiswa Pelapor', message: messageText }]);
    } catch (err) { showToast('Gagal mengirim pesan.', 'error'); }
}

async function loadUserMessages(ticketCode) {
    const chatList = document.getElementById('userChatMessagesList');
    if (!chatList) return;
    try {
        const { data: messages } = await supabaseClient.from('messages').select('*').eq('ticket_code', ticketCode).order('created_at', { ascending: true });
        if (!messages || messages.length === 0) {
            chatList.innerHTML = `<div class="text-center text-slate-400 py-8 text-[11px] font-bold">Belum ada percakapan.</div>`;
            return;
        }
        renderUserMessagesList(messages);
    } catch (err) { chatList.innerHTML = `<div class="text-center text-red-500 py-4 text-xs font-bold">Gagal memuat pesan.</div>`; }
}

function renderUserMessagesList(messages) {
    const chatList = document.getElementById('userChatMessagesList');
    if (!chatList) return;
    chatList.innerHTML = messages.map(m => {
        const isStudent = m.sender_type === 'student';
        let bubbleAlign = isStudent ? 'ml-auto bg-brand-600 text-white' : 'mr-auto bg-white text-slate-800 border';
        return `
            <div class="max-w-[85%] ${isStudent ? 'ml-auto text-right' : 'mr-auto text-left'}">
                <span class="text-[9px] font-extrabold text-slate-400 block mb-1 uppercase">${isStudent ? 'Anda' : 'Adkesma'}</span>
                <div class="p-3 rounded-2xl text-[11px] font-medium leading-relaxed ${bubbleAlign} shadow-sm">${m.message}</div>
            </div>
        `;
    }).join('');
    chatList.scrollTop = chatList.scrollHeight;
}

function subscribeUserRealtimeChat(ticketCode) {
    if (userChatSubscription) return;
    userChatSubscription = supabaseClient.channel(`user_chat_${ticketCode}`)
        .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'messages', filter: `ticket_code=eq.${ticketCode}` }, payload => {
            const chatList = document.getElementById('userChatMessagesList');
            if (chatList && chatList.querySelector('.text-center')) chatList.innerHTML = '';
            const m = payload.new;
            const isStudent = m.sender_type === 'student';
            const newBubble = document.createElement('div');
            newBubble.className = `max-w-[85%] ${isStudent ? 'ml-auto text-right' : 'mr-auto text-left'}`;
            newBubble.innerHTML = `<span class="text-[9px] font-extrabold text-slate-400 block mb-1 uppercase">${isStudent ? 'Anda' : 'Adkesma'}</span><div class="p-3 rounded-2xl text-[11px] font-medium leading-relaxed ${isStudent ? 'bg-brand-600 text-white' : 'bg-white text-slate-800 border'} shadow-sm">${m.message}</div>`;
            chatList.appendChild(newBubble);
            chatList.scrollTop = chatList.scrollHeight;
        }).subscribe();
}

function initAdminPresenceListener() {
    const dotStatus = document.getElementById('adminDotStatus');
    const textStatus = document.getElementById('adminTextStatus');
    if (!dotStatus || !textStatus) return;
    const presenceChannel = supabaseClient.channel('adkesma_admin_presence');
    presenceChannel.on('presence', { event: 'sync' }, () => {
        const isOnline = Object.values(presenceChannel.presenceState()).flat().length > 0;
        dotStatus.className = isOnline ? "w-2.5 h-2.5 rounded-full bg-emerald-400 animate-pulse" : "w-2.5 h-2.5 rounded-full bg-white/40";
        textStatus.innerHTML = isOnline ? "Tim Adkesma: <strong class='text-emerald-100 font-bold'>Online / Standby</strong>" : "Tim Adkesma: <span class='text-white/70'>Sedang Offline</span>";
    }).subscribe();
}

// ==========================================
// 4. RIWAYAT LOKAL & UTILS
// ==========================================
function saveTicketToLocal(ticketCode) {
    let myTickets = JSON.parse(localStorage.getItem('bem_upnvj_my_tickets') || '[]');
    if (!myTickets.includes(ticketCode)) {
        myTickets.unshift(ticketCode);
        if (myTickets.length > 5) myTickets.pop();
        localStorage.setItem('bem_upnvj_my_tickets', JSON.stringify(myTickets));
    }
}
async function loadLocalTicketHistory() {
    const container = document.getElementById('localHistoryContainer');
    const listEl = document.getElementById('localTicketList');
    if (!container || !listEl) return;
    const myTickets = JSON.parse(localStorage.getItem('bem_upnvj_my_tickets') || '[]');
    if (myTickets.length === 0) { container.classList.add('hidden'); return; }
    container.classList.remove('hidden');
    listEl.innerHTML = `<div class="text-[10px] font-bold text-slate-400">Memuat riwayat...</div>`;
    try {
        const { data: tickets } = await supabaseClient.from('tickets').select('*').in('ticket_code', myTickets);
        if (!tickets || tickets.length === 0) {
             listEl.innerHTML = `<div class="text-[11px] text-slate-400 font-medium">Tidak ada data tiket aktif.</div>`;
             return;
        }
        listEl.innerHTML = tickets.map(t => {
            const badge = {'PENDING':'text-amber-800','IN_REVIEW':'text-sky-800','RESOLVED':'text-emerald-800'}[t.status] || 'text-slate-800';
            return `
                <div onclick="fillAndTrack('${t.ticket_code}')" class="p-4 bg-white border rounded-2xl cursor-pointer hover:border-brand-400 flex items-center justify-between">
                    <div>
                        <div class="flex items-center gap-2 mb-1.5">
                            <span class="text-sm font-extrabold text-slate-900">${t.ticket_code}</span>
                            <span class="text-[9px] font-black px-2 py-0.5 rounded-full border ${badge}">${t.status}</span>
                        </div>
                        <p class="text-[11px] text-slate-500 font-medium truncate max-w-[200px]">${t.title}</p>
                    </div>
                    <div class="w-8 h-8 bg-slate-50 text-brand-600 rounded-full flex items-center justify-center font-bold">↗</div>
                </div>`;
        }).join('');
    } catch (err) {}
}
function fillAndTrack(code) {
    document.getElementById('inputTicketCode').value = code;
    document.getElementById('formTrackMain').dispatchEvent(new Event('submit'));
}
function clearLocalHistory() {
    localStorage.removeItem('bem_upnvj_my_tickets');
    document.getElementById('localHistoryContainer').classList.add('hidden');
    showToast('Riwayat dihapus', 'success');
}
function copyTicketCode() {
    navigator.clipboard.writeText(generatedTicketCode);
    showToast('Kode disalin!', 'success');
}
function closeSuccessModal() {
    document.getElementById('successTicketModal').classList.add('hidden');
    switchTab('track'); loadLocalTicketHistory();
    fillAndTrack(generatedTicketCode);
}
function showToast(message, type = 'success') {
    const container = document.getElementById('toastContainer');
    if (!container) return;
    const toast = document.createElement('div');
    toast.className = `pointer-events-auto flex items-center gap-2 px-5 py-3.5 rounded-2xl text-xs font-bold text-white shadow-xl transition-all duration-300 transform translate-y-2 opacity-0 ${type === 'success' ? 'bg-emerald-600' : 'bg-red-600'}`;
    toast.innerHTML = `<span>${type === 'success' ? '✅' : '❌'}</span><span>${message}</span>`;
    container.appendChild(toast);
    setTimeout(() => toast.classList.remove('translate-y-2', 'opacity-0'), 10);
    setTimeout(() => { toast.classList.add('opacity-0', 'translate-y-2'); setTimeout(() => toast.remove(), 300); }, 3000);
}

// ==========================================
// 5. RENDER FUNGSI HALAMAN (TRANSPARANSI & SUPERADMIN)
// ==========================================
async function loadPublicTransparency() {
    const tableBody = document.getElementById('publicTableBody');
    if (!tableBody) return;
    try {
        const { data: tickets } = await supabaseClient.from('tickets').select('ticket_code, created_at, category, title, status').order('created_at', { ascending: false });
        const allTickets = tickets || [];
        
        if (document.getElementById('pubStatTotal')) document.getElementById('pubStatTotal').innerText = allTickets.length;
        if (document.getElementById('pubStatPending')) document.getElementById('pubStatPending').innerText = allTickets.filter(t => t.status === 'PENDING').length;
        if (document.getElementById('pubStatProcess')) document.getElementById('pubStatProcess').innerText = allTickets.filter(t => t.status === 'IN_REVIEW' || t.status === 'AUDIENSI').length;
        if (document.getElementById('pubStatResolved')) document.getElementById('pubStatResolved').innerText = allTickets.filter(t => t.status === 'RESOLVED').length;
        
        if (allTickets.length === 0) { tableBody.innerHTML = `<tr><td colspan="5" class="p-8 text-center text-slate-400">Belum ada aduan.</td></tr>`; return; }

        tableBody.innerHTML = allTickets.slice(0, 10).map(t => {
            const badge = {'PENDING':'text-amber-700 bg-amber-50','IN_REVIEW':'text-sky-700 bg-sky-50','RESOLVED':'text-emerald-700 bg-emerald-50'}[t.status] || 'text-slate-700 bg-slate-50';
            return `<tr class="hover:bg-slate-50 transition border-b border-slate-100"><td class="p-4 font-bold text-brand-800">${t.ticket_code}</td><td class="p-4 text-slate-500">${new Date(t.created_at).toLocaleDateString('id-ID')}</td><td class="p-4">${t.category}</td><td class="p-4 font-bold max-w-[200px] truncate">${t.title}</td><td class="p-4 text-right"><span class="text-[10px] font-bold px-2.5 py-1 rounded-full border ${badge}">${t.status}</span></td></tr>`;
        }).join('');
    } catch (err) {}
}

async function loadSuperadminDashboardData() {
    const tableBody = document.getElementById('superadminTableBody'); // Sesuai dengan HTML baru
    if (!tableBody) return;
    try {
        tableBody.innerHTML = `<tr><td colspan="6" class="py-6 text-center text-slate-400 text-xs">Memuat data dari database...</td></tr>`;
        const { data: tickets, error } = await supabaseClient.from('tickets').select('*').order('created_at', { ascending: false });
        
        if (error) throw error;
        
        if (document.getElementById('superadminTotalMasuk')) document.getElementById('superadminTotalMasuk').innerText = tickets.length;
        
        if (tickets.length === 0) { 
            tableBody.innerHTML = `<tr><td colspan="6" class="py-6 text-center text-slate-400 text-xs">Kosong. Belum ada pengaduan.</td></tr>`; 
            return; 
        }

        tableBody.innerHTML = tickets.map(t => {
            const badgeColor = {
                'PENDING': 'bg-amber-50 text-amber-700 border-amber-200',
                'IN_REVIEW': 'bg-sky-50 text-sky-700 border-sky-200',
                'AUDIENSI': 'bg-indigo-50 text-indigo-700 border-indigo-200',
                'RESOLVED': 'bg-emerald-50 text-emerald-700 border-emerald-200',
                'REJECTED': 'bg-red-50 text-red-700 border-red-200'
            }[t.status] || 'bg-slate-50 text-slate-700 border-slate-200';
            
            return `
                <tr class="hover:bg-slate-50 transition group border-b border-slate-100">
                    <td class="py-4 px-6 font-bold text-brand-700">${t.ticket_code}</td>
                    <td class="py-4 px-6 text-slate-500 text-xs">${new Date(t.created_at).toLocaleDateString('id-ID', {day: 'numeric', month: 'short', year: 'numeric'})}</td>
                    <td class="py-4 px-6"><div class="font-bold text-slate-900">${t.full_name}</div><div class="text-[11px] text-slate-500 mb-1">NIM: ${t.nim || '-'} (${t.faculty})</div><div class="text-[11px] text-brand-600 font-semibold">📞 ${t.phone}</div></td>
                    <td class="py-4 px-6"><div class="text-[10px] font-extrabold text-slate-400 uppercase tracking-wider mb-1">${t.category}</div><div class="font-bold text-slate-900 text-xs truncate max-w-[200px]">${t.title}</div></td>
                    <td class="py-4 px-6"><span class="border text-[10px] font-extrabold px-2 py-1 rounded-full uppercase ${badgeColor}">${t.status}</span></td>
                    <td class="py-4 px-6 text-right"><button onclick="hapusLaporanPermanent('${t.ticket_code}')" class="bg-white border border-red-200 text-red-600 hover:bg-red-50 font-bold text-[11px] px-3 py-2 rounded-lg transition shadow-sm">Hapus Permanen</button></td>
                </tr>`;
        }).join('');
    } catch (err) {
        tableBody.innerHTML = `<tr><td colspan="6" class="py-6 text-center text-red-500 text-xs">Gagal memuat data.</td></tr>`; 
    }
}

async function hapusLaporanPermanent(ticketCode) {
    if (!confirm(`⚠️ Yakin hapus PERMANEN tiket ${ticketCode}?\n\nData akan terhapus dari semua sistem.`)) return;
    try {
        const { error } = await supabaseClient.from('tickets').delete().eq('ticket_code', ticketCode);
        if (error) throw error;
        
        let myTickets = JSON.parse(localStorage.getItem('bem_upnvj_my_tickets') || '[]');
        myTickets = myTickets.filter(code => code !== ticketCode);
        localStorage.setItem('bem_upnvj_my_tickets', JSON.stringify(myTickets));
        
        showToast('Berhasil dihapus', 'success');
        
        // Sengaja tidak ditaruh loadSuperadminDashboardData() di sini, 
        // biar listener realtime di bawah yang memicu refresh (jika Realtime aktif).
        // Tapi untuk jaga-jaga kalau realtime Supabase mati, kita refresh manual:
        loadSuperadminDashboardData(); 
        
    } catch (err) { showToast('Gagal hapus: ' + err.message, 'error'); }
}

// ==========================================
// 6. GLOBAL TICKET REALTIME SYNC (KUNCI SINKRONISASI)
// ==========================================
function initGlobalTicketListener() {
    supabaseClient
        .channel('global_ticket_changes')
        .on('postgres_changes', { event: '*', schema: 'public', table: 'tickets' }, payload => {
            console.log('🔄 Data Tersinkronisasi secara Realtime:', payload.eventType);

            // 1. Refresh Transparansi
            if (document.getElementById('publicTableBody')) loadPublicTransparency();

            // 2. Refresh Superadmin
            if (document.getElementById('superadminTableBody')) loadSuperadminDashboardData();

            // 3. (Jika Anda punya halaman Admin, sesuaikan ID tabelnya di sini)
            // if (document.getElementById('adminTableBody')) loadAdminDashboardData();

            // 4. Update panel tracking pelapor
            const currentTracked = document.getElementById('currentTrackedTicket');
            if (currentTracked) {
                const activeCode = currentTracked.getAttribute('data-code');
                if (payload.eventType === 'DELETE' && payload.old.ticket_code === activeCode) {
                    document.getElementById('trackingResultContainer').innerHTML = `<div class="p-4 bg-red-50 border border-red-200 rounded-2xl text-xs text-red-600 font-bold text-center">❌ Laporan ini telah dihapus permanen oleh sistem.</div>`;
                } else if (payload.eventType === 'UPDATE' && payload.new.ticket_code === activeCode) {
                    renderTrackingResult(payload.new);
                }
            }
            
            // 5. Update local history
            if (document.getElementById('localHistoryContainer') && !document.getElementById('localHistoryContainer').classList.contains('hidden')) {
                loadLocalTicketHistory(); 
            }
        })
        .subscribe();
}


// ==========================================
// INISIALISASI KETIKA HALAMAN DIBUKA
// ==========================================
document.addEventListener('DOMContentLoaded', () => {
    if (document.getElementById('adminDotStatus')) initAdminPresenceListener();
    if (document.getElementById('publicTableBody')) loadPublicTransparency();
    if (document.getElementById('superadminTableBody')) loadSuperadminDashboardData();
    
    // Wajib: Nyalakan listener Global agar sync antar halaman otomatis berjalan!
    initGlobalTicketListener();
});
