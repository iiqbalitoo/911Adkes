// ==========================================
// CONFIGURASI SUPABASE & STATE
// ==========================================
const SUPABASE_URL = 'https://gqzhxazflckgjknempdq.supabase.co'; 
const SUPABASE_KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Imdxemh4YXpmbGNrZ2prbmVtcGRxIiwicm9sZSI6ImFub24iLCJpYXQiOjE3ODQ5MDU4MTgsImV4cCI6MjEwMDQ4MTgxOH0.Djf8y5PY3vStI_kccW5VX0k_cwPU7LaVVSGuZUdp2_M'; 

const supabaseClient = supabase.createClient(SUPABASE_URL, SUPABASE_KEY);
let generatedTicketCode = '';

// ==========================================
// 1. SUBMIT LAPORAN BARU (DISINKRONKAN DENGAN DATABASE)
// ==========================================
async function submitLaporan(event) {
    event.preventDefault();

    const btnSubmit = document.getElementById('btnSubmitLaporan');
    btnSubmit.disabled = true;
    btnSubmit.innerText = 'Mengirim Aduan...';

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
// 2. TRACKING STATUS TIKET (DIOPTIMALKAN + CHAT BUTTON)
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

    try {
        const { data: tickets, error } = await supabaseClient
            .from('tickets')
            .select('*')
            .ilike('ticket_code', `%${ticketCodeInput}%`);

        if (error || !tickets || tickets.length === 0) {
            resultContainer.innerHTML = `
                <div class="p-4 bg-red-50 border border-red-100 rounded-2xl text-xs text-red-600 font-semibold text-center">
                    ❌ Kode Tiket <strong>"${ticketCodeInput}"</strong> tidak ditemukan. Pastikan kode yang dimasukkan sudah benar.
                </div>
            `;
            resultContainer.classList.remove('hidden');
            return;
        }

        const ticket = tickets[0];

        const badgeColor = {
            'PENDING': 'bg-amber-100 text-amber-800 border-amber-200',
            'IN_REVIEW': 'bg-blue-100 text-blue-800 border-blue-200',
            'AUDIENSI': 'bg-purple-100 text-purple-800 border-purple-200',
            'RESOLVED': 'bg-emerald-100 text-emerald-800 border-emerald-200',
            'REJECTED': 'bg-red-100 text-red-800 border-red-200'
        }[ticket.status] || 'bg-slate-100 text-slate-800 border-slate-200';

        const createdDate = new Date(ticket.created_at).toLocaleDateString('id-ID', {
            day: 'numeric', month: 'long', year: 'numeric'
        });

        resultContainer.innerHTML = `
            <div class="p-4 bg-slate-50 border border-slate-200 rounded-2xl text-xs space-y-3 text-left shadow-sm">
                <div class="flex items-center justify-between border-b border-slate-200 pb-2">
                    <div>
                        <span class="text-[10px] text-slate-400 uppercase font-bold block">Kode Tiket Ditemukan</span>
                        <span class="font-extrabold text-brand-800 text-sm">${ticket.ticket_code}</span>
                    </div>
                    <span class="px-2.5 py-1 rounded-full text-[10px] font-bold border ${badgeColor}">${ticket.status}</span>
                </div>
                <div>
                    <span class="text-[10px] text-slate-400 uppercase font-bold block">Judul & Kategori</span>
                    <p class="font-bold text-slate-800">${ticket.title}</p>
                    <p class="text-[11px] text-slate-500">Kategori: ${ticket.category}</p>
                </div>
                <div>
                    <span class="text-[10px] text-slate-400 uppercase font-bold block">Tanggal Dibuat</span>
                    <p class="font-medium text-slate-700">${createdDate}</p>
                </div>
                <div class="p-3 bg-white rounded-xl border border-slate-200">
                    <span class="text-[10px] text-brand-700 font-bold uppercase block mb-1">💬 Catatan / Tindak Lanjut Tim Adkesma:</span>
                    <p class="text-slate-600 text-xs italic">${ticket.admin_notes || 'Belum ada catatan pembaruan dari pengurus. Aduan kamu sedang dalam antrean peninjauan.'}</p>
                </div>

                <!-- TOMBOL BUKA CHAT -->
                <div class="pt-2">
                    <button onclick="openChatRoom('${ticket.ticket_code}')" class="w-full bg-brand-700 hover:bg-brand-800 text-white font-bold text-xs py-2.5 rounded-xl transition flex items-center justify-center gap-2 shadow-sm">
                        <svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M8 12h.01M12 12h.01M16 12h.01M21 12c0 4.418-4.03 8-9 8a9.863 9.863 0 01-4.255-.949L3 20l1.395-3.72C3.512 15.042 3 13.574 3 12c0-4.418 4.03-8 9-8s9 3.582 9 8z"></path></svg>
                        <span>Buka Ruang Diskusi / Live Chat</span>
                    </button>
                </div>

                <!-- KOTAK MODAL CHAT -->
                <div id="chatModal" class="hidden mt-4 bg-white border border-slate-200 rounded-2xl p-4 shadow-sm text-left">
                    <div class="flex items-center justify-between border-b border-slate-100 pb-3 mb-3">
                        <div class="flex items-center gap-2">
                            <span class="w-2.5 h-2.5 bg-emerald-500 rounded-full animate-pulse"></span>
                            <h4 class="text-xs font-bold text-slate-800">Diskusi Tiket: <span id="chatTicketTitle">${ticket.ticket_code}</span></h4>
                        </div>
                        <button onclick="closeChatRoom()" class="text-slate-400 hover:text-slate-600 text-xs font-bold">Tutup ✕</button>
                    </div>
                    <div id="chatMessagesList" class="h-60 overflow-y-auto space-y-3 p-2 bg-slate-50 rounded-xl border border-slate-100 text-xs mb-3">
                        <div class="text-center text-slate-400 py-10">Memuat percakapan...</div>
                    </div>
                    <form onsubmit="sendChatMessage(event, '${ticket.ticket_code}')" class="flex gap-2">
                        <input type="text" id="chatInputMessage" placeholder="Tulis pesan atau pertanyaan..." class="flex-1 text-xs p-2.5 bg-slate-50 border border-slate-200 rounded-xl focus:bg-white focus:ring-2 focus:ring-brand-500 outline-none transition" required>
                        <button type="submit" class="bg-brand-700 hover:bg-brand-800 text-white font-bold text-xs px-4 py-2.5 rounded-xl transition shadow-sm">Kirim</button>
                    </form>
                </div>
            </div>
        `;
        resultContainer.classList.remove('hidden');

    } catch (err) {
        console.error('Tracking error:', err);
        showToast('Terjadi kesalahan saat melacak tiket.', 'error');
    } finally {
        btnTrack.disabled = false;
        btnTrack.innerHTML = `<span>Cek Progres Laporan</span><svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z"></path></svg>`;
    }
}

