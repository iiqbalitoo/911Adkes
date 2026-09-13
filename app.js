// ==========================================
// CONFIGURASI STATE
// ==========================================
let generatedTicketCode = '';
let generatedTicketPin = '';
// Polling pengganti Realtime: anon tidak punya akses SELECT ke tickets/messages (RLS ketat),
// jadi channel postgres_changes tidak akan mengirim data apa pun ke mahasiswa.
let trackPollTimer = null;
let lastKnownStatus = '';
let activeTrackPin = '';
let activePollAbort = null;

// ==========================================
// CAPTCHA STATE (Cloudflare Turnstile)
// Token diisi callback global di bawah; diverifikasi
// via edge function verify-captcha SEBELUM submit RPC.
// ==========================================
let turnstileToken = '';

// Reset widget supaya submit berikutnya butuh CAPTCHA baru.
function resetTurnstile() {
    turnstileToken = '';
    if (window.turnstile) {
        try { window.turnstile.reset(); } catch (e) { /* widget belum siap */ }
    }
}

// escapeHtml & showToast moved to shared.js

const STUDY_PROGRAMS_BY_FACULTY = {
    FIK: [
        'D3 Sistem Informasi',
        'S1 Informatika',
        'S1 Sistem Informasi',
        'S1 Sains Data'
    ],
    FEB: [
        'D3 Perbankan dan Keuangan',
        'D3 Akuntansi',
        'S1 Manajemen',
        'S1 Akuntansi',
        'S1 Ekonomi Pembangunan',
        'S1 Ekonomi Syariah'
    ],
    FH: [
        'S1 Hukum',
        'S1 Hukum Bisnis'
    ],
    FISIP: [
        'S1 Ilmu Komunikasi',
        'S1 Hubungan Internasional',
        'S1 Ilmu Politik',
        'S1 Sains Informasi',
        'S1 Kajian Film, Televisi dan Media'
    ],
    FK: [
        'S1 Kedokteran',
        'S1 Farmasi',
        'S1 Biologi'
    ],
    FT: [
        'S1 Teknik Mesin',
        'S1 Teknik Industri',
        'S1 Teknik Perkapalan',
        'S1 Teknik Elektro',
        'S1 Teknik Logistik'
    ],
    FIKES: [
        'D3 Keperawatan',
        'D3 Fisioterapi',
        'S1 Kesehatan Masyarakat',
        'S1 Gizi',
        'S1 Keperawatan',
        'S1 Fisioterapi'
    ]
};

function initStudyProgramDropdown() {
    const facultySelect = document.getElementById('formFaculty');
    const programSelect = document.getElementById('formStudyProgram');
    if (!facultySelect || !programSelect) return;

    facultySelect.addEventListener('change', function() {
        const programs = STUDY_PROGRAMS_BY_FACULTY[facultySelect.value] || [];
        programSelect.innerHTML = '<option value="" selected disabled>Pilih program studi</option>';
        programs.forEach(function(program) {
            const option = document.createElement('option');
            option.value = program;
            option.textContent = program;
            programSelect.appendChild(option);
        });
        programSelect.disabled = programs.length === 0;
    });
}


// ==========================================
// 1. SUBMIT LAPORAN BARU (DISINKRONKAN DENGAN DATABASE)
// ==========================================
// Callback global Turnstile (dipanggil widget via data-callback).
window.__onTurnstileSuccess = function(token) { turnstileToken = token; };
window.__onTurnstileExpired = function() { turnstileToken = ''; };
window.__onTurnstileError = function() { turnstileToken = ''; };

const SUPABASE_CONFIG_BASE = {
    functionsUrl: (typeof SUPABASE_CONFIG !== 'undefined' ? SUPABASE_CONFIG.URL : '') + '/functions/v1'
};

// Verifikasi token CAPTCHA via edge function sebelum submit.
async function verifyCaptcha() {
    if (typeof turnstileToken !== 'string' || turnstileToken === '') {
        return { ok: false, message: 'Selesaikan verifikasi manusia (CAPTCHA) dulu.' };
    }
    try {
        const resp = await fetch(SUPABASE_CONFIG_BASE.functionsUrl + '/verify-captcha', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ token: turnstileToken })
        });
        const data = await resp.json().catch(function() { return {}; });
        if (!resp.ok || !data.ok) {
            return { ok: false, message: 'Verifikasi CAPTCHA gagal. Muat ulang halaman lalu coba lagi.' };
        }
        return { ok: true };
    } catch (err) {
        console.error('CAPTCHA verify error:', err);
        return { ok: false, message: 'Verifikasi CAPTCHA tidak dapat dihubungi. Coba lagi.' };
    }
}

