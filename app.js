// ==========================================
// CONFIGURASI SUPABASE & STATE
// ==========================================
const SUPABASE_URL = 'https://gqzhxazflckgjknempdq.supabase.co'; 
const SUPABASE_KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Imdxemh4YXpmbGNrZ2prbmVtcGRxIiwicm9sZSI6ImFub24iLCJpYXQiOjE3ODQ5MDU4MTgsImV4cCI6MjEwMDQ4MTgxOH0.Djf8y5PY3vStI_kccW5VX0k_cwPU7LaVVSGuZUdp2_M'; 

const supabaseClient = supabase.createClient(SUPABASE_URL, SUPABASE_KEY);
let generatedTicketCode = '';
let userChatSubscription = null;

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
// 1. SUBMIT LAPORAN BARU (DISINKRONKAN DENGAN DATABASE)
// ==========================================
function checkSpam() {
    const honeypot = document.getElementById('formWebsite');
    if (honeypot && honeypot.value.trim() !== '') return 'Honeypot terpicu.';

    const formStart = sessionStorage.getItem('formStartTime');
    if (!formStart || (Date.now() - parseInt(formStart)) < 3000) return 'Tunggu minimal 3 detik sebelum submit.';

    const lastSubmit = localStorage.getItem('lastSubmitTime');
    if (lastSubmit && (Date.now() - parseInt(lastSubmit)) < 300000) {
        const sisa = Math.ceil((300000 - (Date.now() - parseInt(lastSubmit))) / 60000);
        return 'Tunggu ' + sisa + ' menit lagi sebelum bisa kirim laporan baru.';
    }
    return null;
}

