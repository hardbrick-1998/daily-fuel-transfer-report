// =========================================================================
// LANGKAH 1: KONFIGURASI UTAMA & VARIABEL GLOBAL
// =========================================================================

// Langkah 1a. Master Data Fuel & Konstanta Form (Jobsite MACO)
const DEFAULT_FUEL = {
  code: '15101801-0018',
  name: 'BIODIESEL B50 (FUEL)'
};
const STORAGE_KEY = 'warehouse_transfer_logs_v1';
const MAX_ROWS = 6;

// Langkah 1b. Referensi Elemen DOM & State Kanvas Tanda Tangan
const itemsContainer = document.getElementById('items-container');
const btnAddItem = document.getElementById('btn-add-item');
const itemCounter = document.getElementById('item-counter');
const transferForm = document.getElementById('transfer-form');

let hasOperatorSigned = false;
let signCanvas = null;
let signCtx = null;


// =========================================================================
// LANGKAH 2: INISIALISASI APLIKASI SAAT HALAMAN DIMUAT
// =========================================================================
document.addEventListener('DOMContentLoaded', () => {
  // Langkah 2a. Set Tanggal Hari Ini, Kanvas E-Sign & 1 Baris Item Default
  document.getElementById('tanggal').valueAsDate = new Date();
  initSignaturePad();
  addItemRow();

  // Langkah 2b. Bersihkan Sisa Cache Riwayat Lama & Pantau Status Koneksi
  localStorage.removeItem(STORAGE_KEY);
  updateNetworkStatus();
  window.addEventListener('online', updateNetworkStatus);
  window.addEventListener('offline', updateNetworkStatus);

  // Langkah 2c. Daftarkan Service Worker untuk Mode Offline PWA
  if ('serviceWorker' in navigator) {
    navigator.serviceWorker.register('./sw.js').catch(err => console.error('SW error:', err));
  }
});

function updateNetworkStatus() {
  const pill = document.getElementById('network-status');
  if (!pill) return;
  if (navigator.onLine) {
    pill.textContent = '● ONLINE';
    pill.className = 'status-pill online';
  } else {
    pill.textContent = '● OFFLINE MODE';
    pill.className = 'status-pill offline';
  }
}


// =========================================================================
// LANGKAH 3: MODUL TANDA TANGAN DIGITAL OPERATOR (E-SIGN)
// =========================================================================

// Langkah 3a. Inisialisasi Kanvas & Event Gambar (Mouse & Layar Sentuh HP)
function initSignaturePad() {
  signCanvas = document.getElementById('operator-sign-pad');
  if (!signCanvas) return;

  signCtx = signCanvas.getContext('2d');
  signCtx.strokeStyle = '#000000';
  signCtx.lineWidth = 2.8;
  signCtx.lineCap = 'round';
  signCtx.lineJoin = 'round';

  let isDrawing = false;

  const getPos = (e) => {
    const rect = signCanvas.getBoundingClientRect();
    const clientX = e.touches ? e.touches[0].clientX : e.clientX;
    const clientY = e.touches ? e.touches[0].clientY : e.clientY;
    return {
      x: (clientX - rect.left) * (signCanvas.width / rect.width),
      y: (clientY - rect.top) * (signCanvas.height / rect.height)
    };
  };

  const startDraw = (e) => {
    e.preventDefault();
    isDrawing = true;
    hasOperatorSigned = true;
    const pos = getPos(e);
    signCtx.beginPath();
    signCtx.moveTo(pos.x, pos.y);
  };

  const moveDraw = (e) => {
    if (!isDrawing) return;
    e.preventDefault();
    const pos = getPos(e);
    signCtx.lineTo(pos.x, pos.y);
    signCtx.stroke();
  };

  const endDraw = () => {
    isDrawing = false;
  };

  signCanvas.addEventListener('mousedown', startDraw);
  signCanvas.addEventListener('mousemove', moveDraw);
  signCanvas.addEventListener('mouseup', endDraw);
  signCanvas.addEventListener('mouseleave', endDraw);

  signCanvas.addEventListener('touchstart', startDraw, { passive: false });
  signCanvas.addEventListener('touchmove', moveDraw, { passive: false });
  signCanvas.addEventListener('touchend', endDraw);

  const btnClear = document.getElementById('btn-clear-sign');
  if (btnClear) {
    btnClear.addEventListener('click', clearSignaturePad);
  }
}

