// ==========================================
// CONFIGURASI SUPABASE & STATE
// ==========================================
const SUPABASE_URL = 'https://gqzhxazflckgjknempdq.supabase.co'; 
const SUPABASE_KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Imdxemh4YXpmbGNrZ2prbmVtcGRxIiwicm9sZSI6ImFub24iLCJpYXQiOjE3ODQ5MDU4MTgsImV4cCI6MjEwMDQ4MTgxOH0.Djf8y5PY3vStI_kccW5VX0k_cwPU7LaVVSGuZUdp2_M'; 

const supabaseClient = supabase.createClient(SUPABASE_URL, SUPABASE_KEY);
let generatedTicketCode = '';
let userChatSubscription = null;

// ==========================================
// 1. SUBMIT LAPORAN BARU (DISINKRONKAN DENGAN DATABASE)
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

        if (fileInput.files.length > 0) {
            const file = fileInput.files[0];
            const fileExt = file.name.split('.').pop();
            const fileName = `lampiran_${Date.now()}.${fileExt}`;
            const filePath = `${fileName}`;

            const { data: uploadData, error: uploadError } = await supabaseClient.storage
                .from('attachments')
                .upload(filePath, file);

            if (uploadError) throw uploadError;

            const { data: publicUrlData } = supabaseClient.storage
                .from('attachments')
                .getPublicUrl(filePath);

            attachmentUrl = publicUrlData.publicUrl;
        }

        const { data: insertedData, error: insertError } = await supabaseClient
            .from('tickets')
            .insert([{
                full_name: name,
                phone: phone,
                nim: nim,
                faculty: faculty,
                study_program: studyProgram,
                category: category,
                title: title,
                description: description,
                attachment_url: attachmentUrl,
                status: 'PENDING'
            }])
            .select()
            .single();

        if (insertError) throw insertError;

        const ticketCode = insertedData.ticket_code;
        generatedTicketCode = ticketCode;

        saveTicketToLocal(ticketCode);

        document.getElementById('displayTicketCode').innerText = ticketCode;
        document.getElementById('successTicketModal').classList.remove('hidden');

        document.getElementById('formAduanMain').reset();

    } catch (err) {
        console.error('Error submitting:', err);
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
    event.preventDefault();

    const ticketCodeInput = document.getElementById('inputTicketCode').value.trim().toUpperCase();
    const resultContainer = document.getElementById('trackingResultContainer');
    const btnTrack = document.getElementById('btnTrackCode');

    if (!ticketCodeInput) return;

    btnTrack.disabled = true;
    btnTrack.innerText = 'Mencari Tiket...';
    resultContainer.classList.add('hidden');

    // Tutup channel chat sebelumnya jika ada
    if (userChatSubscription) {
        supabaseClient.removeChannel(userChatSubscription);
        userChatSubscription = null;
    }

    try {
        const { data: tickets, error } = await supabaseClient
            .from('tickets')
            .select('*')
            .ilike('ticket_code', `%${ticketCodeInput}%`);

        if (error || !tickets || tickets.length === 0) {
            resultContainer.innerHTML = `
                <div class="p-4 bg-red-50 border border-red-200 rounded-2xl text-xs text-red-600 font-bold text-center shadow-sm">
                    ❌ Kode Tiket <strong>"${ticketCodeInput}"</strong> tidak ditemukan. Pastikan kode yang dimasukkan sudah benar.
                </div>
            `;
            resultContainer.classList.remove('hidden');
            return;
        }

        const ticket = tickets[0];

        const badgeColor = {
            'PENDING': 'bg-amber-100 text-amber-800 border-amber-200',
            'IN_REVIEW': 'bg-sky-100 text-sky-800 border-sky-200',
            'AUDIENSI': 'bg-indigo-100 text-indigo-800 border-indigo-200',
            'RESOLVED': 'bg-emerald-100 text-emerald-800 border-emerald-200',
            'REJECTED': 'bg-red-100 text-red-800 border-red-200'
        }[ticket.status] || 'bg-slate-100 text-slate-800 border-slate-200';

        const createdDate = new Date(ticket.created_at).toLocaleDateString('id-ID', {
            day: 'numeric', month: 'long', year: 'numeric'
        });

        // Menggunakan DIV alih-alih FORM untuk menghindari error bersarang
        resultContainer.innerHTML = `
            <div class="p-5 bg-white border border-slate-200 rounded-3xl text-xs space-y-4 text-left shadow-lg shadow-slate-200/50">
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

                <!-- KOLOM LIVE CHAT MAHASISWA -->
                <div class="mt-2 pt-4 border-t border-slate-100">
                    <h4 class="text-sm font-extrabold text-slate-800 mb-3 flex items-center gap-1.5">
                        💬 Live Chat Diskusi dengan Tim Adkesma
                    </h4>
                    <div id="userChatMessagesList" class="h-56 overflow-y-auto p-4 bg-slate-50 border border-slate-200 rounded-2xl space-y-3 mb-3 flex flex-col shadow-inner">
                        <div class="text-center text-slate-400 py-6 text-xs font-medium">Memuat pesan...</div>
                    </div>
                    <div class="flex gap-2">
                        <input type="text" id="userChatInput" placeholder="Ketik pesan atau pertanyaan balasan..." class="flex-1 text-xs p-3.5 bg-white border border-slate-300 rounded-xl focus:border-brand-500 focus:ring-4 focus:ring-brand-500/10 outline-none transition-all shadow-sm">
                        <button type="button" onclick="sendUserMessageDirect('${ticket.ticket_code}')" class="bg-brand-700 hover:bg-brand-800 text-white font-bold text-xs px-5 py-3.5 rounded-xl transition shadow-md hover:-translate-y-0.5">Kirim</button>
                    </div>
                </div>
            </div>
        `;
        resultContainer.classList.remove('hidden');

        // Muat pesan chat dan aktifkan real-time subscription
        loadUserMessages(ticket.ticket_code);
        subscribeUserRealtimeChat(ticket.ticket_code);

    } catch (err) {
        console.error('Tracking error:', err);
        showToast('Terjadi kesalahan saat melacak tiket.', 'error');
    } finally {
        btnTrack.disabled = false;
        btnTrack.innerHTML = `<span>Cek Progres Laporan</span><svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z"></path></svg>`;
    }
}