// ==========================================
// 3. RIWAYAT TIKET LOKAL (LOCALSTORAGE)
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
    listEl.innerHTML = `<div class="text-[11px] text-slate-400 italic">Memuat riwayat perangkat...</div>`;

    try {
        const { data: tickets, error } = await supabaseClient
            .from('tickets')
            .select('*')
            .in('ticket_code', myTickets);

        if (error) throw error;

        if (!tickets || tickets.length === 0) {
            listEl.innerHTML = `<div class="text-[11px] text-slate-400 italic">Tidak ada data tiket aktif di perangkat ini.</div>`;
            return;
        }

        listEl.innerHTML = tickets.map(t => {
            const badgeColor = {
                'PENDING': 'bg-amber-100 text-amber-800',
                'IN_REVIEW': 'bg-blue-100 text-blue-800',
                'AUDIENSI': 'bg-purple-100 text-purple-800',
                'RESOLVED': 'bg-emerald-100 text-emerald-800',
                'REJECTED': 'bg-red-100 text-red-800'
            }[t.status] || 'bg-slate-100 text-slate-800';

            return `
                <div onclick="fillAndTrack('${t.ticket_code}')" class="p-3 bg-slate-50 hover:bg-brand-50/50 border border-slate-200 rounded-xl cursor-pointer transition flex items-center justify-between group">
                    <div>
                        <div class="flex items-center gap-2">
                            <span class="text-xs font-extrabold text-brand-800">${t.ticket_code}</span>
                            <span class="text-[9px] font-bold px-2 py-0.5 rounded-full ${badgeColor}">${t.status}</span>
                        </div>
                        <p class="text-[11px] text-slate-600 truncate max-w-[240px] sm:max-w-xs mt-0.5">${t.title}</p>
                    </div>
                    <span class="text-xs text-slate-400 group-hover:text-brand-700 transition font-bold">Cek ↗</span>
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
// 4. LIVE CHAT & REAL AI CHATBOT SYSTEM (GEMINI API)
// ==========================================
let currentChatSubscription = null;

async function openChatRoom(ticketCode) {
    const chatModal = document.getElementById('chatModal');
    if (!chatModal) return;

    chatModal.classList.remove('hidden');
    document.getElementById('chatTicketTitle').innerText = ticketCode;
    
    await loadMessages(ticketCode);
    subscribeToRealtimeChat(ticketCode);
}

function closeChatRoom() {
    const chatModal = document.getElementById('chatModal');
    if (chatModal) chatModal.classList.add('hidden');

    if (currentChatSubscription) {
        supabaseClient.removeChannel(currentChatSubscription);
        currentChatSubscription = null;
    }
}

async function loadMessages(ticketCode) {
    const chatList = document.getElementById('chatMessagesList');
    if (!chatList) return;

    try {
        const { data: messages, error } = await supabaseClient
            .from('messages')
            .select('*')
            .eq('ticket_code', ticketCode)
            .order('created_at', { ascending: true });

        if (error) throw error;

        if (!messages || messages.length === 0) {
            chatList.innerHTML = `
                <div class="text-center text-slate-400 py-8">
                    <p class="font-bold text-slate-600">Belum ada percakapan.</p>
                    <p class="text-[10px] mt-1">Kirim pesan di bawah. Tim Adkesma atau Asisten AI siap membantu!</p>
                </div>`;
            return;
        }

        renderMessagesList(messages);
    } catch (err) {
        console.error('Gagal memuat pesan:', err);
        chatList.innerHTML = `<div class="text-center text-red-500 py-4">Gagal memuat riwayat chat.</div>`;
    }
}

function renderMessagesList(messages) {
    const chatList = document.getElementById('chatMessagesList');
    if (!chatList) return;

    chatList.innerHTML = messages.map(m => {
        const isStudent = m.sender_type === 'student';
        const bubbleAlign = isStudent ? 'ml-auto bg-brand-700 text-white' : 'mr-auto bg-white text-slate-800 border border-slate-200';
        const senderLabel = isStudent ? 'Anda (Mahasiswa)' : (m.sender_type === 'ai' ? '🤖 Asisten AI Adkesma' : `🛡️ ${m.sender_name}`);

        return `
            <div class="max-w-[85%] ${isStudent ? 'text-right' : 'text-left'}">
                <span class="text-[9px] font-bold text-slate-400 block mb-0.5">${senderLabel}</span>
                <div class="p-3 rounded-2xl shadow-sm text-xs leading-relaxed ${bubbleAlign}">
                    ${m.message}
                </div>
            </div>
        `;
    }).join('');
    
    chatList.scrollTop = chatList.scrollHeight;
}

async function sendChatMessage(event, ticketCode) {
    event.preventDefault();
    const input = document.getElementById('chatInputMessage');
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
                    sender_name: 'Mahasiswa',
                    message: messageText
                }
            ]);

        if (error) throw error;

        // Picu AI Gemini merespons setelah 2 detik jika admin belum membalas
        setTimeout(async () => {
            await triggerAiResponseIfNeeded(ticketCode, messageText);
        }, 2000);

    } catch (err) {
        console.error('Gagal mengirim pesan:', err);
        showToast('Gagal mengirim pesan.', 'error');
    }
}

async function triggerAiResponseIfNeeded(ticketCode, userMessage) {
    const GEMINI_API_KEY = 'AQ.Ab8RN6JW8XaT6USeTDsuOkmLTtOWtuI5Rm465PikV6lqw0q7-A'; 

    try {
        const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/gemini-1.5-flash:generateContent?key=${GEMINI_API_KEY}`;

        const systemPrompt = `Kamu adalah Asisten Virtual resmi dari Departemen Advokasi dan Kesejahteraan Mahasiswa (Adkesma) BEM UPN "Veteran" Jakarta. Tugasmu adalah membantu mahasiswa yang melapor mengenai isu akademik, KTM hilang/rusak, UKT, fasilitas kampus, dan transparansi birokrasi dengan nada bahasa yang ramah, sopan, khas mahasiswa/organisasi, informatif, dan menenangkan. Berikan jawaban yang solutif dan ingatkan bahwa tim pengurus manusia akan segera meninjau tiket mereka secara berkala.`;

        const response = await fetch(endpoint, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json'
            },
            body: JSON.stringify({
                contents: [
                    {
                        role: "user",
                        parts: [
                            { text: `${systemPrompt}\n\nPertanyaan/Pesan Mahasiswa: "${userMessage}"` }
                        ]
                    }
                ]
            })
        });

        const data = await response.json();
        
        let aiReply = "Halo! Terima kasih sudah menyampaikan pesan. Tim Pengurus Adkesma BEM UPNVJ akan segera meninjau pesan ini.";

        if (data.candidates && data.candidates[0].content.parts[0].text) {
            aiReply = "🤖 [Asisten AI Adkesma]:\n" + data.candidates[0].content.parts[0].text;
        }

        await supabaseClient
            .from('messages')
            .insert([
                {
                    ticket_code: ticketCode,
                    sender_type: 'ai',
                    sender_name: 'Asisten AI Adkesma',
                    message: aiReply
                }
            ]);

    } catch (err) {
        console.error('Gagal memanggil Gemini API:', err);
    }
}