// Langkah 3b. Hapus Goresan Tanda Tangan
function clearSignaturePad() {
  if (signCtx && signCanvas) {
    signCtx.clearRect(0, 0, signCanvas.width, signCanvas.height);
  }
  hasOperatorSigned = false;
}

// Langkah 3c. Auto-Crop Ruang Kosong Agar Tanda Tangan Lurus di Tengah PDF/JPG
function getTrimmedSignatureDataURL() {
  if (!signCanvas || !signCtx) return '';
  const { width, height } = signCanvas;
  const pixels = signCtx.getImageData(0, 0, width, height).data;
  let minX = width, minY = height, maxX = 0, maxY = 0;

  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      if (pixels[(y * width + x) * 4 + 3] > 0) {
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
    }
  }

  if (maxX < minX || maxY < minY) return '';

  const pad = 6;
  const cropX = Math.max(0, minX - pad);
  const cropY = Math.max(0, minY - pad);
  const cropW = Math.min(width - cropX, maxX - minX + pad * 2);
  const cropH = Math.min(height - cropY, maxY - minY + pad * 2);

  const tempCanvas = document.createElement('canvas');
  tempCanvas.width = cropW;
  tempCanvas.height = cropH;
  tempCanvas.getContext('2d').drawImage(signCanvas, cropX, cropY, cropW, cropH, 0, 0, cropW, cropH);
  return tempCanvas.toDataURL('image/png');
}


// =========================================================================
// LANGKAH 4: MODUL MANAJEMEN BARIS ITEM & KALKULASI FLOWMETER
// =========================================================================

// Langkah 4a. Tombol Tambah Baris Item (Maksimal 6 Baris)
btnAddItem.addEventListener('click', () => {
  const currentCount = itemsContainer.children.length;
  if (currentCount < MAX_ROWS) {
    addItemRow();
  }
});

// Langkah 4b. Buat Kartu Input Item & Kalkulasi Otomatis Quantity (Akhir - Awal)
function addItemRow() {
  const rowIndex = itemsContainer.children.length + 1;
  const div = document.createElement('div');
  div.className = 'item-card';

  div.innerHTML = `
    <div class="item-card-header">
      <span class="row-label">Item #${rowIndex}</span>
      ${rowIndex > 1 ? '<button type="button" class="btn-remove-item" onclick="removeItemRow(this)">Hapus</button>' : ''}
    </div>
    <div class="grid-2">
      <div class="form-group">
        <label>Item Name</label>
        <input type="text" class="inp-item-name" value="${DEFAULT_FUEL.name}" readonly />
      </div>
      <div class="form-group">
        <label>Stock Code</label>
        <input type="text" class="inp-stock-code" value="${DEFAULT_FUEL.code}" readonly />
      </div>
    </div>
    <div class="grid-3">
      <div class="form-group">
        <label>FM Awal</label>
        <input type="number" step="any" class="inp-fm-awal" placeholder="0" required />
      </div>
      <div class="form-group">
        <label>FM Akhir</label>
        <input type="number" step="any" class="inp-fm-akhir" placeholder="0" required />
      </div>
      <div class="form-group">
        <label>Quantity (L)</label>
        <input type="number" step="any" class="inp-qty" placeholder="0" readonly />
      </div>
    </div>
    <div class="form-group" style="margin-bottom:0;">
      <label>Remark</label>
      <input type="text" class="inp-remark" placeholder="Keterangan transfer (opsional)" />
    </div>
  `;

  itemsContainer.appendChild(div);

  const inputAwal = div.querySelector('.inp-fm-awal');
  const inputAkhir = div.querySelector('.inp-fm-akhir');
  const inputQty = div.querySelector('.inp-qty');

  const calcQty = () => {
    const awal = parseFloat(inputAwal.value);
    const akhir = parseFloat(inputAkhir.value);
    if (!isNaN(awal) && !isNaN(akhir)) {
      const diff = akhir - awal;
      inputQty.value = diff >= 0 ? Number(diff.toFixed(2)) : 0;
    } else {
      inputQty.value = '';
    }
  };

  inputAwal.addEventListener('input', calcQty);
  inputAkhir.addEventListener('input', calcQty);

  updateRowNumbers();
}

// Langkah 4c. Hapus Baris Item, Update Nomor Urut & Reset Form
function removeItemRow(btn) {
  btn.closest('.item-card').remove();
  updateRowNumbers();
}