// ==========================================
// 3. LIVE CHAT MAHASISWA (USER SIDE)
// ==========================================
async function sendUserMessageDirect(ticketCode) {
    const input = document.getElementById('userChatInput');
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
                    sender_type: 'student',
                    sender_name: 'Mahasiswa Pelapor',
                    message: messageText
                }
            ]);

        if (error) throw error;
    } catch (err) {
        console.error('Gagal kirim pesan mahasiswa:', err);
        showToast('Gagal mengirim pesan: ' + err.message, 'error');
    }
}

async function loadUserMessages(ticketCode) {
    const chatList = document.getElementById('userChatMessagesList');
    if (!chatList) return;

    try {
        const { data: messages, error } = await supabaseClient
            .from('messages')
            .select('*')
            .eq('ticket_code', ticketCode)
            .order('created_at', { ascending: true });

        if (error) throw error;

        if (!messages || messages.length === 0) {
            chatList.innerHTML = `<div class="text-center text-slate-400 py-8 text-[11px] font-bold">Belum ada percakapan. Ketik pesan di bawah untuk memulai diskusi dengan admin.</div>`;
            return;
        }

        renderUserMessagesList(messages);
    } catch (err) {
        console.error('Gagal memuat chat user:', err);
        chatList.innerHTML = `<div class="text-center text-red-500 py-4 text-xs font-bold">Gagal memuat pesan.</div>`;
    }
}

