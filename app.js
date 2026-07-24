// ==========================================
// CONFIGURASI SUPABASE
// ==========================================
const SUPABASE_URL = 'https://gqzhxazflckgjknempdq.supabase.co';
const SUPABASE_KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Imdxemh4YXpmbGNrZ2prbmVtcGRxIiwicm9sZSI6ImFub24iLCJpYXQiOjE3ODQ5MDU4MTgsImV4cCI6MjEwMDQ4MTgxOH0.Djf8y5PY3vStI_kccW5VX0k_cwPU7LaVVSGuZUdp2_M';

const supabaseClient = supabase.createClient(SUPABASE_URL, SUPABASE_KEY);

// ==========================================
// 1. SUBMIT LAPORAN ADUAN BARU (KODE BERURUTAN AUTO-INCREMENT)
// ==========================================
async function submitLaporan(e) {
    e.preventDefault();

    const btnSubmit = document.getElementById('btnSubmitLaporan');
    
    // Ambil Elemen Form
    const nameEl = document.getElementById('formName');
    const nimEl = document.getElementById('formNIM');
    const facultyEl = document.getElementById('formFaculty');
    const prodiEl = document.getElementById('formStudyProgram');
    const categoryEl = document.getElementById('formCategory');
    const titleEl = document.getElementById('formTitle');
    const descEl = document.getElementById('formDescription');
    const fileInput = document.getElementById('formAttachment');

    // Pembacaan Nilai Input
    const fullName = nameEl ? nameEl.value.trim() : 'Mahasiswa UPNVJ';
    const nim = nimEl ? (nimEl.value.trim() || 'Belum Ada') : 'Belum Ada';
    const faculty = facultyEl ? facultyEl.value : '-';
    const studyProgram = prodiEl ? prodiEl.value.trim() : '-';
    const category = categoryEl ? categoryEl.value : 'GENERAL';
    const title = titleEl ? titleEl.value.trim() : '';
    const description = descEl ? descEl.value.trim() : '';

    if (btnSubmit) {
        btnSubmit.innerText = 'Mengirim Laporan...';
        btnSubmit.disabled = true;
    }

    try {
        let attachmentUrl = null;

        // Validasi & Upload File jika ada
        if (fileInput && fileInput.files.length > 0) {
            const file = fileInput.files[0];
            const maxMB = 5;
            if (file.size > maxMB * 1024 * 1024) {
                showToast(`Ukuran file maksimal ${maxMB} MB!`, 'error');
                if (btnSubmit) {
                    btnSubmit.innerText = 'Kirim Laporan';
                    btnSubmit.disabled = false;
                }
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

        // 🎯 1. HITUNG JUMLAH TIKET YANG SUDAH ADA DI DATABASE
        const { count, error: countError } = await supabaseClient
            .from('tickets')
            .select('*', { count: 'exact', head: true });

        if (countError) console.warn('Gagal menghitung jumlah tiket:', countError);

        // 🎯 2. BUAT NOMOR URUT BERIKUTNYA (misal: 12 + 1 = 13 -> "013")
        const nextNumber = (count || 0) + 1;
        const padNumber = String(nextNumber).padStart(3, '0');
        const generatedTicketCode = `ADK-${new Date().getFullYear()}-${padNumber}`;

        // 🎯 3. SIMPAN DAN DAPATKAN KEMBALIAN DATA TERSIMPAN
        const { data: savedTicket, error: insertError } = await supabaseClient
            .from('tickets')
            .insert([{
                ticket_code: generatedTicketCode,
                full_name: fullName,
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

        // Reset Form
        document.getElementById('formAduanMain')?.reset();

        // 🎯 4. AMBIL KODE TIKET RESMI DARI HASIL DATABASE
        const finalCode = savedTicket ? savedTicket.ticket_code : generatedTicketCode;
        const codeDisplay = document.getElementById('displayTicketCode');
        const successModal = document.getElementById('successTicketModal');

        if (codeDisplay) codeDisplay.innerText = finalCode;
        if (successModal) successModal.classList.remove('hidden');

        showToast('Aduan berhasil dikirim!', 'success');

    } catch (err) {
        console.error('Error submitting ticket:', err);
        showToast('Gagal mengirim laporan: ' + err.message, 'error');
    } finally {
        if (btnSubmit) {
            btnSubmit.innerText = 'Kirim Laporan';
            btnSubmit.disabled = false;
        }
    }
}

// ==========================================
// 2. TRACKING STATUS ADUAN
// ==========================================
async function trackLaporan(e) {
    e.preventDefault();
    const codeInput = document.getElementById('inputTicketCode')?.value.trim().toUpperCase();
    const resultContainer = document.getElementById('trackingResultContainer');
    const btnTrack = document.getElementById('btnTrackCode');

    if (!codeInput || !resultContainer) return;

    if (btnTrack) {
        btnTrack.disabled = true;
        btnTrack.innerText = 'Mencari...';
    }

    try {
        const { data: ticket, error } = await supabaseClient
            .from('tickets')
            .select('*')
            .eq('ticket_code', codeInput)
            .single();

        if (error || !ticket) {
            resultContainer.innerHTML = `
                <div class="p-4 bg-red-50 border border-red-200 rounded-2xl text-xs text-red-700 text-center font-semibold">
                    ❌ Kode Tiket <strong>${codeInput}</strong> tidak ditemukan. Pastikan kodenya benar!
                </div>
            `;
            resultContainer.classList.remove('hidden');
            return;
        }

        const badgeColor = {
            'PENDING': 'bg-amber-100 text-amber-800',
            'IN_REVIEW': 'bg-blue-100 text-blue-800',
            'AUDIENSI': 'bg-purple-100 text-purple-800',
            'RESOLVED': 'bg-emerald-100 text-emerald-800',
            'REJECTED': 'bg-red-100 text-red-800'
        }[ticket.status] || 'bg-slate-100 text-slate-800';

        const createdDate = new Date(ticket.created_at).toLocaleDateString('id-ID', {
            day: 'numeric', month: 'long', year: 'numeric'
        });

        resultContainer.innerHTML = `
            <div class="p-5 bg-slate-50 border border-slate-200 rounded-2xl space-y-3 text-xs text-left">
                <div class="flex items-center justify-between border-b border-slate-200 pb-2">
                    <span class="font-bold text-slate-800">Tiket #${ticket.ticket_code}</span>
                    <span class="text-[10px] font-bold px-2.5 py-1 rounded-full ${badgeColor}">${ticket.status}</span>
                </div>
                <div>
                    <strong class="text-slate-700 block">Judul Aduan:</strong>
                    <p class="text-slate-900 font-semibold">${ticket.title}</p>
                </div>
                <div>
                    <strong class="text-slate-700 block">Tanggal Dilaporkan:</strong>
                    <p class="text-slate-600">${createdDate}</p>
                </div>
                <div class="pt-2 border-t border-slate-200">
                    <strong class="text-brand-800 block mb-1">💬 Catatan & Tindak Lanjut Admin:</strong>
                    <div class="p-3 bg-white rounded-xl border border-slate-200 text-slate-700 whitespace-pre-line italic">
                        ${ticket.admin_notes || 'Aduan kamu sedang menunggu antrean peninjauan oleh tim Adkesma.'}
                    </div>
                </div>
            </div>
        `;
        resultContainer.classList.remove('hidden');

    } catch (err) {
        showToast('Gagal melacak tiket: ' + err.message, 'error');
    } finally {
        if (btnTrack) {
            btnTrack.disabled = false;
            btnTrack.innerText = 'Cek Progres Laporan';
        }
    }
}

// ==========================================
// 3. HELPER FUNCTIONS (MODAL, COPY, TOAST)
// ==========================================
function copyTicketCode() {
    const codeText = document.getElementById('displayTicketCode')?.innerText;
    if (codeText) {
        navigator.clipboard.writeText(codeText);
        showToast('Kode Tiket berhasil disalin!', 'success');
    }
}

function closeSuccessModal() {
    document.getElementById('successTicketModal')?.classList.add('hidden');
}

function toggleMobileMenu() {
    const menu = document.getElementById('mobileMenu');
    const iconHamburger = document.getElementById('iconHamburger');
    const iconClose = document.getElementById('iconClose');

    if (menu) menu.classList.toggle('hidden');
    if (iconHamburger) iconHamburger.classList.toggle('hidden');
    if (iconClose) iconClose.classList.toggle('hidden');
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