function updateRowNumbers() {
  const cards = itemsContainer.querySelectorAll('.item-card');
  cards.forEach((card, idx) => {
    card.querySelector('.row-label').textContent = `Item #${idx + 1}`;
  });
  itemCounter.textContent = `(${cards.length}/${MAX_ROWS} Baris)`;
  btnAddItem.style.display = cards.length >= MAX_ROWS ? 'none' : 'block';
}

document.getElementById('btn-reset').addEventListener('click', () => {
  if (confirm('Kosongkan semua isian form?')) {
    transferForm.reset();
    document.getElementById('tanggal').valueAsDate = new Date();
    itemsContainer.innerHTML = '';
    addItemRow();
    clearSignaturePad();
  }
});


// =========================================================================
// LANGKAH 5: VALIDASI FORM & HANDLER 3 TOMBOL AKSI
// =========================================================================

// Cegah reload halaman jika operator menekan tombol Enter di keyboard
transferForm.addEventListener('submit', (e) => {
  e.preventDefault();
});

// Langkah 5a. Validasi Input & Pengambilan Data Form
function getValidatedFormData() {
  if (!transferForm.reportValidity()) {
    return null;
  }

  const itemCards = itemsContainer.querySelectorAll('.item-card');
  const items = [];

  for (let card of itemCards) {
    const awal = parseFloat(card.querySelector('.inp-fm-awal').value);
    const akhir = parseFloat(card.querySelector('.inp-fm-akhir').value);
    if (akhir < awal) {
      alert('Error: Flowmeter Akhir tidak boleh lebih kecil dari Flowmeter Awal!');
      return null;
    }
    items.push({
      stockCode: card.querySelector('.inp-stock-code').value,
      itemName: card.querySelector('.inp-item-name').value,
      quantity: card.querySelector('.inp-qty').value,
      fmAwal: awal,
      fmAkhir: akhir,
      remark: card.querySelector('.inp-remark').value
    });
  }

  if (!hasOperatorSigned) {
    alert('Harap bubuhkan tanda tangan Operator pada kotak E-Sign terlebih dahulu!');
    return null;
  }

  return {
    id: Date.now(),
    synced: false,
    tanggal: document.getElementById('tanggal').value,
    shift: document.getElementById('shift').value,
    whsPengirim: document.getElementById('whs-pengirim').value,
    whsPenerima: document.getElementById('whs-penerima').value,
    operator: document.getElementById('nama-operator').value.trim(),
    operatorSign: getTrimmedSignatureDataURL(),
    items: items
  };
}

// Langkah 5b. Handler Tombol Kirim ke Database + Auto-Arsip PDF ke Drive
const BACKEND_URL = 'https://script.google.com/macros/s/AKfycbxirrPZ6XSehtYc8-NEUUZwFd1LDevtUhVb63oXSiNy9n30pxOafvmns3mrNGHG0EM_/exec';

document.getElementById('btn-send-db').addEventListener('click', async () => {
  const btn = document.getElementById('btn-send-db');
  const record = getValidatedFormData();
  if (!record) return;

  if (!BACKEND_URL || BACKEND_URL === 'TEMPEL_URL_EXEC_DI_SINI') {
    alert('BACKEND_URL belum diisi pada Langkah 5b.');
    return;
  }

  if (!navigator.onLine) {
    alert('Tidak ada koneksi internet. Unduh PDF/JPG sebagai backup lalu kirim saat online.');
    return;
  }

  const originalText = btn.textContent;
  btn.disabled = true;
  btn.textContent = '⏳ Menyiapkan PDF...';

  try {
    // Render PDF langsung di balik layar (TTD operator sudah tertanam di dalam PDF)
    const pdfFileName = buildOutputFileName(record, 'pdf');
    const pdfBase64 = await generatePdfBase64(record, pdfFileName);

    const payload = {
      id: record.id,
      tanggal: record.tanggal,
      shift: record.shift,
      whsPengirim: record.whsPengirim,
      whsPenerima: record.whsPenerima,
      operator: record.operator,
      items: record.items,
      pdfFileName: pdfFileName,
      pdfBase64: pdfBase64
    };

    btn.textContent = '⏳ Mengirim ke database...';

    const res = await fetch(BACKEND_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify(payload)
    });

    const result = await res.json();

    if (result.status === 'success') {
      alert('Data Terkirim ke database');
    } else if (result.status === 'duplicate') {
      alert('Data ini sudah pernah terkirim ke database sebelumnya.');
    } else {
      alert(`Gagal menyimpan: ${result.message || 'Unknown error'}`);
    }
  } catch (err) {
    alert('Gagal mengirim data atau membuat PDF. Cek koneksi lalu coba lagi.');
    console.error(err);
  } finally {
    btn.disabled = false;
    btn.textContent = originalText;
  }
});