// Baca 4 byte pertama file untuk validasi signature (magic bytes).
function readFileSignature(file) {
    return new Promise(function(resolve) {
        const reader = new FileReader();
        reader.onload = function() {
            const bytes = new Uint8Array(reader.result.slice(0, 4));
            resolve(Array.prototype.slice.call(bytes));
        };
        reader.onerror = function() { resolve([]); };
        reader.readAsArrayBuffer(file.slice(0, 4));
    });
}

function checkSpam() {
    const honeypot = document.getElementById('formWebsite');
    if (honeypot && honeypot.value.trim() !== '') return 'Honeypot terpicu.';

    const formStart = parseInt(sessionStorage.getItem('formStartTime')) || 0;
    if (formStart > 0 && (Date.now() - formStart) < 3000) return 'Tunggu minimal 3 detik sebelum submit.';

    const lastSubmit = sessionStorage.getItem('lastSubmitTime');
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

    const captcha = await verifyCaptcha();
    if (!captcha.ok) { showToast(captcha.message, 'error'); return; }
    turnstileToken = '';
    resetTurnstile();

    const btnSubmit = document.getElementById('btnSubmitLaporan');
    if (!btnSubmit) return;
    btnSubmit.disabled = true;
    btnSubmit.innerText = 'Mengirim Aduan...';

    try {
            const name = document.getElementById('formName').value;
            const email = document.getElementById('formEmail').value.trim().toLowerCase();
        const faculty = document.getElementById('formFaculty').value;
        const studyProgram = document.getElementById('formStudyProgram').value;
        if (!/^[0-9]+@mahasiswa\.upnvj\.ac\.id$/.test(email)) {
            throw new Error('Gunakan email kampus dengan format NIM@mahasiswa.upnvj.ac.id.');
        }
        const category = document.getElementById('formCategory').value;
        const title = document.getElementById('formTitle').value;
        const description = document.getElementById('formDescription').value;
        const fileInput = document.getElementById('formAttachment');

        let attachmentUrl = null;

        // ---- Tiket dibuat DULU, lampiran upload SETELAH tiket ada. ----
        // Alasan keamanan: anon tidak bisa spam-upload file orphan ke bucket.
        // Path lampiran = <ticket_code>/lampiran_... dan policy storage
        // memvalidasi kode tiket benar2 ada sebelum object diterima.

        const { data: ticketData, error: insertError } = await supabaseClient
            .rpc('submit_ticket', {
                p_full_name: name,
                p_email: email,
                p_faculty: faculty,
                p_study_program: studyProgram,
                p_category: category,
                p_title: title,
                p_description: description,
                p_attachment_url: null
            });

        if (insertError) {
            throw insertError;
        }
        if (!ticketData || !Array.isArray(ticketData) || ticketData.length === 0 || !ticketData[0].ticket_code || !ticketData[0].verification_code) {
            throw new Error('Gagal memproses tiket dari server.');
        }

        const ticketCode = ticketData[0].ticket_code.trim().toUpperCase();
        const verificationPin = ticketData[0].verification_code.trim();

        // Upload lampiran (kalau ada) SEKARANG, setelah tiket valid.
        if (fileInput.files.length > 0) {
            const file = fileInput.files[0];
            const maxSize = 5 * 1024 * 1024;
            if (file.size > maxSize) { throw new Error('Ukuran file maksimal 5MB'); }
            const allowedTypes = ['image/jpeg', 'image/png', 'image/gif', 'application/pdf', 'application/msword', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'];
            if (!allowedTypes.includes(file.type)) { throw new Error('Tipe file tidak didukung. Gunakan JPG, PNG, GIF, PDF, atau DOC.'); }
            const fileExt = file.name.split('.').pop().replace(/[^a-zA-Z0-9]/g, '');
            // Validasi magic bytes: file.type bisa dispoof, signature biner tidak.
            const sig = await readFileSignature(file);
            const expectedSig = { jpg: [0xFF, 0xD8, 0xFF], jpeg: [0xFF, 0xD8, 0xFF], png: [0x89, 0x50, 0x4E, 0x47], gif: [0x47, 0x49, 0x46, 0x38], pdf: [0x25, 0x50, 0x44, 0x46], doc: [0xD0, 0xCF, 0x11, 0xE0], docx: [0x50, 0x4B, 0x03, 0x04] }[fileExt.toLowerCase()];
            if (!expectedSig || !expectedSig.every((b, i) => sig[i] === b)) {
                throw new Error('Isi file tidak cocok dengan ekstensinya. Gunakan file asli.');
            }
            const randomSuffix = Math.random().toString(36).substring(2, 8);
            const fileName = `lampiran_${Date.now()}_${randomSuffix}.${fileExt}`;
            const filePath = `${ticketCode}/${fileName}`;

            const { error: uploadError } = await supabaseClient.storage
                .from('attachments')
                .upload(filePath, file);

            if (uploadError) {
                // Tiket sudah dibuat; lampiran gagal upload = aduan tetap terkirim
                // tanpa lampiran. Beri tahu user, jangan gagalkan aduan.
                showToast('Lampiran gagal diunggah, aduan tetap terkirim tanpa lampiran.', 'error');
            } else {
                // Simpan object path; admin membuat signed URL setelah login.
                attachmentUrl = filePath;
                // Catat path lampiran ke tiket lewat RPC khusus anon-safe:
                // hanya boleh attach ke tiket milik email yang sama, dan sekali saja.
                const { error: attachError } = await supabaseClient
                    .rpc('public_attach_file', { p_ticket_code: ticketCode, p_email: email, p_file_path: filePath });
                if (attachError) {
                    console.error('Gagal mencatat lampiran:', attachError);
                    supabaseClient.storage.from('attachments').remove([filePath]).catch(function() {});
                    showToast('Lampiran terunggah namun gagal dicatat. Aduan tetap terkirim.', 'error');
                }
            }
        }
        generatedTicketCode = ticketCode;
        generatedTicketPin = verificationPin;
        sessionStorage.setItem('lastSubmitTime', Date.now().toString());
        saveTicketToLocal(ticketCode, verificationPin);

        document.getElementById('displayTicketCode').innerText = ticketCode;
        document.getElementById('displayTicketPin').innerText = verificationPin;
        document.getElementById('successTicketModal').classList.remove('hidden');

        document.getElementById('formAduanMain').reset();

    } catch (err) {
        console.error('Error submitting:', err);
        const detail = err?.status === 404 || err?.code === 'PGRST202'
            ? 'Fungsi database submit_ticket belum tersedia. Jalankan ulang SQL migration di Supabase.'
            : 'Gagal mengirim laporan: ' + err.message;
        showToast(detail, 'error');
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
    const trackPin = document.getElementById('inputTrackPin').value.trim();
    const resultContainer = document.getElementById('trackingResultContainer');
    const btnTrack = document.getElementById('btnTrackCode');

    if (!ticketCodeInput || !trackPin) return;

    maybeRequestNotifPermission();

    btnTrack.disabled = true;
    btnTrack.innerText = 'Mencari Tiket...';
    resultContainer.classList.add('hidden');

    stopTrackPolling();

    try {
        const { data: tickets, error } = await supabaseClient
            .rpc('public_get_ticket', { p_ticket_code: ticketCodeInput, p_verification: trackPin });

        if (error || !tickets || tickets.length === 0) {
            resultContainer.innerHTML = `
                <div class="p-4 bg-red-50 border border-red-100 rounded-2xl text-xs text-red-600 font-semibold text-center">
                    Kode Tiket atau PIN tidak cocok. Pastikan keduanya benar.
                </div>
            `;
            resultContainer.classList.remove('hidden');
            return;
        }

        const ticket = tickets[0];
        lastKnownStatus = ticket.status;
        activeTrackPin = trackPin;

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

        // Menggunakan DIV alih-alih FORM untuk menghindari nested-form HTML error
        resultContainer.innerHTML = `
            <div class="p-4 bg-slate-50 border border-slate-200 rounded-2xl text-xs space-y-3 text-left shadow-sm">
                <div class="flex items-center justify-between border-b border-slate-200 pb-2">
                    <div>
                        <span class="text-[10px] text-slate-400 uppercase font-bold block">Kode Tiket Ditemukan</span>
                        <span class="font-extrabold text-brand-800 text-sm">${escapeHtml(ticket.ticket_code)}</span>
                    </div>
                    <span class="px-2.5 py-1 rounded-full text-[10px] font-bold border ${badgeColor}" data-role="status-badge">${escapeHtml(ticket.status)}</span>
                </div>
                <div>
                    <span class="text-[10px] text-slate-400 uppercase font-bold block">Judul & Kategori</span>
                    <p class="font-bold text-slate-800">${escapeHtml(ticket.title)}</p>
                    <p class="text-[11px] text-slate-500">Kategori: ${escapeHtml(ticket.category)}</p>
                </div>
                <div>
                    <span class="text-[10px] text-slate-400 uppercase font-bold block">Tanggal Dibuat</span>
                    <p class="font-medium text-slate-700">${createdDate}</p>
                </div>
                <div class="p-3 bg-white rounded-xl border border-slate-200">
                    <span class="text-[10px] text-brand-700 font-bold uppercase block mb-1">Catatan / Tindak Lanjut Tim Adkesma</span>
                    <p class="text-slate-600 text-xs italic" data-role="admin-notes">${escapeHtml(ticket.admin_notes) || 'Belum ada catatan pembaruan dari pengurus. Aduan kamu sedang dalam antrean peninjauan.'}</p>
                </div>

                <!-- KOLOM LIVE CHAT MAHASISWA (DIV WRAPPER) -->
                <div class="mt-4 pt-4 border-t border-slate-200">
                    <h4 class="text-xs font-bold text-slate-800 mb-2 flex items-center gap-1.5">
                        <span>Live chat dengan Tim Adkesma</span>
                    </h4>
                    <div id="userChatMessagesList" class="h-48 overflow-y-auto p-3 bg-white border border-slate-200 rounded-xl space-y-2 mb-2 flex flex-col">
                        <div class="text-center text-slate-400 py-4 text-xs">Memuat pesan...</div>
                    </div>
                    <div class="flex gap-2">
                        <input type="text" id="userChatInput" placeholder="Ketik pesan atau pertanyaan..." class="flex-1 text-xs p-2.5 bg-white border border-slate-200 rounded-xl outline-none focus:ring-2 focus:ring-brand-500" aria-label="Pesan chat">
                        <button type="button" id="userChatSendBtn" data-ticket-code="${escapeHtml(ticket.ticket_code)}" class="bg-brand-700 hover:bg-brand-800 text-white font-bold text-xs px-4 py-2.5 rounded-xl transition shadow-sm">Kirim</button>
                    </div>
                </div>
            </div>
        `;
        resultContainer.classList.remove('hidden');

        document.getElementById('userChatSendBtn')?.addEventListener('click', function() {
            sendUserMessageDirect(this.dataset.ticketCode);
        });
        document.getElementById('userChatInput')?.addEventListener('keydown', function(e) {
            if (e.key === 'Enter') { e.preventDefault(); sendUserMessageDirect(ticket.ticket_code); }
        });

        loadUserMessages(ticket.ticket_code, trackPin);
        startTrackPolling(ticket.ticket_code, trackPin);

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
        const { error } = await supabaseClient.rpc('public_send_message', {
            p_ticket_code: ticketCode,
            p_verification: activeTrackPin,
            p_message: messageText
        });
        if (error) throw error;
    } catch (err) {
        console.error('Gagal kirim pesan mahasiswa:', err);
        showToast('Gagal mengirim pesan: ' + err.message, 'error');
    }
}
// ==========================================
// 3. LIVE CHAT MAHASISWA (USER SIDE)
// ==========================================
async function loadUserMessages(ticketCode, verification) {
    const chatList = document.getElementById('userChatMessagesList');
    if (!chatList) return;

    try {
        const { data: messages, error } = await supabaseClient
            .rpc('public_get_messages', { p_ticket_code: ticketCode, p_verification: verification });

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
        
        let bubbleAlign = 'ml-auto bg-brand-700 text-white';
        if (!isStudent && !isAi) bubbleAlign = 'mr-auto bg-slate-100 text-slate-800 border border-slate-200';
        else if (isAi) bubbleAlign = 'mr-auto bg-purple-50 text-purple-900 border border-purple-200';

        const senderLabel = isStudent ? 'Anda (Mahasiswa)' : (isAi ? 'Asisten AI' : 'Tim Pengurus Adkesma');

        return `
            <div class="max-w-[85%] ${isStudent ? 'ml-auto text-right' : 'mr-auto text-left'}">
                <span class="text-[9px] font-bold text-slate-400 block mb-0.5">${senderLabel}</span>
                <div class="p-2.5 rounded-2xl shadow-sm text-xs leading-relaxed ${bubbleAlign}">
                    ${escapeHtml(m.message)}
                </div>
            </div>
        `;
        }).join('');

    // Only auto-scroll if user is near the bottom (within 80px)
    var isNearBottom = chatList.scrollHeight - chatList.scrollTop - chatList.clientHeight < 80;
    if (isNearBottom) chatList.scrollTop = chatList.scrollHeight;
}

// Minta izin notifikasi hanya dari gesture user (klik "Cek Progres"),
// bukan dari polling — browser menolak request tanpa gesture.
function maybeRequestNotifPermission() {
    if ('Notification' in window && Notification.permission === 'default') {
        Notification.requestPermission();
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

// ==========================================
// 3b. POLLING PROGRES TIKET (pengganti Realtime anon)
// Realtime postgres_changes tidak bisa dipakai mahasiswa (anon tak punya akses
// SELECT ke tickets/messages, sesuai RLS). Dipoll ringan tiap 12 detik.
// ==========================================
function stopTrackPolling() {
    if (trackPollTimer) {
        clearInterval(trackPollTimer);
        trackPollTimer = null;
    }
}

function startTrackPolling(ticketCode, trackPin) {
    stopTrackPolling();
    if (!ticketCode) return;

    const resultContainer = document.getElementById('trackingResultContainer');

    trackPollTimer = setInterval(async () => {
        if (!resultContainer || resultContainer.classList.contains('hidden')) return;
        if (document.getElementById('inputTrackPin') && document.getElementById('inputTrackPin').value.trim() !== trackPin) return;

        // Cancel previous in-flight poll if still pending
        if (activePollAbort) activePollAbort.abort();
        activePollAbort = new AbortController();
        const pollSignal = activePollAbort.signal;

        try {
            const { data: tickets } = await supabaseClient
                .rpc('public_get_ticket', { p_ticket_code: ticketCode, p_verification: trackPin }, { signal: pollSignal });
            if (pollSignal.aborted) return;
            if (tickets && tickets[0]) {
                const fresh = tickets[0];
                if (fresh.status !== lastKnownStatus) {
                    lastKnownStatus = fresh.status;
                    notifyMe('Status Tiket ' + ticketCode, 'Sekarang: ' + ({ 'PENDING':'Pending', 'IN_REVIEW':'Ditinjau', 'AUDIENSI':'Audensi', 'RESOLVED':'Selesai', 'REJECTED':'Ditolak' }[fresh.status] || fresh.status));

                    const badge = resultContainer.querySelector('[data-role="status-badge"]');
                    if (badge) {
                        const badgeColor = {
                            'PENDING': 'bg-amber-100 text-amber-800 border-amber-200',
                            'IN_REVIEW': 'bg-blue-100 text-blue-800 border-blue-200',
                            'AUDIENSI': 'bg-purple-100 text-purple-800 border-purple-200',
                            'RESOLVED': 'bg-emerald-100 text-emerald-800 border-emerald-200',
                            'REJECTED': 'bg-red-100 text-red-800 border-red-200'
                        }[fresh.status] || 'bg-slate-100 text-slate-800 border-slate-200';
                        badge.textContent = fresh.status;
                        badge.className = `px-2.5 py-1 rounded-full text-[10px] font-bold border ${badgeColor}`;
                    }
                }

                const notesEl = resultContainer.querySelector('[data-role="admin-notes"]');
                if (notesEl) {
                    const freshNotes = fresh.admin_notes || 'Belum ada catatan pembaruan dari pengurus. Aduan kamu sedang dalam antrean peninjauan.';
                    if (notesEl.textContent !== freshNotes) notesEl.textContent = freshNotes;
                }
            }

            await loadUserMessages(ticketCode, trackPin);
        } catch (err) {
            if (err instanceof DOMException && err.name === 'AbortError') return;
            // diam saja; polling akan mencoba lagi
        }
    }, 12000);
}

// ==========================================
// 4. RIWAYAT TIKET LOKAL (LOCALSTORAGE)
// ==========================================
function saveTicketToLocal(ticketCode, pin) {
    let myTickets = JSON.parse(sessionStorage.getItem('bem_upnvj_my_tickets') || '[]');
    const entry = JSON.stringify({ code: ticketCode, pin: pin });
    function parseEntry(e) { try { var p = JSON.parse(e); return typeof p === 'string' ? { code: p, pin: '' } : p; } catch (x) { return { code: e, pin: '' }; } }
    if (!myTickets.some(function(e) { return parseEntry(e).code === ticketCode; })) {
        myTickets.unshift(entry);
        if (myTickets.length > 5) myTickets.pop();
        sessionStorage.setItem('bem_upnvj_my_tickets', JSON.stringify(myTickets));
    }
}

async function loadLocalTicketHistory() {
    const container = document.getElementById('localHistoryContainer');
    const listEl = document.getElementById('localTicketList');
    if (!container || !listEl) return;

    let raw = [];
    try {
        const parsed = JSON.parse(sessionStorage.getItem('bem_upnvj_my_tickets') || '[]');
        raw = Array.isArray(parsed) ? parsed : [];
    } catch (err) {
        sessionStorage.removeItem('bem_upnvj_my_tickets');
    }

    if (raw.length === 0) {
        container.classList.add('hidden');
        return;
    }

    function parseEntry(e) { 
        try { 
            var p = JSON.parse(e); 
            return typeof p === 'string' ? { code: p, pin: '' } : p; 
        } catch (x) { 
            return { code: String(e).replace(/^"+|"+$/g,''), pin: '' }; 
        } 
    }
    
    // Filter hanya tiket yang memiliki kode valid dengan format ADK-XXXXXX
    const myTickets = raw.map(function(e) { 
        return parseEntry(e).code; 
    }).filter(function(code) {
        return typeof code === 'string' && /^ADK-[A-Z0-9]{6}$/.test(code.toUpperCase());
    });
    
    const pinMap = {};
    raw.forEach(function(e) { 
        var p = parseEntry(e); 
        if (p && p.code) {
            pinMap[String(p.code).toUpperCase()] = p.pin || ''; 
        }
    });

    if (myTickets.length === 0) {
        container.classList.add('hidden');
        return;
    }

    container.classList.remove('hidden');
    listEl.innerHTML = `<div class="text-[11px] text-slate-400 italic">Memuat riwayat perangkat...</div>`;

    try {
        const myPins = myTickets.map(function(code) {
            return pinMap[String(code).toUpperCase()] || '';
        });
        const { data: tickets, error } = await supabaseClient
            .rpc('public_get_my_tickets', { p_codes: myTickets, p_pins: myPins });

        if (error) throw error;

        if (!tickets || tickets.length === 0) {
            listEl.innerHTML = `<div class="text-[11px] text-slate-400 italic">Tidak ada data tiket aktif di perangkat ini.</div>`;
            return;
        }

        listEl.innerHTML = tickets.map(function(t) {
            const badgeColor = {
                'PENDING': 'bg-amber-100 text-amber-800',
                'IN_REVIEW': 'bg-blue-100 text-blue-800',
                'AUDIENSI': 'bg-purple-100 text-purple-800',
                'RESOLVED': 'bg-emerald-100 text-emerald-800',
                'REJECTED': 'bg-red-100 text-red-800'
            }[t.status] || 'bg-slate-100 text-slate-800';

            const tc = escapeHtml(t.ticket_code);
            const pin = pinMap[String(t.ticket_code).toUpperCase()] || '';
            if (!pin) {
                return `
                <div class="p-3 bg-slate-50 border border-slate-200 rounded-xl opacity-60 flex items-center justify-between group cursor-not-allowed">
                    <div>
                        <div class="flex items-center gap-2">
                            <span class="text-xs font-extrabold text-brand-800">${tc}</span>
                            <span class="text-[9px] font-bold px-2 py-0.5 rounded-full ${badgeColor}">${escapeHtml(t.status)}</span>
                        </div>
                        <p class="text-[11px] text-slate-600 truncate max-w-[240px] sm:max-w-xs mt-0.5">${escapeHtml(t.title)}</p>
                    </div>
                    <span class="text-[9px] font-bold text-slate-400">Tiket lama</span>
                </div>
            `;
            }
            return `
                <div role="button" tabindex="0" data-code="${tc}" data-pin="${escapeHtml(pin)}" class="p-3 bg-slate-50 hover:bg-brand-50/50 border border-slate-200 rounded-xl cursor-pointer transition flex items-center justify-between group">
                    <div>
                        <div class="flex items-center gap-2">
                            <span class="text-xs font-extrabold text-brand-800">${tc}</span>
                            <span class="text-[9px] font-bold px-2 py-0.5 rounded-full ${badgeColor}">${escapeHtml(t.status)}</span>
                        </div>
                        <p class="text-[11px] text-slate-600 truncate max-w-[240px] sm:max-w-xs mt-0.5">${escapeHtml(t.title)}</p>
                    </div>
                    <span class="text-xs text-slate-400 group-hover:text-brand-700 transition font-bold">Cek ↗</span>
                </div>
            `;
        }).join('');

        listEl.querySelectorAll('[data-code]').forEach(function(el) {
            el.addEventListener('click', function() {
                fillAndTrack(el.dataset.code, el.dataset.pin || '');
            });
        });
    } catch (err) {
        console.error('Gagal memuat riwayat lokal:', err);
    }
}

function fillAndTrack(code, pin) {
    const codeInput = document.getElementById('inputTicketCode');
    const pinInput = document.getElementById('inputTrackPin');
    const form = document.getElementById('formTrackMain');
    if (!codeInput || !form) return;
    codeInput.value = code;
    if (pinInput) pinInput.value = pin || '';
    if (typeof form.requestSubmit === 'function') { form.requestSubmit(); }
}

function clearLocalHistory() {
    sessionStorage.removeItem('bem_upnvj_my_tickets');
    document.getElementById('localHistoryContainer')?.classList.add('hidden');
    showToast('Riwayat perangkat dibersihkan', 'success');
}

// ==========================================
// 5. MODAL & TOAST HELPERS
// ==========================================
function copyText(text) {
    if (!text) return;
    if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(text).catch(function(err) { console.error('Clipboard error:', err); });
    }
}

function copyTicketCode() {
    copyText(generatedTicketCode);
    showToast('Kode tiket berhasil disalin!', 'success');
}

function copyTicketPin() {
    copyText(generatedTicketPin);
    showToast('PIN verifikasi berhasil disalin!', 'success');
}

function closeSuccessModal() {
    const modal = document.getElementById('successTicketModal');
    if (modal) modal.classList.add('hidden');
    switchTab('track');
    loadLocalTicketHistory();
    fillAndTrack(generatedTicketCode, generatedTicketPin);
}

// Toast helper moved to shared.js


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
            const all = Object.values(state).flat();
            // Hanya anggap "online" entri yang baru di-track (< 5 menit) — mencegah indikator basi.
            const now = Date.now();
            const activeAdmins = all.filter(function(p) {
                return p && p.online_at && (now - new Date(p.online_at).getTime()) < 5 * 60 * 1000;
            });
            const isOnline = activeAdmins.length > 0;

            if (isOnline) {
                dotStatus.className = "w-2.5 h-2.5 rounded-full bg-emerald-500 animate-pulse";
                textStatus.innerHTML = "Tim Adkesma: <strong class='text-emerald-700'>Online / Standby</strong>";
            } else {
                dotStatus.className = "w-2.5 h-2.5 rounded-full bg-slate-400";
                textStatus.innerHTML = "Tim Adkesma: <span class='text-slate-500'>Offline (Pesan dibalas berkala)</span>";
            }
        })
        .subscribe();
}

// ==========================================
// 7b. REALTIME TIDAK DIPAKAI SISI MAHASISWA LAGI
// Status & chat kini diperbarui lewat polling (startTrackPolling).
// ==========================================

document.addEventListener('DOMContentLoaded', () => {
    initStudyProgramDropdown();
    initAdminPresenceListener();
    if (!sessionStorage.getItem('formStartTime')) {
        sessionStorage.setItem('formStartTime', Date.now().toString());
    }
    try {
        var old = JSON.parse(sessionStorage.getItem('bem_upnvj_my_tickets') || '[]');
        if (!Array.isArray(old)) throw new Error('bukan array');
        var migrated = old.map(function(e) {
            var entry = e;
            if (typeof entry === 'string') {
                try {
                    var p = JSON.parse(entry);
                    if (p && typeof p === 'object' && p.code) return JSON.stringify(p);
                    if (typeof p === 'string') entry = p;
                } catch (x) {}
            } else if (entry && typeof entry === 'object') {
                return JSON.stringify(entry);
            }
            return JSON.stringify({ code: String(entry).replace(/^"+|"+$/g, ''), pin: '' });
        });
        sessionStorage.setItem('bem_upnvj_my_tickets', JSON.stringify(migrated));
    } catch (x) {}
});