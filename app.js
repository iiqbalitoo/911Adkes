// ===================================================
// KONEKSI KE SUPABASE
// ===================================================
const SUPABASE_URL = 'https://gqzhxazflckgjknempdq.supabase.co'; 
const SUPABASE_ANON_KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Imdxemh4YXpmbGNrZ2prbmVtcGRxIiwicm9sZSI6ImFub24iLCJpYXQiOjE3ODQ5MDU4MTgsImV4cCI6MjEwMDQ4MTgxOH0.Djf8y5PY3vStI_kccW5VX0k_cwPU7LaVVSGuZUdp2_M';        
const supabaseClient = window.supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY);

// ==========================================
// LOGIKA 1: KIRIM ADUAN BARU (SUBMIT TICKET)
// ==========================================
async function submitLaporan(e) {
    e.preventDefault();

    const btnSubmit = document.getElementById('btnSubmitLaporan');
    const fullName = document.getElementById('formName').value.trim();
    const nim = document.getElementById('formNIM').value.trim() || 'Belum Ada';
    const faculty = document.getElementById('formFaculty').value;
    const studyProgram = document.getElementById('formStudyProgram').value.trim();
    const category = document.getElementById('formCategory').value;
    const title = document.getElementById('formTitle').value.trim();
    const description = document.getElementById('formDescription').value.trim();
    const fileInput = document.getElementById('formAttachment');

    btnSubmit.innerText = 'Mengirim Laporan...';
    btnSubmit.disabled = true;

    try {
        let attachmentUrl = null;

        // Validasi & Upload file jika ada
        if (fileInput && fileInput.files.length > 0) {
            const file = fileInput.files[0];
            const maxMB = 5;
            if (file.size > maxMB * 1024 * 1024) {
                showToast(`Ukuran file maksimal ${maxMB} MB!`, 'error');
                btnSubmit.innerText = 'Kirim Laporan';
                btnSubmit.disabled = false;
                return;
            }

            const fileExt = file.name.split('.').pop();
            const fileName = `${Date.now()}_${Math.random().toString(36).substring(7)}.${fileExt}`;

            const { error: uploadError } = await supabaseClient.storage
                .from('ticket-attachments')
                .upload(fileName, file);

            if (uploadError) throw new Error('Gagal upload lampiran: ' + uploadError.message);

            const { data: urlData } = supabaseClient.storage
                .from('ticket-attachments')
                .getPublicUrl(fileName);

            attachmentUrl = urlData.publicUrl;
        }

        // Generate Kode Tiket Unik (Format: ADK-2026-XXX)
        const ticketCode = `ADK-${new Date().getFullYear()}-${Math.floor(100 + Math.random() * 900)}`;

        // Insert ke Database Supabase
        const { error: insertError } = await supabaseClient
            .from('tickets')
            .insert([{
                ticket_code: ticketCode,
                full_name: fullName,
                nim: nim,
                faculty: faculty,
                study_program: studyProgram,
                category: category,
                title: title,
                description: description,
                attachment_url: attachmentUrl,
                status: 'PENDING'
            }]);

        if (insertError) throw insertError;

        // Reset Form
        document.getElementById('formAduanMain').reset();

        // Tampilkan Modal Sukses
        document.getElementById('displayTicketCode').innerText = ticketCode;
        document.getElementById('successTicketModal').classList.remove('hidden');

    } catch (err) {
        console.error('Error submitting ticket:', err);
        showToast('Gagal mengirim laporan: ' + err.message, 'error');
    } finally {
        btnSubmit.innerText = 'Kirim Laporan';
        btnSubmit.disabled = false;
    }
}

        // Insert ke tabel tickets
        const { data, error } = await supabaseClient
            .from('tickets')
            .insert([
                {
                    category: category,
                    title: title,
                    description: description,
                    attachment_url: attachmentUrl,
                    is_anonymous: isAnonymous,
                    status: 'PENDING'
                }
            ])
            .select();

        if (error) throw error;

        const newTicketCode = data[0].ticket_code;
        
        // ✅ DIBERSIHKAN: Panggil Modal Sukses berisikan Kode Tiket!
        showSuccessTicketModal(newTicketCode);
        
        document.getElementById('formAduanMain').reset();

    } catch (err) {
        console.error('Error submitting ticket:', err);
        showToast('❌ Gagal mengirim laporan: ' + err.message, 'error');
    } finally {
        btnSubmit.innerText = 'Kirim Laporan';
        btnSubmit.disabled = false;
    }
}

// ==========================================
// LOGIKA 2: CEK STATUS TIKET (TRACKING)
// ==========================================
async function trackLaporan(event) {
    event.preventDefault();

    // Hapus tanda # secara otomatis jika diketik oleh mahasiswa
    const ticketCodeInput = document.getElementById('inputTicketCode').value.trim().toUpperCase().replace('#', '');
    const resultContainer = document.getElementById('trackingResultContainer');
    const btnTrack = document.getElementById('btnTrackCode');

    if (!ticketCodeInput) {
        showToast('Harap masukkan Kode Tiket!', 'error');
        return;
    }

    btnTrack.innerText = 'Mencari...';
    btnTrack.disabled = true;

    try {
        const { data: ticket, error: ticketError } = await supabaseClient
            .from('tickets')
            .select('*')
            .eq('ticket_code', ticketCodeInput)
            .single();

        if (ticketError || !ticket) {
            throw new Error('Kode Tiket tidak ditemukan. Pastikan formatnya benar (misal: ADK-2026-001).');
        }

        const { data: logs, error: logsError } = await supabaseClient
            .from('ticket_logs')
            .select('*')
            .eq('ticket_id', ticket.id)
            .eq('is_public', true)
            .order('created_at', { ascending: true });

        renderTrackingStatus(ticket, logs || []);

    } catch (err) {
        console.error('Error tracking ticket:', err);
        resultContainer.innerHTML = `<div class="p-4 bg-red-50 text-red-700 rounded-xl text-xs font-medium">${err.message}</div>`;
        resultContainer.classList.remove('hidden');
    } finally {
        btnTrack.innerText = 'Cek Progres Laporan';
        btnTrack.disabled = false;
    }
}