function renderUserMessagesList(messages) {
    const chatList = document.getElementById('userChatMessagesList');
    if (!chatList) return;

    chatList.innerHTML = messages.map(m => {
        const isStudent = m.sender_type === 'student';
        const isAi = m.sender_type === 'ai';
        
        let bubbleAlign = 'ml-auto bg-brand-600 text-white shadow-md';
        if (!isStudent && !isAi) bubbleAlign = 'mr-auto bg-white text-slate-800 border border-slate-200 shadow-sm';
        else if (isAi) bubbleAlign = 'mr-auto bg-indigo-50 text-indigo-900 border border-indigo-200';

        const senderLabel = isStudent ? 'Anda' : (isAi ? 'AI' : 'Adkesma');

        return `
            <div class="max-w-[85%] ${isStudent ? 'ml-auto text-right' : 'mr-auto text-left'}">
                <span class="text-[9px] font-extrabold text-slate-400 block mb-1 uppercase tracking-wider">${senderLabel}</span>
                <div class="p-3 rounded-2xl text-[11px] font-medium leading-relaxed ${bubbleAlign}">
                    ${m.message}
                </div>
            </div>
        `;
    }).join('');

    chatList.scrollTop = chatList.scrollHeight;
}

function subscribeUserRealtimeChat(ticketCode) {
    if (userChatSubscription) return;

    userChatSubscription = supabaseClient
        .channel(`user_chat_${ticketCode}`)
        .on('postgres_changes', {
            event: 'INSERT',
            schema: 'public',
            table: 'messages',
            filter: `ticket_code=eq.${ticketCode}`
        }, payload => {
            const chatList = document.getElementById('userChatMessagesList');
            if (!chatList) return;

            if (chatList.querySelector('.text-center')) {
                chatList.innerHTML = '';
            }

            const m = payload.new;
            const isStudent = m.sender_type === 'student';
            const isAi = m.sender_type === 'ai';

            let bubbleAlign = 'ml-auto bg-brand-600 text-white shadow-md';
            if (!isStudent && !isAi) bubbleAlign = 'mr-auto bg-white text-slate-800 border border-slate-200 shadow-sm';
            else if (isAi) bubbleAlign = 'mr-auto bg-indigo-50 text-indigo-900 border border-indigo-200';

            const senderLabel = isStudent ? 'Anda' : (isAi ? 'AI' : 'Adkesma');

            const newBubble = document.createElement('div');
            newBubble.className = `max-w-[85%] ${isStudent ? 'ml-auto text-right' : 'mr-auto text-left'}`;
            newBubble.innerHTML = `
                <span class="text-[9px] font-extrabold text-slate-400 block mb-1 uppercase tracking-wider">${senderLabel}</span>
                <div class="p-3 rounded-2xl text-[11px] font-medium leading-relaxed ${bubbleAlign}">
                    ${m.message}
                </div>
            `;
            chatList.appendChild(newBubble);
            chatList.scrollTop = chatList.scrollHeight;
        })
        .subscribe();
}