// Langkah 5c. Handler Tombol Download PDF
document.getElementById('btn-download-pdf').addEventListener('click', () => {
  const record = getValidatedFormData();
  if (!record) return;
  generatePDF(record);
});

// Langkah 5d. Handler Tombol Download JPG
document.getElementById('btn-download-jpg').addEventListener('click', () => {
  const record = getValidatedFormData();
  if (!record) return;
  generateJPG(record);
});


// =========================================================================
// LANGKAH 6: FUNGSI BANTU FORMAT TANGGAL & ANGKA
// =========================================================================

// Langkah 6a. Konversi Tanggal YYYY-MM-DD ke dd/mm/yyyy
function formatIndoDate(dateStr) {
  if (!dateStr) return '';
  const [y, m, d] = dateStr.split('-');
  return `${d}/${m}/${y}`;
}

// Langkah 6b. Format Pemisah Ribuan Angka
function formatNumber(num) {
  if (num === '' || num === null || num === undefined) return '';
  return Number(num).toLocaleString('id-ID');
}


// =========================================================================
// LANGKAH 7: GENERATOR DOKUMEN CETAK LOG/09/F-016 (PDF & JPG)
// =========================================================================

// Langkah 7a. Pengisian Template Dokumen HTML (Selalu 6 Baris Tetap)
function populateDocumentTemplate(data) {
  document.getElementById('pdf-tanggal').textContent = formatIndoDate(data.tanggal);
  document.getElementById('pdf-shift').textContent = data.shift;
  document.getElementById('pdf-whs-pengirim').textContent = data.whsPengirim;
  document.getElementById('pdf-whs-penerima').textContent = data.whsPenerima;

  const opNameEl = document.getElementById('pdf-sign-operator-name');
  if (opNameEl) {
    opNameEl.textContent = data.operator ? `( ${data.operator} )` : '';
  }

  const signImg = document.getElementById('pdf-sign-operator-img');
  if (signImg) {
    signImg.src = data.operatorSign || '';
  }

  const tbody = document.getElementById('pdf-tbody');
  tbody.innerHTML = '';

  for (let i = 0; i < MAX_ROWS; i++) {
    const item = data.items[i];
    const tr = document.createElement('tr');
    tr.className = 'data-row';

    if (item) {
      tr.innerHTML = `
        <td class="text-center">${i + 1}.</td>
        <td class="text-center">${item.stockCode}</td>
        <td class="text-left">${item.itemName}</td>
        <td class="text-center">${formatNumber(item.quantity)}</td>
        <td class="text-center">${formatNumber(item.fmAwal)}</td>
        <td class="text-center">${formatNumber(item.fmAkhir)}</td>
        <td colspan="2" class="text-left">${item.remark || ''}</td>
      `;
    } else {
      tr.innerHTML = `
        <td class="text-center">${i + 1}.</td>
        <td></td>
        <td></td>
        <td></td>
        <td></td>
        <td></td>
        <td colspan="2"></td>
      `;
    }
    tbody.appendChild(tr);
  }
}