async function submitLaporan(event) {
    event.preventDefault();

    const spam = checkSpam();
    if (spam) { showToast(spam, 'error'); return; }

    const btnSubmit = document.getElementById('btnSubmitLaporan');
    btnSubmit.disabled = true;
    btnSubmit.innerText = 'Mengirim Aduan...';

    try {
        const name = document.getElementById('formName').value;
        const lineId = document.getElementById('formLineId').value;
        const nim = document.getElementById('formNIM').value;
        const faculty = document.getElementById('formFaculty').value;
        const studyProgram = document.getElementById('formStudyProgram').value;
        const category = document.getElementById('formCategory').value;
        const title = document.getElementById('formTitle').value;
        const description = document.getElementById('formDescription').value;
        const fileInput = document.getElementById('formAttachment');

        let attachmentUrl = null;

        if (fileInput.files.length > 0) {
            const file = fileInput.files[0];
            const maxSize = 5 * 1024 * 1024;
            if (file.size > maxSize) { throw new Error('Ukuran file maksimal 5MB'); }
            const allowedTypes = ['image/jpeg', 'image/png', 'image/gif', 'application/pdf', 'application/msword', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'];
            if (!allowedTypes.includes(file.type)) { throw new Error('Tipe file tidak didukung. Gunakan JPG, PNG, GIF, PDF, atau DOC.'); }
            const fileExt = file.name.split('.').pop().replace(/[^a-zA-Z0-9]/g, '');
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

        function genTicketCode() {
            const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
            let c = '';
            for (let i = 0; i < 6; i++) c += chars[Math.floor(Math.random() * chars.length)];
            return 'TK-' + c;
        }

        let ticketCode = genTicketCode();
        const { data: insertedData, error: insertError } = await supabaseClient
            .from('tickets')
            .insert([{
                ticket_code: ticketCode,
                full_name: name,
                line_id: lineId,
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

        if (insertError) {
            if (insertError.code === '23505') {
                ticketCode = genTicketCode();
                const { data: retry, error: retryError } = await supabaseClient
                    .from('tickets')
                    .insert([{
                        ticket_code: ticketCode,
                        full_name: name, line_id: lineId, nim: nim,
                        faculty: faculty, study_program: studyProgram, category: category,
                        title: title, description: description, attachment_url: attachmentUrl,
                        status: 'PENDING'
                    }])
                    .select()
                    .single();
                if (retryError) throw retryError;
                var ret = retry;
            } else { throw insertError; }
        } else { var ret = insertedData; }

        ticketCode = ret.ticket_code;
        generatedTicketCode = ticketCode;

        localStorage.setItem('lastSubmitTime', Date.now().toString());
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
    const trackNim = document.getElementById('inputTrackNim').value.trim();
    const resultContainer = document.getElementById('trackingResultContainer');
    const btnTrack = document.getElementById('btnTrackCode');

    if (!ticketCodeInput || !trackNim) return;

    btnTrack.disabled = true;
    btnTrack.innerText = 'Mencari Tiket...';
    resultContainer.classList.add('hidden');

    if (userChatSubscription) {
        supabaseClient.removeChannel(userChatSubscription);
        userChatSubscription = null;
    }

    try {
        const { data: tickets, error } = await supabaseClient
            .rpc('public_get_ticket', { p_ticket_code: ticketCodeInput, p_nim: trackNim });

        if (error || !tickets || tickets.length === 0) {
            resultContainer.innerHTML = `
                <div class="p-4 bg-stone-50 border border-stone-200 rounded-lg text-xs text-red-600 font-semibold text-center">
                    ❌ Kode Tiket atau NIM tidak cocok. Pastikan keduanya benar.
                </div>
            `;
            resultContainer.classList.remove('hidden');
            return;
        }

        const ticket = tickets[0];

        const badgeColor = {
            'PENDING': 'bg-amber-100 text-amber-800 border-amber-200',
            'IN_REVIEW': 'bg-blue-100 text-blue-800 border-blue-200',
            'AUDIENSI': 'bg-teal-100 text-teal-800 border-teal-200',
            'RESOLVED': 'bg-emerald-100 text-emerald-800 border-emerald-200',
            'REJECTED': 'bg-red-100 text-red-800 border-red-200'
        }[ticket.status] || 'bg-stone-100 text-stone-700 border-stone-200';

        const createdDate = new Date(ticket.created_at).toLocaleDateString('id-ID', {
            day: 'numeric', month: 'long', year: 'numeric'
        });

        // Menggunakan DIV alih-alih FORM untuk menghindari nested-form HTML error
         resultContainer.innerHTML = `
             <div class="p-5 bg-white border border-stone-200 rounded-lg text-sm space-y-4 text-left">
                 <div class="flex items-center justify-between border-b border-stone-200 pb-4">
                     <div>
                         <span class="text-[10px] text-stone-400 uppercase font-semibold block mb-1">Kode Tiket</span>
                         <span class="font-display font-bold text-brand-700 text-2xl">${escapeHtml(ticket.ticket_code)}</span>
                     </div>
                     <span class="px-3 py-1.5 rounded-full text-[11px] font-semibold border ${badgeColor}">${escapeHtml(ticket.status)}</span>
                 </div>
                 <div>
                     <span class="text-[10px] text-stone-400 uppercase font-semibold block mb-1">Judul Aduan</span>
                     <p class="font-semibold text-stone-800 text-base">${escapeHtml(ticket.title)}</p>
                     <p class="text-xs text-stone-500 mt-2">Kategori: <span class="font-medium">${escapeHtml(ticket.category)}</span></p>
                 </div>
                 <div>
                     <span class="text-[10px] text-stone-400 uppercase font-semibold block mb-1">Tanggal Dibuat</span>
                     <p class="font-medium text-stone-700 text-sm">${createdDate}</p>
                 </div>
                 <div class="p-4 bg-stone-50 rounded-lg border border-stone-200">
                     <span class="text-[10px] text-stone-600 font-semibold uppercase block mb-2">Catatan Tim Kemahasiswaan:</span>
                     <p class="text-stone-600 text-sm leading-relaxed">${escapeHtml(ticket.admin_notes) || 'Belum ada catatan pembaruan. Aduan sedang dalam antrean peninjauan.'}</p>
                 </div>

                 <div class="mt-4 pt-4 border-t border-stone-200">
                     <h4 class="text-sm font-semibold text-stone-900 mb-3">Diskusi dengan Tim Adkesma</h4>
                     <div id="userChatMessagesList" class="h-44 overflow-y-auto p-3 bg-stone-50 border border-stone-200 rounded-lg space-y-2 mb-3 flex flex-col text-xs">
                         <div class="text-center text-stone-400 py-3">Memuat pesan...</div>
                     </div>
                     <div class="flex gap-2">
                         <input type="text" id="userChatInput" placeholder="Ketik pesan..." class="flex-1 text-sm p-2.5 bg-white border border-stone-200 rounded-lg outline-none focus:ring-1 focus:ring-brand-700/30 focus:border-brand-700">
                         <button type="button" onclick="sendUserMessageDirect('${escapeHtml(ticket.ticket_code)}')" class="bg-brand-700 hover:bg-brand-800 text-white font-semibold text-sm px-4 py-2.5 rounded-lg transition">Kirim</button>
                     </div>
                 </div>
             </div>
         `;
        resultContainer.classList.remove('hidden');

        loadUserMessages(ticket.ticket_code);
        subscribeUserRealtimeChat(ticket.ticket_code);
        subscribeTicketStatusChange(ticket.ticket_code);

    } catch (err) {
        console.error('Tracking error:', err);
        showToast('Terjadi kesalahan saat melacak tiket.', 'error');
    } finally {
        btnTrack.disabled = false;
        btnTrack.innerHTML = `<span>Cek Progres Laporan</span><svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z"></path></svg>`;
    }
}

// ==========================================
// 3. LIVE CHAT MAHASISWA (DIRECT SCRIPT)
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
// ==========================================
// 3. LIVE CHAT MAHASISWA (USER SIDE)
// ==========================================
async function loadUserMessages(ticketCode) {
    const chatList = document.getElementById('userChatMessagesList');
    if (!chatList) return;

    try {
        const { data: messages, error } = await supabaseClient
            .rpc('public_get_messages', { p_ticket_code: ticketCode });

        if (error) throw error;

        if (!messages || messages.length === 0) {
            chatList.innerHTML = `<div class="text-center text-slate-400 py-6 text-xs">Belum ada percakapan. Ketik pesan di bawah untuk memulai diskusi dengan admin.</div>`;
            return;
        }

        renderUserMessagesList(messages);
    } catch (err) {
        console.error('Gagal memuat chat user:', err);
        chatList.innerHTML = `<div class="text-center text-red-500 py-4 text-xs">Gagal memuat pesan.</div>`;
    }
}

function renderUserMessagesList(messages) {
     const chatList = document.getElementById('userChatMessagesList');
     if (!chatList) return;

     chatList.innerHTML = messages.map(m => {
         const isStudent = m.sender_type === 'student';
         const isAi = m.sender_type === 'ai';
         
         let bubbleClass = 'ml-auto bg-brand-700 text-white';
         if (!isStudent && !isAi) bubbleClass = 'mr-auto bg-stone-100 text-stone-800';
         else if (isAi) bubbleClass = 'mr-auto bg-purple-50 text-purple-900 border border-purple-100';

         const senderLabel = isStudent ? 'Anda' : (isAi ? 'Asisten AI' : 'Tim Adkesma');

         return `
             <div class="max-w-[85%] ${isStudent ? 'ml-auto text-right' : 'mr-auto text-left'}">
                 <span class="text-[10px] font-medium text-stone-400 block mb-1">${senderLabel}</span>
                 <div class="p-2 rounded-md text-xs leading-relaxed ${bubbleClass}">
                     ${escapeHtml(m.message)}
                 </div>
             </div>
         `;
         }).join('');

     chatList.scrollTop = chatList.scrollHeight;
 }

async function sendUserMessage(event, ticketCode) {
    event.preventDefault();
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
        showToast('Gagal mengirim pesan.', 'error');
    }
}

function notifyMe(title, body) {
    if (!('Notification' in window)) return;
    if (Notification.permission === 'granted') {
        new Notification(title, { body: body, icon: 'data:image/svg+xml,%3Csvg xmlns=%22http://www.w3.org/2000/svg%22 viewBox=%220 0 32 32%22%3E%3Crect width=%2232%22 height=%2232%22 rx=%226%22 fill=%22%23047857%22/%3E%3Ctext x=%2216%22 y=%2222%22 font-size=%2214%22 font-weight=%22bold%22 fill=%22white%22 text-anchor=%22middle%22 font-family=%22sans-serif%22%3EBK%3C/text%3E%3C/svg%3E' });
    } else if (Notification.permission !== 'denied') {
        Notification.requestPermission();
    }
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

             let bubbleClass = 'ml-auto bg-brand-700 text-white';
             if (!isStudent && !isAi) bubbleClass = 'mr-auto bg-stone-100 text-stone-800';
             else if (isAi) bubbleClass = 'mr-auto bg-purple-50 text-purple-900 border border-purple-100';

             const senderLabel = isStudent ? 'Anda' : (isAi ? 'Asisten AI' : 'Tim Adkesma');

             const newBubble = document.createElement('div');
             newBubble.className = `max-w-[85%] ${isStudent ? 'ml-auto text-right' : 'mr-auto text-left'}`;
             newBubble.innerHTML = `
                 <span class="text-[10px] font-medium text-stone-400 block mb-1">${senderLabel}</span>
                 <div class="p-2 rounded-md text-xs leading-relaxed ${bubbleClass}">
                     ${escapeHtml(m.message)}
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
    const nim = document.getElementById('formNIM').value;
    const entry = JSON.stringify({ code: ticketCode, nim: nim });
    function parseEntry(e) { try { var p = JSON.parse(e); return typeof p === 'string' ? { code: p, nim: '' } : p; } catch (x) { return { code: e, nim: '' }; } }
    if (!myTickets.some(function(e) { return parseEntry(e).code === ticketCode; })) {
        myTickets.unshift(entry);
        if (myTickets.length > 5) myTickets.pop();
        localStorage.setItem('bem_upnvj_my_tickets', JSON.stringify(myTickets));
    }
}

async function loadLocalTicketHistory() {
    const container = document.getElementById('localHistoryContainer');
    const listEl = document.getElementById('localTicketList');
    if (!container || !listEl) return;

    const raw = JSON.parse(localStorage.getItem('bem_upnvj_my_tickets') || '[]');

    if (raw.length === 0) {
        container.classList.add('hidden');
        return;
    }

    function parseEntry(e) { try { var p = JSON.parse(e); return typeof p === 'string' ? { code: p, nim: '' } : p; } catch (x) { return { code: String(e).replace(/^"+|"+$/g,''), nim: '' }; } }
    const myTickets = raw.map(function(e) { return parseEntry(e).code; });
    const myNims = raw.map(function(e) { return parseEntry(e).nim; });

    container.classList.remove('hidden');
    listEl.innerHTML = `<div class="text-[11px] text-slate-400 italic">Memuat riwayat perangkat...</div>`;

    try {
        const { data: tickets, error } = await supabaseClient
            .rpc('public_get_my_tickets', { p_codes: myTickets });

        if (error) throw error;

        if (!tickets || tickets.length === 0) {
            listEl.innerHTML = `<div class="text-[11px] text-slate-400 italic">Tidak ada data tiket aktif di perangkat ini.</div>`;
            return;
        }

         listEl.innerHTML = tickets.map(function(t, idx) {
             const badgeColor = {
                 'PENDING': 'bg-amber-100 text-amber-800',
                 'IN_REVIEW': 'bg-blue-100 text-blue-800',
                 'AUDIENSI': 'bg-teal-100 text-teal-800',
                 'RESOLVED': 'bg-emerald-100 text-emerald-800',
                 'REJECTED': 'bg-red-100 text-red-800'
             }[t.status] || 'bg-stone-100 text-stone-700';

             const tc = escapeHtml(t.ticket_code);
             const nm = escapeHtml(myNims[idx] || '');
             return `
                 <div onclick="fillAndTrack('${tc}', '${nm}')" class="p-3 bg-stone-50 hover:bg-brand-50 border border-stone-200 rounded-md cursor-pointer transition flex items-center justify-between group">
                     <div class="flex-1">
                         <div class="flex items-center gap-2">
                             <span class="text-sm font-bold text-brand-800">${tc}</span>
                             <span class="text-[10px] font-medium px-1.5 py-0.5 rounded ${badgeColor}">${escapeHtml(t.status)}</span>
                         </div>
                         <p class="text-xs text-stone-600 truncate max-w-xs mt-1">${escapeHtml(t.title)}</p>
                     </div>
                     <span class="text-xs text-stone-400 group-hover:text-brand-700 transition font-medium ml-2">Cek →</span>
                 </div>
             `;
         }).join('');
        
    } catch (err) {
        console.error('Gagal memuat riwayat lokal:', err);
    }
}

function fillAndTrack(code, nim) {
    document.getElementById('inputTicketCode').value = code;
    if (document.getElementById('inputTrackNim')) {
        document.getElementById('inputTrackNim').value = nim || '';
    }
    document.getElementById('formTrackMain').dispatchEvent(new Event('submit'));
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
    document.getElementById('inputTicketCode').value = generatedTicketCode;
    const trackNim = document.getElementById('formNIM') ? document.getElementById('formNIM').value : '';
    if (document.getElementById('inputTrackNim')) {
        document.getElementById('inputTrackNim').value = trackNim;
    }
    document.getElementById('formTrackMain').dispatchEvent(new Event('submit'));
}

function showToast(message, type = 'success') {
    const container = document.getElementById('toastContainer');
    if (!container) return;

    const toast = document.createElement('div');
    toast.className = `pointer-events-auto flex items-center gap-2 px-4 py-3 rounded-lg text-xs font-bold text-white shadow-md transition-all duration-300 transform translate-y-2 opacity-0 ${
        type === 'success' ? 'bg-emerald-600' : 'bg-red-600'
    }`;

    toast.innerHTML = `<span>${escapeHtml(message)}</span>`;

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
                dotStatus.className = "w-2 h-2 rounded-full bg-emerald-500 animate-pulse";
                textStatus.innerHTML = "Tim Adkesma: <strong class='text-emerald-500'>Online</strong>";
            } else {
                dotStatus.className = "w-2 h-2 rounded-full bg-stone-400";
                textStatus.innerHTML = "Tim Adkesma: <span class='text-stone-300'>Offline — pesan dibalas berkala</span>";
            }
        })
        .subscribe();
}

let lastTrackedStatus = {};
let ticketStatusSubscription = null;

function subscribeTicketStatusChange(ticketCode) {
    if (ticketStatusSubscription) {
        supabaseClient.removeChannel(ticketStatusSubscription);
        ticketStatusSubscription = null;
    }

    ticketStatusSubscription = supabaseClient
        .channel(`ticket_status_${ticketCode}`)
        .on('postgres_changes', {
            event: 'UPDATE',
            schema: 'public',
            table: 'tickets',
            filter: `ticket_code=eq.${ticketCode}`
        }, payload => {
            const newStatus = payload.new.status;
            const oldStatus = payload.old.status;
            if (newStatus !== oldStatus) {
                const statusLabel = { 'PENDING':'Pending','IN_REVIEW':'Ditinjau','AUDIENSI':'Audien','RESOLVED':'Selesai','REJECTED':'Ditolak' }[newStatus] || newStatus;
                notifyMe('Status Tiket ' + ticketCode, 'Sekarang: ' + statusLabel);

                const chatList = document.getElementById('userChatMessagesList');
                if (chatList && document.getElementById('trackingResultContainer') && !document.getElementById('trackingResultContainer').classList.contains('hidden')) {
                    document.getElementById('formTrackMain').dispatchEvent(new Event('submit'));
                }
            }
        })
        .subscribe();
}

document.addEventListener('DOMContentLoaded', () => {
    initAdminPresenceListener();
    if (!sessionStorage.getItem('formStartTime')) {
        sessionStorage.setItem('formStartTime', Date.now().toString());
    }
    try {
        var old = JSON.parse(localStorage.getItem('bem_upnvj_my_tickets') || '[]');
        var migrated = old.map(function(e) {
            if (typeof e === 'string') {
                try { var p = JSON.parse(e); if (typeof p === 'object' && p.code) return e; } catch (x) {}
                return JSON.stringify({ code: e.replace(/^"+|"+$/g,''), nim: '' });
            }
            return JSON.stringify({ code: String(e), nim: '' });
        });
        localStorage.setItem('bem_upnvj_my_tickets', JSON.stringify(migrated));
    } catch (x) {}
});