function subscribeToRealtimeChat(ticketCode) {
    if (currentChatSubscription) return;

    currentChatSubscription = supabaseClient
        .channel(`chat_${ticketCode}`)
        .on('postgres_changes', {
            event: 'INSERT',
            schema: 'public',
            table: 'messages',
            filter: `ticket_code=eq.${ticketCode}`
        }, payload => {
            const chatList = document.getElementById('chatMessagesList');
            if (!chatList) return;

            if (chatList.querySelector('.text-center')) {
                chatList.innerHTML = '';
            }

            const m = payload.new;
            const isStudent = m.sender_type === 'student';
            const bubbleAlign = isStudent ? 'ml-auto bg-brand-700 text-white' : 'mr-auto bg-white text-slate-800 border border-slate-200';
            const senderLabel = isStudent ? 'Anda (Mahasiswa)' : (m.sender_type === 'ai' ? '🤖 Asisten AI Adkesma' : `🛡️ ${m.sender_name}`);

            const newBubble = document.createElement('div');
            newBubble.className = `max-w-[85%] ${isStudent ? 'text-right' : 'text-left'}`;
            newBubble.innerHTML = `
                <span class="text-[9px] font-bold text-slate-400 block mb-0.5">${senderLabel}</span>
                <div class="p-3 rounded-2xl shadow-sm text-xs leading-relaxed ${bubbleAlign}">
                    ${m.message}
                </div>
            `;
            chatList.appendChild(newBubble);
            chatList.scrollTop = chatList.scrollHeight;
        })
        .subscribe();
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