// Langkah 7b. Penamaan File Otomatis & Konfigurasi Kertas Letter Landscape
function buildOutputFileName(data, ext) {
  const sanitizeFile = (str) => (str || '').trim().replace(/[\/\\:*?"<>|]/g, '-');
  const tglFile = formatIndoDate(data.tanggal).replace(/\//g, '-');
  const pengirim = sanitizeFile(data.whsPengirim);
  const penerima = sanitizeFile(data.whsPenerima);
  return `Transfer Fuel _ ${tglFile} _ ${data.shift} _ ${pengirim} ke ${penerima}.${ext}`;
}

function getRenderOptions(fileName, quality = 0.98) {
  return {
    margin: 8,
    filename: fileName,
    image: { type: 'jpeg', quality: quality },
    html2canvas: { scale: 2, useCORS: true, scrollY: 0, scrollX: 0 },
    jsPDF: { unit: 'mm', format: 'letter', orientation: 'landscape' }
  };
}

// Langkah 7c. Ekspor ke File PDF
function generatePDF(data) {
  populateDocumentTemplate(data);
  const element = document.getElementById('pdf-document');
  const opt = getRenderOptions(buildOutputFileName(data, 'pdf'));
  html2pdf().set(opt).from(element).save();
}

// Langkah 7d. Ekspor ke File Gambar JPG
function generateJPG(data) {
  populateDocumentTemplate(data);
  const element = document.getElementById('pdf-document');
  const fileName = buildOutputFileName(data, 'jpg');
  const opt = getRenderOptions(fileName);

  html2pdf().set(opt).from(element).toCanvas().get('canvas').then((canvas) => {
    const link = document.createElement('a');
    link.download = fileName;
    link.href = canvas.toDataURL('image/jpeg', 0.98);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  });
}

// Langkah 7e. Render PDF sebagai Base64 Data URI untuk Diarsipkan ke Drive
async function generatePdfBase64(data, fileName) {
  populateDocumentTemplate(data);
  // Tunggu sebentar agar gambar TTD Base64 selesai tergambar di DOM sebelum dicapture
  await new Promise((resolve) => setTimeout(resolve, 100));

  const element = document.getElementById('pdf-document');
  const opt = getRenderOptions(fileName, 0.92);
  return await html2pdf().set(opt).from(element).outputPdf('datauristring');
}

// =========================================================================
// LANGKAH 8: MODUL HAPUS DATA KHUSUS PENGAWAS (DATA_TRANSFER + PDF DRIVE)
// =========================================================================
let supervisorSessionPass = ''; // Hanya di memori (hilang otomatis saat refresh/buka ulang)
let supervisorCacheList = [];

const btnOpenSupervisor = document.getElementById('btn-open-supervisor');
const supervisorAuthBox = document.getElementById('supervisor-auth-box');
const supervisorPassInput = document.getElementById('supervisor-password');
const btnUnlockSupervisor = document.getElementById('btn-unlock-supervisor');
const btnCancelAuth = document.getElementById('btn-cancel-auth');
const supervisorPanel = document.getElementById('supervisor-panel');
const supervisorSearchInput = document.getElementById('supervisor-search');
const btnSupervisorSearch = document.getElementById('btn-supervisor-search');
const btnSupervisorResetSearch = document.getElementById('btn-supervisor-reset-search');
const btnLockSupervisor = document.getElementById('btn-lock-supervisor');
const supervisorInfo = document.getElementById('supervisor-info');
const supervisorTxList = document.getElementById('supervisor-tx-list');

function syncSupervisorHeaderButton() {
  if (!btnOpenSupervisor) return;
  if (supervisorSessionPass) {
    btnOpenSupervisor.textContent = '🔓 Panel Terbuka';
    btnOpenSupervisor.classList.add('unlocked');
  } else {
    btnOpenSupervisor.textContent = '🔒 Hapus Data';
    btnOpenSupervisor.classList.remove('unlocked');
  }
}

// Langkah 8a. Buka Input Password & Tutup / Kunci Panel
if (btnOpenSupervisor) {
  btnOpenSupervisor.addEventListener('click', () => {
    if (supervisorSessionPass) {
      supervisorPanel.classList.remove('hidden');
      loadSupervisorTransactions();
      return;
    }
    supervisorAuthBox.classList.toggle('hidden');
    if (!supervisorAuthBox.classList.contains('hidden')) {
      supervisorPassInput.focus();
    }
  });
}

if (btnCancelAuth) {
  btnCancelAuth.addEventListener('click', () => {
    supervisorPassInput.value = '';
    supervisorAuthBox.classList.add('hidden');
  });
}

if (btnLockSupervisor) {
  btnLockSupervisor.addEventListener('click', lockSupervisorPanel);
}

function lockSupervisorPanel() {
  supervisorSessionPass = '';
  supervisorCacheList = [];
  if (supervisorPassInput) supervisorPassInput.value = '';
  if (supervisorSearchInput) supervisorSearchInput.value = '';
  if (supervisorInfo) supervisorInfo.textContent = '';
  if (supervisorTxList) supervisorTxList.innerHTML = '';
  if (supervisorAuthBox) supervisorAuthBox.classList.add('hidden');
  if (supervisorPanel) supervisorPanel.classList.add('hidden');
  syncSupervisorHeaderButton();
}

// Langkah 8b. Verifikasi Password, Pencarian & Muat Daftar Data
if (btnUnlockSupervisor) {
  btnUnlockSupervisor.addEventListener('click', unlockSupervisorPanel);
}

if (supervisorPassInput) {
  supervisorPassInput.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      unlockSupervisorPanel();
    }
  });
}