// Visualisasi Timeline Tracking Status
function renderTrackingStatus(ticket, logs) {
    const resultContainer = document.getElementById('trackingResultContainer');

    const badgeColor = {
        'PENDING': 'bg-amber-100 text-amber-800',
        'IN REVIEW': 'bg-blue-100 text-blue-800',
        'AUDIENSI': 'bg-purple-100 text-purple-800',
        'RESOLVED': 'bg-emerald-100 text-emerald-800',
        'REJECTED': 'bg-red-100 text-red-800'
    }[ticket.status] || 'bg-slate-100 text-slate-800';

    let logsHtml = '';
    if (logs.length === 0) {
        logsHtml = `<p class="text-[11px] text-slate-400 italic">Laporan telah masuk dan menunggu peninjauan tim Adkesma.</p>`;
    } else {
        logsHtml = logs.map(log => `
            <div class="border-l-2 border-brand-500 pl-3 py-1 my-2">
                <span class="text-[10px] text-slate-400 block">${new Date(log.created_at).toLocaleString('id-ID')}</span>
                <p class="text-xs font-bold text-slate-800">Status: ${log.status_to}</p>
                <p class="text-xs text-slate-600 mt-0.5">${log.notes}</p>
            </div>
        `).join('');
    }

    resultContainer.innerHTML = `
        <div class="p-4 bg-slate-50 border border-slate-200 rounded-2xl text-left">
            <div class="flex justify-between items-center mb-2">
                <span class="font-bold text-brand-800 text-xs">${ticket.ticket_code}</span>
                <span class="text-[10px] px-2 py-0.5 rounded-full font-bold ${badgeColor}">${ticket.status}</span>
            </div>
            <h4 class="font-bold text-slate-800 text-xs mb-1">${ticket.title}</h4>
            <p class="text-[10px] text-slate-500 mb-3">Kategori: <strong class="uppercase">${ticket.category}</strong></p>
            
            <div class="border-t border-slate-200 pt-2">
                <h5 class="text-[11px] font-bold text-slate-700 mb-1">Tindak Lanjut:</h5>
                ${logsHtml}
            </div>
        </div>
    `;

    resultContainer.classList.remove('hidden');
}

// ==========================================
// TOGGLE MENU MOBILE (HAMBURGER)
// ==========================================
function toggleMobileMenu() {
    const mobileMenu = document.getElementById('mobileMenu');
    const iconHamburger = document.getElementById('iconHamburger');
    const iconClose = document.getElementById('iconClose');

    if (mobileMenu && iconHamburger && iconClose) {
        mobileMenu.classList.toggle('hidden');
        iconHamburger.classList.toggle('hidden');
        iconClose.classList.toggle('hidden');
    }
}

// ==========================================
// FUNGSI CUSTOM TOAST NOTIFICATION
// ==========================================
function showToast(message, type = 'success') {
    const container = document.getElementById('toastContainer');
    if (!container) return;

    const toast = document.createElement('div');
    const isSuccess = type === 'success';

    toast.className = `pointer-events-auto flex items-center gap-3 px-4 py-3 rounded-2xl shadow-xl text-xs font-bold text-white transition-all duration-300 transform translate-y-5 opacity-0 ${
        isSuccess ? 'bg-emerald-600' : 'bg-red-600'
    }`;

    toast.innerHTML = `
        <span class="text-base">${isSuccess ? '✅' : '❌'}</span>
        <span>${message}</span>
    `;

    container.appendChild(toast);

    setTimeout(() => {
        toast.classList.remove('translate-y-5', 'opacity-0');
    }, 10);

    setTimeout(() => {
        toast.classList.add('translate-y-5', 'opacity-0');
        setTimeout(() => toast.remove(), 300);
    }, 3500);
}

// ==========================================
// FUNGSI MODAL SUKSES TIKET & COPY TO CLIPBOARD
// ==========================================
function showSuccessTicketModal(ticketCode) {
    const modal = document.getElementById('successTicketModal');
    const displayCode = document.getElementById('displayTicketCode');
    
    if (modal && displayCode) {
        displayCode.innerText = ticketCode;
        modal.classList.remove('hidden');
    }
}

function closeSuccessModal() {
    const modal = document.getElementById('successTicketModal');
    if (modal) modal.classList.add('hidden');
}

function copyTicketCode() {
    const codeText = document.getElementById('displayTicketCode').innerText;
    navigator.clipboard.writeText(codeText).then(() => {
        showToast('Kode tiket berhasil disalin!', 'success');
    }).catch(() => {
        showToast('Gagal menyalin kode', 'error');
    });
}