// ==========================================
// 4. RIWAYAT TIKET LOKAL (LOCALSTORAGE)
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

    if (myTickets.length === 0) {
        container.classList.add('hidden');
        return;
    }

    container.classList.remove('hidden');
    listEl.innerHTML = `<div class="text-[10px] font-bold text-slate-400">Memuat riwayat...</div>`;

    try {
        const { data: tickets, error } = await supabaseClient
            .from('tickets')
            .select('*')
            .in('ticket_code', myTickets);

        if (error) throw error;

        if (!tickets || tickets.length === 0) {
            listEl.innerHTML = `<div class="text-[11px] text-slate-400 font-medium">Tidak ada data tiket aktif di perangkat ini.</div>`;
            return;
        }

        listEl.innerHTML = tickets.map(t => {
            const badgeColor = {
                'PENDING': 'bg-amber-100 text-amber-800 border-amber-200',
                'IN_REVIEW': 'bg-sky-100 text-sky-800 border-sky-200',
                'AUDIENSI': 'bg-indigo-100 text-indigo-800 border-indigo-200',
                'RESOLVED': 'bg-emerald-100 text-emerald-800 border-emerald-200',
                'REJECTED': 'bg-red-100 text-red-800 border-red-200'
            }[t.status] || 'bg-slate-100 text-slate-800 border-slate-200';

            return `
                <div onclick="fillAndTrack('${t.ticket_code}')" class="p-4 bg-white border border-slate-200 rounded-2xl cursor-pointer hover:border-brand-400 hover:shadow-md transition-all duration-300 group flex items-center justify-between">
                    <div>
                        <div class="flex items-center gap-2 mb-1.5">
                            <span class="text-sm font-extrabold text-slate-900 group-hover:text-brand-700 transition-colors">${t.ticket_code}</span>
                            <span class="text-[9px] font-black px-2 py-0.5 rounded-full border ${badgeColor}">${t.status}</span>
                        </div>
                        <p class="text-[11px] text-slate-500 font-medium truncate max-w-[200px] sm:max-w-xs">${t.title}</p>
                    </div>
                    <div class="w-8 h-8 bg-slate-50 text-brand-600 rounded-full flex items-center justify-center font-bold text-sm group-hover:bg-brand-50 group-hover:scale-110 transition-transform">↗</div>
                </div>
            `;
        }).join('');

    } catch (err) {
        console.error('Gagal memuat riwayat lokal:', err);
    }
}

function fillAndTrack(code) {
    const input = document.getElementById('inputTicketCode');
    if (input) {
        input.value = code;
        document.getElementById('formTrackMain').dispatchEvent(new Event('submit'));
    }
}

function clearLocalHistory() {
    localStorage.removeItem('bem_upnvj_my_tickets');
    document.getElementById('localHistoryContainer').classList.add('hidden');
    showToast('Riwayat perangkat dibersihkan', 'success');
}

// ==========================================
// 5. MODAL & TOAST HELPERS
// ==========================================
function copyTicketCode() {
    if (!generatedTicketCode) return;
    navigator.clipboard.writeText(generatedTicketCode);
    showToast('Kode tiket berhasil disalin!', 'success');
}

function closeSuccessModal() {
    document.getElementById('successTicketModal').classList.add('hidden');
    switchTab('track');
    loadLocalTicketHistory();
    const inputCode = document.getElementById('inputTicketCode');
    if (inputCode) {
        inputCode.value = generatedTicketCode;
        document.getElementById('formTrackMain').dispatchEvent(new Event('submit'));
    }
}

function showToast(message, type = 'success') {
    const container = document.getElementById('toastContainer');
    if (!container) return;

    const toast = document.createElement('div');
    toast.className = `pointer-events-auto flex items-center gap-2 px-5 py-3.5 rounded-2xl text-xs font-bold text-white shadow-xl transition-all duration-300 transform translate-y-2 opacity-0 ${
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

// ==========================================
// 6. REALTIME ADMIN PRESENCE LISTENER
// ==========================================
function initAdminPresenceListener() {
    const dotStatus = document.getElementById('adminDotStatus');
    const textStatus = document.getElementById('adminTextStatus');
    
    if (!dotStatus || !textStatus) return;

    const presenceChannel = supabaseClient.channel('adkesma_admin_presence');

    presenceChannel
        .on('presence', { event: 'sync' }, () => {
            const state = presenceChannel.presenceState();
            const activeAdmins = Object.values(state).flat();
            const isOnline = activeAdmins.length > 0;

            if (isOnline) {
                dotStatus.className = "w-2.5 h-2.5 rounded-full bg-emerald-400 animate-pulse";
                textStatus.innerHTML = "Tim Adkesma: <strong class='text-emerald-100 font-bold'>Online / Standby</strong>";
            } else {
                dotStatus.className = "w-2.5 h-2.5 rounded-full bg-white/40";
                textStatus.innerHTML = "Tim Adkesma: <span class='text-white/70'>Sedang Offline</span>";
            }
        })
        .subscribe();
}

document.addEventListener('DOMContentLoaded', () => {
    initAdminPresenceListener();
});