if (btnSupervisorSearch) {
  btnSupervisorSearch.addEventListener('click', () => loadSupervisorTransactions());
}

if (btnSupervisorResetSearch) {
  btnSupervisorResetSearch.addEventListener('click', () => {
    supervisorSearchInput.value = '';
    loadSupervisorTransactions();
  });
}

if (supervisorSearchInput) {
  supervisorSearchInput.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      loadSupervisorTransactions();
    }
  });
}

async function unlockSupervisorPanel() {
  const pass = supervisorPassInput.value;
  if (!pass) {
    alert('Masukkan password terlebih dahulu!');
    supervisorPassInput.focus();
    return;
  }

  if (!navigator.onLine) {
    alert('Tidak ada koneksi internet. Fitur hapus membutuhkan akses online.');
    return;
  }

  const origText = btnUnlockSupervisor.textContent;
  btnUnlockSupervisor.disabled = true;
  btnUnlockSupervisor.textContent = '⏳...';

  try {
    const ok = await loadSupervisorTransactions(pass);
    if (ok) {
      supervisorSessionPass = pass;
      supervisorPassInput.value = '';
      supervisorAuthBox.classList.add('hidden');
      supervisorPanel.classList.remove('hidden');
      syncSupervisorHeaderButton();
    }
  } finally {
    btnUnlockSupervisor.disabled = false;
    btnUnlockSupervisor.textContent = origText;
  }
}

async function loadSupervisorTransactions(overridePass) {
  const passToUse = overridePass !== undefined ? overridePass : supervisorSessionPass;
  if (!passToUse) return false;

  supervisorTxList.innerHTML = '<p class="supervisor-empty">⏳ Memuat data dari DATA_TRANSFER...</p>';

  try {
    const res = await fetch(BACKEND_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify({
        action: 'list_transactions',
        password: passToUse,
        search: supervisorSearchInput.value.trim()
      })
    });

    const result = await res.json();

    if (result.status === 'unauthorized') {
      supervisorTxList.innerHTML = '';
      if (supervisorInfo) supervisorInfo.textContent = '';
      alert(result.message || 'Password anda salah!');
      if (overridePass === undefined) lockSupervisorPanel();
      return false;
    }

    if (result.status !== 'success') {
      supervisorTxList.innerHTML = `<p class="supervisor-empty">Gagal memuat: ${escapeHtml(result.message || 'Unknown error')}</p>`;
      alert(result.message || 'Gagal memuat daftar data.');
      return false;
    }

    supervisorCacheList = result.transactions || [];
    updateSupervisorInfo(result, supervisorCacheList.length);
    renderSupervisorTransactions(supervisorCacheList);
    return true;
  } catch (err) {
    supervisorTxList.innerHTML = '<p class="supervisor-empty">Gagal terhubung ke server.</p>';
    alert('Gagal terhubung ke server. Periksa koneksi internet lalu coba lagi.');
    console.error(err);
    return false;
  }
}

function updateSupervisorInfo(result, shownCount) {
  if (!supervisorInfo) return;
  if (result.mode === 'search') {
    supervisorInfo.textContent = `Ditemukan ${result.totalMatched} transaksi untuk "${result.search}" (menampilkan ${shownCount}).`;
  } else {
    supervisorInfo.textContent = `Menampilkan ${shownCount} data terakhir yang terinput (dari total ${result.totalAll} transaksi).`;
  }
}

// Langkah 8c. Render Kartu Transaksi (Tampilkan FM Awal/Akhir & Anti-XSS)
function formatFmSummary(fmItems) {
  if (!Array.isArray(fmItems) || !fmItems.length) return '';
  if (fmItems.length === 1) {
    const it = fmItems[0];
    return `FM: ${formatNumber(it.awal)} → ${formatNumber(it.akhir)}`;
  }
  const listAwal = fmItems.map((it) => formatNumber(it.awal)).join(', ');
  return `FM Awal: ${listAwal}`;
}

function renderSupervisorTransactions(list) {
  if (!list.length) {
    supervisorTxList.innerHTML = '<p class="supervisor-empty">Tidak ada data transaksi ditemukan.</p>';
    return;
  }

  supervisorTxList.innerHTML = list.map((tx) => {
    const fmSummary = formatFmSummary(tx.fmItems);
    const fmLine = fmSummary ? `<br/>${escapeHtml(fmSummary)}` : '';
    const pdfLink = tx.pdfUrl
      ? ` • <a class="tx-pdf-link" href="${escapeHtml(tx.pdfUrl)}" target="_blank" rel="noopener noreferrer">Lihat PDF</a>`
      : '';
    return `
      <div class="tx-item">
        <div class="tx-meta">
          <strong>${escapeHtml(tx.tanggal)} (${escapeHtml(tx.shift)}) — ${escapeHtml(formatNumber(tx.totalQty))} L</strong><br/>
          ${escapeHtml(tx.whsPengirim)} → ${escapeHtml(tx.whsPenerima)} (${tx.rowCount} baris)${fmLine}<br/>
          Operator: ${escapeHtml(tx.operator)}${pdfLink}
        </div>
        <button type="button" class="btn-delete-tx" onclick="confirmDeleteTransaction('${escapeHtml(tx.id)}', this)">
          🗑️ Hapus
        </button>
      </div>
    `;
  }).join('');
}

// Langkah 8d. Konfirmasi & Eksekusi Hapus Data (Panel Tetap Terbuka Setelah Selesai)
window.confirmDeleteTransaction = async function (txId, btnEl) {
  if (!supervisorSessionPass) {
    alert('Akses menghapus data terkunci. Silahkan masukkan password / hubungi pengawas anda!.');
    lockSupervisorPanel();
    return;
  }

  const tx = supervisorCacheList.find((item) => String(item.id) === String(txId));
  let detail = `\n\nID Transaksi : ${txId}`;

  if (tx) {
    const fmItems = Array.isArray(tx.fmItems) ? tx.fmItems : [];
    const fmAwalText = fmItems.length
      ? fmItems.map((it) => (it.awal === '' ? '-' : formatNumber(it.awal))).join(', ')
      : '-';
    const fmAkhirText = fmItems.length
      ? fmItems.map((it) => (it.akhir === '' ? '-' : formatNumber(it.akhir))).join(', ')
      : '-';
    const rowInfo = tx.rowCount > 1 ? ` (${tx.rowCount} baris)` : '';

    detail =
      `\n\nTanggal : ${tx.tanggal} (${tx.shift})` +
      `\nAktifitas : ${tx.whsPengirim} ke ${tx.whsPenerima}` +
      `\nOperator : ${tx.operator}` +
      `\nFM Awal : ${fmAwalText}` +
      `\nFM Akhir : ${fmAkhirText}` +
      `\nTotal Qty : ${formatNumber(tx.totalQty)} L${rowInfo}`;
  }

  const yakin = confirm(`Apakah anda yakin akan menghapus data berikut?${detail}`);
  if (!yakin) return;

  if (!navigator.onLine) {
    alert('Tidak ada koneksi internet. Gagal menghapus data.');
    return;
  }

  const origText = btnEl.textContent;
  btnEl.disabled = true;
  btnEl.textContent = '⏳...';

  try {
    const res = await fetch(BACKEND_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify({
        action: 'delete_transaction',
        password: supervisorSessionPass,
        id: txId
      })
    });

    const result = await res.json();

    if (result.status === 'unauthorized') {
      alert(result.message || 'Password salah!');
      lockSupervisorPanel();
      return;
    }

    if (result.status === 'success') {
      alert('Data berhasil dihapus dari database');
      // Tetap terbuka tanpa minta password ulang; langsung refresh daftar data
      supervisorPanel.classList.remove('hidden');
      await loadSupervisorTransactions();
    } else {
      alert(`Gagal menghapus: ${result.message || 'Unknown error'}`);
      btnEl.disabled = false;
      btnEl.textContent = origText;
    }
  } catch (err) {
    alert('Gagal terhubung ke server saat menghapus data.');
    console.error(err);
    btnEl.disabled = false;
    btnEl.textContent = origText;
  }
};

function escapeHtml(str) {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}