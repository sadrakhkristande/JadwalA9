// ==========================================================================
// PORTAL AKADEMIK A9 - SATU FILE (script.js + tambahan-v2.js + desain v3 + tutorial per blok + tema klasik)
// Urutan: inti portal -> tampilan dasar & fitur kecil -> navigasi/panduan/laporan
//         -> CBT/progres/Drive -> jadwal/folder/progres admin -> OSCE/admin -> desain v3
// ==========================================================================

// ==========================================================================
// BAGIAN 1 - INTI PORTAL
// ==========================================================================
const allowedUsers = {
    "21105032610023": "ALICA MARATU SULHA", "21105032610047": "AYESHA LILIAN PUTRI",
    "21105032610049": "AYSAR HAMMAM IBRAHIM", "21105032610087": "FATHURAHMAN NUR AZIZ DENIRA",
    "21105032610089": "FATIKHATUNNISA ALYA FAHIRA", "21105032610125": "KEYSHA AURELL ANINDIKAZZAHRA",
    "21105032610149": "MUHAMMAD FIKRI HIDAYATULLOH", "21105032610171": "NATHANIA MENGDA JAMIPUTRI",
    "21105032610201": "RAFIDA HAMIDAH PUTRI", "21105032610227": "SADRAKH KRISTANDE GWIHARTO",
    "21105032610239": "SHERILLA AUDREY NASYWA", "21105032610191": "KAORI",
    "21105032610225": "KHAKIM"
};

let currentUser = null;
const INACTIVITY_LIMIT = 30 * 60 * 1000;

const SUPABASE_URL = "https://vqzklxbfrvmvcoeykias.supabase.co";
const SUPABASE_ANON_KEY = "sb_publishable_-NTQ0VL2xQmIYJ_ieREXkg_WUcU3L0t";

// URL Web App Google Apps Script milik kelompok.a9.2026@gmail.com (lihat drive-uploader.gs dan langkah pasang).
// Kalau masih kosong, unggahan memakai penyimpanan Supabase seperti sebelumnya.
const DRIVE_UPLOAD_URL = 'https://script.google.com/macros/s/AKfycbzPkmSZMPQsFq7zbkgLH1bDi6rWCTX5Mkr54v8--6NzFCHIpgQRntYHdZb1TUYxs5iA/exec';

const a9Sleep = ms => new Promise(r => setTimeout(r, ms));
function a9WithTimeout(p, ms) {
    return new Promise((res, rej) => {
        const t = setTimeout(() => rej(new Error('timeout')), ms);
        Promise.resolve(p).then(v => { clearTimeout(t); res(v); }, e => { clearTimeout(t); rej(e); });
    });
}
// Semua permintaan data ke Supabase dibatasi 15 detik (sebelumnya bisa menggantung selamanya).
// Permintaan baca (GET) yang gagal karena jaringan atau server sibuk diulang sekali. Unggah/unduh berkas tidak dibatasi.
function a9Fetch(input, init) {
    const url = typeof input === 'string' ? input : (input && input.url) || '';
    if (!/\/rest\/v1\//.test(url)) return fetch(input, init);
    const method = String((init && init.method) || (input && input.method) || 'GET').toUpperCase();
    const attempt = () => {
        const ac = new AbortController(), t = setTimeout(() => ac.abort(), 15000), sg = init && init.signal;
        if (sg) { if (sg.aborted) ac.abort(); else sg.addEventListener('abort', () => ac.abort()); }
        return fetch(input, Object.assign({}, init, { signal: ac.signal })).finally(() => clearTimeout(t));
    };
    if (method !== 'GET' && method !== 'HEAD') return attempt();
    return attempt().then(r => (r.status >= 502 && r.status <= 504) ? a9Sleep(800).then(attempt) : r, () => a9Sleep(800).then(attempt));
}

let supabaseClient = null;
try {
    if (window.supabase && typeof window.supabase.createClient === 'function') {
        supabaseClient = window.supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY, { global: { fetch: a9Fetch } });
    }
} catch (err) { console.error('Supabase error:', err); }

let dbData = {
    pengumuman: [], reminder: [], jadwalUpdates: [], tugas: [], laboratorium: [],
    skills_lab: [], tutorial: [], materi: [], jadwalCustom: [], soal: [], cbt_soal: [],
    maintenance: false, globalAnnouncement: '', adminCode: 'A9ACOR', theme: 'light'
};

// Bersihkan sisa sitasi seperti "[cite: 1]" dari teks yang ditampilkan
function cleanText(t) {
    return String(t == null ? '' : t).replace(/\s*\[cite:[^\]]*\]/g, '');
}

// ==========================================================================
// INISIALISASI & LOGIN
// ==========================================================================
let dbReady = Promise.resolve();

// Tema disimpan per perangkat (bukan global), supaya mahasiswa tidak menimpa pengaturan admin
const myTheme = () => { try { return localStorage.getItem('a9_theme'); } catch (e) { return null; } };

window.addEventListener('DOMContentLoaded', async () => {
    const loadP = fetchDatabaseFromCloud();   // data tersimpan tampil dulu, data terbaru menyusul
    dbReady = loadP;
    applyTheme(myTheme() || dbData.theme || 'light');
    loadP.then(() => applyTheme(myTheme() || dbData.theme || 'light'));

    const nimInput = document.getElementById('login-nim-input');
    const adminInput = document.getElementById('login-admin-code');
    if (nimInput) nimInput.addEventListener('keypress', e => { if (e.key === 'Enter') handleLogin(); });
    if (adminInput) adminInput.addEventListener('keypress', e => { if (e.key === 'Enter') handleLogin(); });

    const savedUser = sessionStorage.getItem('portal_current_user');
    const lastActive = sessionStorage.getItem('portal_last_active');
    if (savedUser && lastActive && (Date.now() - parseInt(lastActive) < INACTIVITY_LIMIT)) {
        try { currentUser = JSON.parse(savedUser); finishLogin(); } catch (e) { sessionStorage.clear(); }
    }
});

const CACHE_KEY = 'a9_cache_v1';

function applyKey(k, v) {
    if (typeof v === 'string') { try { v = JSON.parse(v); } catch (e) { console.error('JSON "' + k + '" rusak:', e); } }
    if (k === 'config') {
        v = v || {};
        dbData.maintenance = v.maintenance || false;
        dbData.theme = v.theme || 'light';
        dbData.globalAnnouncement = v.globalAnnouncement || '';
        dbData.adminCode = v.adminCode || dbData.adminCode || 'A9ACOR';
    } else if (k === 'jadwal') {
        dbData.jadwalCustom = Array.isArray(v) ? v : (v && Array.isArray(v.jadwal) ? v.jadwal : []);
    } else {
        dbData[k] = v || [];
    }
}

// Pita peringatan kecil kalau server lambat / tidak terjangkau (hilang sendiri saat tersambung lagi)
function a9NetBar(on) {
    let b = document.getElementById('a9-net-bar');
    if (!on) { if (b) b.remove(); return; }
    if (b || !document.body) return;
    b = document.createElement('div'); b.id = 'a9-net-bar'; b.setAttribute('role', 'status');
    b.style.cssText = 'position:fixed;left:50%;transform:translateX(-50%);top:calc(8px + env(safe-area-inset-top,0px));z-index:100002;max-width:calc(100% - 20px);padding:7px 14px;border-radius:999px;background:#92400e;color:#fff;font:600 12.5px/1.3 system-ui,sans-serif;box-shadow:0 4px 16px rgba(0,0,0,.3);text-align:center;';
    b.textContent = '\u26a0\ufe0f Koneksi ke server lambat. Menampilkan data tersimpan, mencoba lagi otomatis\u2026';
    document.body.appendChild(b);
}

const A9_KEYS = ['pengumuman', 'reminder', 'jadwalUpdates', 'tugas', 'laboratorium', 'skills_lab', 'tutorial', 'materi', 'jadwal', 'soal', 'config', 'cbt_soal'];
// Ambil semua data sekaligus dalam SATU permintaan (dulu 12 permintaan terpisah). true = berhasil.
async function pullServer() {
    if (!supabaseClient) return false;
    let res;
    try { res = await a9WithTimeout(supabaseClient.from('portal_db').select('key,value').in('key', A9_KEYS), 9000); } catch (e) { return false; }
    if (!res || res.error || !Array.isArray(res.data)) return false;
    let cache = {}; try { cache = JSON.parse(localStorage.getItem(CACHE_KEY) || '{}') || {}; } catch (e) { }
    res.data.forEach(r => {
        if (!r || !r.key || !r.value) return;
        applyKey(r.key, r.value);
        if (r.key === 'config') {
            let v = r.value; if (typeof v === 'string') { try { v = JSON.parse(v); } catch (e) { v = {}; } }
            cache.config = { maintenance: v.maintenance, theme: v.theme, globalAnnouncement: v.globalAnnouncement };
        } else cache[r.key] = r.value;
    });
    try { localStorage.setItem(CACHE_KEY, JSON.stringify(cache)); } catch (e) { }
    return true;
}
function ensureDefaults() {
    if (!Array.isArray(dbData.soal) || dbData.soal.length === 0) {
        dbData.soal = [{ id: 1, category: "anatomi", question: "Sebutkan tulang selangka?", answer: "Clavicula", explanation: "Tulang penghubung sternum dan scapula." }];
    }
    if (!Array.isArray(dbData.cbt_soal)) dbData.cbt_soal = [];
}
let a9RetryTimer = 0;
function a9RetryPull(delays) {   // dicoba lagi di latar belakang, tanpa membuat pengguna menunggu
    clearTimeout(a9RetryTimer);
    const d = delays.shift(); if (d == null) return;
    a9RetryTimer = setTimeout(async () => {
        let ok = false; try { ok = await pullServer(); } catch (e) { }
        if (ok) { a9NetBar(false); ensureDefaults(); try { applyTheme(myTheme() || dbData.theme || 'light'); } catch (e) { } renderAll(); }
        else a9RetryPull(delays);
    }, d);
}
window.addEventListener('online', () => a9RetryPull([200]));

async function fetchDatabaseFromCloud() {
    // 1) Tampilkan data tersimpan lebih dulu supaya portal terasa instan
    try {
        const c = JSON.parse(localStorage.getItem(CACHE_KEY) || 'null');
        if (c) { Object.keys(c).forEach(k => applyKey(k, c[k])); renderAll(); }
    } catch (e) { }
    // 2) Ambil data terbaru (maksimal 9 detik). Kalau gagal, pakai data tersimpan dan coba lagi diam-diam.
    let ok = false;
    try { ok = await pullServer(); } catch (err) { console.error("Gagal memuat Supabase:", err); }
    if (!ok && supabaseClient) { a9NetBar(true); a9RetryPull([3000, 8000, 20000, 45000]); } else a9NetBar(false);
    ensureDefaults();
    renderAll();
}

// Mengembalikan true bila tersimpan, false bila gagal (dan memberi tahu pengguna)
async function saveCategoryData(categoryKey) {
    renderAll();
    if (!supabaseClient) { alert('Server belum terhubung. Perubahan belum tersimpan.'); return false; }
    try {
        let payload = dbData[categoryKey];
        if (categoryKey === 'config') {
            payload = { maintenance: dbData.maintenance, theme: dbData.theme, globalAnnouncement: dbData.globalAnnouncement, adminCode: dbData.adminCode };
        } else if (categoryKey === 'jadwal') {
            payload = dbData.jadwalCustom;
        }
        // upsert: baris dibuat otomatis kalau belum ada
        const { error } = await supabaseClient.from('portal_db').upsert({ key: categoryKey, value: payload }, { onConflict: 'key' });
        if (error) throw error;
        // Cek ulang: pastikan server benar-benar menyimpan (izin tabel yang salah kadang tidak memberi error)
        if (Array.isArray(payload)) {
            const chk = await supabaseClient.from('portal_db').select('value').eq('key', categoryKey).maybeSingle();
            let sv = chk && chk.data && chk.data.value;
            if (typeof sv === 'string') { try { sv = JSON.parse(sv); } catch (e) { sv = null; } }
            if (!chk.error && Array.isArray(sv) && sv.length !== payload.length) {
                alert('Server tidak menerima perubahan (data di server masih ' + sv.length + ' item, seharusnya ' + payload.length + '). Cek izin (policy) tabel portal_db di Supabase.');
                return false;
            }
        }
        // Samakan cache lokal supaya data lama tidak muncul lagi saat server lambat
        try {
            const c = JSON.parse(localStorage.getItem(CACHE_KEY) || '{}') || {};
            if (categoryKey === 'config') c.config = { maintenance: payload.maintenance, theme: payload.theme, globalAnnouncement: payload.globalAnnouncement };
            else c[categoryKey] = payload;
            localStorage.setItem(CACHE_KEY, JSON.stringify(c));
        } catch (e) { }
        return true;
    } catch (err) {
        console.error(`Gagal simpan ${categoryKey}:`, err);
        alert('Gagal menyimpan ke server. Cek koneksi lalu coba lagi.');
        return false;
    }
}

// ==========================================================================
// UTILITAS: dialog, status sibuk, tanggal, pengumuman otomatis, unggah file
// ==========================================================================
function askDialog(title, fields, okText) {
    return new Promise(resolve => {
        const h = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
        const ov = document.createElement('div'); ov.className = 'fd-ov';
        const lists = [];
        const body = fields.map(f => {
            if (f.type === 'note') return `<p class="hint">${h(f.text)}</p>`;
            if (f.type === 'select') return `<div class="form-group"><label>${h(f.label)}</label><select class="modern-input" data-k="${f.id}">${f.options.map(o => `<option value="${h(o.v)}"${o.v === f.value ? ' selected' : ''}>${h(o.t)}</option>`).join('')}</select></div>`;
            if (f.type === 'textarea') return `<div class="form-group"><label>${h(f.label)}</label><textarea class="modern-input" data-k="${f.id}" style="height:120px;" placeholder="${h(f.placeholder || '')}">${h(f.value || '')}</textarea></div>`;
            const lid = f.list && f.list.length ? 'dl-' + f.id : '';
            if (lid) lists.push(`<datalist id="${lid}">${f.list.map(o => `<option value="${h(o)}">`).join('')}</datalist>`);
            return `<div class="form-group"><label>${h(f.label)}</label><input class="modern-input" data-k="${f.id}" type="${f.type || 'text'}"${f.multiple ? ' multiple' : ''}${f.type === 'file' ? '' : ` value="${h(f.value || '')}"`} placeholder="${h(f.placeholder || '')}"${lid ? ` list="${lid}"` : ''}></div>`;
        }).join('');
        ov.innerHTML = `<div class="fd-modal" role="dialog" aria-modal="true" aria-label="${h(title)}"><h3>${h(title)}</h3>${body}${lists.join('')}` +
            `<div class="fd-modal-acts"><button type="button" class="btn btn-outline" data-x>Batal</button><button type="button" class="btn btn-primary" data-ok>${h(okText || 'Simpan')}</button></div></div>`;
        const collect = () => { const o = {}; ov.querySelectorAll('[data-k]').forEach(el => { o[el.dataset.k] = el.type === 'file' ? (el.multiple ? Array.from(el.files) : (el.files[0] || null)) : el.value; }); return o; };
        const close = v => { document.removeEventListener('keydown', onKey, true); ov.remove(); resolve(v); };
        const onKey = e => {
            if (e.key === 'Escape') { e.stopPropagation(); close(null); }
            else if (e.key === 'Enter' && e.target.tagName !== 'TEXTAREA' && ov.contains(e.target)) { e.preventDefault(); close(collect()); }
        };
        ov.addEventListener('click', e => { if (e.target === ov || e.target.closest('[data-x]')) close(null); else if (e.target.closest('[data-ok]')) close(collect()); });
        document.addEventListener('keydown', onKey, true);
        document.body.appendChild(ov);
        const first = ov.querySelector('[data-k]'); if (first) { first.focus(); if (first.select && first.type !== 'file') first.select(); }
    });
}

// Pesan "sedang bekerja" yang tetap tampil sampai fungsi pengembaliannya dipanggil
function busy(msg) {
    const wrap = document.getElementById('toast-wrap') || document.body;
    const t = document.createElement('div'); t.className = 'toast'; t.textContent = msg; wrap.appendChild(t);
    return () => t.remove();
}

// Panggil Supabase Edge Function dan tampilkan alasan gagal yang sebenarnya (bukan hanya "non-2xx")
async function invokeEdge(name, body) {
    if (!supabaseClient) throw new Error('Server belum terhubung.');
    const { data, error } = await supabaseClient.functions.invoke(name, { body });
    if (!error) {
        if (data && typeof data === 'object' && data.error) throw new Error(typeof data.error === 'string' ? data.error : JSON.stringify(data.error));
        return data;
    }
    let status = 0, detail = '';
    try {
        const res = error.context;
        if (res && typeof res.status === 'number') {
            status = res.status;
            const txt = await res.text();
            try { const j = JSON.parse(txt); detail = j.error || j.message || j.msg || txt; } catch (e) { detail = txt; }
            if (typeof detail !== 'string') detail = JSON.stringify(detail);
        }
    } catch (e) { }
    let hint = '';
    if (status === 404) hint = ' \u2014 fungsi "' + name + '" belum di-deploy atau namanya berbeda';
    else if (status === 401 || /jwt/i.test(detail)) hint = ' \u2014 matikan "Verify JWT" pada fungsi "' + name + '" (portal memakai kunci sb_publishable)';
    else if (!status) hint = ' \u2014 permintaan tidak sampai ke fungsi: cek nama fungsi, deploy, dan CORS';
    const e2 = new Error('[' + name + (status ? ' ' + status : '') + '] ' + String(detail || error.message || 'gagal').slice(0, 300) + hint);
    e2.status = status; throw e2;
}

const isoLocal = d => d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
function tglIndo(iso) {
    const m = String(iso || '').match(/^(\d{4})-(\d{2})-(\d{2})/); if (!m) return String(iso || '');
    return new Date(+m[1], +m[2] - 1, +m[3]).toLocaleDateString('id-ID', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
}

// Setiap pembaruan penting otomatis masuk ke Pengumuman (hanya admin yang memicu).
// opt: { until:'YYYY-MM-DD' | days, key, merge(n) }. Dengan "key", beberapa pembaruan sejenis dalam 30 menit digabung.
function postUpdate(kind, judul, isi, opt) {
    opt = opt || {};
    if (!currentUser || currentUser.role !== 'admin') return Promise.resolve(false);
    const now = Date.now();
    let until = opt.until;
    if (!until) { const d = new Date(); d.setDate(d.getDate() + (opt.days || 7)); until = isoLocal(d); }
    if (!Array.isArray(dbData.pengumuman)) dbData.pengumuman = [];
    if (opt.key) {
        const ex = dbData.pengumuman.find(p => p.auto && p.key === opt.key && now - (p.ts || 0) < 30 * 60000);
        if (ex) {
            ex.n = (ex.n || 1) + 1; if (opt.merge) ex.isi = opt.merge(ex.n);
            ex.ts = now; ex.tgl = new Date(now).toISOString(); ex.deadline = until;
            if (opt.go) ex.go = opt.go;
            if (opt.chk) { if (ex.chk && ex.chk.c && ex.chk.c === opt.chk.c) ex.chk.ids = (ex.chk.ids || []).concat(opt.chk.ids || []); else ex.chk = opt.chk; }
            return saveCategoryData('pengumuman');
        }
    }
    dbData.pengumuman.unshift({ id: now, kind: kind || 'info', auto: true, key: opt.key || null, n: 1, ts: now, tgl: new Date(now).toISOString(), judul, isi, deadline: until, go: opt.go || null, chk: opt.chk || null });
    return saveCategoryData('pengumuman');
}

// Unggah ke Google Drive kelompok (lewat Apps Script). Mengembalikan tautan file, atau null bila gagal.
const DRIVE_SMALL = 20 * 1024 * 1024;   // sampai sini: dikirim sekali lewat Apps Script
const DRIVE_FALLBACK = 30 * 1024 * 1024; // batas cara biasa bila Apps Script masih versi lama (base64 menambah ~33%)
const DRIVE_MAX = 200 * 1024 * 1024;    // di atas DRIVE_SMALL: dikirim per potongan langsung ke Google Drive
async function uploadToDrive(file, path) {
    if (file.size > DRIVE_MAX) { alert('File ' + file.name + ' lebih dari 200 MB. Unggah manual ke Drive lalu tempel tautannya.'); return null; }
    if (!file.size) { alert('File ' + file.name + ' kosong (0 KB), jadi tidak bisa diunggah. Pilih ulang berkasnya.'); return null; }
    let key = '';
    try { key = localStorage.getItem('a9_drive_key') || ''; } catch (e) { }
    if (!key) {
        const r = await askDialog('Kunci unggah ke Drive', [
            { type: 'note', text: 'Masukkan kunci unggah (UPLOAD_KEY) yang kamu atur di Apps Script. Cukup sekali di perangkat ini.' },
            { id: 'k', label: 'Kunci unggah', type: 'password' }], 'Simpan');
        if (!r || !r.k.trim()) return null;
        key = r.k.trim();
        try { localStorage.setItem('a9_drive_key', key); } catch (e) { }
    }
    if (file.size > DRIVE_SMALL) return await uploadDriveBesar(file, path, key);
    return await uploadDriveKecil(file, path, key);
}

// Kirim sekali lewat Apps Script (dipakai untuk file kecil, dan sebagai cadangan bila Apps Script masih versi lama)
async function uploadDriveKecil(file, path, key) {
    const done = busy('Mengunggah ' + file.name + ' ke Drive...');
    try {
        const data = await new Promise((res, rej) => { const fr = new FileReader(); fr.onload = () => res(String(fr.result).split(',')[1]); fr.onerror = rej; fr.readAsDataURL(file); });
        const r = await fetch(DRIVE_UPLOAD_URL, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify({ key, name: file.name, mime: file.type, path, data }) });
        const j = await r.json();
        if (!j.ok) { if (/kunci/i.test(j.error || '')) { try { localStorage.removeItem('a9_drive_key'); } catch (e) { } } throw new Error(j.error || 'tidak diketahui'); }
        return j.url;
    } catch (e) {
        console.error(e); alert('Unggah ke Drive gagal: ' + (e.message || e)); return null;
    } finally { done(); }
}

// File besar (20-200 MB): Apps Script hanya menyiapkan sesi unggah, lalu browser mengirim file per potongan langsung ke Google
// Minta ID berkas lebih dulu ke Google, supaya ID tetap diketahui walau jawaban akhir unggahan tidak terbaca browser
async function buatIdDrive(token) {
    try {
        const r = await fetch('https://www.googleapis.com/drive/v3/files/generateIds?count=1&space=drive', { headers: { Authorization: 'Bearer ' + token } });
        const j = await r.json();
        return (j && j.ids && j.ids[0]) || null;
    } catch (e) { return null; }
}
function bukaSesiDrive(token, folderId, name, mime, size, id) {
    return new Promise((resolve, reject) => {
        const x = new XMLHttpRequest();
        x.open('POST', 'https://www.googleapis.com/upload/drive/v3/files?uploadType=resumable&supportsAllDrives=true');
        x.setRequestHeader('Authorization', 'Bearer ' + token);
        x.setRequestHeader('Content-Type', 'application/json; charset=UTF-8');
        x.setRequestHeader('X-Upload-Content-Type', mime);
        x.setRequestHeader('X-Upload-Content-Length', String(size));
        x.onload = () => {
            const loc = x.getResponseHeader('Location');
            if (x.status === 200 && loc) resolve(loc);
            else reject(new Error('Google menolak membuat sesi unggah (' + x.status + '): ' + String(x.responseText || '').slice(0, 160)));
        };
        x.onerror = () => reject(new Error('Tidak bisa menghubungi Google Drive (jaringan putus atau diblokir)'));
        x.send(JSON.stringify(id ? { id, name, mimeType: mime, parents: [folderId] } : { name, mimeType: mime, parents: [folderId] }));
    });
}
function putChunk(url, blob, start, end, total, isLast) {
    return new Promise((resolve, reject) => {
        let tries = 0;
        const retry = why => { if (++tries >= 4) reject(new Error('Gagal mengirim potongan file (' + why + ')')); else setTimeout(go, 1500 * tries); };
        function go() {
            const x = new XMLHttpRequest();
            x.open('PUT', url);
            x.setRequestHeader('Content-Range', 'bytes ' + start + '-' + end + '/' + total);
            x.onload = () => {
                if (x.status === 308) return resolve(null);                       // potongan diterima, lanjut
                if (x.status >= 200 && x.status < 300) { let j = null; try { j = JSON.parse(x.responseText); } catch (e) { } return resolve(j); }
                retry('HTTP ' + x.status + ' ' + String(x.responseText || '').slice(0, 120));
            };
            // Potongan terakhir: kalau jawabannya tidak terbaca (sering di Safari), file biasanya sudah masuk. Jangan dikirim ulang, cukup diverifikasi.
            x.onerror = () => { if (isLast) resolve({ takPasti: true }); else retry('jaringan putus atau diblokir'); };
            x.send(blob);
        }
        go();
    });
}
// Tanya Apps Script lewat jalur POST yang sama dengan unggahan: versi apa yang benar-benar aktif?
async function cekServerDrive(key) {
    try {
        const r = await fetch(DRIVE_UPLOAD_URL, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify({ key, action: 'ping' }) });
        const t = await r.text(); let j = null; try { j = JSON.parse(t); } catch (e) { }
        if (!j) return { ok: false, aksi: [], teks: 'balasan bukan JSON (HTTP ' + r.status + '): ' + t.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 140) };
        if (j.ok && j.versi) return { ok: true, versi: j.versi, aksi: j.aksi || [], teks: 'versi ' + j.versi };
        return { ok: false, aksi: [], teks: 'ping ditolak: ' + (j.error || 'tidak diketahui') };
    } catch (e) { return { ok: false, aksi: [], teks: 'tidak bisa menghubungi Apps Script (' + (e.message || e) + ')' }; }
}
async function uploadDriveBesar(file, path, key) {
    const wrap = document.getElementById('toast-wrap') || document.body;
    const tt = document.createElement('div'); tt.className = 'toast'; wrap.appendChild(tt);
    const say = p => { tt.textContent = 'Mengunggah ' + file.name + ' ke Drive... ' + p + '%'; };
    say(0);
    const call = async payload => {
        const r = await fetch(DRIVE_UPLOAD_URL, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify(Object.assign({ key }, payload)) });
        const j = await r.json();
        if (!j.ok) { if (/kunci/i.test(j.error || '')) { try { localStorage.removeItem('a9_drive_key'); } catch (e) { } } throw new Error(j.error || 'tidak diketahui'); }
        return j;
    };
    let langkah = 'menyiapkan unggahan';
    try {
        const mime = file.type || 'application/octet-stream';
        langkah = 'menghubungi Apps Script (mulaiUnggah)';
        const s0 = await call({ action: 'mulaiUnggah', name: file.name, mime, size: file.size, path });
        langkah = 'meminta ID berkas ke Google';
        const preId = await buatIdDrive(s0.token);
        langkah = 'membuka sesi unggah di Google Drive';
        const sesi = await bukaSesiDrive(s0.token, s0.folderId, file.name, mime, file.size, preId);
        const CH = 8 * 1024 * 1024;                       // kelipatan 256 KB, syarat Google
        let off = 0, last = null;
        while (off < file.size) {
            const end = Math.min(off + CH, file.size);
            langkah = 'mengirim potongan ' + (Math.floor(off / CH) + 1) + ' dari ' + Math.ceil(file.size / CH);
            last = await putChunk(sesi, file.slice(off, end), off, end - 1, file.size, end >= file.size);
            off = end; say(Math.floor(off * 100 / file.size));
        }
        langkah = 'memverifikasi file di Apps Script (selesaiUnggah)';
        tt.textContent = 'Menyelesaikan ' + file.name + '...';
        const id = (last && last.id) || preId;
        const lokasi = 'Portal A9/' + (path || 'Umum');
        if (!id) throw new Error('Google tidak mengembalikan ID berkas. File mungkin sudah masuk ke folder "' + lokasi + '" di Drive. Cek di sana, lalu salin tautannya dan tempel manual.');
        // Verifikasi lewat Apps Script (sekaligus mengatur berbagi). Diulang beberapa kali karena Drive butuh beberapa detik.
        let s1 = null;
        for (let i = 0; i < 6 && !s1; i++) {
            try { s1 = await call({ action: 'selesaiUnggah', id }); }
            catch (e) { if (!/tidak ditemukan/i.test(String(e.message || e))) throw e; await new Promise(r => setTimeout(r, 2000)); }
        }
        if (!s1) throw new Error('Pengiriman selesai, tapi file belum terlihat di Drive' + (last && last.takPasti ? ' (jawaban potongan terakhir tidak terbaca browser, kemungkinan unggahan tidak selesai)' : '') + '. Cek folder "' + lokasi + '". Kalau file sudah ada, salin tautannya dan tempel manual.');
        return s1.url;
    } catch (e) {
        console.error(e);
        const msg = String(e.message || e);
        // "Data file kosong" / "aksi tidak dikenal" = Apps Script yang aktif masih versi lama (belum mengenal mulaiUnggah)
        const lama = /data file kosong|aksi.*tidak dikenal|unknown action/i.test(msg);
        if (lama && file.size <= DRIVE_FALLBACK) {
            tt.textContent = 'Apps Script masih versi lama, mencoba cara biasa untuk ' + file.name + '...';
            const u = await uploadDriveKecil(file, path, key);
            if (u) return u;
            return null;
        }
        tt.textContent = 'Memeriksa Apps Script...';
        const dg = await cekServerDrive(key);
        const versiLama = lama || (!dg.ok && /data file kosong|tidak dikenal/i.test(dg.teks));
        let saran;
        if (versiLama) saran = 'Web App di DRIVE_UPLOAD_URL belum menjalankan versi 8.\n1. Buka proyek Apps Script yang PERSIS memiliki URL itu.\n2. Tempel code.gs versi 8 lalu Simpan.\n3. Deploy > Kelola deployment > pensil > Versi baru > Deploy.\n4. Buka URL /exec di browser, harus muncul versi 8.';
        else if (/menolak membuat sesi/i.test(msg)) saran = 'Apps Script sudah benar, tapi Google menolak token. Pastikan appsscript.json memuat scope https://www.googleapis.com/auth/drive, jalankan fungsi otorisasi, lalu deploy Versi baru.';
        else if (/Tidak bisa menghubungi Google Drive|jaringan putus|potongan file/i.test(msg)) saran = 'Koneksi langsung ke googleapis.com terputus atau diblokir. Coba Chrome, matikan pemblokir iklan atau VPN, atau pakai jaringan lain.';
        else if (/belum terlihat di Drive|tidak ditemukan/i.test(msg)) saran = 'Google tidak mengonfirmasi bahwa unggahan selesai, jadi file belum masuk. Cek folder Portal A9 di Drive; kalau tidak ada, ulangi unggahan.';
        else saran = 'Kirim seluruh teks pesan ini ke pengembang.';
        alert('Unggah file besar ke Drive gagal.\n\nLangkah: ' + langkah + '\nPesan: ' + msg + '\nApps Script: ' + dg.teks + '\n\n' + saran + '\n\nSementara itu, unggah manual ke Drive lalu tempel tautannya.');
        return null;
    } finally { tt.remove(); }
}

// Satu pintu unggah: Drive bila sudah diatur, selain itu Supabase Storage
async function uploadFileObj(file, path) {
    if (!file) return null;
    if (DRIVE_UPLOAD_URL) return await uploadToDrive(file, path || 'Umum');
    if (file.size > 50 * 1024 * 1024) { alert('File melebihi 50 MB. Gunakan link Google Drive.'); return null; }
    if (!supabaseClient) { alert('Server belum terhubung.'); return null; }
    const done = busy('Mengunggah ' + file.name + '...');
    try {
        // Hanya huruf, angka, titik, minus, dan garis bawah (Supabase menolak karakter lain)
        const filePath = `uploads/${Date.now()}_${file.name.replace(/[^\w.\-]+/g, '_')}`;
        const { error } = await supabaseClient.storage.from('portal-files').upload(filePath, file);
        if (error) throw error;
        return supabaseClient.storage.from('portal-files').getPublicUrl(filePath).data.publicUrl;
    } catch (err) { console.error(err); alert('Upload gagal. Coba lagi atau pakai link Google Drive.'); return null; }
    finally { done(); }
}

async function uploadFileToSupabaseStorage(fileInputId, path) {
    const input = document.getElementById(fileInputId);
    if (!input || !input.files || input.files.length === 0) return null;
    return await uploadFileObj(input.files[0], path);
}

// ===== Hapus berkas dari penyimpanannya (Google Drive via Apps Script, atau Supabase Storage) =====
function driveIdOf(u) {
    const m = String(u || '').match(/drive\.google\.com\/file\/d\/([\w-]+)/) || String(u || '').match(/drive\.google\.com\/(?:open|uc)\?(?:[^#]*&)?id=([\w-]+)/);
    return m ? m[1] : null;
}
const linkInUse = url => ['tugas', 'materi', 'laboratorium', 'skills_lab', 'tutorial'].some(k => (dbData[k] || []).some(it => it && it.link === url));

async function deleteStoredFile(url) {
    url = String(url || '');
    const id = driveIdOf(url);
    if (id) {
        if (!DRIVE_UPLOAD_URL) return { ok: false, why: 'DRIVE_UPLOAD_URL belum diisi' };
        let key = ''; try { key = localStorage.getItem('a9_drive_key') || ''; } catch (e) { }
        if (!key) {
            const r = await askDialog('Kunci unggah ke Drive', [
                { type: 'note', text: 'Masukkan UPLOAD_KEY dari Apps Script untuk menghapus berkas di Drive. Cukup sekali di perangkat ini.' },
                { id: 'k', label: 'Kunci unggah', type: 'password' }], 'Simpan');
            if (!r || !r.k.trim()) return { ok: false, why: 'kunci tidak diisi' };
            key = r.k.trim(); try { localStorage.setItem('a9_drive_key', key); } catch (e) { }
        }
        try {
            const r = await fetch(DRIVE_UPLOAD_URL, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify({ key, action: 'delete', id }) });
            const j = await r.json();
            if (!j.ok) { if (/kunci/i.test(j.error || '')) { try { localStorage.removeItem('a9_drive_key'); } catch (e) { } } return { ok: false, why: j.error || 'gagal' }; }
            return { ok: true };
        } catch (e) { return { ok: false, why: e.message || 'koneksi gagal' }; }
    }
    const m = url.match(/\/storage\/v1\/object\/public\/portal-files\/([^?#]+)/);
    if (m && supabaseClient) {
        const { error } = await supabaseClient.storage.from('portal-files').remove([decodeURIComponent(m[1])]);
        return error ? { ok: false, why: error.message } : { ok: true };
    }
    return { ok: true, skipped: true };   // tautan luar (YouTube, folder, dll.) tidak dihapus
}

// Mengembalikan kalimat tambahan untuk notifikasi. Tidak menghapus bila berkas masih dipakai data lain.
async function purgeFileOf(it) {
    const url = it && typeof it === 'object' ? it.link : '';
    if (!url || url === '#' || linkInUse(url)) return '';
    const done = busy('Menghapus berkas...');
    try {
        const r = await deleteStoredFile(url);
        return r.ok ? (r.skipped ? '' : ' Berkasnya ikut terhapus.') : ' Data terhapus, tapi berkas belum terhapus dari penyimpanan (' + r.why + ').';
    } finally { done(); }
}

window.handleLogin = async function () {
    // Tunggu data terbaru (maintenance, kode admin) sebentar, tapi jangan membuat pengguna menunggu lama
    try { await Promise.race([dbReady, new Promise(r => setTimeout(r, 1500))]); } catch (e) { }
    try {
        const role = document.getElementById('login-role').value;
        if (role === 'admin') {
            const code = document.getElementById('login-admin-code').value.trim();
            if (code === (dbData.adminCode || 'A9ACOR')) {
                currentUser = { role: 'admin', name: 'Admin Utama' };
                finishLogin();
            } else { alert('Kode Admin Salah!'); }
        } else {
            if (dbData.maintenance) { alert('\u26a0\ufe0f PORTAL SEDANG MAINTENANCE.'); return; }
            const nim = document.getElementById('login-nim-input').value.trim();
            if (allowedUsers[nim]) {
                currentUser = { role: 'guest', name: allowedUsers[nim], nim: nim };
                finishLogin();
            } else { alert('Nomor Identitas tidak terdaftar!'); }
        }
    } catch (error) { alert("Error sistem login: " + error.message); }
};

function finishLogin() {
    sessionStorage.setItem('portal_current_user', JSON.stringify(currentUser));
    sessionStorage.setItem('portal_last_active', Date.now().toString());

    document.getElementById('login-page').style.display = 'none';
    document.getElementById('main-app').style.display = 'block';
    document.getElementById('user-info').innerText = `${currentUser.name} (${currentUser.role === 'admin' ? 'Admin' : 'Mahasiswa'})`;

    if (currentUser.role === 'admin') {
        document.querySelectorAll('.admin-only').forEach(el => el.style.display = 'inline-block');
        document.querySelectorAll('.admin-form-box').forEach(el => el.style.display = 'block');
    } else {
        document.querySelectorAll('.admin-only').forEach(el => el.style.display = 'none');
        document.querySelectorAll('.admin-form-box').forEach(el => el.style.display = 'none');
    }
    renderAll();
    setupInactivityTracker();
    startClock();
}

window.handleLogout = function () { sessionStorage.clear(); location.reload(); };

let inactivityReady = false, sessionEnding = false;
function setupInactivityTracker() {
    if (inactivityReady) return;
    inactivityReady = true;
    // Menulis ke sessionStorage di setiap gerakan mouse/ketukan membuat mengetik tersendat,
    // jadi cukup catat paling sering sekali per 15 detik.
    let lastWrite = 0;
    const update = () => {
        if (!currentUser) return;
        const n = Date.now();
        if (n - lastWrite < 15000) return;
        lastWrite = n;
        sessionStorage.setItem('portal_last_active', n.toString());
    };
    ['mousemove', 'keydown', 'click', 'touchstart', 'scroll'].forEach(ev => window.addEventListener(ev, update, { passive: true }));
    setInterval(() => {
        const lastActive = sessionStorage.getItem('portal_last_active');
        if (currentUser && !sessionEnding && lastActive && (Date.now() - parseInt(lastActive) > INACTIVITY_LIMIT)) {
            sessionEnding = true;
            alert('Sesi berakhir karena tidak ada aktivitas.');
            setTimeout(handleLogout, 1500);   // beri waktu pesan terbaca sebelum halaman dimuat ulang
        }
    }, 60000);
}

let clockOn = false;
function startClock() {
    if (clockOn) return;
    clockOn = true;
    const tickClock = () => {
        const el = document.getElementById('wib-clock');
        if (el) el.innerText = `${new Date().toLocaleDateString('id-ID', { timeZone: 'Asia/Jakarta', hour: '2-digit', minute: '2-digit', weekday: 'short', day: 'numeric', month: 'short' })}`;
    };
    tickClock();
    setInterval(tickClock, 15000);
}

// ==========================================================================
// PENGATURAN CBT (dipakai oleh modul CBT di bagian bawah)
// ==========================================================================
let cbtTimeInSeconds = 0, cbtStarted = false;
let cbtMode = 'practice';
let EXAM_DURATION = 100 * 60; // bawaan 100 menit; diubah tiap sesi sesuai jumlah soal (1 menit per soal), lihat Bagian 20B

function cbtFormatTime(total) {
    if (total < 0) total = 0;
    const h = String(Math.floor(total / 3600)).padStart(2, '0');
    const m = String(Math.floor((total % 3600) / 60)).padStart(2, '0');
    const s = String(total % 60).padStart(2, '0');
    return `${h}:${m}:${s}`;
}

// ==========================================================================
// FUNGSI UI, TAB, & FITUR HAPUS (ADMIN)
// ==========================================================================
window.switchTab = function (tab, btn) {
    document.querySelectorAll('.tab-content').forEach(el => el.style.display = 'none');
    document.querySelectorAll('.nav-pill').forEach(el => el.classList.remove('active'));
    const target = document.getElementById(`tab-${tab}`);
    if (target) target.style.display = 'block';
    if (btn) btn.classList.add('active');
    window.scrollTo({ top: 0, behavior: 'smooth' });
};

window.toggleLoginFields = function () {
    const role = document.getElementById('login-role').value;
    document.getElementById('guest-fields').style.display = role === 'guest' ? 'block' : 'none';
    document.getElementById('admin-fields').style.display = role === 'admin' ? 'block' : 'none';
};

window.closeModal = function (id) { document.getElementById(id).style.display = 'none'; };

function applyTheme(theme) {
    const dark = theme === 'dark';
    document.body.classList.toggle('theme-dark', dark);
    let m = document.querySelector('meta[name="theme-color"]');
    if (!m) { m = document.createElement('meta'); m.name = 'theme-color'; document.head.appendChild(m); }
    m.content = dark ? '#16120d' : '#efe6d2';
}

// Tema hanya mengubah tampilan di perangkat ini, tidak menulis ke database
window.toggleThemeSwitch = function () {
    const next = document.body.classList.contains('theme-dark') ? 'light' : 'dark';
    try { localStorage.setItem('a9_theme', next); } catch (e) { }
    applyTheme(next);
};

// FITUR HAPUS (ADMIN): berkas yang diunggah lewat portal ikut terhapus
window.deleteItem = async function (category, index) {
    if (!confirm('Hapus data ini secara permanen? Berkas yang diunggah lewat portal (Google Drive / penyimpanan portal) ikut dihapus.')) return;
    if (!Array.isArray(dbData[category])) return;
    const item = dbData[category][index];
    dbData[category].splice(index, 1);
    if (!(await saveCategoryData(category))) { dbData[category].splice(index, 0, item); renderAll(); return; }
    alert('Data berhasil dihapus.' + await purgeFileOf(item));
};

function applyBanners() {
    const mb = document.getElementById('maintenance-banner');
    if (mb) mb.style.display = dbData.maintenance ? 'block' : 'none';
    const gb = document.getElementById('global-announcement-banner');
    const gt = document.getElementById('global-announcement-text');
    if (gb && gt) {
        gt.innerText = dbData.globalAnnouncement || '';
        gb.style.display = dbData.globalAnnouncement ? 'block' : 'none';
    }
}

const escH = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const ANN_TAG = { info: '\ud83d\udce2 Pengumuman', tugas: '\ud83d\udcdd Tugas', materi: '\ud83d\udcda Materi', file: '\ud83d\udcda Berkas baru', jadwal: '\ud83d\uddd3\ufe0f Jadwal', ujian: '\ud83d\udccc Ujian / Kegiatan', penting: '\u26a0\ufe0f Penting' };

function renderAll() {
    const isAdmin = currentUser && currentUser.role === 'admin';
    applyBanners();

    // Render Pengumuman
    const pList = document.getElementById('pengumuman-list');
    if (pList) pList.innerHTML = dbData.pengumuman.length === 0 ? '<p style="color:var(--text-muted);">Belum ada pengumuman.</p>' : dbData.pengumuman.map((p, idx) => `
        <div style="background:var(--bg-base); border-radius:var(--radius-md); padding:20px; margin-bottom:15px; border-left:4px solid var(--primary); position: relative;">
            <small style="display:block; color:var(--text-muted); margin-bottom:4px;">${ANN_TAG[p.kind] || ANN_TAG.info}${p.tgl ? ' \u00b7 ' + new Date(p.tgl).toLocaleString('id-ID', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : ''}</small>
            <h4 style="margin-bottom:8px; color:var(--text-main); font-size:16px; padding-right: 80px;">${escH(p.judul)}</h4>
            <p style="font-size:14px; color:var(--text-muted); margin-bottom:12px; white-space:pre-line;">${escH(p.isi)}</p>
            <div style="display:flex; justify-content:space-between; align-items:center;">
                <small style="color:var(--primary); font-weight:600;">\ud83d\uddd3\ufe0f s/d ${p.deadline}</small>
                <a href="https://wa.me/?text=${encodeURIComponent(p.judul + ' - ' + p.isi)}" target="_blank" class="badge badge-wa">Bagikan</a>
            </div>
            ${isAdmin ? `<button class="btn btn-danger btn-sm" style="position: absolute; top: 15px; right: 15px;" onclick="deleteItem('pengumuman', ${idx})">Hapus</button>` : ''}
        </div>
    `).join('');

    // Render Tugas
    const tBody = document.getElementById('tugas-table-body');
    if (tBody) tBody.innerHTML = dbData.tugas.map((t, idx) => `
        <tr>
            <td data-label="Tugas"><strong>${t.nama}</strong></td>
            <td data-label="Deadline">${t.deadline}</td>
            <td data-label="Berkas">${t.link !== '#' ? `<a href="${t.link}" target="_blank" class="btn btn-sm btn-primary">Lihat</a>` : '-'}</td>
            ${isAdmin ? `<td class="admin-only" data-label="Aksi"><button class="btn btn-danger btn-sm" onclick="deleteItem('tugas', ${idx})">Hapus</button></td>` : ''}
        </tr>
    `).join('');

    // Render Materi
    const mBody = document.getElementById('materi-table-body');
    if (mBody) mBody.innerHTML = dbData.materi.map((m, idx) => `
        <tr>
            <td data-label="Mata Kuliah"><strong>${m.kuliah}</strong></td>
            <td data-label="Topik">${m.materi}</td>
            <td data-label="Akses"><a href="${m.link}" target="_blank" class="btn btn-sm btn-outline">Buka</a></td>
            ${isAdmin ? `<td class="admin-only" data-label="Aksi"><button class="btn btn-danger btn-sm" onclick="deleteItem('materi', ${idx})">Hapus</button></td>` : ''}
        </tr>
    `).join('');

    // Render Lab, Skills, Tutorial
    ['laboratorium', 'skills_lab', 'tutorial'].forEach(cat => {
        const el = document.getElementById(cat === 'laboratorium' ? 'lab-list' : cat === 'skills_lab' ? 'skills-list' : 'tutorial-list');
        if (el) {
            el.innerHTML = dbData[cat].map((item, idx) => `
                <div style="background: var(--bg-base); border: 1px solid var(--border-color); padding: 15px; border-radius: var(--radius-md); position: relative;">
                    <h4 style="color: var(--text-main); margin-bottom: 5px; padding-right: 60px;">${item.nama}</h4>
                    <p style="font-size: 13px; color: var(--text-muted); margin-bottom: 10px;">Modul: ${item.skenario || '-'}</p>
                    ${item.link !== '#' ? `<a href="${item.link}" target="_blank" class="btn btn-sm btn-primary">Buka Berkas</a>` : ''}
                    ${isAdmin ? `<button class="btn btn-danger btn-sm" style="position: absolute; top: 10px; right: 10px;" onclick="deleteItem('${cat}', ${idx})">Hapus</button>` : ''}
                </div>
            `).join('');
        }
    });

    // Render Reminder & Jadwal Updates
    const remList = document.getElementById('reminder-list');
    if (remList) remList.innerHTML = dbData.reminder.map((r, idx) => `
        <li><span>${r}</span> ${isAdmin ? `<button class="btn btn-danger btn-sm" onclick="deleteItem('reminder', ${idx})">Hapus</button>` : ''}</li>
    `).join('');

    const upList = document.getElementById('jadwal-update-list');
    if (upList) upList.innerHTML = dbData.jadwalUpdates.map((u, idx) => `
        <li><span>${u}</span> ${isAdmin ? `<button class="btn btn-danger btn-sm" onclick="deleteItem('jadwalUpdates', ${idx})">Hapus</button>` : ''}</li>
    `).join('');
}

// ==========================================================================
// FORM ADMIN
// ==========================================================================
window.addPengumuman = async function () {
    const judul = document.getElementById('p-judul').value;
    const isi = document.getElementById('p-isi').value;
    const deadline = document.getElementById('p-deadline').value;
    if (!judul || !isi || !deadline) return alert('Semua kolom wajib diisi!');
    const kind = document.getElementById('p-judul').dataset.kind || 'info';
    dbData.pengumuman.unshift({ id: Date.now(), kind, tgl: new Date().toISOString(), judul, isi, deadline });
    if (!(await saveCategoryData('pengumuman'))) return;
    document.getElementById('p-judul').value = ''; document.getElementById('p-isi').value = ''; document.getElementById('p-deadline').value = '';
    delete document.getElementById('p-judul').dataset.kind;
    alert('Pengumuman ditambahkan!');
};

window.addTugasItem = async function () {
    const nama = document.getElementById('t-nama').value;
    const deadline = document.getElementById('t-deadline').value;
    const ket = document.getElementById('t-ket').value;
    const manualLink = document.getElementById('t-link-manual').value.trim();
    if (!nama || !deadline) return alert('Nama dan Deadline wajib diisi!');

    let finalLink = manualLink || '#';
    const uploadedUrl = await uploadFileToSupabaseStorage('t-file-pc', 'Tugas');
    if (uploadedUrl) { finalLink = uploadedUrl; }

    const tid = Date.now();
    dbData.tugas.push({ id: tid, nama, deadline, ket, link: finalLink });
    if (!(await saveCategoryData('tugas'))) return;
    document.getElementById('t-nama').value = ''; document.getElementById('t-deadline').value = ''; document.getElementById('t-ket').value = '';
    document.getElementById('t-file-pc').value = ''; document.getElementById('t-link-manual').value = '';
    alert('Tugas disimpan!');
    postUpdate('tugas', '\ud83d\udcdd Tugas baru: ' + nama, nama + (ket ? ' \u2014 ' + ket : '') + '. Deadline ' + tglIndo(deadline) + '.', { until: deadline, go: { tab: 'tugas' }, chk: { c: 'tugas', ids: [tid] } });
};

window.handlePraktikumUpload = async function (category, idNama, idSkenario, idKet, idFilePc, idLink) {
    const nama = document.getElementById(idNama).value;
    const skenario = document.getElementById(idSkenario).value;
    const ketEl = document.getElementById(idKet);          // elemen "ket" tidak ada di HTML, jadi dicek dulu
    const ket = ketEl ? ketEl.value : '';
    const manualLink = document.getElementById(idLink).value.trim();
    if (!nama) return alert('Nama wajib diisi!');

    let finalLink = manualLink || '#';
    const uploadedUrl = await uploadFileToSupabaseStorage(idFilePc, ({ laboratorium: 'Lab', skills_lab: 'Skills Lab', tutorial: 'Tutorial' }[category] || category) + '/' + (skenario || 'Umum'));
    if (uploadedUrl) { finalLink = uploadedUrl; }

    const fid = Date.now();
    dbData[category].push({ id: fid, nama, skenario, ket, link: finalLink });
    if (!(await saveCategoryData(category))) return;
    document.getElementById(idNama).value = ''; document.getElementById(idSkenario).value = '';
    if (ketEl) ketEl.value = '';
    document.getElementById(idFilePc).value = ''; document.getElementById(idLink).value = '';
    alert('Berhasil disimpan!');
    const lbl = { laboratorium: 'Lab', skills_lab: 'Skills Lab', tutorial: 'Tutorial' }[category] || category;
    postUpdate('file', '\ud83d\udcda Berkas baru di ' + lbl, nama + (skenario ? ' (' + skenario + ')' : '') + ' telah ditambahkan.', { key: 'file:' + category, merge: n => n + ' berkas baru ditambahkan ke ' + lbl + '.', go: { tab: ({ laboratorium: 'lab', skills_lab: 'skills', tutorial: 'tutorial' })[category] || 'materi' }, chk: { c: category, ids: [fid] } });
};

window.handleMateriUpload = async function () {
    const kuliah = document.getElementById('m-kuliah').value;
    const materi = document.getElementById('m-materi').value;
    const manualLink = document.getElementById('m-link-manual').value.trim();
    if (!kuliah || !materi) return alert('Nama kuliah dan materi wajib diisi!');

    let finalLink = manualLink || '#';
    const uploadedUrl = await uploadFileToSupabaseStorage('m-file-pc', 'Materi/' + kuliah);
    if (uploadedUrl) { finalLink = uploadedUrl; }

    const mid = Date.now();
    dbData.materi.push({ id: mid, kuliah, materi, link: finalLink });
    if (!(await saveCategoryData('materi'))) return;
    document.getElementById('m-kuliah').value = ''; document.getElementById('m-materi').value = '';
    document.getElementById('m-file-pc').value = ''; document.getElementById('m-link-manual').value = '';
    alert('Materi disimpan!');
    postUpdate('materi', '\ud83d\udcda Materi baru: ' + materi, kuliah + ': ' + materi + ' telah ditambahkan di menu Kuliah \u203a Materi.', { key: 'materi', merge: n => n + ' materi baru ditambahkan di menu Kuliah \u203a Materi.', go: { tab: 'materi' }, chk: { c: 'materi', ids: [mid] } });
};

window.addReminder = async function () {
    const val = document.getElementById('rem-text').value; if (!val) return;
    dbData.reminder.push(val); await saveCategoryData('reminder'); document.getElementById('rem-text').value = '';
};

window.addJadwalUpdateWithFile = async function () {
    const title = document.getElementById('up-title').value; if (!title) return;
    dbData.jadwalUpdates.push(title); await saveCategoryData('jadwalUpdates'); document.getElementById('up-title').value = '';
    postUpdate('jadwal', '\ud83d\uddd3\ufe0f Update jadwal', title);
};

window.toggleMaintenanceMode = async function () {
    dbData.maintenance = !dbData.maintenance;
    if (await saveCategoryData('config')) alert('Status pemeliharaan: ' + (dbData.maintenance ? 'AKTIF' : 'NONAKTIF'));
};

window.openAdminSettingsModal = function () {
    document.getElementById('cfg-global-msg').value = dbData.globalAnnouncement || '';
    document.getElementById('cfg-admin-code').value = '';
    document.getElementById('admin-settings-modal').style.display = 'flex';
};

window.saveAdminSettings = async function () {
    dbData.globalAnnouncement = document.getElementById('cfg-global-msg').value;
    const newCode = document.getElementById('cfg-admin-code').value.trim();
    if (newCode) dbData.adminCode = newCode;               // kosong = kode lama tidak diubah
    if (!(await saveCategoryData('config'))) return;
    window.closeModal('admin-settings-modal');
    alert('Tersimpan');
};

window.openPreviewModal = function (url) { document.getElementById('preview-frame').src = url; document.getElementById('preview-modal').style.display = 'flex'; };
window.closePreviewModal = function () { document.getElementById('preview-modal').style.display = 'none'; document.getElementById('preview-frame').src = ''; };

// ==========================================================================
// LATIHAN SOAL ISIAN (DENGAN GAMBAR & PENILAIAN)
// ==========================================================================

// Samakan format jawaban: huruf kecil, tanpa tanda baca, tanpa awalan Os/M./N./Nervus/Musculus/Foramen
function normAns(t) {
    return String(t || '').toLowerCase()
        .replace(/[^a-z0-9\s]/g, ' ')
        .replace(/\b(os|m|n|nervus|musculus|foramen)\b/g, ' ')
        .replace(/\s+/g, ' ').trim();
}

window.startQuiz = function () {
    document.getElementById('quiz-start-card').style.display = 'none';
    document.getElementById('quiz-active-area').style.display = 'block';
    document.getElementById('quiz-result-card').style.display = 'none';
    document.getElementById('submit-quiz-btn').style.display = 'inline-flex';
    document.getElementById('reset-quiz-btn').style.display = 'none';

    document.getElementById('soal-cards-container').innerHTML = dbData.soal.map((s, i) => `
        <div class="card">
            <p><strong>${i + 1}.</strong> ${cleanText(s.question)}</p>
            ${s.image ? `<div class="cbt-image-container"><img src="${s.image}" class="cbt-image" alt="Ilustrasi soal" loading="lazy" referrerpolicy="no-referrer" onerror="this.style.display='none'"><small style="display:block;color:var(--text-muted);margin-top:6px;font-size:11px;">${s.image_credit || ''}</small></div>` : ''}
            <input type="text" id="ans_${s.id}" class="modern-input" placeholder="Ketik jawaban...">
            <div id="fb_${s.id}" class="cbt-feedback" style="display:none;"></div>
        </div>`).join('');
};

window.submitQuiz = function () {
    let benar = 0;
    dbData.soal.forEach(s => {
        const input = document.getElementById('ans_' + s.id);
        if (!input) return;
        const user = normAns(input.value);
        const key = normAns(s.answer);
        const ok = user !== '' && (key === '' ? user === String(s.answer).toLowerCase().trim() : (user === key || user.includes(key)));
        if (ok) benar++;
        input.disabled = true;

        const fb = document.getElementById('fb_' + s.id);
        fb.style.display = 'block';
        fb.className = 'cbt-feedback ' + (ok ? 'feedback-success' : 'feedback-danger');
        fb.innerHTML = (ok ? '<strong>\u2705 Benar!</strong>' : `<strong>\u274c Salah.</strong> Jawaban: <strong>${s.answer}</strong>`)
            + (s.explanation ? `<br><br><em>Pembahasan:</em> ${cleanText(s.explanation)}` : '');
    });

    const total = dbData.soal.length;
    document.getElementById('quiz-score-text').innerText =
        `Skor: ${benar} dari ${total} (${total ? Math.round(benar / total * 100) : 0}%)`;
    document.getElementById('quiz-result-card').style.display = 'block';
    document.getElementById('submit-quiz-btn').style.display = 'none';
    document.getElementById('reset-quiz-btn').style.display = 'inline-flex';
};

window.resetQuiz = function () { window.startQuiz(); };

window.openJadwalModal = function () { alert("Fitur edit jadwal via UI sedang dalam pengembangan. Menggunakan Supabase."); };

// ==========================================================================
// BAGIAN 2 - TAMPILAN DASAR & FITUR KECIL
// ==========================================================================
(function () {
    const st = document.createElement('style');
    st.id = 'tambahan-css';
    st.textContent = `
html { scroll-behavior: smooth; }
body { font-size: 16px; }
.btn, .nav-pill, .btn-icon { min-height: 40px; }
.nav-pill { padding: 10px 20px; }
.modern-input { font-size: 16px; }
.option-label { padding: 16px 20px; }
@media (max-width: 768px) {
    .main-content { padding: 0 12px; margin: 16px auto; }
    .card { padding: 18px; }
    .q-text { font-size: 16px; }
}
@media (prefers-reduced-motion: reduce) { * { animation: none !important; transition: none !important; scroll-behavior: auto !important; } }

/* Notifikasi (menggantikan pop-up alert) */
#toast-wrap { position: fixed; left: 50%; bottom: 24px; transform: translateX(-50%); z-index: 20000; display: flex; flex-direction: column; gap: 8px; align-items: center; width: min(92vw, 420px); pointer-events: none; }
.toast { background: var(--text-main); color: var(--bg-card); padding: 12px 18px; border-radius: 12px; font-size: 14px; font-weight: 600; box-shadow: var(--shadow-lg); width: 100%; animation: toastIn .25s ease; }
@keyframes toastIn { from { opacity: 0; transform: translateY(10px); } to { opacity: 1; transform: none; } }

/* Sapaan di beranda */
.greeting { background: var(--primary); color: #fff; border-radius: var(--radius-xl); padding: 22px 26px; margin-bottom: 25px; }
.greeting h3 { font-size: 22px; margin-bottom: 2px; }
.greeting p { opacity: .92; font-size: 14px; }
.greeting .quote { font-size: 16px; font-weight: 600; opacity: 1; margin-top: 8px; line-height: 1.5; }
.greeting .sub { margin-top: 10px; }

/* Label deadline tugas & pencarian tabel */
.dl-badge { display: inline-block; margin-left: 8px; padding: 2px 10px; border-radius: 20px; font-size: 12px; font-weight: 700; }
.dl-late { background: #fee2e2; color: #991b1b; }
.dl-soon { background: #fef3c7; color: #92400e; }
.dl-ok { background: var(--primary-light); color: var(--primary); }
.search-box { margin-bottom: 15px; }

.cbt-timer.cbt-timer-warn { background: var(--danger); animation: pulseCorrect 1s infinite; }

/* Tombol kembali ke atas */
#to-top { position: fixed; right: 18px; bottom: 90px; z-index: 650; width: 44px; height: 44px; border-radius: 50%; border: none; background: var(--primary); color: #fff; font-size: 18px; cursor: pointer; box-shadow: var(--shadow-lg); display: none; }
`;
    document.head.appendChild(st);
})();

(function () {
    const esc = s => String(s == null ? '' : s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
    const $ = id => document.getElementById(id);

    // 1. Notifikasi toast menggantikan pop-up alert
    const wrap = document.createElement('div');
    wrap.id = 'toast-wrap'; wrap.setAttribute('role', 'status'); wrap.setAttribute('aria-live', 'polite');
    document.body.appendChild(wrap);
    window.alert = function (msg) {
        const t = document.createElement('div');
        t.className = 'toast'; t.textContent = String(msg);
        wrap.appendChild(t);
        setTimeout(() => t.remove(), 3800);
    };

    // 2. Timer memerah pada 10 menit terakhir (mode CBT ujian)
    setInterval(() => {
        const t = $('cbt-timer'); if (!t) return;
        let warn = false;
        try { warn = cbtStarted && cbtMode === 'exam' && cbtTimeInSeconds <= 600; } catch (e) { }
        t.classList.toggle('cbt-timer-warn', warn);
    }, 1000);

    // 3. Sapaan, label deadline tugas, dan kolom pencarian (dijalankan setiap renderAll)
    function addSearch(bodyId, placeholder) {
        const body = $(bodyId); if (!body || $('search-' + bodyId)) return;
        const input = document.createElement('input');
        input.type = 'search'; input.id = 'search-' + bodyId; input.className = 'modern-input search-box'; input.placeholder = placeholder;
        input.addEventListener('input', () => applyFilter(bodyId));
        body.closest('.table-responsive').before(input);
    }
    function applyFilter(bodyId) {
        const input = $('search-' + bodyId), body = $(bodyId); if (!input || !body) return;
        const q = input.value.toLowerCase();
        body.querySelectorAll('tr').forEach(tr => { tr.style.display = tr.textContent.toLowerCase().includes(q) ? '' : 'none'; });
    }
    function deadlineBadges() {
        const today = new Date(); today.setHours(0, 0, 0, 0);
        document.querySelectorAll('#tugas-table-body td[data-label="Deadline"]').forEach(td => {
            if (td.querySelector('.dl-badge')) return;
            const m = td.textContent.trim().match(/^\d{4}-\d{2}-\d{2}$/); if (!m) return;
            // Bandingkan tanggal saja (jam diabaikan) supaya "Hari ini" dan "1 hari lagi" akurat
            const days = Math.round((new Date(m[0] + 'T00:00:00') - today) / 86400000);
            const b = document.createElement('span');
            if (days < 0) { b.className = 'dl-badge dl-late'; b.textContent = 'Terlewat'; }
            else if (days === 0) { b.className = 'dl-badge dl-soon'; b.textContent = 'Hari ini'; }
            else { b.className = 'dl-badge ' + (days <= 3 ? 'dl-soon' : 'dl-ok'); b.textContent = days + ' hari lagi'; }
            td.appendChild(b);
        });
    }
    // Kata penyemangat: berganti tiap hari, sama untuk semua orang pada hari yang sama
    const QUOTES = [
        'Satu halaman hari ini lebih baik daripada seribu rencana besok.',
        'Dokter hebat dibentuk dari rasa ingin tahu yang tidak pernah selesai.',
        'Lelahmu hari ini adalah kompetensimu di masa depan.',
        'Jangan bandingkan bab satumu dengan bab sepuluh orang lain.',
        'Pelan tidak apa-apa, asal tidak berhenti.',
        'Setiap pasien kelak akan berterima kasih pada malam-malam belajarmu.',
        'Kamu tidak harus sempurna, cukup lebih paham dari kemarin.',
        'Konsisten kecil mengalahkan semangat besar yang sebentar.',
        'Istirahat itu bagian dari belajar, bukan lawannya.',
        'Kalau hari ini berat, ingat: kamu sudah sampai sejauh ini.',
        'Ilmu yang kamu pelajari hari ini mungkin menolong nyawa suatu hari nanti.',
        'Bertanya bukan tanda lemah, tapi tanda sedang bertumbuh.',
        'Satu soal salah hari ini adalah satu kesalahan yang tidak terulang di ujian.',
        'A9 kuat karena saling menguatkan.',
        'Fokus 25 menit, istirahat 5 menit, ulangi. Kamu bisa.',
        'Mimpi besar dimulai dari jadwal belajar yang dipatuhi.',
        'Hari ini kamu belajar, besok kamu melayani.',
        'Tidak ada jalan pintas menuju paham, tapi ada banyak teman seperjalanan.',
        'Banggalah pada prosesmu, bukan hanya nilaimu.',
        'Tarik napas dalam, kerjakan satu hal, lalu satu hal berikutnya.',
        'Setiap istilah medis yang kamu hafal adalah bahasa baru untuk menolong.',
        'Ujian hanya mengukur persiapan, dan persiapan bisa dimulai sekarang.',
        'Tetap rendah hati, tetap haus belajar.',
        'Gagal sekali bukan akhir. Itu bahan belajar.',
        'Hari baru, halaman baru, peluang baru.',
        'Yang sulit sekarang akan terasa ringan setelah dipahami.',
        'Kamu ada di jalan ini bukan tanpa alasan.',
        'Rapikan jadwal, rapikan hati, mulai dari yang paling mudah.',
        'Teman belajar yang baik membuat bab tersulit terasa lebih pendek.',
        'Semangat, calon dokter hebat!'
    ];
    window.a9Quote = () => QUOTES[Math.floor((Date.now() - new Date().getTimezoneOffset() * 60000) / 86400000) % QUOTES.length];

    function greeting() {
        if (typeof currentUser === 'undefined' || !currentUser || $('greeting')) return;
        const home = $('tab-home'); if (!home) return;
        const nama = (currentUser.name || '').split(' ')[0];
        const jam = new Date().getHours();
        const sapa = jam < 11 ? 'Selamat pagi' : jam < 15 ? 'Selamat siang' : jam < 18 ? 'Selamat sore' : 'Selamat malam';
        const d = document.createElement('div');
        d.id = 'greeting'; d.className = 'greeting';
        d.innerHTML = `<h3>${sapa}, ${esc(nama.charAt(0) + nama.slice(1).toLowerCase())}! \ud83d\udc4b</h3><p class="quote">\u201c${esc(window.a9Quote())}\u201d</p><p class="sub">Cek pengingat, jadwal, dan tugasmu di bawah.</p>`;
        home.prepend(d);
    }

    const origRender = window.renderAll;
    window.renderAll = function () {
        origRender();
        try {
            addSearch('tugas-table-body', '\ud83d\udd0e Cari tugas...');
            addSearch('materi-table-body', '\ud83d\udd0e Cari materi...');
            deadlineBadges(); greeting();
            applyFilter('tugas-table-body'); applyFilter('materi-table-body');
        } catch (e) { console.error(e); }
    };
    window.renderAll();

    // 4. Tombol kembali ke atas
    const up = document.createElement('button');
    up.id = 'to-top'; up.type = 'button'; up.setAttribute('aria-label', 'Kembali ke atas'); up.textContent = '\u25b2';
    up.onclick = () => window.scrollTo({ top: 0, behavior: 'smooth' });
    document.body.appendChild(up);
    let upShown = false;
    window.addEventListener('scroll', () => {
        const show = window.scrollY > 400;
        if (show !== upShown) { upShown = show; up.style.display = show ? 'block' : 'none'; }
    }, { passive: true });
})();

// ==========================================================================
// BAGIAN 3 - NAVIGASI SEDERHANA, PANDUAN, & LAPORAN (STATUS UNTUK MAHASISWA, KELOLA UNTUK ADMIN)
// ==========================================================================
(function () {
    const $ = id => document.getElementById(id);
    const esc = x => String(x == null ? '' : x).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
    const isAdmin = () => typeof currentUser !== 'undefined' && currentUser && currentUser.role === 'admin';
    const isGuest = () => typeof currentUser !== 'undefined' && currentUser && currentUser.role === 'guest';
    const fmt = d => new Date(d).toLocaleString('id-ID', { dateStyle: 'medium', timeStyle: 'short' });
    const KEY = 'laporan';
    const STAT = { baru: 'Terkirim', proses: 'Sedang diproses', selesai: 'Selesai' };
    dbData.laporan = [];

    const st = document.createElement('style');
    st.textContent = `
    .simple-nav { flex-direction: column; gap: 8px; padding: 12px 25px; }
    .sn-row { display: flex; gap: 10px; overflow-x: auto; scrollbar-width: none; }
    .sn-row::-webkit-scrollbar { display: none; }
    .sn-chip { border: 1px solid var(--border-color); background: var(--bg-card); color: var(--text-main); padding: 6px 16px; border-radius: 50px; font-weight: 600; font-size: 13px; cursor: pointer; white-space: nowrap; }
    .sn-chip.active { background: var(--primary-light); color: var(--primary); border-color: var(--primary); }
    .sn-badge { background: var(--danger); color: #fff; border-radius: 20px; font-size: 11px; padding: 0 6px; margin-left: 6px; font-weight: 800; line-height: 18px; display: inline-block; }
    @media (max-width: 768px) { .simple-nav { padding: 10px 12px; } }
    .guide details { border: 1px solid var(--border-color); border-radius: var(--radius-md); padding: 14px 18px; margin-bottom: 10px; background: var(--bg-base); }
    .guide summary { cursor: pointer; font-weight: 700; font-size: 15px; }
    .guide details[open] { border-color: var(--primary); }
    .guide ol, .guide ul { margin: 10px 0 0 22px; font-size: 14px; color: var(--text-muted); }
    .guide li { margin-bottom: 6px; }
    .guide p { font-size: 14px; color: var(--text-muted); margin-top: 8px; }
    .report-hint { font-size: 13px; color: var(--text-muted); margin-bottom: 18px; }
    select.modern-input { appearance: auto; }
    .lap-item { border: 1px solid var(--border-color); border-left: 4px solid var(--warning); border-radius: var(--radius-md); padding: 14px 16px; margin-bottom: 12px; background: var(--bg-base); }
    .lap-item.s-proses { border-left-color: #3b82f6; } .lap-item.s-selesai { border-left-color: var(--primary); }
    .lap-top { display: flex; justify-content: space-between; gap: 10px; flex-wrap: wrap; font-size: 13px; color: var(--text-muted); margin-bottom: 6px; }
    .lap-cat { background: var(--primary-light); color: var(--primary); border-radius: 20px; padding: 2px 10px; font-weight: 700; font-size: 12px; }
    .lap-body { white-space: pre-wrap; font-size: 14px; margin: 8px 0; }
    .lap-note { background: var(--primary-light); border-radius: var(--radius-sm); padding: 10px 12px; font-size: 14px; margin-top: 8px; }
    .lap-acts { display: flex; gap: 8px; flex-wrap: wrap; margin-top: 8px; }
    .trk { display: flex; gap: 6px; margin: 8px 0; font-size: 12px; }
    .trk span { flex: 1; text-align: center; padding: 5px; border-radius: 8px; background: var(--bg-card); border: 1px solid var(--border-color); color: var(--text-muted); }
    .trk span.on { background: var(--primary); color: #fff; border-color: var(--primary); font-weight: 700; }
    .upd-card { background: var(--primary-light); border: 1px solid var(--primary); border-radius: var(--radius-xl); padding: 18px 22px; margin-bottom: 25px; }
    .upd-card h3 { font-size: 17px; margin-bottom: 10px; }
    .upd-row { padding: 10px 0; border-top: 1px solid var(--border-color); font-size: 14px; }
    .lap-filter.active { background: var(--primary); color: #fff; border-color: var(--primary); }`;
    document.head.appendChild(st);

    // ---------- Isi tab ----------
    const main = document.querySelector('.main-content');
    main.insertAdjacentHTML('beforeend', `
    <div id="tab-panduan" class="tab-content" style="display:none;">
      <div class="card guide">
        <div class="card-header"><h3 class="card-title">\ud83d\udcd6 Panduan Penggunaan Portal</h3></div>
        <details open><summary>1. Cara menggunakan menu</summary>
          <p>Menu utama ada di bagian atas: <strong>Beranda, Kuliah, Praktikum, Latihan, Bantuan</strong>. Klik salah satunya, lalu pilih halaman di baris kedua. Contoh: Kuliah berisi Jadwal, Tugas, dan Materi.</p></details>
        <details><summary>2. Masuk ke portal</summary>
          <ol><li>Pilih peran <strong>Mahasiswa</strong>, lalu isi NIM.</li><li>Klik <strong>Masuk Portal</strong>. Kalau NIM tidak terdaftar, hubungi admin.</li><li>Sesi berakhir setelah 30 menit tanpa aktivitas.</li></ol></details>
        <details><summary>3. Jadwal dan Tugas (menu Kuliah)</summary>
          <ul><li><strong>Jadwal:</strong> kegiatan hari ini dan besok per sesi.</li><li><strong>Tugas:</strong> daftar tugas dengan label sisa waktu (hijau aman, kuning mendekati, merah terlewat). Gunakan kolom pencarian untuk mencari.</li><li><strong>Materi:</strong> klik <em>Buka</em> untuk membuka berkas.</li></ul></details>
        <details><summary>4. Lab, Skills Lab, dan Tutorial (menu Praktikum)</summary>
          <p>Pilih halamannya, lalu klik <strong>Buka Berkas</strong> untuk melihat modul.</p></details>
        <details><summary>5. Soal Latihan</summary>
          <ol><li>Buka <strong>Latihan, Soal Latihan</strong>. Bank berisi 200 soal Fisiologi Blok 1.3 Termoregulasi (Pretest 2023 dan materi PPT).</li><li>Pilih jumlah soal <strong>10, 20, atau 30</strong>. Kalau mau, pilih juga topik atau sumber tertentu, misalnya Demam atau Pretest 2023.</li><li>Klik <strong>Mulai Latihan</strong>. Soal diacak dan diutamakan yang belum pernah kamu kerjakan. Pilih jawaban, lalu klik <strong>Periksa jawaban</strong> untuk melihat benar atau salah beserta pembahasan. Kalau paketnya bertipe isian, ketik jawabanmu di kotak yang tersedia (huruf besar/kecil tidak berpengaruh; kalau cuma salah ketik sedikit, jawabanmu tetap dibenarkan tapi muncul peringatan dengan tulisan yang tepat) lalu tekan Enter atau Periksa jawaban.</li><li>Klik <strong>Selesai Latihan</strong> untuk melihat nilai, rekomendasi topik yang perlu diperkuat, dan review semua pembahasan. Tombol A-E atau 1-5 memilih jawaban, panah kiri/kanan pindah soal.</li></ol></details>
        <details><summary>6. CBT</summary>
          <ul><li><strong>Atur soal:</strong> sebelum mulai, pilih <strong>kategori</strong> (boleh lebih dari satu) dan <strong>jumlah soal</strong> sesuai keinginanmu: 10, 20, 30, 50, 100, semua, atau ketik angka sendiri. Soal diambil acak dari kategori yang dipilih.</li><li><strong>Tampilan:</strong> satu soal per halaman. Pakai tombol Sebelumnya/Berikutnya, atau klik nomor di <strong>Daftar Soal</strong> untuk memilih soal mana yang mau dikerjakan.</li><li><strong>Warna nomor:</strong> abu-abu = belum dikerjakan, hijau = sudah dijawab, titik oranye = ditandai ragu-ragu.</li><li><strong>Mode Latihan:</strong> tanpa waktu. Jawaban yang kamu pilih disimpan dulu dan bisa diganti. Tekan <em>Periksa jawaban</em> untuk melihat benar/salah dan pembahasan soal itu. Menu lain tetap bisa dibuka.</li><li><strong>Mode CBT:</strong> waktu menyesuaikan jumlah soal, yaitu 1 menit per soal (100 soal = 100 menit; timer merah di 10 menit terakhir). Jawaban boleh diubah sebelum dikumpulkan, dan <strong>menu lain terkunci</strong> sampai jawaban dikumpulkan. Pembahasan bisa dilihat setelah dikumpulkan lewat tombol <em>Review &amp; Pembahasan</em>.</li><li><strong>Ganti mode:</strong> tombol <em>Beranda CBT</em> membawamu kembali ke pilihan mode (latihan atau ujian yang sedang jalan dibatalkan).</li><li><strong>Tombol cepat:</strong> A-E atau 1-5 untuk memilih jawaban, panah kiri/kanan untuk pindah soal, F untuk tandai ragu.</li><li>Di akhir sesi kamu mendapat apresiasi, laporan nilai, dan rekomendasi topik belajar. Hasilnya otomatis tersimpan.</li></ul></details>
        <details class="guest-guide"><summary>\ud83d\udcc8 Progres dan hasil belajar</summary>
          <ol><li>Setiap selesai CBT atau Soal Latihan, nilaimu tersimpan otomatis di akunmu (NIM), jadi bisa dilihat dari HP atau laptop mana pun.</li><li>Buka <strong>Latihan, Progres Saya</strong> untuk melihat grafik nilai, rata-rata, nilai terbaik, dan apakah kamu meningkat dibanding pengerjaan sebelumnya.</li><li>Bagian <em>Topik yang perlu diperkuat</em> menunjukkan topik yang paling sering salah, sebagai panduan belajar.</li></ol></details>
        <details class="guest-guide"><summary>7. Melapor masalah dan melihat perkembangannya</summary>
          <ol><li>Buka <strong>Bantuan, Lapor Masalah</strong>, isi jenis, bagian, dan penjelasan, lalu klik <strong>Kirim Laporan</strong>.</li><li>Di halaman yang sama, bagian <strong>Laporan Saya</strong> menunjukkan perkembangannya: Terkirim, Sedang diproses, lalu Selesai.</li><li>Kalau admin mengubah status atau menulis catatan, kamu mendapat notifikasi dan kartu <strong>\ud83d\udd14 Update laporanmu</strong> di Beranda. Klik <em>Tandai sudah dibaca</em> kalau sudah dilihat.</li></ol></details>
        <details class="admin-guide" style="display:none;"><summary>\ud83d\udee0\ufe0f Panduan Admin</summary>
          <ol><li><strong>Menambah konten:</strong> form berwarna putus-putus di tiap halaman (pengumuman, tugas, dan seterusnya) hanya terlihat oleh admin. Isi lalu klik Simpan. Tombol Hapus muncul di tiap data, dan berkas yang diunggah lewat portal ikut terhapus.</li>
          <li><strong>Menu Laporan:</strong> buka <em>Bantuan, Laporan Masuk</em>. Angka merah di menu menunjukkan laporan yang belum selesai.</li>
          <li><strong>Mengolah laporan:</strong> tulis catatan untuk pelapor (opsional), lalu klik <em>Proses</em> saat mulai dikerjakan, dan <em>Selesai</em> kalau sudah beres. Mahasiswa pelapor otomatis mendapat notifikasi di Beranda.</li>
          <li><strong>Filter:</strong> pakai tombol Belum selesai, Selesai, atau Semua. Klik Muat ulang untuk mengecek laporan baru.</li>
          <li><strong>Setelan:</strong> tombol \u2699\ufe0f Setelan di kanan atas untuk mode maintenance, pengumuman global, dan mengganti kode admin.</li></ol></details>
        <details class="admin-guide" style="display:none;"><summary>\ud83d\udcc1 Upload materi dan file besar lewat Google Drive (Admin)</summary>
          <ol><li>Buka <strong>drive.google.com</strong> dan buat folder, misalnya "Portal A9". Drive gratis 15 GB dan bisa menyimpan PDF, PPT, atau video besar.</li><li>Cara termudah: di halaman Materi, Lab, Skills Lab, atau Tutorial, klik <strong>Tambah</strong>, pilih satu atau banyak file, isi <strong>Kategori</strong>, lalu klik Tambah. Judul otomatis memakai nama file, dan file masuk ke folder Drive sesuai kategori (setelah Apps Script dipasang).</li><li>Untuk file yang sudah ada di Drive: klik kanan file, pilih <strong>Bagikan</strong>, ubah Akses umum menjadi <strong>Siapa saja yang memiliki link</strong> dengan peran <strong>Pelihat</strong>, <strong>Salin link</strong>, lalu tempel di kolom tautan (satu per baris, boleh <em>Judul | tautan</em>).</li><li>Mahasiswa yang klik kartu akan melihat pratinjau file di jendela portal, dengan tombol <em>Buka di Drive</em> dan <em>Unduh</em>. Link folder juga didukung, isinya tampil sebagai daftar.</li><li>Kalau mahasiswa melihat "Anda memerlukan akses", berarti akses umum belum diatur ke "Siapa saja yang memiliki link". Perbaiki di Drive, tidak perlu mengubah data di portal.</li><li><strong>Menghapus:</strong> menghapus berkas di portal juga memindahkan file yang diunggah lewat portal ke Sampah Drive (bisa dipulihkan 30 hari). File Drive milik orang lain atau di luar folder portal tidak ikut terhapus.</li></ol></details>
        <details><summary>\ud83d\udd0e Filter materi, pencarian, dan favorit</summary>
          <ul><li><strong>Materi, Lab, Skills Lab, dan Tutorial</strong> punya filter sendiri: <strong>Kategori</strong>, <strong>Jenis</strong> berkas, dan urutan. Pilihan kategori otomatis mengikuti data di halaman itu.</li><li>Ketik di kolom cari untuk mencari judul atau kategori. Tombol <em>Atur ulang filter</em> mengosongkan semuanya.</li><li>Klik kartu untuk <strong>pratinjau</strong>: PDF, slide, gambar, dan video tampil langsung. Pakai panah kiri/kanan atau tombol Sebelumnya/Berikutnya untuk pindah berkas. Tekan \u2606 untuk menyimpan ke <em>Favorit saya</em>; berkas yang baru dibuka muncul di <em>Terakhir dibuka</em>.</li><li><strong>Video YouTube</strong> diputar di dalam portal, dan di bawahnya muncul <strong>rangkuman otomatis</strong> (ringkasan, poin penting dengan waktu yang bisa diklik, istilah, dan pertanyaan latihan). Rangkuman dibuat AI dari subtitle video, jadi cocokkan lagi dengan materi resmi.</li><li class="admin-guide" style="display:none;"><strong>Admin:</strong> tombol <em>Tambah</em> di tiap halaman: pilih satu atau banyak file, isi kategori, selesai. Menu \u22ef di kartu untuk ubah atau hapus.</li><li><strong>Alat Belajar</strong> (menu Kuliah): timer fokus, catatan cepat, dan kalkulator IPS/IPK. Di halaman Jadwal ada tombol untuk menambahkan jadwal ke kalender HP.</li><li><strong>Tugas:</strong> pakai tombol Semua atau Akan datang, dan kolom pencarian.</li><li><strong>Jadwal:</strong> pilih Hari ini &amp; besok, Minggu ini, atau Semua, atau ketik kata kunci seperti "Tutor" atau nama dosen.</li></ul></details>
        <details class="admin-guide" style="display:none;"><summary>\ud83d\udcca Progres mahasiswa dan jadwal (Admin)</summary>
          <ol><li>Buka <strong>Latihan, Progres Mahasiswa</strong> untuk melihat jumlah pengerjaan, rata-rata, nilai terbaik, nilai terakhir, dan tren tiap mahasiswa. Gunakan pencarian dan filter jenis latihan.</li><li>Klik <strong>Detail</strong> untuk melihat semua pengerjaan satu mahasiswa. Tombol <em>Hapus</em> di tiap baris menghapus satu pengerjaan, dan <em>Hapus semua progres</em> mengosongkan progres mahasiswa itu. Pakai ini kalau terjadi kesalahan sistem. Penghapusan tidak bisa dibatalkan.</li><li><strong>Jadwal:</strong> buka Kuliah, Jadwal, lalu tempel isi JSON jadwal di kotak admin dan klik <em>Simpan jadwal ke database</em>. Format array langsung atau berbentuk {"jadwal": [...]} sama-sama diterima.</li></ol></details>
        <details><summary>\ud83c\udfae Game santai</summary>
          <ul><li>Buka <strong>Latihan, Game Santai</strong> untuk istirahat sebentar. Ada tiga game: <strong>Memory medis</strong>, <strong>Ular</strong>, dan <strong>2048</strong>.</li><li>Di HP, geser jari di papan untuk bermain. Di laptop, pakai tombol panah atau WASD.</li><li>Skor terbaikmu tersimpan di perangkat ini. Permainan berhenti otomatis saat kamu pindah menu, dan ada pengingat lembut setelah 5 menit.</li></ul></details>
        <details><summary>8. Masalah yang sering terjadi</summary>
          <ul><li><strong>Gambar soal tidak muncul:</strong> cek internet, lalu refresh dengan Ctrl+Shift+R. Kalau masih kosong, laporkan nomor soalnya.</li><li><strong>Halaman tidak merespons:</strong> refresh. Jawaban CBT yang belum diselesaikan tidak tersimpan.</li><li><strong>Portal maintenance:</strong> mahasiswa tidak bisa masuk sampai admin selesai.</li></ul></details>
      </div>
    </div>

    <div id="tab-lapor" class="tab-content" style="display:none;">
      <div class="card">
        <div class="card-header"><h3 class="card-title">\ud83d\udce3 Lapor Masalah</h3></div>
        <p class="report-hint">Laporan masuk ke admin, dan perkembangannya bisa kamu pantau di bagian Laporan Saya di bawah.</p>
        <div class="form-group"><label for="lap-nama">Nama</label><input type="text" id="lap-nama" class="modern-input"></div>
        <div class="form-group"><label for="lap-nim">NIM</label><input type="text" id="lap-nim" class="modern-input" readonly></div>
        <div class="form-group"><label for="lap-kategori">Jenis laporan</label>
          <select id="lap-kategori" class="modern-input"><option>Soal atau jawaban keliru</option><option>Gambar tidak muncul</option><option>Error atau bug di portal</option><option>Jadwal, tugas, atau materi tidak sesuai</option><option>Saran fitur</option><option>Lainnya</option></select></div>
        <div class="form-group"><label for="lap-lokasi">Bagian atau nomor soal (kalau ada)</label><input type="text" id="lap-lokasi" class="modern-input" placeholder="Contoh: CBT soal 17, atau halaman Tugas"></div>
        <div class="form-group"><label for="lap-isi">Penjelasan</label><textarea id="lap-isi" class="modern-input" style="height:120px;resize:vertical;" placeholder="Ceritakan apa yang terjadi, dan apa yang seharusnya tampil."></textarea></div>
        <button class="btn btn-primary btn-lg" id="lap-kirim">\ud83d\udce8 Kirim Laporan</button>
      </div>
      <div class="card"><div class="card-header"><h3 class="card-title">\ud83d\udccb Laporan Saya</h3></div><div id="lap-mine"></div></div>
    </div>

    <div id="tab-laporan-admin" class="tab-content" style="display:none;">
      <div class="card">
        <div class="card-header flex-between"><h3 class="card-title">\ud83d\udee0\ufe0f Laporan Masuk</h3><button class="btn btn-outline btn-sm" id="lap-refresh">\ud83d\udd04 Muat ulang</button></div>
        <details class="guide" style="margin-bottom:15px;"><summary style="cursor:pointer;font-weight:700;">\ud83d\udcd8 Cara memakai halaman ini</summary>
          <ol style="margin:10px 0 0 22px;font-size:14px;color:var(--text-muted);"><li>Baca laporan, lalu tulis catatan untuk pelapor (opsional).</li><li>Klik <strong>Proses</strong> saat mulai dikerjakan dan <strong>Selesai</strong> kalau sudah beres.</li><li>Mahasiswa pelapor otomatis mendapat notifikasi di Beranda mereka.</li><li>Pakai filter di bawah untuk memisahkan laporan yang belum dan sudah selesai.</li></ol></details>
        <div style="display:flex;gap:8px;flex-wrap:wrap;margin-bottom:15px;">
          <button class="btn btn-outline btn-sm lap-filter active" data-f="baru">Belum selesai</button>
          <button class="btn btn-outline btn-sm lap-filter" data-f="selesai">Selesai</button>
          <button class="btn btn-outline btn-sm lap-filter" data-f="semua">Semua</button>
        </div>
        <div id="lap-list"></div>
      </div>
    </div>`);

    // ---------- Supabase ----------
    async function fetchLaporan() {
        const { data, error } = await supabaseClient.from('portal_db').select('value').eq('key', KEY).maybeSingle();
        if (error) throw error;
        let v = data && data.value;
        if (typeof v === 'string') { try { v = JSON.parse(v); } catch (e) { v = []; } }
        return Array.isArray(v) ? v : [];
    }
    async function writeLaporan(list) {
        const { error } = await supabaseClient.from('portal_db').upsert({ key: KEY, value: list }, { onConflict: 'key' });
        if (error) throw error;
    }

    // ---------- Navigasi sederhana ----------
    const GROUPS = [
        { id: 'home', ico: '\ud83c\udfe0', label: 'Beranda', tabs: [['home', 'Beranda']] },
        { id: 'kuliah', ico: '\ud83d\udcc5', label: 'Kuliah', tabs: [['jadwal', 'Jadwal'], ['tugas', 'Tugas'], ['materi', 'Materi'], ['alat', 'Alat Belajar']] },
        { id: 'praktikum', ico: '\ud83d\udd2c', label: 'Praktikum', tabs: [['lab', 'Lab'], ['skills', 'Skills Lab'], ['checklist', 'Checklist'], ['tutorial', 'Tutorial']] },
        { id: 'latihan', ico: '\u270d\ufe0f', label: 'Latihan', tabs: () => [['latihan', 'Pilihan'], ['soal', 'Soal Latihan'], ['cbt', 'CBT'], isAdmin() ? ['progres-admin', 'Progres Mahasiswa'] : ['progres', 'Progres Saya'], ['game', 'Game Santai']].concat(isAdmin() ? [['kelola-soal', 'Kelola Soal']] : []) },
        { id: 'bantuan', ico: '\ud83d\udcac', label: 'Bantuan', tabs: () => [['panduan', 'Panduan'], isAdmin() ? ['laporan-admin', 'Laporan Masuk'] : ['lapor', 'Lapor Masalah']] }
    ];
    const tabsOf = g => typeof g.tabs === 'function' ? g.tabs() : g.tabs;
    const oldNav = document.querySelector('.modern-nav');
    oldNav.style.display = 'none';
    const nav = document.createElement('nav');
    nav.className = 'modern-nav simple-nav';
    nav.innerHTML = '<div id="sn-main" class="sn-row"></div><div id="sn-sub" class="sn-row"></div>';
    oldNav.after(nav);

    let curTab = 'home', adminBaru = 0, mine = [], seen = {}, lastUnread = 0, lastBaru = 0, filter = 'baru', poll = null;
    const badge = () => isAdmin() ? adminBaru : unread().length;

    function renderNav() {
        const g = GROUPS.find(x => tabsOf(x).some(t => t[0] === curTab)) || GROUPS[0];
        $('sn-main').innerHTML = GROUPS.map(x => `<button class="nav-pill ${x === g ? 'active' : ''}" data-g="${x.id}">${x.ico} ${x.label}${x.id === 'bantuan' && badge() ? `<span class="sn-badge">${badge()}</span>` : ''}</button>`).join('');
        const ts = tabsOf(g);
        $('sn-sub').style.display = ts.length > 1 ? 'flex' : 'none';
        $('sn-sub').innerHTML = ts.length > 1 ? ts.map(t => `<button class="sn-chip ${t[0] === curTab ? 'active' : ''}" data-t="${t[0]}">${t[1]}${(t[0] === 'laporan-admin' && adminBaru) ? `<span class="sn-badge">${adminBaru}</span>` : ''}</button>`).join('') : '';
        document.querySelectorAll('.admin-guide').forEach(e => e.style.display = isAdmin() ? 'block' : 'none');
        document.querySelectorAll('.guest-guide').forEach(e => e.style.display = isAdmin() ? 'none' : 'block');
    }
    $('sn-main').addEventListener('click', e => {
        const b = e.target.closest('[data-g]'); if (!b) return;
        const g = GROUPS.find(x => x.id === b.dataset.g), ts = tabsOf(g);
        window.switchTab((g.id === 'bantuan' && badge() && ts[1]) ? ts[1][0] : ts[0][0], null);
    });
    $('sn-sub').addEventListener('click', e => { const b = e.target.closest('[data-t]'); if (b) window.switchTab(b.dataset.t, null); });

    const origSw = window.switchTab;
    window.switchTab = function (tab, btn) {
        origSw(tab, btn);
        curTab = tab; renderNav();
        if (tab === 'lapor' && isGuest()) {
            if (!$('lap-nama').value) $('lap-nama').value = currentUser.name || '';
            $('lap-nim').value = currentUser.nim || '';
            refreshMine(false).then(markAllSeen);
        }
        if (tab === 'laporan-admin') refreshAdmin(false);
    };

    // ---------- Mahasiswa: kirim & pantau laporan ----------
    const seenKey = () => 'a9_lap_seen_' + (currentUser && currentUser.nim);
    const loadSeen = () => { try { seen = JSON.parse(localStorage.getItem(seenKey())) || {}; } catch (e) { seen = {}; } };
    const saveSeen = () => { try { localStorage.setItem(seenKey(), JSON.stringify(seen)); } catch (e) { } };
    const sig = x => x.status + '|' + (x.tglUpdate || '') + '|' + (x.catatan || '');
    const unread = () => mine.filter(x => x.status !== 'baru' && seen[x.id] !== sig(x));
    function markAllSeen() { unread().forEach(x => { seen[x.id] = sig(x); }); saveSeen(); lastUnread = 0; renderUpdateCard(); renderNav(); }

    $('lap-kirim').addEventListener('click', async () => {
        const v = id => $(id).value.trim();
        if (!v('lap-nama')) { alert('Nama wajib diisi.'); return; }
        if (v('lap-isi').length < 10) { alert('Tulis penjelasan minimal 10 karakter ya.'); return; }
        if (!supabaseClient) { alert('Koneksi ke server belum siap. Coba lagi nanti.'); return; }
        const btn = $('lap-kirim'); btn.disabled = true;
        try {
            const list = await fetchLaporan(); // ambil data terbaru dulu supaya laporan lain tidak tertimpa
            list.unshift({ id: Date.now(), tgl: new Date().toISOString(), nama: v('lap-nama'), nim: currentUser.nim || v('lap-nim') || '-', kategori: v('lap-kategori'), lokasi: v('lap-lokasi') || '-', isi: v('lap-isi'), perangkat: navigator.userAgent.slice(0, 90), status: 'baru', catatan: '', tglUpdate: '' });
            await writeLaporan(list.slice(0, 300));
            $('lap-isi').value = ''; $('lap-lokasi').value = '';
            alert('Laporan terkirim. Pantau perkembangannya di Laporan Saya.');
            await refreshMine(false);
        } catch (e) { console.error(e); alert('Gagal mengirim laporan. Coba lagi sebentar lagi.'); }
        btn.disabled = false;
    });

    function renderMine() {
        const el = $('lap-mine'); if (!el) return;
        if (!mine.length) { el.innerHTML = '<p style="color:var(--text-muted);">Belum ada laporan. Laporan yang kamu kirim akan muncul di sini beserta perkembangannya.</p>'; return; }
        el.innerHTML = mine.map(x => {
            const i = x.status === 'selesai' ? 2 : x.status === 'proses' ? 1 : 0;
            return `<div class="lap-item s-${x.status}">
              <div class="lap-top"><span><span class="lap-cat">${esc(x.kategori)}</span> &nbsp;${esc(x.lokasi)}</span><span>${esc(fmt(x.tgl))}</span></div>
              <div class="trk">${['Terkirim', 'Diproses', 'Selesai'].map((t, k) => `<span class="${k <= i ? 'on' : ''}">${t}</span>`).join('')}</div>
              <div class="lap-body">${esc(x.isi)}</div>
              ${x.catatan ? `<div class="lap-note"><strong>Catatan admin:</strong> ${esc(x.catatan)}</div>` : ''}</div>`;
        }).join('');
    }

    function renderUpdateCard() {
        let c = $('lap-update-card'); const u = isGuest() ? unread() : [];
        if (!u.length) { if (c) c.remove(); return; }
        if (!c) {
            c = document.createElement('div'); c.id = 'lap-update-card'; c.className = 'upd-card';
            const ref = document.querySelector('#tab-home .grid-2-1');
            if (ref) ref.before(c); else if ($('tab-home')) $('tab-home').appendChild(c);   // cadangan bila struktur Beranda berbeda
        }
        c.innerHTML = `<h3>\ud83d\udd14 Update laporanmu (${u.length})</h3>
          ${u.map(x => `<div class="upd-row"><strong>${esc(x.kategori)}</strong> (${esc(x.lokasi)}): ${x.status === 'selesai' ? '\u2705 <strong>Selesai</strong>' : '\ud83d\udd35 <strong>Sedang diproses</strong>'}${x.catatan ? `<br><em>Catatan admin: ${esc(x.catatan)}</em>` : ''}</div>`).join('')}
          <div class="lap-acts"><button class="btn btn-primary btn-sm" id="upd-lihat">Lihat laporan saya</button><button class="btn btn-outline btn-sm" id="upd-baca">Tandai sudah dibaca</button></div>`;
        $('upd-lihat').onclick = () => window.switchTab('lapor', null);
        $('upd-baca').onclick = markAllSeen;
    }

    async function refreshMine(notify) {
        if (!isGuest() || !supabaseClient) return;
        try {
            loadSeen();
            mine = (await fetchLaporan()).filter(x => x.nim === currentUser.nim);
            const n = unread().length;
            if (n > 0 && (notify || n > lastUnread)) alert(`\ud83d\udd14 Ada ${n} update untuk laporanmu. Lihat di Beranda.`);
            lastUnread = n; renderMine(); renderUpdateCard(); renderNav();
        } catch (e) { console.error('Gagal memuat laporan:', e); }
    }

    // ---------- Admin: kelola laporan ----------
    function renderAdmin() {
        const all = dbData.laporan || [];
        adminBaru = all.filter(x => x.status !== 'selesai').length;
        document.querySelectorAll('.lap-filter').forEach(b => b.classList.toggle('active', b.dataset.f === filter));
        const shown = all.filter(x => filter === 'semua' || (filter === 'baru' ? x.status !== 'selesai' : x.status === 'selesai'));
        $('lap-list').innerHTML = shown.length ? shown.map(x => `
          <div class="lap-item s-${x.status}">
            <div class="lap-top"><span><span class="lap-cat">${esc(x.kategori)}</span> &nbsp;<strong>${esc(x.nama)}</strong> (${esc(x.nim)}) \u00b7 <strong>${esc(STAT[x.status] || x.status)}</strong></span><span>${esc(fmt(x.tgl))}</span></div>
            <small>Bagian: <strong>${esc(x.lokasi)}</strong></small>
            <div class="lap-body">${esc(x.isi)}</div>
            <small style="color:var(--text-muted)">${esc(x.perangkat)}</small>
            <input type="text" class="modern-input" style="margin-top:8px;" data-note="${x.id}" value="${esc(x.catatan || '')}" placeholder="Catatan untuk pelapor (opsional)">
            <div class="lap-acts">
              ${x.status !== 'proses' ? `<button class="btn btn-sm btn-outline" data-act="proses" data-id="${x.id}">\ud83d\udd35 Proses</button>` : ''}
              ${x.status !== 'selesai' ? `<button class="btn btn-sm btn-primary" data-act="selesai" data-id="${x.id}">\u2705 Selesai</button>` : ''}
              ${x.status !== 'baru' ? `<button class="btn btn-sm btn-outline" data-act="baru" data-id="${x.id}">\u21a9\ufe0f Buka lagi</button>` : ''}
              <button class="btn btn-sm btn-danger" data-act="del" data-id="${x.id}">Hapus</button>
            </div></div>`).join('') : '<p style="color:var(--text-muted);">Tidak ada laporan di kategori ini.</p>';
        renderNav();
    }

    async function refreshAdmin(notify) {
        if (!isAdmin() || !supabaseClient) return;
        try {
            dbData.laporan = await fetchLaporan();
            const baru = dbData.laporan.filter(x => x.status !== 'selesai').length;
            if (baru > 0 && (notify || baru > lastBaru)) alert(`\ud83d\udd14 Ada ${baru} laporan belum selesai. Buka Bantuan, Laporan Masuk.`);
            lastBaru = baru; renderAdmin();
        } catch (e) { console.error('Gagal memuat laporan:', e); }
    }

    async function mutate(fn) {
        try {
            const out = fn(await fetchLaporan());
            await writeLaporan(out);
            dbData.laporan = out; lastBaru = out.filter(x => x.status !== 'selesai').length; renderAdmin();
        } catch (e) { console.error(e); alert('Gagal memperbarui laporan.'); }
    }

    $('lap-list').addEventListener('click', e => {
        const b = e.target.closest('button[data-act]'); if (!b) return;
        const id = +b.dataset.id, act = b.dataset.act;
        if (act === 'del') { if (confirm('Hapus laporan ini secara permanen?')) mutate(l => l.filter(x => x.id !== id)); return; }
        const note = (document.querySelector(`[data-note="${id}"]`) || {}).value || '';
        mutate(l => l.map(x => x.id === id ? Object.assign({}, x, { status: act, catatan: note.trim(), tglUpdate: new Date().toISOString() }) : x));
    });
    document.querySelectorAll('.lap-filter').forEach(b => b.addEventListener('click', () => { filter = b.dataset.f; renderAdmin(); }));
    $('lap-refresh').addEventListener('click', () => refreshAdmin(false));

    // ---------- Saat login ----------
    const origLogin = window.finishLogin;
    window.finishLogin = function () {
        origLogin();
        curTab = 'home'; renderNav();
        if (poll) clearInterval(poll);
        if (isAdmin()) { refreshAdmin(true); poll = setInterval(() => refreshAdmin(false), 60000); }
        else if (isGuest()) {
            if ($('lap-nama')) $('lap-nama').value = currentUser.name || '';
            refreshMine(true); poll = setInterval(() => refreshMine(false), 60000);
        }
    };
    renderNav();
})();

// ==========================================================================
// BAGIAN 4 - CBT MODEL UJIAN (SATU SOAL PER HALAMAN) + HASIL TERSIMPAN + PROGRES + GOOGLE DRIVE
// ==========================================================================
(function () {
    const $ = id => document.getElementById(id);
    const esc = x => String(x == null ? '' : x).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
    const isGuest = () => typeof currentUser !== 'undefined' && currentUser && currentUser.role === 'guest';
    const L = ['A', 'B', 'C', 'D', 'E'];
    const JENIS = { 'cbt-ujian': 'CBT (Ujian)', 'cbt-latihan': 'CBT (Latihan)', 'isian': 'Soal Latihan' };
    const fmtTgl = t => new Date(t).toLocaleString('id-ID', { dateStyle: 'medium', timeStyle: 'short' });

    const st = document.createElement('style');
    st.textContent = `
    #cbt-question-container { scroll-margin-top: 170px; }
    .cbtx { display: grid; grid-template-columns: 1fr 290px; gap: 22px; align-items: start; }
    .cbtx-main { min-width: 0; }
    .cbtx-head { display: flex; justify-content: space-between; align-items: center; gap: 10px; flex-wrap: wrap; margin-bottom: 14px; }
    .cbtx-title { font-weight: 800; color: var(--primary); font-size: 17px; }
    button.option-label { width: 100%; text-align: left; font: inherit; color: inherit; }
    button.option-label:disabled { opacity: 1; cursor: default; }
    button.option-label.picked { border-color: var(--primary); background: var(--primary-light); }
    .cbtx-nav { display: flex; justify-content: space-between; gap: 10px; margin-top: 22px; flex-wrap: wrap; }
    .cbtx-side { background: var(--bg-base); border: 1px solid var(--border-color); border-radius: var(--radius-lg); padding: 16px; position: sticky; top: 150px; }
    .cbtx-side h4 { font-size: 15px; margin-bottom: 4px; }
    .cx-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(40px, 1fr)); gap: 6px; margin: 12px 0; max-height: 44vh; overflow-y: auto; padding: 2px; }
    .cx-btn { padding: 8px 0; border-radius: 8px; border: 1px solid var(--border-color); background: var(--bg-card); color: var(--text-main); font-weight: 700; font-size: 13px; cursor: pointer; position: relative; }
    .cx-btn.done { background: var(--primary); color: #fff; border-color: var(--primary); }
    .cx-btn.ok { background: #10b981; color: #fff; border-color: #10b981; }
    .cx-btn.bad { background: #ef4444; color: #fff; border-color: #ef4444; }
    .cx-btn.blank { background: var(--border-color); }
    .cx-btn.flag::after { content: ''; position: absolute; top: 2px; right: 2px; width: 9px; height: 9px; border-radius: 50%; background: var(--warning); border: 1px solid #fff; }
    .cx-btn.cur { outline: 3px solid var(--text-main); outline-offset: 1px; }
    .cx-legend { display: flex; flex-wrap: wrap; gap: 6px 14px; font-size: 12px; color: var(--text-muted); }
    .cx-legend i { display: inline-block; width: 12px; height: 12px; border-radius: 3px; margin-right: 4px; vertical-align: -1px; border: 1px solid var(--border-color); }
    .cx-stats { font-size: 13px; margin: 10px 0; }
    .cx-side-acts { display: flex; flex-direction: column; gap: 8px; margin-top: 10px; }
    .cx-toggle { display: none; }
    @media (max-width: 900px) { .cbtx { grid-template-columns: 1fr; } .cbtx-side { position: static; display: none; } .cbtx-side.open { display: block; } .cx-toggle { display: inline-flex; } }
    .apres { background: var(--primary); color: #fff; border-radius: var(--radius-lg); padding: 20px; text-align: center; margin-bottom: 16px; }
    .apres .big { font-size: 42px; } .apres h4 { font-size: 20px; margin: 4px 0; } .apres p { font-size: 14px; opacity: .95; margin: 0 0 8px; }
    .apres .cmp { font-weight: 700; background: rgba(255,255,255,.2); border-radius: 20px; display: inline-block; padding: 3px 14px; font-size: 13px; }
    .prog-stats { display: grid; grid-template-columns: repeat(auto-fit, minmax(130px, 1fr)); gap: 12px; margin-bottom: 18px; }
    .prog-stat { background: var(--bg-base); border: 1px solid var(--border-color); border-radius: var(--radius-md); padding: 14px; text-align: center; }
    .prog-stat b { display: block; font-size: 26px; color: var(--primary); } .prog-stat small { color: var(--text-muted); }
    .prog-chart { width: 100%; height: auto; background: var(--bg-base); border: 1px solid var(--border-color); border-radius: var(--radius-md); margin-bottom: 16px; }
    .prog-trend { background: var(--primary-light); border-radius: var(--radius-md); padding: 12px 16px; margin-bottom: 16px; font-weight: 600; }`;
    document.head.appendChild(st);

    // ================= Hasil tersimpan (per NIM) =================
    let myResults = [];
    const rKey = () => 'hasil_' + currentUser.nim;
    async function loadResults() {
        if (!isGuest() || !supabaseClient) return myResults;
        try {
            const { data, error } = await supabaseClient.from('portal_db').select('value').eq('key', rKey()).maybeSingle();
            if (error) throw error;
            let v = data && data.value;
            if (typeof v === 'string') { try { v = JSON.parse(v); } catch (e) { v = []; } }
            myResults = Array.isArray(v) ? v : [];
        } catch (e) { console.error('Gagal memuat hasil:', e); }
        return myResults;
    }
    async function saveResult(r) {
        if (!isGuest() || !supabaseClient) return;
        try {
            const cur = await loadResults();
            const next = cur.concat([r]).slice(-100);
            const { error } = await supabaseClient.from('portal_db').upsert({ key: rKey(), value: next }, { onConflict: 'key' });
            if (error) throw error;
            myResults = next;
        } catch (e) { console.error(e); alert('Hasil belum tersimpan ke server. Cek koneksi internetmu.'); }
    }
    function prevScore(jenis) {
        if (!isGuest()) return undefined;
        const a = myResults.filter(r => r.jenis === jenis);
        return a.length ? a[a.length - 1].skor : null;
    }
    function apresiasi(skor, prev) {
        let ico = '\ud83c\udf31', t = 'Terus berlatih!', m = 'Setiap latihan membuatmu lebih siap. Baca pembahasan soal yang salah, lalu coba lagi.';
        if (skor >= 85) { ico = '\ud83c\udfc6'; t = 'Luar biasa!'; m = 'Pemahamanmu sangat baik. Pertahankan, dan bantu temanmu yang masih belajar.'; }
        else if (skor >= 70) { ico = '\ud83d\udc4f'; t = 'Bagus sekali!'; m = 'Kamu sudah menguasai sebagian besar materi. Sedikit lagi menuju sempurna.'; }
        else if (skor >= 50) { ico = '\ud83d\udcaa'; t = 'Sudah di jalur yang benar!'; m = 'Fokus pada topik yang masih sering salah di rekomendasi belajar.'; }
        let cmp = '';
        if (prev === null) cmp = '\ud83c\udfaf Ini pengerjaan pertamamu, jadikan patokan untuk berikutnya';
        else if (prev !== undefined) { const d = skor - prev; cmp = d > 0 ? `\ud83d\udcc8 Naik ${d} poin dari pengerjaan sebelumnya` : d < 0 ? `\ud83d\udcc9 Turun ${-d} poin dari pengerjaan sebelumnya` : '\u2796 Sama dengan pengerjaan sebelumnya'; }
        return `<div class="apres"><div class="big">${ico}</div><h4>${t}</h4><p>${m}</p>${cmp ? `<span class="cmp">${cmp}</span>` : ''}</div>`;
    }

    // ================= CBT satu soal per halaman =================
    let cbt = null, timer = null;
    const leaveGuard = e => { e.preventDefault(); e.returnValue = ''; };
    const active = () => cbt && $('cbt-active-area') && $('cbt-active-area').style.display === 'block';

    window.startCBT = function (mode) {
        if (cbtStarted) return;
        const bank = dbData.cbt_soal || [];
        if (!bank.length) { alert('Soal CBT belum tersedia di database (key: cbt_soal).'); return; }
        const qs = bank.slice();
        for (let i = qs.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [qs[i], qs[j]] = [qs[j], qs[i]]; }
        cbt = { mode, qs: qs.slice(0, 300), idx: 0, ans: {}, flag: {}, chk: {}, leaves: 0, away: false, review: false, side: false, startedAt: Date.now(), endAt: mode === 'exam' ? Date.now() + EXAM_DURATION * 1000 : 0 };
        cbtStarted = true; cbtMode = mode; cbtTimeInSeconds = mode === 'exam' ? EXAM_DURATION : 0;
        const tm = $('cbt-timer'); tm.style.display = mode === 'exam' ? '' : 'none'; tm.textContent = cbtFormatTime(cbtTimeInSeconds);
        $('cbt-start-card').style.display = 'none'; $('cbt-result-card').style.display = 'none'; $('cbt-active-area').style.display = 'block';
        const ft = document.querySelector('#cbt-active-area .cbt-footer'); if (ft) ft.style.display = 'none';
        if (timer) clearInterval(timer);
        if (mode === 'exam') timer = setInterval(tick, 500);
        window.addEventListener('beforeunload', leaveGuard);
        loadResults();
        renderCbt(); window.scrollTo({ top: 0 });
    };

    function tick() {
        if (!cbt || cbt.mode !== 'exam') return;
        const rem = Math.max(0, Math.ceil((cbt.endAt - Date.now()) / 1000));
        cbtTimeInSeconds = rem; $('cbt-timer').textContent = cbtFormatTime(rem); document.querySelectorAll('[data-timer]').forEach(e => { e.textContent = cbtFormatTime(rem); });
        if (rem <= 0) { clearInterval(timer); timer = null; alert('\u23f0 Waktu habis! Jawaban dikumpulkan otomatis.'); finish(); }
    }

    // Perbarui isi kontainer tanpa membongkar ulang semua elemen (mencegah layar berkedip & gambar dimuat ulang)
    function morphInto(root, html) {
        const t = document.createElement('div'); t.innerHTML = html;
        (function sync(a, b) {
            const ac = Array.from(a.childNodes), bc = Array.from(b.childNodes), max = Math.max(ac.length, bc.length);
            for (let i = 0; i < max; i++) {
                const x = ac[i], y = bc[i];
                if (!y) { a.removeChild(x); continue; }
                if (!x) { a.appendChild(y.cloneNode(true)); continue; }
                if (x.nodeType !== y.nodeType || x.nodeName !== y.nodeName) { a.replaceChild(y.cloneNode(true), x); continue; }
                if (x.nodeType === 3) { if (x.nodeValue !== y.nodeValue) x.nodeValue = y.nodeValue; continue; }
                if (x.nodeType !== 1) continue;
                Array.from(x.attributes).forEach(at => { if (!y.hasAttribute(at.name)) x.removeAttribute(at.name); });
                Array.from(y.attributes).forEach(at => { if (x.getAttribute(at.name) !== at.value) x.setAttribute(at.name, at.value); });
                sync(x, y);
            }
        })(root, t);
    }
    function renderCbt() {
        const c = cbt, q = c.qs[c.idx], n = c.qs.length, ans = c.ans[q.id], rv = c.review, pr = c.mode === 'practice';
        // Mode latihan: jawaban disimpan dulu, benar/salah baru tampil setelah "Periksa jawaban"
        const reveal = rv || (pr && !!c.chk[q.id]);
        const opts = q.options.map((o, i) => {
            let cls = 'option-label';
            if (reveal) { if (o === q.answer) cls += ' correct-answer'; else if (o === ans) cls += ' wrong-answer'; }
            else if (ans === o) cls += ' picked';
            return `<li><button type="button" class="${cls}" data-opt="${i}"${reveal ? ' disabled' : ''}><span class="option-text"><strong>${L[i]}.</strong> ${esc(o)}</span></button></li>`;
        }).join('');
        let fb = '';
        if (reveal) {
            const ok = ans === q.answer;
            const head = ans === undefined ? '\u26aa <strong>Tidak dijawab.</strong>' : ok ? '\u2705 <strong>Benar!</strong>' : '\u274c <strong>Salah.</strong>';
            fb = `<div class="cbt-feedback ${ok ? 'feedback-success' : 'feedback-danger'}" style="display:block;">${head}${ok ? '' : ` Jawaban benar: <strong>${esc(q.answer)}</strong>`}${rv && q.topic ? `<br><small>Topik: ${esc(q.topic)}</small>` : ''}<br><br><em>Pembahasan:</em> ${esc(cleanText(q.explanation || 'Belum ada pembahasan untuk soal ini.'))}</div>`;
        }
        const img = q.image ? `<div class="cbt-image-container"><img src="${esc(q.image)}" class="cbt-image" alt="Ilustrasi soal" referrerpolicy="no-referrer" onerror="this.style.display='none'"><small style="display:block;color:var(--text-muted);margin-top:6px;font-size:11px;">${esc(q.image_credit || '')}</small></div>` : '';

        const answered = Object.keys(c.ans).length, flagged = Object.keys(c.flag).length;
        const grid = c.qs.map((x, i) => {
            const a = c.ans[x.id]; let s = '';
            if (rv) s = a === undefined ? 'blank' : a === x.answer ? 'ok' : 'bad';
            else if (pr && c.chk[x.id]) s = a === x.answer ? 'ok' : 'bad';
            else if (a !== undefined) s = 'done';
            return `<button type="button" class="cx-btn ${s}${c.flag[x.id] ? ' flag' : ''}${i === c.idx ? ' cur' : ''}" data-go="${i}" aria-label="Soal ${i + 1}">${i + 1}</button>`;
        }).join('');
        const sw = (bg, t) => `<span><i style="background:${bg}"></i>${t}</span>`;
        const legend = rv ? sw('#10b981', 'Benar') + sw('#ef4444', 'Salah') + sw('var(--border-color)', 'Kosong')
            : pr ? sw('var(--bg-card)', 'Belum') + sw('var(--primary)', 'Terjawab (belum diperiksa)') + sw('#10b981', 'Benar') + sw('#ef4444', 'Salah') + sw('var(--warning)', 'Ragu')
                : sw('var(--bg-card)', 'Belum dikerjakan') + sw('var(--primary)', 'Sudah dijawab') + sw('var(--warning)', 'Ragu-ragu');
        const stats = rv ? `Review: ${Object.keys(c.ans).filter(id => { const x = c.qs.find(y => String(y.id) === id); return x && c.ans[id] === x.answer; }).length} benar dari ${n} soal`
            : `Terjawab <strong>${answered}</strong> \u00b7 Ragu <strong>${flagged}</strong> \u00b7 Belum <strong>${n - answered}</strong>`;
        const acts = rv ? '<button class="btn btn-primary" data-act="back">\u2190 Kembali ke laporan</button>'
            : `<button class="btn btn-outline" data-act="blank">\u23ed Ke soal belum dijawab</button><button class="btn btn-primary" data-act="submit">${c.mode === 'exam' ? '\ud83d\udce4 Kumpulkan Jawaban' : '\u2705 Selesai Latihan'}</button>`;

        const _cbtHtml = `
        <div class="cbtx">
          <div class="cbtx-main">
            <div class="cbtx-head">
              <span class="cbtx-title">${rv ? '\ud83d\udcd6 Review \u00b7 ' : ''}Soal ${c.idx + 1} dari ${n}</span>
              <span style="display:flex;gap:8px;flex-wrap:wrap;">
                <button class="btn btn-outline btn-sm" data-act="exit">\ud83c\udfe0 Beranda CBT</button>
                <button class="btn btn-outline btn-sm cx-toggle" data-act="side">\ud83d\udccb Daftar soal</button>
                ${rv ? '' : `<button class="btn btn-outline btn-sm" data-act="flag">${c.flag[q.id] ? '\ud83d\udea9 Ragu-ragu (klik untuk batal)' : '\ud83c\udff3\ufe0f Tandai ragu-ragu'}</button>`}
              </span>
            </div>
            <div class="q-text">${q.text != null ? q.text : esc(q.question)}</div>
            ${img}
            <ul class="options">${opts}</ul>
            ${fb}
            <div class="cbtx-nav">
              <button class="btn btn-outline" data-act="prev"${c.idx === 0 ? ' disabled' : ''}>\u25c0 Sebelumnya</button>
              ${c.mode === 'exam' && !rv ? `<span class="cbtx-time" data-timer>${cbtFormatTime(cbtTimeInSeconds)}</span>` : ''}
              ${pr && !rv ? `<button class="btn btn-primary" data-act="check"${ans === undefined || c.chk[q.id] ? ' disabled' : ''}>\u2714 Periksa jawaban</button>` : ''}
              <button class="btn btn-primary" data-act="next"${c.idx === n - 1 ? ' disabled' : ''}>Berikutnya \u25b6</button>
            </div>
          </div>
          <aside class="cbtx-side${c.side ? ' open' : ''}">
            <div class="cx-sidehead"><h4>Daftar Soal</h4><button type="button" class="btn btn-outline btn-sm cx-close" data-act="side">\u2715 Tutup</button></div>
            <div class="cx-legend">${legend}</div>
            <div class="cx-grid">${grid}</div>
            <div class="cx-stats">${stats}</div>
            <div class="cx-side-acts">${acts}</div>
          </aside>
        </div>`;
        morphInto($('cbt-question-container'), _cbtHtml);
    }

    function go(i) {
        if (!cbt) return;
        cbt.idx = Math.max(0, Math.min(cbt.qs.length - 1, i));
        if (window.innerWidth <= 900) cbt.side = false;   // di HP daftar soal menutup setelah memilih nomor
        renderCbt();
        const nx = cbt.qs[cbt.idx + 1]; if (nx && nx.image) { new Image().src = nx.image; }
        const _ce = $('cbt-question-container'), _top = _ce.getBoundingClientRect().top;
        if (_top < 80 || _top > window.innerHeight * 0.6) _ce.scrollIntoView({ behavior: 'auto', block: 'start' });
    }
    // Memilih jawaban hanya menyimpannya (bisa diganti atau dibatalkan dengan klik lagi)
    function pick(i) {
        if (!cbt || cbt.review) return;
        const c = cbt, q = c.qs[c.idx];
        const o = q.options[i]; if (o === undefined) return;
        if (c.mode === 'practice' && c.chk[q.id]) return;      // sudah diperiksa: terkunci
        if (c.ans[q.id] === o) delete c.ans[q.id]; else c.ans[q.id] = o;
        renderCbt();
    }
    function checkAns() {
        if (!cbt || cbt.mode !== 'practice' || cbt.review) return;
        const q = cbt.qs[cbt.idx];
        if (cbt.ans[q.id] === undefined) { alert('Pilih jawaban dulu.'); return; }
        cbt.chk[q.id] = true; renderCbt();
    }
    function exitCbt() {
        if (!cbt) return;
        if (!cbt.review && !confirm(cbt.mode === 'exam'
            ? 'Keluar dari CBT? Ujian dibatalkan, jawabanmu tidak dinilai dan tidak tersimpan.'
            : 'Kembali ke beranda CBT? Latihan ini tidak dinilai dan tidak tersimpan.')) return;
        window.resetCBT();   // kembali ke kartu pilihan mode
    }
    function toggleFlag() { const q = cbt.qs[cbt.idx]; if (cbt.flag[q.id]) delete cbt.flag[q.id]; else cbt.flag[q.id] = true; renderCbt(); }
    function jumpBlank() {
        const n = cbt.qs.length;
        for (let k = 1; k <= n; k++) { const i = (cbt.idx + k) % n; if (cbt.ans[cbt.qs[i].id] === undefined) { go(i); return; } }
        alert('Semua soal sudah dijawab \ud83c\udf89');
    }

    $('cbt-question-container').addEventListener('click', e => {
        if (!cbt) return;
        const o = e.target.closest('[data-opt]'); if (o) { pick(+o.dataset.opt); return; }
        const g = e.target.closest('[data-go]'); if (g) { go(+g.dataset.go); return; }
        const a = e.target.closest('[data-act]'); if (!a) return;
        const act = a.dataset.act;
        if (act === 'prev') go(cbt.idx - 1);
        else if (act === 'next') go(cbt.idx + 1);
        else if (act === 'flag') toggleFlag();
        else if (act === 'blank') jumpBlank();
        else if (act === 'submit') window.submitCBT();
        else if (act === 'back') showReport();
        else if (act === 'check') checkAns();
        else if (act === 'exit') exitCbt();
        else if (act === 'side') { cbt.side = !cbt.side; renderCbt(); }
    });

    document.addEventListener('keydown', e => {
        if (!active() || e.ctrlKey || e.metaKey || e.altKey) return;
        const tg = e.target.tagName; if (tg === 'INPUT' || tg === 'TEXTAREA' || tg === 'SELECT') return;
        const k = e.key.toLowerCase();
        if (k === 'arrowright') { go(cbt.idx + 1); e.preventDefault(); }
        else if (k === 'arrowleft') { go(cbt.idx - 1); e.preventDefault(); }
        else if (k === 'f' && !cbt.review) toggleFlag();
        else if (k.length === 1) { const n = 'abcde'.indexOf(k) >= 0 ? 'abcde'.indexOf(k) : '12345'.indexOf(k); if (n >= 0) pick(n); }
    });

    // Mode ujian: catat berapa kali peserta meninggalkan halaman (browser tidak bisa mencegahnya)
    document.addEventListener('visibilitychange', () => {
        if (!cbt || cbt.mode !== 'exam' || !cbtStarted) return;
        if (document.hidden) { cbt.leaves++; cbt.away = true; }
        else if (cbt.away) { cbt.away = false; alert(`\u26a0\ufe0f Kamu meninggalkan halaman ujian (${cbt.leaves}\u00d7). Tetap fokus di CBT ya.`); }
    });

    window.submitCBT = function () {
        if (!cbt || cbt.review) return;
        const n = cbt.qs.length, done = Object.keys(cbt.ans).length, fl = Object.keys(cbt.flag).length;
        const verb = cbt.mode === 'exam' ? 'mengumpulkan' : 'menyelesaikan';
        const msg = done < n ? `Kamu baru menjawab ${done} dari ${n} soal${fl ? ` dan menandai ${fl} soal ragu-ragu` : ''}. Yakin ingin ${verb}?`
            : `Semua soal sudah dijawab${fl ? ` (${fl} ditandai ragu-ragu)` : ''}. Yakin ingin ${verb}?`;
        if (!confirm(msg)) return;
        finish();
    };

    function finish() {
        if (!cbt) return;
        if (timer) { clearInterval(timer); timer = null; }
        window.removeEventListener('beforeunload', leaveGuard);
        cbtStarted = false;
        const c = cbt, n = c.qs.length;
        let benar = 0, salah = 0, kosong = 0; const wrong = {};
        c.qs.forEach(q => {
            const a = c.ans[q.id];
            if (a === undefined) kosong++; else if (a === q.answer) benar++; else salah++;
            if (a !== q.answer && q.topic) wrong[q.topic] = (wrong[q.topic] || 0) + 1;
        });
        const skor = n ? Math.round(benar / n * 100) : 0;
        const durasi = Math.min(Math.round((Date.now() - c.startedAt) / 1000), c.mode === 'exam' ? EXAM_DURATION : 1e9);
        const jenis = c.mode === 'exam' ? 'cbt-ujian' : 'cbt-latihan';
        c.result = { benar, salah, kosong, skor, durasi, wrong, jenis, leaves: c.leaves || 0, prev: prevScore(jenis) };
        if (isGuest()) saveResult({ t: Date.now(), jenis, skor, benar, total: n, kosong, durasi, wrong });
        showReport();
    }

    function showReport() {
        const c = cbt; if (!c || !c.result) return;
        c.review = false; const r = c.result;
        const topics = Object.entries(r.wrong).sort((a, b) => b[1] - a[1]);
        $('cbt-report-content').innerHTML = `
          ${apresiasi(r.skor, r.prev)}
          <div class="report-score"><h4>Nilai Akhir</h4><div class="score-number">${r.skor}</div><small style="color:var(--text-muted);">Skala 0 - 100 \u00b7 ${c.mode === 'exam' ? 'Mode CBT' : 'Mode Latihan'}</small></div>
          <div class="report-row"><span>Jawaban Benar</span><span class="report-value report-correct">${r.benar} Soal</span></div>
          <div class="report-row"><span>Jawaban Salah</span><span class="report-value report-wrong">${r.salah} Soal</span></div>
          <div class="report-row"><span>Tidak Dijawab</span><span class="report-value">${r.kosong} Soal</span></div>
          <div class="report-row"><span>Waktu Pengerjaan</span><span class="report-value">${cbtFormatTime(r.durasi)}</span></div>
          ${r.leaves ? `<div class="report-row"><span>Keluar dari halaman ujian</span><span class="report-value report-wrong">${r.leaves}\u00d7</span></div>` : ''}
          ${topics.length ? `<div class="report-recommendation"><h5>\ud83d\udcda Rekomendasi Belajar (Fokus Tingkatkan):</h5><ul>${topics.map(([t, k]) => `<li><strong>${esc(t)}</strong> (${k} soal)</li>`).join('')}</ul></div>`
                : `<div class="report-recommendation" style="background:#ecfdf5;border-color:#10b981;"><h5 style="color:#065f46;">\ud83c\udf1f Luar Biasa!</h5><ul style="color:#065f46;"><li>Semua jawabanmu benar.</li></ul></div>`}
          <div class="lap-acts" style="margin-top:18px;justify-content:center;">
            <button class="btn btn-primary" data-rep="review">\ud83d\udcd6 Review &amp; Pembahasan</button>
            <button class="btn btn-outline" data-rep="progres">\ud83d\udcc8 Lihat Progres</button>
          </div>
          ${isGuest() ? '<p style="font-size:12px;color:var(--text-muted);margin-top:12px;text-align:center;">Hasil ini tersimpan otomatis di akunmu.</p>' : ''}`;
        $('cbt-active-area').style.display = 'none'; $('cbt-result-card').style.display = 'block';
        window.scrollTo({ top: 0 });
    }

    $('cbt-report-content').addEventListener('click', e => {
        const b = e.target.closest('[data-rep]'); if (!b || !cbt) return;
        if (b.dataset.rep === 'review') { cbt.review = true; cbt.idx = 0; $('cbt-result-card').style.display = 'none'; $('cbt-active-area').style.display = 'block'; renderCbt(); window.scrollTo({ top: 0 }); }
        else window.switchTab('progres', null);
    });

    window.resetCBT = function () {
        if (timer) { clearInterval(timer); timer = null; }
        window.removeEventListener('beforeunload', leaveGuard);
        cbt = null; cbtStarted = false; cbtTimeInSeconds = 0;
        const tm = $('cbt-timer'); tm.style.display = ''; tm.textContent = '00:00:00'; tm.classList.remove('cbt-timer-warn');
        $('cbt-start-card').style.display = 'block'; $('cbt-active-area').style.display = 'none'; $('cbt-result-card').style.display = 'none';
        $('cbt-question-container').innerHTML = '';
    };

    // ================= Soal isian: apresiasi + simpan hasil =================
    const origSubmitQuiz = window.submitQuiz;
    window.submitQuiz = function () {
        origSubmitQuiz();
        const total = dbData.soal.length, benar = document.querySelectorAll('#soal-cards-container .feedback-success').length;
        const skor = total ? Math.round(benar / total * 100) : 0;
        const card = $('quiz-result-card');
        card.querySelectorAll('.apres').forEach(x => x.remove());
        card.insertAdjacentHTML('afterbegin', apresiasi(skor, prevScore('isian')));
        if (isGuest()) saveResult({ t: Date.now(), jenis: 'isian', skor, benar, total, kosong: total - document.querySelectorAll('#soal-cards-container .feedback-success, #soal-cards-container .feedback-danger').length, durasi: 0, wrong: {} });
    };

    // ================= Halaman Progres =================
    $('tab-lapor').insertAdjacentHTML('afterend', `
    <div id="tab-progres" class="tab-content" style="display:none;">
      <div class="card">
        <div class="card-header flex-between"><h3 class="card-title">\ud83d\udcc8 Progres Belajar Saya</h3>
          <select id="prog-filter" class="modern-input" style="width:auto;margin:0;"><option value="all">Semua pengerjaan</option><option value="cbt-ujian">CBT (Ujian)</option><option value="cbt-latihan">CBT (Latihan)</option><option value="isian">Soal Latihan</option></select></div>
        <div id="progres-body"></div>
      </div>
    </div>`);

    function chart(arr) {
        const pts = arr.slice(-20), W = 640, H = 200, P = 30;
        const x = i => P + (pts.length === 1 ? (W - 2 * P) / 2 : i * (W - 2 * P) / (pts.length - 1));
        const y = v => H - P - (v / 100) * (H - 2 * P);
        const grid = [0, 50, 100].map(v => `<line x1="${P}" x2="${W - P}" y1="${y(v)}" y2="${y(v)}" style="stroke:var(--border-color)"/><text x="4" y="${y(v) + 4}" style="fill:var(--text-muted);font-size:11px">${v}</text>`).join('');
        const line = pts.map((r, i) => `${x(i).toFixed(1)},${y(r.skor).toFixed(1)}`).join(' ');
        const dots = pts.map((r, i) => `<circle cx="${x(i).toFixed(1)}" cy="${y(r.skor).toFixed(1)}" r="5" style="fill:var(--primary)"><title>${esc(fmtTgl(r.t))}: ${r.skor}</title></circle><text x="${x(i).toFixed(1)}" y="${(y(r.skor) - 10).toFixed(1)}" text-anchor="middle" style="fill:var(--text-main);font-size:11px;font-weight:700">${r.skor}</text>`).join('');
        return `<svg class="prog-chart" viewBox="0 0 ${W} ${H}" role="img" aria-label="Grafik nilai dari waktu ke waktu">${grid}<polyline points="${line}" style="fill:none;stroke:var(--primary);stroke-width:3"/>${dots}</svg>`;
    }

    function renderProgress() {
        const el = $('progres-body');
        if (!isGuest()) { el.innerHTML = '<p style="color:var(--text-muted);">Halaman ini menampilkan progres belajar mahasiswa setelah mengerjakan soal.</p>'; return; }
        const f = $('prog-filter').value;
        const arr = myResults.filter(r => f === 'all' || r.jenis === f).sort((a, b) => a.t - b.t);
        if (!arr.length) { el.innerHTML = '<div class="empty-state"><div class="empty-icon">\ud83c\udf31</div><h3>Belum ada hasil</h3><p>Kerjakan CBT atau Soal Latihan. Nilaimu otomatis tersimpan di sini supaya kamu bisa melihat peningkatannya.</p></div>'; return; }
        const avg = a => a.length ? Math.round(a.reduce((s, r) => s + r.skor, 0) / a.length) : 0;
        const last = arr[arr.length - 1], best = Math.max(...arr.map(r => r.skor));
        let trend = 'Kerjakan satu sesi lagi untuk melihat perbandingannya.';
        if (arr.length >= 2) {
            const d = last.skor - arr[arr.length - 2].skor;
            trend = d > 0 ? `\ud83d\udcc8 Nilai terakhirmu naik ${d} poin dari sebelumnya. Pertahankan!` : d < 0 ? `\ud83d\udcc9 Nilai terakhirmu turun ${-d} poin dari sebelumnya. Cek pembahasan soal yang salah.` : '\u2796 Nilai terakhirmu sama dengan sebelumnya.';
            if (arr.length >= 4) { const a1 = avg(arr.slice(-3)), a0 = avg(arr.slice(Math.max(0, arr.length - 6), arr.length - 3)); const dd = a1 - a0; trend += ` Rata-rata 3 terakhir ${dd >= 0 ? 'naik' : 'turun'} ${Math.abs(dd)} poin dibanding 3 sebelumnya.`; }
        }
        const wrongAgg = {}; arr.forEach(r => Object.entries(r.wrong || {}).forEach(([t, k]) => { wrongAgg[t] = (wrongAgg[t] || 0) + k; }));
        const weak = Object.entries(wrongAgg).sort((a, b) => b[1] - a[1]).slice(0, 5);
        el.innerHTML = `
          <div class="prog-stats">
            <div class="prog-stat"><b>${arr.length}</b><small>Pengerjaan</small></div>
            <div class="prog-stat"><b>${avg(arr)}</b><small>Rata-rata</small></div>
            <div class="prog-stat"><b>${best}</b><small>Terbaik</small></div>
            <div class="prog-stat"><b>${last.skor}</b><small>Terakhir</small></div>
          </div>
          <div class="prog-trend">${trend}</div>
          ${chart(arr)}
          ${weak.length ? `<div class="report-recommendation" style="margin-bottom:16px;"><h5>\ud83c\udfaf Topik yang perlu diperkuat</h5><ul>${weak.map(([t, k]) => `<li><strong>${esc(t)}</strong> (${k} kali salah)</li>`).join('')}</ul></div>` : ''}
          <div class="table-responsive"><table class="modern-table"><thead><tr><th>Tanggal</th><th>Jenis</th><th>Nilai</th><th>Benar</th><th>Waktu</th></tr></thead><tbody>
            ${arr.slice().reverse().slice(0, 10).map(r => `<tr><td data-label="Tanggal">${esc(fmtTgl(r.t))}</td><td data-label="Jenis">${esc(JENIS[r.jenis] || r.jenis)}</td><td data-label="Nilai"><strong>${r.skor}</strong></td><td data-label="Benar">${r.benar}/${r.total}</td><td data-label="Waktu">${r.durasi ? cbtFormatTime(r.durasi) : '-'}</td></tr>`).join('')}
          </tbody></table></div>`;
    }
    $('prog-filter').addEventListener('change', renderProgress);

    const osw = window.switchTab;
    window.switchTab = async function (t, b) {
        osw(t, b);
        if (t === 'progres') { if (isGuest()) { $('progres-body').innerHTML = '<p>Memuat...</p>'; await loadResults(); } renderProgress(); }
    };
    const olog = window.finishLogin;
    window.finishLogin = function () { olog(); if (isGuest()) loadResults(); };

    // ================= Google Drive: pratinjau di portal =================
    function driveInfo(u) {
        let m;
        if ((m = u.match(/drive\.google\.com\/drive\/(?:u\/\d+\/)?folders\/([\w-]+)/))) return { open: u, embed: `https://drive.google.com/embeddedfolderview?id=${m[1]}#list`, download: null };
        if ((m = u.match(/drive\.google\.com\/file\/d\/([\w-]+)/)) || (m = u.match(/drive\.google\.com\/(?:open|uc)\?(?:[^#]*&)?id=([\w-]+)/)))
            return { open: `https://drive.google.com/file/d/${m[1]}/view`, embed: `https://drive.google.com/file/d/${m[1]}/preview`, download: `https://drive.google.com/uc?export=download&id=${m[1]}` };
        if ((m = u.match(/docs\.google\.com\/(document|presentation|spreadsheets)\/d\/([\w-]+)/))) return { open: u, embed: `https://docs.google.com/${m[1]}/d/${m[2]}/preview`, download: null };
        return null;
    }
    function openDrive(info) {
        openPreviewModal(info.embed);
        $('preview-title').textContent = 'Pratinjau berkas';
        let bar = $('preview-links');
        if (!bar) { bar = document.createElement('div'); bar.id = 'preview-links'; bar.style.cssText = 'padding:8px 20px;display:flex;gap:16px;font-size:13px;border-bottom:1px solid var(--border-color);'; document.querySelector('#preview-modal .modal-header').after(bar); }
        bar.innerHTML = `<a href="${esc(info.open)}" target="_blank" rel="noopener">\u2197 Buka di Drive</a>${info.download ? `<a href="${esc(info.download)}" target="_blank" rel="noopener">\u2b07 Unduh</a>` : ''}`;
    }
    function wireDrive() {
        document.querySelectorAll('#main-app a[href*="google.com"], #main-app a[href*="youtu"]').forEach(a => {
            if (a.dataset.drive) return;
            const href = a.getAttribute('href') || '';
            const info = driveInfo(href), yt = typeof a9YtId === 'function' && a9YtId(href);
            if (!info && !yt) return;
            a.dataset.drive = '1';
            a.addEventListener('click', e => {
                e.preventDefault();
                if (window.openViewer) window.openViewer({ url: href, title: (a.textContent || '').trim() || 'Berkas' }); else if (info) openDrive(info);
            });
        });
    }
    const orr = window.renderAll;
    window.renderAll = function () { orr(); try { wireDrive(); } catch (e) { } };
    window.wireDriveAll = wireDrive;

    ['t-link-manual', 'lab-link-manual', 'skills-link-manual', 'tut-link-manual', 'm-link-manual'].forEach(id => {
        const el = $(id); if (!el) return;
        el.placeholder = 'Link Google Drive / URL lainnya';
        el.insertAdjacentHTML('afterend', '<small style="display:block;color:var(--text-muted);margin:-4px 0 10px;">\ud83d\udca1 File besar? Upload ke Google Drive, bagikan "Siapa saja yang memiliki link" (Pelihat), lalu tempel link-nya di sini. Lihat Bantuan, Panduan, Panduan Admin.</small>');
    });
    window.renderAll();
})();

// ==========================================================================
// BAGIAN 5 - JADWAL, FOLDER & FILTER MATERI, PROGRES MAHASISWA UNTUK ADMIN
// ==========================================================================
(function () {
    const $ = id => document.getElementById(id);
    const esc = x => String(x == null ? '' : x).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
    const isAdmin = () => typeof currentUser !== 'undefined' && currentUser && currentUser.role === 'admin';
    const fmtTgl = t => new Date(t).toLocaleString('id-ID', { dateStyle: 'medium', timeStyle: 'short' });
    const JENIS = { 'cbt-ujian': 'CBT (Ujian)', 'cbt-latihan': 'CBT (Latihan)', 'isian': 'Soal Latihan' };

    const st = document.createElement('style');
    st.textContent = `
    .chips { display: flex; gap: 8px; flex-wrap: wrap; margin-bottom: 14px; }
    .chip { border: 1px solid var(--border-color); background: var(--bg-card); color: var(--text-main); padding: 6px 16px; border-radius: 50px; font-weight: 600; font-size: 13px; cursor: pointer; }
    .chip.active { background: var(--primary); color: #fff; border-color: var(--primary); }
    .jd { border: 1px solid var(--border-color); border-radius: var(--radius-lg); padding: 14px 18px; margin-bottom: 12px; background: var(--bg-base); }
    .jd.today { border-color: var(--primary); box-shadow: var(--shadow-glow); background: var(--primary-light); }
    .jd-head { display: flex; align-items: center; gap: 10px; margin-bottom: 8px; flex-wrap: wrap; }
    .jd-tag { background: var(--primary); color: #fff; border-radius: 20px; padding: 1px 10px; font-size: 12px; font-weight: 700; }
    .jd-row { display: grid; grid-template-columns: 110px 1fr; gap: 10px; padding: 7px 0; border-top: 1px dashed var(--border-color); font-size: 14px; }
    .jd-jam { color: var(--primary); font-weight: 700; font-variant-numeric: tabular-nums; }
    .fv-bar { display: grid; grid-template-columns: 1fr 220px; gap: 10px; margin-bottom: 6px; }
    .fv-crumb { font-size: 14px; margin-bottom: 12px; color: var(--text-muted); min-height: 22px; }
    .fv-crumb a { color: var(--primary); cursor: pointer; font-weight: 600; }
    .fv-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(190px, 1fr)); gap: 14px; }
    .fv-folder { background: var(--bg-base); border: 1px solid var(--border-color); border-radius: var(--radius-lg); padding: 18px 14px; text-align: center; cursor: pointer; font: inherit; color: var(--text-main); }
    .fv-folder:hover { border-color: var(--primary); background: var(--primary-light); transform: translateY(-2px); }
    .fv-folder .ico { font-size: 40px; display: block; }
    .fv-folder strong { display: block; margin: 6px 0 2px; font-size: 14px; word-break: break-word; }
    .fv-folder small { color: var(--text-muted); }
    .fv-file { display: flex; align-items: center; gap: 12px; padding: 12px 14px; border: 1px solid var(--border-color); border-radius: var(--radius-md); margin-bottom: 8px; background: var(--bg-base); }
    .fv-file .ico { font-size: 26px; }
    .fv-meta { flex: 1; min-width: 0; } .fv-meta strong { display: block; word-break: break-word; } .fv-meta small { color: var(--text-muted); }
    .pa-trend-up { color: #10b981; font-weight: 700; } .pa-trend-down { color: #ef4444; font-weight: 700; }
    .jd-moved { display: block; font-size: 12px; color: var(--warning); font-weight: 600; margin-top: 2px; }
    .jd-mv { margin-top: 6px; min-height: 32px; padding: 4px 12px; font-size: 12px; }
    @media (max-width: 768px) { .fv-bar { grid-template-columns: 1fr; } .jd-row { grid-template-columns: 1fr; gap: 2px; } }`;
    document.head.appendChild(st);

    // ======================= JADWAL =======================
    const MON = { jan: 0, feb: 1, mar: 2, apr: 3, mei: 4, may: 4, jun: 5, jul: 6, agu: 7, aug: 7, sep: 8, okt: 9, oct: 9, nov: 10, des: 11, dec: 11 };
    function parseTgl(t) {
        const m = String(t).match(/(\d{1,2})[-\s]([A-Za-z]{3})[a-z]*[-\s](\d{2,4})/); if (!m) return null;
        const mo = MON[m[2].toLowerCase()]; if (mo === undefined) return null;
        let y = +m[3]; if (y < 100) y += 2000; return new Date(y, mo, +m[1]);
    }
    const sod = d => new Date(d.getFullYear(), d.getMonth(), d.getDate());
    let jView = 'dekat';

    const jCard = $('tab-jadwal').querySelector('.card');
    jCard.querySelector('.table-responsive').style.display = 'none';
    jCard.querySelector('.card-title').textContent = '\ud83d\udcc5 Jadwal Kuliah';
    jCard.querySelector('.card-header').insertAdjacentHTML('afterend', `
      <div class="chips" id="jd-chips"><button class="chip active" data-v="dekat">Hari ini &amp; besok</button><button class="chip" data-v="minggu">Minggu ini</button><button class="chip" data-v="semua">Semua</button></div>
      <input type="search" id="jd-search" class="modern-input" placeholder="\ud83d\udd0e Cari kegiatan, dosen, atau hari (contoh: Tutor, Anatomi, Selasa)">
      <div id="jd-view"></div>
      <details class="admin-form-box" style="margin-top:20px;"><summary style="cursor:pointer;font-weight:700;">\u2699\ufe0f Admin: ganti seluruh jadwal (tempel JSON)</summary>
        <p style="font-size:13px;color:var(--text-muted);margin:8px 0;">Tempel isi JSON jadwal. Format array langsung atau {"jadwal": [...]} sama-sama diterima. Ini menggantikan jadwal yang ada.</p>
        <textarea id="jd-json" class="modern-input" style="height:140px;font-family:monospace;font-size:12px;" placeholder='{"jadwal":[{"tgl":"Senin, 21-Sep-26","sesi":[{"jam":"07.50-09.30","kegiatan":"-"}]}]}'></textarea>
        <button class="btn btn-primary" id="jd-save">Simpan jadwal ke database</button></details>`);

    function renderJadwal() {
        const all = a9DropPast((dbData.jadwalCustom || []).filter(j => j && Array.isArray(j.sesi)), sod(new Date()));
        const today = sod(new Date()), tmr = new Date(today.getFullYear(), today.getMonth(), today.getDate() + 1);
        const q = ($('jd-search').value || '').trim().toLowerCase();
        const items = all.map(j => ({ j, d: parseTgl(j.tgl) }));
        let shown, note = '';
        if (q) shown = items.filter(x => (x.j.tgl + ' ' + x.j.sesi.map(s => s.jam + ' ' + s.kegiatan).join(' ')).toLowerCase().includes(q));
        else if (jView === 'semua') shown = items;
        else if (jView === 'minggu') {
            const start = new Date(today.getFullYear(), today.getMonth(), today.getDate() - ((today.getDay() + 6) % 7)), end = new Date(start.getFullYear(), start.getMonth(), start.getDate() + 6);
            shown = items.filter(x => x.d && x.d >= start && x.d <= end);
        } else {
            shown = items.filter(x => x.d && (x.d.getTime() === today.getTime() || x.d.getTime() === tmr.getTime()));
            if (!shown.length) { const nx = items.find(x => x.d && x.d > today); if (nx) { shown = [nx]; note = 'Tidak ada jadwal hari ini atau besok. Ini jadwal terdekat berikutnya:'; } }
        }
        $('jd-view').innerHTML = (note ? `<p style="color:var(--text-muted);margin-bottom:10px;">${note}</p>` : '') +
            (shown.length ? shown.map(({ j, d }) => {
                const isT = d && d.getTime() === today.getTime(), isTm = d && d.getTime() === tmr.getTime();
                const rows = j.sesi.map((s, i) => ({ s, i })).filter(r => r.s && r.s.kegiatan && r.s.kegiatan.trim() !== '-');
                return `<div class="jd ${isT ? 'today' : ''}"><div class="jd-head"><strong>${esc(j.tgl)}</strong>${isT ? '<span class="jd-tag">Hari ini</span>' : isTm ? '<span class="jd-tag" style="background:#3b82f6">Besok</span>' : ''}</div>
                    ${rows.length ? rows.map(({ s, i }) => `<div class="jd-row"><span class="jd-jam">${esc(s.jam)}</span><span>${esc(s.kegiatan)}${s.pindahDari ? `<small class="jd-moved">\ud83d\udd01 Jadwal berubah (semula ${esc(s.pindahDari)})${s.catatan ? ' \u00b7 ' + esc(s.catatan) : ''}</small>` : ''}${isAdmin() ? `<button type="button" class="btn btn-outline btn-sm jd-mv" data-jd-day="${esc(j.tgl)}" data-jd-mv="${i}">\u21aa Pindah</button>` : ''}</span></div>`).join('') : '<div class="jd-row"><span></span><span style="color:var(--text-muted)">Tidak ada kegiatan</span></div>'}</div>`;
            }).join('') : '<p style="color:var(--text-muted);">Tidak ada jadwal yang cocok.</p>');
    }
    $('jd-chips').addEventListener('click', e => { const b = e.target.closest('.chip'); if (!b) return; jView = b.dataset.v; document.querySelectorAll('#jd-chips .chip').forEach(c => c.classList.toggle('active', c === b)); renderJadwal(); });
    $('jd-search').addEventListener('input', renderJadwal);
    $('jd-view').addEventListener('click', async e => {
        const b = e.target.closest('[data-jd-mv]'); if (!b || !isAdmin()) return;
        const day = (dbData.jadwalCustom || []).find(j => j && j.tgl === b.dataset.jdDay), idx = +b.dataset.jdMv;
        const it = day && day.sesi && day.sesi[idx]; if (!it) { alert('Kegiatan tidak ditemukan. Muat ulang halaman lalu coba lagi.'); return; }
        const d0 = parseTgl(day.tgl), iso = d => d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
        const r = await askDialog('Pindahkan kegiatan', [
            { type: 'note', text: it.kegiatan + ' (' + day.tgl + ', ' + it.jam + ')' },
            { id: 'tgl', label: 'Pindah ke tanggal', type: 'date', value: d0 ? iso(d0) : '' },
            { id: 'jam', label: 'Jam baru (biarkan kalau jamnya tetap)', value: it.jam, placeholder: '07.50-09.30' },
            { id: 'ket', label: 'Catatan untuk mahasiswa (opsional)', value: it.catatan || '', placeholder: 'Mis. dosen berhalangan' }
        ], 'Pindahkan');
        if (!r) return;
        if (!r.tgl) { alert('Pilih tanggal tujuan dulu.'); return; }
        const nd = new Date(r.tgl + 'T00:00:00');
        if (nd < sod(new Date()) && !confirm('Tanggal tujuan sudah lewat, jadwalnya akan langsung terhapus otomatis. Lanjut?')) return;
        const res = a9MoveSesi(dbData.jadwalCustom, day.tgl, idx, nd, r.jam, (r.ket || '').trim());
        if (!res) { alert('Tidak ada yang berubah.'); return; }
        const before = dbData.jadwalCustom;
        dbData.jadwalCustom = res.list;
        if (!(await saveCategoryData('jadwal'))) { dbData.jadwalCustom = before; renderAll(); return; }
        alert('Jadwal dipindah ke ' + res.to + '.');
        postUpdate('jadwal', '\ud83d\uddd3\ufe0f Jadwal berubah', res.nama + ' dipindah dari ' + res.from + ' ke ' + res.to + '.', { key: 'jadwal-pindah', go: { tab: 'jadwal' }, merge: n => n + ' kegiatan dipindah jadwalnya. Cek menu Kuliah \u203a Jadwal.', until: iso(nd) });
    });
    $('jd-save').addEventListener('click', async () => {
        let p; try { p = JSON.parse($('jd-json').value); } catch (e) { alert('JSON tidak valid: ' + e.message); return; }
        const arr = Array.isArray(p) ? p : (p && p.jadwal);
        if (!Array.isArray(arr) || !arr.length || arr.some(j => !j || !j.tgl || !Array.isArray(j.sesi))) { alert('Format salah. Tiap hari harus punya "tgl" dan daftar "sesi".'); return; }
        if (!confirm(`Ganti seluruh jadwal dengan ${arr.length} hari dari JSON ini?`)) return;
        dbData.jadwalCustom = arr;
        if (await saveCategoryData('jadwal')) { $('jd-json').value = ''; alert('Jadwal tersimpan.'); postUpdate('jadwal', '\ud83d\uddd3\ufe0f Jadwal diperbarui', 'Jadwal kuliah telah diperbarui. Cek menu Kuliah \u203a Jadwal.', { key: 'jadwal', go: { tab: 'jadwal' } }); }
    });

    // ======================= FILTER TUGAS =======================
    let tF = 'semua';
    const tw = document.querySelector('#tab-tugas .table-responsive');
    tw.insertAdjacentHTML('beforebegin', '<div class="chips" id="t-chips"><button class="chip active" data-f="semua">Semua</button><button class="chip" data-f="soon">Akan datang</button></div>');
    function tugasFilter() {
        const q = ($('search-tugas-table-body') || { value: '' }).value.toLowerCase();
        document.querySelectorAll('#tugas-table-body tr').forEach(tr => {
            const late = !!tr.querySelector('.dl-late');
            const okF = tF === 'semua' || !late;
            tr.style.display = (okF && tr.textContent.toLowerCase().includes(q)) ? '' : 'none';
        });
    }
    $('t-chips').addEventListener('click', e => { const b = e.target.closest('.chip'); if (!b) return; tF = b.dataset.f; document.querySelectorAll('#t-chips .chip').forEach(c => c.classList.toggle('active', c === b)); tugasFilter(); });
    let tHooked = false;

    // ======================= PROGRES MAHASISWA (ADMIN) =======================
    $('tab-lapor').insertAdjacentHTML('afterend', `
    <div id="tab-progres-admin" class="tab-content" style="display:none;">
      <div class="card">
        <div class="card-header flex-between"><h3 class="card-title">\ud83d\udcca Progres Mahasiswa</h3><button class="btn btn-outline btn-sm" id="pa-refresh">\ud83d\udd04 Muat ulang</button></div>
        <div class="fv-bar"><input type="search" id="pa-search" class="modern-input" placeholder="\ud83d\udd0e Cari nama atau NIM...">
          <select id="pa-jenis" class="modern-input"><option value="all">Semua jenis</option><option value="cbt-ujian">CBT (Ujian)</option><option value="cbt-latihan">CBT (Latihan)</option><option value="isian">Soal Latihan</option></select></div>
        <div id="pa-body"></div>
        <div id="pa-detail"></div>
      </div>
    </div>`);

    let adminRes = {}, selNim = null;
    const avg = a => a.length ? Math.round(a.reduce((s, r) => s + r.skor, 0) / a.length) : 0;
    async function loadAll() {
        if (!supabaseClient) return;
        const { data, error } = await supabaseClient.from('portal_db').select('key,value').like('key', 'hasil_%');
        if (error) throw error;
        adminRes = {};
        (data || []).forEach(r => {
            if (!r.key.startsWith('hasil_')) return;
            let v = r.value; if (typeof v === 'string') { try { v = JSON.parse(v); } catch (e) { v = []; } }
            adminRes[r.key.slice(6)] = Array.isArray(v) ? v : [];
        });
    }
    async function writeRes(nim, arr) {
        const { error } = await supabaseClient.from('portal_db').upsert({ key: 'hasil_' + nim, value: arr }, { onConflict: 'key' });
        if (error) throw error; adminRes[nim] = arr;
    }
    function renderPA() {
        const q = $('pa-search').value.trim().toLowerCase(), f = $('pa-jenis').value;
        const nims = [...new Set([...Object.keys(allowedUsers), ...Object.keys(adminRes)])];
        const rows = nims.map(n => {
            const arr = (adminRes[n] || []).filter(r => f === 'all' || r.jenis === f).sort((a, b) => a.t - b.t);
            return { n, name: allowedUsers[n] || '(tidak terdaftar)', arr };
        }).filter(x => !q || x.n.includes(q) || x.name.toLowerCase().includes(q)).sort((a, b) => a.name.localeCompare(b.name));
        const aktif = rows.filter(x => x.arr.length), all = [].concat(...aktif.map(x => x.arr));
        $('pa-body').innerHTML = `
          <div class="prog-stats" style="margin-top:14px;">
            <div class="prog-stat"><b>${aktif.length}/${rows.length}</b><small>Mahasiswa sudah mengerjakan</small></div>
            <div class="prog-stat"><b>${all.length}</b><small>Total pengerjaan</small></div>
            <div class="prog-stat"><b>${avg(all)}</b><small>Rata-rata kelas</small></div></div>
          <div class="table-responsive"><table class="modern-table"><thead><tr><th>Nama</th><th>NIM</th><th>Pengerjaan</th><th>Rata-rata</th><th>Terbaik</th><th>Terakhir</th><th>Tren</th><th>Aksi</th></tr></thead><tbody>
          ${rows.map(x => {
            const a = x.arr, last = a[a.length - 1]; let tr = '-';
            if (a.length >= 2) { const d = last.skor - a[a.length - 2].skor; tr = d > 0 ? `<span class="pa-trend-up">\u25b2 ${d}</span>` : d < 0 ? `<span class="pa-trend-down">\u25bc ${-d}</span>` : '\u2796'; }
            return `<tr><td data-label="Nama"><strong>${esc(x.name)}</strong></td><td data-label="NIM">${esc(x.n)}</td><td data-label="Pengerjaan">${a.length}</td><td data-label="Rata-rata">${a.length ? avg(a) : '-'}</td><td data-label="Terbaik">${a.length ? Math.max(...a.map(r => r.skor)) : '-'}</td><td data-label="Terakhir">${last ? `${last.skor} <small>(${esc(fmtTgl(last.t))})</small>` : '-'}</td><td data-label="Tren">${tr}</td><td data-label="Aksi"><button class="btn btn-outline btn-sm" data-det="${esc(x.n)}">Detail</button></td></tr>`;
        }).join('')}</tbody></table></div>`;
        renderDetail();
    }
    function renderDetail() {
        const el = $('pa-detail'); if (!selNim) { el.innerHTML = ''; return; }
        const arr = (adminRes[selNim] || []).slice().sort((a, b) => b.t - a.t);
        el.innerHTML = `<div class="card" style="margin-top:20px;border-color:var(--primary);">
          <div class="card-header flex-between"><h3 class="card-title">${esc(allowedUsers[selNim] || selNim)} <small style="color:var(--text-muted);font-weight:400;">(${esc(selNim)})</small></h3>
            <span style="display:flex;gap:8px;"><button class="btn btn-danger btn-sm" data-delall="${esc(selNim)}"${arr.length ? '' : ' disabled'}>Hapus semua progres</button><button class="btn btn-outline btn-sm" data-close="1">Tutup</button></span></div>
          ${arr.length ? `<div class="table-responsive"><table class="modern-table"><thead><tr><th>Tanggal</th><th>Jenis</th><th>Nilai</th><th>Benar</th><th>Waktu</th><th>Aksi</th></tr></thead><tbody>
          ${arr.map(r => `<tr><td data-label="Tanggal">${esc(fmtTgl(r.t))}</td><td data-label="Jenis">${esc(JENIS[r.jenis] || r.jenis)}</td><td data-label="Nilai"><strong>${r.skor}</strong></td><td data-label="Benar">${r.benar}/${r.total}</td><td data-label="Waktu">${r.durasi ? cbtFormatTime(r.durasi) : '-'}</td><td data-label="Aksi"><button class="btn btn-danger btn-sm" data-delone="${r.t}">Hapus</button></td></tr>`).join('')}</tbody></table></div>`
                : '<p style="color:var(--text-muted);">Belum ada progres untuk mahasiswa ini.</p>'}</div>`;
    }
    $('tab-progres-admin').addEventListener('click', async e => {
        const d = e.target.closest('[data-det]'); if (d) { selNim = d.dataset.det; renderDetail(); $('pa-detail').scrollIntoView({ behavior: 'smooth' }); return; }
        if (e.target.closest('[data-close]')) { selNim = null; renderDetail(); return; }
        const one = e.target.closest('[data-delone]'), all = e.target.closest('[data-delall]');
        try {
            if (one) { if (!confirm('Hapus pengerjaan ini dari progres mahasiswa? Tindakan ini tidak bisa dibatalkan.')) return; await writeRes(selNim, (adminRes[selNim] || []).filter(r => String(r.t) !== one.dataset.delone)); renderPA(); alert('Pengerjaan dihapus.'); }
            else if (all) { if (!confirm(`Hapus SEMUA progres ${allowedUsers[selNim] || selNim}? Tindakan ini tidak bisa dibatalkan.`)) return; await writeRes(selNim, []); renderPA(); alert('Semua progres dihapus.'); }
        } catch (err) { console.error(err); alert('Gagal menghapus. Cek izin tabel di Supabase.'); }
    });
    async function openPA() { $('pa-body').innerHTML = '<p>Memuat...</p>'; try { await loadAll(); } catch (e) { console.error(e); alert('Gagal memuat progres mahasiswa.'); } renderPA(); }
    $('pa-refresh').addEventListener('click', openPA);
    $('pa-search').addEventListener('input', renderPA);
    $('pa-jenis').addEventListener('change', renderPA);

    const osw = window.switchTab;
    window.switchTab = function (t, b) { osw(t, b); if (t === 'progres-admin') openPA(); };

    // ======================= RENDER ULANG SETIAP renderAll =======================
    const orr = window.renderAll;
    window.renderAll = function () {
        orr();
        try {
            renderJadwal(); if (window.finderRender) window.finderRender();
            if (!tHooked && $('search-tugas-table-body')) { $('search-tugas-table-body').addEventListener('input', tugasFilter); tHooked = true; }
            tugasFilter();
            document.querySelectorAll('#tab-jadwal .admin-form-box').forEach(el => { el.style.display = isAdmin() ? 'block' : 'none'; });
            if (typeof wireDriveAll === 'function') wireDriveAll();
        } catch (e) { console.error(e); }
    };
    window.renderAll();
})();

// ==========================================================================
// BAGIAN 5B - PERPUSTAKAAN MATERI (filter Kategori), PRATINJAU FILE,
//             VIDEO YOUTUBE + RANGKUMAN OTOMATIS
//   Dipakai oleh: Materi, Lab, Skills Lab, Tutorial. Tiap halaman punya filternya sendiri.
//   Admin: satu tombol Tambah (1 atau banyak file, judul = nama file, pilih/buat kategori).
// ==========================================================================

// ---- fungsi murni (tanpa DOM) supaya mudah diuji ----
function a9YtId(u) {
    const m = String(u || '').match(/(?:youtu\.be\/|youtube(?:-nocookie)?\.com\/(?:watch\?(?:[^#]*&)?v=|embed\/|shorts\/|live\/|v\/))([\w-]{11})/);
    return m ? m[1] : null;
}
function a9KindOf(u, tipe) {
    u = String(u || ''); if (!u || u === '#') return 'none';
    if (a9YtId(u)) return 'youtube';
    if (/drive\.google\.com\/drive\/(?:u\/\d+\/)?folders\//.test(u)) return 'folder';
    if (/docs\.google\.com\/(document|presentation|spreadsheets)\/d\//.test(u)) return 'gdoc';
    if (/drive\.google\.com\/(file\/d\/|open\?|uc\?)/.test(u)) return tipe === 'video' ? 'drivevideo' : 'drive';
    const p = u.split('?')[0].split('#')[0].toLowerCase();
    if (/\.(mp4|webm|mov|m4v|ogv)$/.test(p)) return 'video';
    if (/\.(mp3|wav|m4a|ogg|aac)$/.test(p)) return 'audio';
    if (/\.pdf$/.test(p)) return 'pdf';
    if (/\.(png|jpe?g|gif|webp|svg)$/.test(p)) return 'image';
    if (/\.(pptx?|docx?|xlsx?)$/.test(p)) return 'office';
    return 'link';
}
function a9Hash(s) { let x = 5381; s = String(s); for (let i = 0; i < s.length; i++) x = ((x << 5) + x + s.charCodeAt(i)) | 0; return (x >>> 0).toString(36); }
const a9BlokNo = s => parseInt(String(s).replace(/\D+/g, ''), 10) || 0;
const a9CmpBlok = (a, b) => a9BlokNo(a) - a9BlokNo(b) || String(a).localeCompare(String(b), 'id', { numeric: true });

(function () {
    'use strict';
    const $ = id => document.getElementById(id);
    const esc = x => String(x == null ? '' : x).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
    const lc = s => String(s || '').toLowerCase();
    const isAdmin = () => !!currentUser && currentUser.role === 'admin';
    const nimKey = () => (currentUser && currentUser.nim) || 'admin';
    const lsGet = (k, d) => { try { const v = JSON.parse(localStorage.getItem(k)); return v == null ? d : v; } catch (e) { return d; } };
    const lsSet = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { } };
    const fmtT = s => { s = Math.max(0, Math.floor(s)); const h = Math.floor(s / 3600), m = Math.floor(s % 3600 / 60), x = s % 60; return (h ? h + ':' + String(m).padStart(2, '0') : m) + ':' + String(x).padStart(2, '0'); };

    const KIND = {
        youtube: { ico: '\u25b6\ufe0f', label: 'Video YouTube', g: 'video' }, video: { ico: '\ud83c\udfac', label: 'Video', g: 'video' }, drivevideo: { ico: '\ud83c\udfac', label: 'Video (Drive)', g: 'video' },
        audio: { ico: '\ud83c\udfa7', label: 'Audio', g: 'lain' }, pdf: { ico: '\ud83d\udcd5', label: 'PDF', g: 'pdf' }, office: { ico: '\ud83d\udcca', label: 'Slide / dokumen', g: 'dok' },
        gdoc: { ico: '\ud83d\udcdd', label: 'Google Docs', g: 'dok' }, drive: { ico: '\ud83d\udcc4', label: 'Berkas Drive', g: 'dok' }, folder: { ico: '\ud83d\udcc1', label: 'Folder Drive', g: 'lain' },
        image: { ico: '\ud83d\uddbc\ufe0f', label: 'Gambar', g: 'gambar' }, link: { ico: '\ud83d\udd17', label: 'Tautan', g: 'lain' }, none: { ico: '\ud83d\udcc4', label: 'Tanpa berkas', g: 'lain' }
    };
    const JENIS = [['', 'Semua jenis'], ['video', 'Video'], ['pdf', 'PDF'], ['dok', 'Slide & dokumen'], ['gambar', 'Gambar'], ['lain', 'Lainnya']];

    const css = document.createElement('style');
    css.textContent = `
    /* ---- perpustakaan ---- */
    .lb-top { display: flex; gap: 10px; align-items: center; margin-bottom: 10px; }
    .lb-top .fd-search { margin: 0; flex: 1; }
    .fd-views { display: flex; border: 1px solid var(--border-color); border-radius: 10px; overflow: hidden; flex: none; }
    .fd-vbtn { border: none; background: var(--bg-card); color: var(--text-muted); width: 42px; min-height: 42px; cursor: pointer; font-size: 16px; }
    .fd-vbtn.active { background: var(--primary-light); color: var(--primary); }
    .lb-filters { display: grid; grid-template-columns: repeat(auto-fit, minmax(150px, 1fr)); gap: 10px; align-items: end; margin-bottom: 10px; }
    .lb-f span { display: block; font-size: 12px; font-weight: 600; color: var(--text-muted); margin-bottom: 4px; }
    .lb-f select { margin: 0; min-height: 40px; padding: 8px 10px; font-size: 14px; }
    .lb-bar { display: flex; flex-wrap: wrap; gap: 8px; align-items: center; margin: 4px 0 12px; }
    .lb-count { font-size: 13px; color: var(--text-muted); margin-right: auto; }
    .lb-sec { font-size: 13px; font-weight: 700; color: var(--text-muted); margin: 14px 0 8px; }
    .lb-grp { margin: 0 0 14px; border: 1px solid var(--border-color); border-radius: 14px; background: var(--bg-card); }
    .lb-gh { list-style: none; cursor: pointer; display: flex; align-items: center; gap: 10px; padding: 12px 14px; font-weight: 700; font-size: 14px; }
    .lb-gh::-webkit-details-marker { display: none; }
    .lb-gh::after { content: ''; width: 8px; height: 8px; margin-left: auto; border-right: 2px solid currentColor; border-bottom: 2px solid currentColor; transform: rotate(45deg); transition: transform .15s; }
    .lb-grp:not([open]) > .lb-gh::after { transform: rotate(-45deg); }
    .lb-gc { font-weight: 600; font-size: 12px; color: var(--text-muted); }
    .lb-grp > .lb-grid { padding: 0 12px 12px; }
    .lb-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(230px, 1fr)); gap: 14px; }
    .lb-card { position: relative; display: flex; flex-direction: column; border: 1px solid var(--border-color); border-radius: 16px; background: var(--bg-card); overflow: hidden; cursor: pointer; text-align: left; padding: 0; color: inherit; font: inherit; }
    .lb-card:hover { border-color: var(--primary); box-shadow: var(--shadow-lg); }
    .lb-thumb { position: relative; aspect-ratio: 16 / 9; display: flex; align-items: center; justify-content: center; font-size: 40px; background: var(--primary-light); overflow: hidden; }
    .lb-thumb img { width: 100%; height: 100%; object-fit: cover; display: block; }
    .lb-thumb.k-pdf { background: rgba(239,68,68,.12); } .lb-thumb.k-drive, .lb-thumb.k-gdoc, .lb-thumb.k-office { background: rgba(245,158,11,.14); }
    .lb-thumb.k-video, .lb-thumb.k-youtube, .lb-thumb.k-drivevideo { background: #0b1220; } .lb-thumb.k-image { background: rgba(59,130,246,.12); }
    .lb-play { position: absolute; width: 46px; height: 46px; border-radius: 50%; background: rgba(0,0,0,.6); color: #fff; display: flex; align-items: center; justify-content: center; font-size: 18px; padding-left: 3px; }
    .lb-kind { position: absolute; left: 8px; bottom: 8px; background: rgba(15,23,42,.78); color: #fff; font-size: 11px; font-weight: 600; padding: 2px 8px; border-radius: 999px; }
    .lb-body { padding: 12px 14px 14px; display: flex; flex-direction: column; gap: 6px; flex: 1; }
    .lb-title { font-weight: 700; font-size: 15px; line-height: 1.3; display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; word-break: break-word; }
    .lb-mk { font-size: 13px; color: var(--text-muted); }
    .lb-tags { display: flex; flex-wrap: wrap; gap: 6px; margin-top: auto; }
    .lb-tag { font-size: 12px; font-weight: 600; padding: 2px 10px; border-radius: 999px; background: var(--primary-light); color: var(--primary); }
    .lb-tag.s { background: var(--bg-base); color: var(--text-muted); border: 1px solid var(--border-color); }
    .lb-fav, .lb-more { position: absolute; top: 8px; z-index: 2; width: 34px; height: 34px; border-radius: 50%; border: none; background: rgba(15,23,42,.55); color: #fff; cursor: pointer; font-size: 16px; line-height: 1; }
    .lb-fav { right: 8px; } .lb-fav.on { background: #f59e0b; } .lb-more { left: 8px; }
    .lb-list .lb-grid { grid-template-columns: 1fr; gap: 8px; }
    .lb-list .lb-card { flex-direction: row; align-items: center; }
    .lb-list .lb-thumb { width: 120px; flex: none; font-size: 28px; }
    .lb-list .lb-tags { margin-top: 0; }
    .lb-empty { text-align: center; color: var(--text-muted); padding: 40px 12px; grid-column: 1 / -1; }
    #fd-menu { position: fixed; z-index: 30000; background: var(--bg-card); border: 1px solid var(--border-color); border-radius: 12px; box-shadow: 0 16px 40px -12px rgba(15,23,42,.35); padding: 6px; min-width: 190px; }
    #fd-menu button { display: block; width: 100%; text-align: left; padding: 10px 12px; border: none; background: none; border-radius: 8px; color: var(--text-main); cursor: pointer; font-size: 14px; }
    #fd-menu button:hover { background: var(--primary-light); } #fd-menu button.danger { color: var(--danger); }
    .fd-ov { position: fixed; inset: 0; z-index: 31000; background: rgba(15,23,42,.5); display: flex; align-items: center; justify-content: center; padding: 16px; }
    .fd-modal { background: var(--bg-card); color: var(--text-main); border-radius: 18px; padding: 22px; width: min(460px, 100%); max-height: 90vh; overflow: auto; box-shadow: 0 24px 60px -16px rgba(0,0,0,.5); }
    .fd-modal h3 { margin-bottom: 14px; } .fd-modal-acts { display: flex; gap: 8px; justify-content: flex-end; margin-top: 8px; }
    /* ---- pratinjau ---- */
    .vw-ov { position: fixed; inset: 0; z-index: 32000; background: rgba(8,12,22,.78); display: flex; align-items: center; justify-content: center; padding: 18px; }
    .vw-ov[hidden] { display: none; }
    .vw { background: var(--bg-card); color: var(--text-main); width: min(1080px, 100%); max-height: 100%; border-radius: 20px; display: flex; flex-direction: column; overflow: hidden; box-shadow: 0 30px 80px -20px rgba(0,0,0,.6); }
    .vw-h { display: flex; align-items: flex-start; gap: 12px; padding: 14px 18px; border-bottom: 1px solid var(--border-color); }
    .vw-x { flex: none; width: 38px; height: 38px; border-radius: 50%; border: 1px solid var(--border-color); background: var(--bg-card); color: var(--text-main); cursor: pointer; font-size: 16px; }
    .vw-t { flex: 1; min-width: 0; } .vw-t b { display: block; font-size: 17px; line-height: 1.3; word-break: break-word; }
    .vw-chips { display: flex; gap: 6px; flex-wrap: wrap; margin-top: 6px; }
    .vw-pos { flex: none; font-size: 13px; color: var(--text-muted); padding-top: 8px; }
    .vw-bar { display: flex; gap: 8px; flex-wrap: wrap; padding: 10px 18px; border-bottom: 1px solid var(--border-color); background: var(--bg-base); }
    .vw-bar .btn { min-height: 38px; }
    .vw-body { overflow: auto; flex: 1; }
    .vw-stage { position: relative; background: #0b1220; min-height: 200px; display: flex; align-items: center; justify-content: center; }
    .vw-ratio { position: relative; width: 100%; aspect-ratio: 16 / 9; } .vw-ratio iframe { position: absolute; inset: 0; width: 100%; height: 100%; border: 0; }
    .vw-doc { width: 100%; height: min(72vh, 760px); border: 0; background: #fff; display: block; }
    .vw-video { width: 100%; max-height: 72vh; background: #000; display: block; } .vw-audio { width: min(92%, 520px); margin: 40px 0; }
    .vw-img { max-width: 100%; max-height: 72vh; object-fit: contain; cursor: zoom-in; display: block; } .vw-img.zoom { max-width: none; max-height: none; cursor: zoom-out; }
    .vw-stage.scroll { overflow: auto; display: block; text-align: center; }
    .vw-load { position: absolute; inset: 0; display: flex; align-items: center; justify-content: center; color: #cbd5e1; font-size: 14px; pointer-events: none; }
    .vw-load i { width: 22px; height: 22px; border: 3px solid rgba(255,255,255,.25); border-top-color: #fff; border-radius: 50%; margin-right: 10px; animation: vwspin .8s linear infinite; }
    @keyframes vwspin { to { transform: rotate(360deg); } }
    .vw-fallback { color: #e2e8f0; text-align: center; padding: 48px 20px; } .vw-fallback .big { font-size: 56px; display: block; margin-bottom: 8px; }
    .vw-help { font-size: 13px; color: var(--text-muted); padding: 10px 18px 0; }
    .vw-extra { padding: 6px 18px 18px; }
    .vw-nav { display: flex; justify-content: space-between; gap: 8px; padding: 10px 18px; border-top: 1px solid var(--border-color); }
    /* ---- rangkuman ---- */
    .sm-card { border: 1px solid var(--border-color); border-radius: 16px; padding: 16px 18px; margin-top: 14px; background: var(--bg-base); }
    .sm-h { display: flex; justify-content: space-between; align-items: center; gap: 8px; flex-wrap: wrap; margin-bottom: 8px; }
    .sm-badge { font-size: 12px; font-weight: 600; color: var(--primary); background: var(--primary-light); border-radius: 999px; padding: 2px 10px; }
    .sm-ring { line-height: 1.65; max-width: 75ch; }
    .sm-card h5 { margin: 14px 0 6px; font-size: 14px; }
    .sm-pts { list-style: none; padding: 0; margin: 0; display: grid; gap: 8px; max-width: 75ch; }
    .sm-pts li { display: flex; gap: 10px; align-items: flex-start; line-height: 1.5; }
    .sm-t { flex: none; border: 1px solid var(--primary); background: var(--primary-light); color: var(--primary); border-radius: 8px; padding: 1px 8px; font-weight: 700; font-size: 12px; cursor: pointer; font-variant-numeric: tabular-nums; }
    .sm-dl { display: grid; gap: 6px; max-width: 75ch; } .sm-dl div { line-height: 1.5; } .sm-dl b { color: var(--primary); }
    .sm-q { margin-left: 20px; max-width: 75ch; line-height: 1.6; }
    .sm-note { font-size: 12px; color: var(--text-muted); margin-top: 12px; }
    .sm-acts { display: flex; gap: 8px; flex-wrap: wrap; margin-top: 12px; }
    .sm-skel i { display: block; height: 12px; border-radius: 6px; background: var(--border-color); margin: 10px 0; animation: smpulse 1.2s ease-in-out infinite; } .sm-skel i:nth-child(2) { width: 88%; } .sm-skel i:nth-child(3) { width: 62%; }
    @keyframes smpulse { 50% { opacity: .45; } }
    @media (max-width: 700px) {
        .vw-ov { padding: 0; } .vw { border-radius: 0; width: 100%; height: 100%; max-height: 100%; }
        .lb-grid { grid-template-columns: repeat(2, 1fr); gap: 10px; } .lb-list .lb-grid { grid-template-columns: 1fr; }
        .lb-list .lb-thumb { width: 96px; } .vw-doc { height: 62vh; }
    }
    @media (max-width: 380px) { .lb-grid { grid-template-columns: 1fr; } }`;
    document.head.appendChild(css);

    // ======================= PERPUSTAKAAN =======================
    const CATS = [
        { id: 'materi', cat: 'materi', label: 'Materi', title: 'materi', lg: 'kuliah', mk: true, host: () => document.querySelector('#tab-materi .table-responsive') },
        { id: 'lab', cat: 'laboratorium', label: 'Lab', title: 'nama', lg: 'skenario', mk: true, mkLegacy: false, host: () => $('lab-list') },
        { id: 'skills', cat: 'skills_lab', label: 'Skills Lab', title: 'nama', lg: 'skenario', mk: true, mkLegacy: false, group: true, unit: 'Modul', host: () => $('skills-list') },
        { id: 'tut', cat: 'tutorial', label: 'Tutorial', title: 'nama', lg: 'skenario', host: () => $('tutorial-list') }
    ];
    const savedView = lsGet('a9_lb_view', 'grid');
    CATS.forEach(c => { c.f = { matkul: '', kategori: '', jenis: '', fav: false, q: '', sort: 'baru' }; c.view = savedView; c.root = null; c.last = ''; c.lastSel = ''; c.shown = []; c.all = []; if (c.group) c.f.sort = 'nama'; });

    // kategori: data baru memakai "kategori"; data lama memakai mata kuliah / blok / sumber sebagai cadangan
    const meta = (c, it) => {
        const matkul = String(it.matkul || (c.mkLegacy === false ? '' : it[c.lg]) || '').trim();
        let kategori = String(it.kategori || it.matkul || it[c.lg] || it.blok || it.sumber || '').trim();
        if (c.mk && kategori === matkul) kategori = '';   // Materi: mata kuliah dan kategori dipisah
        return {
            title: String(it[c.title] || 'Tanpa judul'), link: it.link && it.link !== '#' ? it.link : '',
            kategori, blok: String(it.blok || '').trim(), sumber: String(it.sumber || '').trim(), matkul, tipe: it.tipe || ''
        };
    };
    const driveFileId = u => { const m = String(u || '').match(/(?:drive\.google\.com\/(?:file\/d\/|open\?(?:[^#]*&)?id=|uc\?(?:[^#]*&)?id=)|docs\.google\.com\/(?:document|presentation|spreadsheets)\/d\/)([\w-]+)/); return m ? m[1] : null; };
    const thumbSrc = x => {
        const yt = x.kind === 'youtube' ? a9YtId(x.link) : null;
        if (yt) return 'https://i.ytimg.com/vi/' + yt + '/hqdefault.jpg';
        if (x.kind === 'image') return x.link;
        if (['drive', 'gdoc', 'drivevideo'].includes(x.kind)) { const d = driveFileId(x.link); if (d) return 'https://drive.google.com/thumbnail?id=' + d + '&sz=w480'; }
        return '';
    };
    const extOf = x => { const e = String(x.link || '').split('?')[0].split('#')[0].split('.').pop().toLowerCase(); return /^[a-z0-9]{2,5}$/.test(e) ? e.toUpperCase() : ''; };
    const keyOf = (c, it) => c.cat + ':' + (it.id != null ? it.id : (it[c.title] + '|' + (it.link || '')));
    const favs = () => lsGet('a9_fav_' + nimKey(), []);
    const recents = () => lsGet('a9_rec_' + nimKey(), []);
    function toggleFav(k) { const f = favs(), i = f.indexOf(k); if (i >= 0) f.splice(i, 1); else f.push(k); lsSet('a9_fav_' + nimKey(), f); return i < 0; }
    function pushRecent(k) { const r = recents().filter(x => x !== k); r.unshift(k); lsSet('a9_rec_' + nimKey(), r.slice(0, 12)); }

    function mount(c) {
        const host = c.host(); if (!host || c.root) return;
        const root = document.createElement('div'); root.className = 'lb'; root.id = 'lb-' + c.id;
        root.innerHTML = `
          <div class="lb-top"><input type="search" class="modern-input fd-search" placeholder="\ud83d\udd0e Cari judul atau ${esc((c.unit || 'kategori').toLowerCase())}..." aria-label="Cari">
            <div class="fd-views" role="group" aria-label="Tampilan"><button type="button" class="fd-vbtn" data-view="grid" title="Kartu" aria-label="Tampilan kartu">\u25a6</button><button type="button" class="fd-vbtn" data-view="list" title="Daftar" aria-label="Tampilan daftar">\u2630</button></div></div>
          <div class="lb-filters">
            ${c.mk ? '<label class="lb-f"><span>Mata kuliah</span><select class="modern-input" data-f="matkul"></select></label>' : ''}
            <label class="lb-f"><span>${esc(c.unit || 'Kategori')}</span><select class="modern-input" data-f="kategori"></select></label>
            <label class="lb-f"><span>Jenis</span><select class="modern-input" data-f="jenis">${JENIS.map(j => `<option value="${j[0]}">${j[1]}</option>`).join('')}</select></label>
            <label class="lb-f"><span>Urutkan</span><select class="modern-input" data-f="sort"><option value="baru">Terbaru</option><option value="nama">Judul A-Z</option><option value="kategori">${esc(c.unit || 'Kategori')}</option></select></label>
          </div>
          <div class="lb-bar"><span class="lb-count"></span><button type="button" class="chip" data-fav>\u2b50 Favorit saya</button><button type="button" class="chip" data-reset>Atur ulang filter</button><button type="button" class="btn btn-primary btn-sm" data-add style="display:none;">\u2795 Tambah ${esc(c.label.toLowerCase())}</button></div>
          <div class="lb-content"></div>`;
        host.style.display = 'none'; host.after(root); c.root = root; wire(c);
    }

    // Kelompokkan per modul (kolom kategori): urutan alami (Modul 2 sebelum Modul 10), yang tanpa modul di paling bawah
    function groupByModul(list) {
        const gm = {}; list.forEach(x => { const g = x.kategori || ''; (gm[g] = gm[g] || []).push(x); });
        const gn = Object.keys(gm).filter(Boolean).sort((a, b) => a.localeCompare(b, 'id', { numeric: true }));
        if (gm['']) gn.push('');
        return gn.map(g => ({ g, list: gm[g] }));
    }
    function draw(c) {
        if (!c.root) mount(c); const root = c.root; if (!root) return;
        const admin = isAdmin(), f = c.f, fv = favs();
        const all = (dbData[c.cat] || []).map((it, idx) => Object.assign({ it, idx, key: keyOf(c, it) }, meta(c, it)));
        all.forEach(x => { x.kind = a9KindOf(x.link, x.tipe); });
        c.all = all;

        // pilihan kategori diisi dari data yang ada, jadi tiap halaman punya daftarnya sendiri
        const set = {}; let none = 0;
        all.forEach(x => { if (x.kategori) set[x.kategori] = (set[x.kategori] || 0) + 1; else none++; });
        const names = Object.keys(set).sort((a, b) => a.localeCompare(b, 'id', { numeric: true }));
        if (f.kategori && f.kategori !== '__none' && !set[f.kategori]) f.kategori = '';
        const mset = {}; let mnone = 0; if (c.mk) all.forEach(x => { if (x.matkul) mset[x.matkul] = (mset[x.matkul] || 0) + 1; else mnone++; });
        const mnames = Object.keys(mset).sort((a, b) => a.localeCompare(b, 'id', { numeric: true }));
        if (f.matkul && f.matkul !== '__none' && !mset[f.matkul]) f.matkul = '';
        const sig = JSON.stringify([names, set, none, f.kategori, f.jenis, f.sort, mnames, mset, f.matkul, mnone]);
        if (sig !== c.lastSel) {
            c.lastSel = sig;
            const s = root.querySelector('[data-f="kategori"]');
            s.innerHTML = '<option value="">Semua ' + (c.unit || 'kategori').toLowerCase() + '</option>' + names.map(n => `<option value="${esc(n)}">${esc(n)} (${set[n]})</option>`).join('') + (none && names.length ? `<option value="__none">(Tanpa ${esc((c.unit || 'kategori').toLowerCase())}) (${none})</option>` : '');
            s.value = f.kategori;
            const ms = root.querySelector('[data-f="matkul"]');
            if (ms) { ms.innerHTML = '<option value="">Semua mata kuliah</option>' + mnames.map(n => `<option value="${esc(n)}">${esc(n)} (${mset[n]})</option>`).join('') + (mnone && mnames.length ? `<option value="__none">(Tanpa mata kuliah) (${mnone})</option>` : ''); ms.value = f.matkul; }
            root.querySelector('[data-f="jenis"]').value = f.jenis; root.querySelector('[data-f="sort"]').value = f.sort;
        }
        root.classList.toggle('lb-list', c.view === 'list');
        root.querySelectorAll('.fd-vbtn').forEach(b => b.classList.toggle('active', b.dataset.view === c.view));
        root.querySelector('[data-add]').style.display = admin ? 'inline-flex' : 'none';
        root.querySelector('[data-fav]').classList.toggle('active', f.fav);

        const q = lc(f.q);
        const pass = x => (!f.matkul || (f.matkul === '__none' ? !x.matkul : x.matkul === f.matkul)) && (!f.kategori || (f.kategori === '__none' ? !x.kategori : x.kategori === f.kategori))
            && (!f.jenis || KIND[x.kind].g === f.jenis) && (!f.fav || fv.includes(x.key))
            && (!q || lc([x.title, x.kategori, x.blok, x.sumber, x.matkul].join(' ')).includes(q));
        const shown = all.filter(pass);
        shown.sort(f.sort === 'nama' ? (a, b) => a.title.localeCompare(b.title, 'id', { numeric: true })
            : f.sort === 'kategori' ? (a, b) => a.kategori.localeCompare(b.kategori, 'id', { numeric: true }) || a.title.localeCompare(b.title, 'id', { numeric: true })
                : (a, b) => (Number(b.it.id) || b.idx) - (Number(a.it.id) || a.idx));
        const groups = c.group ? groupByModul(shown) : null;
        c.shown = groups ? [].concat(...groups.map(g => g.list)) : shown;   // urutan buka berikutnya/sebelumnya mengikuti tampilan
        const filtered = !!(f.matkul || f.kategori || f.jenis || f.fav || q);
        root.querySelector('.lb-count').textContent = (filtered ? `${shown.length} dari ${all.length} berkas` : `${all.length} berkas`) + (groups && groups.length ? ` \u00b7 ${groups.length} ${(c.unit || 'kategori').toLowerCase()}` : '');
        root.querySelector('[data-reset]').style.display = filtered ? 'inline-flex' : 'none';

        const card = x => {
            const k = KIND[x.kind], yt = x.kind === 'youtube' ? a9YtId(x.link) : null, on = fv.includes(x.key);
            const src = thumbSrc(x), ext = extOf(x);
            const ph = `<span class="lb-ph"><span class="lb-ico">${k.ico}</span>${ext ? `<small>${esc(ext)}</small>` : ''}</span>`;
            const thumb = ph + (src ? `<img src="${esc(src)}" alt="" loading="lazy" referrerpolicy="no-referrer" onerror="this.remove()">` : '') + (k.g === 'video' ? '<span class="lb-play">\u25b6</span>' : '');
            return `<div class="lb-card" data-k="${esc(x.key)}" role="button" tabindex="0" aria-label="Buka ${esc(x.title)}">
              <div class="lb-thumb k-${x.kind}">${thumb}<span class="lb-kind">${esc(k.label)}</span></div>
              <button type="button" class="lb-fav${on ? ' on' : ''}" data-fav-k="${esc(x.key)}" aria-label="${on ? 'Hapus dari favorit' : 'Tambah ke favorit'}">${on ? '\u2605' : '\u2606'}</button>${admin ? `<button type="button" class="lb-more" data-more-k="${esc(x.key)}" aria-label="Menu">\u22ef</button>` : ''}
              <div class="lb-body"><div class="lb-title">${esc(x.title)}</div>
                <div class="lb-tags">${c.mk && x.matkul ? `<span class="lb-tag mk">${esc(x.matkul)}</span>` : ''}${x.kategori ? `<span class="lb-tag">${esc(x.kategori)}</span>` : ''}</div></div></div>`;
        };
        let html = '';
        if (!filtered) {
            const rec = recents().map(k => all.find(x => x.key === k)).filter(Boolean).slice(0, 4);
            if (rec.length) html += `<div class="lb-sec">\ud83d\udd58 Terakhir dibuka</div><div class="lb-grid">${rec.map(card).join('')}</div><div class="lb-sec">Semua ${esc(c.label.toLowerCase())}</div>`;
        }
        if (groups && shown.length) {
            html += groups.map(gr => {
                const open = filtered || !(c.closed && c.closed[gr.g]);
                return `<details class="lb-grp" data-g="${esc(gr.g)}"${open ? ' open' : ''}><summary class="lb-gh"><span class="lb-gt">\ud83d\udcc2 ${esc(gr.g || 'Tanpa ' + (c.unit || 'kategori').toLowerCase())}</span><span class="lb-gc">${gr.list.length} berkas</span></summary><div class="lb-grid">${gr.list.map(card).join('')}</div></details>`;
            }).join('');
        } else html += `<div class="lb-grid">${shown.length ? shown.map(card).join('') : `<div class="lb-empty">${all.length ? 'Tidak ada yang cocok dengan filter ini.' : 'Belum ada berkas.'}${admin && !all.length ? '<br><small>Klik tombol Tambah di atas untuk mulai.</small>' : ''}</div>`}</div>`;
        if (c.last !== html) { c.last = html; root.querySelector('.lb-content').innerHTML = html; }
    }

    // ---------- menu admin ----------
    let menuCtx = null;
    const closeMenu = () => { const m = $('fd-menu'); if (m) m.remove(); menuCtx = null; };
    document.addEventListener('click', e => { if (!e.target.closest('#fd-menu') && !e.target.closest('[data-more-k]')) closeMenu(); });
    document.addEventListener('keydown', e => { if (e.key === 'Escape') closeMenu(); });
    window.addEventListener('scroll', closeMenu, { passive: true });
    function openMenu(c, x, px, py) {
        closeMenu();
        const el = document.createElement('div'); el.id = 'fd-menu';
        el.innerHTML = '<button type="button" data-m="open">\u2197 Buka</button><button type="button" data-m="edit">\u270f\ufe0f Ubah detail</button><button type="button" data-m="del" class="danger">\ud83d\uddd1\ufe0f Hapus</button>';
        document.body.appendChild(el);
        el.style.left = Math.max(8, Math.min(px, window.innerWidth - el.offsetWidth - 8)) + 'px';
        el.style.top = Math.max(8, Math.min(py, window.innerHeight - el.offsetHeight - 8)) + 'px';
        menuCtx = { c, x };
        el.addEventListener('click', e => { const b = e.target.closest('[data-m]'); if (!b) return; const m = menuCtx; closeMenu(); if (m) act(m.c, m.x, b.dataset.m); });
    }

    // ---------- tambah / ubah / hapus (admin) ----------
    const nameOf = f => String(f.name || '').replace(/\.[^.]+$/, '').replace(/_+/g, ' ').replace(/\s+/g, ' ').trim() || String(f.name || 'Berkas');
    const linkTitle = u => {
        if (a9YtId(u)) return 'Video YouTube';
        if (/google\.com/.test(u)) return 'Berkas Google Drive';
        try { return nameOf({ name: decodeURIComponent(new URL(u).pathname.split('/').pop() || '') }) || new URL(u).hostname; } catch (e) { return 'Tautan'; }
    };
    const mkList = c => [...new Set((dbData[c.cat] || []).map(i => meta(c, i).matkul).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'id', { numeric: true }));
    const catList = c => [...new Set((dbData[c.cat] || []).map(i => meta(c, i).kategori).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'id', { numeric: true }));

    // Satu pintu tambah: 1 atau banyak file, judul = nama file, admin cukup isi kategori
    async function addFlow(c) {
        const r = await askDialog('Tambah ' + c.label.toLowerCase(), [
            { type: 'note', text: 'Pilih satu atau banyak file sekaligus. Judul otomatis memakai nama file.' },
            { id: 'files', label: 'File (boleh lebih dari satu)', type: 'file', multiple: true },
            { id: 'links', label: 'Atau tempel tautan, satu per baris (boleh "Judul | tautan")', type: 'textarea', placeholder: 'https://drive.google.com/...' },
            ...(c.mk ? [{ id: 'matkul', label: 'Mata kuliah', value: c.f.matkul || '', placeholder: 'Pilih dari daftar, atau ketik nama baru', list: mkList(c) }] : []),
            { id: 'kategori', label: c.unit ? c.unit + ' (mis. Modul 1, Modul 2)' : (c.mk ? 'Kategori (opsional, mis. Kuliah pakar, Skenario)' : 'Kategori'), value: c.f.kategori && c.f.kategori !== '__none' ? c.f.kategori : '', placeholder: 'Pilih dari daftar, atau ketik nama baru', list: catList(c) }
        ], 'Tambah');
        if (!r) return;
        const kategori = r.kategori.trim(), matkul = c.mk ? String(r.matkul || '').trim() : '';
        if (c.mk && !matkul) return alert('Isi mata kuliah dulu. Ketik nama baru kalau belum ada.');
        if (!c.mk && !kategori) return alert('Isi kategori dulu. Ketik nama baru kalau belum ada.');
        const where = c.mk ? matkul : kategori;
        const jobs = (r.files || []).map(f => ({ title: nameOf(f), file: f }));
        String(r.links || '').split('\n').map(s => s.trim()).filter(Boolean).forEach(ln => {
            const i = ln.indexOf('|'), url = (i > 0 ? ln.slice(i + 1) : ln).trim(), t = i > 0 ? ln.slice(0, i).trim() : '';
            jobs.push({ title: t || linkTitle(url), url });
        });
        if (!jobs.length) return alert('Pilih file atau tempel tautan dulu.');

        let ok = 0, last = ''; const newIds = [];
        for (const j of jobs) {
            let link = j.url;
            if (j.file) {
                link = await uploadFileObj(j.file, c.label + '/' + where);
                if (!link) { if (confirm(`"${j.title}" gagal diunggah. Lanjut ke file berikutnya?`)) continue; break; }
            }
            const nid = Date.now() + ok; newIds.push(nid);
            (dbData[c.cat] = dbData[c.cat] || []).push({ id: nid, ket: '', [c.title]: j.title, [c.lg]: where, ...(c.mk ? { matkul } : {}), kategori, link, tipe: j.file && /^video\//.test(j.file.type) ? 'video' : '' });
            ok++; last = j.title;
        }
        if (!ok) return;
        if (!(await saveCategoryData(c.cat))) return;
        alert(ok + ' berkas ditambahkan.');
        postUpdate('file', '\ud83d\udcda ' + c.label + ' baru', ok === 1 ? last + ' ditambahkan ke ' + where + '.' : ok + ' berkas baru di ' + where + '.', { key: 'lib:' + c.cat, merge: n => n + ' berkas baru ditambahkan ke ' + c.label + '.', go: { tab: ({ laboratorium: 'lab', skills_lab: 'skills', tutorial: 'tutorial' })[c.cat] || 'materi' }, chk: { c: c.cat, ids: newIds } });
    }

    async function editFlow(c, x) {
        const r = await askDialog('Ubah berkas', [
            { id: 'judul', label: 'Judul', value: x.title },
            ...(c.mk ? [{ id: 'matkul', label: 'Mata kuliah', value: x.matkul, placeholder: 'Pilih atau ketik mata kuliah baru', list: mkList(c) }] : []),
            { id: 'kategori', label: c.unit ? c.unit : (c.mk ? 'Kategori (opsional)' : 'Kategori'), value: x.kategori, placeholder: 'Pilih atau ketik kategori baru', list: catList(c) },
            { id: 'link', label: 'Tautan', value: x.link },
            { id: 'file', label: 'Atau ganti dengan file baru', type: 'file' }
        ], 'Simpan');
        if (!r) return;
        if (!r.judul.trim()) return alert('Judul wajib diisi.');
        const kategori = r.kategori.trim(), matkul = c.mk ? String(r.matkul || '').trim() : '', old = x.link; let link = r.link.trim();
        if (c.mk && !matkul) return alert('Mata kuliah wajib diisi.');
        const where = c.mk ? matkul : kategori;
        if (r.file) { const u = await uploadFileObj(r.file, c.label + '/' + (where || 'Umum')); if (!u) return; link = u; }
        if (!link) return alert('Tautan tidak boleh kosong.');
        Object.assign(x.it, { [c.title]: r.judul.trim(), [c.lg]: where, ...(c.mk ? { matkul } : {}), kategori, link });
        if (!(await saveCategoryData(c.cat))) return;
        alert('Perubahan disimpan.' + (old && old !== link ? await purgeFileOf({ link: old }) : ''));
    }

    async function act(c, x, a) {
        if (a === 'open') { openKey(c, x.key); return; }
        if (!isAdmin()) return;
        if (a === 'edit') await editFlow(c, x);
        else if (a === 'del') {
            if (!confirm(`Hapus "${x.title}"? Berkas yang diunggah lewat portal (Google Drive / penyimpanan portal) ikut dihapus.`)) return;
            const lst = dbData[c.cat] || [];
            let i = lst.indexOf(x.it);
            if (i < 0 && x.it && x.it.id != null) i = lst.findIndex(z => z && z.id === x.it.id && z.link === x.it.link);
            if (i < 0) { alert('Data tidak ditemukan (daftar baru saja diperbarui). Coba klik Hapus sekali lagi.'); return; }
            const removed = lst.splice(i, 1)[0];
            if (await saveCategoryData(c.cat)) alert('Berkas dihapus.' + await purgeFileOf(removed));
            else { lst.splice(i, 0, removed); renderAll(); }
        }
    }
    function openKey(c, k) {
        let list = c.shown, i = list.findIndex(x => x.key === k);
        if (i < 0) { list = c.all; i = list.findIndex(x => x.key === k); }
        if (i >= 0) viewerOpen(c, list, i);
    }

    function wire(c) {
        const root = c.root, byKey = k => c.all.find(x => x.key === k);
        if (c.group) root.addEventListener('toggle', e => { const d = e.target; if (d && d.classList && d.classList.contains('lb-grp')) { c.closed = c.closed || {}; if (d.open) delete c.closed[d.dataset.g]; else c.closed[d.dataset.g] = 1; } }, true);
        root.querySelector('.fd-search').addEventListener('input', e => { c.f.q = e.target.value.trim(); draw(c); });
        root.querySelectorAll('select[data-f]').forEach(s => s.addEventListener('change', () => { c.f[s.dataset.f] = s.value; c.lastSel = ''; draw(c); }));
        root.addEventListener('click', async e => {
            const v = e.target.closest('[data-view]'); if (v) { CATS.forEach(x => { x.view = v.dataset.view; if (x.root) draw(x); }); lsSet('a9_lb_view', v.dataset.view); return; }
            if (e.target.closest('[data-fav]')) { c.f.fav = !c.f.fav; draw(c); return; }
            if (e.target.closest('[data-reset]')) { Object.assign(c.f, { matkul: '', kategori: '', jenis: '', fav: false, q: '', sort: 'baru' }); root.querySelector('.fd-search').value = ''; c.lastSel = ''; draw(c); return; }
            if (e.target.closest('[data-add]')) { await addFlow(c); return; }
            const fav = e.target.closest('[data-fav-k]'); if (fav) { e.stopPropagation(); toggleFav(fav.dataset.favK); draw(c); return; }
            const more = e.target.closest('[data-more-k]');
            if (more) { e.stopPropagation(); const x = byKey(more.dataset.moreK), r = more.getBoundingClientRect(); if (x) openMenu(c, x, r.left, r.bottom + 4); return; }
            const card = e.target.closest('.lb-card'); if (card) openKey(c, card.dataset.k);
        });
        root.addEventListener('keydown', e => { if ((e.key === 'Enter' || e.key === ' ') && e.target.classList && e.target.classList.contains('lb-card')) { e.preventDefault(); e.target.click(); } });
        root.addEventListener('contextmenu', e => {
            if (!isAdmin()) return; const card = e.target.closest('.lb-card'); if (!card) return;
            const x = byKey(card.dataset.k); if (x) { e.preventDefault(); openMenu(c, x, e.clientX, e.clientY); }
        });
    }

    // ======================= PRATINJAU =======================
    let V = null, cur = { c: null, list: [], i: 0 }, vTok = 0, lastFocus = null;
    function driveInfo(u) {
        let m;
        if ((m = u.match(/drive\.google\.com\/drive\/(?:u\/\d+\/)?folders\/([\w-]+)/))) return { open: u, embed: `https://drive.google.com/embeddedfolderview?id=${m[1]}#grid`, dl: null };
        if ((m = u.match(/drive\.google\.com\/file\/d\/([\w-]+)/)) || (m = u.match(/drive\.google\.com\/(?:open|uc)\?(?:[^#]*&)?id=([\w-]+)/)))
            return { open: `https://drive.google.com/file/d/${m[1]}/view`, embed: `https://drive.google.com/file/d/${m[1]}/preview`, dl: `https://drive.google.com/uc?export=download&id=${m[1]}` };
        if ((m = u.match(/docs\.google\.com\/(document|presentation|spreadsheets)\/d\/([\w-]+)/))) return { open: u, embed: `https://docs.google.com/${m[1]}/d/${m[2]}/preview`, dl: null };
        return null;
    }
    function ensureViewer() {
        if (V) return V;
        V = document.createElement('div'); V.className = 'vw-ov'; V.hidden = true;
        V.innerHTML = `<div class="vw" role="dialog" aria-modal="true" aria-label="Pratinjau berkas">
          <div class="vw-h"><button type="button" class="vw-x" data-v="close" aria-label="Tutup">\u2715</button><div class="vw-t"><b id="vw-title"></b><div class="vw-chips" id="vw-chips"></div></div><span class="vw-pos" id="vw-pos"></span></div>
          <div class="vw-bar" id="vw-bar"></div>
          <div class="vw-body"><div class="vw-stage" id="vw-stage"></div><div class="vw-help" id="vw-help"></div><div class="vw-extra" id="vw-extra"></div></div>
          <div class="vw-nav"><button type="button" class="btn btn-outline" data-v="prev">\u25c0 Sebelumnya</button><button type="button" class="btn btn-outline" data-v="next">Berikutnya \u25b6</button></div></div>`;
        document.body.appendChild(V);
        V.addEventListener('click', e => {
            if (e.target === V || e.target.closest('[data-v="close"]')) return closeViewer();
            if (e.target.closest('[data-v="prev"]')) return step(-1);
            if (e.target.closest('[data-v="next"]')) return step(1);
            const b = e.target.closest('[data-vb]'); if (b) return barAct(b.dataset.vb);
            const t = e.target.closest('.sm-t'); if (t) return seek(+t.dataset.t);
            const img = e.target.closest('.vw-img'); if (img) { img.classList.toggle('zoom'); $('vw-stage').classList.toggle('scroll', img.classList.contains('zoom')); }
        });
        document.addEventListener('keydown', e => {
            if (V.hidden) return;
            if (e.key === 'Escape') { e.stopPropagation(); closeViewer(); return; }
            const t = e.target.tagName; if (t === 'INPUT' || t === 'TEXTAREA' || t === 'SELECT') return;
            if (e.key === 'ArrowRight') step(1); else if (e.key === 'ArrowLeft') step(-1);
        }, true);
        return V;
    }
    function closeViewer() {
        if (!V || V.hidden) return;
        V.hidden = true; vTok++; $('vw-stage').innerHTML = ''; $('vw-extra').innerHTML = '';   // menghentikan video yang sedang diputar
        document.body.style.overflow = ''; if (lastFocus && lastFocus.focus) lastFocus.focus();
    }
    function step(d) { const n = cur.i + d; if (n >= 0 && n < cur.list.length) show(n); }
    function viewerOpen(c, list, i) { ensureViewer(); cur = { c, list, i }; lastFocus = document.activeElement; V.hidden = false; document.body.style.overflow = 'hidden'; show(i); V.querySelector('.vw-x').focus(); }

    function stageHtml(x) {
        const u = x.link, k = x.kind, dr = driveInfo(u), coarse = window.matchMedia && matchMedia('(pointer: coarse)').matches;
        const wrap = inner => inner + '<div class="vw-load"><i></i>Memuat pratinjau...</div>';
        switch (k) {
            case 'youtube': return `<div class="vw-ratio"><iframe id="vw-yt" src="https://www.youtube-nocookie.com/embed/${a9YtId(u)}?rel=0&modestbranding=1&enablejsapi=1&origin=${encodeURIComponent(location.origin)}" title="${esc(x.title)}" allow="accelerometer; autoplay; clipboard-write; encrypted-media; picture-in-picture" allowfullscreen></iframe></div>`;
            case 'video': return `<video class="vw-video" controls playsinline preload="metadata" src="${esc(u)}"></video>`;
            case 'audio': return `<audio class="vw-audio" controls src="${esc(u)}"></audio>`;
            case 'image': return `<img class="vw-img" src="${esc(u)}" alt="${esc(x.title)}">`;
            case 'pdf': return wrap(`<iframe class="vw-doc" src="${coarse ? 'https://docs.google.com/gview?embedded=1&url=' + encodeURIComponent(u) : esc(u) + '#view=FitH'}" title="${esc(x.title)}"></iframe>`);
            case 'office': return wrap(`<iframe class="vw-doc" src="https://view.officeapps.live.com/op/embed.aspx?src=${encodeURIComponent(u)}" title="${esc(x.title)}"></iframe>`);
            case 'drive': case 'gdoc': case 'folder': case 'drivevideo': if (dr) return wrap(`<iframe class="vw-doc" src="${esc(dr.embed)}" title="${esc(x.title)}" allow="autoplay; fullscreen"></iframe>`);
            // jatuh ke bawah bila bukan tautan Drive yang dikenali
            default: return `<div class="vw-fallback"><span class="big">${KIND[k].ico}</span>Berkas ini tidak bisa ditampilkan di sini.<br><br><a class="btn btn-primary" href="${esc(u)}" target="_blank" rel="noopener">Buka tautan</a></div>`;
        }
    }
    function barBtns(x) {
        const dr = driveInfo(x.link || ''), fav = favs().includes(x.key);
        const b = [`<button type="button" class="btn btn-outline btn-sm" data-vb="fav">${fav ? '\u2605 Favorit' : '\u2606 Favorit'}</button>`];
        if (x.link) {
            b.push(`<a class="btn btn-outline btn-sm" href="${esc(dr ? dr.open : x.link)}" target="_blank" rel="noopener">\u2197 Buka di tab baru</a>`);
            const dl = dr ? dr.dl : (['pdf', 'office', 'image', 'video', 'audio'].includes(x.kind) ? x.link : null);
            if (dl) b.push(`<a class="btn btn-outline btn-sm" href="${esc(dl)}" target="_blank" rel="noopener">\u2b07 Unduh</a>`);
            b.push('<button type="button" class="btn btn-outline btn-sm" data-vb="copy">\ud83d\udd17 Salin tautan</button>');
        }
        b.push('<button type="button" class="btn btn-outline btn-sm" data-vb="full">\u26f6 Layar penuh</button>');
        return b.join('');
    }
    function show(i) {
        cur.i = i; const x = cur.list[i], tok = ++vTok;
        $('vw-title').textContent = x.title;
        $('vw-chips').innerHTML = [x.kategori && `<span class="lb-tag">${esc(x.kategori)}</span>`, `<span class="lb-tag s">${esc(KIND[x.kind].label)}</span>`].filter(Boolean).join('');
        $('vw-pos').textContent = cur.list.length > 1 ? (i + 1) + ' / ' + cur.list.length : '';
        $('vw-bar').innerHTML = barBtns(x);
        const st = $('vw-stage'); st.classList.remove('scroll'); st.innerHTML = stageHtml(x);
        st.querySelectorAll('iframe').forEach(f => f.addEventListener('load', () => { const l = st.querySelector('.vw-load'); if (l) l.remove(); }));
        $('vw-help').textContent = ['pdf', 'office', 'drive', 'gdoc', 'folder', 'drivevideo'].includes(x.kind) ? 'Pratinjau tidak tampil atau kosong? Pakai tombol "Buka di tab baru".' : '';
        V.querySelector('[data-v="prev"]').disabled = i === 0; V.querySelector('[data-v="next"]').disabled = i === cur.list.length - 1;
        const ex = $('vw-extra'); ex.innerHTML = ''; ex.onclick = null;
        pushRecent(x.key); if (cur.c && cur.c.root) draw(cur.c);
        if (['youtube', 'video', 'drivevideo'].includes(x.kind)) summaryFor(x, ex, tok);
    }
    function barAct(a) {
        const x = cur.list[cur.i];
        if (a === 'fav') { const on = toggleFav(x.key); $('vw-bar').innerHTML = barBtns(x); if (cur.c && cur.c.root) draw(cur.c); alert(on ? 'Ditambahkan ke favorit.' : 'Dihapus dari favorit.'); }
        else if (a === 'copy') { (navigator.clipboard ? navigator.clipboard.writeText(x.link) : Promise.reject()).then(() => alert('Tautan disalin.')).catch(() => alert('Tidak bisa menyalin otomatis. Salin dari tombol Buka di tab baru.')); }
        else if (a === 'full') { const el = $('vw-stage'); (el.requestFullscreen || el.webkitRequestFullscreen || (() => alert('Layar penuh tidak didukung browser ini.'))).call(el); }
    }
    function seek(t) {
        const f = $('vw-yt'); if (!f || !f.contentWindow) return;
        f.contentWindow.postMessage(JSON.stringify({ event: 'command', func: 'seekTo', args: [t, true] }), '*');
        f.contentWindow.postMessage(JSON.stringify({ event: 'command', func: 'playVideo', args: [] }), '*');
        $('vw-stage').scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }

    // ======================= RANGKUMAN VIDEO =======================
    const refOf = x => x.kind === 'youtube' ? a9YtId(x.link) : 'u' + a9Hash(x.link);
    async function cachedSummary(ref) {
        const loc = lsGet('a9_sum_' + ref, null); if (loc && loc.ringkasan) return loc;
        if (!supabaseClient) return null;
        try {
            const { data, error } = await supabaseClient.from('portal_db').select('value').eq('key', 'ringkasan_' + ref).maybeSingle();
            if (error) throw error;
            let v = data && data.value; if (typeof v === 'string') { try { v = JSON.parse(v); } catch (e) { v = null; } }
            if (v && v.ringkasan) { lsSet('a9_sum_' + ref, v); return v; }
        } catch (e) { console.error('Ringkasan:', e); }
        return null;
    }
    async function generate(body) {
        if (!supabaseClient) throw new Error('Server belum terhubung.');
        const data = await invokeEdge('video-summary', body);
        if (!data) throw new Error('Respons tidak valid');
        return data;
    }
    function sumHtml(s, canSeek) {
        const src = s.sumber === 'transkrip' ? 'dari transkrip video' : s.sumber === 'teks' ? 'dari teks yang ditempel' : 'dari judul & deskripsi';
        return `<div class="sm-card"><div class="sm-h"><b>\ud83e\udd16 Rangkuman video</b><span class="sm-badge">dibuat AI \u00b7 ${src}</span></div>
          <p class="sm-ring">${esc(s.ringkasan)}</p>
          ${(s.poin || []).length ? `<h5>Poin penting</h5><ul class="sm-pts">${s.poin.map(p => `<li>${canSeek && p.t != null ? `<button type="button" class="sm-t" data-t="${+p.t}">${fmtT(+p.t)}</button>` : ''}<span>${esc(p.teks)}</span></li>`).join('')}</ul>` : ''}
          ${(s.istilah || []).length ? `<h5>Istilah penting</h5><div class="sm-dl">${s.istilah.map(t => `<div><b>${esc(t.kata)}</b>: ${esc(t.arti)}</div>`).join('')}</div>` : ''}
          ${(s.latihan || []).length ? `<h5>Cek pemahamanmu</h5><ol class="sm-q">${s.latihan.map(q => `<li>${esc(q)}</li>`).join('')}</ol>` : ''}
          <p class="sm-note">Rangkuman dibuat otomatis oleh AI dan bisa keliru. Cocokkan dengan materi resmi sebelum dipakai belajar.</p>
          <div class="sm-acts"><button type="button" class="btn btn-outline btn-sm" data-sm="copy">\ud83d\udccb Salin rangkuman</button>${isAdmin() ? '<button type="button" class="btn btn-outline btn-sm" data-sm="redo">\ud83d\udd04 Buat ulang</button>' : ''}</div></div>`;
    }
    const sumText = s => [s.ringkasan, '', 'Poin penting:'].concat((s.poin || []).map(p => '- ' + (p.t != null ? '[' + fmtT(+p.t) + '] ' : '') + p.teks)).join('\n');
    const skeleton = '<div class="sm-card"><div class="sm-h"><b>\ud83e\udd16 Rangkuman video</b><span class="sm-badge">sedang disusun</span></div><div class="sm-skel"><i></i><i></i><i></i></div><p class="sm-note">Menyusun rangkuman, biasanya 10 sampai 40 detik. Tonton videonya dulu, rangkuman muncul di sini.</p></div>';

    async function summaryFor(x, box, tok) {
        const ref = refOf(x), yt = x.kind === 'youtube';
        const paint = html => { if (tok === vTok) box.innerHTML = html; };
        const ready = s => {
            paint(sumHtml(s, yt));
            box.onclick = async e => {
                const b = e.target.closest('[data-sm]'); if (!b) return;
                if (b.dataset.sm === 'copy') { try { await navigator.clipboard.writeText(sumText(s)); alert('Rangkuman disalin.'); } catch (er) { alert('Tidak bisa menyalin otomatis.'); } }
                else if (b.dataset.sm === 'redo') { try { localStorage.removeItem('a9_sum_' + ref); } catch (er) { } run(true); }
            };
        };
        const run = async force => {
            paint(skeleton); box.onclick = null;
            try {
                const s = await generate({ ref, videoId: yt ? a9YtId(x.link) : null, title: x.title, matkul: x.kategori, force: !!force });
                lsSet('a9_sum_' + ref, s); if (tok === vTok) ready(s);
            } catch (e) {
                console.error(e);
                paint(`<div class="sm-card"><div class="sm-h"><b>\ud83e\udd16 Rangkuman video</b></div><p class="sm-ring">${esc(isAdmin() ? 'Rangkuman gagal dibuat: ' + (e.message || e) : 'Rangkuman belum tersedia untuk video ini.')}</p><div class="sm-acts"><button type="button" class="btn btn-outline btn-sm" data-sm="retry">Coba lagi</button></div></div>`);
                box.onclick = ev => { if (ev.target.closest('[data-sm="retry"]')) run(false); };
            }
        };
        const have = await cachedSummary(ref); if (tok !== vTok) return;
        if (have) { ready(have); return; }
        if (yt) { run(false); return; }
        // video selain YouTube: tidak ada transkrip otomatis, jadi admin menempelkan transkrip/catatan
        if (!isAdmin()) { paint(''); return; }
        paint(`<div class="sm-card"><div class="sm-h"><b>\ud83e\udd16 Rangkuman video</b></div><p class="sm-ring">Rangkuman otomatis penuh hanya untuk video YouTube yang punya subtitle. Untuk video ini, tempel transkrip atau catatan isi video, lalu AI akan merangkumnya untuk mahasiswa.</p>
          <textarea id="sm-paste" class="modern-input" style="height:130px;" placeholder="Tempel transkrip atau catatan video di sini (minimal beberapa paragraf)"></textarea><div class="sm-acts"><button type="button" class="btn btn-primary btn-sm" data-sm="paste">\u2728 Buat rangkuman</button></div></div>`);
        box.onclick = async e => {
            if (!e.target.closest('[data-sm="paste"]')) return;
            const text = ($('sm-paste').value || '').trim(); if (text.length < 200) { alert('Teksnya terlalu pendek. Tempel minimal beberapa paragraf.'); return; }
            paint(skeleton);
            try { const s = await generate({ ref, title: x.title, matkul: x.kategori, transcriptText: text, adminCode: dbData.adminCode }); lsSet('a9_sum_' + ref, s); if (tok === vTok) ready(s); }
            catch (er) { console.error(er); alert('Gagal: ' + (er.message || er)); }
        };
    }

    // tautan Drive/YouTube di halaman lain (Tugas, dll.) ikut memakai pratinjau baru
    window.openViewer = function (o) {
        const link = o.url || '', x = { title: o.title || 'Berkas', link, kategori: '', blok: '', sumber: '', matkul: '', tipe: '', key: 'x:' + a9Hash(link), it: {} };
        x.kind = a9KindOf(link, '');
        viewerOpen({ root: null }, [x], 0);
    };

    window.finderRender = () => CATS.forEach(draw);
    window.finderRender();
})();

// ==========================================================================
// BAGIAN 6 - ADMIN & OSCE
//   1) UI & sub menu (responsif, bottom-bar di HP)
//   2) Admin: edit jadwal (visual) + kelola folder/berkas
//   3) Tugas & pengumuman lewat deadline dihapus otomatis
//   4) Modul OSCE (setting -> mulai, timer per stase, soal per akun, rotasi/geser, AI)
// ==========================================================================
(function () {
    'use strict';
    const $ = id => document.getElementById(id);
    const esc = x => String(x == null ? '' : x).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
    const isAdmin = () => !!currentUser && currentUser.role === 'admin';
    const isGuest = () => !!currentUser && currentUser.role === 'guest';
    const clone = o => JSON.parse(JSON.stringify(o));
    const parseV = v => { if (typeof v === 'string') { try { return JSON.parse(v); } catch (e) { return null; } } return v; };
    const lines = s => String(s || '').split('\n').map(x => x.trim()).filter(Boolean);
    const fmt = ms => { const s = Math.max(0, Math.ceil(ms / 1000)); return String(Math.floor(s / 60)).padStart(2, '0') + ':' + String(s % 60).padStart(2, '0'); };

    // ======================================================================
    // CSS
    // ======================================================================
    const css = document.createElement('style');
    css.textContent = `
    /* ---- Navigasi ---- */
    .simple-nav { display: flex; position: sticky; top: 0; z-index: 900; background: var(--bg-card); border-bottom: 1px solid var(--border-color); padding: 10px 20px; gap: 10px; }
    #sn-main { justify-content: center; }
    #sn-main .nav-pill { display: inline-flex; align-items: center; gap: 6px; white-space: nowrap; position: relative; }
    #sn-sub { background: var(--bg-base); border-radius: 14px; padding: 4px; gap: 4px; }
    #sn-sub .sn-chip { flex: 1 0 auto; border: none; background: transparent; border-radius: 10px; padding: 9px 16px; font-size: 14px; color: var(--text-muted); }
    #sn-sub .sn-chip:hover { color: var(--text-main); }
    #sn-sub .sn-chip.active { background: var(--bg-card); color: var(--primary); box-shadow: 0 2px 8px rgba(0,0,0,.1); }
    .live-dot { display: inline-block; width: 9px; height: 9px; border-radius: 50%; background: #ef4444; margin-left: 6px; animation: livep 1.2s infinite; }
    @keyframes livep { 50% { opacity: .25; } }
    @media (max-width: 768px) {
        body { padding-bottom: 84px; }
        .simple-nav { padding: 8px 10px; }
        #sn-main { position: fixed; left: 0; right: 0; bottom: 0; z-index: 950; background: var(--bg-card); border-top: 1px solid var(--border-color); box-shadow: 0 -4px 14px rgba(0,0,0,.1); padding: 6px 6px calc(6px + env(safe-area-inset-bottom)); justify-content: space-around; gap: 2px; overflow: visible; }
        #sn-main .nav-pill { flex: 1; min-width: 0; flex-direction: column; gap: 2px; padding: 6px 2px; font-size: 11px; border-radius: 12px; white-space: normal; text-align: center; line-height: 1.15; min-height: 52px; justify-content: center; }
        #sn-sub .sn-chip { padding: 9px 12px; font-size: 13px; }
        #toast-wrap { bottom: 96px; }
        #to-top { bottom: 104px; }
    }
    /* ---- Umum ---- */
    .hint { font-size: 13px; color: var(--text-muted); margin: 6px 0 12px; }
    .pre { white-space: pre-wrap; }
    .admin-form-box summary { cursor: pointer; font-weight: 700; padding: 6px 0; }
    /* ---- Editor jadwal ---- */
    .jde-day { border: 1px solid var(--border-color); border-radius: var(--radius-lg); padding: 14px; margin: 12px 0; background: var(--bg-base); }
    .jde-top { display: grid; grid-template-columns: 170px 1fr auto; gap: 8px; margin-bottom: 8px; }
    .jde-ses { display: grid; grid-template-columns: 130px 1fr auto; gap: 8px; margin-bottom: 6px; }
    .jde-top .modern-input, .jde-ses .modern-input { margin: 0; }
    @media (max-width: 768px) { .jde-top, .jde-ses { grid-template-columns: 1fr; } }
    /* ---- Kelola folder ---- */
    .mg-folders { display: grid; gap: 8px; margin: 10px 0 18px; }
    .mg-f { display: grid; grid-template-columns: 1fr auto auto; gap: 8px; align-items: center; }
    .mg-f .modern-input, .mg-row .modern-input { margin: 0; }
    .mg-row { display: grid; grid-template-columns: 1.2fr 1fr 1.4fr auto auto; gap: 8px; padding: 10px 0; border-top: 1px dashed var(--border-color); }
    @media (max-width: 900px) { .mg-row, .mg-f { grid-template-columns: 1fr; } }
    /* ---- OSCE ---- */
    .osce-row3 { display: grid; grid-template-columns: repeat(auto-fit, minmax(180px, 1fr)); gap: 12px; }
    .osce-stase { border: 1px solid var(--border-color); border-radius: var(--radius-lg); padding: 12px 16px; margin-bottom: 10px; background: var(--bg-base); }
    .osce-stase summary { cursor: pointer; font-weight: 700; display: flex; justify-content: space-between; gap: 10px; }
    .osce-stase textarea { min-height: 80px; resize: vertical; }
    .osce-peserta { display: grid; grid-template-columns: repeat(auto-fill, minmax(260px, 1fr)); gap: 8px; margin: 12px 0; }
    .osce-peserta label { display: flex; align-items: center; gap: 8px; border: 1px solid var(--border-color); border-radius: var(--radius-md); padding: 8px 12px; cursor: pointer; font-size: 14px; background: var(--bg-base); }
    .osce-peserta label.on { border-color: var(--primary); background: var(--primary-light); }
    .osce-ord { background: var(--primary); color: #fff; border-radius: 20px; padding: 0 8px; font-size: 12px; font-weight: 800; }
    .osce-round { background: var(--primary-light); color: var(--primary); border-radius: 20px; padding: 4px 14px; font-weight: 800; }
    .live-tag { background: #ef4444; color: #fff; border-radius: 6px; padding: 1px 8px; font-size: 12px; margin-left: 8px; }
    .osce-banner { border-radius: var(--radius-md); padding: 14px 18px; font-weight: 800; font-size: 16px; margin-bottom: 14px; }
    .osce-banner.warn { background: #fef3c7; color: #92400e; border: 2px solid #f59e0b; }
    .osce-banner.end { background: #fee2e2; color: #991b1b; border: 2px solid #ef4444; animation: livep 1s infinite; }
    .osce-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(250px, 1fr)); gap: 14px; }
    .osce-st { border: 2px solid var(--border-color); border-radius: var(--radius-lg); padding: 14px; background: var(--bg-base); }
    .osce-st.warn { border-color: #f59e0b; background: #fffbeb; color: #78350f; }
    .osce-st.done { border-color: #ef4444; background: #fef2f2; color: #7f1d1d; }
    .osce-st-h { display: flex; justify-content: space-between; align-items: baseline; }
    .osce-who { font-weight: 700; margin: 6px 0; min-height: 22px; }
    .osce-time { font-size: 38px; font-weight: 800; font-variant-numeric: tabular-nums; letter-spacing: 1px; }
    .osce-bar { height: 8px; border-radius: 8px; background: var(--border-color); overflow: hidden; margin: 6px 0 8px; }
    .osce-bar i { display: block; height: 100%; width: 100%; background: var(--primary); transition: width .5s linear; }
    .osce-st details { margin-top: 8px; font-size: 13px; }
    .osce-st ol { margin: 6px 0 0 18px; }
    .osce-me-top { display: flex; gap: 8px; flex-wrap: wrap; margin-bottom: 14px; }
    .osce-chip { background: var(--primary-light); color: var(--primary); border-radius: 20px; padding: 4px 14px; font-weight: 700; font-size: 13px; }
    .osce-big { text-align: center; border: 3px solid var(--primary); border-radius: var(--radius-xl); padding: 18px; margin-bottom: 18px; background: var(--primary-light); }
    .osce-big #g-timer { font-size: 64px; font-weight: 800; font-variant-numeric: tabular-nums; color: var(--primary); line-height: 1.1; }
    .osce-big.warn { border-color: #f59e0b; background: #fffbeb; } .osce-big.warn #g-timer { color: #b45309; }
    .osce-big.done { border-color: #ef4444; background: #fef2f2; } .osce-big.done #g-timer { color: #b91c1c; }
    .osce-sec { margin: 14px 0; } .osce-sec h4 { margin-bottom: 4px; color: var(--primary); }
    .osce-sec ol { margin-left: 20px; }
    `;
    document.head.appendChild(css);

    // ======================================================================
    // 1) Hapus otomatis tugas & pengumuman yang sudah lewat deadline
    // ======================================================================
    const todayStr = () => { const d = new Date(); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); };
    const isExpired = dl => { const m = String(dl || '').match(/^(\d{4}-\d{2}-\d{2})/); return !!m && m[1] < todayStr(); };

    function purgeLocal() {
        const ch = [];
        ['tugas', 'pengumuman'].forEach(k => {
            if (!Array.isArray(dbData[k])) return;
            const keep = dbData[k].filter(x => !isExpired(x.deadline));
            if (keep.length !== dbData[k].length) { dbData[k] = keep; ch.push(k); }
        });
        return ch;
    }
    // Admin: bersihkan di database. Baca data TERBARU dulu supaya tidak menimpa dengan cache lama.
    let purging = false;
    async function purgeRemote() {
        if (!isAdmin() || !supabaseClient || purging) return;
        purging = true;
        try {
            for (const k of ['tugas', 'pengumuman']) {
                const { data, error } = await supabaseClient.from('portal_db').select('value').eq('key', k).maybeSingle();
                if (error) throw error;
                const v = parseV(data && data.value);
                if (!Array.isArray(v)) continue;
                const keep = v.filter(x => !isExpired(x.deadline));
                if (keep.length !== v.length) {
                    const r = await supabaseClient.from('portal_db').upsert({ key: k, value: keep }, { onConflict: 'key' });
                    if (r.error) throw r.error;
                    dbData[k] = keep;
                }
            }
        } catch (e) { console.error('Purge gagal:', e); }
        purging = false;
        window.renderAll();
    }
    setInterval(() => { if (isAdmin()) purgeRemote(); }, 60 * 60 * 1000);

    // ======================================================================
    // 2) Admin: edit jadwal secara visual
    // ======================================================================
    const HARI = ['Minggu', 'Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu'];
    const BLN = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];
    const MONI = { jan: 0, feb: 1, mar: 2, apr: 3, mei: 4, may: 4, jun: 5, jul: 6, agu: 7, aug: 7, sep: 8, okt: 9, oct: 9, nov: 10, des: 11, dec: 11 };
    function parseTgl(t) {
        const m = String(t).match(/(\d{1,2})[-\s]([A-Za-z]{3})[a-z]*[-\s](\d{2,4})/); if (!m) return null;
        const mo = MONI[m[2].toLowerCase()]; if (mo === undefined) return null;
        let y = +m[3]; if (y < 100) y += 2000; return new Date(y, mo, +m[1]);
    }
    const isoD = d => d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
    const tglStr = d => `${HARI[d.getDay()]}, ${String(d.getDate()).padStart(2, '0')}-${BLN[d.getMonth()]}-${String(d.getFullYear()).slice(2)}`;

    let jd = null;
    const jdBox = document.createElement('details');
    jdBox.className = 'admin-form-box'; jdBox.id = 'jde'; jdBox.style.cssText = 'display:none;margin-top:20px;';
    jdBox.innerHTML = '<summary>\u270f\ufe0f Admin: edit jadwal (per hari &amp; sesi)</summary><div id="jde-body"></div>';
    $('jd-view').after(jdBox);

    function drawJde() {
        if (!jd) jd = clone(dbData.jadwalCustom || []);
        $('jde-body').innerHTML = '<p class="hint">Pilih tanggal lewat kalender, teks tanggal ikut terisi otomatis. Klik Simpan jadwal setelah selesai.</p>' +
            jd.map((day, i) => {
                const d = parseTgl(day.tgl);
                return `<div class="jde-day"><div class="jde-top">
                  <input type="date" class="modern-input" data-d="${i}" data-f="date" value="${d ? isoD(d) : ''}" aria-label="Tanggal">
                  <input class="modern-input" data-d="${i}" data-f="tgl" value="${esc(day.tgl)}" aria-label="Teks tanggal">
                  <button class="btn btn-danger btn-sm" data-jact="delday" data-d="${i}">Hapus hari</button></div>
                  ${day.sesi.map((s, k) => `<div class="jde-ses">
                    <input class="modern-input" data-d="${i}" data-s="${k}" data-f="jam" value="${esc(s.jam)}" placeholder="07.50-09.30" aria-label="Jam">
                    <input class="modern-input" data-d="${i}" data-s="${k}" data-f="kegiatan" value="${esc(s.kegiatan)}" placeholder="Kegiatan / dosen" aria-label="Kegiatan">
                    <button class="btn btn-outline btn-sm" data-jact="delses" data-d="${i}" data-s="${k}" aria-label="Hapus sesi">\u2715</button></div>`).join('')}
                  <button class="btn btn-outline btn-sm" data-jact="addses" data-d="${i}">+ Sesi</button></div>`;
            }).join('') +
            `<div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:14px;">
              <button class="btn btn-outline" data-jact="addday">+ Tambah hari</button>
              <button class="btn btn-primary" data-jact="save">\ud83d\udcbe Simpan jadwal</button>
              <button class="btn btn-outline" data-jact="reset">\u21a9\ufe0f Batalkan perubahan</button></div>`;
    }
    jdBox.addEventListener('toggle', () => { if (jdBox.open) { jd = null; drawJde(); } });
    $('jde-body').addEventListener('input', e => {
        const t = e.target, i = t.dataset.d; if (i === undefined || !jd) return;
        const day = jd[+i], f = t.dataset.f;
        if (f === 'date') { if (t.value) { const d = new Date(t.value + 'T00:00:00'); day.tgl = tglStr(d); t.nextElementSibling.value = day.tgl; } }
        else if (f === 'tgl') day.tgl = t.value;
        else if (t.dataset.s !== undefined) day.sesi[+t.dataset.s][f] = t.value;
    });
    $('jde-body').addEventListener('click', async e => {
        const b = e.target.closest('[data-jact]'); if (!b || !jd) return;
        const a = b.dataset.jact, i = +b.dataset.d, k = +b.dataset.s;
        if (a === 'addday') { const last = jd.length ? parseTgl(jd[jd.length - 1].tgl) : null; const d = last ? new Date(last.getFullYear(), last.getMonth(), last.getDate() + 1) : new Date(); jd.push({ tgl: tglStr(d), sesi: [{ jam: '', kegiatan: '' }] }); drawJde(); }
        else if (a === 'delday') { if (confirm('Hapus hari ini beserta semua sesinya?')) { jd.splice(i, 1); drawJde(); } }
        else if (a === 'addses') { jd[i].sesi.push({ jam: '', kegiatan: '' }); drawJde(); }
        else if (a === 'delses') { jd[i].sesi.splice(k, 1); drawJde(); }
        else if (a === 'reset') { jd = null; drawJde(); }
        else if (a === 'save') {
            if (jd.some(d => !String(d.tgl).trim())) { alert('Ada hari yang tanggalnya masih kosong.'); return; }
            jd.sort((x, y) => { const a1 = parseTgl(x.tgl), b1 = parseTgl(y.tgl); return (a1 && b1) ? a1 - b1 : 0; });
            dbData.jadwalCustom = clone(jd);
            if (await saveCategoryData('jadwal')) { jd = null; drawJde(); alert('Jadwal tersimpan.'); postUpdate('jadwal', '\ud83d\uddd3\ufe0f Jadwal diperbarui', 'Jadwal kuliah telah diperbarui. Cek menu Kuliah \u203a Jadwal.', { key: 'jadwal', go: { tab: 'jadwal' } }); }
        }
    });

    // ======================================================================
    // 4) OSCE
    // ======================================================================
    const OSCE_KEY = 'osce';
    let S = null;            // state tersimpan (server)
    let draft = null;        // setelan yang sedang diedit admin
    let draftOpen = false;   // admin membuka form setup setelah sesi selesai
    let curTab = 'home', lastBanner = null, firstLoad = true, guestPoll = null;
    const fired = {};
    const blank = () => ({ v: 1, status: 'setup', judul: 'OSCE', stase: [1, 2, 3, 4].map(i => ({ id: i, nama: 'Stase ' + i, durasi: 10, kasus: { judul: '', skenario: '', instruksi: '', tugas: '', checklist: '' } })), peserta: [], round: 0, roundStart: 0, startedAt: 0, warnSec: 60, autoGeser: false, sound: true, soundTheme: 'lonceng' });

    const main = document.querySelector('.main-content');
    main.insertAdjacentHTML('beforeend', '<div id="tab-osce" class="tab-content" style="display:none;"><div id="osce-root"></div></div>');

    // ---- suara: lonceng lembut (bukan bunyi beep tajam), 3 pilihan gaya ----
    let AC = null;
    function ctx() { if (!AC) { const C = window.AudioContext || window.webkitAudioContext; if (C) AC = new C(); } if (AC && AC.state === 'suspended') AC.resume(); return AC; }
    document.addEventListener('click', () => ctx());
    // satu nada: beberapa harmonik sinus dengan peluruhan halus
    function bell(freq, dur, delay, vol, partials) {
        const a = ctx(); if (!a) return;
        const t = a.currentTime + (delay || 0), master = a.createGain();
        master.gain.value = vol == null ? .5 : vol; master.connect(a.destination);
        (partials || [[1, 1], [2.01, .35], [3.0, .15], [4.2, .08]]).forEach(([r, g], i) => {
            const o = a.createOscillator(), e = a.createGain();
            o.type = 'sine'; o.frequency.value = freq * r;
            e.gain.setValueAtTime(.0001, t);
            e.gain.exponentialRampToValueAtTime(g, t + .012);
            e.gain.exponentialRampToValueAtTime(.0001, t + dur / (1 + i * .55));
            o.connect(e); e.connect(master); o.start(t); o.stop(t + dur + .1);
        });
    }
    const GONG = [[1, 1], [1.52, .6], [2.0, .45], [2.76, .3], [4.07, .15]];
    const ping = (f, dur, delay) => bell(f, dur, delay, .4, [[1, 1], [2, .12]]);
    const SOUNDS = {
        lonceng: { warn: () => { bell(784, 1.4, 0, .45); bell(988, 1.4, .28, .4); }, end: () => bell(523, 2.6, 0, .6), geser: () => [523, 659, 784, 1047].forEach((f, i) => bell(f, 1.8, i * .32, .5)) },
        gong: { warn: () => bell(196, 2.2, 0, .6, GONG), end: () => bell(130, 3.4, 0, .75, GONG), geser: () => { bell(130, 3.4, 0, .7, GONG); bell(196, 3, .9, .6, GONG); } },
        digital: { warn: () => { ping(880, .25, 0); ping(880, .25, .3); }, end: () => ping(660, .8, 0), geser: () => [0, .45, .9].forEach(d => ping(1175, .35, d)) }
    };
    const vib = p => { try { navigator.vibrate && navigator.vibrate(p); } catch (e) { } };
    function cue(kind, o) {
        if (!(o && o.force) && (!S || S.sound === false)) return;
        const th = (o && o.theme) || (S && S.soundTheme) || 'lonceng';
        const set = SOUNDS[th] || SOUNDS.lonceng;
        (set[kind] || set.geser)();
        if (kind === 'warn') vib([150, 100, 150]); else if (kind === 'end') vib([500]); else vib([300, 150, 300, 150, 300]);
    }
    function testSound() {
        const o = { force: true, theme: (draft && draft.soundTheme) || (S && S.soundTheme) || 'lonceng' };
        cue('warn', o); setTimeout(() => cue('end', o), 2000); setTimeout(() => cue('geser', o), 5000);
    }
    function paintBanner() {
        const el = $('osce-banner'); if (!el) return;
        if (!lastBanner) { el.style.display = 'none'; return; }
        el.style.display = 'block'; el.className = 'osce-banner ' + lastBanner.kind; el.textContent = lastBanner.msg;
    }
    function banner(msg, kind) { lastBanner = { msg, kind }; paintBanner(); alert(msg); }

    // ---- data ----
    async function loadOsce() {
        if (!supabaseClient) return;
        try {
            const { data, error } = await supabaseClient.from('portal_db').select('value').eq('key', OSCE_KEY).maybeSingle();
            if (error) throw error;
            const v = parseV(data && data.value);
            S = (v && typeof v === 'object' && !Array.isArray(v) && Array.isArray(v.stase)) ? v : null;
        } catch (e) { console.error('OSCE load:', e); }
    }
    async function persist(nx) {
        if (!supabaseClient) { alert('Koneksi ke server belum siap.'); return false; }
        try {
            const { error } = await supabaseClient.from('portal_db').upsert({ key: OSCE_KEY, value: nx }, { onConflict: 'key' });
            if (error) throw error;
            S = nx; return true;
        } catch (e) { console.error(e); alert('Gagal menyimpan ke server. Cek koneksi/izin tabel.'); return false; }
    }
    const sig = () => S ? [S.status, S.round, S.roundStart, S.startedAt, S.updated].join('|') : 'none';
    const adminView = () => (S && S.status === 'running') ? 'run' : (S && S.status === 'finished' && !draftOpen) ? 'done' : 'setup';
    const initDraft = () => { draft = Object.assign(blank(), clone(S || {})); draft.status = 'setup'; draft.round = 0; };
    const occupant = i => { const N = S.stase.length, p = (((i - S.round) % N) + N) % N; return S.peserta[p] || null; };
    const nextOcc = i => { const N = S.stase.length; if (S.round + 1 >= N) return null; const p = (((i - (S.round + 1)) % N) + N) % N; return S.peserta[p] || null; };
    const myStase = () => {
        if (!S || !isGuest()) return null; const idx = S.peserta.findIndex(p => p.nim === currentUser.nim); if (idx < 0) return null;
        const i = (idx + S.round) % S.stase.length; return { st: S.stase[i], i, idx };
    };

    // ---- navigasi: tambahkan tombol OSCE ke menu yang sudah ada ----
    const snMain = $('sn-main');
    function injectPill() {
        if (!currentUser) return;
        let b = $('sn-osce');
        if (!b) { b = document.createElement('button'); b.id = 'sn-osce'; b.className = 'nav-pill'; snMain.appendChild(b); }
        b.innerHTML = '\ud83e\ude7a OSCE' + (S && S.status === 'running' ? '<span class="live-dot"></span>' : '');
        const on = curTab === 'osce'; b.classList.toggle('active', on);
        if (on) snMain.querySelectorAll('.nav-pill:not(#sn-osce)').forEach(x => x.classList.remove('active'));
    }
    new MutationObserver(injectPill).observe(snMain, { childList: true });
    snMain.addEventListener('click', e => { if (e.target.closest('#sn-osce')) window.switchTab('osce', null); });

    const prevSw = window.switchTab;
    window.switchTab = function (t, b) {
        prevSw(t, b); curTab = t; injectPill();
        if (t === 'osce') { if (isAdmin()) { loadOsce().then(renderOsce); } else renderOsce(); }
    };

    // ---- render ----
    function renderOsce() {
        const root = $('osce-root'); if (!root) return;
        if (isAdmin()) {
            const v = adminView();
            if (v === 'setup' && !draft) initDraft();
            root.innerHTML = v === 'run' ? runHtml() : v === 'done' ? doneHtml() : setupHtml();
        } else root.innerHTML = guestHtml();
        paintBanner(); tick();
    }

    function setupHtml() {
        const d = draft, N = d.stase.length, entries = Object.entries(allowedUsers);
        const over = d.peserta.length > N;
        const opts = (dbData.skills_lab || []).map((it, i) => it.link && it.link !== '#' ? `<option value="${i}">${esc(it.nama)}</option>` : '').join('');
        return `
        <div class="card"><div class="card-header"><h3 class="card-title">\ud83e\ude7a OSCE \u00b7 Pengaturan Sesi</h3></div>
          <p class="report-hint">Alur: \u2460 atur stase &amp; waktu \u2461 isi soal kasus (manual atau AI) \u2462 pilih peserta \u2463 Simpan \u2464 Mulai. Tiap peserta mendapat soal berbeda, lalu berpindah (geser) setiap putaran sampai semua stase terlewati.</p>
          <div class="form-group"><label>Judul sesi</label><input class="modern-input" data-g="judul" value="${esc(d.judul)}"></div>
          <div class="osce-row3">
            <div class="form-group"><label>Peringatan geser (detik sebelum habis)</label><input type="number" min="5" class="modern-input" data-g="warnSec" value="${d.warnSec}"></div>
            <div class="form-group"><label>Geser otomatis</label><select class="modern-input" data-g="autoGeser"><option value="0"${d.autoGeser ? '' : ' selected'}>Tidak, admin menekan tombol</option><option value="1"${d.autoGeser ? ' selected' : ''}>Ya, 5 detik setelah semua habis</option></select></div>
            <div class="form-group"><label>Bunyi notifikasi</label><select class="modern-input" data-g="sound"><option value="1"${d.sound !== false ? ' selected' : ''}>Aktif</option><option value="0"${d.sound === false ? ' selected' : ''}>Mati</option></select></div>
            <div class="form-group"><label>Jenis suara</label><select class="modern-input" data-g="soundTheme"><option value="lonceng"${(d.soundTheme || 'lonceng') === 'lonceng' ? ' selected' : ''}>Lonceng lembut</option><option value="gong"${d.soundTheme === 'gong' ? ' selected' : ''}>Gong</option><option value="digital"${d.soundTheme === 'digital' ? ' selected' : ''}>Digital halus</option></select></div>
          </div></div>

        <div class="card"><div class="card-header flex-between"><h3 class="card-title">\ud83e\udde9 Stase (${N})</h3><button class="btn btn-outline btn-sm" data-oact="addStase">+ Tambah stase</button></div>
          ${d.stase.map((st, i) => `<details class="osce-stase"${i === 0 ? ' open' : ''}><summary><span>${i + 1}. ${esc(st.nama)}</span><span>\u23f1 ${st.durasi} menit</span></summary>
            <div class="osce-row3" style="margin-top:12px;">
              <div class="form-group"><label>Nama stase</label><input class="modern-input" data-s="${i}" data-f="nama" value="${esc(st.nama)}"></div>
              <div class="form-group"><label>Durasi (menit)</label><input type="number" min="1" class="modern-input" data-s="${i}" data-f="durasi" value="${st.durasi}"></div></div>
            <div class="form-group"><label>Judul kasus</label><input class="modern-input" data-s="${i}" data-f="judul" value="${esc(st.kasus.judul)}"></div>
            <div class="form-group"><label>Skenario / vignette</label><textarea class="modern-input" data-s="${i}" data-f="skenario">${esc(st.kasus.skenario)}</textarea></div>
            <div class="form-group"><label>Instruksi untuk peserta</label><textarea class="modern-input" data-s="${i}" data-f="instruksi">${esc(st.kasus.instruksi)}</textarea></div>
            <div class="form-group"><label>Tugas peserta (satu baris = satu tugas)</label><textarea class="modern-input" data-s="${i}" data-f="tugas">${esc(st.kasus.tugas)}</textarea></div>
            <div class="form-group"><label>Checklist penilaian (hanya untuk admin/penguji, satu baris = satu butir)</label><textarea class="modern-input" data-s="${i}" data-f="checklist">${esc(st.kasus.checklist)}</textarea></div>
            <button class="btn btn-danger btn-sm" data-oact="delStase" data-i="${i}">Hapus stase ini</button></details>`).join('')}
        </div>

        <div class="card"><details><summary style="cursor:pointer;font-weight:700;font-size:16px;">\ud83e\udd16 Buat soal kasus dengan AI (dari berkas Skills Lab)</summary>
          <p class="hint">AI membuat <strong>${N} kasus berbeda</strong> (satu per stase) dari materi yang kamu pilih. Hasilnya masuk ke form stase di atas dan <strong>tetap bisa kamu edit</strong> sebelum disimpan. Format berkas yang didukung: PDF atau teks. Berkas Word/PPT: ekspor ke PDF dulu. Link Google Drive tidak bisa dibaca langsung, unduh dulu lalu unggah di kolom kedua.</p>
          <div class="form-group"><label>\u2460 Pilih berkas Skills Lab (yang diunggah ke portal)</label><select id="ai-src" class="modern-input"><option value="">\u2014 tidak dipakai \u2014</option>${opts}</select></div>
          <div class="form-group"><label>\u2461 Atau unggah PDF/TXT dari perangkat</label><input type="file" id="ai-file" class="modern-input" accept=".pdf,.txt,.md"></div>
          <div class="form-group"><label>\u2462 Atau tempel teks materi</label><textarea id="ai-text" class="modern-input" style="height:90px;"></textarea></div>
          <div class="form-group"><label>Arahan tambahan (opsional)</label><input id="ai-extra" class="modern-input" placeholder="Contoh: fokus keterampilan anamnesis, tingkat semester 5"></div>
          <button class="btn btn-primary" data-oact="ai">\u2728 Buat ${N} soal kasus</button> <span id="ai-status" class="hint"></span>
        </details></div>

        <div class="card"><div class="card-header flex-between"><h3 class="card-title">\ud83d\udc65 Peserta (${d.peserta.length}/${N} stase)</h3>
          <span style="display:flex;gap:6px;flex-wrap:wrap;"><button class="btn btn-outline btn-sm" data-oact="selAll">Pilih semua</button><button class="btn btn-outline btn-sm" data-oact="selNone">Kosongkan</button><button class="btn btn-outline btn-sm" data-oact="shuffle">\ud83d\udd00 Acak urutan</button></span></div>
          <p class="hint">Urutan peserta menentukan soal awal: peserta #1 mulai di stase 1, #2 di stase 2, dst.${over ? ' <strong style="color:#b91c1c;">Jumlah peserta melebihi jumlah stase, kurangi atau tambah stase.</strong>' : ''}</p>
          <div class="osce-peserta">${entries.map(([nim, nama]) => { const o = d.peserta.findIndex(p => p.nim === nim); return `<label class="${o >= 0 ? 'on' : ''}"><input type="checkbox" data-p="${nim}"${o >= 0 ? ' checked' : ''}><span style="flex:1">${esc(nama)}<br><small style="color:var(--text-muted)">${nim}</small></span>${o >= 0 ? `<span class="osce-ord">#${o + 1}</span>` : ''}</label>`; }).join('')}</div>
          ${d.peserta.length ? `<details><summary style="cursor:pointer;font-weight:600;">Lihat pembagian soal awal</summary><ol style="margin:8px 0 0 20px;font-size:14px;">${d.peserta.map((p, i) => `<li>${esc(p.nama)} \u2192 ${d.stase[i] ? esc(d.stase[i].nama) : '\u26a0\ufe0f tidak ada stase'}</li>`).join('')}</ol></details>` : ''}
        </div>

        <div class="card"><div style="display:flex;gap:10px;flex-wrap:wrap;">
          <button class="btn btn-outline btn-lg" data-oact="save">\ud83d\udcbe Simpan setelan</button>
          <button class="btn btn-primary btn-lg" data-oact="launch">\u25b6\ufe0f Mulai OSCE</button>
          <button class="btn btn-outline btn-lg" data-oact="sound">\ud83d\udd0a Tes suara</button></div>
          <p class="hint" style="margin-top:10px;">Saat Mulai ditekan, semua timer stase berjalan bersamaan dan peserta langsung melihat soalnya. Biarkan tab ini tetap terbuka selama sesi supaya alarm berbunyi tepat waktu.</p></div>`;
    }

    function runHtml() {
        const N = S.stase.length, last = S.round + 1 >= N;
        return `<div class="card">
          <div class="card-header flex-between"><h3 class="card-title">\ud83e\ude7a ${esc(S.judul)} <span class="live-tag">LIVE</span></h3><span class="osce-round">Putaran ${S.round + 1} / ${N}</span></div>
          <div id="osce-banner" class="osce-banner" style="display:none"></div>
          <div style="display:flex;gap:8px;flex-wrap:wrap;margin-bottom:16px;">
            <button class="btn btn-primary btn-lg" data-oact="geser">${last ? '\ud83c\udfc1 Selesaikan OSCE' : '\u23ed Geser ke putaran ' + (S.round + 2)}</button>
            <button class="btn btn-outline" data-oact="sound">\ud83d\udd0a Tes suara</button>
            <button class="btn btn-danger" data-oact="stop">\u23f9 Batalkan sesi</button></div>
          <div class="osce-grid">${S.stase.map((st, i) => { const p = occupant(i), nx = nextOcc(i), k = st.kasus || {}; return `
            <div class="osce-st"><div class="osce-st-h"><strong>${esc(st.nama)}</strong><small>${st.durasi} menit</small></div>
              <div class="osce-who">${p ? esc(p.nama) : '<em style="color:var(--text-muted)">kosong</em>'}</div>
              <div class="osce-time" id="tm-${i}">--:--</div><div class="osce-bar"><i id="pb-${i}"></i></div>
              <small>${last ? 'Putaran terakhir' : 'Setelah geser: ' + (nx ? esc(nx.nama) : '\u2014')}</small>
              <details><summary>Soal &amp; checklist penguji</summary>
                <p class="pre"><strong>${esc(k.judul || '')}</strong>\n${esc(k.skenario || '')}</p>
                ${lines(k.tugas).length ? '<strong>Tugas</strong><ol>' + lines(k.tugas).map(x => `<li>${esc(x)}</li>`).join('') + '</ol>' : ''}
                ${lines(k.checklist).length ? '<strong>Checklist</strong><ol>' + lines(k.checklist).map(x => `<li>${esc(x)}</li>`).join('') + '</ol>' : ''}</details></div>`; }).join('')}</div></div>`;
    }

    function doneHtml() {
        return `<div class="card"><div class="empty-state"><div class="empty-icon">\ud83c\udfc1</div><h3>OSCE "${esc(S.judul)}" selesai</h3><p>${S.peserta.length} peserta telah melewati ${S.stase.length} stase.</p>
          <div style="display:flex;gap:10px;justify-content:center;flex-wrap:wrap;margin-top:14px;"><button class="btn btn-primary" data-oact="newSession">Buat sesi baru (pakai setelan ini)</button><button class="btn btn-outline" data-oact="resetAll">Hapus sesi</button></div></div></div>`;
    }

    function guestHtml() {
        const card = (t, m) => `<div class="card"><div class="empty-state"><div class="empty-icon">\ud83e\ude7a</div><h3>${t}</h3><p>${m}</p></div></div>`;
        if (!S || S.status === 'setup') {
            const reg = S && S.peserta.some(p => p.nim === currentUser.nim);
            return card('OSCE belum dimulai', reg ? 'Kamu terdaftar sebagai peserta. Soal akan muncul otomatis begitu admin menekan Mulai.' : 'Belum ada sesi OSCE yang berjalan.');
        }
        const me = myStase();
        if (!me) return card('Kamu tidak terdaftar', 'Kamu bukan peserta sesi OSCE ini. Hubungi admin bila ini keliru.');
        if (S.status === 'finished') return card('OSCE selesai', 'Terima kasih sudah mengikuti. Semoga hasilnya memuaskan!');
        const k = me.st.kasus || {}, N = S.stase.length;
        return `<div class="card">
          <div class="osce-me-top"><span class="osce-chip">${esc(S.judul)}</span><span class="osce-chip">Putaran ${S.round + 1} dari ${N}</span><span class="osce-chip">${esc(me.st.nama)}</span></div>
          <div class="osce-big" id="g-wrap"><div id="g-timer">--:--</div><small id="g-status">Sisa waktu di stase ini</small></div>
          <h3>${esc(k.judul || 'Kasus')}</h3>
          <div class="osce-sec"><h4>Skenario</h4><p class="pre">${esc(k.skenario || '-')}</p></div>
          ${k.instruksi ? `<div class="osce-sec"><h4>Instruksi</h4><p class="pre">${esc(k.instruksi)}</p></div>` : ''}
          ${lines(k.tugas).length ? `<div class="osce-sec"><h4>Tugasmu</h4><ol>${lines(k.tugas).map(x => `<li>${esc(x)}</li>`).join('')}</ol></div>` : ''}
          <p class="hint">Saat waktu habis, hentikan pekerjaanmu dan tunggu aba-aba geser dari admin. Layar ini otomatis berganti ke stase berikutnya.</p></div>`;
    }

    // ---- timer & alarm (jalan tiap 0,5 detik, hanya bila sesi berjalan dan tab OSCE terbuka/admin) ----
    function tick() {
        if (!S || S.status !== 'running' || !currentUser) return;
        const now = Date.now(), warn = (S.warnSec || 60) * 1000, k = S.startedAt + ':' + S.round;
        const rems = S.stase.map(st => S.roundStart + st.durasi * 60000 - now);
        if (isAdmin()) {
            rems.forEach((r, i) => {
                const el = $('tm-' + i); if (el) { el.textContent = fmt(r); const c = el.closest('.osce-st'); c.classList.toggle('warn', r > 0 && r <= warn); c.classList.toggle('done', r <= 0); }
                const bar = $('pb-' + i); if (bar) bar.style.width = Math.max(0, Math.min(100, r / (S.stase[i].durasi * 600))) + '%';
            });
            const used = rems.filter((r, i) => occupant(i)), maxRem = Math.max(...(used.length ? used : rems));
            rems.forEach((r, i) => {
                if (!occupant(i)) return;
                if (r > 0 && r <= warn && !fired[k + 'w' + i]) { fired[k + 'w' + i] = 1; banner(`${S.stase[i].nama}: sisa ${fmt(r)}`, 'warn'); cue('warn'); }
                if (r <= 0 && !fired[k + 'e' + i]) { fired[k + 'e' + i] = 1; cue('end'); }
            });
            if (maxRem > 0 && maxRem <= warn && !fired[k + 'gw']) { fired[k + 'gw'] = 1; banner('\u26a0\ufe0f Bersiap geser, sisa ' + fmt(maxRem) + '. Siapkan peserta berpindah.', 'warn'); cue('geser'); }
            if (maxRem <= 0) {
                if (!fired[k + 'ge']) { fired[k + 'ge'] = 1; fired[k + 'gt'] = now; banner('\ud83d\udd14 WAKTU HABIS di semua stase. SILAKAN GESER.', 'end'); cue('geser'); }
                else if (now - fired[k + 'gt'] > 8000 && !fired[k + 'gr']) { fired[k + 'gr'] = 1; cue('geser'); }
                if (S.autoGeser && now - fired[k + 'gt'] > 5000 && !fired[k + 'auto']) { fired[k + 'auto'] = 1; geser(true); }
            }
        } else if (isGuest()) {
            const me = myStase(); if (!me) return;
            const r = S.roundStart + me.st.durasi * 60000 - now, gk = k + 'g' + me.i;
            const el = $('g-timer'); if (el) {
                el.textContent = fmt(r); const w = $('g-wrap'); w.classList.toggle('warn', r > 0 && r <= warn); w.classList.toggle('done', r <= 0);
                $('g-status').textContent = r <= 0 ? 'Waktu habis, tunggu aba-aba geser' : r <= warn ? 'Waktu hampir habis!' : 'Sisa waktu di stase ini';
            }
            if (r > 0 && r <= warn && !fired[gk + 'w']) { fired[gk + 'w'] = 1; cue('warn'); }
            if (r <= 0 && !fired[gk + 'e']) { fired[gk + 'e'] = 1; cue('end'); }
        }
    }
    setInterval(tick, 500);

    // ---- aksi admin ----
    async function geser(auto) {
        if (!isAdmin() || !S || S.status !== 'running') return;
        const now = Date.now();
        const allDone = S.stase.every((st, i) => !occupant(i) || S.roundStart + st.durasi * 60000 <= now);
        if (!auto && !allDone && !confirm('Masih ada stase yang waktunya belum habis. Tetap geser sekarang?')) return;
        const nx = Object.assign({}, S, { updated: now });
        if (S.round + 1 >= S.stase.length) nx.status = 'finished'; else { nx.round = S.round + 1; nx.roundStart = now; }
        lastBanner = null; if (await persist(nx)) { injectPill(); renderOsce(); }
    }
    async function launch() {
        const N = draft.stase.length;
        if (!draft.peserta.length) return alert('Pilih minimal satu peserta.');
        if (draft.peserta.length > N) return alert(`Peserta (${draft.peserta.length}) lebih banyak dari stase (${N}).`);
        if (draft.stase.some(s => !(s.durasi >= 1))) return alert('Durasi tiap stase minimal 1 menit.');
        const kosong = draft.stase.filter(s => !String(s.kasus.skenario).trim()).length;
        if (kosong && !confirm(`${kosong} stase belum punya skenario soal. Tetap mulai?`)) return;
        if (!confirm('Mulai OSCE sekarang? Timer berjalan dan peserta langsung melihat soalnya.')) return;
        ctx(); const now = Date.now();
        const nx = Object.assign(clone(draft), { status: 'running', round: 0, roundStart: now, startedAt: now, updated: now });
        Object.keys(fired).forEach(x => delete fired[x]); lastBanner = null; draftOpen = false;
        if (await persist(nx)) { injectPill(); renderOsce(); }
    }

    // ---- AI ----
    const toB64 = blob => new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(String(r.result).split(',')[1]); r.onerror = rej; r.readAsDataURL(blob); });
    async function aiGenerate() {
        if (!supabaseClient) return alert('Koneksi ke server belum siap.');
        const n = draft.stase.length, st = $('ai-status'); let pdf = null, text = ($('ai-text').value || '').trim(), blob = null, name = '';
        const f = $('ai-file').files[0], sel = $('ai-src').value;
        if (f) { blob = f; name = f.name; }
        else if (sel !== '') {
            const it = (dbData.skills_lab || [])[+sel];
            try { const r = await fetch(it.link); if (!r.ok) throw new Error(r.status); blob = await r.blob(); name = it.link.split('?')[0]; }
            catch (e) { return alert('Berkas tidak bisa dibaca langsung (mungkin link Google Drive). Unduh dulu lalu unggah di kolom \u2461, atau tempel teksnya.'); }
        }
        if (blob) {
            if (/\.pdf$/i.test(name) || blob.type === 'application/pdf') pdf = await toB64(blob);
            else if (/\.(txt|md)$/i.test(name) || (blob.type || '').startsWith('text/')) text += '\n' + await blob.text();
            else return alert('Format belum didukung. Gunakan PDF atau teks (Word/PPT: ekspor ke PDF).');
        }
        if (!pdf && !text) return alert('Pilih berkas atau tempel teks materi terlebih dulu.');
        if (pdf && pdf.length > 6000000) return alert('PDF terlalu besar (maks sekitar 4 MB). Pecah atau kompres dulu.');
        if (draft.stase.some(s => String(s.kasus.skenario).trim()) && !confirm('Soal yang sudah terisi akan ditimpa hasil AI. Lanjutkan?')) return;
        st.textContent = '\u23f3 AI sedang menyusun soal, tunggu sekitar 20-60 detik...';
        try {
            const data = await invokeEdge('osce-ai', { n, pdf, text, extra: $('ai-extra').value, judul: draft.judul, adminCode: dbData.adminCode || 'A9ACOR' });
            if (!data || !Array.isArray(data.kasus)) throw new Error('Respons tidak valid');
            data.kasus.slice(0, n).forEach((k, i) => {
                const j = x => Array.isArray(x) ? x.join('\n') : String(x || '');
                draft.stase[i].kasus = { judul: j(k.judul), skenario: j(k.skenario), instruksi: j(k.instruksi), tugas: j(k.tugas), checklist: j(k.checklist) };
                if (k.nama && /^stase \d+$/i.test(draft.stase[i].nama)) draft.stase[i].nama = String(k.nama);
            });
            renderOsce(); alert('Soal dari AI sudah masuk. Periksa & edit dulu, lalu Simpan setelan.');
        } catch (e) { console.error(e); st.textContent = ''; alert('AI gagal: ' + (e.message || e)); }
    }

    // ---- event delegasi di tab OSCE ----
    const tabO = $('tab-osce');
    function onField(t) {
        if (!isAdmin() || !draft) return;
        if (t.dataset.g) { const g = t.dataset.g; if (g === 'soundTheme') { draft.soundTheme = t.value; return; } draft[g] = (t.tagName === 'SELECT') ? t.value === '1' : t.type === 'number' ? (+t.value || 0) : t.value; return; }
        if (t.dataset.s !== undefined && t.dataset.f) {
            const s = draft.stase[+t.dataset.s], f = t.dataset.f;
            if (f === 'nama') s.nama = t.value; else if (f === 'durasi') s.durasi = Math.max(1, +t.value || 1); else s.kasus[f] = t.value;
        }
    }
    tabO.addEventListener('input', e => { if (e.target.tagName !== 'SELECT' && e.target.type !== 'checkbox') onField(e.target); });
    tabO.addEventListener('change', e => {
        const t = e.target;
        if (t.dataset.p !== undefined && draft) {
            const nim = t.dataset.p, i = draft.peserta.findIndex(p => p.nim === nim);
            if (t.checked && i < 0) draft.peserta.push({ nim, nama: allowedUsers[nim] }); else if (!t.checked && i >= 0) draft.peserta.splice(i, 1);
            renderOsce();
        } else onField(t);
    });
    tabO.addEventListener('click', async e => {
        const b = e.target.closest('[data-oact]'); if (!b) return; const a = b.dataset.oact; ctx();
        if (a === 'sound') { testSound(); return; }
        if (!isAdmin()) return;
        if (a === 'geser') geser(false);
        else if (a === 'stop') { if (confirm('Batalkan sesi OSCE yang sedang berjalan? Peserta tidak melihat soal lagi.')) { const nx = Object.assign({}, S, { status: 'setup', round: 0, updated: Date.now() }); lastBanner = null; if (await persist(nx)) { initDraft(); injectPill(); renderOsce(); } } }
        else if (a === 'newSession') { draftOpen = true; initDraft(); renderOsce(); }
        else if (a === 'resetAll') { if (confirm('Hapus sesi OSCE ini?')) { draftOpen = false; draft = null; if (await persist(blank())) { initDraft(); injectPill(); renderOsce(); } } }
        else if (!draft) return;
        else if (a === 'addStase') { const n = draft.stase.length; draft.stase.push({ id: Date.now(), nama: 'Stase ' + (n + 1), durasi: draft.stase[n - 1] ? draft.stase[n - 1].durasi : 10, kasus: { judul: '', skenario: '', instruksi: '', tugas: '', checklist: '' } }); renderOsce(); }
        else if (a === 'delStase') { if (draft.stase.length <= 1) return alert('Minimal satu stase.'); if (confirm('Hapus stase ini?')) { draft.stase.splice(+b.dataset.i, 1); renderOsce(); } }
        else if (a === 'selAll') { draft.peserta = Object.entries(allowedUsers).map(([nim, nama]) => ({ nim, nama })); renderOsce(); }
        else if (a === 'selNone') { draft.peserta = []; renderOsce(); }
        else if (a === 'shuffle') { for (let i = draft.peserta.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [draft.peserta[i], draft.peserta[j]] = [draft.peserta[j], draft.peserta[i]]; } renderOsce(); }
        else if (a === 'save') { if (await persist(Object.assign(clone(draft), { status: 'setup', round: 0, roundStart: 0, updated: Date.now() }))) alert('Setelan OSCE tersimpan.'); }
        else if (a === 'launch') launch();
        else if (a === 'ai') aiGenerate();
    });

    // ---- polling untuk mahasiswa ----
    async function pollGuest() {
        if (!isGuest()) return;
        const before = sig(); await loadOsce(); const after = sig();
        if (after !== before) {
            if (!firstLoad && S) {
                const bs = before.split('|');
                if (S.status === 'running' && bs[0] !== 'running') { alert('\ud83e\ude7a OSCE dimulai! Buka menu OSCE.'); cue('warn'); }
                else if (S.status === 'running' && String(S.round) !== bs[1]) { alert('\ud83d\udd04 Geser! Kamu pindah ke stase berikutnya.'); cue('geser'); }
                else if (S.status === 'finished' && bs[0] === 'running') alert('\ud83c\udfc1 OSCE selesai.');
            }
            injectPill(); if (curTab === 'osce') renderOsce();
        }
        firstLoad = false;
    }

    // ---- hook login ----
    const prevLogin = window.finishLogin;
    window.finishLogin = function () {
        prevLogin(); curTab = 'home'; firstLoad = true;
        jdBox.style.display = isAdmin() ? 'block' : 'none';
        loadOsce().then(() => { injectPill(); firstLoad = false; });
        if (guestPoll) { clearInterval(guestPoll); guestPoll = null; }
        if (isGuest()) guestPoll = setInterval(pollGuest, 3000);
        if (isAdmin()) purgeRemote();
    };

    // ---- hook renderAll ----
    const prevRender = window.renderAll;
    window.renderAll = function () {
        const ch = purgeLocal();
        prevRender();
        try {
            jdBox.style.display = isAdmin() ? 'block' : 'none';
        } catch (e) { console.error(e); }
        if (ch.length && isAdmin()) purgeRemote();
    };
    window.renderAll();
})();

// ==========================================================================
// BAGIAN 8 - BERANDA CERDAS: PENGINGAT (tugas mepet + jadwal besok paling krusial)
//            & TEMPLATE PENGUMUMAN UNTUK ADMIN
// ==========================================================================
(function () {
    'use strict';
    const $ = id => document.getElementById(id);
    const esc = x => String(x == null ? '' : x).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
    const isAdmin = () => !!currentUser && currentUser.role === 'admin';

    const css = document.createElement('style');
    css.textContent = `
    .smart-rem h3 { font-size: 18px; margin-bottom: 4px; }
    .rem-sec { margin-top: 16px; }
    .rem-sec h4 { font-size: 14px; color: var(--text-muted); font-weight: 700; margin-bottom: 8px; }
    .rem-top { border-radius: var(--radius-md); padding: 14px 16px; margin-bottom: 8px; border: 1.5px solid var(--border-color); background: var(--bg-base); }
    .rem-top b { display: block; font-size: 16px; margin: 2px 0; }
    .rem-top small { color: var(--text-muted); }
    .rem-row { display: flex; justify-content: space-between; align-items: center; gap: 10px; padding: 10px 2px; border-top: 1px solid var(--border-color); font-size: 14px; }
    .rem-row:first-of-type { border-top: none; }
    .rem-pill { flex: none; border-radius: 999px; padding: 2px 10px; font-size: 12px; font-weight: 700; background: var(--primary-light); color: var(--primary); white-space: nowrap; }
    .lv5 { border-color: #ef4444; background: rgba(239,68,68,.08); } .lv5 .rem-pill, .rem-pill.lv5 { background: #ef4444; color: #fff; }
    .lv4 { border-color: #f97316; background: rgba(249,115,22,.08); } .lv4 .rem-pill, .rem-pill.lv4 { background: #f97316; color: #fff; }
    .lv3 { border-color: #f59e0b; background: rgba(245,158,11,.09); } .lv3 .rem-pill, .rem-pill.lv3 { background: #f59e0b; color: #fff; }
    .rem-pill.late { background: #ef4444; color: #fff; } .rem-pill.today { background: #ef4444; color: #fff; } .rem-pill.soon { background: #f59e0b; color: #fff; }
    .rem-empty { color: var(--text-muted); font-size: 14px; }
    .tpl-box { border: 1.5px dashed var(--primary); border-radius: var(--radius-lg); padding: 14px 16px; margin-bottom: 16px; background: var(--primary-light); }
    .tpl-box > label { font-weight: 700; display: block; margin-bottom: 8px; }
    .tpl-row { display: grid; grid-template-columns: 1fr 160px; gap: 8px; }
    .tpl-box .modern-input { margin-bottom: 8px; }
    #tpl-fields .form-group { margin-bottom: 0; }
    @media (max-width: 560px) { .tpl-row { grid-template-columns: 1fr; } }`;
    document.head.appendChild(css);

    // ======================== PENGINGAT ========================
    const MON = { jan: 0, feb: 1, mar: 2, apr: 3, mei: 4, may: 4, jun: 5, jul: 6, agu: 7, aug: 7, sep: 8, okt: 9, oct: 9, nov: 10, des: 11, dec: 11 };
    function parseTgl(t) {
        const m = String(t).match(/(\d{1,2})[-\s]([A-Za-z]{3})[a-z]*[-\s](\d{2,4})/); if (!m) return null;
        const mo = MON[m[2].toLowerCase()]; if (mo === undefined) return null;
        let y = +m[3]; if (y < 100) y += 2000; return new Date(y, mo, +m[1]);
    }
    const sod = d => new Date(d.getFullYear(), d.getMonth(), d.getDate());
    const addDays = (d, n) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);

    // Urutan kepentingan: UB > Responsi > Praktikum/Ujian/OSCE > Tutorial > Kelas > lainnya
    const RANK = [
        [/\bUB\b|ujian\s*blok/i, 5, 'UB'],
        [/responsi/i, 4, 'Responsi'],
        [/osce|ujian|praktikum|skills?\s*lab|\blab(oratorium)?\b|kuis|quiz|\btes\b/i, 3, 'Praktikum / Ujian'],
        [/tutor/i, 2, 'Tutorial'],
        [/kuliah|kelas|pleno|ceramah|diskusi|\bdr\.|prof/i, 1, 'Kelas']
    ];
    function rank(txt) { for (const [re, sc, lb] of RANK) if (re.test(txt)) return { sc, lb }; return { sc: 0, lb: 'Kegiatan' }; }

    function dayItems(J, d) {
        const e = J.find(x => x.d.getTime() === d.getTime()); if (!e) return null;
        return e.j.sesi.filter(s => s && s.kegiatan && s.kegiatan.trim() !== '-')
            .map(s => Object.assign({ jam: s.jam, kegiatan: s.kegiatan }, rank(s.kegiatan)))
            .sort((a, b) => b.sc - a.sc || String(a.jam).localeCompare(String(b.jam)));
    }

    function reminderData() {
        const today = sod(new Date()), tmr = addDays(today, 1);
        const J = (dbData.jadwalCustom || []).filter(j => j && Array.isArray(j.sesi)).map(j => ({ j, d: parseTgl(j.tgl) })).filter(x => x.d);
        const besok = dayItems(J, tmr);
        const tugas = (dbData.tugas || []).map(t => {
            const m = String(t.deadline || '').match(/^\d{4}-\d{2}-\d{2}/); if (!m) return null;
            return { nama: t.nama, days: Math.round((new Date(m[0] + 'T00:00:00') - today) / 86400000) };
        }).filter(t => t && t.days <= 3).sort((a, b) => a.days - b.days);
        const next = [];
        for (let o = 2; o <= 7; o++) {
            const it = dayItems(J, addDays(today, o)); if (!it) continue;
            it.filter(x => x.sc >= 3).forEach(x => next.push(Object.assign({ off: o, d: addDays(today, o) }, x)));
        }
        next.sort((a, b) => a.off - b.off || b.sc - a.sc);
        return { tmr, besok, tugas, next: next.slice(0, 5) };
    }

    const pillDays = n => n < 0 ? ['Terlewat', 'late'] : n === 0 ? ['Hari ini', 'today'] : n === 1 ? ['Besok', 'soon'] : [n + ' hari lagi', ''];
    const dm = d => d.toLocaleDateString('id-ID', { weekday: 'long', day: 'numeric', month: 'short' });

    function reminderHtml(R) {
        let h = '<h3>\ud83d\udd14 Pengingat</h3>';
        h += `<div class="rem-sec"><h4>Besok \u00b7 ${esc(dm(R.tmr))}</h4>`;
        if (R.besok === null) h += '<p class="rem-empty">Jadwal besok belum diisi.</p>';
        else if (!R.besok.length) h += '<p class="rem-empty">Tidak ada kegiatan terjadwal besok. Waktu yang pas untuk mengulang materi. \ud83d\udcd6</p>';
        else {
            const top = R.besok[0];
            h += `<div class="rem-top ${top.sc >= 3 ? 'lv' + top.sc : ''}"><small>${top.sc >= 3 ? '\u2b50 Paling krusial besok' : 'Kegiatan pertama besok'} \u00b7 <span class="rem-pill ${top.sc >= 3 ? 'lv' + top.sc : ''}">${esc(top.lb)}</span></small><b>${esc(top.kegiatan)}</b><small>\ud83d\udd52 ${esc(top.jam)}</small></div>`;
            h += R.besok.slice(1).map(x => `<div class="rem-row"><span>${esc(x.kegiatan)}<br><small style="color:var(--text-muted)">\ud83d\udd52 ${esc(x.jam)}</small></span><span class="rem-pill ${x.sc >= 3 ? 'lv' + x.sc : ''}">${esc(x.lb)}</span></div>`).join('');
        }
        h += '</div>';
        h += '<div class="rem-sec"><h4>Tugas yang deadline-nya mepet</h4>';
        h += R.tugas.length ? R.tugas.map(t => { const [lb, cl] = pillDays(t.days); return `<div class="rem-row"><span>${esc(t.nama)}</span><span class="rem-pill ${cl}">${lb}</span></div>`; }).join('') : '<p class="rem-empty">Tidak ada tugas yang mepet. \ud83c\udf89</p>';
        h += '</div>';
        if (R.next.length) {
            h += '<div class="rem-sec"><h4>Segera (7 hari ke depan)</h4>' + R.next.map(x => `<div class="rem-row"><span>${esc(x.kegiatan)}<br><small style="color:var(--text-muted)">${esc(dm(x.d))} \u00b7 ${esc(x.jam)}</small></span><span class="rem-pill lv${x.sc}">${esc(x.lb)} \u00b7 ${x.off} hari</span></div>`).join('') + '</div>';
        }
        return h;
    }

    function renderReminder() {
        const old = $('smart-rem'); if (old) old.remove();   // Pengingat sudah digabung ke kartu "Jadwal & Pengingat" (Bagian 19)
        return;
        const home = $('tab-home'); if (!home || !currentUser) return;
        let c = $('smart-rem');
        if (!c) {
            c = document.createElement('div'); c.id = 'smart-rem'; c.className = 'card smart-rem';
            const g = $('greeting'); if (g) g.after(c); else home.prepend(c);
        }
        const html = reminderHtml(reminderData());
        if (c.dataset.h !== html) { c.innerHTML = html; c.dataset.h = html; }
    }

    function loginToast() {
        try { if (sessionStorage.getItem('a9_rem_shown')) return; sessionStorage.setItem('a9_rem_shown', '1'); } catch (e) { }
        const R = reminderData(), parts = [];
        if (R.besok && R.besok.length) { const t = R.besok[0]; parts.push(`Besok: ${t.lb} ${t.jam}`); }
        if (R.tugas.length) parts.push(`${R.tugas.length} tugas mepet`);
        if (parts.length) alert('\ud83d\udd14 ' + parts.join(' \u00b7 '));
    }

    const prevRender = window.renderAll;
    window.renderAll = function () {
        prevRender();
        try { renderReminder(); } catch (e) { console.error(e); }
    };
    // hari berganti saat halaman terbuka: perbarui pengingat
    let lastDay = new Date().toDateString();
    setInterval(() => { const d = new Date().toDateString(); if (d !== lastDay) { lastDay = d; window.renderAll(); } }, 5 * 60 * 1000);

    const prevLogin = window.finishLogin;
    window.finishLogin = function () {
        prevLogin();
        try { renderReminder(); } catch (e) { }
        (typeof dbReady !== 'undefined' ? dbReady : Promise.resolve()).then(() => setTimeout(() => { try { renderReminder(); loginToast(); } catch (e) { } }, 900));
    };
    window.renderAll();

    // ======================== TEMPLATE PENGUMUMAN ========================
    const opt = (s, k) => s ? `\n${k}${s}` : '';
    // Setiap template: kolom khusus per jenis, hasilnya berupa daftar rinci (apa, kapan, di mana, bawa apa).
    const rowsOf = r => r.filter(x => x[1]).map(x => `\u2022 ${x[0]}: ${x[1]}`).join('\n');
    const fin = (f, t, o) => {
        const s = t === 'santai';
        return {
            judul: o.judul, until: o.until || '',
            isi: [s ? o.santai : o.resmi, rowsOf(o.rows || []), f.cat ? 'Catatan: ' + f.cat : '',
                s ? (o.tutupS || 'Semangat, A9! \ud83d\udd25') : (o.tutupR || 'Mohon hadir tepat waktu dan mempersiapkan diri dengan baik. Terima kasih.')].filter(Boolean).join('\n')
        };
    };
    const wkt = (tgl, jam) => tglIndo(tgl) + (jam ? ', pukul ' + jam : '');
    const SEMS = ['Semester 1', 'Semester 2', 'Semester 3', 'Semester 4', 'Semester 5', 'Semester 6', 'Semester 7', 'Semester 8'];
    const TPL = {
        tugas: {
            label: '\ud83d\udcdd Tugas baru', kind: 'tugas',
            fields: [['mk', 'Mata kuliah / blok'], ['nama', 'Judul tugas'], ['bentuk', 'Bentuk tugas', 'select', ['Individu', 'Kelompok']], ['dl', 'Batas pengumpulan', 'date'], ['jamdl', 'Jam batas (contoh 23.59)'], ['format', 'Format berkas (contoh PDF / Word)'], ['cara', 'Dikumpulkan lewat (contoh portal, e-mail, grup)'], ['ketentuan', 'Ketentuan (halaman, font, isi wajib)'], ['cat', 'Catatan (opsional)']],
            need: ['mk', 'nama', 'dl'],
            build: (f, t) => fin(f, t, {
                judul: `\ud83d\udcdd Tugas ${f.mk}: ${f.nama}`, until: f.dl,
                resmi: `Diberitahukan kepada seluruh mahasiswa A9 bahwa terdapat tugas ${f.mk} dengan rincian berikut:`,
                santai: `Halo A9! \ud83d\udc4b Ada tugas ${f.mk}, ini rinciannya ya:`,
                rows: [['Judul tugas', f.nama], ['Bentuk', f.bentuk], ['Batas pengumpulan', f.dl ? wkt(f.dl, f.jamdl) : ''], ['Format berkas', f.format], ['Dikumpulkan lewat', f.cara], ['Ketentuan', f.ketentuan]],
                tutupR: 'Mohon dikerjakan dan dikumpulkan tepat waktu. Terima kasih.', tutupS: 'Jangan ditunda ya, semangat! \ud83d\udcaa'
            })
        },
        ub: {
            label: '\ud83d\udccc UB (Ujian Blok)', kind: 'ujian',
            fields: [['blok', 'Blok (contoh Blok 1.3)'], ['tgl', 'Tanggal', 'date'], ['jam', 'Jam (contoh 08.00-10.00)'], ['durasi', 'Durasi (opsional)'], ['bentuk', 'Bentuk ujian', 'select', ['', 'CBT di komputer', 'Tertulis', 'Online']], ['jml', 'Jumlah soal (opsional)'], ['cakupan', 'Cakupan materi'], ['tempat', 'Tempat / ruang'], ['bawa', 'Yang perlu dibawa'], ['cat', 'Catatan (opsional)']],
            need: ['blok', 'tgl'],
            build: (f, t) => fin(f, t, {
                judul: `\ud83d\udccc UB ${f.blok} \u00b7 ${tglIndo(f.tgl)}`, until: f.tgl,
                resmi: `Ujian Blok (UB) ${f.blok} akan dilaksanakan dengan rincian berikut:`,
                santai: `Heads up A9! \ud83d\udce3 UB ${f.blok} sudah dekat, ini rinciannya:`,
                rows: [['Hari/tanggal', f.tgl ? wkt(f.tgl, f.jam) : ''], ['Durasi', f.durasi], ['Bentuk ujian', f.bentuk], ['Jumlah soal', f.jml], ['Cakupan materi', f.cakupan], ['Tempat', f.tempat], ['Yang dibawa', f.bawa]],
                tutupS: 'Yuk siap-siap dari sekarang, kamu pasti bisa! \ud83d\udd25'
            })
        },
        responsi: {
            label: '\ud83d\udccc Responsi', kind: 'ujian',
            fields: [['mk', 'Mata kuliah / blok'], ['tgl', 'Tanggal', 'date'], ['jam', 'Jam (contoh 13.00-15.00)'], ['tempat', 'Tempat / ruang / link'], ['bentuk', 'Bentuk', 'select', ['', 'Tanya jawab', 'Pembahasan soal', 'Tertulis', 'CBT']], ['cakupan', 'Materi yang dibahas'], ['bawa', 'Yang perlu disiapkan'], ['cat', 'Catatan (opsional)']],
            need: ['mk', 'tgl'],
            build: (f, t) => fin(f, t, {
                judul: `\ud83d\udccc Responsi ${f.mk} \u00b7 ${tglIndo(f.tgl)}`, until: f.tgl,
                resmi: `Responsi ${f.mk} akan dilaksanakan dengan rincian berikut:`,
                santai: `Info responsi ${f.mk}, A9! \ud83d\udce3`,
                rows: [['Hari/tanggal', f.tgl ? wkt(f.tgl, f.jam) : ''], ['Tempat', f.tempat], ['Bentuk', f.bentuk], ['Materi', f.cakupan], ['Disiapkan', f.bawa]]
            })
        },
        praktikum: {
            label: '\ud83d\udd2c Praktikum / Lab', kind: 'ujian',
            fields: [['nama', 'Nama praktikum / topik'], ['mk', 'Mata kuliah / blok'], ['tgl', 'Tanggal', 'date'], ['jam', 'Jam'], ['tempat', 'Lab / ruang'], ['kelompok', 'Kelompok / sesi'], ['persiapan', 'Yang dipelajari / pretest'], ['bawa', 'Yang dibawa (jas lab, alat, dll)'], ['cat', 'Catatan (opsional)']],
            need: ['nama', 'tgl'],
            build: (f, t) => fin(f, t, {
                judul: `\ud83d\udd2c Praktikum ${f.nama} \u00b7 ${tglIndo(f.tgl)}`, until: f.tgl,
                resmi: `Praktikum ${f.nama}${f.mk ? ' (' + f.mk + ')' : ''} akan dilaksanakan dengan rincian berikut:`,
                santai: `Praktikum ${f.nama} segera datang, A9! \ud83d\udd2c Ini infonya:`,
                rows: [['Hari/tanggal', f.tgl ? wkt(f.tgl, f.jam) : ''], ['Tempat', f.tempat], ['Kelompok / sesi', f.kelompok], ['Dipelajari sebelumnya', f.persiapan], ['Yang dibawa', f.bawa]]
            })
        },
        skills: {
            label: '\ud83e\ude7a Skills Lab', kind: 'ujian',
            fields: [['nama', 'Nama Skills Lab (contoh Cuci tangan medis)'], ['tgl', 'Tanggal', 'date'], ['jam', 'Jam'], ['tempat', 'Tempat / ruang'], ['kelompok', 'Kelompok / sesi'], ['persiapan', 'Yang dipelajari sebelumnya (modul, video)'], ['bawa', 'Alat / bahan yang dibawa'], ['pakaian', 'Pakaian (contoh jas lab, sepatu tertutup)'], ['cat', 'Catatan (opsional)']],
            need: ['nama', 'tgl'],
            build: (f, t) => fin(f, t, {
                judul: `\ud83e\ude7a Skills Lab ${f.nama} \u00b7 ${tglIndo(f.tgl)}`, until: f.tgl,
                resmi: `Skills Lab "${f.nama}" akan dilaksanakan dengan rincian berikut:`,
                santai: `Skills Lab "${f.nama}" segera datang, A9! \ud83e\ude7a Ini infonya:`,
                rows: [['Hari/tanggal', f.tgl ? wkt(f.tgl, f.jam) : ''], ['Tempat', f.tempat], ['Kelompok / sesi', f.kelompok], ['Dipelajari sebelumnya', f.persiapan], ['Alat / bahan', f.bawa], ['Pakaian', f.pakaian], ['Latihan mandiri', 'pakai checklist di menu Praktikum \u203a Checklist']],
                tutupS: 'Latihan dulu pakai checklist ya, supaya lancar! \ud83d\udcaa'
            })
        },
        osce: {
            label: '\ud83c\udfaf OSCE', kind: 'ujian',
            fields: [['nama', 'Nama / semester OSCE (contoh OSCE Semester 1)'], ['tgl', 'Tanggal', 'date'], ['jam', 'Jam mulai'], ['tempat', 'Tempat'], ['kelompok', 'Pembagian kelompok / giliran'], ['stase', 'Jumlah stase'], ['durasi', 'Waktu per stase (contoh 10 menit)'], ['materi', 'Skills yang diujikan'], ['bawa', 'Yang dibawa'], ['pakaian', 'Pakaian'], ['cat', 'Catatan (opsional)']],
            need: ['tgl'],
            build: (f, t) => fin(f, t, {
                judul: `\ud83c\udfaf ${f.nama || 'OSCE'} \u00b7 ${tglIndo(f.tgl)}`, until: f.tgl,
                resmi: `${f.nama || 'OSCE'} akan dilaksanakan dengan rincian berikut:`,
                santai: `Info ${f.nama || 'OSCE'}, A9! \ud83c\udfaf Catat ya:`,
                rows: [['Hari/tanggal', f.tgl ? wkt(f.tgl, f.jam) : ''], ['Tempat', f.tempat], ['Kelompok / giliran', f.kelompok], ['Jumlah stase', f.stase], ['Waktu per stase', f.durasi], ['Skills yang diujikan', f.materi], ['Yang dibawa', f.bawa], ['Pakaian', f.pakaian]],
                tutupS: 'Latihan lewat checklist Skills Lab, kamu pasti bisa! \ud83d\udd25'
            })
        },
        tutorial: {
            label: '\ud83d\udc65 Tutorial', kind: 'ujian',
            fields: [['blok', 'Blok (contoh Blok 1.3)'], ['skenario', 'Skenario (nomor / judul)'], ['pertemuan', 'Pertemuan', 'select', ['', 'Pertemuan 1 (Seven Jump langkah 1-5)', 'Pertemuan 2 (langkah 7: laporan belajar mandiri)']], ['tgl', 'Tanggal', 'date'], ['jam', 'Jam'], ['ruang', 'Ruang tutorial'], ['tutor', 'Tutor'], ['persiapan', 'Yang disiapkan (contoh baca skenario, bawa LO)'], ['cat', 'Catatan (opsional)']],
            need: ['blok', 'skenario', 'tgl'],
            build: (f, t) => fin(f, t, {
                judul: `\ud83d\udc65 Tutorial ${f.blok}: ${f.skenario} \u00b7 ${tglIndo(f.tgl)}`, until: f.tgl,
                resmi: `Tutorial ${f.blok}, skenario "${f.skenario}", akan dilaksanakan dengan rincian berikut:`,
                santai: `Tutorial ${f.blok} segera berlangsung, A9! \ud83d\udc65`,
                rows: [['Skenario', f.skenario], ['Pertemuan', f.pertemuan], ['Hari/tanggal', f.tgl ? wkt(f.tgl, f.jam) : ''], ['Ruang', f.ruang], ['Tutor', f.tutor], ['Disiapkan', f.persiapan]]
            })
        },
        kuis: {
            label: '\u270d\ufe0f Kuis / Pretest / Tes', kind: 'ujian',
            fields: [['jenis', 'Jenis', 'select', ['Kuis', 'Pretest', 'Posttest', 'Tes']], ['mk', 'Mata kuliah / blok'], ['tgl', 'Tanggal', 'date'], ['jam', 'Jam'], ['durasi', 'Durasi (opsional)'], ['cakupan', 'Cakupan materi'], ['tempat', 'Tempat / link'], ['cat', 'Catatan (opsional)']],
            need: ['jenis', 'mk', 'tgl'],
            build: (f, t) => fin(f, t, {
                judul: `\u270d\ufe0f ${f.jenis} ${f.mk} \u00b7 ${tglIndo(f.tgl)}`, until: f.tgl,
                resmi: `${f.jenis} ${f.mk} akan dilaksanakan dengan rincian berikut:`,
                santai: `${f.jenis} ${f.mk} segera datang, A9! \u270d\ufe0f`,
                rows: [['Hari/tanggal', f.tgl ? wkt(f.tgl, f.jam) : ''], ['Durasi', f.durasi], ['Cakupan materi', f.cakupan], ['Tempat / link', f.tempat]]
            })
        },
        kuliah: {
            label: '\ud83c\udf93 Kuliah pengganti / tambahan / online', kind: 'jadwal',
            fields: [['jenis', 'Jenis', 'select', ['Kuliah pengganti', 'Kuliah tambahan', 'Kuliah online', 'Pleno']], ['mk', 'Mata kuliah / blok'], ['topik', 'Topik'], ['dosen', 'Dosen / pengampu'], ['tgl', 'Tanggal', 'date'], ['jam', 'Jam'], ['tempat', 'Ruang / link kuliah online'], ['cat', 'Catatan (opsional)']],
            need: ['jenis', 'mk', 'tgl'],
            build: (f, t) => fin(f, t, {
                judul: `\ud83c\udf93 ${f.jenis} ${f.mk} \u00b7 ${tglIndo(f.tgl)}`, until: f.tgl,
                resmi: `Diinformasikan bahwa akan ada ${f.jenis.toLowerCase()} dengan rincian berikut:`,
                santai: `Ada ${f.jenis.toLowerCase()}, A9! \ud83c\udf93 Catat ya:`,
                rows: [['Mata kuliah', f.mk], ['Topik', f.topik], ['Dosen', f.dosen], ['Hari/tanggal', f.tgl ? wkt(f.tgl, f.jam) : ''], ['Ruang / link', f.tempat]]
            })
        },
        jadwal: {
            label: '\ud83d\uddd3\ufe0f Perubahan jadwal (spesifik: apa yang dipindah)', kind: 'jadwal',
            fields: [['keg', 'Kegiatan / mata kuliah yang dipindah'], ['lamaTgl', 'Tanggal LAMA', 'date'], ['lamaJam', 'Jam lama (opsional, contoh 07.50-09.30)'], ['lamaTempat', 'Tempat lama (opsional)'], ['tgl', 'Tanggal BARU', 'date'], ['jam', 'Jam baru (opsional)'], ['tempat', 'Tempat baru (opsional)'], ['dosen', 'Dosen / pengampu (opsional)'], ['alasan', 'Alasan (opsional)'], ['cat', 'Catatan lain (opsional)']],
            need: ['keg', 'tgl'],
            build: (f, t) => {
                const sh = iso => { const m = String(iso || '').match(/^(\d{4})-(\d{2})-(\d{2})/); return m ? new Date(+m[1], +m[2] - 1, +m[3]).toLocaleDateString('id-ID', { day: 'numeric', month: 'short' }) : ''; };
                const rows = [];
                const diff = (lbl, a, b) => { if (a && b && a === b) rows.push(`\u2022 ${lbl}: tetap ${a}`); else if (a && b) rows.push(`\u2022 ${lbl}: ${a} \u2192 ${b}`); else if (b) rows.push(`\u2022 ${lbl} baru: ${b}`); else if (a) rows.push(`\u2022 ${lbl}: tetap ${a}`); };
                diff('Hari/tanggal', f.lamaTgl ? tglIndo(f.lamaTgl) : '', tglIndo(f.tgl));
                diff('Jam', f.lamaJam, f.jam);
                diff('Tempat', f.lamaTempat, f.tempat);
                const daftar = rows.join('\n');
                return {
                    judul: `\ud83d\uddd3\ufe0f ${f.keg} dipindah${f.lamaTgl ? ' ' + sh(f.lamaTgl) + ' \u2192 ' + sh(f.tgl) : ' ke ' + sh(f.tgl)}`, until: f.tgl,
                    isi: t === 'santai'
                        ? `Info perubahan jadwal ya, A9! \ud83d\udd04\n${f.keg}${f.dosen ? ' (' + f.dosen + ')' : ''} dipindah. Yang berubah:\n${daftar}${opt(f.alasan, 'Alasan: ')}${opt(f.cat, 'Catatan: ')}\nMohon sesuaikan jadwalmu ya!`
                        : `Diinformasikan bahwa jadwal ${f.keg}${f.dosen ? ' (' + f.dosen + ')' : ''} mengalami perubahan.\nRincian perubahan:\n${daftar}${opt(f.alasan, 'Alasan: ')}${opt(f.cat, 'Catatan: ')}\nMohon menyesuaikan jadwal masing-masing. Terima kasih.`
                };
            }
        },
        tiada: {
            label: '\ud83d\udeab Kelas / kegiatan ditiadakan', kind: 'jadwal',
            fields: [['keg', 'Kegiatan / mata kuliah'], ['dosen', 'Dosen / pengampu (opsional)'], ['tgl', 'Tanggal', 'date'], ['jam', 'Jam (opsional)'], ['tempat', 'Tempat (opsional)'], ['alasan', 'Alasan (opsional)'], ['ganti', 'Jadwal pengganti / tindak lanjut'], ['cat', 'Catatan (opsional)']],
            need: ['keg', 'tgl'],
            build: (f, t) => fin(f, t, {
                judul: `\ud83d\udeab ${f.keg} ditiadakan (${tglIndo(f.tgl)})`, until: f.tgl,
                resmi: `Diberitahukan bahwa kegiatan berikut ditiadakan:`,
                santai: `Info penting, A9! \ud83d\udeab Kegiatan ini ditiadakan:`,
                rows: [['Kegiatan', f.keg], ['Dosen', f.dosen], ['Yang ditiadakan', f.tgl ? wkt(f.tgl, f.jam) : ''], ['Tempat', f.tempat], ['Alasan', f.alasan], ['Pengganti / tindak lanjut', f.ganti]],
                tutupR: 'Terima kasih atas perhatiannya.', tutupS: 'Manfaatkan waktunya untuk belajar mandiri ya! \ud83d\udcda'
            })
        },
        materi: {
            label: '\ud83d\udcda Materi baru', kind: 'materi',
            fields: [['mk', 'Mata kuliah / blok'], ['topik', 'Topik materi'], ['dosen', 'Dosen / pengampu (opsional)'], ['jenis', 'Jenis berkas', 'select', ['', 'Slide', 'PDF', 'Video', 'Modul', 'Rekaman kuliah']], ['lokasi', 'Lokasi di portal (kosongkan = Kuliah \u203a Materi)'], ['cat', 'Catatan (opsional)']],
            need: ['mk', 'topik'],
            build: (f, t) => fin(f, t, {
                judul: `\ud83d\udcda Materi baru: ${f.topik}`, until: '',
                resmi: `Materi baru telah diunggah ke portal:`,
                santai: `Materi baru sudah naik, A9! \ud83d\udcda`,
                rows: [['Mata kuliah', f.mk], ['Topik', f.topik], ['Dosen', f.dosen], ['Jenis berkas', f.jenis], ['Lokasi', f.lokasi || 'menu Kuliah \u203a Materi']],
                tutupR: 'Silakan dipelajari. Terima kasih.', tutupS: 'Selamat belajar! \u2728'
            })
        },
        checklist: {
            label: '\u2705 Checklist Skills Lab baru', kind: 'file',
            fields: [['sl', 'Nama Skills Lab'], ['sem', 'Semester', 'select', SEMS], ['cat', 'Catatan (opsional)']],
            need: ['sl'],
            build: (f, t) => fin(f, t, {
                judul: `\u2705 Checklist Skills Lab: ${f.sl}`, until: '',
                resmi: `Checklist tindakan Skills Lab telah tersedia di portal:`,
                santai: `Checklist baru sudah tersedia, A9! \u2705`,
                rows: [['Skills Lab', f.sl], ['Semester', f.sem], ['Lokasi', 'menu Praktikum \u203a Checklist']],
                tutupR: 'Silakan dipakai untuk latihan. Terima kasih.', tutupS: 'Centang tiap tindakan yang sudah kamu kuasai ya! \ud83d\udcaa'
            })
        },
        penting: {
            label: '\u26a0\ufe0f Penting / mendesak', kind: 'penting',
            fields: [['hal', 'Hal yang diinformasikan'], ['tindakan', 'Yang harus dilakukan mahasiswa'], ['batas', 'Batas waktu tindakan', 'date'], ['kontak', 'Narahubung (opsional)'], ['tgl', 'Tampil sampai (opsional)', 'date']],
            need: ['hal'],
            build: (f, t) => fin(f, t, {
                judul: '\u26a0\ufe0f PENTING: ' + (f.hal.length > 50 ? f.hal.slice(0, 47) + '...' : f.hal), until: f.tgl || f.batas || '',
                resmi: 'Perhatian kepada seluruh mahasiswa A9.',
                santai: 'Perhatian A9! \u26a0\ufe0f',
                rows: [['Informasi', f.hal], ['Yang harus dilakukan', f.tindakan], ['Batas waktu', f.batas ? tglIndo(f.batas) : ''], ['Narahubung', f.kontak]],
                tutupR: 'Mohon segera ditindaklanjuti. Terima kasih.', tutupS: 'Mohon segera ditindaklanjuti ya. Terima kasih!'
            })
        },
        umum: {
            label: '\ud83d\udce2 Pengumuman umum', kind: 'info',
            fields: [['judul', 'Judul'], ['isi', 'Isi pengumuman'], ['kontak', 'Narahubung (opsional)'], ['tgl', 'Berlaku sampai (opsional)', 'date']],
            need: ['judul', 'isi'],
            build: (f, t) => fin(f, t, {
                judul: f.judul, until: f.tgl || '',
                resmi: `Kepada seluruh mahasiswa A9,\n${f.isi}`,
                santai: `Halo A9! \ud83d\udc4b\n${f.isi}`,
                rows: [['Narahubung', f.kontak]],
                tutupR: 'Demikian disampaikan. Terima kasih.', tutupS: 'Terima kasih, semangat terus! \ud83d\udcaa'
            })
        }
    };

    const jf = $('p-judul');
    if (jf) {
        const box = document.createElement('div');
        box.className = 'tpl-box';
        box.innerHTML = `<label for="tpl-type">\u2728 Pakai template (opsional)</label>
          <div class="tpl-row"><select id="tpl-type" class="modern-input"><option value="">\u2014 pilih jenis pengumuman \u2014</option>${Object.entries(TPL).map(([k, v]) => `<option value="${k}">${v.label}</option>`).join('')}</select>
            <select id="tpl-tone" class="modern-input" aria-label="Gaya bahasa"><option value="resmi">Gaya resmi</option><option value="santai">Gaya santai</option></select></div>
          <div id="tpl-fields"></div>
          <button type="button" class="btn btn-outline btn-sm" id="tpl-fill" style="display:none;">Isi otomatis ke form di bawah</button>
          <p class="hint" style="margin:8px 0 0;">Hasilnya masuk ke judul, isi, dan batas tampil di bawah. Kamu masih bisa mengeditnya sebelum disimpan.</p>`;
        (jf.closest('.form-group') || jf).before(box);

        $('tpl-type').addEventListener('change', () => {
            const T = TPL[$('tpl-type').value], wrap = $('tpl-fields');
            $('tpl-fill').style.display = T ? 'inline-flex' : 'none';
            wrap.innerHTML = T ? T.fields.map(([k, l, type, ops]) => type === 'select'
                ? `<div class="form-group"><label>${esc(l)}</label><select class="modern-input" data-f="${k}">${ops.map(o => `<option>${esc(o)}</option>`).join('')}</select></div>`
                : `<div class="form-group"><label>${esc(l)}</label><input class="modern-input" data-f="${k}" type="${type || 'text'}"></div>`).join('') : '';
        });
        $('tpl-fill').addEventListener('click', () => {
            const T = TPL[$('tpl-type').value]; if (!T) return;
            const f = {}; $('tpl-fields').querySelectorAll('[data-f]').forEach(el => { f[el.dataset.f] = el.value.trim(); });
            if (T.need.some(k => !f[k])) { alert('Lengkapi dulu kolom yang wajib (nama, tanggal, dan sejenisnya).'); return; }
            const r = T.build(f, $('tpl-tone').value);
            $('p-judul').value = r.judul; $('p-isi').value = r.isi;
            const dl = $('p-deadline'); if (dl) { if (r.until) dl.value = r.until; else { const d = new Date(); d.setDate(d.getDate() + 7); dl.value = isoLocal(d); } }
            $('p-judul').dataset.kind = T.kind;
            alert('Template terisi. Periksa lalu klik simpan pengumuman.');
        });
    }
})();

// ==========================================================================
// BAGIAN 9 - GAME SANTAI: Memory Medis, Ular, 2048
//   Menu: Latihan > Game Santai. Skor terbaik tersimpan di perangkat, per akun.
//   Jeda otomatis saat pindah menu, dan ada pengingat lembut setelah 5 menit.
// ==========================================================================

// Logika 2048 dibuat murni (tanpa DOM) supaya mudah diuji
function slide4(line) {
    const a = line.filter(Boolean); let gain = 0;
    for (let i = 0; i < a.length - 1; i++) {
        if (a[i] === a[i + 1]) { a[i] *= 2; gain += a[i]; a.splice(i + 1, 1); }
    }
    while (a.length < 4) a.push(0);
    return { a, gain };
}
// dir: 0 kiri, 1 kanan, 2 atas, 3 bawah
function moveBoard(b, dir) {
    const n = b.map(r => r.slice()); let moved = false, gain = 0;
    for (let k = 0; k < 4; k++) {
        let line = dir < 2 ? n[k].slice() : n.map(r => r[k]);
        if (dir % 2 === 1) line.reverse();
        const s = slide4(line), out = s.a;
        if (dir % 2 === 1) out.reverse();
        gain += s.gain;
        for (let i = 0; i < 4; i++) {
            const r = dir < 2 ? k : i, c = dir < 2 ? i : k;
            if (n[r][c] !== out[i]) { moved = true; n[r][c] = out[i]; }
        }
    }
    return { b: n, moved, gain };
}

(function () {
    'use strict';
    if (window.CanvasRenderingContext2D && !CanvasRenderingContext2D.prototype.roundRect) CanvasRenderingContext2D.prototype.roundRect = function (x, y, w, h) { this.rect(x, y, w, h); };
    const $ = id => document.getElementById(id);
    const fmt = s => String(Math.floor(s / 60)).padStart(2, '0') + ':' + String(s % 60).padStart(2, '0');
    const shuffle = a => { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };

    // ---------- skor terbaik (per akun, di perangkat ini) ----------
    const bkey = () => 'a9_game_' + ((currentUser && currentUser.nim) || 'admin');
    const bests = () => { try { return JSON.parse(localStorage.getItem(bkey())) || {}; } catch (e) { return {}; } };
    function setBest(k, v, lowerBetter) {
        const b = bests();
        if (b[k] === undefined || (lowerBetter ? v < b[k] : v > b[k])) {
            b[k] = v; try { localStorage.setItem(bkey(), JSON.stringify(b)); } catch (e) { }
            return true;
        }
        return false;
    }

    const css = document.createElement('style');
    css.textContent = `
    .gm-chips { display: flex; gap: 8px; flex-wrap: wrap; margin-bottom: 14px; }
    .gm-stage { display: flex; flex-direction: column; align-items: center; gap: 12px; }
    .gm-stats { display: flex; gap: 10px; flex-wrap: wrap; justify-content: center; }
    .gm-stat { background: var(--bg-base); border: 1px solid var(--border-color); border-radius: 12px; padding: 8px 16px; font-size: 13px; color: var(--text-muted); text-align: center; min-width: 84px; }
    .gm-stat b { display: block; font-size: 20px; color: var(--text-main); font-variant-numeric: tabular-nums; }
    .gm-msg { min-height: 24px; font-weight: 600; text-align: center; }
    .gm-hint { font-size: 13px; color: var(--text-muted); text-align: center; max-width: 46ch; }
    .gm-actions { display: flex; gap: 8px; flex-wrap: wrap; justify-content: center; }
    /* memory */
    .mm-grid { display: grid; gap: 10px; width: min(100%, 460px); }
    .mm-card { aspect-ratio: 1; perspective: 700px; border: none; background: none; padding: 0; cursor: pointer; }
    .mm-in { position: relative; display: block; width: 100%; height: 100%; transform-style: preserve-3d; transition: transform .35s; }
    .mm-card.open .mm-in, .mm-card.done .mm-in { transform: rotateY(180deg); }
    .mm-b, .mm-f { position: absolute; inset: 0; border-radius: 14px; display: flex; align-items: center; justify-content: center; backface-visibility: hidden; -webkit-backface-visibility: hidden; }
    .mm-b { background: var(--primary); color: var(--bg-card); font-size: 22px; font-weight: 800; }
    .mm-f { background: var(--bg-card); border: 2px solid var(--border-color); transform: rotateY(180deg); font-size: clamp(26px, 7vw, 40px); }
    .mm-card.done .mm-f { border-color: #10b981; background: rgba(16,185,129,.12); }
    .mm-card:hover:not(.open):not(.done) .mm-b { filter: brightness(1.08); }
    /* ular */
    #sn-cv { width: min(100%, 400px); aspect-ratio: 1; border-radius: 16px; background: var(--bg-base); border: 1px solid var(--border-color); touch-action: none; display: block; }
    .sn-pad { display: none; grid-template-columns: repeat(3, 58px); grid-template-rows: repeat(2, 58px); gap: 8px; justify-content: center; }
    .sn-pad button { border-radius: 14px; border: 1px solid var(--border-color); background: var(--bg-card); color: var(--text-main); font-size: 22px; cursor: pointer; }
    .sn-pad button:active { background: var(--primary-light); }
    .sn-pad [data-d="up"] { grid-column: 2; grid-row: 1; } .sn-pad [data-d="left"] { grid-column: 1; grid-row: 2; }
    .sn-pad [data-d="down"] { grid-column: 2; grid-row: 2; } .sn-pad [data-d="right"] { grid-column: 3; grid-row: 2; }
    @media (pointer: coarse) { .sn-pad { display: grid; } }
    /* 2048 */
    #g48 { display: grid; grid-template-columns: repeat(4, 1fr); gap: 8px; width: min(100%, 400px); padding: 8px; background: var(--border-color); border-radius: 16px; touch-action: none; }
    .t48 { aspect-ratio: 1; border-radius: 10px; display: flex; align-items: center; justify-content: center; font-weight: 800; font-size: clamp(18px, 6vw, 30px); background: var(--bg-card); color: var(--text-main); font-variant-numeric: tabular-nums; }
    .t48.pop { animation: t48pop .16s ease-out; }
    @keyframes t48pop { from { transform: scale(.82); } to { transform: scale(1); } }`;
    document.head.appendChild(css);

    document.querySelector('.main-content').insertAdjacentHTML('beforeend', `
    <div id="tab-game" class="tab-content" style="display:none;">
      <div class="card">
        <div class="card-header"><h3 class="card-title">\ud83c\udfae Game santai</h3></div>
        <p class="hint">Istirahat sebentar biar otak segar lagi. Skor terbaikmu tersimpan di perangkat ini.</p>
        <div class="gm-chips" id="gm-chips" role="tablist">
          <button class="chip active" data-g="memory" role="tab">\ud83e\udde0 Memory medis</button>
          <button class="chip" data-g="snake" role="tab">\ud83d\udc0d Ular</button>
          <button class="chip" data-g="g2048" role="tab">\ud83d\udd22 2048</button>
        </div>
        <div id="gm-stage" class="gm-stage"></div>
      </div>
    </div>`);
    const stage = $('gm-stage');

    // ======================= MEMORY MEDIS =======================
    function memory() {
        const EMO = ['\ud83e\udec0', '\ud83e\udec1', '\ud83e\udde0', '\ud83e\uddb4', '\ud83e\uddb7', '\ud83d\udc41\ufe0f', '\ud83d\udc89', '\ud83d\udc8a', '\ud83e\ude7a', '\ud83e\uddec', '\ud83d\udd2c', '\ud83e\ude78'];
        const LV = { mudah: { c: 4, r: 3, l: 'Mudah' }, sedang: { c: 4, r: 4, l: 'Sedang' }, sulit: { c: 6, r: 4, l: 'Sulit' } };
        let lv = 'sedang', cards = [], first = null, lock = false, moves = 0, matched = 0, sec = 0, ti = null, to = null;

        function build() {
            const L = LV[lv], pairs = L.c * L.r / 2;
            stop(); first = null; lock = false; moves = 0; matched = 0; sec = 0;
            cards = shuffle(EMO.slice(0, pairs).concat(EMO.slice(0, pairs)));
            stage.innerHTML = `
              <div class="gm-chips" id="mm-lv">${Object.entries(LV).map(([k, v]) => `<button class="chip${k === lv ? ' active' : ''}" data-lv="${k}">${v.l}</button>`).join('')}</div>
              <div class="gm-stats"><div class="gm-stat">Langkah<b id="mm-moves">0</b></div><div class="gm-stat">Waktu<b id="mm-time">00:00</b></div><div class="gm-stat">Terbaik<b id="mm-best">${bests()['memory_' + lv] ?? '-'}</b></div></div>
              <div class="mm-grid" id="mm-grid" style="grid-template-columns:repeat(${L.c},1fr)">${cards.map((e, i) => `<button type="button" class="mm-card" data-i="${i}" aria-label="Kartu ${i + 1}"><span class="mm-in"><span class="mm-b">?</span><span class="mm-f">${e}</span></span></button>`).join('')}</div>
              <div class="gm-msg" id="mm-msg" aria-live="polite"></div>
              <p class="gm-hint">Cari pasangan gambar yang sama dengan langkah sesedikit mungkin.</p>
              <div class="gm-actions"><button class="btn btn-outline" id="mm-new">\ud83d\udd04 Acak ulang</button></div>`;
        }
        function stats() { $('mm-moves').textContent = moves; $('mm-time').textContent = fmt(sec); }
        function stop() { clearInterval(ti); ti = null; clearTimeout(to); to = null; }
        function flip(i, on) { const el = stage.querySelector(`.mm-card[data-i="${i}"]`); if (el) el.classList.toggle('open', on); return el; }

        function click(e) {
            const lvb = e.target.closest('[data-lv]'); if (lvb) { lv = lvb.dataset.lv; build(); return; }
            if (e.target.closest('#mm-new')) { build(); return; }
            const c = e.target.closest('.mm-card'); if (!c || lock) return;
            const i = +c.dataset.i;
            if (c.classList.contains('open') || c.classList.contains('done')) return;
            if (!ti) ti = setInterval(() => { sec++; stats(); }, 1000);
            flip(i, true);
            if (first === null) { first = i; return; }
            moves++; stats();
            const a = first, b = i; first = null;
            if (cards[a] === cards[b]) {
                [a, b].forEach(k => { const el = stage.querySelector(`.mm-card[data-i="${k}"]`); el.classList.remove('open'); el.classList.add('done'); });
                matched++;
                if (matched === cards.length / 2) finish();
            } else {
                lock = true;
                to = setTimeout(() => { flip(a, false); flip(b, false); lock = false; }, 800);
            }
        }
        function finish() {
            stop();
            const fresh = setBest('memory_' + lv, moves, true);
            $('mm-best').textContent = bests()['memory_' + lv];
            $('mm-msg').textContent = `\ud83c\udf89 Selesai dalam ${moves} langkah, ${fmt(sec)}.${fresh ? ' Rekor baru!' : ''}`;
        }
        stage.onclick = click;
        return { init: build, stop, key() { } };
    }

    // ======================= ULAR =======================
    function snake() {
        const N = 20, CELL = 20;
        let cv, g, body, dir, queue, food, score, timer = null, running = false, over = false, speed, col;

        function mount() {
            stage.innerHTML = `
              <div class="gm-stats"><div class="gm-stat">Skor<b id="sn-score">0</b></div><div class="gm-stat">Terbaik<b id="sn-best">${bests().snake ?? 0}</b></div></div>
              <canvas id="sn-cv" width="${N * CELL}" height="${N * CELL}" aria-label="Papan permainan ular"></canvas>
              <div class="gm-msg" id="sn-msg" aria-live="polite"></div>
              <div class="gm-actions"><button class="btn btn-primary" id="sn-go">\u25b6 Mulai</button></div>
              <div class="sn-pad"><button data-d="up" aria-label="Atas">\u25b2</button><button data-d="left" aria-label="Kiri">\u25c0</button><button data-d="down" aria-label="Bawah">\u25bc</button><button data-d="right" aria-label="Kanan">\u25b6</button></div>
              <p class="gm-hint">Pakai panah atau WASD, geser jari di papan, atau tombol arah. Spasi untuk jeda. Makan titik merah, jangan menabrak dinding atau badan sendiri.</p>`;
            cv = $('sn-cv'); g = cv.getContext('2d');
            const cs = getComputedStyle(document.body);
            col = { p: cs.getPropertyValue('--primary').trim() || '#0f766e', bg: cs.getPropertyValue('--bg-base').trim() || '#f4f6f9', ln: cs.getPropertyValue('--border-color').trim() || '#e2e8f0', tx: cs.getPropertyValue('--text-main').trim() || '#0f172a' };
            reset(); draw();
            let sx = 0, sy = 0;
            cv.addEventListener('touchstart', e => { sx = e.touches[0].clientX; sy = e.touches[0].clientY; }, { passive: true });
            cv.addEventListener('touchend', e => {
                const dx = e.changedTouches[0].clientX - sx, dy = e.changedTouches[0].clientY - sy;
                if (Math.max(Math.abs(dx), Math.abs(dy)) < 24) return;
                if (Math.abs(dx) > Math.abs(dy)) setDir(dx > 0 ? 1 : -1, 0); else setDir(0, dy > 0 ? 1 : -1);
            }, { passive: true });
        }
        function reset() {
            body = [{ x: 10, y: 10 }, { x: 9, y: 10 }, { x: 8, y: 10 }]; dir = { x: 1, y: 0 }; queue = [];
            score = 0; over = false; speed = 130; spawn(); upd(); const m = $('sn-msg'); if (m) m.textContent = '';
        }
        function spawn() {
            let p; do { p = { x: Math.floor(Math.random() * N), y: Math.floor(Math.random() * N) }; } while (body.some(s => s.x === p.x && s.y === p.y));
            food = p;
        }
        function upd() { const s = $('sn-score'); if (s) s.textContent = score; }
        function loop() { clearInterval(timer); timer = setInterval(step, speed); }
        function start() {
            if (over || !body) reset();
            running = true; loop(); $('sn-go').textContent = '\u23f8 Jeda'; $('sn-msg').textContent = '';
        }
        function pause() { running = false; clearInterval(timer); timer = null; const b = $('sn-go'); if (b && !over) b.textContent = '\u25b6 Lanjut'; }
        function setDir(dx, dy) {
            if (over) return;
            const last = queue.length ? queue[queue.length - 1] : dir;
            if ((last.x === -dx && last.y === -dy) || (last.x === dx && last.y === dy)) return;
            if (queue.length < 2) queue.push({ x: dx, y: dy });
            if (!running) start();
        }
        function step() {
            if (queue.length) dir = queue.shift();
            const h = { x: body[0].x + dir.x, y: body[0].y + dir.y };
            const eat = h.x === food.x && h.y === food.y;
            const solid = eat ? body : body.slice(0, -1);
            if (h.x < 0 || h.y < 0 || h.x >= N || h.y >= N || solid.some(s => s.x === h.x && s.y === h.y)) return die();
            body.unshift(h);
            if (eat) {
                score++; upd(); spawn();
                if (score % 4 === 0 && speed > 70) { speed -= 10; loop(); }
            } else body.pop();
            draw();
        }
        function die() {
            over = true; pause(); draw();
            const fresh = setBest('snake', score, false);
            $('sn-best').textContent = bests().snake ?? 0;
            $('sn-msg').textContent = `Permainan selesai. Skor ${score}.${fresh && score > 0 ? ' Rekor baru! \ud83c\udf89' : ''}`;
            $('sn-go').textContent = '\ud83d\udd04 Main lagi';
        }
        function draw() {
            if (!g) return;
            g.fillStyle = col.bg; g.fillRect(0, 0, cv.width, cv.height);
            g.fillStyle = col.ln; g.globalAlpha = .35;
            for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) if ((x + y) % 2 === 0) g.fillRect(x * CELL, y * CELL, CELL, CELL);
            g.globalAlpha = 1;
            g.fillStyle = '#ef4444'; g.beginPath(); g.arc(food.x * CELL + CELL / 2, food.y * CELL + CELL / 2, CELL * .36, 0, 7); g.fill();
            body.forEach((s, i) => {
                g.globalAlpha = Math.max(.45, 1 - i * .03); g.fillStyle = col.p;
                g.beginPath(); g.roundRect(s.x * CELL + 1, s.y * CELL + 1, CELL - 2, CELL - 2, i === 0 ? 8 : 5); g.fill();
            });
            g.globalAlpha = 1;
            const h = body[0]; g.fillStyle = col.bg;
            [[-.2, -.15], [.2, -.15]].forEach(([ox, oy]) => { g.beginPath(); g.arc(h.x * CELL + CELL / 2 + ox * CELL + dir.x * 3, h.y * CELL + CELL / 2 + oy * CELL + dir.y * 3, 2, 0, 7); g.fill(); });
        }
        function key(e) {
            const k = e.key.toLowerCase();
            const map = { arrowup: [0, -1], w: [0, -1], arrowdown: [0, 1], s: [0, 1], arrowleft: [-1, 0], a: [-1, 0], arrowright: [1, 0], d: [1, 0] };
            if (map[k]) { e.preventDefault(); setDir(...map[k]); }
            else if (k === ' ') { e.preventDefault(); running ? pause() : start(); }
        }
        stage.onclick = e => {
            if (e.target.closest('#sn-go')) { running ? pause() : start(); return; }
            const d = e.target.closest('[data-d]');
            if (d) { const m = { up: [0, -1], down: [0, 1], left: [-1, 0], right: [1, 0] }[d.dataset.d]; setDir(m[0], m[1]); }
        };
        return { init: mount, stop() { pause(); }, key };
    }

    // ======================= 2048 =======================
    function g2048() {
        let b, score, won, over;
        function mount() {
            stage.innerHTML = `
              <div class="gm-stats"><div class="gm-stat">Skor<b id="g48-score">0</b></div><div class="gm-stat">Terbaik<b id="g48-best">${bests().g2048 ?? 0}</b></div></div>
              <div id="g48" aria-label="Papan 2048"></div>
              <div class="gm-msg" id="g48-msg" aria-live="polite"></div>
              <p class="gm-hint">Geser atau pakai panah/WASD. Gabungkan angka yang sama sampai mencapai 2048.</p>
              <div class="gm-actions"><button class="btn btn-outline" id="g48-new">\ud83d\udd04 Mulai baru</button></div>`;
            let sx = 0, sy = 0; const el = $('g48');
            el.addEventListener('touchstart', e => { sx = e.touches[0].clientX; sy = e.touches[0].clientY; }, { passive: true });
            el.addEventListener('touchend', e => {
                const dx = e.changedTouches[0].clientX - sx, dy = e.changedTouches[0].clientY - sy;
                if (Math.max(Math.abs(dx), Math.abs(dy)) < 24) return;
                if (Math.abs(dx) > Math.abs(dy)) go(dx > 0 ? 1 : 0); else go(dy > 0 ? 3 : 2);
            }, { passive: true });
            fresh();
        }
        function fresh() {
            b = Array.from({ length: 4 }, () => [0, 0, 0, 0]); score = 0; won = false; over = false;
            add(); add(); draw(null); $('g48-msg').textContent = '';
        }
        function add() {
            const e = []; b.forEach((r, i) => r.forEach((v, j) => { if (!v) e.push([i, j]); }));
            if (!e.length) return null;
            const [i, j] = e[Math.floor(Math.random() * e.length)]; b[i][j] = Math.random() < .9 ? 2 : 4; return i * 4 + j;
        }
        function draw(pop) {
            $('g48').innerHTML = b.flat().map((v, i) => {
                const k = v ? Math.log2(v) : 0;
                const st = v ? `background:hsl(172 55% ${Math.max(24, 93 - k * 6)}%);color:${k >= 4 ? '#fff' : '#0f172a'};` : '';
                return `<div class="t48${i === pop ? ' pop' : ''}" style="${st}">${v || ''}</div>`;
            }).join('');
            $('g48-score').textContent = score;
        }
        function stuck() {
            if (b.flat().includes(0)) return false;
            for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) { if ((j < 3 && b[i][j] === b[i][j + 1]) || (i < 3 && b[i][j] === b[i + 1][j])) return false; }
            return true;
        }
        function go(dir) {
            if (over) return;
            const r = moveBoard(b, dir); if (!r.moved) return;
            b = r.b; score += r.gain;
            const p = add(); draw(p);
            const m = $('g48-msg');
            if (!won && b.flat().includes(2048)) { won = true; m.textContent = '\ud83c\udf89 Kamu mencapai 2048! Boleh lanjut atau mulai baru.'; }
            if (stuck()) { over = true; m.textContent = `Tidak ada gerakan lagi. Skor ${score}.`; }
            if (setBest('g2048', score, false)) $('g48-best').textContent = score;
        }
        function key(e) {
            const map = { arrowleft: 0, a: 0, arrowright: 1, d: 1, arrowup: 2, w: 2, arrowdown: 3, s: 3 };
            const d = map[e.key.toLowerCase()];
            if (d !== undefined) { e.preventDefault(); go(d); }
        }
        stage.onclick = e => { if (e.target.closest('#g48-new')) fresh(); };
        return { init: mount, stop() { }, key };
    }

    // ======================= PENGENDALI =======================
    const GAMES = { memory, snake, g2048 };
    let cur = 'memory', inst = null, nudge = null;
    const visible = () => { const t = $('tab-game'); return t && t.style.display === 'block'; };

    function show(name) {
        if (inst) inst.stop();
        cur = name; stage.onclick = null;
        document.querySelectorAll('#gm-chips .chip').forEach(c => c.classList.toggle('active', c.dataset.g === name));
        inst = GAMES[name](); inst.init();
    }
    $('gm-chips').addEventListener('click', e => { const b = e.target.closest('[data-g]'); if (b) show(b.dataset.g); });

    document.addEventListener('keydown', e => {
        if (!visible() || !inst || e.ctrlKey || e.metaKey || e.altKey) return;
        const t = e.target.tagName; if (t === 'INPUT' || t === 'TEXTAREA' || t === 'SELECT') return;
        inst.key(e);
    });
    document.addEventListener('visibilitychange', () => { if (document.hidden && inst) inst.stop(); });

    const prevSw = window.switchTab;
    window.switchTab = function (t, b) {
        prevSw(t, b);
        if (t === 'game') {
            show(cur);
            clearTimeout(nudge);
            nudge = setTimeout(() => alert('\u2615 Sudah 5 menit istirahat. Sudah segar? Yuk lanjut belajar sebentar.'), 5 * 60 * 1000);
        } else {
            if (inst) inst.stop();
            clearTimeout(nudge);
        }
    };
})();

// ==========================================================================
// BAGIAN 10 - ALAT BELAJAR: fokus belajar (Pomodoro), catatan cepat, kalkulator IPS/IPK
//             + ekspor jadwal ke kalender (.ics). Menu: Kuliah > Alat Belajar.
//             Semua data pribadi tersimpan di perangkat ini, terpisah per akun.
// ==========================================================================
(function () {
    'use strict';
    const $ = id => document.getElementById(id);
    const esc = x => String(x == null ? '' : x).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
    const nim = () => (currentUser && currentUser.nim) || 'admin';
    const lsGet = (k, d) => { try { const v = JSON.parse(localStorage.getItem(k)); return v == null ? d : v; } catch (e) { return d; } };
    const lsSet = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { } };
    const mmss = s => { s = Math.max(0, Math.ceil(s)); return String(Math.floor(s / 60)).padStart(2, '0') + ':' + String(s % 60).padStart(2, '0'); };
    const dayKey = (d = new Date()) => d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');

    const css = document.createElement('style');
    css.textContent = `
    .al-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(320px, 1fr)); gap: 18px; align-items: start; }
    .al-grid .card { margin-bottom: 0; }
    .pm-time { font-size: clamp(52px, 12vw, 76px); font-weight: 800; text-align: center; font-variant-numeric: tabular-nums; line-height: 1.1; margin: 4px 0; }
    .pm-mode { text-align: center; font-weight: 700; color: var(--primary); margin-bottom: 8px; }
    .pm-bar { height: 8px; border-radius: 8px; background: var(--border-color); overflow: hidden; margin: 10px 0 14px; } .pm-bar i { display: block; height: 100%; width: 0; background: var(--primary); transition: width .5s linear; }
    .pm-acts { display: flex; gap: 8px; flex-wrap: wrap; justify-content: center; }
    .pm-sel { display: flex; gap: 8px; justify-content: center; margin-bottom: 12px; flex-wrap: wrap; }
    .pm-stats { display: flex; justify-content: space-between; gap: 10px; margin-top: 16px; font-size: 14px; color: var(--text-muted); }
    .pm-stats b { color: var(--text-main); font-size: 18px; display: block; }
    .pm-chart { width: 100%; height: 90px; margin-top: 8px; }
    .nt-top { display: flex; gap: 8px; margin-bottom: 10px; } .nt-top select { flex: 1; margin: 0; }
    #nt-text { height: 220px; resize: vertical; line-height: 1.55; }
    .nt-hint { font-size: 12px; color: var(--text-muted); }
    .ip-table { width: 100%; border-collapse: collapse; font-size: 14px; }
    .ip-table th { text-align: left; font-size: 12px; color: var(--text-muted); padding: 4px 4px 6px; }
    .ip-table td { padding: 3px 3px; } .ip-table .modern-input { margin: 0; padding: 8px 10px; min-height: 40px; font-size: 14px; }
    .ip-res { display: flex; gap: 12px; flex-wrap: wrap; margin-top: 14px; }
    .ip-box { flex: 1; min-width: 120px; background: var(--primary-light); border-radius: 14px; padding: 12px 16px; text-align: center; color: var(--text-muted); font-size: 13px; }
    .ip-box b { display: block; font-size: 28px; color: var(--primary); font-variant-numeric: tabular-nums; }
    .ip-prev { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; margin: 12px 0 4px; }
    .ip-prev label { font-size: 12px; font-weight: 600; color: var(--text-muted); } .ip-prev .modern-input { margin: 4px 0 0; }
    @media (max-width: 480px) { .al-grid { grid-template-columns: 1fr; } }`;
    document.head.appendChild(css);

    document.querySelector('.main-content').insertAdjacentHTML('beforeend', `
    <div id="tab-alat" class="tab-content" style="display:none;">
      <div class="al-grid">
        <div class="card">
          <div class="card-header"><h3 class="card-title">\u23f1\ufe0f Fokus belajar</h3></div>
          <div class="pm-sel" id="pm-sel"><button class="chip active" data-p="25,5">25 / 5 menit</button><button class="chip" data-p="45,10">45 / 10 menit</button><button class="chip" data-p="50,10">50 / 10 menit</button></div>
          <div class="pm-mode" id="pm-mode">Fokus</div>
          <div class="pm-time" id="pm-time" aria-live="off">25:00</div>
          <div class="pm-bar"><i id="pm-fill"></i></div>
          <div class="pm-acts"><button class="btn btn-primary" id="pm-go">\u25b6 Mulai</button><button class="btn btn-outline" id="pm-skip">\u23ed Lewati</button><button class="btn btn-outline" id="pm-reset">\u21ba Reset</button></div>
          <div class="pm-stats"><div><b id="pm-today">0</b>menit fokus hari ini</div><div style="text-align:right;"><b id="pm-week">0</b>menit 7 hari terakhir</div></div>
          <svg class="pm-chart" id="pm-chart" viewBox="0 0 280 90" role="img" aria-label="Grafik menit fokus 7 hari terakhir"></svg>
        </div>
        <div class="card">
          <div class="card-header"><h3 class="card-title">\ud83d\uddd2\ufe0f Catatan cepat</h3></div>
          <div class="nt-top"><select id="nt-sel" class="modern-input" aria-label="Pilih catatan"></select><button class="btn btn-outline btn-sm" id="nt-new">\u2795 Baru</button><button class="btn btn-danger btn-sm" id="nt-del">Hapus</button></div>
          <textarea id="nt-text" class="modern-input" placeholder="Tulis catatan belajar, rumus, atau daftar hafalan di sini. Tersimpan otomatis."></textarea>
          <p class="nt-hint" id="nt-hint">Catatan tersimpan otomatis di perangkat ini.</p>
        </div>
        <div class="card">
          <div class="card-header"><h3 class="card-title">\ud83e\uddee Kalkulator IPS / IPK</h3></div>
          <table class="ip-table"><thead><tr><th>Mata kuliah</th><th style="width:70px;">SKS</th><th style="width:90px;">Nilai</th><th style="width:36px;"></th></tr></thead><tbody id="ip-rows"></tbody></table>
          <button class="btn btn-outline btn-sm" id="ip-add" style="margin-top:8px;">\u2795 Tambah mata kuliah</button>
          <div class="ip-prev"><div><label for="ip-pi">IPK sebelumnya (opsional)</label><input id="ip-pi" class="modern-input" type="number" step="0.01" min="0" max="4" inputmode="decimal"></div><div><label for="ip-ps">Total SKS sebelumnya</label><input id="ip-ps" class="modern-input" type="number" min="0" inputmode="numeric"></div></div>
          <div class="ip-res"><div class="ip-box"><b id="ip-ips">0.00</b>IPS semester ini</div><div class="ip-box"><b id="ip-ipk">-</b>IPK gabungan</div></div>
          <p class="nt-hint" style="margin-top:10px;">Memakai skala 4,0: A=4, A-=3,7, B+=3,3, B=3, B-=2,7, C+=2,3, C=2, D=1, E=0. Skala kampus bisa berbeda, anggap ini perkiraan.</p>
        </div>
      </div>
    </div>`);

    // ======================= FOKUS BELAJAR =======================
    const ac = { ctx: null };
    function chime() {
        try {
            const C = window.AudioContext || window.webkitAudioContext; if (!ac.ctx && C) ac.ctx = new C(); const a = ac.ctx; if (!a) return; if (a.state === 'suspended') a.resume();
            [659, 784, 988].forEach((f, i) => {
                const t = a.currentTime + i * .28, o = a.createOscillator(), g = a.createGain();
                o.type = 'sine'; o.frequency.value = f; g.gain.setValueAtTime(.0001, t); g.gain.exponentialRampToValueAtTime(.3, t + .02); g.gain.exponentialRampToValueAtTime(.0001, t + 1.4);
                o.connect(g); g.connect(a.destination); o.start(t); o.stop(t + 1.5);
            });
        } catch (e) { }
    }
    const P = { f: 25, b: 5, mode: 'fokus', running: false, end: 0, left: 25 * 60 };
    const total = () => (P.mode === 'fokus' ? P.f : P.b) * 60;
    const logKey = () => 'a9_focus_' + nim();
    const baseTitle = document.title;
    function paintP() {
        const left = P.running ? (P.end - Date.now()) / 1000 : P.left;
        $('pm-time').textContent = mmss(left);
        $('pm-mode').textContent = P.mode === 'fokus' ? '\ud83c\udfaf Fokus' : '\u2615 Istirahat';
        $('pm-fill').style.width = Math.min(100, Math.max(0, (1 - left / total()) * 100)) + '%';
        $('pm-go').textContent = P.running ? '\u23f8 Jeda' : (P.left < total() ? '\u25b6 Lanjut' : '\u25b6 Mulai');
        document.title = P.running ? '\u23f1 ' + mmss(left) + ' \u00b7 ' + baseTitle : baseTitle;
    }
    function paintStats() {
        const log = lsGet(logKey(), {}), days = [];
        for (let i = 6; i >= 0; i--) { const d = new Date(); d.setDate(d.getDate() - i); days.push({ k: dayKey(d), m: log[dayKey(d)] || 0, l: d.toLocaleDateString('id-ID', { weekday: 'short' }) }); }
        $('pm-today').textContent = days[6].m; $('pm-week').textContent = days.reduce((s, d) => s + d.m, 0);
        const mx = Math.max(30, ...days.map(d => d.m));
        $('pm-chart').innerHTML = days.map((d, i) => {
            const h = Math.round(d.m / mx * 56), x = 8 + i * 38;
            return `<rect x="${x}" y="${66 - h}" width="26" height="${Math.max(h, 2)}" rx="5" style="fill:${i === 6 ? 'var(--primary)' : 'var(--primary-light)'}"><title>${d.m} menit</title></rect><text x="${x + 13}" y="84" text-anchor="middle" style="fill:var(--text-muted);font-size:10px">${esc(d.l)}</text>${d.m ? `<text x="${x + 13}" y="${60 - h}" text-anchor="middle" style="fill:var(--text-main);font-size:10px;font-weight:700">${d.m}</text>` : ''}`;
        }).join('');
    }
    function finishP(auto) {
        if (P.mode === 'fokus' && auto) { const log = lsGet(logKey(), {}); log[dayKey()] = (log[dayKey()] || 0) + P.f; lsSet(logKey(), log); }
        P.running = false; P.mode = P.mode === 'fokus' ? 'istirahat' : 'fokus'; P.left = total();
        if (auto) { chime(); alert(P.mode === 'istirahat' ? '\ud83c\udf89 Sesi fokus selesai. Waktunya istirahat sebentar.' : '\u2615 Istirahat selesai. Siap fokus lagi?'); }
        paintP(); paintStats();
    }
    setInterval(() => { if (!P.running) return; if (P.end - Date.now() <= 0) finishP(true); else paintP(); }, 500);
    $('pm-go').addEventListener('click', () => {
        if (P.running) { P.left = Math.max(0, (P.end - Date.now()) / 1000); P.running = false; }
        else { P.running = true; P.end = Date.now() + P.left * 1000; try { const C = window.AudioContext || window.webkitAudioContext; if (!ac.ctx && C) ac.ctx = new C(); if (ac.ctx) ac.ctx.resume(); } catch (e) { } }
        paintP();
    });
    $('pm-skip').addEventListener('click', () => finishP(false));
    $('pm-reset').addEventListener('click', () => { P.running = false; P.mode = 'fokus'; P.left = total(); paintP(); });
    $('pm-sel').addEventListener('click', e => {
        const b = e.target.closest('[data-p]'); if (!b) return;
        const [f, br] = b.dataset.p.split(',').map(Number); P.f = f; P.b = br; P.running = false; P.mode = 'fokus'; P.left = total();
        document.querySelectorAll('#pm-sel .chip').forEach(c => c.classList.toggle('active', c === b)); paintP();
    });

    // ======================= CATATAN =======================
    const nKey = () => 'a9_notes_' + nim();
    let notes = [], curN = null, saveT = null;
    function titleOf(n) { const t = (n.text || '').split('\n')[0].trim(); return t ? t.slice(0, 40) : 'Catatan kosong'; }
    function loadNotes() { notes = lsGet(nKey(), []); if (!notes.length) notes = [{ id: Date.now(), text: '' }]; if (!notes.some(n => n.id === curN)) curN = notes[0].id; paintNotes(); }
    function paintNotes() {
        $('nt-sel').innerHTML = notes.map(n => `<option value="${n.id}"${n.id === curN ? ' selected' : ''}>${esc(titleOf(n))}</option>`).join('');
        const n = notes.find(x => x.id === curN); $('nt-text').value = n ? n.text : '';
    }
    $('nt-text').addEventListener('input', () => {
        const n = notes.find(x => x.id === curN); if (!n) return; n.text = $('nt-text').value;
        clearTimeout(saveT); saveT = setTimeout(() => { lsSet(nKey(), notes); const o = $('nt-sel').selectedOptions[0]; if (o) o.textContent = titleOf(n); $('nt-hint').textContent = 'Tersimpan \u2713 di perangkat ini.'; }, 500);
    });
    $('nt-sel').addEventListener('change', () => { curN = +$('nt-sel').value; paintNotes(); });
    $('nt-new').addEventListener('click', () => { const n = { id: Date.now(), text: '' }; notes.unshift(n); curN = n.id; lsSet(nKey(), notes); paintNotes(); $('nt-text').focus(); });
    $('nt-del').addEventListener('click', () => {
        if (!confirm('Hapus catatan ini?')) return;
        notes = notes.filter(n => n.id !== curN); lsSet(nKey(), notes); curN = null; loadNotes();
    });

    // ======================= KALKULATOR IPS / IPK =======================
    const GRADE = { 'A': 4, 'A-': 3.7, 'B+': 3.3, 'B': 3, 'B-': 2.7, 'C+': 2.3, 'C': 2, 'D': 1, 'E': 0 };
    const iKey = () => 'a9_ipk_' + nim();
    let ip = { rows: [], pi: '', ps: '' };
    function loadIp() { ip = Object.assign({ rows: [], pi: '', ps: '' }, lsGet(iKey(), {})); if (!ip.rows.length) ip.rows = [{ mk: '', sks: 2, n: 'A' }, { mk: '', sks: 2, n: 'A' }]; $('ip-pi').value = ip.pi; $('ip-ps').value = ip.ps; paintIp(); }
    function paintIp() {
        $('ip-rows').innerHTML = ip.rows.map((r, i) => `<tr><td><input class="modern-input" data-i="${i}" data-k="mk" value="${esc(r.mk)}" placeholder="Nama mata kuliah" aria-label="Mata kuliah ${i + 1}"></td>
          <td><input class="modern-input" type="number" min="0" step="1" inputmode="numeric" data-i="${i}" data-k="sks" value="${esc(r.sks)}" aria-label="SKS"></td>
          <td><select class="modern-input" data-i="${i}" data-k="n" aria-label="Nilai">${Object.keys(GRADE).map(g => `<option${g === r.n ? ' selected' : ''}>${g}</option>`).join('')}</select></td>
          <td><button class="btn btn-danger btn-sm" data-del="${i}" aria-label="Hapus baris" style="min-height:36px;padding:4px 10px;">\u2715</button></td></tr>`).join('');
        calcIp();
    }
    function calcIp() {
        let sks = 0, pts = 0; ip.rows.forEach(r => { const s = +r.sks || 0; sks += s; pts += s * (GRADE[r.n] ?? 0); });
        const ips = sks ? pts / sks : 0; $('ip-ips').textContent = ips.toFixed(2).replace('.', ',');
        const pi = parseFloat(ip.pi), ps = parseFloat(ip.ps);
        $('ip-ipk').textContent = (pi >= 0 && ps > 0 && sks + ps > 0) ? ((pi * ps + pts) / (ps + sks)).toFixed(2).replace('.', ',') : (sks ? ips.toFixed(2).replace('.', ',') : '-');
        lsSet(iKey(), ip);
    }
    $('ip-rows').addEventListener('input', e => { const t = e.target, i = t.dataset.i; if (i === undefined) return; ip.rows[+i][t.dataset.k] = t.dataset.k === 'sks' ? t.value : t.value; calcIp(); });
    $('ip-rows').addEventListener('click', e => { const d = e.target.closest('[data-del]'); if (!d) return; ip.rows.splice(+d.dataset.del, 1); if (!ip.rows.length) ip.rows.push({ mk: '', sks: 2, n: 'A' }); paintIp(); });
    $('ip-add').addEventListener('click', () => { ip.rows.push({ mk: '', sks: 2, n: 'A' }); paintIp(); const l = $('ip-rows').querySelectorAll('input[data-k="mk"]'); l[l.length - 1].focus(); });
    $('ip-pi').addEventListener('input', () => { ip.pi = $('ip-pi').value; calcIp(); });
    $('ip-ps').addEventListener('input', () => { ip.ps = $('ip-ps').value; calcIp(); });

    // ======================= EKSPOR JADWAL KE KALENDER =======================
    const MON = { jan: 0, feb: 1, mar: 2, apr: 3, mei: 4, may: 4, jun: 5, jul: 6, agu: 7, aug: 7, sep: 8, okt: 9, oct: 9, nov: 10, des: 11, dec: 11 };
    function parseTgl(t) {
        const m = String(t).match(/(\d{1,2})[-\s]([A-Za-z]{3})[a-z]*[-\s](\d{2,4})/); if (!m) return null;
        const mo = MON[m[2].toLowerCase()]; if (mo === undefined) return null;
        let y = +m[3]; if (y < 100) y += 2000; return new Date(y, mo, +m[1]);
    }
    const icsEsc = s => String(s).replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n');
    const utc = d => d.getUTCFullYear() + String(d.getUTCMonth() + 1).padStart(2, '0') + String(d.getUTCDate()).padStart(2, '0') + 'T' + String(d.getUTCHours()).padStart(2, '0') + String(d.getUTCMinutes()).padStart(2, '0') + '00Z';
    function buildIcs() {
        const today = new Date(); today.setHours(0, 0, 0, 0);
        const L = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Portal A9//Jadwal//ID', 'CALSCALE:GREGORIAN', 'X-WR-CALNAME:Jadwal Kuliah A9'];
        let n = 0; const stamp = utc(new Date());
        (dbData.jadwalCustom || []).forEach((day, di) => {
            const d = parseTgl(day.tgl); if (!d || d < today || !Array.isArray(day.sesi)) return;
            day.sesi.forEach((s, si) => {
                if (!s || !s.kegiatan || s.kegiatan.trim() === '-') return;
                const m = String(s.jam || '').match(/(\d{1,2})[.:](\d{2})\s*[-\u2013]\s*(\d{1,2})[.:](\d{2})/);
                L.push('BEGIN:VEVENT', `UID:a9-${di}-${si}-${d.getTime()}@portal-a9`, 'DTSTAMP:' + stamp);
                if (m) {
                    // jam di jadwal adalah WIB (UTC+7)
                    const a = new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate(), +m[1] - 7, +m[2])), b = new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate(), +m[3] - 7, +m[4]));
                    L.push('DTSTART:' + utc(a), 'DTEND:' + utc(b));
                } else {
                    const ymd = d.getFullYear() + String(d.getMonth() + 1).padStart(2, '0') + String(d.getDate()).padStart(2, '0');
                    const nx = new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1), ymd2 = nx.getFullYear() + String(nx.getMonth() + 1).padStart(2, '0') + String(nx.getDate()).padStart(2, '0');
                    L.push('DTSTART;VALUE=DATE:' + ymd, 'DTEND;VALUE=DATE:' + ymd2);
                }
                L.push('SUMMARY:' + icsEsc(s.kegiatan), 'DESCRIPTION:' + icsEsc('Jadwal kuliah A9' + (s.jam ? ' \u00b7 ' + s.jam + ' WIB' : '')), 'BEGIN:VALARM', 'TRIGGER:-PT30M', 'ACTION:DISPLAY', 'DESCRIPTION:' + icsEsc(s.kegiatan), 'END:VALARM', 'END:VEVENT');
                n++;
            });
        });
        L.push('END:VCALENDAR');
        return { text: L.join('\r\n'), n };
    }
    const chips = $('jd-chips');
    if (chips) {
        chips.insertAdjacentHTML('afterend', '<div style="margin-bottom:12px;"><button type="button" class="btn btn-outline btn-sm" id="jd-ics">\ud83d\udcc5 Tambahkan ke kalender HP / laptop (.ics)</button></div>');
        $('jd-ics').addEventListener('click', () => {
            const r = buildIcs(); if (!r.n) { alert('Belum ada jadwal ke depan yang bisa diekspor.'); return; }
            const url = URL.createObjectURL(new Blob([r.text], { type: 'text/calendar;charset=utf-8' }));
            const a = document.createElement('a'); a.href = url; a.download = 'jadwal-a9.ics'; document.body.appendChild(a); a.click(); a.remove();
            setTimeout(() => URL.revokeObjectURL(url), 2000);
            alert(r.n + ' kegiatan diekspor. Buka file .ics untuk menambahkannya ke kalender. Ada pengingat 30 menit sebelumnya.');
        });
    }

    // muat data pribadi setelah login (per akun)
    const prevLogin = window.finishLogin;
    window.finishLogin = function () { prevLogin(); curN = null; loadNotes(); loadIp(); paintStats(); };
    paintP(); paintStats();
})();

// ==========================================================================
// BAGIAN 7 - DESAIN v3 & PERFORMA KETIK
// ==========================================================================

// Tunda (debounce) semua kolom pencarian supaya daftar tidak digambar ulang di setiap huruf
(function () {
    const SEL = '#jd-search, #pa-search, .fv-bar input, .search-box, .fd-search';
    document.addEventListener('input', e => {
        const t = e.target;
        if (e.__again || !t.matches || !t.matches(SEL)) return;
        e.stopImmediatePropagation();
        clearTimeout(t.__deb);
        t.__deb = setTimeout(() => {
            const ev = new Event('input', { bubbles: true });
            ev.__again = true;
            t.dispatchEvent(ev);
        }, 160);
    }, true);
    window.addEventListener('offline', () => alert('Kamu sedang offline. Perubahan belum bisa tersimpan.'));
    window.addEventListener('online', () => alert('Kembali online.'));
})();

// --------------------------------------------------------------------------
// 1) Sistem desain
//    Arah: tenang dan klinis (teal tua + tinta biru-hitam), kartu putih datar
//    dengan garis tipis, satu huruf (Plus Jakarta Sans). Aksen kuat hanya di
//    sapaan Beranda dan tombol utama; sisanya sengaja sunyi.
// --------------------------------------------------------------------------
(function () {
    'use strict';

    // Huruf: dimuat tanpa memblokir tampilan (display=swap). Tanpa internet, jatuh ke huruf sistem.
    if (!document.getElementById('a9-font')) {
        const pc = document.createElement('link'); pc.rel = 'preconnect'; pc.href = 'https://fonts.gstatic.com'; pc.crossOrigin = '';
        const f = document.createElement('link'); f.id = 'a9-font'; f.rel = 'stylesheet';
        f.href = 'https://fonts.googleapis.com/css2?family=Plus+Jakarta+Sans:wght@400;500;600;700;800&display=swap';
        document.head.append(pc, f);
    }
    if (!document.querySelector('meta[name="viewport"]')) {
        const m = document.createElement('meta'); m.name = 'viewport'; m.content = 'width=device-width, initial-scale=1, viewport-fit=cover'; document.head.appendChild(m);
    }

    const css = document.createElement('style');
    css.id = 'a9-v3';
    css.textContent = `
/* ================= Token ================= */
:root, body {
  --primary: #0f766e; --primary-hover: #115e59; --primary-light: #e7f4f1;
  --bg-base: #f4f6f9; --bg-card: #ffffff;
  --text-main: #0f172a; --text-muted: #5b6679; --border-color: #e2e8f0;
  --warning: #d97706; --danger: #dc2626;
  --radius-sm: 8px; --radius-md: 12px; --radius-lg: 16px; --radius-xl: 20px;
  --shadow-sm: 0 1px 2px rgba(15,23,42,.06);
  --shadow-lg: 0 1px 2px rgba(15,23,42,.04), 0 10px 28px -14px rgba(15,23,42,.14);
  --shadow-glow: 0 0 0 3px rgba(15,118,110,.2);
  --font: 'Plus Jakarta Sans', system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif;
}
body.theme-dark {
  --primary: #2dd4bf; --primary-hover: #5eead4; --primary-light: rgba(45,212,191,.12);
  --bg-base: #0b1220; --bg-card: #121a2c;
  --text-main: #e8edf6; --text-muted: #9aa7bd; --border-color: #243049;
  --shadow-sm: none; --shadow-lg: 0 10px 28px -16px rgba(0,0,0,.6);
  --shadow-glow: 0 0 0 3px rgba(45,212,191,.25);
}
body.theme-dark .btn-primary, body.theme-dark .nav-pill.active, body.theme-dark .chip.active,
body.theme-dark .cx-btn.done, body.theme-dark .cbt-nav-btn.done, body.theme-dark .trk span.on { color: #04211e; }
body.theme-dark .greeting { color: #04211e; }
body.theme-dark .dl-late { background: rgba(220,38,38,.18); color: #fca5a5; }
body.theme-dark .dl-soon { background: rgba(217,119,6,.2); color: #fcd34d; }
body.theme-dark .osce-st.warn { background: rgba(245,158,11,.12); color: #fcd34d; }
body.theme-dark .osce-st.done { background: rgba(239,68,68,.12); color: #fca5a5; }
body.theme-dark .osce-big.warn, body.theme-dark .osce-banner.warn { background: rgba(245,158,11,.12); color: #fcd34d; }
body.theme-dark .osce-big.done, body.theme-dark .osce-banner.end { background: rgba(239,68,68,.12); color: #fca5a5; }

/* ================= Dasar & performa ================= */
html { -webkit-text-size-adjust: 100%; }
body { font-family: var(--font); background: var(--bg-base); color: var(--text-main); line-height: 1.55; letter-spacing: -.003em; -webkit-font-smoothing: antialiased; text-rendering: optimizeLegibility; overscroll-behavior-y: none; }
* { -webkit-tap-highlight-color: transparent; }
button, a, input, select, textarea, summary, label { touch-action: manipulation; }
button, input, select, textarea { font-family: inherit; }
::selection { background: var(--primary-light); color: var(--text-main); }
/* blur di atas konten besar membuat ketikan tersendat, diganti permukaan solid */
* { -webkit-backdrop-filter: none !important; backdrop-filter: none !important; }
/* ganti 'transition: all' yang boros dengan properti yang perlu saja */
.card, .btn, .nav-pill, .sn-chip, .chip, .modern-input, .option-label, .fv-folder, .cx-btn {
  transition: background-color .15s ease, border-color .15s ease, color .15s ease, box-shadow .15s ease, transform .15s ease;
}
h1, h2, h3, h4 { letter-spacing: -.02em; line-height: 1.25; }
.tabular, #cbt-timer, .osce-time, #g-timer, .score-number { font-variant-numeric: tabular-nums; }
.main-content { max-width: 1120px; margin-inline: auto; padding-inline: clamp(12px, 3vw, 28px); }
@keyframes a9-in { from { opacity: 0; transform: translateY(6px); } to { opacity: 1; transform: none; } }
.tab-content { animation: a9-in .22s ease-out; }

/* ================= Kartu ================= */
.card { background: var(--bg-card); border: 1px solid var(--border-color); border-radius: var(--radius-xl); box-shadow: var(--shadow-lg); padding: clamp(16px, 2.4vw, 26px); margin-bottom: 18px; }
.card-header { padding-bottom: 14px; margin-bottom: 16px; border-bottom: 1px solid var(--border-color); }
.card-title { font-size: clamp(17px, 2vw, 20px); font-weight: 700; }

/* ================= Tombol ================= */
.btn { border-radius: 10px; font-weight: 600; font-size: 14px; padding: 10px 18px; min-height: 42px; border: 1px solid var(--border-color); cursor: pointer; display: inline-flex; align-items: center; justify-content: center; gap: 8px; }
.btn:active { transform: scale(.97); }
.btn-sm { min-height: 36px; padding: 6px 14px; font-size: 13px; }
.btn-lg { min-height: 48px; padding: 12px 24px; font-size: 15px; }
.btn-primary { background: var(--primary); border-color: var(--primary); color: #fff; box-shadow: var(--shadow-sm); }
.btn-primary:hover { background: var(--primary-hover); border-color: var(--primary-hover); }
.btn-outline { background: var(--bg-card); color: var(--text-main); }
.btn-outline:hover { background: var(--primary-light); border-color: var(--primary); color: var(--primary); }
.btn-danger { background: #fff1f1; color: var(--danger); border-color: #fecaca; }
.btn-danger:hover { background: var(--danger); color: #fff; border-color: var(--danger); }
body.theme-dark .btn-danger { background: rgba(220,38,38,.12); border-color: rgba(220,38,38,.35); color: #fca5a5; }
.btn:disabled { opacity: .5; cursor: not-allowed; transform: none; }
:focus-visible { outline: 3px solid var(--primary); outline-offset: 2px; border-radius: 6px; }

/* ================= Input ================= */
.modern-input { width: 100%; background: var(--bg-card); color: var(--text-main); border: 1px solid var(--border-color); border-radius: 10px; padding: 11px 14px; min-height: 44px; font-size: 16px; margin-bottom: 12px; }
.modern-input::placeholder { color: var(--text-muted); opacity: .8; }
.modern-input:hover { border-color: #b8c2d1; }
.modern-input:focus { outline: none; border-color: var(--primary); box-shadow: var(--shadow-glow); }
textarea.modern-input { line-height: 1.5; }
.form-group label { display: block; font-size: 13px; font-weight: 600; margin-bottom: 6px; color: var(--text-main); }
.admin-form-box { background: transparent; border: 1.5px dashed var(--border-color); border-radius: var(--radius-lg); padding: 14px 16px; }

/* ================= Navigasi ================= */
.simple-nav { background: var(--bg-card); border-bottom: 1px solid var(--border-color); box-shadow: none; }
.nav-pill { border: 1px solid transparent; background: transparent; color: var(--text-muted); font-weight: 600; border-radius: 12px; cursor: pointer; }
.nav-pill:hover { background: var(--bg-base); color: var(--text-main); }
.nav-pill.active { background: var(--primary); color: #fff; box-shadow: var(--shadow-sm); }
#sn-sub { background: var(--bg-base); }
#sn-sub .sn-chip.active { background: var(--bg-card); color: var(--primary); box-shadow: var(--shadow-sm); font-weight: 700; }
.sn-badge { background: var(--danger); }
@media (max-width: 768px) {
  #sn-main { background: var(--bg-card); border-top: 1px solid var(--border-color); box-shadow: 0 -6px 20px -12px rgba(15,23,42,.25); }
  #sn-main .nav-pill { font-size: 11px; font-weight: 600; }
  #sn-main .nav-pill.active { background: var(--primary-light); color: var(--primary); box-shadow: none; }
  body.theme-dark #sn-main .nav-pill.active { color: var(--primary); }
  #sn-sub { overflow-x: auto; scroll-snap-type: x proximity; }
  #sn-sub .sn-chip { scroll-snap-align: start; min-height: 40px; }
}

/* ================= Beranda ================= */
.greeting { background: var(--primary); color: #fff; border-radius: var(--radius-xl); padding: clamp(20px, 3vw, 30px); margin-bottom: 18px; }
.greeting h3 { font-size: clamp(20px, 3vw, 26px); font-weight: 800; }
.greeting p { opacity: .9; margin-top: 4px; }
.upd-card { background: var(--primary-light); border: 1px solid var(--primary); }

/* ================= Tabel ================= */
.table-responsive { border: 1px solid var(--border-color); border-radius: var(--radius-lg); overflow-x: auto; background: var(--bg-card); -webkit-overflow-scrolling: touch; }
.modern-table { width: 100%; border-collapse: collapse; font-size: 14px; }
.modern-table th { text-align: left; font-size: 13px; font-weight: 700; color: var(--text-muted); background: var(--bg-base); padding: 12px 16px; border-bottom: 1px solid var(--border-color); white-space: nowrap; }
.modern-table td { padding: 13px 16px; border-bottom: 1px solid var(--border-color); vertical-align: middle; }
.modern-table tbody tr:last-child td { border-bottom: none; }
.modern-table tr:hover td { background: var(--primary-light); }
@media (max-width: 640px) {
  .modern-table td { padding: 10px 14px; }
}

/* ================= Chip, jadwal, folder ================= */
.chip, .sn-chip { border-radius: 999px; min-height: 38px; }
.chip.active { background: var(--primary); color: #fff; border-color: var(--primary); }
.jd { border-radius: var(--radius-lg); background: var(--bg-card); }
.jd.today { background: var(--primary-light); box-shadow: none; border-color: var(--primary); }
.jd-tag { border-radius: 999px; }
.fv-folder { background: var(--bg-card); border-radius: var(--radius-lg); }
.fv-folder:hover { transform: translateY(-1px); box-shadow: var(--shadow-lg); }
.fv-file { background: var(--bg-card); border-radius: var(--radius-md); }
.dl-badge { border-radius: 999px; }

/* ================= CBT & latihan ================= */
.cbtx-title { color: var(--text-main); }
.q-text { font-size: clamp(16px, 2vw, 18px); line-height: 1.65; font-weight: 500; max-width: 75ch; margin-bottom: 14px; }
.options { list-style: none; padding: 0; margin: 0; display: grid; gap: 10px; }
.option-label { display: flex; align-items: center; gap: 10px; min-height: 54px; border: 1.5px solid var(--border-color); border-radius: 14px; background: var(--bg-card); cursor: pointer; padding: 14px 18px; }
.option-label:hover { border-color: var(--primary); background: var(--primary-light); }
button.option-label.picked { border-color: var(--primary); background: var(--primary-light); box-shadow: inset 0 0 0 1px var(--primary); }
.option-label.correct-answer { border-color: #10b981 !important; background: rgba(16,185,129,.12) !important; }
.option-label.wrong-answer { border-color: #ef4444 !important; background: rgba(239,68,68,.1) !important; }
.cbt-feedback { border-radius: var(--radius-md); padding: 14px 16px; margin-top: 14px; line-height: 1.6; }
.cbt-image { max-width: 100%; height: auto; border-radius: var(--radius-md); border: 1px solid var(--border-color); }
.cbtx-side { background: var(--bg-card); border-radius: var(--radius-lg); }
.cx-btn { min-height: 38px; border-radius: 10px; }
.cx-btn.cur { outline-color: var(--primary); }
#cbt-timer, .cbt-timer { font-variant-numeric: tabular-nums; border-radius: 999px; font-weight: 800; }
.apres { background: var(--primary); border-radius: var(--radius-lg); }
.score-number { font-weight: 800; color: var(--primary); }
.prog-stat { background: var(--bg-card); }
.prog-stat b { font-weight: 800; }
.prog-trend, .report-recommendation { border-radius: var(--radius-md); }
.empty-state { text-align: center; padding: 40px 16px; color: var(--text-muted); }
.empty-icon { font-size: 44px; margin-bottom: 8px; }
.empty-state h3 { color: var(--text-main); margin-bottom: 4px; }
@media (max-width: 900px) {
  .cbtx-nav { position: sticky; bottom: 76px; background: var(--bg-base); padding: 10px 0; z-index: 5; }
  .cbtx-nav .btn { flex: 1; }
}

/* ================= OSCE ================= */
.osce-st, .osce-stase { background: var(--bg-card); border-radius: var(--radius-lg); }
.osce-time { font-weight: 800; }
.osce-big { border-radius: var(--radius-xl); background: var(--primary-light); border-color: var(--primary); }
.osce-big #g-timer { font-size: clamp(48px, 14vw, 76px); }
.osce-chip { border-radius: 999px; }

/* ================= Notifikasi ================= */
#toast-wrap { gap: 10px; }
.toast { background: var(--text-main); color: var(--bg-card); border-radius: 14px; padding: 13px 18px; font-weight: 600; text-align: left; box-shadow: 0 12px 32px -10px rgba(15,23,42,.45); }

/* ================= Login, modal, kecil-kecil ================= */
#login-page { background: radial-gradient(900px 500px at 15% -10%, var(--primary-light), transparent 60%), var(--bg-base); }
.modal-content, #preview-modal > div, #admin-settings-modal > div { border-radius: var(--radius-xl); border: 1px solid var(--border-color); }
#to-top { background: var(--bg-card); color: var(--primary); border: 1px solid var(--border-color); box-shadow: var(--shadow-lg); }
.hint, .report-hint { max-width: 70ch; }
::-webkit-scrollbar { width: 10px; height: 10px; }
::-webkit-scrollbar-thumb { background: var(--border-color); border-radius: 10px; border: 2px solid var(--bg-base); }
::-webkit-scrollbar-thumb:hover { background: var(--text-muted); }

/* ================= HP kecil ================= */
@media (max-width: 480px) {
  .card { border-radius: var(--radius-lg); padding: 16px; }
  .btn-lg { width: 100%; }
  .card-header.flex-between { flex-wrap: wrap; gap: 10px; }
  .osce-grid, .osce-peserta { grid-template-columns: 1fr; }
  .prog-stats { grid-template-columns: repeat(2, 1fr); }
}
/* hormati preferensi kurangi gerak */
@media (prefers-reduced-motion: reduce) { .tab-content { animation: none; } }
`;
    document.head.appendChild(css);

    // Terapkan ulang tema (supaya warna meta & kelas gelap ikut sistem desain baru)
    try { window.applyTheme(document.body.classList.contains('theme-dark') ? 'dark' : (window.dbData && dbData.theme) || 'light'); } catch (e) { }
})();

// ==========================================================================
// BAGIAN 11 - KUNCI MENU SAAT CBT UJIAN + SEMBUNYIKAN FORM UNGGAH LAMA
//   Ditaruh paling akhir supaya pembungkus switchTab ini yang paling luar.
// ==========================================================================
(function () {
    const locked = () => { try { return cbtStarted && cbtMode === 'exam'; } catch (e) { return false; } };
    const st = document.createElement('style');
    st.textContent = '.lb-legacy{display:none !important} body.cbt-locked #sn-main, body.cbt-locked #sn-sub{opacity:.45}';
    document.head.appendChild(st);

    const prev = window.switchTab;
    window.switchTab = function (t, b) {
        if (locked() && t !== 'cbt') { alert('\ud83d\udd12 Mode CBT sedang berjalan. Kumpulkan jawaban dulu sebelum pindah menu.'); return; }
        return prev(t, b);
    };
    setInterval(() => {
        if (document.hidden) return;
        document.body.classList.toggle('cbt-locked', locked());
        ['materi', 'lab', 'skills', 'tutorial'].forEach(t => document.querySelectorAll('#tab-' + t + ' .admin-form-box').forEach(el => el.classList.add('lb-legacy')));
    }, 500);
})();

// ==========================================================================
// BAGIAN 12 - PERBAIKAN TAMPILAN HP (scroll terkunci, tata letak melebar/aneh)
//   Ditaruh paling akhir supaya aturannya menang atas aturan sebelumnya.
// ==========================================================================
(function () {
    const css = document.createElement('style');
    css.id = 'a9-mobile-fix';
    css.textContent = `
/* Halaman selalu boleh digulir; tidak ada elemen yang mengunci tinggi/posisi body */
html { height: auto !important; }
body { height: auto !important; min-height: 100%; position: static !important; overscroll-behavior-y: auto !important; touch-action: pan-y pinch-zoom; }
@supports (overflow: clip) { html, body { overflow-x: clip; } }
.tab-content, .card { overflow: visible; min-width: 0; max-width: 100%; }
.main-content { overflow: visible; min-width: 0; width: 100%; max-width: 1120px; margin-inline: auto; }
img, video, canvas, iframe, svg { max-width: 100%; }
.table-responsive { overflow-x: auto; -webkit-overflow-scrolling: touch; touch-action: pan-x pan-y; }
.q-text, .option-label, .lb-title, .vw-t b { overflow-wrap: anywhere; word-break: normal; }

@media (max-width: 900px) {
  .cbtx { grid-template-columns: minmax(0, 1fr) !important; gap: 14px; }
  .cbtx-main { min-width: 0; }
  .cbtx-side { position: static !important; max-height: none; }
  .cx-grid { max-height: 36vh; overscroll-behavior: contain; }
  .cbtx-nav { flex-wrap: wrap; gap: 8px; bottom: calc(72px + env(safe-area-inset-bottom)) !important; }
  .cbtx-nav .btn { flex: 1 1 120px; padding-inline: 10px; }
  .cbtx-head { gap: 8px; }
  #cbt-question-container { scroll-margin-top: 110px; }
}

@media (max-width: 768px) {
  body { padding-bottom: calc(88px + env(safe-area-inset-bottom)) !important; }
  .main-content { padding-inline: 12px; margin: 12px auto; }
  .card { padding: 14px; }
  /* Menu bawah: 6 tombol muat satu baris, tidak terpotong */
  #sn-main { overflow-x: auto; scrollbar-width: none; justify-content: space-between; }
  #sn-main::-webkit-scrollbar { display: none; }
  #sn-main .nav-pill { flex: 1 1 0; min-width: 52px; padding: 6px 2px; font-size: 10.5px; }
  .simple-nav { position: sticky; top: 0; }
  #sn-sub { flex-wrap: nowrap; overflow-x: auto; scrollbar-width: none; }
  #sn-sub::-webkit-scrollbar { display: none; }
  .osce-big #g-timer { font-size: clamp(44px, 16vw, 64px); }
  .lb-top { flex-wrap: wrap; }
  .jd-row { grid-template-columns: 1fr; }
  .fd-modal { max-height: 86vh; }
}
@media (max-width: 480px) {
  .cbtx-title { font-size: 15px; }
  .option-label { padding: 12px 14px; min-height: 48px; }
  .q-text { font-size: 16px; }
}
`;
    document.head.appendChild(css);

    // Pengaman: kalau pratinjau/dialog sudah tertutup tapi gulir masih terkunci, buka lagi
    setInterval(() => {
        if (document.hidden) return;
        const viewerOpen = [...document.querySelectorAll('.vw-ov')].some(x => !x.hidden);
        if (!viewerOpen && document.body.style.overflow === 'hidden') document.body.style.overflow = '';
    }, 600);
})();

// ==========================================================================
// BAGIAN 13 - SAMAKAN PRAKTIKUM (Lab, Skills Lab, Tutorial) DENGAN MATERI + RAPIKAN LAPTOP
//   Ditaruh paling akhir. Tidak mengubah data, hanya tampilan dan pemasangan perpustakaan.
// ==========================================================================
(function () {
    const css = document.createElement('style');
    css.id = 'a9-fix13';
    css.textContent = `
/* Perpustakaan selalu selebar kartu induknya, walau induknya grid/flex */
.lb { grid-column: 1 / -1; width: 100%; max-width: 100%; min-width: 0; flex: 1 1 100%; display: block; }
.lb-content, .lb-grid { min-width: 0; }
.lb-grid { grid-template-columns: repeat(auto-fill, minmax(230px, 1fr)); }
.lb-list .lb-grid { grid-template-columns: 1fr; }
.lb-card { width: 100%; min-width: 0; }
@media (min-width: 1024px) { .lb-grid { grid-template-columns: repeat(auto-fill, minmax(250px, 1fr)); } .lb-list .lb-grid { grid-template-columns: 1fr; } }
@media (max-width: 700px) { .lb-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); } .lb-list .lb-grid { grid-template-columns: 1fr; } }
@media (max-width: 380px) { .lb-grid { grid-template-columns: 1fr; } }
`;
    document.head.appendChild(css);

    // tab (menu) tempat tiap daftar berada, ditentukan dari elemen daftarnya, bukan dari tebakan id
    const HOSTS = [
        () => document.getElementById('materi-table-body'),
        () => document.getElementById('lab-list'),
        () => document.getElementById('skills-list'),
        () => document.getElementById('tutorial-list')
    ];

    function tidy() {
        try {
            // pasang perpustakaan di halaman yang belum terpasang
            if (typeof window.finderRender === 'function') window.finderRender();
            HOSTS.forEach(get => {
                const el = get(); if (!el) return;
                const tab = el.closest('.tab-content'); if (!tab) return;
                // form unggah lama disembunyikan (admin memakai tombol Tambah di perpustakaan)
                tab.querySelectorAll('.admin-form-box').forEach(b => b.classList.add('lb-legacy'));
                // daftar lama (tabel / kartu lama) tetap tersembunyi
                const legacy = el.id === 'materi-table-body' ? el.closest('.table-responsive') : el;
                if (legacy && tab.querySelector('.lb') && legacy.style.display !== 'none') legacy.style.display = 'none';
            });
            // pengaman gulir: tidak ada yang boleh mengunci halaman saat tidak ada dialog terbuka
            const dialogOpen = [...document.querySelectorAll('.vw-ov')].some(x => !x.hidden) || !!document.querySelector('.fd-ov');
            if (!dialogOpen) {
                if (document.body.style.overflow === 'hidden') document.body.style.overflow = '';
                if (document.documentElement.style.overflow === 'hidden') document.documentElement.style.overflow = '';
                if (document.body.style.position === 'fixed') document.body.style.position = '';
            }
        } catch (e) { console.error(e); }
    }

    // setelah pindah menu, pasang ulang (menu Praktikum baru dibuka belum tentu sudah terpasang)
    const prev = window.switchTab;
    window.switchTab = function (t, b) {
        const r = prev ? prev(t, b) : undefined;
        setTimeout(tidy, 0);
        return r;
    };
    // Navigasi sederhana (Bagian 3) memanggil switchTab lewat window, jadi pembungkus ini ikut berlaku
    tidy();
    setInterval(() => { if (!document.hidden) tidy(); }, 2500);
})();

// ==========================================================================
// BAGIAN 14 - TAMPILAN SOAL DI HP, PREVIEW MATERI, TINGGI MENU
//   Ditaruh paling akhir. Hanya tampilan; data tidak diubah.
// ==========================================================================
(function () {
    const css = document.createElement('style');
    css.id = 'a9-fix14';
    css.textContent = `
/* ---- Kartu materi: preview + judul terbaca penuh ---- */
.lb-thumb { background: var(--primary-light); }
.lb-thumb img { position: absolute; inset: 0; width: 100%; height: 100%; object-fit: cover; }
.lb-thumb.k-image img { object-fit: contain; background: #0b1220; }
.lb-ph { position: absolute; inset: 0; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 4px; }
.lb-ph .lb-ico { font-size: 38px; line-height: 1; }
.lb-ph small { font-weight: 800; font-size: 12px; letter-spacing: .06em; color: var(--text-muted); }
.lb-kind { z-index: 1; }
.lb-play { z-index: 1; }
.lb-title { -webkit-line-clamp: 4; line-clamp: 4; }
.lb-tag.mk { background: var(--primary); color: #fff; }
body.theme-dark .lb-tag.mk { color: #04211e; }
.lb-tags { align-items: center; }

/* ---- Soal (CBT / latihan) ---- */
.cbtx-time { font-variant-numeric: tabular-nums; font-weight: 800; font-size: 15px; padding: 8px 12px; border-radius: 999px; background: var(--primary-light); color: var(--primary); text-align: center; white-space: nowrap; }
.cx-sidehead { display: flex; justify-content: space-between; align-items: center; gap: 8px; }
.cx-close { display: none; }
.option-text { overflow-wrap: anywhere; line-height: 1.5; }
.q-text img, .options img { max-width: 100%; height: auto; }
.cbt-image { max-height: 55vh; object-fit: contain; }

@media (max-width: 900px) {
  /* bilah Sebelumnya | tengah | Berikutnya menempel di atas menu bawah, satu baris */
  .cbtx-nav { display: grid !important; grid-template-columns: 1fr auto 1fr; gap: 8px; align-items: center; position: sticky !important;
    bottom: var(--a9-bar-h, 0px) !important; background: var(--bg-card) !important; border-top: 1px solid var(--border-color); padding: 8px 0 !important; margin: 14px 0 0; z-index: 8; }
  .cbtx-nav > :first-child { grid-column: 1; } .cbtx-nav > :last-child { grid-column: 3; }
  .cbtx-nav .btn { width: 100%; min-height: 46px; padding: 8px 6px !important; font-size: 14px; flex: none !important; }
  .cbtx-nav .btn[data-act="check"] { white-space: nowrap; }
  /* kepala soal: judul di atas, tombol bisa digeser ke samping */
  .cbtx-head { flex-direction: column; align-items: stretch; }
  .cbtx-head > span:last-child { display: flex !important; flex-wrap: nowrap; overflow-x: auto; gap: 8px; scrollbar-width: none; padding-bottom: 2px; }
  .cbtx-head > span:last-child::-webkit-scrollbar { display: none; }
  .cbtx-head .btn { flex: none; white-space: nowrap; font-size: 13px; padding: 6px 12px; }
  /* daftar soal jadi lembar yang muncul dari bawah */
  .cbtx-side.open { display: block !important; position: fixed !important; left: 8px; right: 8px; top: auto !important; bottom: calc(var(--a9-bar-h, 0px) + 8px);
    max-height: 62vh; overflow-y: auto; z-index: 960; background: var(--bg-card); box-shadow: 0 -14px 44px rgba(0,0,0,.35); border-radius: 18px; padding: 14px; }
  .cbtx-side.open .cx-grid { max-height: none; overflow: visible; grid-template-columns: repeat(auto-fill, minmax(44px, 1fr)); }
  .cbtx-side.open .cx-btn { min-height: 44px; }
  .cx-close { display: inline-flex; }
  /* pilihan jawaban mudah ditekan */
  .options { gap: 8px; }
  .option-label { min-height: 52px; align-items: flex-start; padding: 12px 14px; }
  .q-text { font-size: 16px; line-height: 1.6; }
  .cbt-feedback { font-size: 14px; }
}
@media (max-width: 768px) {
  .lb-title { font-size: 14px; }
  .lb-body { padding: 10px 11px 12px; }
  .lb-tag { font-size: 11px; padding: 2px 8px; }
  .lb-ph .lb-ico { font-size: 30px; }
}
`;
    document.head.appendChild(css);

    // tinggi menu bawah diukur supaya bilah sticky dan lembar daftar soal pas di atasnya
    const root = document.documentElement;
    function measure() {
        try {
            const bar = document.getElementById('sn-main');
            const fixedBar = bar && getComputedStyle(bar).position === 'fixed';
            root.style.setProperty('--a9-bar-h', (fixedBar ? bar.offsetHeight : 0) + 'px');
            const nav = document.querySelector('.simple-nav');
            root.style.setProperty('--a9-nav-h', (nav ? nav.offsetHeight : 0) + 'px');
        } catch (e) { }
    }
    window.addEventListener('resize', measure);
    window.addEventListener('orientationchange', measure);
    measure();
    setInterval(() => { if (!document.hidden) measure(); }, 3000);
})();

// ==========================================================================
// BAGIAN 15 - JADWAL: HAPUS OTOMATIS YANG SUDAH LEWAT + PINDAH HARI (RESCHEDULE)
//   Fungsi murni (tanpa DOM) dipakai oleh Bagian 5 (tampilan jadwal).
// ==========================================================================
function a9ParseTgl(t) {
    const MON = { jan: 0, feb: 1, mar: 2, apr: 3, mei: 4, may: 4, jun: 5, jul: 6, agu: 7, aug: 7, sep: 8, okt: 9, oct: 9, nov: 10, des: 11, dec: 11 };
    const m = String(t).match(/(\d{1,2})[-\s]([A-Za-z]{3})[a-z]*[-\s](\d{2,4})/); if (!m) return null;
    const mo = MON[m[2].toLowerCase()]; if (mo === undefined) return null;
    let y = +m[3]; if (y < 100) y += 2000; return new Date(y, mo, +m[1]);
}
function a9TglStr(d) {
    const HARI = ['Minggu', 'Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu'], BLN = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];
    return HARI[d.getDay()] + ', ' + String(d.getDate()).padStart(2, '0') + '-' + BLN[d.getMonth()] + '-' + String(d.getFullYear()).slice(2);
}
// Hari yang tanggalnya sebelum "today" dibuang. Tanggal yang tidak terbaca dibiarkan.
function a9DropPast(list, today) {
    return (list || []).filter(j => { const d = a9ParseTgl(j && j.tgl); return !d || d >= today; });
}
// Pindahkan satu kegiatan ke tanggal lain (atau ubah jamnya di hari yang sama). Mengembalikan salinan baru, atau null.
function a9MoveSesi(list, tglLama, idx, tglBaru, jamBaru, ket) {
    const L = JSON.parse(JSON.stringify(list || []));
    const src = L.find(j => j && j.tgl === tglLama); if (!src || !src.sesi || !src.sesi[idx]) return null;
    const s = src.sesi[idx], oldD = a9ParseTgl(src.tgl), key = a9TglStr(tglBaru);
    const jam = String(jamBaru || '').trim() || s.jam;
    const sameDay = !!oldD && oldD.getTime() === tglBaru.getTime();
    if (sameDay && jam === s.jam && (ket || '') === (s.catatan || '')) return null;
    const moved = Object.assign({}, s, { jam });
    if (ket) moved.catatan = ket; else delete moved.catatan;
    const start = x => { const m = String(x.jam || '').match(/(\d{1,2})[.:](\d{2})/); return m ? +m[1] * 60 + +m[2] : 99999; };
    let dst = src;
    if (sameDay) { src.sesi[idx] = moved; }
    else {
        moved.pindahDari = s.pindahDari || src.tgl;           // simpan tanggal asli sekali saja
        src.sesi.splice(idx, 1);
        dst = L.find(j => { const d = a9ParseTgl(j && j.tgl); return d && d.getTime() === tglBaru.getTime(); });
        if (!dst) { dst = { tgl: key, sesi: [] }; L.push(dst); }
        dst.sesi.push(moved);
        if (!src.sesi.length) L.splice(L.indexOf(src), 1);    // hari yang kosong dihapus
    }
    dst.sesi.sort((a, b) => start(a) - start(b));
    L.sort((a, b) => { const x = a9ParseTgl(a.tgl), y = a9ParseTgl(b.tgl); return x && y ? x - y : 0; });
    return { list: L, from: src.tgl, to: dst.tgl, nama: s.kegiatan };
}

// Admin: bersihkan hari yang sudah lewat dari database, sekali per hari (dan saat tanggal berganti).
(function () {
    let lastDay = '', busy = false;
    async function purgeJadwal() {
        if (busy || !currentUser || currentUser.role !== 'admin' || !supabaseClient) return;
        const now = new Date(), today = new Date(now.getFullYear(), now.getMonth(), now.getDate()), stamp = today.toDateString();
        if (lastDay === stamp) return;
        busy = true;
        try {
            // baca data TERBARU dulu supaya tidak menimpa perubahan orang lain dengan data lama
            const { data, error } = await supabaseClient.from('portal_db').select('value').eq('key', 'jadwal').maybeSingle();
            if (error) throw error;
            let v = data && data.value; if (typeof v === 'string') { try { v = JSON.parse(v); } catch (e) { v = null; } }
            const arr = Array.isArray(v) ? v : (v && Array.isArray(v.jadwal) ? v.jadwal : null);
            if (arr) {
                const keep = a9DropPast(arr, today);
                if (keep.length !== arr.length) {
                    const r = await supabaseClient.from('portal_db').upsert({ key: 'jadwal', value: keep }, { onConflict: 'key' });
                    if (r.error) throw r.error;
                    try { const c = JSON.parse(localStorage.getItem(CACHE_KEY) || '{}') || {}; c.jadwal = keep; localStorage.setItem(CACHE_KEY, JSON.stringify(c)); } catch (e) { }
                    console.log('Jadwal: ' + (arr.length - keep.length) + ' hari yang sudah lewat dihapus.');
                }
                dbData.jadwalCustom = keep;
                renderAll();
            }
            lastDay = stamp;
        } catch (e) { console.error('Hapus jadwal lewat gagal:', e); }
        busy = false;
    }
    setInterval(purgeJadwal, 20 * 1000);   // cukup ringan: hanya bekerja bila admin masuk dan tanggal sudah berganti
})();

// ==========================================================================
// BAGIAN 16 - TUTORIAL: MENU BLOK -> SEVEN JUMP PER SKENARIO + MODE COBA + EKSPOR KE GOOGLE DOCS
//   Ditaruh paling akhir (sebelum Bagian 17). Data disimpan di portal_db:
//     Blok 1.3 (lama) : tutorial_sj_1..4 dan tutorial_sj_docs   (tidak berubah, data lama aman)
//     Blok baru       : tutorial_sj_<key>_<no> dan tutorial_sj_docs_<key>
//   Semua mahasiswa yang login bisa mengisi bersama; draft yang belum disimpan aman di perangkat.
//   Mode Coba: isian hanya di perangkat ini (localStorage), tidak menyentuh data kelompok.
// ==========================================================================
(function () {
    const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
    const $ = id => document.getElementById(id);
    const sleep = ms => new Promise(r => setTimeout(r, ms));

    // ======================================================================
    // DAFTAR BLOK  <<<  SATU-SATUNYA TEMPAT YANG PERLU DIUBAH SAAT MENAMBAH BLOK BARU
    //
    // Cara menambah blok baru: salin template di bawah, tempel DI ATAS garis ">>> BLOK BARU"
    // (setelah koma penutup blok sebelumnya), lalu isi. Nomor skenario terisi otomatis.
    //
    //   {
    //       key: '1_4',                  // kode unik, tanpa titik/spasi. JANGAN diubah setelah mulai dipakai
    //       label: 'Blok 1.4',           // tulisan di tombol menu blok
    //       judul: 'Nama blok',          // judul lengkap blok
    //       skenario: [
    //           {
    //               judul: 'Judul skenario',
    //               topik: 'Topik / bidang ilmu skenario ini',
    //               teks: ['Paragraf 1 skenario.', 'Paragraf 2 skenario.'],
    //               hint: ['Istilah 1', 'Istilah 2']   // saran istilah untuk Langkah 1 (boleh kosong: [])
    //           },
    //           // skenario berikutnya ditempel di sini
    //       ]
    //   },
    //
    // Blok 1.3 memakai legacy: true supaya tetap membaca data lama (tutorial_sj_1..4). Jangan dipakai di blok baru.
    // ======================================================================
    const BLOK = [
        {
            key: '1_3', legacy: true,
            label: 'Blok 1.3',
            judul: 'Sistem Pencernaan dan Metabolisme',
            skenario: [
        {
            n: 1, judul: 'Perut Terasa Penuh Setelah Makan',
            topik: 'Anatomi-histologi-fisiologi dan biokimia saluran pencernaan atas',
            teks: [
                'Seorang perempuan berusia 25 tahun datang ke klinik dengan keluhan rasa tidak nyaman di ulu hati sejak 3 bulan terakhir. Pasien mengeluhkan rasa penuh setelah makan dalam porsi kecil (bloating), cepat merasa kenyang, dan sering bersendawa (burping). Keluhan kadang disertai rasa panas seperti terbakar di dada (heartburn) terutama setelah makan malam dan saat berbaring.',
                'Pasien mengatakan bahwa keluhan semakin sering muncul ketika jadwal makannya tidak teratur karena aktivitas kuliah. Ia sering mengonsumsi makanan pedas, asam, dan berlemak. Pasien juga mengaku sering langsung berbaring setelah makan.',
                'Pasien tidak mengalami keluhan muntah darah (hematemesis), BAB berwarna hitam (melena), maupun diare. Pemeriksaan fisik menunjukkan keadaan umum baik, tanda vital dalam batas normal. Pada pemeriksaan abdomen didapatkan nyeri tekan ringan di daerah epigastrium.',
                'Dokter menjelaskan bahwa keluhan pasien kemungkinan berhubungan dengan gangguan pada saluran pencernaan pasien. Dokter merencanakan edukasi tentang perubahan gaya hidup dan pemeriksaan lebih lanjut bila keluhan menetap.'
            ],
            hint: ['Ulu hati', 'Bloating', 'Burping (sendawa)', 'Heartburn', 'Hematemesis', 'Melena', 'Tanda vital', 'Nyeri tekan', 'Epigastrium']
        },
        {
            n: 2, judul: 'Sembelit di Pagi Hari',
            topik: 'Anatomi-histologi-fisiologi dan biokimia saluran pencernaan bawah',
            teks: [
                'Seorang mahasiswa laki-laki berusia 19 tahun datang ke medical center dengan keluhan tidak bisa buang air besar selama empat hari terakhir. Pasien mengeluh adanya rasa tidak nyaman di perut bagian bawah yang semakin meningkat. Pasien juga merasakan ingin buang air besar, tetapi ketika buang air besar, yang keluar hanya sedikit berupa tinja yang keras dan kering seperti kotoran kambing.',
                'Selama seminggu terakhir, pasien sibuk menghadapi ujian blok. Pasien mengaku bahwa menu makanan yang dikonsumsinya sebagian besar makanan cepat saji, kurang minum air, dan jarang mengonsumsi buah atau sayuran. Karena jadwalnya yang padat, ia sering menunda keinginan untuk buang air besar sampai rasa untuk buang air besar hilang.',
                'Pasien menyangkal adanya mual, muntah, tinja berdarah, demam, atau penurunan berat badan yang signifikan. Pemeriksaan fisik didapatkan tanda vital normal, perut sedikit buncit dengan sedikit nyeri di kuadran kiri bawah, suara usus terdengar normal, pemeriksaan colok dubur ditemukan adanya tinja keras di rektum.',
                'Dokter menyarankan agar pasien meningkatkan asupan airnya, mengonsumsi lebih banyak makanan berserat, melakukan olahraga secara teratur, dan memulai kebiasaan buang air besar secara teratur.'
            ],
            hint: ['Tinja keras dan kering', 'Kuadran kiri bawah', 'Suara usus', 'Colok dubur', 'Rektum', 'Makanan cepat saji', 'Makanan berserat']
        },
        {
            n: 3, judul: 'Mengapa Badan Saya Loyo dan Mata Terlihat Kuning?',
            topik: 'Biokimia metabolisme makromolekul',
            teks: [
                'Seorang perempuan berusia 19 tahun diantar orang tuanya ke IGD RS dengan keluhan utama lemas. Keluhan lain yang dirasakan adalah mata dan kulitnya kuning. Sekitar 5 hari yang lalu pasien sempat panas, mual, muntah dan tidak nafsu makan. Selama ini pasien dirawat sendiri di rumah, baru minum obat penurun panas, dan hanya mengonsumsi air dan buah-buahan yang disukai.',
                'Setelah melakukan pemeriksaan fisik, dokter menduga pasien mengalami infeksi virus yang menyebabkan kerusakan sel hepar dan mengganggu fungsinya. Kondisi lemas berkaitan dengan gangguan metabolisme tubuh yang dialami oleh pasien tersebut, kemungkinan karena kekurangan makromolekul karbohidrat, protein, lemak dan energi. Dokter merencanakan pemeriksaan laboratorium yang terkait dengan fungsi hepar, yaitu albumin, globulin, bilirubin, SGPT dan SGOT.'
            ],
            hint: ['Lemas', 'IGD', 'Infeksi virus', 'Kerusakan sel hepar', 'Makromolekul', 'Albumin', 'Globulin', 'Bilirubin', 'SGPT', 'SGOT']
        },
        {
            n: 4, judul: 'Pingsan Akibat Tidak Sarapan',
            topik: 'Anatomi-histologi tractus digestivus accesoria yang terlibat dalam metabolisme dan fisiologi regulasi metabolisme',
            teks: [
                'Rini, seorang karyawati berusia 24 tahun, terbangun kesiangan karena lembur semalam sebelumnya. Demi mengejar presensi pagi agar tidak terlambat, ia terburu-buru berangkat ke kantor. Ia hanya sempat minum segelas air putih dan melewatkan sarapan.',
                'Sesampainya di kantor, Rini langsung dihadapkan pada jadwal rapat pleno yang padat. Sebagai penanggung jawab proyek, ia harus melakukan presentasi di depan jajaran direksi di ruang rapat di lantai 4. Lift kantor sedang diperbaiki hari itu sehingga Rini terpaksa menaiki tangga dari kantornya di lantai 1 menuju ruang rapat di lantai 4 sambil membawa tumpukan dokumen yang cukup berat.',
                'Saat sedang berdiri mempresentasikan laporannya di ruang rapat, Rini tiba-tiba merasa sangat lemas, pusing, pandangannya mengabur dan berdebar-debar. Teman-teman kantornya yang berada di ruang rapat melihat wajah Rini memucat. Tidak lama kemudian, Rini jatuh pingsan.',
                'Oleh teman-temannya, Rini dibawa ke klinik di dekat kantornya. Dokter melakukan pemeriksaan fisik dan pemeriksaan kadar gula darah. Hasil pemeriksaan kadar gula darah menunjukkan penurunan dari nilai normalnya. Setelah Rini siuman, ia diberi segelas teh manis hangat. Beberapa saat kemudian, kondisi Rini berangsur membaik, rasa lemasnya berkurang, dan ia merasa tenaganya pulih kembali.'
            ],
            hint: ['Rapat pleno', 'Pandangan mengabur', 'Berdebar-debar', 'Pingsan', 'Siuman', 'Kadar gula darah', 'Nilai normal']
        }
            ]
        },
        // >>> BLOK BARU DITEMPEL DI ATAS GARIS INI <<<
    ];

    BLOK.forEach(b => {
        b.skenario.forEach((s, i) => { s.n = i + 1; s.hint = s.hint || []; s.teks = s.teks || []; });
        b.folder = b.legacy ? 'Tutorial/Seven Jump' : 'Tutorial/Seven Jump/' + b.label;
    });
    const skey = (b, n) => b.legacy ? 'tutorial_sj_' + n : 'tutorial_sj_' + b.key + '_' + n;
    const docsKey = b => b.legacy ? 'tutorial_sj_docs' : 'tutorial_sj_docs_' + b.key;
    const INFO = {};
    BLOK.forEach(b => b.skenario.forEach(s => {
        const k = skey(b, s.n);
        if (INFO[k]) console.error('Seven Jump: key blok dobel, data bisa bertabrakan:', b.key);
        INFO[k] = { b, n: s.n, s };
    }));
    // simpanan draf di perangkat: terpisah untuk mode asli dan Mode Coba
    const DRK = (k, m) => ((m || (trial ? 'trial' : 'real')) === 'trial' ? 'a9_sjT_draft_' : 'a9_sj_draft_') + (INFO[k].b.legacy ? INFO[k].n : INFO[k].b.key + '_' + INFO[k].n);
    const TRK = k => 'a9_sjT_srv_' + k;

    const blank = () => ({ istilah: [{ t: '', d: '' }], soal: [], lo: '', belajar: '', sumber: '', laporan: [], gambar: [], by: '', ts: 0 });
    const blankLap = () => ({ by: '', kat: '', a: '', src: '', gambar: [] });
    const KATS = ['Menjawab soal', 'Menambah informasi', 'Meluruskan / koreksi', 'Menjelaskan istilah', 'Kesimpulan'];
    const me = () => (currentUser && (currentUser.name || currentUser.nim)) || 'Anonim';
    const AUTOSAVE_MS = 5000;
    const NAMES = Array.from(new Set(Object.values(typeof allowedUsers !== 'undefined' ? allowedUsers : {})));

    // srv: versi di server | draft: perubahan belum tersimpan | base: ts server saat draft dimulai | conflict: versi teman yang lebih baru
    // Semua dikunci dengan key penyimpanan (mis. tutorial_sj_2), dan dipisah untuk mode asli vs Mode Coba.
    const mk = () => ({ srv: {}, draft: {}, base: {}, conflict: {}, docs: {} });
    const MODES = { real: mk(), trial: mk() };
    let trial = false; try { trial = sessionStorage.getItem('a9_sj_trial') === '1'; } catch (e) { }
    let srv, draft, base, conflict, docs;
    function useMode() { const o = MODES[trial ? 'trial' : 'real']; srv = o.srv; draft = o.draft; base = o.base; conflict = o.conflict; docs = o.docs; }

    let curB = 0, cur = 1, lastDoc = null, lapTarget = 0;
    let lastFetch = 0, fetching = false, timer = null, saving = false, booted = false;
    const curKey = () => skey(BLOK[curB], cur);
    window.__sjxCtx = () => ({ b: BLOK[curB], n: cur, k: curKey(), trial });

    const clone = o => JSON.parse(JSON.stringify(o));
    const view = k => draft[k] || srv[k] || blank();
    const lines = s => String(s || '').split(/\n+/).map(x => x.trim()).filter(Boolean);
    const parse = v => { if (typeof v === 'string') { try { v = JSON.parse(v); } catch (e) { v = null; } } return v; };
    // data versi lama (masalah & jawaban berupa teks) dipindah ke bentuk baru: masalah -> daftar jawaban
    function norm(d) {
        d = d || {};
        if (!Array.isArray(d.soal)) {
            const qs = String(d.masalah || '').split(/\n+/).map(x => x.trim()).filter(Boolean).map(q => ({ q, by: '', a: [] }));
            const ja = String(d.jawaban || '').trim();
            if (ja) { if (!qs.length) qs.push({ q: '', by: '', a: [] }); qs[0].a.push({ t: ja, by: '' }); }
            d.soal = qs;
        }
        delete d.masalah; delete d.jawaban;
        if (!Array.isArray(d.laporan)) d.laporan = [];
        return d;
    }
    const fmtTs = ts => ts ? new Date(ts).toLocaleString('id-ID', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : '';
    const hhmm = () => new Date().toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' });
    const toast = m => { const done = busy(m); setTimeout(done, 2500); };
    const imgSrc = g => g.id ? 'https://drive.google.com/thumbnail?id=' + g.id + '&sz=w800' : g.url;
    const metaText = k => (srv[k] && srv[k].ts)
        ? ((trial ? 'Disimpan (coba) \u00b7 ' : 'Tersimpan oleh ' + srv[k].by + ' \u00b7 ') + fmtTs(srv[k].ts))
        : (trial ? 'Belum ada isian coba' : 'Belum ada yang tersimpan');
    const mark = (b, n) => { const k = skey(b, n); return draft[k] ? ' \u2022' : (srv[k] && srv[k].ts ? ' \u2713' : ''); };
    const blokDirty = b => b.skenario.some(s => draft[skey(b, s.n)]);

    const cleanImgs = a => (Array.isArray(a) ? a : []).filter(g => g && g.url).map(g => ({ url: String(g.url), id: String(g.id || ''), cap: String(g.cap || '').trim() }));
    const cleanData = d => ({
        istilah: (d.istilah || []).map(x => ({ t: String(x.t || '').trim(), d: String(x.d || '').trim() })).filter(x => x.t || x.d),
        soal: (d.soal || []).map(x => ({ q: String(x.q || '').trim(), by: String(x.by || '').trim(), a: (x.a || []).map(a => ({ t: String(a.t || '').trim(), by: String(a.by || '').trim() })).filter(a => a.t) })).filter(x => x.q || x.a.length),
        lo: String(d.lo || '').trim(),
        belajar: String(d.belajar || '').trim(), sumber: String(d.sumber || '').trim(),
        laporan: (d.laporan || []).map(x => ({ by: String(x.by || '').trim(), kat: String(x.kat || '').trim(), a: String(x.a || '').trim(), src: String(x.src || '').trim(), gambar: cleanImgs(x.gambar) })).filter(x => x.a || x.src || x.gambar.length),
        gambar: (d.gambar || []).filter(g => g && g.url).map(g => ({ url: String(g.url), id: String(g.id || ''), cap: String(g.cap || '').trim() }))
    });
    const same = (a, b) => JSON.stringify(cleanData(a || blank())) === JSON.stringify(cleanData(b || blank()));

    // muat draf dari perangkat (mode asli & Mode Coba) dan isian Mode Coba yang sudah "tersimpan" di perangkat
    BLOK.forEach(b => b.skenario.forEach(s => {
        const k = skey(b, s.n);
        ['real', 'trial'].forEach(m => {
            try { const d = JSON.parse(localStorage.getItem(DRK(k, m)) || 'null'); if (d && d.data) { MODES[m].draft[k] = norm(d.data); MODES[m].base[k] = d.base || 0; } } catch (e) { }
        });
        try { const v = parse(localStorage.getItem(TRK(k))); if (v && typeof v === 'object') MODES.trial.srv[k] = Object.assign(blank(), norm(v)); } catch (e) { }
    }));
    useMode();

    // ---------- CSS ----------
    const css = document.createElement('style');
    css.id = 'a9-sj-css';
    css.textContent = `
#sj-root { margin: 0 0 22px; }
.sj-head { display:flex; flex-wrap:wrap; gap:8px; align-items:center; justify-content:space-between; margin-bottom:10px; }
.sj-head h3 { margin:0; color:var(--text-main); }
.sj-bloks { display:flex; flex-wrap:wrap; gap:8px; margin-bottom:6px; }
.sj-bloks button { display:flex; flex-direction:column; align-items:flex-start; text-align:left; gap:2px; min-width:150px; max-width:100%; border:1px solid var(--border-color); background:var(--bg-card); color:var(--text-main); border-radius:var(--radius-md, 10px); padding:9px 14px; cursor:pointer; font:inherit; }
.sj-bloks button.on { background:var(--primary, #2563eb); color:#fff; border-color:transparent; }
.sj-bl { font-weight:700; font-size:14px; } .sj-bj { font-size:12px; opacity:.85; } .sj-bc { font-size:11px; opacity:.7; }
.sj-blokinfo { margin:0 0 10px; }
.sj-trial { border:1.5px dashed #b45309; background:rgba(180,83,9,.09); border-radius:var(--radius-md, 10px); padding:10px 12px; margin-bottom:12px; font-size:13px; color:var(--text-main); line-height:1.5; }
.sj-tabs { display:flex; flex-wrap:wrap; gap:8px; margin-bottom:12px; }
.sj-tabs button { border:1px solid var(--border-color); background:var(--bg-base); color:var(--text-main); border-radius:999px; padding:7px 14px; cursor:pointer; font:inherit; font-size:13px; }
.sj-tabs button.on { background:var(--primary, #2563eb); color:#fff; border-color:transparent; }
.sj-card { background:var(--bg-base); border:1px solid var(--border-color); border-radius:var(--radius-md, 12px); padding:14px; margin-bottom:12px; }
.sj-card h4 { margin:0 0 4px; color:var(--text-main); }
.sj-card .sj-sub { margin:0 0 10px; font-size:12.5px; color:var(--text-muted); }
.sj-case p { margin:0 0 8px; line-height:1.55; font-size:14px; color:var(--text-main); }
.sj-card textarea { width:100%; min-height:110px; box-sizing:border-box; resize:vertical; }
.sj-row { display:grid; grid-template-columns:1fr 2fr auto; gap:8px; margin-bottom:8px; align-items:start; }
.sj-row input, .sj-row textarea { width:100%; box-sizing:border-box; min-height:0; }
.sj-row textarea { min-height:42px; }
.sj-hints { display:flex; flex-wrap:wrap; gap:6px; margin:8px 0 0; }
.sj-hints button { border:1px dashed var(--border-color); background:transparent; color:var(--text-muted); border-radius:999px; padding:3px 10px; font:inherit; font-size:12px; cursor:pointer; }
.sj-acts { display:flex; flex-wrap:wrap; gap:8px; align-items:center; margin-top:6px; }
.sj-status { font-size:12.5px; color:var(--text-muted); }
.sj-status.dirty { color:#b45309; }
.sj-status.warn { color:#b91c1c; font-weight:600; }
.sj-docs a { color:var(--primary, #2563eb); }
.sj-q { border:1px solid var(--border-color); border-radius:10px; padding:10px; margin-bottom:10px; }
.sj-qhead, .sj-a { display:grid; grid-template-columns:1fr 170px auto; gap:8px; align-items:start; margin-bottom:8px; }
.sj-qn { font-weight:700; color:var(--text-main); font-size:13px; margin-bottom:4px; display:flex; align-items:center; gap:8px; }
.sj-mv { display:inline-flex; gap:4px; } .sj-mv button { padding:1px 8px; line-height:1.4; } .sj-mv button:disabled { opacity:.35; cursor:default; }
.sj-lapr { border:1px solid var(--border-color); border-radius:12px; padding:12px; margin-bottom:12px; }
.sj-laptop { display:flex; align-items:center; justify-content:space-between; gap:8px; margin-bottom:8px; }
.sj-lapn { font-weight:700; font-size:13px; color:var(--text-main); }
.sj-lapids { display:grid; grid-template-columns:1fr 1fr; gap:8px; margin-bottom:8px; }
.sj-lapr > textarea { display:block; margin-bottom:8px; }
.sj-limgs { display:grid; grid-template-columns:repeat(auto-fill, minmax(220px, 1fr)); gap:10px; margin:4px 0 8px; }
.sj-limgs:empty { display:none; }
.sj-limg { border:1px solid var(--border-color); border-radius:10px; padding:8px; display:flex; flex-direction:column; gap:6px; }
.sj-limg img { width:100%; max-height:320px; object-fit:contain; border-radius:6px; background:rgba(128,128,128,.12); cursor:zoom-in; }
.sj-limg input { width:100%; box-sizing:border-box; }
.sj-laphead { font-size:12px; font-weight:700; color:var(--text-muted); margin-bottom:4px; }
@media (max-width:640px) { .sj-lapids { grid-template-columns:1fr; } }
.sj-laphead { font-size:12px; font-weight:700; color:var(--text-muted); margin-bottom:4px; }
.sj-lapr input, .sj-lapr textarea { width:100%; box-sizing:border-box; min-height:0; } .sj-lapr textarea { min-height:56px; }
.sj-ans { margin-left:14px; padding-left:10px; border-left:3px solid var(--border-color); }
.sj-q textarea { min-height:56px; }
.sj-q input { width:100%; box-sizing:border-box; }
.sj-imgs { display:grid; grid-template-columns:repeat(auto-fill, minmax(200px, 1fr)); gap:10px; margin-bottom:10px; }
.sj-img { border:1px solid var(--border-color); border-radius:10px; padding:8px; display:flex; flex-direction:column; gap:6px; }
.sj-img img { width:100%; height:130px; object-fit:cover; border-radius:6px; background:rgba(128,128,128,.12); }
.sj-img input { width:100%; box-sizing:border-box; }
.sj-link { border:1px solid #16a34a; background:rgba(22,163,74,.08); border-radius:12px; padding:12px; margin-bottom:12px; }
.sj-link strong { color:var(--text-main); }
.sj-link .sj-linkrow { display:flex; flex-wrap:wrap; gap:8px; margin-top:8px; align-items:center; }
.sj-link input { flex:1 1 220px; min-width:0; }
.sj-docs-box { border:1px solid var(--border-color); border-radius:12px; padding:12px; margin-top:12px; }
.sj-docs-box h4 { margin:0; }
.sj-docs-head { display:flex; flex-wrap:wrap; gap:8px; align-items:center; justify-content:space-between; margin-bottom:6px; }
.sj-doc { padding:10px 0; border-top:1px solid var(--border-color); }
.sj-doc .sj-dn { font-weight:600; word-break:break-word; }
.sj-doc .sj-linkrow { display:flex; flex-wrap:wrap; gap:8px; margin-top:6px; align-items:center; }
.sj-danger { color:#b91c1c !important; border-color:#b91c1c !important; }
@media (max-width:760px) { .sj-laphead { display:none; } .sj-lapr { grid-template-columns:1fr; border:1px solid var(--border-color); border-radius:10px; padding:8px; } }
@media (max-width:640px) { .sj-row, .sj-qhead, .sj-a { grid-template-columns:1fr; } .sj-ans { margin-left:4px; } .sj-bloks button { flex:1 1 100%; } }
`;
    document.head.appendChild(css);

    // ---------- Pemasangan ----------
    function host() { const l = $('tutorial-list'); return l ? l.closest('.tab-content') : null; }
    function ensureRoot() {
        const tab = host(); if (!tab) return null;
        let r = $('sj-root');
        if (!r) { r = document.createElement('div'); r.id = 'sj-root'; tab.insertBefore(r, tab.firstChild); wire(r); render(); }
        return r;
    }

    // ---------- Penyimpanan: server (mode asli) atau perangkat (Mode Coba) ----------
    async function remoteGet(k) {
        if (trial) { try { return parse(localStorage.getItem(TRK(k))); } catch (e) { return null; } }
        const r = await supabaseClient.from('portal_db').select('value').eq('key', k).maybeSingle();
        if (r.error) throw r.error;
        return r.data ? parse(r.data.value) : null;
    }
    async function remotePut(k, v) {
        if (trial) { localStorage.setItem(TRK(k), JSON.stringify(v)); return; }
        const w = await supabaseClient.from('portal_db').upsert({ key: k, value: v }, { onConflict: 'key' });
        if (w.error) throw w.error;
    }
    const canStore = () => trial || !!supabaseClient;

    // ---------- Pengambilan dari server (hanya blok yang sedang dibuka, satu permintaan) ----------
    async function fetchAll(force) {
        if (!currentUser || fetching || !canStore()) return;
        if (!force && Date.now() - lastFetch < 20000) return;
        fetching = true;
        const isTrial = trial, o = MODES[isTrial ? 'trial' : 'real'], b = BLOK[curB], dk = docsKey(b);
        try {
            const keys = b.skenario.map(s => skey(b, s.n)).concat(dk);
            let rows = [];
            if (isTrial) {
                keys.forEach(k => { try { const v = localStorage.getItem(TRK(k)); if (v) rows.push({ key: k, value: v }); } catch (e) { } });
            } else {
                const r = await supabaseClient.from('portal_db').select('key,value').in('key', keys);
                if (r.error) throw r.error;
                rows = r.data || [];
            }
            rows.forEach(row => {
                const v = parse(row.value);
                if (row.key === dk) { if (Array.isArray(v)) o.docs[b.key] = v; }
                else if (v && typeof v === 'object') o.srv[row.key] = Object.assign(blank(), norm(v));
            });
            lastFetch = Date.now();
        } catch (e) { console.error('Seven Jump: gagal memuat', e); }
        fetching = false;
        const r = $('sj-root');
        // jangan merusak ketikan: render ulang hanya bila fokus tidak di dalam form
        if (r && !r.contains(document.activeElement)) render();
    }

    // ---------- Draf, penyimpanan manual & autosave ----------
    function persistDraft(k) { try { localStorage.setItem(DRK(k), JSON.stringify({ data: draft[k], base: base[k] || 0, ts: Date.now() })); } catch (e) { } }
    function dropDraft(k) { delete draft[k]; delete base[k]; try { localStorage.removeItem(DRK(k)); } catch (e) { } }
    function setDraft(k, d) { if (!draft[k]) base[k] = (srv[k] && srv[k].ts) || 0; draft[k] = d; persistDraft(k); schedule(); queueLive(2500); }
    function setState(msg, cls) { const st = $('sj-state'); if (st) { st.textContent = msg; st.className = 'sj-status ' + (cls || ''); } }

    // Tulis satu skenario ke server. force=true: timpa walau teman sudah menyimpan versi lebih baru.
    async function push(k, force) {
        const d = draft[k]; if (!d) return { none: true };
        if (same(d, srv[k])) { dropDraft(k); return { none: true }; }
        const snap = JSON.stringify(cleanData(d));
        const latest = await remoteGet(k);
        if (!force && latest && (latest.ts || 0) > (base[k] || 0) && latest.by !== me()) { conflict[k] = latest; return { conflict: latest }; }
        const out = Object.assign(cleanData(d), { by: me(), ts: Date.now() });
        await remotePut(k, out);
        srv[k] = Object.assign(blank(), out); delete conflict[k]; queueLive();
        // bila selama menyimpan ada ketikan baru, draft tetap dipertahankan
        if (draft[k] && JSON.stringify(cleanData(draft[k])) === snap) dropDraft(k); else { base[k] = out.ts; persistDraft(k); }
        return { ok: out.ts };
    }

    function schedule() { clearTimeout(timer); timer = setTimeout(autosave, AUTOSAVE_MS); }

    async function autosave() {
        clearTimeout(timer);
        if (saving) { schedule(); return; }
        const ks = Object.keys(draft).filter(k => !conflict[k] && INFO[k]);
        if (!ks.length || !canStore() || !currentUser) return;
        saving = true;
        for (const k of ks) {
            const here = k === curKey();
            if (here) setState('Menyimpan otomatis...', 'dirty');
            try {
                const res = await push(k, false);
                if (here) {
                    if (res.conflict) setState('\u26a0 ' + (res.conflict.by || 'Teman') + ' menyimpan versi lebih baru. Autosave dihentikan: klik Simpan (menimpa) atau Muat ulang.', 'warn');
                    else if (res.ok) { setState(draft[k] ? 'Perubahan akan disimpan otomatis...' : 'Tersimpan otomatis ' + hhmm(), draft[k] ? 'dirty' : ''); const m = $('sj-meta'); if (m) m.textContent = metaText(k); }
                }
            } catch (e) {
                console.error('Autosave gagal', e);
                if (here) setState('Autosave gagal (draf aman di perangkat). Akan dicoba lagi.', 'warn');
                schedule();
            }
        }
        saving = false;
        refreshTabs();
    }

    async function autosaveNow() { clearTimeout(timer); await autosave(); }

    async function save() {
        collect();
        const k = curKey(), n = cur;
        if (!draft[k]) { toast('Semua perubahan sudah tersimpan.'); return; }
        if (!canStore()) { alert('Server belum terhubung. Perubahan belum tersimpan.'); return; }
        clearTimeout(timer);
        while (saving) await sleep(150);
        const done = busy('Menyimpan skenario ' + n + '...');
        try {
            let res = await push(k, false);
            if (res.conflict) {
                done();
                if (!confirm('Skenario ' + n + ' baru disimpan oleh ' + (res.conflict.by || 'teman') + ' pukul ' + fmtTs(res.conflict.ts) + '. Timpa dengan versimu?\n\nOK = timpa, Batal = tidak (muat ulang dulu).')) { render(); return; }
                res = await push(k, true);
            }
            toast((trial ? '(Coba) ' : '') + 'Skenario ' + n + ' tersimpan.');
        } catch (e) { console.error(e); alert('Gagal menyimpan. Draf tetap aman di perangkat ini, coba lagi sebentar.'); }
        finally { done(); }
        render();
    }

    // ---------- Mode Coba ----------
    async function setTrial(on) {
        collect();
        while (saving) await sleep(120);
        await autosaveNow();                        // simpan dulu isian mode yang sedang dipakai
        while (saving) await sleep(120);
        trial = !!on; try { sessionStorage.setItem('a9_sj_trial', on ? '1' : '0'); } catch (e) { }
        useMode(); lastDoc = null; lastFetch = 0;
        render(); fetchAll(true);
    }
    function resetTrial() {
        const b = BLOK[curB];
        if (!confirm('Kosongkan semua isian coba untuk ' + b.label + ' di perangkat ini? Data kelompok yang asli tidak tersentuh.')) return;
        const o = MODES.trial;
        b.skenario.forEach(s => {
            const k = skey(b, s.n);
            delete o.srv[k]; delete o.draft[k]; delete o.base[k]; delete o.conflict[k];
            try { localStorage.removeItem(TRK(k)); localStorage.removeItem(DRK(k, 'trial')); } catch (e) { }
        });
        render();
    }

    // ---------- Tampilan ----------
    function stateText() {
        const k = curKey();
        if (conflict[k]) return ['\u26a0 ' + (conflict[k].by || 'Teman') + ' menyimpan versi lebih baru. Autosave dihentikan: klik Simpan (menimpa) atau Muat ulang.', 'warn'];
        if (draft[k]) return ['Perubahan akan disimpan otomatis...', 'dirty'];
        return ['', ''];
    }
    function refreshTabs() {
        const r = $('sj-root'); if (!r) return;
        const b = BLOK[curB];
        r.querySelectorAll('.sj-tabs button').forEach(el => { const x = +el.dataset.n; el.textContent = 'Skenario ' + x + mark(b, x); });
        r.querySelectorAll('.sj-bloks button').forEach(el => { const bb = BLOK[+el.dataset.b], m = el.querySelector('.sj-bl'); if (bb && m) m.textContent = bb.label + (blokDirty(bb) ? ' \u2022' : ''); });
    }

    function trialBar() {
        const b = BLOK[curB];
        return trial
            ? `<div class="sj-trial"><strong>\ud83e\uddea MODE COBA aktif</strong> \u2014 isian hanya disimpan di perangkat ini. Tidak masuk ke data kelompok, tidak membuat Google Docs di Drive (hanya unduh .doc), dan unggah gambar dimatikan. Aman untuk coba-coba.
  <div class="sj-acts"><button type="button" class="btn btn-primary btn-sm" data-trial="off">Keluar Mode Coba</button><button type="button" class="btn btn-outline btn-sm" data-trialreset>Kosongkan isian coba (${esc(b.label)})</button></div></div>`
            : `<div class="sj-acts" style="margin:0 0 10px;"><button type="button" class="btn btn-outline btn-sm" data-trial="on">\ud83e\uddea Mode Coba</button><span class="sj-status">Mau coba-coba tanpa mengubah isian kelompok? Nyalakan Mode Coba.</span></div>`;
    }

    function linkCard() {
        if (!lastDoc) return '';
        return `<div class="sj-link"><strong>\u2705 Google Docs sudah dibuat</strong><div class="sj-status">${esc(lastDoc.name)}</div>
  <div class="sj-linkrow"><input class="modern-input" id="sj-linkinput" readonly value="${esc(lastDoc.url)}" onfocus="this.select()">
  <button type="button" class="btn btn-primary btn-sm" data-copy="${esc(lastDoc.url)}">Salin link</button>
  <a class="btn btn-outline btn-sm" href="${esc(lastDoc.url)}" target="_blank" rel="noopener">Buka</a>
  ${docxUrl(lastDoc) ? `<a class="btn btn-outline btn-sm" href="${esc(docxUrl(lastDoc))}" target="_blank" rel="noopener">\u2b07 Unduh .docx</a>` : ''}
  ${navigator.share ? '<button type="button" class="btn btn-outline btn-sm" data-share>Bagikan</button>' : ''}
  <button type="button" class="btn btn-outline btn-sm" data-closelink>Tutup</button></div>
  <div class="sj-status" style="margin-top:6px;">${lastDoc.shared === false ? 'Akses "siapa saja yang memiliki link" belum bisa diatur otomatis. Atur manual lewat tombol Bagikan di Google Docs.' : 'Siapa saja yang memiliki link ini bisa melihat dokumennya. Isinya ikut berubah otomatis saat skenario diisi atau diubah di portal.'}</div></div>`;
    }

    function render() {
        const r = $('sj-root'); if (!r) return;
        const b = BLOK[curB], s = b.skenario[cur - 1], k = curKey(), v = view(k), st = stateText();
        const head = `<div class="sj-head"><h3>\ud83d\udcdd Seven Jump</h3><span class="sj-status" id="sj-meta">${esc(s ? metaText(k) : '')}</span></div>${trialBar()}
<div class="sj-bloks" role="tablist" aria-label="Pilih blok">${BLOK.map((x, i) => `<button type="button" role="tab" data-b="${i}" class="${i === curB ? 'on' : ''}"><span class="sj-bl">${esc(x.label)}${blokDirty(x) ? ' \u2022' : ''}</span><span class="sj-bj">${esc(x.judul)}</span><span class="sj-bc">${x.skenario.length} skenario</span></button>`).join('')}</div>`;
        if (!s) { r.innerHTML = head + `<p class="sj-status">Blok ini belum punya skenario.</p>`; return; }
        const istilah = v.istilah && v.istilah.length ? v.istilah : [{ t: '', d: '' }];
        const gambar = v.gambar || [];
        const soal = v.soal && v.soal.length ? v.soal : [{ q: '', by: '', a: [{ t: '', by: '' }] }];
        const lap = v.laporan && v.laporan.length ? v.laporan : [blankLap()];
        const sumCard = `<div class="sj-card sj-sum"><h4>\ud83e\udded Rangkuman pertanyaan</h4><p class="sj-sub">Semua masalah yang sudah ditulis, diringkas dalam satu daftar. Seret barisnya ke atas atau bawah untuk mengatur urutan (di HP, tahan sebentar dulu). Ketuk barisnya untuk melompat ke masalah itu.</p>
  <div id="sj-sum">${(v.soal && v.soal.length ? v.soal : []).map((x, qi) => `<div class="sj-sumrow" data-qi="${qi}"><span class="a9-grip" role="button" aria-label="Seret untuk mengubah urutan" title="Seret untuk mengubah urutan">\u283f</span><span class="sj-sumn">${qi + 1}</span><span class="sj-sumq">${esc(x.q) || '(belum diisi)'}</span><span class="sj-sumc">${(x.a || []).filter(a => a && String(a.t || '').trim()).length} jawaban</span></div>`).join('') || '<p class="sj-sub" style="margin:0">Belum ada masalah. Tambahkan di Langkah 2\u20133 di bawah.</p>'}</div></div>`;
        const used = new Set(istilah.map(x => (x.t || '').trim().toLowerCase()));
        const dl = docs[b.key] || [];
        r.innerHTML = head + `
<div class="sj-blokinfo sj-status">${esc(b.label)} \u2013 ${esc(b.judul)}</div>
<div class="sj-tabs">${b.skenario.map(x => `<button type="button" data-n="${x.n}" class="${x.n === cur ? 'on' : ''}">Skenario ${x.n}${mark(b, x.n)}</button>`).join('')}</div>
<details class="sj-card sj-case" open><summary><strong>Skenario ${s.n}: ${esc(s.judul)}</strong></summary>
  <p class="sj-sub" style="margin-top:6px;">${esc(s.topik)}</p>${s.teks.map(p => `<p>${esc(p)}</p>`).join('')}</details>
<div class="sj-card"><h4>Langkah 1 \u2013 Klarifikasi istilah / kalimat sulit</h4><p class="sj-sub">Tulis istilah dari skenario dan artinya sesuai kesepakatan kelompok.</p>
  <div id="sj-rows">${istilah.map((x, i) => `<div class="sj-row" data-i="${i}"><input class="modern-input" data-t placeholder="Istilah" value="${esc(x.t)}"><textarea class="modern-input" data-d placeholder="Arti / penjelasan">${esc(x.d)}</textarea><button type="button" class="btn btn-outline btn-sm" data-del="${i}" title="Hapus baris">\u2715</button></div>`).join('')}</div>
  <div class="sj-acts"><button type="button" class="btn btn-outline btn-sm" data-add>+ Tambah istilah</button></div>
  <div class="sj-hints">${s.hint.filter(h => !used.has(h.toLowerCase())).map(h => `<button type="button" data-hint="${esc(h)}">+ ${esc(h)}</button>`).join('')}</div></div>
${sumCard}
<div class="sj-card"><h4>Langkah 2\u20133 \u2013 Rumusan masalah dan jawaban sementara</h4><p class="sj-sub">Tulis masalah, lalu tambahkan satu atau lebih jawaban di bawahnya. Kolom nama sengaja dikosongkan: isi sendiri bila perlu (ketik atau pilih dari daftar). Urutan masalah bisa diatur dengan tombol \u25b2 \u25bc. Jawaban sementara dibuat tanpa membuka gadget atau literatur.</p>
  <datalist id="sj-names">${NAMES.map(x => `<option value="${esc(x)}">`).join('')}</datalist>
  <div id="sj-soal">${soal.map((x, qi) => `<div class="sj-q" data-qi="${qi}">
    <span class="sj-qn">Masalah ${qi + 1} <span class="sj-mv"><button type="button" class="btn btn-outline btn-sm" data-upq="${qi}" title="Naikkan"${qi === 0 ? ' disabled' : ''}>\u25b2</button><button type="button" class="btn btn-outline btn-sm" data-dnq="${qi}" title="Turunkan"${qi === soal.length - 1 ? ' disabled' : ''}>\u25bc</button></span></span>
    <div class="sj-qhead"><textarea class="modern-input" data-q placeholder="Contoh: Mengapa ...?">${esc(x.q)}</textarea><input class="modern-input" data-qby list="sj-names" placeholder="Nama penanya" value="${esc(x.by)}"><button type="button" class="btn btn-outline btn-sm" data-delq="${qi}" title="Hapus masalah ini">\u2715</button></div>
    <div class="sj-ans">${(x.a && x.a.length ? x.a : [{ t: '', by: '' }]).map((a, ai) => `<div class="sj-a" data-ai="${ai}"><textarea class="modern-input" data-at placeholder="Jawaban ${ai + 1}">${esc(a.t)}</textarea><input class="modern-input" data-aby list="sj-names" placeholder="Nama penjawab" value="${esc(a.by)}"><button type="button" class="btn btn-outline btn-sm" data-dela="${qi}-${ai}" title="Hapus jawaban">\u2715</button></div>`).join('')}
    <button type="button" class="btn btn-outline btn-sm" data-adda="${qi}">+ Tambah jawaban</button></div></div>`).join('')}</div>
  <div class="sj-acts"><button type="button" class="btn btn-outline btn-sm" data-addq>+ Tambah masalah</button></div></div>
<div class="sj-card"><h4>Langkah 5 \u2013 Learning Objectives (LO)</h4><p class="sj-sub">Satu LO per baris.</p><textarea class="modern-input" data-f="lo" placeholder="Mahasiswa mampu menjelaskan ...">${esc(v.lo)}</textarea></div>
<div class="sj-card"><h4>Langkah 7 \u2013 Laporan hasil belajar mandiri (Pertemuan 2)</h4><p class="sj-sub">Satu kartu untuk tiap laporan: nama, kategori (misalnya menjawab soal), jawaban, sumber, dan gambar pendukungnya sendiri bila perlu. Kolom nama dikosongkan dulu, isi sendiri bila perlu.</p>
  <datalist id="sj-kats">${KATS.map(x => `<option value="${esc(x)}">`).join('')}</datalist>
  <div id="sj-lap">${lap.map((x, li) => `<div class="sj-lapr" data-li="${li}">
    <div class="sj-laptop"><span class="sj-lapn">Laporan ${li + 1}${x.by ? ' \u00b7 ' + esc(x.by) : ''}</span><button type="button" class="btn btn-outline btn-sm" data-dellap="${li}" title="Hapus laporan ini">\u2715 Hapus</button></div>
    <div class="sj-lapids"><input class="modern-input" data-lby list="sj-names" placeholder="Nama" value="${esc(x.by)}"><input class="modern-input" data-lkat list="sj-kats" placeholder="Kategori (mis. menjawab soal)" value="${esc(x.kat)}"></div>
    <textarea class="modern-input" data-la placeholder="Jawaban / informasi yang didapat">${esc(x.a)}</textarea>
    <textarea class="modern-input" data-lsrc placeholder="Sumber (judul | link)">${esc(x.src)}</textarea>
    <div class="sj-limgs">${(x.gambar || []).map((g, gi) => `<div class="sj-limg" data-url="${esc(g.url)}" data-id="${esc(g.id || '')}"><img src="${esc(imgSrc(g))}" alt="Gambar laporan ${li + 1}.${gi + 1}" loading="lazy" referrerpolicy="no-referrer"><input class="modern-input" data-lcap placeholder="Keterangan gambar" value="${esc(g.cap || '')}"><button type="button" class="btn btn-outline btn-sm" data-dellimg="${li}-${gi}">Hapus gambar</button></div>`).join('')}</div>
    <div class="sj-acts"><button type="button" class="btn btn-outline btn-sm" data-addlimg="${li}">\ud83d\uddbc\ufe0f + Gambar untuk laporan ini</button></div></div>`).join('')}</div>
  <div class="sj-acts"><button type="button" class="btn btn-outline btn-sm" data-addlap>+ Tambah laporan</button></div>
  <input type="file" id="sj-lfile" accept="image/*" multiple hidden>
  ${v.belajar ? `<p class="sj-sub" style="margin-top:12px;">Catatan lama (teks bebas dari versi sebelumnya, tetap tersimpan):</p><textarea class="modern-input" data-f="belajar">${esc(v.belajar)}</textarea>` : ''}
  ${v.sumber ? `<p class="sj-sub" style="margin-top:12px;">Daftar sumber lama (kolom sumber terpisah sudah dihapus; isi ini tetap tersimpan dan ikut ke dokumen):</p><textarea class="modern-input" data-f="sumber">${esc(v.sumber)}</textarea>` : ''}</div>
<div class="sj-card"><h4>\ud83d\uddbc\ufe0f Gambar pendukung</h4><p class="sj-sub">Tambahkan gambar (skema, foto, tabel) untuk memperkuat alasan. Tulis keterangan di bawah tiap gambar. Foto otomatis diperkecil sebelum diunggah.${trial ? ' (Dimatikan di Mode Coba.)' : ''}</p>
  <div class="sj-imgs">${gambar.map((g, i) => `<div class="sj-img" data-url="${esc(g.url)}" data-id="${esc(g.id || '')}"><img src="${esc(imgSrc(g))}" alt="Gambar ${i + 1}" loading="lazy" referrerpolicy="no-referrer"><input class="modern-input" data-cap placeholder="Keterangan / alasan gambar ini" value="${esc(g.cap || '')}"><button type="button" class="btn btn-outline btn-sm" data-delimg="${i}">Hapus dari daftar</button></div>`).join('')}</div>
  <input type="file" id="sj-file" accept="image/*" multiple hidden>
  <div class="sj-acts"><button type="button" class="btn btn-outline btn-sm" data-addimg>+ Tambah gambar</button></div></div>
${trial ? '' : linkCard()}
<div class="sj-acts">
  <button type="button" class="btn btn-primary" data-save>${trial ? 'Simpan (coba) skenario ' : 'Simpan skenario '}${s.n}</button>
  <button type="button" class="btn btn-outline" data-reload>${trial ? 'Muat ulang isian coba' : 'Muat ulang'}</button>
  <button type="button" class="btn btn-outline" data-exp="one">${trial ? 'Unduh .doc' : 'Buat Google Docs'} (skenario ${s.n})</button>
  <button type="button" class="btn btn-outline" data-exp="all">${trial ? 'Unduh .doc' : 'Buat Google Docs'} (semua skenario)</button>
  <button type="button" class="btn btn-outline" data-cp="one">Salin ke Google Docs (skenario ${s.n})</button>
  <button type="button" class="btn btn-outline" data-cp="all">Salin ke Google Docs (semua skenario)</button>
  <span class="sj-status ${st[1]}" id="sj-state">${esc(st[0])}</span></div>
${trial ? '' : docsPanel()}`;
        try {
            const sm = r.querySelector('#sj-sum');
            if (sm && window.__a9Sortable) {
                window.__a9Sortable(sm, '.sj-sumrow', () => {
                    const order = Array.from(sm.querySelectorAll('.sj-sumrow')).map(x => +x.dataset.qi);
                    const y0 = window.scrollY;
                    mutate(d => { const nx = order.map(i => d.soal[i]).filter(Boolean); if (nx.length === d.soal.length) d.soal = nx; });
                    window.scrollTo(0, y0);
                });
                sm.addEventListener('click', e => {
                    if (e.target.closest('.a9-grip')) return;
                    const row = e.target.closest('.sj-sumrow'); if (!row) return;
                    const q = r.querySelectorAll('.sj-q')[+row.dataset.qi]; if (!q) return;
                    q.scrollIntoView({ behavior: 'smooth', block: 'center' }); q.classList.add('a9-flash'); setTimeout(() => q.classList.remove('a9-flash'), 1300);
                });
            }
            r.querySelectorAll('.sj-q').forEach(q => {
                const ta = q.querySelector('[data-q]'), i = q.dataset.qi;
                if (ta) ta.addEventListener('input', () => { const el = r.querySelector('.sj-sumrow[data-qi="' + i + '"] .sj-sumq'); if (el) el.textContent = ta.value.trim() || '(belum diisi)'; });
            });
        } catch (e) { }
    }

    // ambil isi form ke draft
    function collect() {
        const r = $('sj-root'); if (!r || !r.querySelector('#sj-rows')) return;
        const k = curKey();
        const b = view(k), d = { istilah: [], soal: [], lo: b.lo, belajar: b.belajar, sumber: b.sumber, laporan: [], gambar: [] };
        r.querySelectorAll('.sj-row').forEach(row => d.istilah.push({ t: row.querySelector('[data-t]').value, d: row.querySelector('[data-d]').value }));
        r.querySelectorAll('[data-f]').forEach(el => { d[el.dataset.f] = el.value; });
        r.querySelectorAll('.sj-q').forEach(q => d.soal.push({ q: q.querySelector('[data-q]').value, by: q.querySelector('[data-qby]').value, a: Array.from(q.querySelectorAll('.sj-a')).map(a => ({ t: a.querySelector('[data-at]').value, by: a.querySelector('[data-aby]').value })) }));
        r.querySelectorAll('.sj-lapr').forEach(row => d.laporan.push({ by: row.querySelector('[data-lby]').value, kat: row.querySelector('[data-lkat]').value, a: row.querySelector('[data-la]').value, src: row.querySelector('[data-lsrc]').value, gambar: Array.from(row.querySelectorAll('.sj-limg')).map(el => ({ url: el.dataset.url, id: el.dataset.id || '', cap: (el.querySelector('[data-lcap]') || {}).value || '' })) }));
        r.querySelectorAll('.sj-img').forEach(el => d.gambar.push({ url: el.dataset.url, id: el.dataset.id || '', cap: el.querySelector('[data-cap]').value }));
        if (same(d, srv[k])) { if (draft[k]) dropDraft(k); }
        else setDraft(k, d);
        const st = stateText(); setState(st[0], st[1]);
    }

    // ubah draft dari tombol (tambah/hapus baris, gambar, dst.)
    function mutate(fn) { collect(); const k = curKey(); const d = clone(view(k)); if (!d.istilah || !d.istilah.length) d.istilah = [{ t: '', d: '' }]; if (!d.soal || !d.soal.length) d.soal = [{ q: '', by: '', a: [] }]; if (!Array.isArray(d.laporan)) d.laporan = []; d.soal.forEach(x => { if (!x.a) x.a = []; }); fn(d); setDraft(k, d); render(); }

    // perkecil foto sebelum diunggah (maks 1600 px, JPEG)
    function shrink(file) {
        return new Promise(res => {
            if (!/^image\/(jpeg|png|webp)$/.test(file.type)) return res(file);
            const img = new Image(), u = URL.createObjectURL(file);
            img.onload = () => {
                const k = Math.min(1, 1600 / Math.max(img.width, img.height));
                if (k === 1 && file.size < 1.5e6) { URL.revokeObjectURL(u); return res(file); }
                const c = document.createElement('canvas'); c.width = Math.round(img.width * k); c.height = Math.round(img.height * k);
                const x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height); x.drawImage(img, 0, 0, c.width, c.height);
                c.toBlob(b => { URL.revokeObjectURL(u); res(b ? new File([b], file.name.replace(/\.\w+$/, '') + '.jpg', { type: 'image/jpeg' }) : file); }, 'image/jpeg', 0.85);
            };
            img.onerror = () => { URL.revokeObjectURL(u); res(file); };
            img.src = u;
        });
    }

    // gambar milik satu laporan (Langkah 7): disimpan di dalam laporan itu sendiri
    async function addLapImages(files, li) {
        if (trial) { toast('Unggah gambar dimatikan di Mode Coba.'); return; }
        collect();
        const b = BLOK[curB], n = cur, k = skey(b, n), added = [];
        for (const f of files) {
            if (!/^image\//.test(f.type)) { toast(f.name + ' bukan gambar, dilewati.'); continue; }
            const small = await shrink(f);
            const url = await uploadFileObj(small, b.folder + '/Skenario ' + n);
            if (url) added.push({ url, id: driveIdOf(url) || '', cap: '' });
        }
        if (!added.length) return;
        const d = clone(view(k));
        if (!Array.isArray(d.laporan)) d.laporan = [];
        while (d.laporan.length <= li) d.laporan.push(blankLap());
        d.laporan[li].gambar = (d.laporan[li].gambar || []).concat(added);
        setDraft(k, d);
        if (curKey() === k) render();
    }

    async function addImages(files) {
        if (trial) { toast('Unggah gambar dimatikan di Mode Coba.'); return; }
        collect();
        const b = BLOK[curB], n = cur, k = skey(b, n), added = [];
        for (const f of files) {
            if (!/^image\//.test(f.type)) { toast(f.name + ' bukan gambar, dilewati.'); continue; }
            const small = await shrink(f);
            const url = await uploadFileObj(small, b.folder + '/Skenario ' + n);
            if (url) added.push({ url, id: driveIdOf(url) || '', cap: '' });
        }
        if (!added.length) return;
        const d = clone(view(k)); d.gambar = (d.gambar || []).concat(added);
        setDraft(k, d);
        if (curKey() === k) render();
    }

    async function copyText(t) {
        try { await navigator.clipboard.writeText(t); return true; }
        catch (e) {
            const ta = document.createElement('textarea'); ta.value = t; ta.style.cssText = 'position:fixed;opacity:0;'; document.body.appendChild(ta); ta.select();
            let ok = false; try { ok = document.execCommand('copy'); } catch (x) { } ta.remove(); return ok;
        }
    }

    function wire(r) {
        r.addEventListener('input', () => collect());
        r.addEventListener('change', e => {
            if (e.target.id === 'sj-lfile') { const fs = Array.from(e.target.files || []); e.target.value = ''; if (fs.length) addLapImages(fs, lapTarget); return; }
            if (e.target.id === 'sj-file') { const fs = Array.from(e.target.files || []); e.target.value = ''; if (fs.length) addImages(fs); }
        });
        r.addEventListener('click', e => {
            const t = e.target.closest('button'); if (!t) return;
            if (t.dataset.b != null) { const i = +t.dataset.b; if (i === curB || !BLOK[i]) return; collect(); curB = i; cur = 1; lastDoc = null; lastFetch = 0; render(); fetchAll(true); autosave(); return; }
            if (t.dataset.n) { collect(); cur = +t.dataset.n; render(); autosave(); return; }
            if (t.dataset.trial) { setTrial(t.dataset.trial === 'on'); return; }
            if (t.hasAttribute('data-trialreset')) { resetTrial(); return; }
            if (t.hasAttribute('data-add')) { mutate(d => d.istilah.push({ t: '', d: '' })); const rows = r.querySelectorAll('.sj-row'); const last = rows[rows.length - 1]; if (last) last.querySelector('[data-t]').focus(); return; }
            if (t.dataset.hint) { mutate(d => { const e0 = d.istilah.findIndex(x => !x.t && !x.d); if (e0 >= 0) d.istilah[e0].t = t.dataset.hint; else d.istilah.push({ t: t.dataset.hint, d: '' }); }); return; }
            if (t.dataset.del != null) { mutate(d => { d.istilah.splice(+t.dataset.del, 1); if (!d.istilah.length) d.istilah = [{ t: '', d: '' }]; }); return; }
            if (t.hasAttribute('data-addq')) { mutate(d => d.soal.push({ q: '', by: '', a: [{ t: '', by: '' }] })); const qs = r.querySelectorAll('.sj-q'); const last = qs[qs.length - 1]; if (last) last.querySelector('[data-q]').focus(); return; }
            if (t.dataset.delq != null) { mutate(d => { d.soal.splice(+t.dataset.delq, 1); }); return; }
            if (t.dataset.upq != null || t.dataset.dnq != null) {
                const up = t.dataset.upq != null, i = +(up ? t.dataset.upq : t.dataset.dnq), j = up ? i - 1 : i + 1;
                mutate(d => { if (d.soal[i] && d.soal[j]) { const tmp = d.soal[i]; d.soal[i] = d.soal[j]; d.soal[j] = tmp; } });
                const moved = r.querySelectorAll('.sj-q')[j]; if (moved) { moved.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); }
                return;
            }
            if (t.hasAttribute('data-addlap')) { mutate(d => d.laporan.push(blankLap())); const rows = r.querySelectorAll('.sj-lapr'); const last = rows[rows.length - 1]; if (last) last.querySelector('[data-lby]').focus(); return; }
            if (t.dataset.dellap != null) { mutate(d => { d.laporan.splice(+t.dataset.dellap, 1); }); return; }
            if (t.dataset.adda != null) { const qi = +t.dataset.adda; mutate(d => { if (d.soal[qi]) { if (!d.soal[qi].a.length) d.soal[qi].a.push({ t: '', by: '' }); d.soal[qi].a.push({ t: '', by: '' }); } }); const q = r.querySelectorAll('.sj-q')[qi]; if (q) { const as = q.querySelectorAll('[data-at]'); if (as.length) as[as.length - 1].focus(); } return; }
            if (t.dataset.dela != null) { const p = t.dataset.dela.split('-').map(Number); mutate(d => { if (d.soal[p[0]]) d.soal[p[0]].a.splice(p[1], 1); }); return; }
            if (t.dataset.addlimg != null) { if (trial) { toast('Unggah gambar dimatikan di Mode Coba.'); return; } lapTarget = +t.dataset.addlimg; const f = $('sj-lfile'); if (f) f.click(); return; }
            if (t.dataset.dellimg != null) { const p = t.dataset.dellimg.split('-').map(Number); mutate(d => { if (d.laporan[p[0]] && d.laporan[p[0]].gambar) d.laporan[p[0]].gambar.splice(p[1], 1); }); return; }
            if (t.hasAttribute('data-addimg')) { if (trial) { toast('Unggah gambar dimatikan di Mode Coba.'); return; } const f = $('sj-file'); if (f) f.click(); return; }
            if (t.dataset.delimg != null) { mutate(d => { d.gambar.splice(+t.dataset.delimg, 1); }); return; }
            if (t.hasAttribute('data-save')) { save(); return; }
            if (t.hasAttribute('data-reload')) {
                const k = curKey();
                if (draft[k] && !confirm('Perubahan yang belum tersimpan di skenario ' + cur + ' akan dibuang. Lanjutkan?')) return;
                dropDraft(k); delete conflict[k];
                fetchAll(true).then(render); return;
            }
            if (t.dataset.cp) { copyToDocs(t.dataset.cp === 'one' ? [cur] : BLOK[curB].skenario.map(x => x.n)); return; }
            if (t.dataset.exp) { exportDocs(t.dataset.exp === 'one' ? [cur] : BLOK[curB].skenario.map(x => x.n)); return; }
            if (t.dataset.docdel != null) { deleteDocEntry(+t.dataset.docdel); return; }
            if (t.hasAttribute('data-docdelall')) { deleteAllDocs(); return; }
            if (t.hasAttribute('data-docsync')) { liveSync(true, true); return; }
            if (t.dataset.copy) { copyText(t.dataset.copy).then(ok => toast(ok ? 'Link disalin.' : 'Gagal menyalin. Pilih link lalu salin manual.')); return; }
            if (t.hasAttribute('data-share')) { if (lastDoc && navigator.share) navigator.share({ title: lastDoc.name, url: lastDoc.url }).catch(() => { }); return; }
            if (t.hasAttribute('data-closelink')) { lastDoc = null; render(); return; }
        });
    }

    // ---------- Dokumen Google Docs yang tersambung (sinkron otomatis, unduh .docx, hapus oleh admin) ----------
    const isAdm = () => !!currentUser && currentUser.role === 'admin';
    const docIdOf = u => { const m = String(u || '').match(/docs\.google\.com\/document\/d\/([\w-]+)/); return m ? m[1] : null; };
    const docxUrl = e => { const id = e && (e.id || docIdOf(e.url)); return id ? 'https://docs.google.com/document/d/' + id + '/export?format=docx' : ''; };
    const hashStr = str => { let h = 5381; for (let i = 0; i < str.length; i++) h = ((h << 5) + h + str.charCodeAt(i)) | 0; return String(h) + ':' + str.length; };
    const getDriveKey = () => { try { return localStorage.getItem('a9_drive_key') || ''; } catch (e) { return ''; } };

    // Satu pintu ke Apps Script. interactive=true: minta kunci bila belum ada. Mengembalikan {ok, ...} dan tidak melempar error.
    async function scriptCall(payload, interactive) {
        let key = getDriveKey();
        if (!key) {
            if (!interactive) return { ok: false, silent: true, error: 'kunci belum diisi' };
            const r = await askDialog('Kunci unggah ke Drive', [
                { type: 'note', text: 'Masukkan kunci unggah (UPLOAD_KEY) dari Apps Script. Cukup sekali di perangkat ini.' },
                { id: 'k', label: 'Kunci unggah', type: 'password' }], 'Simpan');
            if (!r || !r.k.trim()) return { ok: false, silent: true, error: 'kunci tidak diisi' };
            key = r.k.trim(); try { localStorage.setItem('a9_drive_key', key); } catch (e) { }
        }
        try {
            const r = await fetch(DRIVE_UPLOAD_URL, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify(Object.assign({ key }, payload)) });
            const txt = await r.text(); let j = null; try { j = JSON.parse(txt); } catch (e) { }
            if (!j) return { ok: false, error: 'Apps Script tidak membalas dengan benar. Biasanya deploy belum diatur "Siapa saja" atau URL di script.js bukan deploy terbaru.' };
            if (!j.ok && /kunci/i.test(j.error || '')) { try { localStorage.removeItem('a9_drive_key'); } catch (e) { } }
            return j;
        } catch (e) {
            return { ok: false, error: (e && e.name === 'TypeError') ? 'Tidak bisa menghubungi Apps Script. Cek internet, dan pastikan akses deploy = "Siapa saja".' : (e.message || String(e)) };
        }
    }

    // Ubah daftar dokumen satu blok: baca versi terbaru di server dulu supaya perubahan teman tidak tertimpa
    async function mutateDocs(b, fn) {
        const dk = docsKey(b);
        let cur = docs[b.key] || [];
        if (supabaseClient) {
            try {
                const r = await supabaseClient.from('portal_db').select('value').eq('key', dk).maybeSingle();
                if (!r.error && r.data) { const v = parse(r.data.value); if (Array.isArray(v)) cur = v; }
            } catch (e) { }
        }
        const out = fn(cur.slice());
        if (supabaseClient) {
            const w = await supabaseClient.from('portal_db').upsert({ key: dk, value: out }, { onConflict: 'key' });
            if (w.error) throw w.error;
        }
        docs[b.key] = out;
        return out;
    }

    function docsPanel() {
        const b = BLOK[curB], dl = docs[b.key] || [], adm = isAdm();
        if (!dl.length) return `<div class="sj-docs-box"><h4>\ud83d\udcc4 Dokumen Google Docs</h4><p class="sj-status" style="margin:6px 0 0;">Belum ada dokumen untuk ${esc(b.label)}. Klik <em>Buat Google Docs</em>. Dokumen yang dibuat bisa dibuka, diunduh sebagai .docx, dan ikut berubah otomatis saat isi portal berubah.</p></div>`;
        const rows = dl.map((e, i) => {
            const dx = docxUrl(e);
            const st = e.gone ? '\u26a0 Dokumen tidak ditemukan di Drive (mungkin sudah dihapus).'
                : e.live ? '\ud83d\udd04 Ikut berubah otomatis \u00b7 diperbarui ' + fmtTs(e.upd || e.ts)
                : 'Salinan lama (tidak ikut berubah). Klik Buat Google Docs lagi untuk membuat dokumen yang otomatis diperbarui.';
            return `<div class="sj-doc"><div class="sj-dn">${esc(e.name)}</div><div class="sj-status">${esc(st)}${e.by ? ' \u00b7 dibuat oleh ' + esc(e.by) : ''}</div>
  <div class="sj-linkrow"><a class="btn btn-primary btn-sm" href="${esc(e.url)}" target="_blank" rel="noopener">Buka</a>${dx ? `<a class="btn btn-outline btn-sm" href="${esc(dx)}" target="_blank" rel="noopener">\u2b07 Unduh .docx</a>` : ''}<button type="button" class="btn btn-outline btn-sm" data-copy="${esc(e.url)}">Salin link</button>${adm ? `<button type="button" class="btn btn-outline btn-sm sj-danger" data-docdel="${i}">Hapus</button>` : ''}</div></div>`;
        }).join('');
        return `<div class="sj-docs-box"><div class="sj-docs-head"><h4>\ud83d\udcc4 Dokumen Google Docs (${esc(b.label)})</h4><span><button type="button" class="btn btn-outline btn-sm" data-docsync>\ud83d\udd04 Perbarui sekarang</button>${adm && dl.length > 1 ? ' <button type="button" class="btn btn-outline btn-sm sj-danger" data-docdelall>Hapus semua</button>' : ''}</span></div>${rows}</div>`;
    }

    async function deleteDocEntry(i) {
        if (!isAdm()) return;
        const b = BLOK[curB], e = (docs[b.key] || [])[i]; if (!e) return;
        if (!confirm('Hapus dokumen ini?\n\n' + e.name + '\n\nFile Google Docs dipindah ke Sampah Drive (bisa dipulihkan 30 hari) dan link-nya hilang dari portal.')) return;
        const done = busy('Menghapus dokumen...');
        try {
            const id = e.id || docIdOf(e.url);
            if (id) {
                const j = await scriptCall({ action: 'deleteDoc', id }, true);
                if (!j.ok) {
                    done();
                    if (!confirm('Dokumen belum terhapus di Drive (' + (j.error || 'gagal') + ').\n\nHapus dari daftar portal saja?')) return;
                }
            }
            await mutateDocs(b, l => l.filter(x => !(x && x.url === e.url && x.ts === e.ts)));
            if (lastDoc && lastDoc.url === e.url) lastDoc = null;
            toast('Dokumen dihapus.');
        } catch (er) { console.error(er); alert('Gagal menghapus dari daftar. Cek koneksi lalu coba lagi.'); }
        finally { done(); }
        render();
    }

    async function deleteAllDocs() {
        if (!isAdm()) return;
        const b = BLOK[curB], all = (docs[b.key] || []).slice(); if (!all.length) return;
        if (!confirm('Hapus SEMUA ' + all.length + ' dokumen untuk ' + b.label + '?\n\nFile dipindah ke Sampah Drive (bisa dipulihkan 30 hari) dan semua link hilang dari portal.')) return;
        const done = busy('Menghapus ' + all.length + ' dokumen...');
        const failed = [];
        try {
            for (const e of all) {
                const id = e.id || docIdOf(e.url);
                if (!id) continue;
                const j = await scriptCall({ action: 'deleteDoc', id }, true);
                if (!j.ok) { failed.push(e); if (j.silent) break; }
            }
            const keep = new Set(failed.map(e => e.url + '|' + e.ts));
            await mutateDocs(b, l => l.filter(x => x && keep.has(x.url + '|' + x.ts)));
            lastDoc = null;
        } catch (er) { console.error(er); alert('Gagal memperbarui daftar dokumen.'); }
        finally { done(); }
        toast(failed.length ? failed.length + ' dokumen gagal dihapus dan tetap ada di daftar.' : 'Semua dokumen dihapus.');
        render();
    }

    // Sinkron otomatis: dokumen yang dibuat lewat portal diperbarui bila isi skenario berubah
    let liveBusy = false, livePending = false, lastLive = 0, liveT = null;
    function queueLive(ms) { if (trial) return; clearTimeout(liveT); liveT = setTimeout(() => liveSync(false), ms || 2500); }
    window.__sjLiveKick = () => queueLive(2000);   // dipanggil modul pertanyaan/notulen setelah menyimpan
    async function liveSync(force, manual) {
        if (trial || !DRIVE_UPLOAD_URL || !currentUser) return;
        if (liveBusy) { livePending = true; return; }   // ada pembaruan berjalan: ulangi sesudahnya supaya ketikan terbaru ikut
        if (!manual && !getDriveKey()) return;          // otomatis berjalan diam-diam; kunci hanya diminta saat tombol ditekan
        const b = BLOK[curB];
        const list = (docs[b.key] || []).filter(e => e && e.live && !e.gone && e.id && Array.isArray(e.ns) && e.ns.length);
        lastLive = Date.now();
        if (!list.length) { if (manual) toast('Belum ada dokumen yang tersambung untuk blok ini.'); return; }
        if (!lastFetch) { if (manual) toast('Data belum selesai dimuat. Coba lagi sebentar.'); return; }   // jangan sampai dokumen ditimpa data kosong
        if (manual) { collect(); await autosaveNow(); }     // isi dokumen memakai tampilan terkini, termasuk ketikan yang belum tersimpan
        liveBusy = true;
        let n = 0, fail = '';
        try {
            const allNs = Array.from(new Set([].concat(...list.map(e => e.ns))));
            if (window.__sjxLoad) { try { await window.__sjxLoad(b, allNs); } catch (e) { console.error(e); } }
            for (const e of list) {
                if (e.ns.some(x => !b.skenario[x - 1])) continue;
                const html = docHtml(e.ns, true), h = hashStr(html + '|' + e.name);
                if (!force && e.hash === h) continue;
                const j = await scriptCall({ action: 'updateDoc', id: e.id, name: e.name, html }, !!manual);
                if (j.ok) {
                    n++;
                    await mutateDocs(b, l => l.map(x => x && x.id === e.id ? Object.assign({}, x, { hash: h, upd: Date.now(), updBy: me() }) : x));
                } else if (/tidak ditemukan/i.test(j.error || '')) {
                    await mutateDocs(b, l => l.map(x => x && x.id === e.id ? Object.assign({}, x, { gone: true }) : x));
                } else if (!j.silent) { fail = j.error || 'gagal'; console.error('Sinkron dokumen gagal:', fail); }
            }
        } catch (er) { console.error(er); fail = er.message || 'gagal'; }
        liveBusy = false;
        if (livePending) { livePending = false; queueLive(1500); }
        if (manual) toast(fail ? 'Sinkron gagal: ' + fail : n ? n + ' dokumen diperbarui.' : 'Semua dokumen sudah yang terbaru.');
        const r = $('sj-root'); if (r && !r.contains(document.activeElement)) render();
    }

    // ---------- Ekspor ke Google Docs ----------
    const URLRE = /https?:\/\/[^\s<>"']+/;
    function srcLi(line) {
        const m = line.match(URLRE); if (!m) return esc(line);
        const url = m[0].replace(/[).,;]+$/, '');
        const title = line.replace(m[0], '').replace(/\|/g, ' ').replace(/\s+[-\u2013\u2014:]\s*$/, '').replace(/\s+/g, ' ').trim();
        return (title ? esc(title) + ' \u2013 ' : '') + `<a href="${esc(url)}">${esc(url)}</a>`;
    }

    // Format dokumen mengikuti contoh "Tutor Skenario":
    //   judul tengah (SKENARIO n / topik / judul) -> teks kasus -> A. Klasifikasi kata sulit -> B. Rumusan Masalah -> LO -> dst.
    // tokens=true: gambar Drive ditandai [[IMG:id]] supaya Apps Script menyisipkannya ke Docs
    function docHtml(ns, tokens) {
        const b = BLOK[curB];
        const U = s => esc(String(s || '').toUpperCase());
        const ctr = t => `<p style="text-align:center;margin:0"><b>${t}</b></p>`;
        const sp = '<p style="margin:0">&nbsp;</p>';
        const none = '<p style="margin:0 0 6pt 36pt"><em>(belum diisi)</em></p>';
        const ol = a => a.length ? '<ol style="margin-top:0;margin-bottom:6pt">' + a.join('') + '</ol>' : none;
        const nm = (by, t) => (by ? esc(by) + ' - ' : '') + t;
        const allSrc = [], seen = new Set();
        const body = ns.map(n => {
            let li = 0; const L = () => String.fromCharCode(65 + li++) + '.';
            const hd = t => `<p style="margin:12pt 0 4pt 0">${L()} ${t}</p>`;
            const s = b.skenario[n - 1], k = skey(b, n), v = cleanData(view(k)), meta = srv[k] && srv[k].ts ? 'Terakhir disimpan oleh ' + srv[k].by + ', ' + fmtTs(srv[k].ts) : '';
            const istilah = ol(v.istilah.map(x => `<li>${esc(x.t)}${x.d ? ' - ' + esc(x.d) : ''}</li>`));
            const soal = ol(v.soal.map(x => `<li>${nm(x.by, esc(x.q) || '<em>(belum ditulis)</em>')}` +
                (x.a.length ? '<ul style="margin-top:0">' + x.a.map(a => `<li>${nm(a.by, esc(a.t))}</li>`).join('') + '</ul>' : '') + '</li>'));
            const gam = v.gambar.map((g, i) => (tokens && g.id ? `<p>[[IMG:${g.id}]]</p>` : `<p><img src="${esc(imgSrc(g))}" width="440"></p>`) +
                `<p style="font-size:9pt;color:#555"><em>Gambar ${i + 1}${g.cap ? '. ' + esc(g.cap) : ''}</em></p>`).join('');
            const lapRows = v.laporan || [];
            const lapImg = lapRows.map((x, li) => (x.gambar || []).map(g => (tokens && g.id ? `<p>[[IMG:${g.id}]]</p>` : `<p><img src="${esc(imgSrc(g))}" width="440"></p>`) +
                `<p style="font-size:9pt;color:#555"><em>Gambar laporan ${li + 1}${x.by ? ' (' + esc(x.by) + ')' : ''}${g.cap ? '. ' + esc(g.cap) : ''}</em></p>`).join('')).join('');
            const sl = lines(v.sumber).concat([].concat.apply([], lapRows.map(x => lines(x.src))));
            sl.forEach(x => { const kk = x.toLowerCase(); if (!seen.has(kk)) { seen.add(kk); allSrc.push(x); } });
            return ctr('SKENARIO ' + s.n) + ctr(U(s.topik)) + sp + ctr(U(s.judul)) + sp +
                s.teks.map(p => `<p>${esc(p)}</p>`).join('') +
                hd('Klasifikasi kata sulit') + istilah +
                hd('Rumusan Masalah') + soal +
                hd('Learning Objectives (LO)') + ol(lines(v.lo).map(x => `<li>${esc(x)}</li>`)) +
                ((v.belajar || lapRows.length) ? hd('Laporan hasil belajar mandiri (pertemuan 2)') + (v.belajar ? ol(lines(v.belajar).map(x => `<li>${esc(x)}</li>`)) : '') +
                    (lapRows.length ? '<table border="1" cellspacing="0" cellpadding="4" style="border-collapse:collapse;width:100%;font-size:10pt"><tr><th>Nama</th><th>Kategori</th><th>Jawaban</th><th>Sumber</th></tr>' +
                        lapRows.map(x => `<tr><td>${esc(x.by)}</td><td>${esc(x.kat)}</td><td>${esc(x.a).replace(/\n/g, '<br>')}</td><td>${lines(x.src).map(u => srcLi(u)).join('<br>')}</td></tr>`).join('') + '</table>' + lapImg : '') : '') +
                (window.__sjxDoc ? window.__sjxDoc(b, n, L) : '') +
                (gam ? hd('Gambar pendukung') + gam : '') +
                (sl.length ? hd('Sumber / referensi') + `<ol style="margin-top:0">${sl.map(x => `<li>${srcLi(x)}</li>`).join('')}</ol>` : '') +
                (meta ? `<p style="color:#888;font-size:9pt">${esc(meta)} \u2013 ${esc(b.label)} \u2013 Kelompok A9</p>` : '');
        }).join('<br style="page-break-before:always">');
        const gabungan = ns.length > 1 && allSrc.length ? `<br style="page-break-before:always"><p style="text-align:center"><b>DAFTAR SUMBER (SEMUA SKENARIO)</b></p><ol>${allSrc.map(x => `<li>${srcLi(x)}</li>`).join('')}</ol>` : '';
        return `<html><head><meta charset="utf-8"><title>Seven Jump ${esc(b.label)}</title></head><body style="font-family:Arial,sans-serif;font-size:11pt">${body}${gabungan}</body></html>`;
    }

    // Cara cadangan yang tidak butuh Apps Script: salin isi dokumen (berformat) lalu tempel di Google Docs baru
    async function copyToDocs(ns) {
        collect();
        const html = docHtml(ns, false);
        const inner = (html.match(/<body[^>]*>([\s\S]*)<\/body>/i) || [0, html])[1];
        const bodyHtml = '<div style="font-family:Arial,sans-serif;font-size:11pt">' + inner + '</div>';
        const plain = bodyHtml.replace(/<br[^>]*>/gi, '\n').replace(/<\/(p|li|tr|h\d)>/gi, '\n').replace(/<[^>]+>/g, '')
            .replace(/&nbsp;/g, ' ').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, '&');
        let ok = false;
        try {
            if (navigator.clipboard && window.ClipboardItem) {
                await navigator.clipboard.write([new ClipboardItem({ 'text/html': new Blob([bodyHtml], { type: 'text/html' }), 'text/plain': new Blob([plain], { type: 'text/plain' }) })]);
                ok = true;
            }
        } catch (e) { console.error(e); }
        if (!ok) {
            try {
                const d = document.createElement('div'); d.contentEditable = 'true'; d.style.cssText = 'position:fixed;left:-9999px;top:0;width:700px';
                d.innerHTML = bodyHtml; document.body.appendChild(d);
                const rg = document.createRange(); rg.selectNodeContents(d); const sel = window.getSelection(); sel.removeAllRanges(); sel.addRange(rg);
                ok = document.execCommand('copy'); sel.removeAllRanges(); d.remove();
            } catch (e) { console.error(e); }
        }
        if (!ok) { downloadDoc('Seven Jump ' + BLOK[curB].label + ' - Kelompok A9', html); toast('Salin otomatis gagal, dokumen diunduh sebagai .doc.'); return; }
        const w = window.open('https://docs.new', '_blank');
        toast(w ? 'Isi disalin. Di Google Docs yang terbuka, tekan Tempel (Ctrl+V / tahan lalu Tempel).' : 'Isi disalin. Buka docs.new lalu Tempel.');
    }

    async function uploadDoc(name, html, path) {
        const done = busy('Membuat Google Docs di Drive...');
        let j;
        try { j = await scriptCall({ action: 'createDoc', name, path, html }, true); } finally { done(); }
        if (j && j.ok) return { url: j.url, id: j.id || docIdOf(j.url), shared: j.shared !== false };
        if (j && j.silent) return null;
        const m = (j && j.error) || 'Apps Script belum mendukung createDoc. Pasang drive-uploader.gs terbaru, jalankan fungsi authorize sekali, lalu Deploy > Kelola deployment > versi baru.';
        await askDialog('Gagal membuat Google Docs', [{ type: 'note', text: m }, { type: 'note', text: 'File .doc tetap bisa diunduh setelah ini.' }], 'Mengerti');
        return null;
    }

    function downloadDoc(name, html) {
        // penanda Word supaya terbuka sebagai dokumen (tampilan cetak), bukan halaman web
        const wordHtml = html
            .replace('<html>', '<html xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:w="urn:schemas-microsoft-com:office:word" xmlns="http://www.w3.org/TR/REC-html40">')
            .replace('<head>', '<head><!--[if gte mso 9]><xml><w:WordDocument><w:View>Print</w:View><w:Zoom>100</w:Zoom></w:WordDocument></xml><![endif]-->');
        const fname = String(name).replace(/[\\/:*?"<>|]+/g, '-') + '.doc';
        const blob = new Blob(['\ufeff', wordHtml], { type: 'application/msword' });
        // iPhone/iPad sering menolak unduhan blob: pakai menu Bagikan (Simpan ke Berkas)
        try {
            const file = new File([blob], fname, { type: 'application/msword' });
            if (/iP(hone|ad|od)/.test(navigator.userAgent) && navigator.canShare && navigator.canShare({ files: [file] })) {
                navigator.share({ files: [file], title: fname }).catch(() => { });
                return;
            }
        } catch (e) { }
        const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = fname;
        document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 4000);
    }

    async function exportDocs(ns) {
        collect();
        await autosaveNow();
        if (window.__sjxLoad) { try { await window.__sjxLoad(BLOK[curB], ns); } catch (e) { console.error(e); } }                       // simpan dulu supaya dokumen sama dengan yang tersimpan
        const b = BLOK[curB];
        const unsaved = ns.filter(n => draft[skey(b, n)]);
        if (unsaved.length && !trial && !confirm('Skenario ' + unsaved.join(', ') + ' belum tersimpan di server (mungkin ada konflik dengan versi teman). Dokumen akan memakai isi yang tampil sekarang. Lanjutkan?')) return;
        const baseName = 'Seven Jump ' + b.label + ' - Kelompok A9 - ' + (ns.length === 1 ? 'Skenario ' + ns[0] : 'Semua Skenario');
        const name = trial ? 'COBA - ' + baseName + ' - ' + isoLocal(new Date()) : baseName;   // dokumen asli bernama tetap supaya bisa diperbarui di tempat
        if (trial) {
            downloadDoc(name, docHtml(ns, false));
            toast('Mode Coba: dokumen hanya diunduh (.doc), tidak dibuat di Drive.');
            return;
        }
        if (DRIVE_UPLOAD_URL) {
            const scope = ns.length === 1 ? 'one-' + ns[0] : 'all';
            const html = docHtml(ns, true), h = hashStr(html + '|' + name);
            const old = (docs[b.key] || []).find(e => e && e.live && !e.gone && e.id && e.scope === scope);
            let res = null, renewed = false;
            if (old) {
                // dokumen untuk bagian yang sama sudah ada: perbarui di tempat, link tetap sama
                const dn = busy('Memperbarui Google Docs...');
                let j; try { j = await scriptCall({ action: 'updateDoc', id: old.id, name, html }, true); } finally { dn(); }
                if (j && j.ok) { res = { url: old.url, id: old.id, shared: true }; renewed = true; }
                else if (j && j.silent) return;
                else if (!/tidak ditemukan/i.test((j && j.error) || '')) {
                    await askDialog('Gagal memperbarui Google Docs', [{ type: 'note', text: (j && j.error) || 'gagal' }, { type: 'note', text: 'Pastikan drive-uploader.gs terbaru sudah dipasang dan di-deploy ulang (versi baru).' }], 'Mengerti');
                    return;
                }
            }
            if (!res) res = await uploadDoc(name, html, b.folder);
            if (res && res.url) {
                lastDoc = { name, url: res.url, id: res.id, shared: res.shared };
                const entry = { id: res.id || docIdOf(res.url), name, url: res.url, ns: ns.slice(), scope, live: true, by: me(), ts: Date.now(), upd: Date.now(), hash: h };
                try { await mutateDocs(b, l => [entry].concat(l.filter(e => e && !(e.id && e.id === entry.id) && !(e.live && e.scope === scope))).slice(0, 30)); }
                catch (er) { console.error(er); alert('Dokumen sudah jadi, tapi daftar dokumen belum tersimpan di server. Salin linknya dulu.'); }
                toast(renewed ? 'Google Docs diperbarui. Link tetap sama.' : 'Google Docs dibuat. Isinya akan ikut berubah otomatis.');
                render();
                const lc = document.querySelector('#sj-root .sj-link'); if (lc && lc.scrollIntoView) lc.scrollIntoView({ behavior: 'smooth', block: 'center' });
                return;
            }
            if (confirm('Pembuatan otomatis di Drive gagal.\n\nOK = unduh file .doc\nBatal = tutup (lalu pakai tombol "Salin ke Google Docs")')) { downloadDoc(name, docHtml(ns, false)); }
            return;
        } else {
            alert('Portal belum tersambung ke Google Drive (DRIVE_UPLOAD_URL kosong). File .doc akan diunduh. Unggah ke Drive, klik kanan, lalu Buka dengan Google Dokumen.');
        }
        downloadDoc(name, docHtml(ns, false));
    }

    // ---------- Pemicu ----------
    function tick() {
        if (!currentUser) return;
        const r = ensureRoot(); if (!r) return;
        if (!booted) { booted = true; if (Object.keys(draft).length) schedule(); }   // draf lama dari perangkat ikut disimpan
        if (r.offsetParent !== null) { fetchAll(false); if (Date.now() - lastLive > 30000) liveSync(false); }   // hanya saat menu Tutorial terbuka
    }
    const prev = window.switchTab;
    window.switchTab = function (t, b) {
        const x = prev ? prev(t, b) : undefined;
        setTimeout(() => { ensureRoot(); if (t === 'tutorial') fetchAll(true); }, 0);
        return x;
    };
    document.addEventListener('visibilitychange', () => { if (document.hidden && currentUser && Object.keys(draft).length) autosaveNow(); });
    setInterval(tick, 1500);
})();

// ==========================================================================
// BAGIAN 17 - TAMPILAN KLASIK (KEDOKTERAN) + LOGIN TANPA PENGISIAN OTOMATIS BROWSER
//   Ditaruh paling akhir. Hanya mengubah tampilan dan atribut kolom login, tidak menyentuh data.
//   Arah desain: kertas perkamen, tinta cokelat tua, merah marun + emas, huruf serif,
//   sudut tegak, garis ganda seperti buku teks / ijazah. Tanpa bayangan, gradasi, dan gerak.
// ==========================================================================
(function () {
    'use strict';

    // ---------- 1) Huruf serif klasik (tanpa internet jatuh ke Georgia / Times) ----------
    if (!document.getElementById('a9-font-classic')) {
        const f = document.createElement('link'); f.id = 'a9-font-classic'; f.rel = 'stylesheet';
        f.href = 'https://fonts.googleapis.com/css2?family=Libre+Baskerville:wght@400;700&family=Source+Serif+4:wght@400;500;600;700&display=swap';
        document.head.appendChild(f);
    }

    // ---------- 2) Gaya klasik ----------
    const css = document.createElement('style');
    css.id = 'a9-classic';
    css.textContent = `
/* ================= Token ================= */
:root, body {
  --primary: #6b1f2a; --primary-hover: #4f151e; --primary-light: #f1e3da;
  --bg-base: #efe6d2; --bg-card: #fbf7ec;
  --text-main: #2a1f15; --text-muted: #6c5d49; --border-color: #c9b995;
  --warning: #9a6a12; --danger: #9b1c1c; --gold: #a8843a;
  --radius-sm: 2px; --radius-md: 3px; --radius-lg: 3px; --radius-xl: 4px;
  --shadow-sm: none; --shadow-lg: none; --shadow-glow: 0 0 0 2px rgba(107,31,42,.28);
  --font: 'Source Serif 4', Georgia, 'Times New Roman', serif;
  --font-head: 'Libre Baskerville', Baskerville, Georgia, 'Times New Roman', serif;
}
body.theme-dark {
  --primary: #d9b86c; --primary-hover: #ead08e; --primary-light: rgba(217,184,108,.12);
  --bg-base: #16120d; --bg-card: #201a13;
  --text-main: #efe3c8; --text-muted: #b3a384; --border-color: #4b3f2c;
  --shadow-glow: 0 0 0 2px rgba(217,184,108,.35); --gold: #d9b86c;
}
body.theme-dark .btn-primary, body.theme-dark .nav-pill.active, body.theme-dark .chip.active,
body.theme-dark .cx-btn.done, body.theme-dark .cbt-nav-btn.done, body.theme-dark .trk span.on,
body.theme-dark .sj-tabs button.on, body.theme-dark .sj-bloks button.on { color: #1a1409; }

/* ================= Dasar ================= */
html body { background: var(--bg-base) !important; background-image: none !important; color: var(--text-main); font-family: var(--font); letter-spacing: 0; }
h1, h2, h3, h4, h5, .card-title, .greeting h3 { font-family: var(--font-head); font-weight: 700; letter-spacing: .005em; }
.tab-content { animation: none !important; }
.btn:active, .fv-folder:hover, .lb-card:hover { transform: none !important; box-shadow: none !important; }
::selection { background: var(--primary-light); color: var(--text-main); }

/* ================= Kartu: bingkai garis ganda ================= */
.card { background: var(--bg-card); border: 1px solid var(--border-color); box-shadow: inset 0 0 0 3px var(--bg-card), inset 0 0 0 4px var(--border-color) !important; }
.card-header { border-bottom: 3px double var(--border-color); }
.card-title { font-size: clamp(17px, 2vw, 20px); }
.greeting { background: var(--primary); color: #f7efdc; border: 1px solid var(--gold); box-shadow: inset 0 0 0 3px var(--primary), inset 0 0 0 4px var(--gold) !important; }
.greeting h3 { font-weight: 700; }
body.theme-dark .greeting { background: #2b2216; color: #efe3c8; }
.upd-card { background: var(--primary-light); border: 1px solid var(--gold); }

/* ================= Tombol: kapital kecil, sudut tegak ================= */
.btn { border-radius: 2px; text-transform: uppercase; letter-spacing: .07em; font-size: 12.5px; font-weight: 700; }
.btn-sm { font-size: 11.5px; }
.btn-primary { background: var(--primary); border-color: var(--primary); color: #f7efdc; }
.btn-primary:hover { background: var(--primary-hover); border-color: var(--primary-hover); }
.btn-outline { background: transparent; border: 1px solid var(--text-main); color: var(--text-main); }
.btn-outline:hover { background: var(--primary-light); border-color: var(--primary); color: var(--primary); }
.btn-danger { background: #f6e3df; color: var(--danger); border-color: #d9a9a1; }
body.theme-dark .btn-danger { background: rgba(155,28,28,.2); color: #f0b4ab; border-color: rgba(155,28,28,.5); }
:focus-visible { outline: 2px solid var(--primary); outline-offset: 2px; border-radius: 2px; }

/* ================= Input ================= */
.modern-input { background: #fffdf5; border: 1px solid var(--border-color); border-bottom: 2px solid var(--text-muted); border-radius: 2px; }
body.theme-dark .modern-input { background: #17120c; border-bottom-color: var(--border-color); }
.modern-input:hover { border-color: var(--text-muted); }
.modern-input:focus { border-color: var(--primary); border-bottom-color: var(--primary); box-shadow: var(--shadow-glow); }
.form-group label { font-family: var(--font-head); font-size: 12.5px; font-weight: 700; letter-spacing: .03em; }
.admin-form-box { border: 1px dashed var(--text-muted); }

/* ================= Navigasi ================= */
.simple-nav { border-bottom: 3px double var(--border-color); }
.nav-pill, .sn-chip, .chip, .jd-tag, .dl-badge, .osce-chip, .sm-badge, #cbt-timer, .cbt-timer,
.sj-tabs button, .sj-hints button { border-radius: 2px !important; }
.nav-pill.active { background: var(--primary); color: #f7efdc; }
#sn-sub .sn-chip.active { background: var(--bg-card); color: var(--primary); border: 1px solid var(--primary); }
@media (max-width: 768px) {
  #sn-main { border-top: 3px double var(--border-color); box-shadow: none; }
  #sn-main .nav-pill.active { background: var(--primary-light); color: var(--primary); }
}

/* ================= Tabel: gaya daftar buku teks ================= */
.table-responsive { border: 1px solid var(--text-main); }
.modern-table th { font-family: var(--font-head); font-size: 11.5px; text-transform: uppercase; letter-spacing: .08em; color: var(--text-main); background: var(--primary-light); border-bottom: 2px solid var(--text-main); }
.modern-table td { border-bottom: 1px dotted var(--border-color); }
.modern-table tbody tr:nth-child(even) td { background: rgba(120,90,40,.05); }
.modern-table tr:hover td { background: var(--primary-light); }

/* ================= Komponen lain ================= */
.jd.today { background: var(--primary-light); border: 1px solid var(--primary); }
.fv-folder, .fv-file, .lb-card, .osce-st, .osce-stase, .cbtx-side, .prog-stat { border-radius: 3px; }
.option-label { border-radius: 3px; border-width: 1px; }
.cx-btn { border-radius: 2px; }
.toast { border-radius: 2px; border: 1px solid var(--gold); }
.modal-content, #preview-modal > div, #admin-settings-modal > div { border-radius: 4px; }
#to-top { border-radius: 2px; box-shadow: none; }
.sj-card, .sj-q, .sj-img, .sj-link, .sj-trial, .sm-card { border-radius: 3px; }
.sj-bloks button { border-radius: 3px; }
.sj-bloks button.on { background: var(--primary); color: #f7efdc; }
.sj-bloks .sj-bl { font-family: var(--font-head); }
::-webkit-scrollbar-thumb { border-radius: 2px; }

/* ================= Halaman masuk ================= */
#login-page { background: var(--bg-base) !important; background-image: none !important; }
#login-page .card, #login-page .login-card, #login-page .login-box, #login-page .login-container {
  max-width: 520px; margin-left: auto; margin-right: auto; background: var(--bg-card);
  border: 1px solid var(--text-main); padding: 36px clamp(22px, 5vw, 44px);
  box-shadow: inset 0 0 0 5px var(--bg-card), inset 0 0 0 6px var(--border-color) !important;
}
#login-page h1, #login-page h2, #login-page h3 { color: var(--primary) !important; text-align: center; text-transform: uppercase; letter-spacing: .08em; }
#login-page h1::after, #login-page h2::after, #login-page h3::after { content: ''; display: block; width: 96px; margin: 12px auto 0; border-top: 3px double var(--gold); }
#login-page p { text-align: center; color: var(--text-muted); }
#login-page .btn, #login-page button { width: 100%; }
.a9-secret { -webkit-text-security: disc; text-security: disc; }
`;
    document.head.appendChild(css);

    // ---------- 3) Warna bilah alamat HP ----------
    try {
        const m = document.querySelector('meta[name="theme-color"]');
        if (m) m.content = document.body.classList.contains('theme-dark') ? '#16120d' : '#efe6d2';
    } catch (e) { }

    // ---------- 4) Login: sekarang BOLEH disimpan browser (NIM + password) ----------
    //   Dulu bagian ini mematikan isi otomatis. Sekarang tidak lagi: atribut login diatur di Bagian 22
    //   (name/autocomplete yang benar + formulir sungguhan). Di sini tinggal mengganti ikon topi wisuda.
    function hardenLogin() {
        const page = document.getElementById('login-page');
        if (page) {
            const w = document.createTreeWalker(page, NodeFilter.SHOW_TEXT);
            let n; while ((n = w.nextNode())) { if (n.nodeValue.indexOf('\ud83c\udf93') >= 0) n.nodeValue = n.nodeValue.replace(/\ud83c\udf93/g, '\u2695\ufe0e'); }
        }
    }
    hardenLogin();
    window.addEventListener('DOMContentLoaded', hardenLogin);
    setTimeout(hardenLogin, 300);
})();

// ==========================================================================
// BAGIAN 18 - TAMPILAN LEMBUT (ramah mata) + PEMILIH TEMA
//   Ditaruh paling akhir. Menggantikan gaya klasik Bagian 17: sudut membulat, tanpa bingkai ganda,
//   tanpa huruf kapital berjarak, warna redup (bukan hitam/putih murni, bukan blok warna pekat).
//   Tema: Embun, Kapas, Langit (terang) dan Senja, Malam (gelap), atau Otomatis mengikuti perangkat.
//   Pilihan tema hanya tersimpan di perangkat ini (localStorage "a9_theme2").
// ==========================================================================
(function () {
    'use strict';

    // ---------- 1) Huruf bulat yang nyaman dibaca (tanpa internet jatuh ke huruf sistem) ----------
    if (!document.getElementById('a9-font-soft')) {
        const f = document.createElement('link'); f.id = 'a9-font-soft'; f.rel = 'stylesheet';
        f.href = 'https://fonts.googleapis.com/css2?family=Nunito:wght@400;500;600;700;800&display=swap';
        document.head.appendChild(f);
    }

    // ---------- 2) Daftar tema ----------
    const THEMES = [
        { id: 'tinta', nama: 'Gelap', ket: 'Hitam pekat, fokus ke isi', dark: true, bg: '#07080b', sw: ['#0f1116', '#3f78ff'] },
        { id: 'awan', nama: 'Terang', ket: 'Putih bersih', dark: false, bg: '#f5f6f8', sw: ['#ffffff', '#1f55e8'] },
        { id: 'hogwarts', nama: 'Hogwarts', ket: 'Malam di kastil, pilih Rumahmu', dark: true, bg: '#0a0d1f', sw: ['#10152c', '#d9b24c'] },
        { id: 'perkamen', nama: 'Perkamen', ket: 'Hogwarts versi terang', dark: false, bg: '#eadcb8', sw: ['#f6ecd0', '#8e1a14'] }
    ];

    const css = document.createElement('style');
    css.id = 'a9-soft';
    css.textContent = `
/* ================= Token umum ================= */
html body.a9soft {
  --radius-sm: 10px; --radius-md: 14px; --radius-lg: 18px; --radius-xl: 22px;
  --font: 'Nunito', system-ui, -apple-system, 'Segoe UI', Roboto, 'Helvetica Neue', Arial, sans-serif;
  --font-head: 'Nunito', system-ui, -apple-system, 'Segoe UI', Roboto, 'Helvetica Neue', Arial, sans-serif;
}
/* ================= Warna per tema ================= */
html body.a9soft.th-embun { --bg-base:#edf1ed; --bg-card:#f8faf7; --text-main:#2d3a35; --text-muted:#5f7068; --border-color:#d6dfd8; --border-strong:#b7c5bc;
  --primary:#447a6c; --primary-hover:#3a6b5e; --on-primary:#ffffff; --primary-light:#e0ede7; --primary-text:#2f6254; --primary-bd:#a9cbbd; --input-bg:#f1f5f1;
  --ring:rgba(68,122,108,.25); --danger:#a8403a; --danger-bg:#f7e6e3; --danger-bd:#e2bab5; --warning:#8f6310; --gold:#8f6310;
  --shadow-sm:0 1px 2px rgba(45,58,53,.06); --shadow-lg:0 14px 34px -16px rgba(45,58,53,.22); --shadow-glow:0 0 0 3px rgba(68,122,108,.25); }
html body.a9soft.th-kapas { --bg-base:#f4efe8; --bg-card:#fcfaf6; --text-main:#3b342d; --text-muted:#6f6558; --border-color:#e2d9cb; --border-strong:#c9bba7;
  --primary:#a9644b; --primary-hover:#925340; --on-primary:#ffffff; --primary-light:#f3e4dc; --primary-text:#8a4a34; --primary-bd:#dcb5a5; --input-bg:#f7f3ec;
  --ring:rgba(169,100,75,.25); --danger:#a8403a; --danger-bg:#f8e6e1; --danger-bd:#e3bbb4; --warning:#8f6310; --gold:#8f6310;
  --shadow-sm:0 1px 2px rgba(59,52,45,.07); --shadow-lg:0 14px 34px -16px rgba(59,52,45,.24); --shadow-glow:0 0 0 3px rgba(169,100,75,.25); }
html body.a9soft.th-langit { --bg-base:#eceff5; --bg-card:#f8f9fc; --text-main:#2b3445; --text-muted:#5d6a82; --border-color:#d7dde8; --border-strong:#b8c2d4;
  --primary:#4a6fa5; --primary-hover:#3d5d8c; --on-primary:#ffffff; --primary-light:#e0e8f4; --primary-text:#34527f; --primary-bd:#adc0dc; --input-bg:#f1f4f9;
  --ring:rgba(74,111,165,.25); --danger:#a8403a; --danger-bg:#f7e6e3; --danger-bd:#e2bab5; --warning:#8f6310; --gold:#8f6310;
  --shadow-sm:0 1px 2px rgba(43,52,69,.06); --shadow-lg:0 14px 34px -16px rgba(43,52,69,.22); --shadow-glow:0 0 0 3px rgba(74,111,165,.25); }
html body.a9soft.th-senja { --bg-base:#1f2124; --bg-card:#282b30; --text-main:#d9dce1; --text-muted:#9aa1ab; --border-color:#3a3e45; --border-strong:#50555e;
  --primary:#8dbfae; --primary-hover:#a3cebf; --on-primary:#15241f; --primary-light:rgba(141,191,174,.14); --primary-text:#a9d3c4; --primary-bd:rgba(141,191,174,.4); --input-bg:#212428;
  --ring:rgba(141,191,174,.3); --danger:#e58a82; --danger-bg:rgba(229,138,130,.12); --danger-bd:rgba(229,138,130,.35); --warning:#e0b45a; --gold:#e0b45a;
  --shadow-sm:0 1px 2px rgba(0,0,0,.25); --shadow-lg:0 16px 36px -14px rgba(0,0,0,.5); --shadow-glow:0 0 0 3px rgba(141,191,174,.3); }
html body.a9soft.th-malam { --bg-base:#1b2230; --bg-card:#232c3d; --text-main:#d6dce8; --text-muted:#97a3b9; --border-color:#35405a; --border-strong:#4b5876;
  --primary:#8fb0e0; --primary-hover:#a8c3ea; --on-primary:#10203a; --primary-light:rgba(143,176,224,.14); --primary-text:#b3caec; --primary-bd:rgba(143,176,224,.4); --input-bg:#1e2636;
  --ring:rgba(143,176,224,.3); --danger:#e58a82; --danger-bg:rgba(229,138,130,.12); --danger-bd:rgba(229,138,130,.35); --warning:#e0b45a; --gold:#e0b45a;
  --shadow-sm:0 1px 2px rgba(0,0,0,.25); --shadow-lg:0 16px 36px -14px rgba(0,0,0,.5); --shadow-glow:0 0 0 3px rgba(143,176,224,.3); }

/* ================= Dasar ================= */
html body.a9soft { background: var(--bg-base) !important; background-image: none !important; color: var(--text-main); font-family: var(--font); letter-spacing: 0; line-height: 1.6; -webkit-font-smoothing: antialiased; }
html body.a9soft h1, html body.a9soft h2, html body.a9soft h3, html body.a9soft h4, html body.a9soft h5,
html body.a9soft .card-title, html body.a9soft .greeting h3 { font-family: var(--font-head); font-weight: 700; letter-spacing: 0; }
html body.a9soft ::selection { background: var(--primary-light); color: var(--text-main); }

/* ================= Kartu: tanpa bingkai ganda, bayangan tipis ================= */
html body.a9soft .card { background: var(--bg-card); border: 1px solid var(--border-color); border-radius: var(--radius-xl); box-shadow: var(--shadow-sm) !important; }
html body.a9soft .card-header { border-bottom: 1px solid var(--border-color); }
html body.a9soft .greeting { background: var(--primary-light); color: var(--text-main); border: 1px solid var(--border-color); border-radius: var(--radius-xl); box-shadow: none !important; }
html body.a9soft .upd-card { background: var(--primary-light); border: 1px solid var(--border-color); border-radius: var(--radius-lg); }

/* ================= Tombol: huruf biasa, sudut bulat ================= */
html body.a9soft .btn { border-radius: 12px; text-transform: none; letter-spacing: 0; font-size: 14px; font-weight: 600; box-shadow: none; }
html body.a9soft .btn-sm { font-size: 13px; }
html body.a9soft .btn-primary, html body.a9soft .chip.active, html body.a9soft .cx-btn.done, html body.a9soft .cbt-nav-btn.done,
html body.a9soft .trk span.on, html body.a9soft .sj-tabs button.on, html body.a9soft .sj-bloks button.on { background: var(--primary); border-color: var(--primary); color: var(--on-primary); }
html body.a9soft .btn-primary:hover { background: var(--primary-hover); border-color: var(--primary-hover); }
html body.a9soft .btn-outline { background: transparent; border: 1px solid var(--border-strong); color: var(--text-main); }
html body.a9soft .btn-outline:hover { background: var(--primary-light); border-color: var(--primary-bd); color: var(--text-main); }
html body.a9soft .btn-danger { background: var(--danger-bg); color: var(--danger); border-color: var(--danger-bd); }
html body.a9soft :focus-visible { outline: 2px solid var(--primary); outline-offset: 2px; border-radius: 10px; }

/* ================= Isian ================= */
html body.a9soft .modern-input { background: var(--input-bg); color: var(--text-main); border: 1px solid var(--border-color); border-bottom: 1px solid var(--border-color); border-radius: 12px; }
html body.a9soft .modern-input:hover { border-color: var(--border-strong); }
html body.a9soft .modern-input:focus { border-color: var(--primary); border-bottom-color: var(--primary); box-shadow: 0 0 0 3px var(--ring); }
html body.a9soft .form-group label { font-family: var(--font); font-size: 13.5px; font-weight: 600; letter-spacing: 0; }
html body.a9soft .admin-form-box { border: 1px dashed var(--border-strong); border-radius: 14px; }

/* ================= Navigasi ================= */
html body.a9soft .simple-nav { border-bottom: 1px solid var(--border-color); }
html body.a9soft .nav-pill, html body.a9soft .sn-chip, html body.a9soft .chip, html body.a9soft .jd-tag, html body.a9soft .dl-badge,
html body.a9soft .osce-chip, html body.a9soft .sm-badge { border-radius: 999px !important; letter-spacing: 0; text-transform: none; }
html body.a9soft #cbt-timer, html body.a9soft .cbt-timer, html body.a9soft .sj-tabs button, html body.a9soft .sj-hints button { border-radius: 12px !important; }
html body.a9soft .nav-pill.active { background: var(--primary-light); color: var(--primary-text); box-shadow: inset 0 0 0 1px var(--primary-bd); }
html body.a9soft #sn-sub .sn-chip.active { background: var(--primary-light); color: var(--primary-text); border: 1px solid var(--primary-bd); }
@media (max-width: 768px) {
  html body.a9soft #sn-main { border-top: 1px solid var(--border-color); box-shadow: none; }
  html body.a9soft #sn-main .nav-pill.active { background: var(--primary-light); color: var(--primary-text); box-shadow: none; }
}

/* ================= Tabel ================= */
html body.a9soft .table-responsive { border: 1px solid var(--border-color); border-radius: 14px; }
html body.a9soft .modern-table th { font-family: var(--font); font-size: 13px; text-transform: none; letter-spacing: 0; font-weight: 700; color: var(--text-muted); background: var(--primary-light); border-bottom: 1px solid var(--border-color); }
html body.a9soft .modern-table td { border-bottom: 1px solid var(--border-color); }
html body.a9soft .modern-table tbody tr:nth-child(even) td { background: transparent; }
html body.a9soft .modern-table tr:hover td { background: var(--primary-light); }

/* ================= Komponen lain ================= */
html body.a9soft .jd.today { background: var(--primary-light); border: 1px solid var(--primary-bd); }
html body.a9soft .fv-folder, html body.a9soft .fv-file, html body.a9soft .lb-card, html body.a9soft .osce-st, html body.a9soft .osce-stase,
html body.a9soft .cbtx-side, html body.a9soft .prog-stat, html body.a9soft .sj-card, html body.a9soft .sj-q, html body.a9soft .sj-img,
html body.a9soft .sj-link, html body.a9soft .sj-trial, html body.a9soft .sm-card, html body.a9soft .sj-bloks button { border-radius: 16px; }
html body.a9soft .option-label { border-radius: 14px; border-width: 1px; }
html body.a9soft .cx-btn { border-radius: 10px; }
html body.a9soft .toast { border-radius: 14px; border: 1px solid var(--border-color); box-shadow: var(--shadow-lg); }
html body.a9soft .modal-content, html body.a9soft #preview-modal > div, html body.a9soft #admin-settings-modal > div, html body.a9soft .fd-modal { border-radius: 20px; box-shadow: var(--shadow-lg); }
html body.a9soft #to-top { border-radius: 14px; box-shadow: var(--shadow-lg); }
html body.a9soft ::-webkit-scrollbar-thumb { border-radius: 8px; }
html body.a9soft .sj-bloks .sj-bl { font-family: var(--font); }
html body.a9soft .lb-tag.mk { color: var(--on-primary); }

/* ================= Halaman masuk ================= */
html body.a9soft #login-page { background: var(--bg-base) !important; background-image: none !important; }
html body.a9soft #login-page .card, html body.a9soft #login-page .login-card, html body.a9soft #login-page .login-box, html body.a9soft #login-page .login-container {
  background: var(--bg-card); border: 1px solid var(--border-color); border-radius: 24px; box-shadow: var(--shadow-lg) !important; }
html body.a9soft #login-page h1, html body.a9soft #login-page h2, html body.a9soft #login-page h3 { color: var(--text-main) !important; text-transform: none; letter-spacing: 0; }
html body.a9soft #login-page h1::after, html body.a9soft #login-page h2::after, html body.a9soft #login-page h3::after { border-top: 3px solid var(--primary-bd); width: 56px; border-radius: 3px; }

/* ================= Pemilih tema ================= */
.a9-thm { position: fixed; z-index: 32000; width: min(320px, calc(100vw - 20px)); background: var(--bg-card); color: var(--text-main); border: 1px solid var(--border-color);
  border-radius: 18px; box-shadow: var(--shadow-lg); padding: 10px; font-family: var(--font); }
.a9-thm h4 { margin: 4px 8px 8px; font-size: 13px; color: var(--text-muted); font-weight: 700; }
.a9-thm button { display: flex; align-items: center; gap: 12px; width: 100%; border: 0; background: transparent; color: var(--text-main); text-align: left; padding: 9px 10px; border-radius: 12px; cursor: pointer; font: inherit; }
.a9-thm button:hover { background: var(--primary-light); }
.a9-thm button.on { background: var(--primary-light); box-shadow: inset 0 0 0 1px var(--primary-bd); }
.a9-thm .sw { flex: none; width: 34px; height: 34px; border-radius: 10px; border: 1px solid var(--border-color); position: relative; overflow: hidden; }
.a9-thm .sw i { position: absolute; right: 0; bottom: 0; width: 55%; height: 55%; border-top-left-radius: 10px; }
.a9-thm b { display: block; font-weight: 700; font-size: 14px; }
.a9-thm small { display: block; color: var(--text-muted); font-size: 12px; }
.a9-thm .ck { margin-left: auto; color: var(--primary-text); font-weight: 800; }
@media (prefers-reduced-motion: reduce) { html body.a9soft *, html body.a9soft *::before, html body.a9soft *::after { animation: none !important; transition: none !important; scroll-behavior: auto !important; } }
`;
    document.head.appendChild(css);

    // ---------- 3) Menerapkan tema ----------
    const KEY = 'a9_theme2';
    const prefersDark = () => { try { return window.matchMedia('(prefers-color-scheme: dark)').matches; } catch (e) { return false; } };
    function stored() {
        try {
            const v = localStorage.getItem(KEY);
            if (v === 'auto' || THEMES.some(t => t.id === v)) return v;
            const old = localStorage.getItem('a9_theme');           // pilihan lama (terang / gelap) tetap dihormati
            if (old === 'dark') return 'tinta';
            if (old === 'light') return 'awan';
        } catch (e) { }
        return 'tinta';
    }
    const resolve = v => THEMES.find(t => t.id === (v === 'auto' ? (prefersDark() ? 'tinta' : 'awan') : v)) || THEMES[0];
    function apply(v) {
        const t = resolve(v), b = document.body;
        THEMES.forEach(x => b.classList.remove('th-' + x.id));
        b.classList.add('a9soft', 'th-' + t.id);
        b.classList.toggle('theme-dark', t.dark);                    // aturan gelap lama (Bagian 7 dst.) tetap ikut bekerja
        document.documentElement.style.colorScheme = t.dark ? 'dark' : 'light';
        let m = document.querySelector('meta[name="theme-color"]');
        if (!m) { m = document.createElement('meta'); m.name = 'theme-color'; document.head.appendChild(m); }
        m.content = t.bg;
    }
    // Pemanggil lama (terang/gelap dari pengaturan admin) tidak boleh membatalkan pilihan di perangkat ini
    window.applyTheme = function () { apply(stored()); };
    apply(stored());
    try { const mq = window.matchMedia('(prefers-color-scheme: dark)'); (mq.addEventListener ? mq.addEventListener.bind(mq, 'change') : mq.addListener.bind(mq))(() => { if (stored() === 'auto') apply('auto'); }); } catch (e) { }

    // ---------- 4) Pemilih tema (menggantikan tombol terang/gelap) ----------
    let panel = null;
    function closePicker() { if (panel) { panel.remove(); panel = null; document.removeEventListener('click', outside, true); document.removeEventListener('keydown', onKey, true); window.removeEventListener('resize', closePicker); } }
    function outside(e) { if (panel && !panel.contains(e.target) && !e.target.closest('[onclick*="toggleThemeSwitch"]')) closePicker(); }
    function onKey(e) { if (e.key === 'Escape') closePicker(); }
    function openPicker(btn) {
        if (panel) { closePicker(); return; }
        const cur = stored();
        const row = (id, nama, ket, sw) => `<button type="button" data-th="${id}" class="${cur === id ? 'on' : ''}"><span class="sw" style="background:${sw[0]}"><i style="background:${sw[1]}"></i></span><span><b>${nama}</b><small>${ket}</small></span>${cur === id ? '<span class="ck">ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã¢â‚¬ ÃƒÂ¢Ã¢â€šÂ¬Ã¢â€žÂ¢ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬ ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬ÃƒÂ¢Ã¢â‚¬Å¾Ã‚Â¢ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬Ãƒâ€¦Ã‚Â¡ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã…Â¡ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â¢ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã¢â‚¬ ÃƒÂ¢Ã¢â€šÂ¬Ã¢â€žÂ¢ÃƒÆ’Ã†â€™Ãƒâ€šÃ‚Â¢ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â€šÂ¬Ã…Â¡Ãƒâ€šÃ‚Â¬ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â¦ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â¢ÃƒÆ’Ã†â€™Ãƒâ€šÃ‚Â¢ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬Ãƒâ€¦Ã‚Â¡ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â¬ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã‚Â¦ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬Ãƒâ€¦Ã¢â‚¬Å“ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã¢â‚¬ ÃƒÂ¢Ã¢â€šÂ¬Ã¢â€žÂ¢ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã…Â¡ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â¢ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â¢ÃƒÆ’Ã†â€™Ãƒâ€šÃ‚Â¢ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â€šÂ¬Ã…Â¡Ãƒâ€šÃ‚Â¬ÃƒÆ’Ã¢â‚¬Â¦Ãƒâ€šÃ‚Â¡ÃƒÆ’Ã†â€™ÃƒÂ¢Ã¢â€šÂ¬Ã…Â¡ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â¬ÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬Ãƒâ€šÃ‚Â¦ÃƒÆ’Ã†â€™Ãƒâ€šÃ‚Â¢ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â€šÂ¬Ã…Â¡Ãƒâ€šÃ‚Â¬ÃƒÆ’Ã¢â‚¬Â¦ÃƒÂ¢Ã¢â€šÂ¬Ã…â€œ</span>' : ''}</button>`;
        panel = document.createElement('div'); panel.className = 'a9-thm'; panel.setAttribute('role', 'dialog'); panel.setAttribute('aria-label', 'Pilih tema');
        panel.innerHTML = '<h4>Pilih tema tampilan</h4>' + THEMES.map(t => row(t.id, t.nama, t.ket, t.sw)).join('') +
            row('auto', 'Otomatis', 'Ikut mode terang / gelap perangkat', ['#f4f6f4', '#2f3a40']);
        document.body.appendChild(panel);
        // letak: di bawah tombol, tidak keluar layar
        const r = (btn && btn.getBoundingClientRect) ? btn.getBoundingClientRect() : { right: window.innerWidth - 12, bottom: 56 };
        const w = panel.offsetWidth, left = Math.max(10, Math.min(window.innerWidth - w - 10, r.right - w));
        panel.style.left = left + 'px'; panel.style.top = Math.min(window.innerHeight - panel.offsetHeight - 10, r.bottom + 8) + 'px';
        panel.addEventListener('click', e => {
            const b = e.target.closest('[data-th]'); if (!b) return;
            try { localStorage.setItem(KEY, b.dataset.th); } catch (x) { }
            apply(b.dataset.th); closePicker();
        });
        document.addEventListener('click', outside, true);
        document.addEventListener('keydown', onKey, true);
        window.addEventListener('resize', closePicker);
    }
    window.toggleThemeSwitch = function () {
        const ev = window.event, btn = (ev && ev.currentTarget && ev.currentTarget.getBoundingClientRect) ? ev.currentTarget : document.querySelector('[onclick*="toggleThemeSwitch"]');
        openPicker(btn);
    };
})();

// ==========================================================================
// BAGIAN 17 - LONCENG NOTIFIKASI (KANAN ATAS) + PESAN KHUSUS DARI ADMIN
//   Isi lonceng: (1) semua Pengumuman (termasuk perpindahan jadwal), (2) pesan dari admin
//   yang dikirim ke semua atau ke satu mahasiswa. Disimpan di tabel portal_db, key "notif".
//   Notifikasi muncul saat portal terbuka (dicek tiap 60 detik dan saat tab dibuka lagi).
// ==========================================================================
(function () {
    const esc = x => String(x == null ? '' : x).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
    const $ = id => document.getElementById(id);
    const isAdmin = () => !!currentUser && currentUser.role === 'admin';
    const myNim = () => (currentUser && currentUser.nim) || '';
    const SKEY = () => 'a9_bell_' + (myNim() || 'admin');
    const POLL_MS = 60000;
    let ITEMS = [], seen = { ids: {}, base: 0 }, booted = false, lastCount = -1, lastPull = 0, isOpen = false, expanded = {}, pulling = false;

    // ---------- status dibaca (per perangkat) ----------
    function loadSeen() {
        try { seen = JSON.parse(localStorage.getItem(SKEY())); } catch (e) { seen = null; }
        // pengguna baru: hanya info 3 hari terakhir yang dianggap belum dibaca
        if (!seen || !seen.ids) seen = { ids: {}, base: Date.now() - 3 * 86400000 };
    }
    function saveSeen() {
        const keys = Object.keys(seen.ids);
        if (keys.length > 300) keys.slice(0, keys.length - 300).forEach(k => delete seen.ids[k]);
        try { localStorage.setItem(SKEY(), JSON.stringify(seen)); } catch (e) { }
    }
    const isNew = it => !isAdmin() && !seen.ids[it.id] && it.ts > seen.base;
    const unreadCount = () => ITEMS.filter(isNew).length;

    // ---------- pengambilan data ----------
    const parseArr = v => { if (typeof v === 'string') { try { v = JSON.parse(v); } catch (e) { v = []; } } return Array.isArray(v) ? v : []; };
    async function readKey(key) {
        const r = await supabaseClient.from('portal_db').select('value').eq('key', key).maybeSingle();
        if (r.error) throw r.error;
        return r.data ? parseArr(r.data.value) : [];
    }
    async function pull() {
        if (!supabaseClient || !currentUser || pulling) return;
        pulling = true; lastPull = Date.now();
        try {
            const r = await supabaseClient.from('portal_db').select('key,value').in('key', ['pengumuman', 'notif']);
            if (r.error) throw r.error;
            const m = { pengumuman: [], notif: [] };
            (r.data || []).forEach(x => { m[x.key] = parseArr(x.value); });
            const items = [];
            m.pengumuman.forEach(p => {
                if (!p || !p.judul) return;
                const ts = Date.parse(p.tgl) || p.ts || p.id || 0;
                items.push({ id: 'p' + (p.id || ts), ts, judul: p.judul, isi: p.isi || '', kind: p.kind || 'info', src: 'p', go: p.go || null });
            });
            m.notif.forEach(n => {
                if (!n || !n.judul) return;
                if (n.to === 'all' || n.to === myNim() || isAdmin()) items.push({ id: 'n' + n.id, ts: n.ts || n.id, judul: n.judul, isi: n.isi || '', kind: 'pesan', src: 'n', to: n.to, tab: n.tab || '', rawId: n.id });
            });
            items.sort((a, b) => b.ts - a.ts);
            ITEMS = items.slice(0, 40);
            const n = unreadCount();
            if (lastCount >= 0 && n > lastCount) {
                const first = ITEMS.find(isNew);
                const b = $('a9-bell'); if (b) { b.classList.remove('ring'); void b.offsetWidth; b.classList.add('ring'); }
                if (first) alert('\ud83d\udd14 ' + first.judul);
            }
            lastCount = n;
            updateBadge();
            if (isOpen) renderPanel();
        } catch (e) { console.error('Lonceng: gagal memuat', e); }
        finally { pulling = false; }
    }

    // ---------- tampilan ----------
    function css() {
        if ($('a9-bell-css')) return;
        const st = document.createElement('style'); st.id = 'a9-bell-css';
        st.textContent = `
.a9-bell{position:relative;flex:none;width:40px;height:40px;border-radius:50%;border:1px solid var(--border-color);background:var(--bg-card);color:var(--text-main);font-size:18px;cursor:pointer;display:inline-flex;align-items:center;justify-content:center;margin:0 6px;padding:0}
.a9-bell.fixed{position:fixed;top:12px;right:12px;z-index:950;margin:0;box-shadow:0 6px 18px -8px rgba(15,23,42,.45)}
.a9-bell .bd{position:absolute;top:-5px;right:-5px;min-width:19px;height:19px;border-radius:10px;background:#ef4444;color:#fff;font-size:11px;font-weight:800;display:none;align-items:center;justify-content:center;padding:0 5px;box-sizing:border-box}
.a9-bell.has .bd{display:flex}
.a9-bell.ring{animation:a9ring .9s ease}
@keyframes a9ring{0%,100%{transform:rotate(0)}15%{transform:rotate(16deg)}30%{transform:rotate(-14deg)}45%{transform:rotate(10deg)}60%{transform:rotate(-8deg)}75%{transform:rotate(4deg)}}
.a9-bp{position:fixed;top:60px;right:12px;width:min(92vw,390px);max-height:74vh;overflow:auto;z-index:960;background:var(--bg-card);color:var(--text-main);border:1px solid var(--border-color);border-radius:16px;box-shadow:0 22px 50px -14px rgba(15,23,42,.45);display:none}
.a9-bp.open{display:block}
.bp-h{position:sticky;top:0;background:var(--bg-card);display:flex;justify-content:space-between;align-items:center;gap:8px;padding:12px 14px;border-bottom:1px solid var(--border-color)}
.bp-b{border:1px solid var(--border-color);background:var(--bg-base);color:var(--text-main);border-radius:8px;padding:5px 10px;font-size:12px;font-weight:600;cursor:pointer}
.bp-b.danger{color:#dc2626}
.bp-i{padding:12px 14px;border-bottom:1px solid var(--border-color);cursor:pointer}
.bp-i.new{background:var(--primary-light)}
.bp-t{display:flex;justify-content:space-between;align-items:center;gap:8px}
.bp-t small{color:var(--text-muted)}
.bp-dot{width:9px;height:9px;border-radius:50%;background:#ef4444;flex:none}
.bp-i b{display:block;margin:3px 0;overflow-wrap:anywhere}
.bp-body{font-size:13px;color:var(--text-muted);white-space:pre-line;overflow-wrap:anywhere;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden}
.bp-body.open{display:block;overflow:visible}
.bp-acts{display:flex;gap:6px;flex-wrap:wrap;margin-top:8px}
.bp-e{padding:22px 14px;color:var(--text-muted);text-align:center;margin:0}`;
        document.head.appendChild(st);
    }

    function visible(el) { return el && el.offsetParent !== null; }
    function findAnchor() {
        const list = document.querySelectorAll('[onclick*="handleLogout"], [onclick*="openAdminSettingsModal"]');
        for (const el of list) if (visible(el)) return el;
        return null;
    }
    function mountBell() {
        if (!currentUser) return;
        css();
        let b = $('a9-bell');
        const anchor = findAnchor();
        if (!b) {
            b = document.createElement('button'); b.id = 'a9-bell'; b.type = 'button'; b.className = 'a9-bell';
            b.setAttribute('aria-label', 'Notifikasi'); b.title = 'Notifikasi';
            b.innerHTML = '\ud83d\udd14<span class="bd"></span>';
            b.addEventListener('click', e => { e.stopPropagation(); togglePanel(); });
            const p = document.createElement('div'); p.id = 'a9-bp'; p.className = 'a9-bp'; p.setAttribute('role', 'dialog'); p.setAttribute('aria-label', 'Daftar notifikasi');
            p.addEventListener('click', onPanelClick);
            document.body.appendChild(p);
            document.addEventListener('click', e => { if (isOpen && !p.contains(e.target) && !b.contains(e.target)) togglePanel(false); });
            document.addEventListener('keydown', e => { if (e.key === 'Escape' && isOpen) togglePanel(false); });
            if (anchor && anchor.parentNode) anchor.parentNode.insertBefore(b, anchor); else { b.classList.add('fixed'); document.body.appendChild(b); }
            updateBadge();
        } else if (b.classList.contains('fixed') && anchor && anchor.parentNode) {
            b.classList.remove('fixed'); anchor.parentNode.insertBefore(b, anchor);   // pindah ke sebelah tombol header kalau sudah tampil
        }
    }
    function updateBadge() {
        const b = $('a9-bell'); if (!b) return;
        const n = unreadCount();
        b.classList.toggle('has', n > 0);
        b.querySelector('.bd').textContent = n > 99 ? '99+' : String(n);
        b.title = n ? n + ' notifikasi baru' : 'Notifikasi';
    }
    function togglePanel(force) {
        isOpen = typeof force === 'boolean' ? force : !isOpen;
        const p = $('a9-bp'); if (!p) return;
        p.classList.toggle('open', isOpen);
        if (isOpen) { renderPanel(); pull(); }
    }
    const rel = ts => {
        const s = Math.max(0, (Date.now() - ts) / 1000);
        if (s < 60) return 'baru saja';
        if (s < 3600) return Math.floor(s / 60) + ' mnt lalu';
        if (s < 86400) return Math.floor(s / 3600) + ' jam lalu';
        if (s < 7 * 86400) return Math.floor(s / 86400) + ' hari lalu';
        return new Date(ts).toLocaleDateString('id-ID', { day: 'numeric', month: 'short' });
    };
    function renderPanel() {
        const p = $('a9-bp'); if (!p) return;
        const head = `<div class="bp-h"><strong>\ud83d\udd14 Notifikasi</strong><span>${isAdmin() ? '<button type="button" class="bp-b" data-bx="compose">\u2709\ufe0f Kirim pesan</button>' : (unreadCount() ? '<button type="button" class="bp-b" data-bx="readall">Tandai dibaca</button>' : '')}</span></div>`;
        const tagOf = it => it.kind === 'pesan' ? '\u2709\ufe0f Pesan admin' : ((typeof ANN_TAG !== 'undefined' && ANN_TAG[it.kind]) || '\ud83d\udce2 Pengumuman');
        p.innerHTML = head + (ITEMS.length ? ITEMS.map(it => {
            const open = !!expanded[it.id], nw = isNew(it);
            const khusus = it.to && it.to !== 'all' ? ' \u00b7 khusus ' + esc(allowedUsers[it.to] || it.to) : '';
            const acts = open ? `<div class="bp-acts">${it.src === 'p' ? '<button type="button" class="bp-b" data-bx="go">' + (it.go ? 'Buka' : 'Lihat di Pengumuman') + '</button>' : (it.tab ? '<button type="button" class="bp-b" data-bx="go">Buka menu</button>' : '')}${isAdmin() && it.src === 'n' ? '<button type="button" class="bp-b danger" data-bx="del">Hapus pesan</button>' : ''}</div>` : '';
            return `<div class="bp-i${nw ? ' new' : ''}" data-id="${esc(it.id)}"><div class="bp-t"><small>${tagOf(it)} \u00b7 ${rel(it.ts)}${khusus}</small>${nw ? '<i class="bp-dot"></i>' : ''}</div><b>${esc(it.judul)}</b><div class="bp-body${open ? ' open' : ''}">${esc(it.isi)}</div>${acts}</div>`;
        }).join('') : '<p class="bp-e">Belum ada notifikasi.</p>');
    }
    function markSeen(id) { seen.ids[id] = 1; saveSeen(); updateBadge(); }
    function go(it) {
        togglePanel(false);
        if (it.src === 'p' && it.go && typeof window.__a9GoAnn === 'function') { window.__a9GoAnn({ go: it.go }); return; }
        const tab = it.src === 'p' ? 'home' : it.tab;
        if (tab && typeof window.switchTab === 'function') {
            window.switchTab(tab, null);
            if (it.src === 'p') setTimeout(() => { const el = $('pengumuman-list'); if (el && el.scrollIntoView) el.scrollIntoView({ behavior: 'smooth', block: 'start' }); }, 250);
        }
    }
    async function onPanelClick(e) {
        const bx = e.target.closest('[data-bx]'), row = e.target.closest('.bp-i');
        const it = row ? ITEMS.find(x => x.id === row.dataset.id) : null;
        if (bx) {
            e.stopPropagation();
            const a = bx.dataset.bx;
            if (a === 'compose') { await compose(); return; }
            if (a === 'readall') { ITEMS.forEach(x => { seen.ids[x.id] = 1; }); saveSeen(); updateBadge(); renderPanel(); return; }
            if (a === 'go' && it) { markSeen(it.id); go(it); return; }
            if (a === 'del' && it) { await removeMsg(it); return; }
            return;
        }
        if (it) { expanded[it.id] = !expanded[it.id]; markSeen(it.id); renderPanel(); }
    }

    // ---------- admin: kirim & hapus pesan ----------
    async function compose() {
        const users = Object.keys(allowedUsers).map(nim => ({ v: nim, t: allowedUsers[nim] }));
        const r = await askDialog('Kirim pesan / update ke mahasiswa', [
            { type: 'note', text: 'Pesan muncul di lonceng kanan atas. Pengumuman biasa otomatis ikut muncul di lonceng, jadi tidak perlu dikirim dua kali.' },
            { id: 'judul', label: 'Judul', placeholder: 'Contoh: Kuis dimajukan besok' },
            { id: 'isi', type: 'textarea', label: 'Isi pesan' },
            { id: 'to', type: 'select', label: 'Kirim ke', value: 'all', options: [{ v: 'all', t: 'Semua mahasiswa A9' }].concat(users) },
            { id: 'tab', type: 'select', label: 'Tombol "Buka menu" mengarah ke', value: '', options: [{ v: '', t: '(tidak ada)' }, { v: 'home', t: 'Beranda' }, { v: 'jadwal', t: 'Jadwal' }, { v: 'tugas', t: 'Tugas' }, { v: 'materi', t: 'Materi' }, { v: 'tutorial', t: 'Tutorial' }, { v: 'cbt', t: 'CBT' }] }
        ], 'Kirim');
        if (!r) return;
        if (!r.judul.trim() || !r.isi.trim()) { alert('Judul dan isi pesan wajib diisi.'); return; }
        if (!supabaseClient) { alert('Server belum terhubung.'); return; }
        const done = busy('Mengirim pesan...');
        try {
            const cur = await readKey('notif');
            const now = Date.now();
            cur.unshift({ id: now, ts: now, judul: r.judul.trim(), isi: r.isi.trim(), to: r.to || 'all', tab: r.tab || '', by: (currentUser && currentUser.name) || 'Admin' });
            const w = await supabaseClient.from('portal_db').upsert({ key: 'notif', value: cur.slice(0, 150) }, { onConflict: 'key' });
            if (w.error) throw w.error;
            alert('Pesan terkirim' + (r.to && r.to !== 'all' ? ' ke ' + (allowedUsers[r.to] || r.to) : ' ke semua mahasiswa') + '.');
            await pull();
        } catch (err) { console.error(err); alert('Gagal mengirim pesan. Cek koneksi lalu coba lagi.'); }
        finally { done(); }
    }
    async function removeMsg(it) {
        if (!confirm('Hapus pesan "' + it.judul + '"?')) return;
        const done = busy('Menghapus...');
        try {
            const cur = await readKey('notif');
            const w = await supabaseClient.from('portal_db').upsert({ key: 'notif', value: cur.filter(x => x.id !== it.rawId) }, { onConflict: 'key' });
            if (w.error) throw w.error;
            await pull();
        } catch (err) { console.error(err); alert('Gagal menghapus pesan.'); }
        finally { done(); }
    }

    // ---------- pemicu ----------
    setInterval(() => {
        if (!currentUser) return;
        if (!booted) { booted = true; loadSeen(); mountBell(); pull(); return; }
        mountBell();
        if (!document.hidden && Date.now() - lastPull > POLL_MS) pull();
    }, 1500);
    document.addEventListener('visibilitychange', () => { if (!document.hidden && booted) pull(); });
})();

// ==========================================================================
// BAGIAN 18 - TUTORIAL: PERTANYAAN BELUM TERJAWAB + NOTULEN (VOICE TYPING)
//   Muncul di bawah form Seven Jump pada menu Tutorial, per blok dan per skenario.
//   Data disimpan per item (bukan satu teks besar), jadi isian teman tidak saling menimpa:
//     tutorial_pq_<blok>_<no>  = daftar pertanyaan   | tutorial_nt_<blok>_<no> = daftar notulen
//   Mode Coba: semua tersimpan di perangkat ini saja. Isinya ikut masuk ke dokumen Word/Google Docs.
// ==========================================================================
(function () {
    const $ = id => document.getElementById(id);
    const esc = x => String(x == null ? '' : x).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
    const isAdmin = () => !!currentUser && currentUser.role === 'admin';
    const me = () => (currentUser && (currentUser.name || currentUser.nim)) || 'Anonim';
    const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
    const CACHE = {};
    let sig = '', view = 'pq', scope = 'scn', flt = 'open', lastFetch = 0;
    let rec = null, recWant = false, recSync = null;

    const ctx = () => (typeof window.__sjxCtx === 'function' ? window.__sjxCtx() : null);
    const kOf = (kind, b, n) => 'tutorial_' + kind + '_' + (b.legacy ? '' : b.key + '_') + n;
    const LS = k => 'a9_sjx_' + k;
    const newId = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
    const stamp = x => x.upd || x.ts || 0;
    const ordKey = x => (x.ord != null ? x.ord : (x.ts || 0));   // urutan: ord (bila pernah digeser) atau waktu dibuat
    const fmt = ts => ts ? new Date(ts).toLocaleString('id-ID', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : '';
    const linkify = s => esc(s).replace(/https?:\/\/[^\s<]+/g, u => '<a href="' + u + '" target="_blank" rel="noopener">' + u + '</a>');
    const parseArr = v => { if (typeof v === 'string') { try { v = JSON.parse(v); } catch (e) { v = null; } } return Array.isArray(v) ? v : []; };

    // ---------- penyimpanan ----------
    async function rGet(k, trial) {
        if (trial) { try { return parseArr(localStorage.getItem(LS(k))); } catch (e) { return []; } }
        if (!supabaseClient) return CACHE[k] || [];
        const r = await supabaseClient.from('portal_db').select('value').eq('key', k).maybeSingle();
        if (r.error) throw r.error;
        return r.data ? parseArr(r.data.value) : [];
    }
    async function rPut(k, list, trial) {
        if (trial) { localStorage.setItem(LS(k), JSON.stringify(list)); return; }
        if (!supabaseClient) throw new Error('Server belum terhubung');
        const w = await supabaseClient.from('portal_db').upsert({ key: k, value: list }, { onConflict: 'key' });
        if (w.error) throw w.error;
    }
    // baca versi terbaru -> ubah -> simpan (item teman tidak ikut tertimpa)
    async function change(k, trial, fn) {
        const list = await rGet(k, trial);
        fn(list);
        const cut = Date.now() - 14 * 86400000;
        const out = list.filter(x => !(x.del && stamp(x) < cut));
        await rPut(k, out, trial);
        CACHE[k] = out;
        try { if (!trial && window.__sjLiveKick) window.__sjLiveKick(); } catch (e) { }
        return out;
    }
    window.__sjxLoad = async function (b, ns) {
        const c = ctx(), trial = !!(c && c.trial);
        const jobs = [];
        ns.forEach(n => ['pq', 'nt'].forEach(kind => {
            const k = kOf(kind, b, n);
            jobs.push(rGet(k, trial).then(v => { CACHE[k] = v; }).catch(e => console.error('Tutorial: gagal memuat', k, e)));
        }));
        await Promise.all(jobs);
    };

    // ---------- untuk dokumen Word / Google Docs ----------
    window.__sjxDoc = function (b, n, L) {
        L = typeof L === 'function' ? L : (() => '');
        const hd = t => `<p style="margin:12pt 0 4pt 0">${L()} ${t}</p>`;
        const pq = (CACHE[kOf('pq', b, n)] || []).filter(x => !x.del).sort((p, q) => ordKey(p) - ordKey(q));
        const nt = (CACHE[kOf('nt', b, n)] || []).filter(x => !x.del).sort((p, q) => (p.ts || 0) - (q.ts || 0));
        let h = '';
        if (pq.length) {
            const open = pq.filter(x => x.status !== 'done'), done = pq.filter(x => x.status === 'done');
            h += hd('Pertanyaan belum terjawab') + (open.length
                ? '<ol style="margin-top:0">' + open.map(x => `<li>${x.by ? esc(x.by) + ' - ' : ''}${esc(x.q)}</li>`).join('') + '</ol>'
                : '<p style="margin:0 0 6pt 36pt"><em>(semua pertanyaan sudah terjawab)</em></p>');
            if (done.length) h += '<p style="margin:6pt 0 2pt 0">Sudah terjawab:</p><ol style="margin-top:0">' + done.map(x => `<li>${x.by ? esc(x.by) + ' - ' : ''}${esc(x.q)}<ul style="margin-top:0"><li>${x.aby ? esc(x.aby) + ' - ' : ''}${linkify(x.a)}${x.src ? ` <em>(Sumber: ${linkify(x.src)})</em>` : ''}</li></ul></li>`).join('') + '</ol>';
        }
        if (nt.length) {
            h += hd('Notulen diskusi') + nt.map(x => `<p style="margin:6pt 0 2pt 0"><b>Pertemuan ${esc(x.sesi || 1)}</b> \u2013 ${esc(fmt(x.ts))}</p><p style="margin:0">${esc(x.text).replace(/\n/g, '<br>')}</p><p style="font-size:9pt;color:#666;margin:0 0 6pt 0"><em>Dicatat oleh ${esc(x.by)}</em></p>`).join('');
        }
        return h;
    };

    // ---------- suara -> teks ----------
    const UA = navigator.userAgent || '';
    const IS_ANDROID = /Android/i.test(UA);
    const IN_APP = /FBAN|FBAV|Instagram|Line\/|MicroMessenger|WhatsApp|Telegram|; wv\)/i.test(UA);
    let recTimer = null, recFast = 0, recAt = 0;
    const say = t => { const s = $('sjx-vs'); if (s) s.textContent = t; };
    function stopVoice() {
        recWant = false; clearTimeout(recTimer); recTimer = null;
        if (rec) { try { rec.onstart = null; rec.onend = null; rec.onresult = null; rec.onerror = null; rec.stop(); } catch (e) { } rec = null; }
        if (recSync) { recSync.el.removeEventListener('input', recSync.fn); recSync = null; }
        document.querySelectorAll('.sjx-mic.rec').forEach(b => b.classList.remove('rec'));
        say('');
    }
    const addText = (a, t) => {
        t = t.replace(/\s*\b(?:baris baru|paragraf baru)\b\s*/gi, '\n');
        if (!a) return t.replace(/^\s+/, '');
        if (/^\n/.test(t) || /\n$/.test(a)) return a + t.replace(/^ +/, '');
        return a.replace(/ +$/, '') + ' ' + t.replace(/^\s+/, '');
    };
    function startVoice(el, btn) {
        if (btn.classList.contains('rec')) { stopVoice(); return; }
        if (!SR) {
            alert(IN_APP
                ? 'Voice typing tidak jalan di dalam aplikasi lain (WhatsApp/Instagram/dll). Buka portal lewat Chrome atau Safari.'
                : 'Browser ini belum mendukung voice typing (Firefox belum bisa). Pakai Chrome, Edge, atau Safari terbaru. Alternatif: tekan ikon mikrofon di keyboard HP.');
            return;
        }
        if (window.isSecureContext === false) { alert('Voice typing hanya jalan di alamat https://. Buka portal lewat alamat https.'); return; }
        stopVoice();
        let committed = el.value;
        const r = new SR(); rec = r; recWant = true; recFast = 0; recAt = Date.now();
        r.lang = 'id-ID';
        r.continuous = !IS_ANDROID;          // Chrome Android sering menggandakan teks bila continuous; kita sambung otomatis saja
        r.interimResults = true; r.maxAlternatives = 1;
        r.onstart = () => { recAt = Date.now(); };
        r.onresult = ev => {
            recFast = 0;
            let interim = '';
            for (let i = ev.resultIndex; i < ev.results.length; i++) {
                const res = ev.results[i], t = res[0].transcript;
                if (res.isFinal) committed = addText(committed, t); else interim += t;
            }
            el.value = interim ? addText(committed, interim) : committed;
            el.scrollTop = el.scrollHeight;
            el.dispatchEvent(new Event('input', { bubbles: true }));
            say('\ud83d\udd34 Merekam... bicara saja. Ucapkan "baris baru" untuk pindah baris. Ketuk mikrofon lagi untuk berhenti.');
        };
        r.onerror = ev => {
            const e = ev && ev.error;
            if (e === 'not-allowed' || e === 'service-not-allowed') { stopVoice(); alert('Izin mikrofon ditolak. Aktifkan lewat ikon gembok di address bar (Pengaturan situs > Mikrofon > Izinkan), lalu coba lagi. Di iPhone: Pengaturan > Safari > Mikrofon, dan pastikan Dikte aktif.'); }
            else if (e === 'network') { stopVoice(); alert('Voice typing butuh internet. Cek koneksi lalu coba lagi.'); }
            else if (e === 'audio-capture') { stopVoice(); alert('Mikrofon tidak terdeteksi atau sedang dipakai aplikasi lain.'); }
            else if (e === 'language-not-supported') { if (r.lang === 'id-ID') r.lang = 'id'; else { stopVoice(); alert('Bahasa Indonesia belum didukung di perangkat ini.'); } }
            else if (e === 'no-speech') say('\ud83d\udd34 Belum ada suara terdengar. Dekatkan mikrofon dan bicara lagi.');
            else if (e && e !== 'aborted') { stopVoice(); alert('Voice typing gagal (' + e + '). Coba muat ulang halaman atau pakai ikon mikrofon di keyboard.'); }
        };
        r.onend = () => {   // browser menghentikan sendiri saat hening: sambung lagi selama masih aktif
            if (!(recWant && rec === r)) { if (rec === r) stopVoice(); return; }
            recFast = (Date.now() - recAt < 800) ? recFast + 1 : 0;
            if (recFast >= 5) { stopVoice(); alert('Mikrofon terus berhenti sendiri. Cek izin mikrofon dan koneksi internet, lalu coba lagi.'); return; }
            recTimer = setTimeout(() => { if (recWant && rec === r) { recAt = Date.now(); try { r.start(); } catch (e) { stopVoice(); } } }, 250);
        };
        try { r.start(); } catch (e) { rec = null; recWant = false; alert('Mikrofon tidak bisa dimulai. Coba lagi.'); return; }
        const fn = ev => { if (ev.isTrusted) committed = el.value; };   // hanya ketikan manual (bukan event dari voice typing)
        el.addEventListener('input', fn); recSync = { el, fn };
        btn.classList.add('rec');
        say('\ud83d\udd34 Menyiapkan mikrofon... izinkan mikrofon bila diminta, lalu bicara. Ketuk mikrofon lagi untuk berhenti.');
    }

    // ---------- tampilan ----------
    function css() {
        if ($('sjx-css')) return;
        const st = document.createElement('style'); st.id = 'sjx-css';
        st.textContent = `
.sjx{margin-top:16px}
.sjx-head{display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap}
.sjx-head h3{margin:0}
.sjx-tabs,.sjx-chips{display:flex;gap:8px;flex-wrap:wrap;margin:12px 0}
.sjx-tabs button,.sjx-chips button{border:1px solid var(--border-color);background:var(--bg-card);color:var(--text-main);border-radius:999px;padding:7px 14px;font-weight:600;cursor:pointer;font-size:13px}
.sjx-tabs button.on,.sjx-chips button.on{background:var(--primary);color:#fff;border-color:var(--primary)}
.sjx-row{display:flex;gap:8px;align-items:center}
.sjx-row input{flex:1;min-width:0}
.sjx-mic{width:44px;height:44px;flex:none;border-radius:50%;border:1px solid var(--border-color);background:var(--bg-card);font-size:20px;cursor:pointer;padding:0}
.sjx-mic.rec{background:#ef4444;border-color:#ef4444;animation:sjxp 1.2s infinite}
@keyframes sjxp{50%{box-shadow:0 0 0 8px rgba(239,68,68,.22)}}
.sjx-item{background:var(--bg-base);border:1px solid var(--border-color);border-left:4px solid #f59e0b;border-radius:12px;padding:12px 14px;margin-top:10px}
.sjx-item.done{border-left-color:#10b981}
.sjx-q{font-weight:700;overflow-wrap:anywhere;white-space:pre-line}
.sjx-a{margin-top:8px;font-size:14px;overflow-wrap:anywhere}
.sjx-acts{display:flex;gap:6px;flex-wrap:wrap;margin-top:8px}
.sjx-acts button{border:1px solid var(--border-color);background:var(--bg-card);color:var(--text-main);border-radius:8px;padding:5px 10px;font-size:12px;cursor:pointer}
.sjx-acts .danger{color:#dc2626}
.sjx-acts button:disabled{opacity:.35;cursor:default}
.sjx textarea{width:100%;min-height:130px;resize:vertical;box-sizing:border-box}
.sjx-vs{font-size:13px;color:#dc2626;min-height:18px;margin:6px 0}
.sjx-note{white-space:pre-wrap;overflow-wrap:anywhere;margin:8px 0;font-size:14px;line-height:1.55}
.sjx-bar{display:flex;gap:8px;flex-wrap:wrap;align-items:center;margin-top:8px}
.sjx small,.sjx .hint{color:var(--text-muted)}`;
        document.head.appendChild(st);
    }
    const draftKey = c => 'a9_sjx_draft_' + kOf('nt', c.b, c.n) + (c.trial ? '_t' : '');

    function shell() {
        const box = $('sjx-box'), c = ctx(); if (!box || !c) return;
        const s = c.b.skenario[c.n - 1];
        let draft = ''; try { draft = localStorage.getItem(draftKey(c)) || ''; } catch (e) { }
        const pqPane = `
<div class="sjx-row"><input id="sjx-q" class="modern-input" maxlength="400" placeholder="Tulis pertanyaan yang belum terjawab..." autocomplete="off"><button type="button" class="sjx-mic" data-xa="mic" data-t="sjx-q" title="Isi dengan suara" aria-label="Isi dengan suara">\ud83c\udf99\ufe0f</button><button type="button" class="btn btn-primary btn-sm" data-xa="addq">Tambah</button></div>
<div class="sjx-chips" id="sjx-chips"></div><div id="sjx-list"></div>`;
        const ntPane = `
<p class="hint">Tekan mikrofon lalu bicara, teks muncul sendiri. Boleh dikoreksi sebelum disimpan. Setiap notulen tersimpan sebagai catatan terpisah, jadi tidak menimpa catatan teman.</p>
<div class="sjx-row" style="margin-bottom:8px"><select id="sjx-sesi" class="modern-input" style="max-width:190px"><option value="1">Pertemuan 1</option><option value="2">Pertemuan 2</option></select><button type="button" class="sjx-mic" data-xa="mic" data-t="sjx-nt" title="Rekam suara jadi teks" aria-label="Rekam suara jadi teks">\ud83c\udf99\ufe0f</button></div>
<textarea id="sjx-nt" class="modern-input" placeholder="Notulen diskusi tutorial...">${esc(draft)}</textarea>
<div class="sjx-vs" id="sjx-vs"></div>
<div class="sjx-bar"><button type="button" class="btn btn-primary btn-sm" data-xa="addnt">Simpan notulen</button><button type="button" class="btn btn-outline btn-sm" data-xa="clearnt">Kosongkan</button><button type="button" class="btn btn-outline btn-sm" data-xa="copyall">Salin semua notulen</button></div>
<div id="sjx-nlist"></div>`;
        box.innerHTML = `
<div class="sjx-head"><h3>\u2753 Pertanyaan &amp; \ud83c\udf99\ufe0f Notulen</h3><small>${esc(c.b.label)} \u00b7 Skenario ${s.n}${c.trial ? ' \u00b7 Mode Coba (tersimpan di perangkat ini)' : ''}</small></div>
<div class="sjx-tabs"><button type="button" data-xv="pq" class="${view === 'pq' ? 'on' : ''}" id="sjx-tab-pq">Pertanyaan belum terjawab</button><button type="button" data-xv="nt" class="${view === 'nt' ? 'on' : ''}" id="sjx-tab-nt">Notulen</button></div>
${view === 'pq' ? pqPane : ntPane}`;
        lists();
    }
    function itemsPq(c) {
        const ns = scope === 'blok' ? c.b.skenario.map(s => s.n) : [c.n], out = [];
        ns.forEach(n => (CACHE[kOf('pq', c.b, n)] || []).filter(x => !x.del).forEach(it => out.push({ it, n })));
        return out.sort((a, b) => (a.n - b.n) || (ordKey(a.it) - ordKey(b.it)));
    }
    async function dropPq() {
        const c = ctx(), pl = $('sjx-list'); if (!c || !pl) return;
        const trial = !!c.trial, groups = {};
        pl.querySelectorAll(':scope > .sjx-item').forEach(el => { const n = el.dataset.n ? +el.dataset.n : c.n; (groups[n] = groups[n] || []).push(el.dataset.id); });
        try {
            for (const n of Object.keys(groups)) {
                const ids = groups[n], now = Date.now();
                await change(kOf('pq', c.b, +n), trial, l => {
                    const objs = ids.map(id => l.find(i => i.id === id)).filter(Boolean);
                    const keys = objs.map(ordKey).sort((a, b) => a - b);
                    for (let j = 1; j < keys.length; j++) if (keys[j] <= keys[j - 1]) keys[j] = keys[j - 1] + 0.001;
                    objs.forEach((o, j) => { o.ord = keys[j]; o.upd = now; });
                });
            }
        } catch (e) { fail(e); }
        lists();
    }
    function lists() {
        const box = $('sjx-box'), c = ctx(); if (!box || !c) return;
        const pq = itemsPq(c), openN = pq.filter(x => x.it.status !== 'done').length, doneN = pq.length - openN;
        const nt = (CACHE[kOf('nt', c.b, c.n)] || []).filter(x => !x.del).sort((a, b) => (b.ts || 0) - (a.ts || 0));
        const tp = $('sjx-tab-pq'); if (tp) tp.textContent = 'Pertanyaan belum terjawab' + (openN ? ' (' + openN + ')' : '');
        const tn = $('sjx-tab-nt'); if (tn) tn.textContent = 'Notulen' + (nt.length ? ' (' + nt.length + ')' : '');
        const ch = $('sjx-chips');
        if (ch) ch.innerHTML = `<button type="button" data-xs="scn" class="${scope === 'scn' ? 'on' : ''}">Skenario ini</button><button type="button" data-xs="blok" class="${scope === 'blok' ? 'on' : ''}">Seluruh ${esc(c.b.label)}</button>` +
            `<span style="flex-basis:100%;height:0"></span><button type="button" data-xf="open" class="${flt === 'open' ? 'on' : ''}">Belum terjawab (${openN})</button><button type="button" data-xf="done" class="${flt === 'done' ? 'on' : ''}">Terjawab (${doneN})</button><button type="button" data-xf="all" class="${flt === 'all' ? 'on' : ''}">Semua (${pq.length})</button>`;
        const pl = $('sjx-list');
        if (pl) {
            const shown = pq.filter(x => flt === 'all' || (flt === 'done') === (x.it.status === 'done'));
            pl.innerHTML = shown.length ? shown.map((x, si) => {
                const it = x.it, done = it.status === 'done', mine = it.by === me() || isAdmin();
                const pv = shown[si - 1] && shown[si - 1].n === x.n ? shown[si - 1].it.id : '', nx = shown[si + 1] && shown[si + 1].n === x.n ? shown[si + 1].it.id : '';
                return `<div class="sjx-item a9-has-grip${done ? ' done' : ''}" data-n="${x.n}" data-id="${esc(it.id)}"><span class="a9-grip" role="button" aria-label="Seret untuk mengubah urutan" title="Seret untuk mengubah urutan">\u283f</span><div class="sjx-q">${esc(it.q)}</div><small>${scope === 'blok' ? 'Skenario ' + x.n + ' \u00b7 ' : ''}${esc(it.by)} \u00b7 ${esc(fmt(it.ts))}</small>` +
                    (done ? `<div class="sjx-a"><b>Jawaban:</b> ${linkify(it.a)}${it.aby ? ` <small>(${esc(it.aby)})</small>` : ''}${it.src ? `<br><small>Sumber: ${linkify(it.src)}</small>` : ''}</div>` : '') +
                    `<div class="sjx-acts"><button type="button" data-xa="up" data-nb="${esc(pv)}" title="Naikkan urutan"${pv ? '' : ' disabled'}>\u25b2</button><button type="button" data-xa="down" data-nb="${esc(nx)}" title="Turunkan urutan"${nx ? '' : ' disabled'}>\u25bc</button><button type="button" data-xa="ans">${done ? 'Ubah jawaban' : '\u270d\ufe0f Jawab'}</button>${done ? '<button type="button" data-xa="reopen">Buka lagi</button>' : ''}${mine ? '<button type="button" class="danger" data-xa="delq">Hapus</button>' : ''}</div></div>`;
            }).join('') : `<p class="hint" style="margin-top:12px">${flt === 'open' ? (pq.length ? 'Tidak ada pertanyaan yang tersisa. Semua sudah terjawab \ud83c\udf89' : 'Belum ada pertanyaan. Catat hal yang belum terjawab saat diskusi, lalu bawa ke pertemuan berikutnya.') : 'Tidak ada data untuk filter ini.'}</p>`;
        }
        if (pl && window.__a9Sortable) { pl._a9drop = dropPq; window.__a9Sortable(pl, '.sjx-item', () => pl._a9drop && pl._a9drop()); }
        const nl = $('sjx-nlist');
        if (nl) nl.innerHTML = nt.length ? nt.map(x => {
            const mine = x.by === me() || isAdmin();
            return `<div class="sjx-item done" data-id="${esc(x.id)}"><small>Pertemuan ${esc(x.sesi || 1)} \u00b7 ${esc(x.by)} \u00b7 ${esc(fmt(x.ts))}</small><div class="sjx-note">${esc(x.text)}</div><div class="sjx-acts"><button type="button" data-xa="copynt">Salin</button>${mine ? '<button type="button" data-xa="editnt">Ubah</button><button type="button" class="danger" data-xa="delnt">Hapus</button>' : ''}</div></div>`;
        }).join('') : '<p class="hint" style="margin-top:12px">Belum ada notulen tersimpan untuk skenario ini.</p>';
    }

    async function refresh() {
        const c = ctx(); if (!c) return;
        lastFetch = Date.now();
        await window.__sjxLoad(c.b, scope === 'blok' ? c.b.skenario.map(s => s.n) : [c.n]);
        lists();
    }
    async function copyText(t) {
        try { await navigator.clipboard.writeText(t); return true; } catch (e) { }
        try { const ta = document.createElement('textarea'); ta.value = t; ta.style.position = 'fixed'; ta.style.opacity = '0'; document.body.appendChild(ta); ta.select(); const ok = document.execCommand('copy'); ta.remove(); return ok; } catch (e) { return false; }
    }
    const fail = e => { console.error(e); alert('Gagal menyimpan. Cek koneksi lalu coba lagi.'); };

    function wire(box) {
        box.addEventListener('input', e => {
            if (e.target.id === 'sjx-nt') { const c = ctx(); if (c) { try { localStorage.setItem(draftKey(c), e.target.value); } catch (x) { } } }
        });
        box.addEventListener('keydown', e => { if (e.key === 'Enter' && e.target.id === 'sjx-q') { e.preventDefault(); const b = box.querySelector('[data-xa="addq"]'); if (b) b.click(); } });
        box.addEventListener('click', async e => {
            const t = e.target.closest('button'); if (!t) return;
            const c = ctx(); if (!c) return;
            const trial = !!c.trial;
            if (t.dataset.xv) { if (view !== t.dataset.xv) { stopVoice(); view = t.dataset.xv; shell(); refresh(); } return; }
            if (t.dataset.xs) { scope = t.dataset.xs; lists(); refresh(); return; }
            if (t.dataset.xf) { flt = t.dataset.xf; lists(); return; }
            const a = t.dataset.xa; if (!a) return;
            const row = t.closest('[data-id]'), id = row ? row.dataset.id : null, n = row && row.dataset.n ? +row.dataset.n : c.n;
            const pk = kOf('pq', c.b, n), nk = kOf('nt', c.b, c.n);
            try {
                if (a === 'mic') { const el = $(t.dataset.t); if (el) startVoice(el, t); return; }
                if (a === 'addq') {
                    const inp = $('sjx-q'), q = inp.value.trim(); if (!q) { alert('Tulis pertanyaannya dulu.'); return; }
                    stopVoice(); inp.value = '';
                    await change(kOf('pq', c.b, c.n), trial, l => l.push({ id: newId(), q, by: me(), ts: Date.now(), status: 'open' }));
                    flt = 'open'; lists(); return;
                }
                if (a === 'ans' && id) {
                    const cur = (CACHE[pk] || []).find(x => x.id === id); if (!cur) return;
                    const r = await askDialog('Jawab pertanyaan', [{ type: 'note', text: cur.q }, { id: 'a', type: 'textarea', label: 'Jawaban', value: cur.a || '' }, { id: 's', label: 'Sumber / referensi (opsional, boleh tempel link)', value: cur.src || '' }], 'Simpan jawaban');
                    if (!r) return;
                    if (!r.a.trim()) { alert('Jawaban masih kosong.'); return; }
                    await change(pk, trial, l => { const x = l.find(i => i.id === id); if (x) { x.status = 'done'; x.a = r.a.trim(); x.src = r.s.trim(); x.aby = me(); x.upd = Date.now(); } });
                    lists(); return;
                }
                if ((a === 'up' || a === 'down') && id) {
                    const nb = t.dataset.nb; if (!nb) return;
                    await change(pk, trial, l => {
                        const x = l.find(i => i.id === id), y = l.find(i => i.id === nb); if (!x || !y) return;
                        const kx = ordKey(x), ky = ordKey(y), now = Date.now();
                        if (kx === ky) x.ord = ky + (a === 'up' ? -0.5 : 0.5); else { x.ord = ky; y.ord = kx; y.upd = now; }
                        x.upd = now;
                    });
                    lists(); return;
                }
                if (a === 'reopen' && id) { await change(pk, trial, l => { const x = l.find(i => i.id === id); if (x) { x.status = 'open'; x.upd = Date.now(); } }); lists(); return; }
                if (a === 'delq' && id) {
                    if (!confirm('Hapus pertanyaan ini?')) return;
                    await change(pk, trial, l => { const x = l.find(i => i.id === id); if (x) { x.del = true; x.upd = Date.now(); } }); lists(); return;
                }
                if (a === 'addnt') {
                    const ta = $('sjx-nt'), text = ta.value.trim(); if (!text) { alert('Notulen masih kosong.'); return; }
                    stopVoice();
                    const sesi = +$('sjx-sesi').value || 1;
                    await change(nk, trial, l => l.push({ id: newId(), by: me(), ts: Date.now(), sesi, text }));
                    ta.value = ''; try { localStorage.removeItem(draftKey(c)); } catch (x) { }
                    alert('Notulen tersimpan.'); lists(); return;
                }
                if (a === 'clearnt') { stopVoice(); const ta = $('sjx-nt'); if (ta && (!ta.value.trim() || confirm('Kosongkan isian notulen?'))) { ta.value = ''; try { localStorage.removeItem(draftKey(c)); } catch (x) { } } return; }
                if (a === 'copyall') {
                    const all = (CACHE[nk] || []).filter(x => !x.del).sort((p, q) => (p.ts || 0) - (q.ts || 0));
                    if (!all.length) { alert('Belum ada notulen untuk disalin.'); return; }
                    const txt = all.map(x => 'Pertemuan ' + (x.sesi || 1) + ' - ' + fmt(x.ts) + ' (' + x.by + ')\n' + x.text).join('\n\n');
                    alert(await copyText(txt) ? 'Semua notulen disalin.' : 'Gagal menyalin. Salin manual dari daftar.'); return;
                }
                if (a === 'copynt' && id) { const x = (CACHE[nk] || []).find(i => i.id === id); if (x) alert(await copyText(x.text) ? 'Notulen disalin.' : 'Gagal menyalin.'); return; }
                if (a === 'editnt' && id) {
                    const x = (CACHE[nk] || []).find(i => i.id === id); if (!x) return;
                    const r = await askDialog('Ubah notulen', [{ id: 't', type: 'textarea', label: 'Isi notulen', value: x.text }], 'Simpan');
                    if (!r || !r.t.trim()) return;
                    await change(nk, trial, l => { const y = l.find(i => i.id === id); if (y) { y.text = r.t.trim(); y.upd = Date.now(); } }); lists(); return;
                }
                if (a === 'delnt' && id) {
                    if (!confirm('Hapus notulen ini?')) return;
                    await change(nk, trial, l => { const y = l.find(i => i.id === id); if (y) { y.del = true; y.upd = Date.now(); } }); lists(); return;
                }
            } catch (err) { fail(err); }
        });
    }

    // ---------- pemicu: pasang kotak di bawah form Seven Jump ----------
    function tick() {
        if (!currentUser) return;
        const root = $('sj-root');
        if (!root || root.offsetParent === null) { if (rec) stopVoice(); return; }
        const c = ctx(); if (!c || !c.b || !c.b.skenario[c.n - 1]) return;
        const s = c.k + '|' + (c.trial ? 't' : 'r');
        let box = $('sjx-box');
        if (!box || !box.isConnected || box.parentNode !== root.parentNode) {
            if (!box) { box = document.createElement('div'); box.id = 'sjx-box'; box.className = 'card sjx'; css(); wire(box); sig = ''; }
            root.insertAdjacentElement('afterend', box);
        }
        if (sig !== s) { sig = s; stopVoice(); shell(); refresh(); }
        else if (!document.hidden && Date.now() - lastFetch > 25000) refresh();
    }
    setInterval(tick, 1200);
    document.addEventListener('visibilitychange', () => { if (document.hidden) stopVoice(); });
    window.addEventListener('pagehide', stopVoice);
})();

// ==========================================================================
// BAGIAN 18 - TUTORIAL: LAYAR PENUH + UKURAN TULISAN (BESAR/KECIL) UNTUK DITAMPILKAN DI TV
//   Bilah kecil di atas menu Tutorial: Layar penuh, A-, A+, dan reset. Ukuran diingat di perangkat ini.
//   Papan tombol: + / = perbesar, - perkecil, 0 reset (tidak aktif saat sedang mengetik).
//   Hanya menambah tampilan, tidak menyentuh data.
// ==========================================================================
(function () {
    'use strict';
    const KEY = 'a9_tut_zoom', MIN = 0.7, MAX = 2.6, STEP = 0.1;
    let zoom = 1, full = false;
    try { const v = parseFloat(localStorage.getItem(KEY)); if (v >= MIN && v <= MAX) zoom = v; } catch (e) { }

    const host = () => { const l = document.getElementById('tutorial-list'); return l ? l.closest('.tab-content') : null; };
    const visible = h => !!h && h.offsetParent !== null || (!!h && h.classList.contains('tut-full') && getComputedStyle(h).display !== 'none');

    if (!document.getElementById('tut-view-css')) {
        const st = document.createElement('style'); st.id = 'tut-view-css';
        st.textContent = `
#tut-bar { display:flex; flex-wrap:wrap; gap:8px; align-items:center; margin:0 0 12px; padding:6px 0; }
#tut-bar .tb-z { min-width:58px; text-align:center; font-weight:700; }
#tut-bar .tb-hint { font-size:12px; color:var(--text-muted); }
#tut-bar button { white-space:nowrap; }
body.tut-full-on { overflow:hidden !important; }
.tab-content.tut-full { position:fixed !important; inset:0 !important; z-index:15000 !important; overflow:auto !important; -webkit-overflow-scrolling:touch;
  background:var(--bg-base,#fff) !important; padding:10px 22px 48px !important; margin:0 !important; width:auto !important; max-width:none !important;
  animation:none !important; transform:none !important; border-radius:0 !important; }
.tab-content.tut-full > * { max-width:1600px; margin-left:auto; margin-right:auto; }
.tab-content.tut-full #tut-bar { position:sticky; top:0; z-index:5; background:var(--bg-base,#fff); border-bottom:1px solid var(--border-color); }`;
        document.head.appendChild(st);
    }

    function apply() {
        const h = host(); if (!h) return;
        h.classList.toggle('tut-full', full);
        document.body.classList.toggle('tut-full-on', full);
        ['sj-root', 'sjx-box', 'tutorial-list'].forEach(id => {
            const el = document.getElementById(id);
            if (el && el.style.zoom !== String(zoom)) el.style.zoom = String(zoom);
        });
        const z = document.getElementById('tut-zoom-val'); if (z) z.textContent = Math.round(zoom * 100) + '%';
        const f = document.getElementById('tut-full-btn'); if (f) f.textContent = full ? '\u2715 Keluar layar penuh' : '\u26f6 Layar penuh';
    }

    function setZoom(v) {
        zoom = Math.min(MAX, Math.max(MIN, Math.round(v * 10) / 10));
        try { localStorage.setItem(KEY, String(zoom)); } catch (e) { }
        apply();
    }

    function enter() {
        full = true; apply();
        const de = document.documentElement;
        try {
            const p = de.requestFullscreen ? de.requestFullscreen({ navigationUI: 'hide' }) : (de.webkitRequestFullscreen ? de.webkitRequestFullscreen() : null);
            if (p && p.catch) p.catch(() => { });          // iPhone/iPad: tanpa layar penuh peramban, tampilan tetap memenuhi layar
        } catch (e) { }
    }
    function leave() {
        full = false; apply();
        if (document.fullscreenElement || document.webkitFullscreenElement) {
            try { (document.exitFullscreen || document.webkitExitFullscreen).call(document); } catch (e) { }
        }
    }

    function ensureBar() {
        const h = host(); if (!h) return;
        let bar = document.getElementById('tut-bar');
        if (!bar) {
            bar = document.createElement('div'); bar.id = 'tut-bar';
            bar.innerHTML = '<button type="button" class="btn btn-primary btn-sm" id="tut-full-btn"></button>' +
                '<button type="button" class="btn btn-outline btn-sm" data-tz="-" title="Perkecil tulisan" aria-label="Perkecil tulisan">A\u2212</button>' +
                '<span class="tb-z" id="tut-zoom-val"></span>' +
                '<button type="button" class="btn btn-outline btn-sm" data-tz="+" title="Perbesar tulisan" aria-label="Perbesar tulisan">A+</button>' +
                '<button type="button" class="btn btn-outline btn-sm" data-tz="0" title="Kembali ke ukuran normal">Reset</button>' +
                '<span class="tb-hint">Papan tombol: + perbesar, \u2212 perkecil, 0 reset</span>';
            bar.addEventListener('click', e => {
                const b = e.target.closest('button'); if (!b) return;
                if (b.id === 'tut-full-btn') { full ? leave() : enter(); return; }
                if (b.dataset.tz === '+') setZoom(zoom + STEP);
                else if (b.dataset.tz === '-') setZoom(zoom - STEP);
                else if (b.dataset.tz === '0') setZoom(1);
            });
        }
        if (h.firstChild !== bar) h.insertBefore(bar, h.firstChild);
        apply();
    }

    document.addEventListener('fullscreenchange', () => { if (!document.fullscreenElement && full) { full = false; apply(); } });
    document.addEventListener('webkitfullscreenchange', () => { if (!document.webkitFullscreenElement && full) { full = false; apply(); } });

    document.addEventListener('keydown', e => {
        const h = host(); if (!h) return;
        if (e.key === 'Escape' && full && !document.fullscreenElement && !document.webkitFullscreenElement && !document.querySelector('.fd-ov')) { leave(); return; }
        if (e.ctrlKey || e.metaKey || e.altKey || !visible(h)) return;
        const t = e.target, tag = t && t.tagName;
        if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || (t && t.isContentEditable)) return;
        if (document.querySelector('.fd-ov')) return;
        if (e.key === '+' || e.key === '=') { setZoom(zoom + STEP); e.preventDefault(); }
        else if (e.key === '-' || e.key === '_') { setZoom(zoom - STEP); e.preventDefault(); }
        else if (e.key === '0') { setZoom(1); e.preventDefault(); }
    });

    // Pindah ke menu lain saat layar penuh: keluar otomatis. Elemen yang dibuat ulang ikut diberi ukuran yang sama.
    setInterval(() => {
        const h = host(); if (!h) return;
        if (full && h.offsetParent === null && getComputedStyle(h).position !== 'fixed') { leave(); return; }
        if (full && getComputedStyle(h).display === 'none') { leave(); return; }
        ensureBar();
    }, 1000);
})();

// ==========================================================================
// BAGIAN 18 - CHECKLIST SKILLS LAB (Praktikum > Checklist)
//   Struktur: Semester > Nama SL > Checklist tindakan. Mahasiswa mencentang tindakan yang
//   sudah dikuasai untuk latihan (disimpan per akun, di perangkat dan disinkronkan ke server).
//   Admin menambah / mengubah SL. Data SL disimpan di tabel portal_db, key "skills_checklist".
//   Format isi checklist (satu tindakan per baris):
//     # Judul kelompok langkah   (atau baris yang diakhiri titik dua)
//     1. Cuci tangan
//     - Pakai handscoon
//   Untuk memasukkan banyak SL sekaligus, awali tiap SL dengan baris: == Nama SL
// ==========================================================================

// ---- fungsi murni (tanpa DOM) supaya mudah diuji ----
function a9CklParse(text) {
    const out = []; let cur = null, grp = '';
    String(text || '').split(/\r?\n/).forEach(raw => {
        let l = raw.trim(); if (!l) return;
        const h = l.match(/^={2,}\s*(.+?)\s*=*$/);
        if (h) { cur = { nama: h[1], items: [] }; out.push(cur); grp = ''; return; }
        const g = l.match(/^#+\s*(.+)$/);
        if (g) { grp = g[1].replace(/:$/, '').trim(); return; }
        if (/:$/.test(l) && l.length <= 80) { grp = l.slice(0, -1).trim(); return; }
        const t = l.replace(/^(?:[-*\u2022\u25cf]|\[\s?[xX]?\s?\]|\d+[.)])\s*/, '').trim();
        if (!t) return;
        if (!cur) { cur = { nama: '', items: [] }; out.push(cur); }
        cur.items.push({ t, g: grp });
    });
    return out.filter(x => x.items.length || x.nama);
}
function a9CklItems(list) {
    const seen = {};
    return list.map(x => {
        let id = a9Hash((x.g || '') + '|' + x.t);
        if (seen[id]) { seen[id]++; id += '_' + seen[id]; } else seen[id] = 1;
        return { id, t: x.t, g: x.g || '' };
    });
}
function a9CklText(items) {
    let g = null; const out = [];
    (items || []).forEach(it => {
        if ((it.g || '') !== g) { g = it.g || ''; if (g) out.push('# ' + g); }
        out.push('- ' + it.t);
    });
    return out.join('\n');
}

(function () {
    'use strict';
    const $ = id => document.getElementById(id);
    const esc = x => String(x == null ? '' : x).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
    const isAdmin = () => !!currentUser && currentUser.role === 'admin';
    const nim = () => (currentUser && currentUser.nim) || 'admin';
    const KEY = 'skills_checklist';
    const lsGet = (k, d) => { try { const v = JSON.parse(localStorage.getItem(k)); return v == null ? d : v; } catch (e) { return d; } };
    const lsSet = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { } };
    const parseArr = v => { if (typeof v === 'string') { try { v = JSON.parse(v); } catch (e) { v = []; } } return Array.isArray(v) ? v : []; };

    let DATA = [], loaded = false, loading = false, loadErr = false;
    const st = { sem: 1, sl: null, form: null };   // form: null | 'add' | id SL yang diubah
    let PROG = { t: 0, p: {} }, progFor = '', syncTimer = null;

    const main = document.querySelector('.main-content');
    if (!main) return;
    main.insertAdjacentHTML('beforeend', '<div id="tab-checklist" class="tab-content" style="display:none;"><div id="ckl-root"></div></div>');

    const css = document.createElement('style');
    css.textContent = `
    .ck-muted { color: var(--text-muted); font-size: 14px; }
    .ck-head h3 { font-size: 20px; margin-bottom: 4px; }
    .ck-sems { display: flex; gap: 8px; flex-wrap: wrap; margin: 14px 0; }
    .ck-chip { border: 1px solid var(--border-color); background: var(--bg-card); color: var(--text-main); border-radius: 999px; padding: 8px 16px; font-size: 14px; font-weight: 600; cursor: pointer; min-height: 40px; }
    .ck-chip.active { background: var(--primary); border-color: var(--primary); color: #fff; }
    .ck-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(240px, 1fr)); gap: 12px; }
    .ck-card { text-align: left; border: 1px solid var(--border-color); background: var(--bg-card); color: inherit; font: inherit; border-radius: 16px; padding: 14px 16px; cursor: pointer; display: flex; flex-direction: column; gap: 8px; }
    .ck-card:hover { border-color: var(--primary); box-shadow: var(--shadow-lg); }
    .ck-card b { font-size: 15px; line-height: 1.3; word-break: break-word; }
    .ck-bar { height: 8px; border-radius: 999px; background: var(--border-color); overflow: hidden; }
    .ck-bar i { display: block; height: 100%; background: var(--primary); border-radius: 999px; transition: width .25s; }
    .ck-bar.full i { background: #16a34a; }
    .ck-meta { display: flex; justify-content: space-between; font-size: 13px; color: var(--text-muted); }
    .ck-crumb { font-size: 13px; color: var(--text-muted); margin-bottom: 6px; }
    .ck-acts { display: flex; gap: 8px; flex-wrap: wrap; margin: 12px 0; }
    .ck-g { font-size: 13px; font-weight: 700; color: var(--primary); margin: 18px 0 6px; text-transform: uppercase; letter-spacing: .03em; }
    .ck-row { display: flex; gap: 12px; align-items: flex-start; padding: 12px 10px; border-top: 1px solid var(--border-color); cursor: pointer; line-height: 1.5; border-radius: 8px; }
    .ck-row:hover { background: var(--primary-light); }
    .ck-row input { flex: none; width: 22px; height: 22px; margin-top: 1px; accent-color: var(--primary); cursor: pointer; }
    .ck-row.done span { color: var(--text-muted); text-decoration: line-through; }
    .ck-form textarea { min-height: 220px; font-family: inherit; line-height: 1.5; }
    .ck-form .form-group { margin-bottom: 12px; }
    .ck-empty { text-align: center; color: var(--text-muted); padding: 32px 12px; grid-column: 1 / -1; }
    .ck-sticky { position: sticky; top: 0; z-index: 4; background: var(--bg-card); padding: 8px 0; }`;
    document.head.appendChild(css);

    // ---------- data ----------
    async function fetchData() {
        const r = await supabaseClient.from('portal_db').select('value').eq('key', KEY).maybeSingle();
        if (r.error) throw r.error;
        return r.data ? parseArr(r.data.value) : [];
    }
    async function writeData(list) {
        const r = await supabaseClient.from('portal_db').upsert({ key: KEY, value: list }, { onConflict: 'key' });
        if (r.error) throw r.error;
        DATA = list;
    }
    async function load(force) {
        if (loading || (loaded && !force)) return;
        loading = true; loadErr = false; render();
        try {
            if (!supabaseClient) throw new Error('offline');
            DATA = await fetchData(); loaded = true;
            if (DATA.length && !DATA.some(x => +x.semester === st.sem)) st.sem = Math.min(...DATA.map(x => +x.semester || 1));
        } catch (e) { console.error(e); loadErr = true; loaded = true; }
        loading = false; await pullProgress(); render();
    }

    // ---------- progres centang (per akun) ----------
    const pKey = () => 'a9_ckl_' + nim();
    function loadLocal() { if (progFor === nim()) return; progFor = nim(); PROG = lsGet(pKey(), { t: 0, p: {} }); if (!PROG.p) PROG = { t: 0, p: {} }; }
    async function pullProgress() {
        loadLocal();
        if (isAdmin() || !supabaseClient) return;
        try {
            const r = await supabaseClient.from('portal_db').select('value').eq('key', 'ckl_' + nim()).maybeSingle();
            const v = r && r.data && r.data.value; const sv = typeof v === 'string' ? JSON.parse(v) : v;
            if (sv && sv.p && (sv.t || 0) > (PROG.t || 0)) { PROG = sv; lsSet(pKey(), PROG); }
        } catch (e) { /* tidak apa-apa: tetap pakai data di perangkat */ }
    }
    function pushProgress() {
        if (isAdmin() || !supabaseClient) return;
        clearTimeout(syncTimer);
        syncTimer = setTimeout(async () => {
            try { await supabaseClient.from('portal_db').upsert({ key: 'ckl_' + nim(), value: PROG }, { onConflict: 'key' }); } catch (e) { }
        }, 1500);
    }
    const isDone = (sl, id) => !!(PROG.p[sl] && PROG.p[sl][id]);
    function setDone(sl, id, on) {
        loadLocal();
        const m = PROG.p[sl] || (PROG.p[sl] = {});
        if (on) m[id] = 1; else delete m[id];
        PROG.t = Date.now(); lsSet(pKey(), PROG); pushProgress();
    }
    function count(sl) {
        const ids = (sl.items || []).map(i => i.id);
        const n = ids.filter(id => isDone(sl.id, id)).length;
        return { n, total: ids.length, pct: ids.length ? Math.round(n * 100 / ids.length) : 0 };
    }

    // ---------- tampilan ----------
    const bar = c => `<div class="ck-bar ${c.total && c.n === c.total ? 'full' : ''}"><i style="width:${c.pct}%"></i></div>`;

    function viewForm() {
        const edit = st.form !== 'add' ? DATA.find(x => x.id === st.form) : null;
        const sem = edit ? +edit.semester : st.sem;
        const semOpts = [1, 2, 3, 4, 5, 6, 7, 8].map(n => `<option value="${n}"${n === sem ? ' selected' : ''}>Semester ${n}</option>`).join('');
        return `<div class="card ck-form"><h3>${edit ? 'Ubah checklist' : 'Tambah checklist Skills Lab'}</h3>
          <div class="form-group"><label>Semester</label><select id="ckl-f-sem" class="modern-input">${semOpts}</select></div>
          <div class="form-group"><label>Nama Skills Lab${edit ? '' : ' (kosongkan bila memakai baris == Nama SL di bawah)'}</label><input id="ckl-f-nama" class="modern-input" value="${esc(edit ? edit.nama : '')}" placeholder="contoh: Cuci tangan medis"></div>
          <div class="form-group"><label>Link berkas SL di Drive (opsional)</label><input id="ckl-f-link" class="modern-input" value="${esc(edit ? edit.link || '' : '')}" placeholder="https://drive.google.com/..."></div>
          <div class="form-group"><label>Isi checklist (satu tindakan per baris)</label><textarea id="ckl-f-isi" class="modern-input" placeholder="# Persiapan&#10;1. Siapkan alat dan bahan&#10;2. Cuci tangan&#10;# Prosedur&#10;3. ...">${esc(edit ? a9CklText(edit.items) : '')}</textarea>
          <p class="hint" style="margin-top:6px;">Baris yang diawali # atau diakhiri titik dua menjadi judul kelompok langkah. ${edit ? '' : 'Untuk banyak SL sekaligus, awali tiap SL dengan baris <b>== Nama SL</b>.'} Nomor dan tanda - di depan baris dibuang otomatis.</p></div>
          <div class="ck-acts"><button type="button" class="btn btn-primary" data-a="save">Simpan</button><button type="button" class="btn btn-outline" data-a="cancel">Batal</button></div></div>`;
    }

    function viewList() {
        const sems = [...new Set(DATA.map(x => +x.semester || 1).concat([1]))].sort((a, b) => a - b);
        const list = DATA.filter(x => (+x.semester || 1) === st.sem);
        let h = `<div class="card ck-head"><h3>\u2705 Checklist Skills Lab</h3><p class="ck-muted">Pilih semester dan Skills Lab, lalu centang tindakan yang sudah kamu kuasai untuk latihan. Centangan tersimpan di akunmu.</p>
          <div class="ck-sems">${sems.map(n => `<button type="button" class="ck-chip ${n === st.sem ? 'active' : ''}" data-a="sem" data-v="${n}">Semester ${n}</button>`).join('')}</div>
          ${isAdmin() ? '<div class="ck-acts"><button type="button" class="btn btn-primary btn-sm" data-a="add">\uff0b Tambah SL</button></div>' : ''}</div>`;
        if (st.form) h += viewForm();
        h += '<div class="card" style="margin-top:14px;">';
        if (loadErr) h += '<p class="ck-muted">Checklist belum bisa dimuat. Periksa koneksi lalu <button type="button" class="btn btn-outline btn-sm" data-a="retry">coba lagi</button>.</p>';
        else if (!list.length) h += `<p class="ck-empty">Belum ada checklist untuk Semester ${st.sem}.${isAdmin() ? ' Klik <b>Tambah SL</b> untuk membuatnya.' : ''}</p>`;
        else h += `<div class="ck-grid">${list.map(sl => { const c = count(sl); return `<button type="button" class="ck-card" data-a="open" data-id="${esc(sl.id)}"><b>${esc(sl.nama)}</b>${bar(c)}<span class="ck-meta"><span>${c.n} dari ${c.total} tindakan</span><span>${c.pct}%</span></span></button>`; }).join('')}</div>`;
        return h + '</div>';
    }

    function viewSL(sl) {
        const c = count(sl); let g = null, rows = '';
        (sl.items || []).forEach(it => {
            if ((it.g || '') !== g) { g = it.g || ''; if (g) rows += `<div class="ck-g">${esc(g)}</div>`; }
            const d = isDone(sl.id, it.id);
            rows += `<label class="ck-row ${d ? 'done' : ''}"><input type="checkbox" data-id="${esc(it.id)}"${d ? ' checked' : ''}><span>${esc(it.t)}</span></label>`;
        });
        return `<div class="card"><div class="ck-crumb">Semester ${esc(sl.semester)} \u203a ${esc(sl.nama)} \u203a Checklist</div>
          <button type="button" class="btn btn-outline btn-sm" data-a="back">\u2190 Daftar SL</button>
          <h3 style="margin:12px 0 4px;">${esc(sl.nama)}</h3>
          <div class="ck-sticky" id="ckl-prog">${progHtml(c)}</div>
          <div class="ck-acts">${sl.link ? `<a class="btn btn-outline btn-sm" href="${esc(sl.link)}" target="_blank" rel="noopener">\ud83d\udcc4 Buka berkas SL</a>` : ''}
            <button type="button" class="btn btn-outline btn-sm" data-a="reset">Kosongkan centang</button>
            ${isAdmin() ? '<button type="button" class="btn btn-outline btn-sm" data-a="edit">\u270f\ufe0f Ubah</button><button type="button" class="btn btn-danger btn-sm" data-a="del">Hapus SL</button>' : ''}</div>
          ${st.form ? viewForm() : ''}
          <div id="ckl-rows">${rows || '<p class="ck-muted">Checklist ini belum berisi tindakan.</p>'}</div></div>`;
    }
    const progHtml = c => `${bar(c)}<div class="ck-meta" style="margin-top:6px;"><span>${c.n} dari ${c.total} tindakan dikuasai</span><span>${c.pct}%${c.total && c.n === c.total ? ' \ud83c\udf89' : ''}</span></div>`;

    function render() {
        const root = $('ckl-root'); if (!root) return;
        loadLocal();
        if (!loaded) { root.innerHTML = '<div class="card"><p class="ck-muted">Memuat checklist...</p></div>'; return; }
        const sl = st.sl ? DATA.find(x => x.id === st.sl) : null;
        if (st.sl && !sl) st.sl = null;
        root.innerHTML = sl ? viewSL(sl) : viewList();
    }

    // ---------- aksi admin ----------
    const newId = i => 'sl' + Date.now().toString(36) + (i || 0) + Math.floor(Math.random() * 1296).toString(36);
    async function save() {
        if (!isAdmin()) return;
        const sem = +$('ckl-f-sem').value || 1, nama = $('ckl-f-nama').value.trim(), link = $('ckl-f-link').value.trim(), parsed = a9CklParse($('ckl-f-isi').value);
        try {
            const cur = await fetchData(); let added = [];
            if (st.form === 'add') {
                const bulk = parsed.some(p => p.nama);
                const src = bulk ? parsed.filter(p => p.nama) : [{ nama, items: (parsed[0] || { items: [] }).items }];
                if (!src.length || src.some(p => !p.nama)) { alert('Isi nama Skills Lab dulu.'); return; }
                if (src.some(p => !p.items.length)) { alert('Tiap SL harus punya minimal satu tindakan.'); return; }
                src.forEach((p, i) => {
                    const old = cur.find(x => +x.semester === sem && String(x.nama).toLowerCase() === p.nama.toLowerCase());
                    if (old) { old.items = a9CklItems(p.items); if (link && !bulk) old.link = link; }
                    else { const o = { id: newId(i), semester: sem, nama: p.nama, link: bulk ? '' : link, items: a9CklItems(p.items), ts: Date.now() }; cur.push(o); added.push(o); }
                });
            } else {
                const it = cur.find(x => x.id === st.form);
                if (!it) { alert('SL tidak ditemukan.'); return; }
                if (!nama) { alert('Isi nama Skills Lab dulu.'); return; }
                const items = (parsed[0] || { items: [] }).items;
                if (!items.length) { alert('Isi minimal satu tindakan.'); return; }
                it.semester = sem; it.nama = nama; it.link = link; it.items = a9CklItems(items);
            }
            cur.sort((a, b) => (+a.semester || 1) - (+b.semester || 1) || String(a.nama).localeCompare(String(b.nama), 'id', { numeric: true }));
            await writeData(cur);
            st.sem = sem; st.form = null;
            if (added.length && typeof postUpdate === 'function') {
                try { postUpdate('file', '\u2705 Checklist Skills Lab baru', added.map(a => a.nama).join(', ') + ' (Semester ' + sem + '). Buka menu Praktikum \u203a Checklist untuk berlatih.', { key: 'ckl', until: 14, go: { tab: 'checklist' } }); } catch (e) { }
            }
            alert('Checklist tersimpan.');
        } catch (e) { console.error(e); alert('Gagal menyimpan checklist. Coba lagi sebentar lagi.'); }
        render();
    }
    async function removeSL(id) {
        if (!isAdmin()) return;
        const sl = DATA.find(x => x.id === id); if (!sl || !confirm('Hapus checklist "' + sl.nama + '"?')) return;
        try { const cur = (await fetchData()).filter(x => x.id !== id); await writeData(cur); st.sl = null; st.form = null; }
        catch (e) { console.error(e); alert('Gagal menghapus. Coba lagi.'); }
        render();
    }

    // ---------- interaksi ----------
    const root0 = $('ckl-root');
    root0.addEventListener('click', e => {
        const b = e.target.closest('[data-a]'); if (!b) return;
        const a = b.dataset.a;
        if (a === 'sem') { st.sem = +b.dataset.v; st.form = null; render(); }
        else if (a === 'open') { st.sl = b.dataset.id; st.form = null; render(); window.scrollTo({ top: 0 }); }
        else if (a === 'back') { st.sl = null; st.form = null; render(); }
        else if (a === 'add') { st.form = 'add'; render(); }
        else if (a === 'edit') { st.form = st.sl; render(); }
        else if (a === 'cancel') { st.form = null; render(); }
        else if (a === 'save') save();
        else if (a === 'del') removeSL(st.sl);
        else if (a === 'retry') load(true);
        else if (a === 'reset') {
            const sl = DATA.find(x => x.id === st.sl); if (!sl || !confirm('Kosongkan semua centang di "' + sl.nama + '"?')) return;
            loadLocal(); delete PROG.p[sl.id]; PROG.t = Date.now(); lsSet(pKey(), PROG); pushProgress(); render();
        }
    });
    root0.addEventListener('change', e => {
        const cb = e.target; if (!cb.matches || !cb.matches('#ckl-rows input[type=checkbox]')) return;
        const sl = DATA.find(x => x.id === st.sl); if (!sl) return;
        setDone(sl.id, cb.dataset.id, cb.checked);
        const row = cb.closest('.ck-row'); if (row) row.classList.toggle('done', cb.checked);
        const p = $('ckl-prog'); if (p) p.innerHTML = progHtml(count(sl));
    });

    // buka tab: muat data terbaru
    const prev = window.switchTab;
    window.switchTab = function (t, b) {
        const r = prev ? prev(t, b) : undefined;
        if (t === 'checklist') { st.form = null; if (loaded) { render(); load(true); } else load(); }
        return r;
    };
    // ganti akun: reset tampilan
    const prevLogin = window.finishLogin;
    window.finishLogin = function () { const r = prevLogin ? prevLogin.apply(this, arguments) : undefined; progFor = ''; st.sl = null; st.form = null; return r; };
})();

// ==========================================================================
// BAGIAN 19 - JADWAL HARI INI & BESOK DI BERANDA (TAMPILAN BIASA) + EDITOR JADWAL PER TANGGAL + MENU BARU (HP LEBIH SIMPEL)
//   TEMPEL DI PALING BAWAH script.js (setelah Bagian "CHECKLIST SKILLS LAB"), tanpa menghapus apa pun.
//   1) Ticker: teks berjalan berisi kegiatan HARI INI dan BESOK di bawah menu atas.
//   2) Admin: tambah / ubah / hapus jadwal dengan MEMILIH TANGGAL. Hanya jadwal hari itu yang tampil.
//   3) Menu: Beranda, Kuliah, Laboratorium, Skills, Tutorial, Latihan, Bantuan, OSCE.
//      Di HP: bilah bawah hanya 5 tombol (Beranda, Kuliah, Latihan, OSCE, Lainnya).
//   Memakai fungsi yang sudah ada: a9ParseTgl, a9TglStr, saveCategoryData, postUpdate, tglIndo.
// ==========================================================================
(function () {
    'use strict';
    const $ = id => document.getElementById(id);
    const esc = x => String(x == null ? '' : x).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
    const isAdmin = () => !!currentUser && currentUser.role === 'admin';
    const sod = d => new Date(d.getFullYear(), d.getMonth(), d.getDate());
    const isoOf = d => d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
    const fromIso = s => { const m = String(s || '').match(/^(\d{4})-(\d{2})-(\d{2})$/); return m ? new Date(+m[1], +m[2] - 1, +m[3]) : null; };
    const startMin = x => { const m = String(x.jam || '').match(/(\d{1,2})[.:](\d{2})/); return m ? +m[1] * 60 + +m[2] : 99999; };
    const clone = o => JSON.parse(JSON.stringify(o));
    const dayLabel = d => d.toLocaleDateString('id-ID', { weekday: 'long', day: 'numeric', month: 'short' });

    // ======================================================================
    // CSS
    // ======================================================================
    const css = document.createElement('style');
    css.id = 'a9-b19';
    css.textContent = `
/* ---------- Jadwal hari ini & besok (tampilan biasa, tanpa teks berjalan) ---------- */
#jb-ticker { display: none; position: relative; margin: 0 0 18px; background: var(--bg-card); border: 1px solid var(--border-color); border-radius: 14px; color: var(--text-main); font-size: 14px; overflow: hidden; }
#jb-ticker.on { display: block; }
body.cbt-locked #jb-ticker { display: none !important; }
.jb-head { display: flex; align-items: center; justify-content: space-between; gap: 8px; padding: 10px 14px; background: var(--primary); color: var(--on-primary, #fff); font-weight: 800; }
.jb-hbtns { display: flex; align-items: center; gap: 6px; }
.jb-open { border: 0; background: rgba(255, 255, 255, .2); color: inherit; border-radius: 999px; padding: 5px 12px; font: inherit; font-size: 12.5px; font-weight: 700; cursor: pointer; min-height: 0; }
.jb-body { padding: 4px 14px 10px; }
.jb-day { padding: 10px 0; border-top: 1px solid var(--border-color); }
.jb-day:first-child { border-top: 0; }
.jb-list { list-style: none; margin: 8px 0 0; padding: 0; display: grid; gap: 6px; }
.jb-tag { font-weight: 800; border-radius: 999px; padding: 2px 10px; background: var(--primary); color: var(--on-primary, #fff); font-size: 12.5px; display: inline-block; }
.jb-tag.b { background: transparent; color: var(--primary-text, var(--primary)); box-shadow: inset 0 0 0 1px var(--primary-bd, var(--primary)); }
.jb-it b { font-variant-numeric: tabular-nums; }
.jb-it.hot { color: var(--danger); font-weight: 700; }
.jb-it.now { font-weight: 800; }
.jb-it.end { opacity: .55; text-decoration: line-through; }
.jb-it.none { color: var(--text-muted); font-style: italic; margin-top: 6px; }
.jb-it em { color: var(--warning); font-style: normal; font-weight: 600; }
.jb-x { flex: none; border: 0; background: transparent; color: inherit; cursor: pointer; padding: 0 6px; font-size: 15px; min-height: 0; }
.jb-row { display: flex; justify-content: space-between; align-items: center; gap: 10px; }
.jb-sm { color: var(--text-muted); }
.jb-pill { flex: none; border-radius: 999px; padding: 2px 10px; font-size: 12px; font-weight: 700; background: var(--primary-light); color: var(--primary-text, var(--primary)); white-space: nowrap; }
.jb-pill.late, .jb-pill.today, .jb-pill.lv5 { background: #ef4444; color: #fff; }
.jb-pill.soon, .jb-pill.lv3 { background: #f59e0b; color: #fff; }
.jb-pill.lv4 { background: #f97316; color: #fff; }
@media (max-width: 768px) { #jb-ticker { font-size: 13px; } .jb-row { align-items: flex-start; } }

/* ---------- Editor jadwal per tanggal ---------- */
.jde2-pick { display: flex; gap: 8px; flex-wrap: wrap; align-items: center; margin: 10px 0 6px; }
.jde2-pick .modern-input { margin: 0; flex: 1 1 160px; max-width: 220px; }
.jde2-info { font-size: 14px; margin: 6px 0 12px; font-weight: 600; }
.jde2-info.new { color: var(--warning); }
.jde2-ses { display: grid; grid-template-columns: 150px 1fr auto; gap: 8px; margin-bottom: 8px; }
.jde2-ses .modern-input { margin: 0; }
.jde2-acts { display: flex; gap: 8px; flex-wrap: wrap; margin-top: 12px; }
@media (max-width: 768px) { .jde2-ses { grid-template-columns: 1fr auto; } .jde2-ses input:first-child { grid-column: 1 / -1; } .jde2-pick .modern-input { max-width: none; } }
#jde { display: none !important; }   /* editor lama (semua hari sekaligus) diganti editor per tanggal */

/* ---------- Menu baru ---------- */
#sn-main .nav-pill { position: relative; display: inline-flex; align-items: center; gap: 6px; }
#sn-main .mx-moreb { display: none !important; }
#sn-main .mx-i { line-height: 1; }
#sn-main .live-dot { margin-left: 4px; }
#mx-sheet { position: fixed; inset: 0; z-index: 1200; display: none; background: rgba(10, 14, 22, .5); }
#mx-sheet.open { display: block; }
#mx-sheet .mx-pan { position: absolute; left: 0; right: 0; bottom: 0; background: var(--bg-card); color: var(--text-main); border-radius: 22px 22px 0 0; padding: 16px 16px calc(22px + env(safe-area-inset-bottom)); max-height: 82vh; overflow: auto; box-shadow: 0 -14px 40px rgba(0, 0, 0, .3); }
.mx-hd { display: flex; justify-content: space-between; align-items: center; margin-bottom: 8px; font-size: 17px; }
.mx-close { border: 1px solid var(--border-color); background: var(--bg-card); color: var(--text-main); border-radius: 50%; width: 38px; height: 38px; font-size: 15px; cursor: pointer; padding: 0; }
.mx-grp { padding: 12px 0; border-top: 1px solid var(--border-color); }
.mx-gt { font-weight: 700; margin-bottom: 8px; font-size: 15px; display: flex; align-items: center; gap: 6px; }
.mx-btns { display: flex; gap: 8px; flex-wrap: wrap; }
.mx-b { flex: 1 1 130px; min-height: 48px; border: 1px solid var(--border-color); background: var(--bg-base); color: var(--text-main); border-radius: 14px; font: inherit; font-size: 15px; font-weight: 600; cursor: pointer; padding: 8px 14px; }
.mx-b.on { background: var(--primary-light); color: var(--primary-text, var(--primary)); border-color: var(--primary-bd, var(--primary)); }
@media (max-width: 768px) {
  #sn-main { justify-content: space-around !important; gap: 0 !important; overflow: visible !important; }
  #sn-main .mx-more { display: none !important; }
  #sn-main .mx-moreb { display: inline-flex !important; }
  #sn-main .nav-pill { flex: 1 1 0 !important; min-width: 0 !important; flex-direction: column !important; justify-content: center !important; gap: 3px !important; min-height: 58px !important; padding: 6px 2px !important; }
  #sn-main .mx-i { font-size: 22px; }
  #sn-main .mx-l { font-size: 12px !important; font-weight: 700; white-space: nowrap; }
  #sn-main .sn-badge { position: absolute; top: 2px; left: calc(50% + 6px); margin: 0; }
  #sn-sub { padding: 6px !important; }
  #sn-sub .sn-chip { font-size: 14px !important; padding: 10px 16px !important; min-height: 42px; }
}
`;
    document.head.appendChild(css);

    // ======================================================================
    // 1) TICKER JADWAL HARI INI & BESOK
    // ======================================================================
    const tk = document.createElement('div');
    tk.id = 'jb-ticker'; tk.setAttribute('role', 'region'); tk.setAttribute('aria-label', 'Jadwal hari ini dan besok');
    tk.innerHTML = '<div class="jb-head"><span>\ud83d\udcc5 Jadwal &amp; Pengingat</span><span class="jb-hbtns"><button type="button" class="jb-open" id="jb-view">Buka jadwal</button><button type="button" class="jb-x" id="jb-x" aria-label="Tutup jadwal">\u2715</button></span></div><div class="jb-body" id="jb-track"></div>';
    const navEl = document.querySelector('.simple-nav');
    if (navEl) navEl.after(tk); else document.body.prepend(tk);

    let tkSig = '';
    const HOT = /\bUB\b|ujian|responsi|osce|kuis|quiz|praktikum/i;
    const dismissed = () => { try { return sessionStorage.getItem('a9_jb_off') === '1'; } catch (e) { return false; } };

    function itemsOf(J, d) {
        const e = J.find(x => x.d.getTime() === d.getTime());
        if (!e) return null;
        return e.j.sesi.filter(s => s && s.kegiatan && String(s.kegiatan).trim() !== '-');
    }
    function itemHtml(s, isToday, nowMin) {
        let cls = '';
        if (HOT.test(s.kegiatan)) cls += ' hot';
        let pre = '';
        if (isToday) {
            const m = String(s.jam || '').match(/(\d{1,2})[.:](\d{2})\s*[-\u2013]\s*(\d{1,2})[.:](\d{2})/);
            if (m) {
                const a = +m[1] * 60 + +m[2], b = +m[3] * 60 + +m[4];
                if (nowMin >= b) cls += ' end'; else if (nowMin >= a) { cls += ' now'; pre = '\u25b6 '; }
            }
        }
        return `<span class="jb-it${cls}">${pre}${s.jam ? '<b>' + esc(s.jam) + '</b> ' : ''}${esc(s.kegiatan)}${s.pindahDari ? ' <em>(jadwal berubah)</em>' : ''}</span>`;
    }
    // Kegiatan hari ini yang jamnya sudah lewat DISEMBUNYIKAN (bukan dicoret) supaya Beranda tidak penuh.
    const endMin = s => { const m = String(s.jam || '').match(/(\d{1,2})[.:](\d{2})\s*[-\u2013]\s*(\d{1,2})[.:](\d{2})/); return m ? +m[3] * 60 + +m[4] : null; };
    function segHtml(label, d, items, isToday, nowMin) {
        let done = 0, allDone = false;
        if (isToday && items && items.length) {
            const live = items.filter(s => { const e = endMin(s); return e === null || nowMin < e; });
            done = items.length - live.length; allDone = !live.length; items = live;
        }
        const body = items === null ? '<div class="jb-it none">jadwal belum diisi</div>'
            : allDone ? '<div class="jb-it none">\u2714 Semua kegiatan hari ini sudah selesai</div>'
                : !items.length ? '<div class="jb-it none">tidak ada kegiatan</div>'
                    : '<ul class="jb-list">' + items.map(s => '<li>' + itemHtml(s, isToday, nowMin) + '</li>').join('') + '</ul>' + (done ? '<div class="jb-it none">\u2714 ' + done + ' kegiatan sudah selesai</div>' : '');
        return `<div class="jb-day"><span class="jb-tag${isToday ? '' : ' b'}">${label} \u00b7 ${esc(dayLabel(d))}</span>${body}</div>`;
    }
    // ---- Gabungan: Pengingat (deadline tugas + kegiatan penting) ikut tampil di kartu ini ----
    const RANKS = [
        [/\bUB\b|ujian\s*blok/i, 5, 'UB'],
        [/responsi/i, 4, 'Responsi'],
        [/osce|ujian|praktikum|skills?\s*lab|\blab(oratorium)?\b|kuis|quiz|\btes\b/i, 3, 'Praktikum / Ujian']
    ];
    const rankOf = txt => { for (const [re, sc, lb] of RANKS) if (re.test(txt)) return { sc, lb }; return null; };
    const pillDays = n => n < 0 ? ['Terlewat', 'late'] : n === 0 ? ['Hari ini', 'today'] : n === 1 ? ['Besok', 'soon'] : [n + ' hari lagi', ''];

    function tugasHtml(today) {
        const list = (dbData.tugas || []).map(t => {
            const m = String(t.deadline || '').match(/^\d{4}-\d{2}-\d{2}/); if (!m) return null;
            return { nama: t.nama, days: Math.round((new Date(m[0] + 'T00:00:00') - today) / 86400000) };
        }).filter(t => t && t.days >= -1 && t.days <= 3).sort((a, b) => a.days - b.days).slice(0, 5);   // terlewat > 1 hari tidak ditampilkan lagi
        const body = list.length
            ? '<ul class="jb-list">' + list.map(t => { const [lb, cl] = pillDays(t.days); return `<li class="jb-row"><span>${esc(t.nama)}</span><span class="jb-pill ${cl}">${lb}</span></li>`; }).join('') + '</ul>'
            : '<div class="jb-it none">Tidak ada tugas yang mepet \ud83c\udf89</div>';
        return `<div class="jb-day"><span class="jb-tag b">\u23f0 Deadline tugas</span>${body}</div>`;
    }
    function pentingHtml(J, today) {
        const out = [];
        for (let o = 2; o <= 7; o++) {
            const d = new Date(today.getFullYear(), today.getMonth(), today.getDate() + o), it = itemsOf(J, d);
            if (!it) continue;
            it.forEach(s => { const r = rankOf(String(s.kegiatan)); if (r) out.push({ o, d, s, r }); });
        }
        out.sort((a, b) => a.o - b.o || b.r.sc - a.r.sc);
        const body = out.length
            ? '<ul class="jb-list">' + out.slice(0, 6).map(x => `<li class="jb-row"><span>${esc(x.s.kegiatan)}<br><small class="jb-sm">${esc(dayLabel(x.d))}${x.s.jam ? ' \u00b7 ' + esc(x.s.jam) : ''}</small></span><span class="jb-pill lv${x.r.sc}">${esc(x.r.lb)} \u00b7 ${x.o} hari</span></li>`).join('') + '</ul>'
            : '<div class="jb-it none">Belum ada kegiatan penting dalam 7 hari ke depan.</div>';
        return `<div class="jb-day"><span class="jb-tag b">\u2b50 Kegiatan penting (7 hari ke depan)</span>${body}</div>`;
    }

    function updateTicker() {
        const g = $('greeting'); if (g && g.nextElementSibling !== tk) g.after(tk);   // letaknya tepat di bawah sapaan
        const J = (dbData.jadwalCustom || []).filter(j => j && Array.isArray(j.sesi)).map(j => ({ j, d: a9ParseTgl(j.tgl) })).filter(x => x.d);
        const show = !!currentUser && !dismissed();
        tk.classList.toggle('on', show);
        if (!show) { tkSig = ''; return; }
        const now = new Date(), today = sod(now), tmr = new Date(today.getFullYear(), today.getMonth(), today.getDate() + 1);
        const nowMin = now.getHours() * 60 + now.getMinutes();
        const html = segHtml('Hari ini', today, itemsOf(J, today), true, nowMin) + segHtml('Besok', tmr, itemsOf(J, tmr), false, nowMin) + tugasHtml(today) + pentingHtml(J, today);
        if (html === tkSig) return;
        tkSig = html;
        $('jb-track').innerHTML = html;
    }
    $('jb-view').addEventListener('click', () => { if (typeof window.switchTab === 'function') window.switchTab('jadwal', null); });
    $('jb-x').addEventListener('click', () => { try { sessionStorage.setItem('a9_jb_off', '1'); } catch (e) { } tk.classList.remove('on'); });
    setInterval(updateTicker, 60 * 1000);   // penanda "sedang berlangsung" dan pergantian hari ikut diperbarui

    // ======================================================================
    // 2) EDITOR JADWAL PER TANGGAL (admin)
    // ======================================================================
    const box = document.createElement('details');
    box.id = 'jde2'; box.className = 'admin-form-box'; box.style.cssText = 'display:none;margin-top:20px;';
    box.innerHTML = `<summary>\u270f\ufe0f Admin: tambah / ubah jadwal (pilih tanggal)</summary>
      <p class="hint">Pilih tanggal, lalu hanya jadwal hari itu yang tampil. Tidak perlu menggulir seluruh jadwal.</p>
      <div class="jde2-pick">
        <button type="button" class="btn btn-outline btn-sm" data-j2="prev" aria-label="Hari sebelumnya">\u25c0</button>
        <input type="date" id="jde2-date" class="modern-input" aria-label="Pilih tanggal">
        <button type="button" class="btn btn-outline btn-sm" data-j2="next" aria-label="Hari berikutnya">\u25b6</button>
        <button type="button" class="btn btn-outline btn-sm" data-j2="today">Hari ini</button>
        <button type="button" class="btn btn-outline btn-sm" data-j2="tmr">Besok</button>
      </div>
      <div class="jde2-info" id="jde2-info"></div>
      <div id="jde2-ses"></div>
      <div class="jde2-acts">
        <button type="button" class="btn btn-outline btn-sm" data-j2="addses">+ Tambah sesi</button>
        <button type="button" class="btn btn-primary" data-j2="save">\ud83d\udcbe Simpan jadwal tanggal ini</button>
        <button type="button" class="btn btn-danger btn-sm" data-j2="delday" id="jde2-del">Hapus jadwal tanggal ini</button>
      </div>`;
    const jdView = $('jd-view');
    if (jdView) jdView.after(box);

    const ed = { iso: '', sesi: [], had: false, dirty: false };
    const findDay = (list, d) => (list || []).findIndex(j => { const x = j && a9ParseTgl(j.tgl); return x && x.getTime() === d.getTime(); });

    function paintInfo() {
        const d = fromIso(ed.iso), el = $('jde2-info');
        if (!d) { el.textContent = ''; el.className = 'jde2-info'; return; }
        el.className = 'jde2-info' + (ed.had ? '' : ' new');
        el.textContent = dayLabel(d) + (d.getFullYear() !== new Date().getFullYear() ? ' ' + d.getFullYear() : '') + (ed.had ? ' \u00b7 sudah ada jadwal, kamu sedang mengubahnya' : ' \u00b7 belum ada jadwal, isi lalu simpan untuk menambahkan');
        $('jde2-del').style.display = ed.had ? '' : 'none';
    }
    function paintSes() {
        $('jde2-ses').innerHTML = ed.sesi.map((s, i) => `<div class="jde2-ses">
          <input class="modern-input" data-i="${i}" data-f="jam" value="${esc(s.jam)}" placeholder="07.50-09.30" aria-label="Jam sesi ${i + 1}">
          <input class="modern-input" data-i="${i}" data-f="kegiatan" value="${esc(s.kegiatan)}" placeholder="Kegiatan / dosen" aria-label="Kegiatan sesi ${i + 1}">
          <button type="button" class="btn btn-outline btn-sm" data-j2="delses" data-i="${i}" aria-label="Hapus sesi ${i + 1}">\u2715</button></div>`).join('');
    }
    function loadDay(iso) {
        const d = fromIso(iso); if (!d) return;
        const i = findDay(dbData.jadwalCustom, d);
        ed.iso = iso; ed.had = i >= 0; ed.dirty = false;
        ed.sesi = i >= 0 ? clone(dbData.jadwalCustom[i].sesi) : [{ jam: '', kegiatan: '' }];
        if (!ed.sesi.length) ed.sesi.push({ jam: '', kegiatan: '' });
        $('jde2-date').value = iso;
        paintInfo(); paintSes();
    }
    function gotoDay(iso) {
        if (ed.dirty && ed.iso !== iso && !confirm('Perubahan di tanggal ini belum disimpan. Pindah tanggal dan buang perubahan?')) { $('jde2-date').value = ed.iso; return; }
        loadDay(iso);
    }
    const shift = n => { const d = fromIso(ed.iso) || sod(new Date()); return isoOf(new Date(d.getFullYear(), d.getMonth(), d.getDate() + n)); };

    async function commit(list, okMsg, postFn) {
        const before = dbData.jadwalCustom;
        dbData.jadwalCustom = list;
        if (!(await saveCategoryData('jadwal'))) { dbData.jadwalCustom = before; renderAll(); return false; }
        alert(okMsg);
        try { postFn && postFn(); } catch (e) { }
        return true;
    }
    async function saveDay() {
        const d = fromIso(ed.iso); if (!d) { alert('Pilih tanggal dulu.'); return; }
        const sesi = ed.sesi.map(s => Object.assign({}, s, { jam: String(s.jam || '').trim(), kegiatan: String(s.kegiatan || '').trim() })).filter(s => s.jam || s.kegiatan);
        if (!sesi.length) { alert('Belum ada sesi yang diisi. Untuk menghapus seluruh jadwal tanggal ini, pakai tombol Hapus jadwal tanggal ini.'); return; }
        if (sesi.some(s => !s.kegiatan)) { alert('Ada sesi yang kegiatannya masih kosong. Isi atau hapus barisnya.'); return; }
        if (d < sod(new Date()) && !confirm('Tanggal ini sudah lewat, jadwalnya akan terhapus otomatis oleh sistem. Tetap simpan?')) return;
        sesi.sort((a, b) => startMin(a) - startMin(b));
        const list = clone(dbData.jadwalCustom || []), i = findDay(list, d), baru = i < 0;
        if (baru) list.push({ tgl: a9TglStr(d), sesi }); else list[i].sesi = sesi;
        list.sort((a, b) => { const x = a9ParseTgl(a.tgl), y = a9ParseTgl(b.tgl); return x && y ? x - y : 0; });
        const iso = ed.iso;
        const ok = await commit(list, 'Jadwal ' + dayLabel(d) + (baru ? ' ditambahkan.' : ' diperbarui.'), () =>
            postUpdate('jadwal', '\ud83d\uddd3\ufe0f Jadwal diperbarui', 'Jadwal ' + tglIndo(iso) + (baru ? ' ditambahkan.' : ' diubah.') + ' Cek menu Kuliah \u203a Jadwal.', { key: 'jadwal-edit', merge: n => n + ' perubahan jadwal. Cek menu Kuliah \u203a Jadwal.', until: iso }));
        if (ok) loadDay(iso);
    }
    async function delDay() {
        const d = fromIso(ed.iso); if (!d) return;
        if (!confirm('Hapus seluruh jadwal ' + dayLabel(d) + '? Tindakan ini tidak bisa dibatalkan.')) return;
        const list = clone(dbData.jadwalCustom || []), i = findDay(list, d);
        if (i < 0) { loadDay(ed.iso); return; }
        list.splice(i, 1);
        const iso = ed.iso;
        if (await commit(list, 'Jadwal ' + dayLabel(d) + ' dihapus.')) loadDay(iso);
    }

    box.addEventListener('toggle', () => { if (box.open) loadDay(ed.iso || isoOf(new Date())); });
    $('jde2-date').addEventListener('change', e => { if (e.target.value) gotoDay(e.target.value); else e.target.value = ed.iso; });
    box.addEventListener('input', e => {
        const t = e.target, i = t.dataset.i; if (i === undefined || !t.dataset.f || !ed.sesi[+i]) return;
        ed.sesi[+i][t.dataset.f] = t.value; ed.dirty = true;
    });
    box.addEventListener('click', e => {
        const b = e.target.closest('[data-j2]'); if (!b) return;
        const a = b.dataset.j2;
        if (a === 'prev') gotoDay(shift(-1));
        else if (a === 'next') gotoDay(shift(1));
        else if (a === 'today') gotoDay(isoOf(new Date()));
        else if (a === 'tmr') { const t = new Date(); gotoDay(isoOf(new Date(t.getFullYear(), t.getMonth(), t.getDate() + 1))); }
        else if (a === 'addses') { ed.sesi.push({ jam: '', kegiatan: '' }); ed.dirty = true; paintSes(); const l = $('jde2-ses').querySelectorAll('input[data-f="jam"]'); if (l.length) l[l.length - 1].focus(); }
        else if (a === 'delses') { ed.sesi.splice(+b.dataset.i, 1); if (!ed.sesi.length) ed.sesi.push({ jam: '', kegiatan: '' }); ed.dirty = true; paintSes(); }
        else if (a === 'save') saveDay();
        else if (a === 'delday') delDay();
    });

    // ======================================================================
    // 3) MENU BARU
    //   Beranda | Kuliah | Laboratorium (Lab) | Skills (Checklist, Skills Lab) | Tutorial | Latihan | Bantuan | OSCE
    //   Di HP bilah bawah hanya 5 tombol; Laboratorium, Skills, Tutorial, Bantuan masuk ke lembar "Lainnya".
    // ======================================================================
    const NG = [
        { id: 'home', ico: '\ud83c\udfe0', label: 'Beranda', tabs: () => [['home', 'Beranda']] },
        { id: 'kuliah', ico: '\ud83d\udcc5', label: 'Kuliah', tabs: () => [['jadwal', 'Jadwal'], ['tugas', 'Tugas'], ['materi', 'Materi'], ['alat', 'Alat Belajar']] },
        { id: 'lab', ico: '\ud83d\udd2c', label: 'Laboratorium', more: 1, tabs: () => [['lab', 'Lab']] },
        { id: 'skills', ico: '\ud83d\udc89', label: 'Skills', more: 1, tabs: () => [['checklist', 'Checklist'], ['skills', 'Skills Lab']] },
        { id: 'tutorial', ico: '\ud83d\udc65', label: 'Tutorial', more: 1, tabs: () => [['tutorial', 'Tutorial']] },
        { id: 'latihan', ico: '\u270d\ufe0f', label: 'Latihan', tabs: () => [['latihan', 'Pilihan'], ['soal', 'Soal Latihan'], ['cbt', 'CBT'], isAdmin() ? ['progres-admin', 'Progres Mahasiswa'] : ['progres', 'Progres Saya'], ['game', 'Game Santai']].concat(isAdmin() ? [['kelola-soal', 'Kelola Soal']] : []) },
        { id: 'bantuan', ico: '\ud83d\udcac', label: 'Bantuan', more: 1, tabs: () => [['panduan', 'Panduan'], isAdmin() ? ['laporan-admin', 'Laporan Masuk'] : ['lapor', 'Lapor Masalah']] }
    ];
    const main = $('sn-main'), sub = $('sn-sub');

    function curTabId() {
        const el = Array.from(document.querySelectorAll('.tab-content')).find(e => getComputedStyle(e).display !== 'none');
        return el && el.id ? el.id.replace(/^tab-/, '') : 'home';
    }
    function readBadge() {
        const b = main.querySelector('[data-g="bantuan"] .sn-badge, [data-mg="bantuan"] .sn-badge');
        return b ? (parseInt(b.textContent, 10) || 0) : 0;
    }
    function renderNav() {
        const badge = readBadge(), tab = curTabId();
        const g = NG.find(x => x.tabs().some(t => t[0] === tab));
        const bd = n => n ? `<span class="sn-badge">${n}</span>` : '';
        main.innerHTML = NG.map(x => `<button type="button" class="nav-pill${x.more ? ' mx-more' : ''}${x === g ? ' active' : ''}" data-mg="${x.id}"><span class="mx-i">${x.ico}</span><span class="mx-l">${x.label}</span>${x.id === 'bantuan' ? bd(badge) : ''}</button>`).join('') +
            `<button type="button" class="nav-pill${tab === 'osce' ? ' active' : ''}" id="sn-osce"><span class="mx-i">\ud83e\ude7a</span><span class="mx-l">OSCE</span></button>` +
            `<button type="button" class="nav-pill mx-moreb${g && g.more ? ' active' : ''}" data-mx="more"><span class="mx-i">\u2630</span><span class="mx-l">Lainnya</span>${bd(badge)}</button>`;
        const ts = g ? g.tabs() : [];
        sub.style.display = ts.length > 1 ? 'flex' : 'none';
        sub.innerHTML = ts.length > 1 ? ts.map(t => `<button type="button" class="sn-chip${t[0] === tab ? ' active' : ''}" data-t="${t[0]}">${t[1]}${t[0] === 'laporan-admin' ? bd(badge) : ''}</button>`).join('') : '';
    }
    // tombol OSCE dibuat/diubah oleh bagian OSCE: bentuk ulang supaya ikon dan teks tersusun sama dengan tombol lain
    function fixOsce() {
        const b = $('sn-osce');
        if (!b || b.querySelector('.mx-l')) return;
        const live = !!b.querySelector('.live-dot');
        b.innerHTML = '<span class="mx-i">\ud83e\ude7a</span><span class="mx-l">OSCE' + (live ? '<span class="live-dot"></span>' : '') + '</span>';
    }
    function sync() { if (!main.querySelector('[data-mg]')) renderNav(); fixOsce(); }
    const obs = new MutationObserver(sync);
    obs.observe(main, { childList: true, subtree: true });
    obs.observe(sub, { childList: true });

    main.addEventListener('click', e => {
        if (e.target.closest('[data-mx]')) { openSheet(); return; }
        const b = e.target.closest('[data-mg]'); if (!b) return;
        const g = NG.find(x => x.id === b.dataset.mg); if (!g) return;
        const ts = g.tabs(), go = (g.id === 'bantuan' && readBadge() && ts[1]) ? ts[1][0] : ts[0][0];
        window.switchTab(go, null);
    });

    // lembar "Lainnya" (HP)
    const sheet = document.createElement('div');
    sheet.id = 'mx-sheet';
    document.body.appendChild(sheet);
    function closeSheet() { sheet.classList.remove('open'); }
    function openSheet() {
        const badge = readBadge(), tab = curTabId();
        sheet.innerHTML = `<div class="mx-pan" role="dialog" aria-modal="true" aria-label="Menu lainnya"><div class="mx-hd"><b>Menu lainnya</b><button type="button" class="mx-close" data-mxc aria-label="Tutup">\u2715</button></div>` +
            NG.filter(x => x.more).map(x => `<div class="mx-grp"><div class="mx-gt">${x.ico} ${x.label}${x.id === 'bantuan' && badge ? `<span class="sn-badge">${badge}</span>` : ''}</div><div class="mx-btns">${x.tabs().map(t => `<button type="button" class="mx-b${t[0] === tab ? ' on' : ''}" data-go="${t[0]}">${t[1]}</button>`).join('')}</div></div>`).join('') + '</div>';
        sheet.classList.add('open');
    }
    sheet.addEventListener('click', e => {
        if (e.target === sheet || e.target.closest('[data-mxc]')) { closeSheet(); return; }
        const b = e.target.closest('[data-go]'); if (!b) return;
        closeSheet(); window.switchTab(b.dataset.go, null);
    });
    document.addEventListener('keydown', e => { if (e.key === 'Escape' && sheet.classList.contains('open')) closeSheet(); });
    window.addEventListener('resize', () => { if (window.innerWidth > 768) closeSheet(); });

    // teks Panduan ikut menyesuaikan nama menu baru
    function fixGuide() {
        try {
            document.querySelectorAll('#tab-panduan p').forEach(p => {
                if (p.innerHTML.indexOf('Beranda, Kuliah, Praktikum, Latihan, Bantuan') >= 0)
                    p.innerHTML = p.innerHTML.replace('<strong>Beranda, Kuliah, Praktikum, Latihan, Bantuan</strong>', '<strong>Beranda, Kuliah, Laboratorium, Skills, Tutorial, Latihan, Bantuan, OSCE</strong> (di HP: tombol <strong>Lainnya</strong> membuka Laboratorium, Skills, Tutorial, dan Bantuan)');
            });
            document.querySelectorAll('#tab-panduan details').forEach(d => {
                const s = d.querySelector('summary');
                if (s && /^4\. Lab, Skills Lab, dan Tutorial/.test(s.textContent)) {
                    s.textContent = '4. Lab, Skills, dan Tutorial';
                    const p = d.querySelector('p');
                    if (p) p.innerHTML = 'Menu <strong>Laboratorium</strong> berisi Lab. Menu <strong>Skills</strong> berisi Checklist dan Skills Lab. Menu <strong>Tutorial</strong> berisi Seven Jump. Klik <strong>Buka Berkas</strong> untuk melihat modul.';
                }
            });
        } catch (e) { }
    }
    fixGuide();

    // ======================================================================
    // Pemasangan
    // ======================================================================
    const prevRender = window.renderAll;
    window.renderAll = function () {
        prevRender();
        try { updateTicker(); box.style.display = isAdmin() ? 'block' : 'none'; } catch (e) { console.error(e); }
    };
    const prevSwitch = window.switchTab;
    window.switchTab = function () { const r = prevSwitch.apply(this, arguments); try { updateTicker(); } catch (e) { } return r; };
    renderNav(); fixOsce(); updateTicker();
})();

// ==========================================================================
// BAGIAN 20 - PAKET SOAL (pilih paket sebelum mengerjakan Soal Isian / CBT)
//   Paket diambil dari field "paket" pada tiap soal. Kalau kosong dipakai "blok", "category", "topic",
//   dan kalau semuanya kosong masuk paket "Umum". Opsi "Semua soal" selalu ada.
// ==========================================================================
(function () {
    'use strict';
    const $ = id => document.getElementById(id);
    const esc = x => String(x == null ? '' : x).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
    const ALL = '__all__';
    const labelOf = q => String((q && (q.paket || q.blok || q.category || q.topic)) || 'Umum').trim() || 'Umum';
    const nice = s => s.charAt(0).toUpperCase() + s.slice(1);
    const sel = { isian: ALL, cbt: ALL };
    let quizKey = ALL;

    function groups(list) {
        const m = {};
        (list || []).forEach(q => { const k = labelOf(q); m[k] = (m[k] || 0) + 1; });
        return Object.keys(m).sort((a, b) => a.localeCompare(b, 'id', { numeric: true })).map(k => ({ k, n: m[k] }));
    }
    const pick = (list, key) => (!key || key === ALL) ? (list || []) : (list || []).filter(q => labelOf(q) === key);

    const st = document.createElement('style');
    st.textContent = `
    .pk-wrap { margin: 14px 0; padding: 14px; border: 1px solid var(--border-color); border-radius: 14px; background: var(--bg-base); }
    .pk-wrap label { display: block; font-weight: 700; margin-bottom: 8px; }
    .pk-wrap select { width: 100%; margin: 0; }
    .pk-info { margin-top: 8px; font-size: 13px; color: var(--text-muted); }`;
    document.head.appendChild(st);

    function build(cardId, wrapId, selId, list, kind, extra) {
        const card = $(cardId); if (!card) return;
        let wrap = $(wrapId);
        if (!wrap) {
            wrap = document.createElement('div'); wrap.id = wrapId; wrap.className = 'pk-wrap';
            let anchor = card.querySelector('button');
            while (anchor && anchor.parentElement !== card) anchor = anchor.parentElement;
            if (anchor) card.insertBefore(wrap, anchor); else card.appendChild(wrap);
            wrap.addEventListener('change', e => {
                if (e.target.id !== selId) return;
                sel[kind] = e.target.value; wrap.dataset.sig = ''; paint();
            });
        }
        const g = groups(list);
        if (sel[kind] !== ALL && !g.some(x => x.k === sel[kind])) sel[kind] = ALL;
        const sig = kind + '|' + sel[kind] + '|' + g.map(x => x.k + ':' + x.n).join(',');
        if (wrap.dataset.sig === sig) return;
        wrap.dataset.sig = sig;
        const n = pick(list, sel[kind]).length;
        const shown = kind === 'cbt' ? Math.min(n, 100) : n;
        wrap.innerHTML = `<label for="${selId}">\ud83d\udcda Pilih paket soal</label>
            <select id="${selId}" class="modern-input">
              <option value="${ALL}"${sel[kind] === ALL ? ' selected' : ''}>Semua soal (${(list || []).length})</option>
              ${g.map(x => `<option value="${esc(x.k)}"${sel[kind] === x.k ? ' selected' : ''}>${esc(nice(x.k))} (${x.n} soal)</option>`).join('')}
            </select>
            <div class="pk-info">${shown} soal akan dikerjakan${extra || ''}.</div>`;
    }

    // tombol "Pilih paket lain" di hasil Soal Isian
    function addBack() {
        const rc = $('quiz-result-card'); if (!rc || $('pk-back-isian')) return;
        const b = document.createElement('button');
        b.type = 'button'; b.id = 'pk-back-isian'; b.className = 'btn btn-outline'; b.style.marginTop = '10px';
        b.textContent = '\u21a9 Pilih paket lain';
        b.addEventListener('click', () => {
            const sc = $('quiz-start-card'), ac = $('quiz-active-area');
            if (sc) sc.style.display = 'block'; if (ac) ac.style.display = 'none'; rc.style.display = 'none';
            window.scrollTo({ top: 0 });
        });
        rc.appendChild(b);
    }

    function paint() {
        build('quiz-start-card', 'pk-wrap-isian', 'pk-sel-isian', dbData.soal, 'isian', '');
        // pemilihan kategori + jumlah soal CBT sekarang ada di Bagian 20B
        addBack();
    }

    // --- Soal Isian: filter dipakai sementara selama fungsi asli berjalan, lalu data asli dikembalikan ---
    function withSoal(fn, ctx, args) {
        const full = dbData.soal, f = pick(full, quizKey);
        if (!f.length) { alert('Paket ini belum berisi soal.'); return; }
        dbData.soal = f;
        try { return fn.apply(ctx, args); } finally { dbData.soal = full; }
    }
    const origStart = window.startQuiz, origSubmit = window.submitQuiz;
    window.startQuiz = function () {
        const sc = $('quiz-start-card');
        if (sc && sc.style.display !== 'none') quizKey = sel.isian;   // "Ulangi" memakai paket yang sama
        return withSoal(origStart, this, arguments);
    };
    window.submitQuiz = function () { return withSoal(origSubmit, this, arguments); };

    // --- CBT: dipindah ke Bagian 20B (kategori + jumlah soal pilihan mahasiswa) ---

    const prevRender = window.renderAll;
    window.renderAll = function () { const r = prevRender.apply(this, arguments); try { paint(); } catch (e) { console.error(e); } return r; };
    paint();
})();

// ==========================================================================
// BAGIAN 20B - SIMULASI CBT: MAHASISWA MEMILIH KATEGORI + JUMLAH SOAL
//   Soal CBT hanya berasal dari kategori CBT buatan admin di Latihan > Kelola Soal > Soal CBT
//   (tabel portal_db, key "paket:cbt~<nama>", jenis "cbt"). Bank CBT lama (key "cbt_soal") tidak dipakai lagi.
//   Mahasiswa memilih satu atau beberapa kategori (kosong = semua) dan jumlah soal
//   (10 / 20 / 30 / 50 / 100 / Semua, atau angka sendiri). Soal diambil acak.
//   Waktu Mode CBT menyesuaikan jumlah soal: 1 menit per soal (minimal 5 menit).
// ==========================================================================
(function () {
    'use strict';
    const $ = id => document.getElementById(id);
    const esc = x => String(x == null ? '' : x).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
    const ls = {
        get(k, d) { try { const v = localStorage.getItem(k); return v ? JSON.parse(v) : d; } catch (e) { return d; } },
        set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { } }
    };
    const CFG_KEY = 'a9_cbt_cfg_v1', KAT_CACHE = 'a9_cbt_kat_v1';
    const COUNTS = [10, 20, 30, 50, 100], MAXQ = 300, ALLC = '__all__';
    const cfg = Object.assign({ cats: [], n: 20 }, ls.get(CFG_KEY, {}));
    if (!Array.isArray(cfg.cats)) cfg.cats = [];
    if (!Number.isFinite(+cfg.n) || +cfg.n < 0) cfg.n = 20;
    let katRows = ls.get(KAT_CACHE, []), memo = null;

    const parseVal = v => { if (typeof v === 'string') { try { v = JSON.parse(v); } catch (e) { return null; } } return v; };
    const labelOf = q => String((q && (q.paket || q.blok || q.category || q.topic)) || 'Umum').trim() || 'Umum';
    const nice = s => s.charAt(0).toUpperCase() + s.slice(1);
    const shuffle = a => { const r = a.slice(); for (let i = r.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [r[i], r[j]] = [r[j], r[i]]; } return r; };
    const durMin = n => Math.max(5, n);

    // ---------- soal dari kategori CBT baru ----------
    function toCbt(x, key, nama, i) {
        if (!x || !Array.isArray(x.options) || x.options.length < 2 || !x.question) return null;
        const o = x.options.map(v => String(v));
        let a = -1;
        if (typeof x.answer === 'number') a = x.answer;
        else {
            a = o.indexOf(String(x.answer));
            if (a < 0 && /^[A-Ea-e]$/.test(String(x.answer).trim())) a = 'ABCDE'.indexOf(String(x.answer).trim().toUpperCase());
        }
        if (a < 0 || a >= o.length) return null;
        return { id: key + '#' + (x.id != null ? x.id : i), question: String(x.question), options: o, answer: o[a], explanation: String(x.explanation || ''), topic: String(x.topic || x.category || nama), image: String(x.image || x.image_path || '').trim(), paket: nama };
    }
    function katItems() {
        if (memo) return memo;
        const out = [];
        (katRows || []).forEach(r => {
            const v = parseVal(r && r.value);
            if (!v || Array.isArray(v) || v.jenis !== 'cbt' || v.aktif === false) return;
            const key = String(r.key || '').replace(/^paket:/, ''), nama = String(v.nama || key.replace(/^cbt~/, '') || 'Umum').trim() || 'Umum';
            (Array.isArray(v.soal) ? v.soal : []).forEach((x, i) => { const q = toCbt(x, key, nama, i); if (q) out.push(q); });
        });
        memo = out; return out;
    }
    // Bank CBT lama (dbData.cbt_soal) sengaja TIDAK dipakai lagi: hanya kategori CBT baru buatan admin.
    const pool = () => katItems();

    function groups(list) {
        const m = {};
        list.forEach(q => { const k = labelOf(q); m[k] = (m[k] || 0) + 1; });
        return Object.keys(m).sort((a, b) => a.localeCompare(b, 'id', { numeric: true })).map(k => ({ k, n: m[k] }));
    }
    function selection(list) {
        const names = groups(list).map(x => x.k);
        cfg.cats = cfg.cats.filter(c => names.indexOf(c) >= 0);
        const sel = cfg.cats.length ? list.filter(q => cfg.cats.indexOf(labelOf(q)) >= 0) : list;
        const total = sel.length;
        const n = Math.max(0, Math.min(+cfg.n === 0 ? total : +cfg.n, total, MAXQ));
        return { list: sel, total, n };
    }
    const infoHtml = s => !s.total ? 'Belum ada soal pada pilihan ini.'
        : `<strong>${s.n}</strong> soal akan dikerjakan, dipilih acak dari ${s.total} soal${(+cfg.n > s.total || (+cfg.n === 0 && s.total > MAXQ) || +cfg.n > MAXQ) ? ' (jumlah yang diminta melebihi soal yang tersedia)' : ''}.<br>Mode CBT: <strong>${durMin(s.n)} menit</strong> (1 menit per soal). Mode Latihan: tanpa batas waktu.`;
    const save = () => ls.set(CFG_KEY, cfg);

    const st = document.createElement('style');
    st.textContent = `
    .cs-wrap { margin: 14px 0; padding: 16px; border: 1px solid var(--border-color); border-radius: 18px; background: var(--bg-base); text-align: left; }
    .cs-row + .cs-row { margin-top: 16px; }
    .cs-row > label { display: block; font-weight: 700; margin-bottom: 8px; }
    .cs-row > label small { font-weight: 400; color: var(--text-muted); }
    .cs-chips, .cs-pills { display: flex; flex-wrap: wrap; gap: 8px; align-items: center; }
    .cs-chips { max-height: 190px; overflow-y: auto; padding: 2px; }
    .cs-chip, .cs-pill { border: 2px solid var(--border-color); background: var(--bg-card); color: var(--text-main); font: inherit; font-weight: 600; font-size: 14px; padding: 8px 14px; border-radius: 999px; cursor: pointer; transition: border-color .15s ease, background .15s ease; }
    .cs-chip small { margin-left: 4px; font-weight: 500; color: var(--text-muted); }
    .cs-pill { min-width: 54px; font-weight: 800; font-size: 16px; padding: 9px 14px; }
    .cs-chip:hover, .cs-pill:hover { border-color: var(--primary); }
    .cs-chip.on, .cs-pill.on { border-color: var(--primary); background: var(--primary-light); color: var(--primary); }
    .cs-chip.on small { color: var(--primary); }
    .cs-wrap input.cs-custom { width: 130px; margin: 0; }
    .cs-info { margin-top: 14px; padding: 10px 14px; border-radius: 14px; background: var(--bg-card); box-shadow: inset 0 0 0 1px var(--border-color); font-size: 13.5px; line-height: 1.5; color: var(--text-muted); }
    .cs-info strong { color: var(--text-main); }
    `;
    document.head.appendChild(st);

    // ---------- tampilan pengaturan di kartu awal CBT ----------
    const sigOf = (full, g) => [cfg.n, cfg.cats.join('|'), g.map(x => x.k + ':' + x.n).join(',')].join('#');
    function paint() {
        const card = $('cbt-start-card'); if (!card) return;
        let wrap = $('cs-wrap');
        if (!wrap) {
            wrap = document.createElement('div'); wrap.id = 'cs-wrap'; wrap.className = 'cs-wrap';
            let anchor = card.querySelector('button');
            while (anchor && anchor.parentElement !== card) anchor = anchor.parentElement;
            if (anchor) card.insertBefore(wrap, anchor); else card.appendChild(wrap);
            wrap.addEventListener('click', e => {
                const c = e.target.closest('[data-cs]'), n = e.target.closest('[data-cn]');
                if (c) {
                    const k = c.dataset.cs;
                    if (k === ALLC) cfg.cats = []; else { const i = cfg.cats.indexOf(k); if (i >= 0) cfg.cats.splice(i, 1); else cfg.cats.push(k); }
                    save(); paint();
                } else if (n) { cfg.n = +n.dataset.cn; save(); paint(); }
            });
            wrap.addEventListener('input', e => {
                if (!e.target.classList.contains('cs-custom')) return;
                const v = parseInt(e.target.value, 10);
                if (!(v >= 1)) return;
                cfg.n = Math.min(v, MAXQ); save();
                const full = pool(); wrap.dataset.sig = sigOf(full, groups(full));
                wrap.querySelectorAll('.cs-pill').forEach(b => b.classList.remove('on'));
                const info = wrap.querySelector('.cs-info'); if (info) info.innerHTML = infoHtml(selection(full));
            });
        }
        const full = pool(), g = groups(full), s = selection(full), sig = sigOf(full, g);
        if (wrap.dataset.sig === sig) return;
        wrap.dataset.sig = sig;
        const custom = (+cfg.n > 0 && COUNTS.indexOf(+cfg.n) < 0) ? +cfg.n : '';
        wrap.innerHTML = `
          <div class="cs-row"><label>\uD83D\uDCDA Kategori soal <small>(boleh pilih lebih dari satu, kosong = semua)</small></label>
            <div class="cs-chips">
              <button type="button" class="cs-chip${cfg.cats.length ? '' : ' on'}" data-cs="${ALLC}">Semua kategori <small>${full.length}</small></button>
              ${g.map(x => `<button type="button" class="cs-chip${cfg.cats.indexOf(x.k) >= 0 ? ' on' : ''}" data-cs="${esc(x.k)}">${esc(nice(x.k))} <small>${x.n}</small></button>`).join('')}
            </div></div>
          <div class="cs-row"><label>\uD83D\uDD22 Jumlah soal <small>(pilih cepat atau ketik angka sendiri)</small></label>
            <div class="cs-pills">
              ${COUNTS.map(c => `<button type="button" class="cs-pill${+cfg.n === c ? ' on' : ''}" data-cn="${c}">${c}</button>`).join('')}
              <button type="button" class="cs-pill${+cfg.n === 0 ? ' on' : ''}" data-cn="0">Semua</button>
              <input type="number" class="modern-input cs-custom" min="1" max="${Math.min(MAXQ, Math.max(1, s.total))}" placeholder="Angka lain" value="${custom}" aria-label="Jumlah soal">
            </div></div>
          <div class="cs-info">${infoHtml(s)}</div>`;
    }

    // ---------- mulai CBT dengan soal terpilih ----------
    const origCbt = window.startCBT;
    window.startCBT = function () {
        if (typeof cbtStarted !== 'undefined' && cbtStarted) return;
        const legacy = Array.isArray(dbData.cbt_soal) ? dbData.cbt_soal : [];
        const full = pool();
        if (!full.length) { alert('Soal CBT belum tersedia. Hubungi admin untuk menambahkan soal.'); return; }
        const s = selection(full);
        if (!s.list.length || !s.n) { alert('Kategori yang dipilih belum berisi soal.'); return; }
        const picks = shuffle(s.list).slice(0, s.n);
        EXAM_DURATION = durMin(picks.length) * 60;      // waktu Mode CBT menyesuaikan jumlah soal
        dbData.cbt_soal = picks;
        try { return origCbt.apply(this, arguments); } finally { dbData.cbt_soal = legacy; }
    };

    async function loadKat() {
        if (typeof supabaseClient === 'undefined' || !supabaseClient) return false;
        try {
            const { data, error } = await supabaseClient.from('portal_db').select('key,value').like('key', 'paket:cbt~%');
            if (error || !Array.isArray(data)) return false;
            katRows = data.filter(r => { const v = parseVal(r.value); return v && !Array.isArray(v) && v.jenis === 'cbt'; });
            memo = null; ls.set(KAT_CACHE, katRows);
            return true;
        } catch (e) { console.error('kategori CBT:', e); return false; }
    }

    function init() {
        try { paint(); } catch (e) { console.error(e); }
        Promise.resolve(typeof dbReady !== 'undefined' ? dbReady : null).then(() => loadKat()).then(ok => { if (ok) paint(); }).catch(() => { });
        const prevR = window.renderAll;
        window.renderAll = function () { const r = prevR.apply(this, arguments); try { paint(); } catch (e) { console.error(e); } return r; };
        const prevS = window.switchTab;
        window.switchTab = function (t) {
            const r = prevS.apply(this, arguments);
            try { if (t === 'cbt') { paint(); loadKat().then(ok => { if (ok) paint(); }); } } catch (e) { }
            return r;
        };
    }
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();
})();

// ==========================================================================
// BAGIAN 21 - NOTIFIKASI JADWAL HARIAN (tanpa membuka web) + HP LEBIH RINGKAS + ALUR LEBIH JELAS
//   TEMPEL DI PALING BAWAH script.js, tanpa menghapus apa pun.
//   1) Notifikasi harian (Web Push): tombol "Aktifkan" di Beranda. Pengiriman otomatis oleh Supabase
//      (06.00 WIB jadwal hari ini, 19.00 WIB jadwal besok) walau portal tertutup. Butuh file sw.js,
//      manifest.webmanifest, ikon, SQL, dan Edge Function kirim-jadwal (lihat PANDUAN-NOTIFIKASI.md).
//   2) Beranda: jalan pintas (Jadwal, Tugas, Materi, Latihan) + penunjuk lokasi "Kuliah > Jadwal" dengan tombol Beranda.
//   3) Tampilan HP: kartu, tombol, huruf, dan menu bawah dikecilkan supaya tidak terasa besar.
// ==========================================================================
(function () {
    'use strict';
    const $ = id => document.getElementById(id);
    const esc = x => String(x == null ? '' : x).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
    const VAPID_PUBLIC_KEY = 'BCa2lgGfSLvqWQMK-I1YO_0txdZU9auiOGytvaVPiTa251jBBIRNZZrC-lKP4CWsWV06Iz31SYXZmgDTXyB8Gz0';   // kunci PUBLIK (aman ada di sini). Kunci rahasianya hanya di Supabase.

    // ---------- kecil: pesan singkat ----------
    function say(msg) {
        const wrap = $('toast-wrap') || document.body;
        const t = document.createElement('div'); t.className = 'toast'; t.textContent = msg; wrap.appendChild(t);
        setTimeout(() => t.remove(), 4200);
    }

    // ======================================================================
    // CSS
    // ======================================================================
    const css = document.createElement('style');
    css.id = 'a9-b21';
    css.textContent = `
/* ---------- Kartu notifikasi ---------- */
#a9-notif { display: none; align-items: center; gap: 10px; margin: 0 0 12px; padding: 10px 12px; background: var(--bg-card); border: 1px solid var(--border-color); border-radius: 14px; }
#a9-notif.on { display: flex; }
#a9-notif .nf-ico { flex: none; font-size: 22px; line-height: 1; }
#a9-notif .nf-tx { flex: 1 1 auto; min-width: 0; }
#a9-notif .nf-tx b { display: block; font-size: 14px; }
#a9-notif .nf-tx small { display: block; color: var(--text-muted); font-size: 12.5px; line-height: 1.4; }
#a9-notif .nf-act { flex: none; display: flex; gap: 6px; flex-wrap: wrap; justify-content: flex-end; }
#a9-notif.ok { border-color: var(--primary); background: var(--primary-light); }
body.cbt-locked #a9-notif, body.cbt-locked #a9-quick, body.cbt-locked #a9-crumb { display: none !important; }

/* ---------- Jalan pintas Beranda ---------- */
#a9-quick { margin: 0 0 14px; }
#a9-quick h4 { font-size: 13px; color: var(--text-muted); font-weight: 700; margin: 0 0 8px; }
#a9-quick .qk-grid { display: grid; grid-template-columns: repeat(4, 1fr); gap: 8px; }
#a9-quick .qk { display: flex; flex-direction: column; align-items: flex-start; gap: 2px; text-align: left; min-height: 0; padding: 10px 12px; background: var(--bg-card); color: var(--text-main); border: 1px solid var(--border-color); border-radius: 14px; font: inherit; cursor: pointer; }
#a9-quick .qk:active { transform: scale(.98); }
#a9-quick .qk .qi { font-size: 20px; line-height: 1.1; }
#a9-quick .qk b { font-size: 14px; }
#a9-quick .qk small { font-size: 12px; color: var(--text-muted); line-height: 1.3; }

/* ---------- Penunjuk lokasi ---------- */
#a9-crumb { display: none; align-items: center; gap: 8px; margin: 0 0 10px; font-size: 13px; }
#a9-crumb.on { display: flex; }
#a9-crumb .cr-back { flex: none; display: inline-flex; align-items: center; gap: 4px; border: 1px solid var(--border-color); background: var(--bg-card); color: var(--text-main); border-radius: 999px; padding: 6px 12px; font: inherit; font-size: 13px; font-weight: 700; cursor: pointer; min-height: 0; }
#a9-crumb .cr-path { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; color: var(--text-muted); font-weight: 600; }
#a9-crumb .cr-path b { color: var(--text-main); }

@media (max-width: 768px) {
  #a9-quick .qk-grid { grid-template-columns: repeat(2, 1fr); }
  #a9-notif { flex-wrap: wrap; }
  #a9-notif .nf-act { width: 100%; justify-content: flex-start; }

  /* ===== HP: semuanya dikecilkan ===== */
  body { font-size: 14px !important; line-height: 1.45 !important; padding-bottom: calc(64px + env(safe-area-inset-bottom)) !important; }
  .main-content { padding-inline: 10px !important; margin: 8px auto !important; }
  .card { padding: 12px !important; margin-bottom: 10px !important; border-radius: 14px !important; }
  .card-header { padding-bottom: 8px !important; margin-bottom: 10px !important; }
  .card-title { font-size: 16px !important; }
  h2 { font-size: 18px !important; } h3 { font-size: 16px !important; } h4 { font-size: 14.5px !important; }
  .greeting { padding: 12px 14px !important; margin-bottom: 10px !important; border-radius: 14px !important; }
  .greeting h3 { font-size: 17px !important; }
  .greeting p { font-size: 12.5px !important; margin-top: 2px !important; }
  .greeting .sub { display: none !important; }
  .btn { min-height: 38px !important; padding: 7px 14px !important; font-size: 13px !important; border-radius: 10px !important; }
  .btn-sm { min-height: 32px !important; padding: 5px 11px !important; font-size: 12.5px !important; }
  .btn-lg { min-height: 44px !important; padding: 9px 16px !important; font-size: 14px !important; }
  .modern-input { min-height: 40px !important; padding: 8px 12px !important; margin-bottom: 8px !important; font-size: 16px !important; }
  .form-group label { font-size: 12.5px !important; margin-bottom: 4px !important; }
  .admin-form-box { padding: 10px 12px !important; }
  .modern-table th { padding: 8px 10px !important; font-size: 12px !important; }
  .modern-table td { padding: 8px 10px !important; font-size: 13px !important; }
  .option-label { min-height: 44px !important; padding: 9px 12px !important; }
  .q-text { font-size: 15.5px !important; }
  .empty-state { padding: 22px 12px !important; }
  .empty-icon { font-size: 32px !important; }
  .hint { font-size: 12.5px !important; }
  /* kartu jadwal & pengingat */
  .jb-head { padding: 8px 12px !important; font-size: 14px !important; }
  .jb-body { padding: 2px 12px 8px !important; }
  .jb-day { padding: 8px 0 !important; }
  .jb-tag { font-size: 12px !important; padding: 2px 9px !important; }
  /* menu bawah & submenu */
  #sn-main .nav-pill { min-height: 50px !important; padding: 4px 2px !important; gap: 1px !important; }
  #sn-main .mx-i { font-size: 19px !important; }
  #sn-main .mx-l { font-size: 10.5px !important; }
  #sn-sub { padding: 5px 8px !important; gap: 6px !important; }
  #sn-sub .sn-chip { font-size: 13px !important; padding: 6px 13px !important; min-height: 34px !important; }
  .cbtx-nav { bottom: calc(60px + env(safe-area-inset-bottom)) !important; }
  #mx-sheet .mx-b { min-height: 42px !important; font-size: 14px !important; }
}
`;
    document.head.appendChild(css);

    // ======================================================================
    // 1) NOTIFIKASI HARIAN (Web Push)
    // ======================================================================
    (function head() {
        const add = (sel, tag, attrs) => {
            if (document.head.querySelector(sel)) return;
            const e = document.createElement(tag); Object.keys(attrs).forEach(k => e.setAttribute(k, attrs[k])); document.head.appendChild(e);
        };
        add('link[rel="manifest"]', 'link', { rel: 'manifest', href: 'manifest.webmanifest' });
        add('link[rel="apple-touch-icon"]', 'link', { rel: 'apple-touch-icon', href: 'apple-touch-icon.png' });
        add('meta[name="apple-mobile-web-app-capable"]', 'meta', { name: 'apple-mobile-web-app-capable', content: 'yes' });
        add('meta[name="mobile-web-app-capable"]', 'meta', { name: 'mobile-web-app-capable', content: 'yes' });
        add('meta[name="apple-mobile-web-app-title"]', 'meta', { name: 'apple-mobile-web-app-title', content: 'Portal A9' });
    })();

    const pushOK = () => 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
    const standalone = () => window.navigator.standalone === true || (window.matchMedia && window.matchMedia('(display-mode: standalone)').matches);
    const onIOS = () => /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
    const u8 = s => { const p = '='.repeat((4 - s.length % 4) % 4), b = atob((s + p).replace(/-/g, '+').replace(/_/g, '/')); return Uint8Array.from(b, c => c.charCodeAt(0)); };

    let regP = null, current = null, working = false, syncedFor = null;
    function getReg() {
        if (!('serviceWorker' in navigator)) return Promise.resolve(null);
        if (!regP) regP = navigator.serviceWorker.register('sw.js').then(() => navigator.serviceWorker.ready).catch(e => { console.warn('Service worker gagal:', e); return null; });
        return regP;
    }
    getReg();

    async function saveSub(sub) {
        if (!supabaseClient) return false;
        const j = sub.toJSON(), k = j.keys || {};
        const { error } = await supabaseClient.rpc('simpan_push', { p_endpoint: j.endpoint, p_p256dh: k.p256dh, p_auth: k.auth, p_nim: (currentUser && currentUser.nim) || null, p_nama: (currentUser && currentUser.name) || null });
        if (error) { console.error('simpan_push gagal:', error); return false; }
        return true;
    }
    const want = v => { try { if (v === undefined) return localStorage.getItem('a9_push_want') === '1'; v ? localStorage.setItem('a9_push_want', '1') : localStorage.removeItem('a9_push_want'); } catch (e) { return false; } };

    async function refreshSub() {
        const reg = await getReg(); let sub = null;
        try {
            if (reg && reg.pushManager) {
                sub = await reg.pushManager.getSubscription();
                // izin masih ada tapi langganan hilang (mis. kedaluwarsa): pasang lagi diam-diam
                if (!sub && want() && Notification.permission === 'granted') sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: u8(VAPID_PUBLIC_KEY) });
                if (sub && currentUser) await saveSub(sub);
            }
        } catch (e) { console.warn(e); }
        current = sub; paintNotif();
    }
    async function enableNotif() {
        if (working) return; working = true; paintNotif();
        try {
            const perm = await Notification.requestPermission();   // harus langsung dari ketukan pengguna (wajib di iPhone)
            if (perm !== 'granted') { say('Izin notifikasi tidak diberikan.'); }
            else {
                const reg = await getReg(); if (!reg) throw new Error('Service worker tidak aktif (butuh https dan file sw.js).');
                let sub = await reg.pushManager.getSubscription();
                if (!sub) sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: u8(VAPID_PUBLIC_KEY) });
                if (await saveSub(sub)) { current = sub; want(true); say('Notifikasi jadwal aktif \u2713'); }
                else { await sub.unsubscribe().catch(() => { }); current = null; say('Gagal menyimpan ke server. Pastikan SQL notifikasi sudah dijalankan di Supabase.'); }
            }
        } catch (e) { console.error(e); say('Tidak bisa mengaktifkan: ' + (e && e.message || e)); }
        working = false; paintNotif();
    }
    async function disableNotif() {
        if (working) return; working = true; paintNotif();
        try {
            if (current) {
                const ep = current.endpoint;
                await current.unsubscribe().catch(() => { });
                if (supabaseClient) await supabaseClient.rpc('hapus_push', { p_endpoint: ep });
            }
            current = null; want(false); say('Notifikasi dimatikan.');
        } catch (e) { console.error(e); }
        working = false; paintNotif();
    }
    async function testNotif() {
        const reg = await getReg();
        if (!reg) { say('Service worker belum aktif.'); return; }
        reg.showNotification('\ud83d\udcc5 Begini tampilan notifikasinya', { body: '07.50-09.30  Contoh kegiatan kuliah\nJadwal asli dikirim otomatis tiap pagi dan malam.', icon: 'icon-192.png', badge: 'icon-192.png', tag: 'a9-test' });
    }

    const nf = document.createElement('div');
    nf.id = 'a9-notif'; nf.setAttribute('role', 'region'); nf.setAttribute('aria-label', 'Notifikasi jadwal');
    function paintNotif() {
        try { if (window.a9Notif && typeof window.a9Notif.onPaint === 'function') window.a9Notif.onPaint(); } catch (e) { }
        const show = !!currentUser && !!VAPID_PUBLIC_KEY;
        nf.classList.toggle('on', show);
        if (!show) return;
        let sub, act = '', ok = false;
        if (onIOS() && !standalone()) {
            sub = 'Di iPhone: ketuk tombol Bagikan \u2B06\uFE0F lalu <b>Tambah ke Layar Utama</b>. Buka portal dari ikon A9 itu, lalu aktifkan di sini.';
        } else if (!pushOK()) {
            sub = 'Browser ini belum mendukung notifikasi. Coba Chrome (Android) atau Safari terbaru.';
        } else if (Notification.permission === 'denied') {
            sub = 'Notifikasi diblokir. Izinkan lewat pengaturan browser / aplikasi, lalu muat ulang halaman ini.';
        } else if (current) {
            ok = true;
            sub = 'Aktif \u2713 Jadwal masuk otomatis pukul 06.00 (hari ini) dan 19.00 (besok), walau portal tertutup.';
            act = '<button type="button" class="btn btn-outline btn-sm" data-nf="test">Coba</button><button type="button" class="btn btn-outline btn-sm" data-nf="off"' + (working ? ' disabled' : '') + '>Matikan</button>';
        } else {
            sub = 'Terima jadwal kuliah tiap pagi dan malam tanpa perlu membuka portal.';
            act = '<button type="button" class="btn btn-primary btn-sm" data-nf="on"' + (working ? ' disabled' : '') + '>' + (working ? 'Memproses\u2026' : 'Aktifkan') + '</button>';
        }
        nf.classList.toggle('ok', ok);
        nf.innerHTML = '<div class="nf-ico">\ud83d\udd14</div><div class="nf-tx"><b>Notifikasi jadwal harian</b><small>' + sub + '</small></div>' + (act ? '<div class="nf-act">' + act + '</div>' : '');
    }
    nf.addEventListener('click', e => {
        const b = e.target.closest('[data-nf]'); if (!b) return;
        if (b.dataset.nf === 'on') enableNotif(); else if (b.dataset.nf === 'off') disableNotif(); else if (b.dataset.nf === 'test') testNotif();
    });

    // Dipakai oleh layar Pengaturan (Bagian 22) supaya tombol notifikasi ada di dua tempat
    window.a9Notif = {
        enable: enableNotif, disable: disableNotif, test: testNotif, onPaint: null,
        state: () => ({ hasKey: !!VAPID_PUBLIC_KEY, ios: onIOS() && !standalone(), unsupported: !pushOK(), denied: pushOK() && Notification.permission === 'denied', active: !!current, working: working })
    };

    // ======================================================================
    // 2) JALAN PINTAS BERANDA + PENUNJUK LOKASI
    // ======================================================================
    const qk = document.createElement('div');
    qk.id = 'a9-quick';
    qk.innerHTML = '<h4>Mau buka apa?</h4><div class="qk-grid">' + [
        ['jadwal', '\ud83d\udcc5', 'Jadwal', 'Kegiatan kuliah'],
        ['tugas', '\u23f0', 'Tugas', 'Deadline & berkas'],
        ['materi', '\ud83d\udcda', 'Materi', 'Slide & berkas kuliah'],
        ['soal', '\u270d\ufe0f', 'Latihan', 'Soal & simulasi CBT']
    ].map(x => '<button type="button" class="qk" data-go="' + x[0] + '"><span class="qi">' + x[1] + '</span><b>' + x[2] + '</b><small>' + x[3] + '</small></button>').join('') + '</div>';
    qk.addEventListener('click', e => { const b = e.target.closest('[data-go]'); if (b && typeof window.switchTab === 'function') { window.switchTab(b.dataset.go, null); window.scrollTo({ top: 0 }); } });

    const PATH = {
        home: [], jadwal: ['Kuliah', 'Jadwal'], tugas: ['Kuliah', 'Tugas'], materi: ['Kuliah', 'Materi'], alat: ['Kuliah', 'Alat Belajar'],
        lab: ['Laboratorium'], checklist: ['Skills', 'Checklist'], skills: ['Skills', 'Skills Lab'], tutorial: ['Tutorial'],
        latihan: ['Latihan'], soal: ['Latihan', 'Soal Latihan'], cbt: ['Latihan', 'CBT'], progres: ['Latihan', 'Progres Saya'], 'progres-admin': ['Latihan', 'Progres Mahasiswa'], game: ['Latihan', 'Game Santai'], 'kelola-soal': ['Latihan', 'Kelola Soal'],
        panduan: ['Bantuan', 'Panduan'], lapor: ['Bantuan', 'Lapor Masalah'], 'laporan-admin': ['Bantuan', 'Laporan Masuk'], osce: ['OSCE']
    };
    const cr = document.createElement('div');
    cr.id = 'a9-crumb';
    cr.innerHTML = '<button type="button" class="cr-back" data-cr="home" aria-label="Kembali ke Beranda">\u2190 Beranda</button><span class="cr-path"></span>';
    cr.addEventListener('click', e => { if (e.target.closest('[data-cr]') && typeof window.switchTab === 'function') { window.switchTab('home', null); window.scrollTo({ top: 0 }); } });
    let crSig = '';
    function curTab() {
        const el = Array.from(document.querySelectorAll('.tab-content')).find(x => getComputedStyle(x).display !== 'none');
        return el && el.id ? el.id.replace(/^tab-/, '') : 'home';
    }
    function paintCrumb() {
        const t = curTab(), p = PATH[t], on = !!currentUser && t !== 'home' && !!p;
        const sig = (on ? t : '') + '|' + (currentUser ? 1 : 0);
        if (sig === crSig) return; crSig = sig;
        cr.classList.toggle('on', on);
        if (on) cr.querySelector('.cr-path').innerHTML = p.map((x, i) => i === p.length - 1 ? '<b>' + esc(x) + '</b>' : esc(x)).join(' \u203a ');
    }

    // ======================================================================
    // Pemasangan
    // ======================================================================
    function place() {
        const home = $('tab-home'); if (!home) return;
        const host = home.parentElement;
        if (host && host.firstElementChild !== cr) host.prepend(cr);
        const tk = $('jb-ticker'), g = $('greeting'), anchor = tk || g;
        if (anchor) { if (anchor.nextElementSibling !== nf) anchor.after(nf); }
        else if (nf.parentElement !== home) home.prepend(nf);
        if (nf.nextElementSibling !== qk) nf.after(qk);
    }
    const prevRender = window.renderAll;
    window.renderAll = function () {
        const r = prevRender.apply(this, arguments);
        try {
            place(); paintNotif(); paintCrumb();
            const key = currentUser ? (currentUser.nim || 'admin') : null;
            if (key && key !== syncedFor) { syncedFor = key; refreshSub(); }
            if (!key) syncedFor = null;
        } catch (e) { console.error(e); }
        return r;
    };
    const prevSwitch = window.switchTab;
    window.switchTab = function () { const r = prevSwitch.apply(this, arguments); try { crSig = ''; paintCrumb(); } catch (e) { } return r; };
    setInterval(() => { if (document.hidden) return; try { paintCrumb(); } catch (e) { } }, 2000);   // menjaga penunjuk lokasi bila tab berganti lewat jalur lain (mis. OSCE)
    window.renderAll();
})();


// ==========================================================================
// BAGIAN 21 - SOAL LATIHAN (pengganti "Soal Isian")
// Bank 200 soal Fisiologi Blok 1.3 Termoregulasi (20 dari Pretest 2023 + 180 dari PPT
// Termoregulasi, Kelainan Termoregulasi, dan Praktikum Termoregulasi).
// Mahasiswa memilih jumlah soal 10 / 20 / 30 (dan boleh memilih topik), soal diacak
// dan diutamakan yang belum pernah dikerjakan. Hasil tersimpan sebagai jenis 'isian'
// (label tampil: Soal Latihan) sehingga Progres Saya dan Progres Mahasiswa tetap jalan.
// Format tiap soal: t = topik, s = sumber, q = soal, o = pilihan, a = indeks jawaban benar,
// e = pembahasan, f = 1 bila urutan pilihan tidak boleh diacak (mis. "1 dan 3", "Semua benar").
// ==========================================================================
// Bank soal TIDAK lagi ditanam di script. Soal diambil dari paket-paket di Supabase (portal_db, key = "paket:<nama>"). Lihat modul di bawah.
let LATIHAN_BANK = [];

(function () {
    'use strict';
    const $ = id => document.getElementById(id);
    const esc = x => String(x == null ? '' : x).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
    const LET = ['A', 'B', 'C', 'D', 'E'];
    const COUNTS = [10, 20, 30];
    const ALL = '__all__';
    const SRC = { pretest: 'Pretest Fisiologi 1.3 (2023)', termoregulasi: 'PPT Termoregulasi', kelainan: 'PPT Kelainan Termoregulasi', praktikum: 'PPT Praktikum Termoregulasi' };
    const isGuest = () => !!currentUser && currentUser.role === 'guest';
    const uid = () => (currentUser && (currentUser.nim || currentUser.role)) || 'tamu';
    const ls = {
        get(k, d) { try { const v = localStorage.getItem(k); return v ? JSON.parse(v) : d; } catch (e) { return d; } },
        set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { } }
    };
    const seenKey = () => 'a9_lat_seen_v1_' + uid();
    let cfg = Object.assign({ n: 20, f: ALL }, ls.get('a9_lat_cfg_v1', {}));
    let L = null;          // sesi latihan yang sedang berjalan
    let host = null;

    const shuffle = a => { const r = a.slice(); for (let i = r.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [r[i], r[j]] = [r[j], r[i]]; } return r; };
    const pool = f => LATIHAN_BANK.filter(q => f === ALL || (f.indexOf('s:') === 0 ? q.s === f.slice(2) : q.t === f.slice(2)));
    const fmtDur = s => { s = Math.max(0, Math.round(s)); const m = Math.floor(s / 60); return m + ' menit ' + String(s % 60).padStart(2, '0') + ' detik'; };
    const qHtml = t => esc(t).replace(/\n/g, '<br>');

    // ---------- tipe soal isian ----------
    const isIs = q => q.type === 'isian';
    const normI = t => normAns(String(t == null ? '' : t).normalize('NFD').replace(/[\u0300-\u036f]/g, ''));
    // benar kalau semua kata kunci (salah satu jawaban yang diterima) muncul utuh di jawaban mahasiswa
    // Jarak edit (Damerau): tukar dua huruf yang bersebelahan dihitung 1 salah ketik
    const editDist = (a, b) => {
        const la = a.length, lb = b.length, d = [];
        for (let i = 0; i <= la; i++) { d[i] = [i]; }
        for (let j = 1; j <= lb; j++) d[0][j] = j;
        for (let i = 1; i <= la; i++) for (let j = 1; j <= lb; j++) {
            const c = a[i - 1] === b[j - 1] ? 0 : 1;
            d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + c);
            if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) d[i][j] = Math.min(d[i][j], d[i - 2][j - 2] + 1);
        }
        return d[la][lb];
    };
    // Toleransi salah ketik menurut panjang jawaban (tanpa spasi): sampai 4 huruf harus tepat, 5-8 huruf boleh 1 salah, 9+ boleh 2
    const tol = n => { const L = n.replace(/ /g, '').length; return L <= 4 ? 0 : L <= 8 ? 1 : 2; };
    // Hasil: { ok, typo, benar }  ok = dianggap benar, typo = benar tapi tulisannya kurang tepat, benar = tulisan yang tepat
    const matchIs = (q, a) => {
        const u = normI(a); if (!u) return { ok: false, typo: false };
        const keys = (q.k || []).map(k => ({ raw: k, n: normI(k) })).filter(x => x.n !== '');
        for (const x of keys) if (u === x.n || (' ' + u + ' ').indexOf(' ' + x.n + ' ') >= 0) return { ok: true, typo: false };
        const uw = u.split(' ');
        let best = null;
        for (const x of keys) {
            const t = tol(x.n); if (!t) continue;
            const kw = x.n.split(' ').length, cand = [u];
            if (uw.length > kw) for (let i = 0; i + kw <= uw.length; i++) cand.push(uw.slice(i, i + kw).join(' '));
            for (const cd of cand) {
                const dist = editDist(cd, x.n);
                if (dist > 0 && dist <= t && (!best || dist < best.dist || (dist === best.dist && String(x.raw).length < String(best.benar).length))) best = { dist: dist, benar: x.raw };
            }
        }
        return best ? { ok: true, typo: true, benar: best.benar } : { ok: false, typo: false };
    };
    const gradeIs = (q, a) => matchIs(q, a).ok;
    const isTypo = (q, a) => a !== undefined && isIs(q) && matchIs(q, a).typo;
    const isOk = (q, a) => a !== undefined && (isIs(q) ? gradeIs(q, a) : !!(q.opts[a] && q.opts[a].ok));
    function isianHtml(q, ans, reveal) {
        const img = q.img ? `<div class="lat-img"><a href="${esc(q.img)}" target="_blank" rel="noopener"><img src="${esc(q.img)}" alt="Gambar soal" loading="lazy" referrerpolicy="no-referrer" onerror="this.style.display='none'"></a></div>` : '';
        const cls = reveal ? (isOk(q, ans) ? ' ok' : ' bad') : '';
        return img + `<input type="text" class="modern-input lat-isian${cls}" data-isian="1" value="${esc(ans === undefined ? '' : ans)}" placeholder="Ketik jawabanmu..." autocomplete="off" autocapitalize="off" spellcheck="false"${reveal ? ' disabled' : ''}>`;
    }

    const st = document.createElement('style');
    st.textContent = `
    .lat-pills { display: flex; gap: 10px; flex-wrap: wrap; }
    .lat-pill { flex: 1 1 90px; padding: 14px 10px; border-radius: 14px; border: 2px solid var(--border-color); background: var(--bg-card); color: var(--text-main); font: inherit; font-weight: 800; font-size: 20px; cursor: pointer; text-align: center; }
    .lat-pill small { display: block; font-size: 12px; font-weight: 600; color: var(--text-muted); }
    .lat-pill.on { border-color: var(--primary); background: var(--primary-light); color: var(--primary); }
    .lat-box { margin: 16px 0; padding: 16px; border: 1px solid var(--border-color); border-radius: 14px; background: var(--bg-base); }
    .lat-box > label { display: block; font-weight: 700; margin-bottom: 8px; }
    .lat-box select { width: 100%; margin: 0; }
    .lat-info { margin-top: 8px; font-size: 13px; color: var(--text-muted); }
    .lat-src { display: block; margin-top: 6px; font-size: 12px; color: var(--text-muted); }
    `;
    document.head.appendChild(st);

    // ---------------- pemilihan soal ----------------
    function draw(n, f) {
        const p = pool(f);
        n = Math.min(n, p.length);
        const seen = new Set(ls.get(seenKey(), []));
        const fresh = shuffle(p.filter(q => !seen.has(q.id)));
        let chosen, next;
        if (fresh.length >= n) {
            chosen = fresh.slice(0, n);
            next = new Set([...seen, ...chosen.map(q => q.id)]);
        } else {
            // soal baru habis: ambil semua yang belum, sisanya dari soal lama, lalu mulai putaran baru
            const old = shuffle(p.filter(q => seen.has(q.id)));
            chosen = fresh.concat(old.slice(0, n - fresh.length));
            next = new Set([...seen].filter(id => !p.some(q => q.id === id)));
            chosen.forEach(q => next.add(q.id));
        }
        ls.set(seenKey(), [...next]);
        return shuffle(chosen);
    }

    function buildSession(n, f) {
        const qs = draw(n, f).map(q => {
            if (q.type === 'isian') return { id: q.id, t: q.t, s: q.s, q: q.q, e: q.e, img: q.img, type: 'isian', k: q.k, opts: [] };
            const idx = q.o.map((_, i) => i);
            const order = q.f ? idx : shuffle(idx);
            return { id: q.id, t: q.t, s: q.s, q: q.q, e: q.e, img: q.img, opts: order.map(i => ({ t: q.o[i], ok: i === q.a })) };
        });
        return { n: qs.length, f, qs, idx: 0, ans: {}, chk: {}, flag: {}, side: false, review: false, done: false, start: Date.now(), result: null };
    }

    // ---------------- layar pengaturan ----------------
    function paintSetup() {
        syncBank();
        if (!LATIHAN_BANK.length) { paintHome(); return; }
        const pkNama = curP === ALLP ? 'Campuran ' + curMK : curPaket().nama;
        const pkDesk = curP === ALLP ? 'Soal diacak dari semua paket.' : '';
        const nav = (inMK().length > 1 ? navBtn('paket', 'Ganti paket') : '') + (mkNames().length > 1 ? navBtn('mk', 'Ganti mata kuliah') : '');
        const seen = new Set(ls.get(seenKey(), []));
        const topics = {}, sources = {};
        LATIHAN_BANK.forEach(q => { topics[q.t] = (topics[q.t] || 0) + 1; sources[q.s] = (sources[q.s] || 0) + 1; });
        if (cfg.f !== ALL && (String(cfg.f).indexOf('t:') === 0 || !pool(cfg.f).length)) cfg.f = ALL;
        const p = pool(cfg.f), fresh = p.filter(q => !seen.has(q.id)).length;
        const eff = Math.min(cfg.n, p.length);
        host.innerHTML = `
        <div class="card">
          <div class="card-header"><h3 class="card-title">\u270d\ufe0f ${esc(pkNama)}</h3></div>${nav ? '<div class="lat-nav">' + nav + '</div>' : ''}
          <p style="color:var(--text-muted);margin-bottom:4px;">${pkDesk ? esc(pkDesk) + ' ' : ''}Paket ini berisi <strong>${LATIHAN_BANK.length} soal</strong>. Setiap latihan, soal diambil acak dan diutamakan yang belum pernah kamu kerjakan.</p>
          <div class="lat-box">
            <label>Jumlah soal</label>
            <div class="lat-pills">${COUNTS.map(c => `<button type="button" class="lat-pill${cfg.n === c ? ' on' : ''}" data-n="${c}">${c}<small>soal</small></button>`).join('')}</div>
          </div>
          <div class="lat-box">
            <label for="lat-filter">\ud83d\udcda Pilih paket</label>
            <select id="lat-filter" class="modern-input">
              <option value="${ALL}"${cfg.f === ALL ? ' selected' : ''}>Semua soal (${LATIHAN_BANK.length})</option>
              <optgroup label="Berdasarkan paket">${Object.keys(SRC).filter(k => sources[k]).map(k => `<option value="s:${k}"${cfg.f === 's:' + k ? ' selected' : ''}>${esc(SRC[k])} (${sources[k]} soal)</option>`).join('')}</optgroup>
            </select>
            <div class="lat-info">${eff} soal akan dikerjakan${cfg.n > p.length ? ' (semua soal di pilihan ini, kurang dari ' + cfg.n + ')' : ''}. Soal yang belum pernah kamu kerjakan: ${fresh} dari ${p.length}.</div>
          </div>
          <button type="button" class="btn btn-primary" data-act="start">\u25b6 Mulai Latihan</button>
          ${fresh < p.length ? '<button type="button" class="btn btn-outline" data-act="resetseen" style="margin-left:8px;">\ud83d\udd01 Anggap semua belum pernah dikerjakan</button>' : ''}
        </div>`;
    }

    // ---------------- layar soal ----------------
    function paintQ() {
        paintQ0();
        try {   // soal isian: kursor langsung ke kotak jawaban (di laptop saja, supaya keyboard HP tidak muncul sendiri)
            const c = L, q = c && c.qs[c.idx];
            if (q && isIs(q) && !c.review && !c.chk[c.idx] && window.innerWidth > 900) {
                const inp = host.querySelector('[data-isian]');
                if (inp) { inp.focus(); const n = inp.value.length; try { inp.setSelectionRange(n, n); } catch (e) { } }
            }
        } catch (e) { }
    }
    function paintQ0() {
        const c = L, q = c.qs[c.idx], n = c.qs.length, ans = c.ans[c.idx], rv = c.review;
        const reveal = rv || !!c.chk[c.idx];
        const opts = isIs(q) ? '' : q.opts.map((o, i) => {
            let cls = 'option-label';
            if (reveal) { if (o.ok) cls += ' correct-answer'; else if (i === ans) cls += ' wrong-answer'; }
            else if (ans === i) cls += ' picked';
            return `<li><button type="button" class="${cls}" data-opt="${i}"${reveal ? ' disabled' : ''}><span class="option-text"><strong>${LET[i]}.</strong> ${esc(o.t)}</span></button></li>`;
        }).join('');
        let fb = '';
        if (reveal) {
            const right = isIs(q) ? -1 : q.opts.findIndex(o => o.ok), ok = isOk(q, ans);
            const mt = (ans !== undefined && isIs(q)) ? matchIs(q, ans) : null;
            const head = ans === undefined ? '\u26aa <strong>Tidak dijawab.</strong>' : (ok && mt && mt.typo) ? '\u2705 <strong>Benar, tapi tulisannya kurang tepat.</strong>' : ok ? '\u2705 <strong>Benar!</strong>' : '\u274c <strong>Salah.</strong>';
            const warn = (ok && mt && mt.typo) ? '<div style="margin:8px 0;padding:8px 12px;border-radius:10px;background:#fef3c7;color:#92400e;font-size:13.5px;line-height:1.45;">\u26a0\ufe0f Jawabanmu <strong>\u201c' + esc(String(ans).trim()) + '\u201d</strong> dianggap benar karena mirip. Penulisan yang tepat: <strong>' + esc(mt.benar) + '</strong>. Biasakan menulis dengan tepat karena saat ujian bisa dianggap salah.</div>' : '';
            fb = `<div class="cbt-feedback ${ok ? 'feedback-success' : 'feedback-danger'}" style="display:block;">${head}${warn}${ok ? '' : (isIs(q) ? ' Jawaban benar: <strong>' + esc(q.k.join(' / ')) + '</strong>' : ` Jawaban benar: <strong>${LET[right]}. ${esc(q.opts[right].t)}</strong>`)}<br><small>Topik: ${esc(q.t)}</small><br><br><em>Pembahasan:</em> ${esc(q.e || 'Belum ada pembahasan untuk soal ini.')}${q.img && !isIs(q) ? `<div class="lat-img"><em>\ud83d\uddbc\ufe0f Slide materi:</em><a href="${esc(q.img)}" target="_blank" rel="noopener"><img src="${esc(q.img)}" alt="Slide materi" loading="lazy"></a></div>` : ''}<span class="lat-src">Sumber: ${esc(SRC[q.s] || q.s)}</span></div>`;
        }
        const state = i => {
            const a = c.ans[i], qi = c.qs[i];
            if (rv) return a === undefined ? 'blank' : isOk(qi, a) ? 'ok' : 'bad';
            if (c.chk[i]) return isOk(qi, a) ? 'ok' : 'bad';
            return a !== undefined ? 'done' : '';
        };
        const grid = c.qs.map((x, i) => `<button type="button" class="cx-btn ${state(i)}${c.flag[i] ? ' flag' : ''}${i === c.idx ? ' cur' : ''}" data-go="${i}" aria-label="Soal ${i + 1}">${i + 1}</button>`).join('');
        const sw = (bg, t) => `<span><i style="background:${bg}"></i>${t}</span>`;
        const legend = rv ? sw('#10b981', 'Benar') + sw('#ef4444', 'Salah') + sw('var(--border-color)', 'Kosong')
            : sw('var(--bg-card)', 'Belum') + sw('var(--primary)', 'Terjawab (belum diperiksa)') + sw('#10b981', 'Benar') + sw('#ef4444', 'Salah') + sw('var(--warning)', 'Ragu');
        const answered = Object.keys(c.ans).length, flagged = Object.keys(c.flag).length;
        const stats = rv ? `Review: ${c.qs.filter((x, i) => isOk(x, c.ans[i])).length} benar dari ${n} soal`
            : `Terjawab <strong>${answered}</strong> \u00b7 Ragu <strong>${flagged}</strong> \u00b7 Belum <strong>${n - answered}</strong>`;
        const acts = rv ? '<button class="btn btn-primary" data-act="back">\u2190 Kembali ke laporan</button>'
            : '<button class="btn btn-outline" data-act="blank">\u23ed Ke soal belum dijawab</button><button class="btn btn-primary" data-act="submit">\u2705 Selesai Latihan</button>';
        host.innerHTML = `
        <div class="card">
        <div class="cbtx">
          <div class="cbtx-main">
            <div class="cbtx-head">
              <span class="cbtx-title">${rv ? '\ud83d\udcd6 Review \u00b7 ' : ''}Soal ${c.idx + 1} dari ${n}</span>
              <span style="display:flex;gap:8px;flex-wrap:wrap;">
                <button class="btn btn-outline btn-sm" data-act="exit">\ud83c\udfe0 Soal Latihan</button>
                <button class="btn btn-outline btn-sm cx-toggle" data-act="side">\ud83d\udccb Daftar soal</button>
                ${rv ? '' : `<button class="btn btn-outline btn-sm" data-act="flag">${c.flag[c.idx] ? '\ud83d\udea9 Ragu-ragu (klik untuk batal)' : '\ud83c\udff3\ufe0f Tandai ragu-ragu'}</button>`}
              </span>
            </div>
            <div class="q-text">${qHtml(q.q)}</div>
            ${isIs(q) ? isianHtml(q, ans, reveal) : ''}<ul class="options">${opts}</ul>
            ${fb}
            <div class="cbtx-nav">
              <button class="btn btn-outline" data-act="prev"${c.idx === 0 ? ' disabled' : ''}>\u25c0 Sebelumnya</button>
              ${rv ? '' : `<button class="btn btn-primary" data-act="check"${ans === undefined || c.chk[c.idx] ? ' disabled' : ''}>\u2714 Periksa jawaban</button>`}
              <button class="btn btn-primary" data-act="next"${c.idx === n - 1 ? ' disabled' : ''}>Berikutnya \u25b6</button>
            </div>
          </div>
          <aside class="cbtx-side${c.side ? ' open' : ''}">
            <div class="cx-sidehead"><h4>Daftar Soal</h4><button type="button" class="btn btn-outline btn-sm cx-close" data-act="side">\u2715 Tutup</button></div>
            <div class="cx-legend">${legend}</div>
            <div class="cx-grid">${grid}</div>
            <div class="cx-stats">${stats}</div>
            <div class="cx-side-acts">${acts}</div>
          </aside>
        </div>
        </div>`;
    }

    function go(i) {
        if (!L) return;
        L.idx = Math.max(0, Math.min(L.qs.length - 1, i));
        if (window.innerWidth <= 900) L.side = false;
        paintQ();
        host.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }

    // ---------------- hasil, simpan ke akun ----------------
    async function readResults() {
        const { data, error } = await supabaseClient.from('portal_db').select('value').eq('key', 'hasil_' + currentUser.nim).maybeSingle();
        if (error) throw error;
        let v = data && data.value;
        if (typeof v === 'string') { try { v = JSON.parse(v); } catch (e) { v = []; } }
        return Array.isArray(v) ? v : [];
    }
    async function lastScore() {
        if (!isGuest() || typeof supabaseClient === 'undefined' || !supabaseClient) return undefined;
        try {
            const a = (await readResults()).filter(r => r.jenis === 'isian' && r.bank === 'lat200');
            return a.length ? a[a.length - 1].skor : null;
        } catch (e) { return undefined; }
    }
    async function saveRes(rec) {
        const note = $('lat-save-note');
        if (!isGuest() || typeof supabaseClient === 'undefined' || !supabaseClient) return;
        try {
            const cur = await readResults();
            const { error } = await supabaseClient.from('portal_db').upsert({ key: 'hasil_' + currentUser.nim, value: cur.concat([rec]).slice(-100) }, { onConflict: 'key' });
            if (error) throw error;
            if ($('lat-save-note')) $('lat-save-note').textContent = 'Hasil ini tersimpan otomatis di akunmu.';
        } catch (e) {
            console.error(e);
            if ($('lat-save-note')) $('lat-save-note').textContent = 'Hasil belum tersimpan ke server. Cek koneksi internetmu.';
        }
    }
    function apres(skor, prev) {
        let ico = '\ud83c\udf31', t = 'Terus berlatih!', m = 'Setiap latihan membuatmu lebih siap. Baca pembahasan soal yang salah, lalu coba lagi.';
        if (skor >= 85) { ico = '\ud83c\udfc6'; t = 'Luar biasa!'; m = 'Pemahamanmu sangat baik. Pertahankan, dan bantu temanmu yang masih belajar.'; }
        else if (skor >= 70) { ico = '\ud83d\udc4f'; t = 'Bagus sekali!'; m = 'Kamu sudah menguasai sebagian besar materi. Sedikit lagi menuju sempurna.'; }
        else if (skor >= 50) { ico = '\ud83d\udcaa'; t = 'Sudah di jalur yang benar!'; m = 'Fokus pada topik yang masih sering salah di rekomendasi belajar.'; }
        let cmp = '';
        if (prev === null) cmp = '\ud83c\udfaf Ini Soal Latihan pertamamu, jadikan patokan untuk berikutnya';
        else if (prev !== undefined) { const d = skor - prev; cmp = d > 0 ? `\ud83d\udcc8 Naik ${d} poin dari Soal Latihan sebelumnya` : d < 0 ? `\ud83d\udcc9 Turun ${-d} poin dari Soal Latihan sebelumnya` : '\u2796 Sama dengan Soal Latihan sebelumnya'; }
        return `<div class="apres"><div class="big">${ico}</div><h4>${t}</h4><p>${m}</p>${cmp ? `<span class="cmp">${cmp}</span>` : ''}</div>`;
    }

    async function finish() {
        if (!L || L.done) return;
        const c = L, n = c.qs.length;
        let benar = 0, salah = 0, kosong = 0, typo = 0; const wrong = {};
        c.qs.forEach((q, i) => {
            const a = c.ans[i];
            if (isTypo(q, a)) typo++;
            if (a === undefined) kosong++; else if (isOk(q, a)) benar++; else salah++;
            if (!isOk(q, a)) wrong[q.t] = (wrong[q.t] || 0) + 1;
        });
        const skor = n ? Math.round(benar / n * 100) : 0;
        const durasi = Math.round((Date.now() - c.start) / 1000);
        c.done = true;
        c.result = { benar, salah, kosong, typo, skor, durasi, wrong, prev: await lastScore() };
        if (L === c) paintReport(c);   // pengguna mungkin sudah pindah layar saat menunggu
        saveRes({ t: Date.now(), jenis: 'isian', bank: 'lat200', paket: curP, mk: curMK, skor, benar, total: n, kosong, durasi, wrong });
    }

    function paintReport(c) {
        c = c || L;
        const r = c && c.result; if (!r) return;
        const topics = Object.entries(r.wrong).sort((a, b) => b[1] - a[1]);
        host.innerHTML = `
        <div class="card">
          <div class="card-header"><h3 class="card-title">\ud83d\udcca Laporan Soal Latihan</h3></div>
          ${apres(r.skor, r.prev)}
          <div class="report-score"><h4>Nilai Akhir</h4><div class="score-number">${r.skor}</div><small style="color:var(--text-muted);">Skala 0 - 100 \u00b7 ${c.qs.length} soal</small></div>
          <div class="report-row"><span>Jawaban Benar</span><span class="report-value report-correct">${r.benar} Soal</span></div>
          ${r.typo ? `<div class="report-row"><span>\u26a0\ufe0f Dibenarkan karena mirip (salah ketik)</span><span class="report-value">${r.typo} Soal</span></div>` : ''}
          <div class="report-row"><span>Jawaban Salah</span><span class="report-value report-wrong">${r.salah} Soal</span></div>
          <div class="report-row"><span>Tidak Dijawab</span><span class="report-value">${r.kosong} Soal</span></div>
          <div class="report-row"><span>Waktu Pengerjaan</span><span class="report-value">${fmtDur(r.durasi)}</span></div>
          ${topics.length ? `<div class="report-recommendation"><h5>\ud83d\udcda Rekomendasi Belajar (Fokus Tingkatkan):</h5><ul>${topics.map(([t, k]) => `<li><strong>${esc(t)}</strong> (${k} soal)</li>`).join('')}</ul></div>`
            : '<div class="report-recommendation" style="background:#ecfdf5;border-color:#10b981;"><h5 style="color:#065f46;">\ud83c\udf1f Luar Biasa!</h5><ul style="color:#065f46;"><li>Semua jawabanmu benar.</li></ul></div>'}
          <div class="lap-acts" style="margin-top:18px;justify-content:center;flex-wrap:wrap;">
            <button class="btn btn-primary" data-act="review">\ud83d\udcd6 Review &amp; Pembahasan</button>
            <button class="btn btn-outline" data-act="again">\ud83d\udd01 Latihan lagi (${c.qs.length} soal baru)</button>
            <button class="btn btn-outline" data-act="exit">\ud83c\udfe0 Ganti jumlah atau topik</button>
            ${isGuest() ? '<button class="btn btn-outline" data-act="progres">\ud83d\udcc8 Lihat Progres</button>' : ''}
          </div>
          <p id="lat-save-note" style="font-size:12px;color:var(--text-muted);margin-top:12px;text-align:center;">${isGuest() ? 'Menyimpan hasil...' : ''}</p>
        </div>`;
        window.scrollTo({ top: 0 });
    }

    // ---------------- penggerak ----------------
    function start() {
        const p = pool(cfg.f);
        if (!p.length) { alert('Belum ada soal pada pilihan ini.'); return; }
        L = buildSession(cfg.n, cfg.f);
        paintQ(); window.scrollTo({ top: 0 });
    }
    function toSetup() { L = null; paintSetup(); window.scrollTo({ top: 0 }); }
    function nextBlank() {
        const n = L.qs.length;
        for (let k = 1; k <= n; k++) { const i = (L.idx + k) % n; if (L.ans[i] === undefined) { go(i); return; } }
    }

    function bind() {
        host.addEventListener('click', e => {
            const mkb = e.target.closest('[data-mk]');
            if (mkb && !L) { curMK = mkb.dataset.mk; curP = null; cfg.f = ALL; ls.set('a9_lat_cfg_v1', cfg); const ps = inMK(); if (ps.length === 1) { curP = ps[0].key; paintSetup(); } else paintPaket(); window.scrollTo({ top: 0 }); return; }
            const pkb = e.target.closest('[data-pk]');
            if (pkb && !L) { curP = pkb.dataset.pk; cfg.f = ALL; ls.set('a9_lat_cfg_v1', cfg); paintSetup(); window.scrollTo({ top: 0 }); return; }
            const pill = e.target.closest('[data-n]');
            if (pill && !L) { cfg.n = +pill.dataset.n; ls.set('a9_lat_cfg_v1', cfg); paintSetup(); return; }
            const g = e.target.closest('[data-go]');
            if (g && L) { go(+g.dataset.go); return; }
            const o = e.target.closest('[data-opt]');
            if (o && L && !L.review && !L.chk[L.idx]) { L.ans[L.idx] = +o.dataset.opt; paintQ(); return; }
            const b = e.target.closest('[data-act]'); if (!b) return;
            const act = b.dataset.act;
            if (act === 'start') start();
            else if (act === 'paket') { if (!L) { curP = null; paintPaket(); window.scrollTo({ top: 0 }); } }
            else if (act === 'mk') { if (!L) { curP = null; curMK = null; paintMK(); window.scrollTo({ top: 0 }); } }
            else if (act === 'resetseen') { ls.set(seenKey(), []); paintSetup(); }
            else if (!L) return;
            else if (act === 'prev') go(L.idx - 1);
            else if (act === 'next') go(L.idx + 1);
            else if (act === 'check') { if (L.ans[L.idx] !== undefined) { L.chk[L.idx] = true; paintQ(); } }
            else if (act === 'flag') { if (L.flag[L.idx]) delete L.flag[L.idx]; else L.flag[L.idx] = true; paintQ(); }
            else if (act === 'side') { L.side = !L.side; paintQ(); }
            else if (act === 'blank') nextBlank();
            else if (act === 'submit') {
                const n = L.qs.length, done = Object.keys(L.ans).length;
                if (confirm(done < n ? `Kamu baru menjawab ${done} dari ${n} soal. Yakin ingin menyelesaikan latihan?` : 'Semua soal sudah dijawab. Yakin ingin menyelesaikan latihan?')) finish();
            }
            else if (act === 'exit') {
                if (!L.done && !confirm('Kembali ke pilihan soal? Latihan ini tidak dinilai dan tidak tersimpan.')) return;
                toSetup();
            }
            else if (act === 'review') { if (!L.result) return; L.review = true; L.idx = 0; paintQ(); window.scrollTo({ top: 0 }); }
            else if (act === 'back') { L.review = false; paintReport(L); const nt = $('lat-save-note'); if (nt && isGuest()) nt.textContent = 'Hasil ini tersimpan otomatis di akunmu.'; }
            else if (act === 'again') { L = buildSession(cfg.n, cfg.f); paintQ(); window.scrollTo({ top: 0 }); }
            else if (act === 'progres') window.switchTab('progres', null);
        });
        // soal isian: simpan ketikan tanpa menggambar ulang layar (supaya kursor tidak lepas)
        host.addEventListener('input', e => {
            const t = e.target;
            if (!L || !t || !t.matches || !t.matches('[data-isian]') || L.review || L.chk[L.idx]) return;
            const v = t.value;
            if (v.trim()) L.ans[L.idx] = v; else delete L.ans[L.idx];
            const gb = host.querySelector('.cx-btn[data-go="' + L.idx + '"]'); if (gb) gb.classList.toggle('done', v.trim() !== '');
            const ck = host.querySelector('[data-act="check"]'); if (ck) ck.disabled = !v.trim();
            const stt = host.querySelector('.cx-stats');
            if (stt) { const a = Object.keys(L.ans).length, f = Object.keys(L.flag).length; stt.innerHTML = `Terjawab <strong>${a}</strong> \u00b7 Ragu <strong>${f}</strong> \u00b7 Belum <strong>${L.qs.length - a}</strong>`; }
        });
        host.addEventListener('keydown', e => {   // Enter di kotak isian = Periksa jawaban
            const t = e.target;
            if (e.key !== 'Enter' || !L || !t || !t.matches || !t.matches('[data-isian]') || L.review || L.chk[L.idx]) return;
            e.preventDefault();
            if (L.ans[L.idx] !== undefined) { L.chk[L.idx] = true; paintQ(); }
        });
        host.addEventListener('change', e => {
            if (e.target.id === 'lat-filter' && !L) { cfg.f = e.target.value; ls.set('a9_lat_cfg_v1', cfg); paintSetup(); }
        });
        document.addEventListener('keydown', e => {
            if (!L || (L.done && !L.review) || host.style.display === 'none' || !host.offsetParent) return;
            if (/^(input|textarea|select)$/i.test((e.target.tagName || '')) || e.ctrlKey || e.metaKey || e.altKey) return;
            const k = e.key.toLowerCase();
            if (k === 'arrowright') { go(L.idx + 1); e.preventDefault(); }
            else if (k === 'arrowleft') { go(L.idx - 1); e.preventDefault(); }
            else if (k === 'f' && !L.review) { if (L.flag[L.idx]) delete L.flag[L.idx]; else L.flag[L.idx] = true; paintQ(); }
            else if (!L.review && !L.chk[L.idx]) {
                const i = 'abcde'.indexOf(k) >= 0 && k.length === 1 ? 'abcde'.indexOf(k) : (/^[1-5]$/.test(k) ? +k - 1 : -1);
                if (i >= 0 && i < L.qs[L.idx].opts.length) { L.ans[L.idx] = i; paintQ(); }
            }
        });
    }


    // ---------------- PAKET SOAL: tiap paket = 1 baris di portal_db (key "paket:<nama>") ----------------
    // value: { mk, nama, deskripsi, urutan, aktif, soal: [ { id, topic, question, options[], answer, explanation, fixed_order } ] }
    // Alur layar: Mata kuliah (mk) -> Paket -> Pengaturan -> Soal. Layar yang pilihannya cuma satu otomatis dilewati.
    const PK_CACHE = 'a9_paket_v1', ALLP = '__semua__';
    let bankReady = false, curP = null, curMK = null, PAKET = [];
    let paketRows = ls.get(PK_CACHE, []);

    const st2 = document.createElement('style');
    st2.textContent = `
    .lat-pkgrid { display: grid; grid-template-columns: repeat(auto-fill, minmax(240px, 1fr)); gap: 12px; margin-top: 14px; }
    .lat-pk { display: flex; flex-direction: column; gap: 6px; text-align: left; padding: 16px; border: 2px solid var(--border-color); border-radius: 14px; background: var(--bg-card); color: var(--text-main); font: inherit; cursor: pointer; }
    .lat-pk:hover { border-color: var(--primary); background: var(--primary-light); }
    .lat-pk strong { font-size: 16px; }
    .lat-pk-d { font-size: 13px; color: var(--text-muted); }
    .lat-pk-m { font-size: 12px; color: var(--text-muted); margin-top: auto; padding-top: 6px; }
    .lat-nav { display: flex; gap: 8px; flex-wrap: wrap; margin-bottom: 10px; }
    .lat-img { margin-top: 12px; }
    .lat-img em { display: block; font-size: 12px; margin-bottom: 6px; opacity: .8; }
    .lat-img img { display: block; max-width: 100%; height: auto; border-radius: 10px; border: 1px solid var(--border-color); background: #fff; }`;
    document.head.appendChild(st2);
    const st3 = document.createElement('style');
    st3.textContent = `
    .lat-isian { width: 100%; box-sizing: border-box; margin: 14px 0 6px; font-size: 16px; }
    .lat-isian.ok { border-color: #10b981; background: #ecfdf5; color: #065f46; }
    .lat-isian.bad { border-color: #ef4444; background: #fef2f2; color: #991b1b; }
    .lat-img { margin: 12px 0 4px; }`;
    document.head.appendChild(st3);

    function parseVal(v) { if (typeof v === 'string') { try { v = JSON.parse(v); } catch (e) { return null; } } return v; }
    function toQ(x, pk, i) {
        if (pk.tipe === 'isian') {   // paket isian: cukup pertanyaan + jawaban (boleh beberapa jawaban yang diterima)
            const ans = String(x && x.answer != null ? x.answer : '').trim();
            if (!x || !x.question || !ans) return null;
            const alt = (Array.isArray(x.alt) ? x.alt : []).map(v => String(v).trim()).filter(Boolean);
            return { id: pk.key + '#' + (x.id != null ? x.id : i), t: x.topic || x.category || 'Umum', s: pk.key, q: String(x.question), type: 'isian', k: [ans].concat(alt), e: String(x.explanation || ''), img: String(x.image || x.image_path || '').trim() };
        }
        if (!x || !Array.isArray(x.options) || x.options.length < 2 || !x.question) return null;   // lewati data yang tidak lengkap
        const o = x.options.map(v => String(v));
        let a = -1;
        if (typeof x.answer === 'number') a = x.answer;
        else {
            a = o.indexOf(String(x.answer));
            if (a < 0 && /^[A-Ea-e]$/.test(String(x.answer).trim())) a = 'ABCDE'.indexOf(String(x.answer).trim().toUpperCase());
        }
        if (a < 0 || a >= o.length) return null;
        return { id: pk.key + '#' + (x.id != null ? x.id : i), t: x.topic || x.category || 'Umum', s: pk.key, q: String(x.question), o: o, a: a, e: String(x.explanation || ''), f: x.fixed_order ? 1 : 0, img: String(x.image || x.image_path || '').trim() };
    }
    function makePaket(key, nama, desk, urut, list, mk, tipe) {
        const pk = { key: key, nama: nama, desk: desk, urut: urut, mk: String(mk || '').trim() || 'Umum', tipe: tipe === 'isian' ? 'isian' : 'pilihan', soal: [] };
        SRC[key] = nama;   // supaya nama paket muncul di filter "Berdasarkan sumber" saat memilih Campuran
        pk.soal = (list || []).map((x, i) => toQ(x, pk, i)).filter(Boolean);
        return pk;
    }
    function syncPaket() {
        const out = [];
        (paketRows || []).forEach(r => {
            const v = parseVal(r && r.value); if (!v) return;
            const key = String(r.key || '').replace(/^paket:/, ''); if (!key) return;
            if (/^cbt~/.test(key) || (v && !Array.isArray(v) && v.jenis === 'cbt')) return;   // kategori CBT dikelola di Bagian 20B
            const isArr = Array.isArray(v);
            if (!isArr && v.aktif === false) return;   // aktif:false = disembunyikan dari mahasiswa
            const pk = makePaket(key, (!isArr && v.nama) || key, (!isArr && v.deskripsi) || '', (!isArr && +v.urutan) || 999, isArr ? v : v.soal, !isArr && (v.mk || v.mata_kuliah), !isArr && v.tipe);
            if (pk.soal.length) out.push(pk);
        });
        if (!out.length && Array.isArray(dbData.soal)) {   // cadangan: data "soal" lama dikelompokkan per sumber / paket
            const g = {};
            dbData.soal.forEach(x => { const n = String((x && (x.source || x.paket)) || 'Umum'); (g[n] = g[n] || []).push(x); });
            Object.keys(g).forEach((n, i) => { const pk = makePaket('lama-' + i, n, '', 900 + i, g[n], 'Umum', g[n].every(x => !Array.isArray(x && x.options)) ? 'isian' : 'pilihan'); if (pk.soal.length) out.push(pk); });
        }
        out.sort((a, b) => a.urut - b.urut || a.nama.localeCompare(b.nama, 'id'));
        PAKET = out;
    }
    const curPaket = () => PAKET.find(p => p.key === curP) || null;
    const mkNames = () => PAKET.map(p => p.mk).filter((m, i, a) => a.indexOf(m) === i);   // urutan mengikuti paket pertama tiap mata kuliah
    const inMK = () => PAKET.filter(p => p.mk === curMK);
    function syncBank() {
        syncPaket();
        if (curP === ALLP) LATIHAN_BANK = [].concat.apply([], PAKET.filter(p => !curMK || p.mk === curMK).map(p => p.soal));
        else { const p = curPaket(); LATIHAN_BANK = p ? p.soal : []; }
    }
    async function loadPaket() {
        if (typeof supabaseClient === 'undefined' || !supabaseClient) return false;
        try {
            const { data, error } = await supabaseClient.from('portal_db').select('key,value').like('key', 'paket:%');
            if (error || !Array.isArray(data)) return false;
            paketRows = data; ls.set(PK_CACHE, data);
            return true;
        } catch (e) { console.error('paket soal:', e); return false; }
    }
    function paintMsg(t) { host.innerHTML = '<div class="card"><p style="color:var(--text-muted);">' + t + '</p></div>'; }
    const pkCard = (attr, key, nama, desk, meta) => '<button type="button" class="lat-pk" ' + attr + '="' + esc(key) + '"><strong>' + esc(nama) + '</strong>'
        + (desk ? '<span class="lat-pk-d">' + esc(desk) + '</span>' : '') + '<span class="lat-pk-m">' + meta + '</span></button>';
    const navBtn = (act, label) => '<button type="button" class="btn btn-outline btn-sm" data-act="' + act + '">\u2190 ' + label + '</button>';

    // titik masuk: tentukan layar paling awal yang masih perlu dipilih mahasiswa
    function paintHome() {
        syncPaket(); curP = null;
        if (!PAKET.length) { curMK = null; paintMsg(bankReady ? 'Belum ada paket soal. Admin perlu mengisi paket soal di database (portal_db, key: paket:...).' : '\u23f3 Memuat paket soal...'); return; }
        const names = mkNames();
        if (names.length === 1) {   // hanya satu mata kuliah: lewati layar mata kuliah
            curMK = names[0];
            const ps = inMK();
            if (ps.length === 1) { curP = ps[0].key; paintSetup(); } else paintPaket();
            return;
        }
        curMK = null; paintMK();
    }
    // setelah data diperbarui / pindah tab: pertahankan pilihan yang masih valid
    // ---- dipanggil dari Pengumuman: langsung buka paket tertentu / cek paket itu masih ada ----
    let pendingOpen = null;
    function openPending() {
        const key = pendingOpen; pendingOpen = null; if (!key) return;
        syncPaket(); const p = PAKET.find(x => x.key === key);
        if (!p) { paintNav(); return; }
        curMK = p.mk; curP = p.key; paintSetup();
    }
    window.__a9OpenPaket = key => { pendingOpen = key; if (bankReady) openPending(); };
    const ALIVE = {};   // key -> { v: true/false, t: waktu cek }
    window.__a9PaketAda = key => {
        const c = ALIVE[key];
        if ((!c || Date.now() - c.t > 120000) && !(c && c.busy) && typeof supabaseClient !== 'undefined' && supabaseClient) {
            ALIVE[key] = { v: c ? c.v : undefined, t: c ? c.t : 0, busy: true };
            supabaseClient.from('portal_db').select('value').eq('key', 'paket:' + key).then(res => {
                if (!res || res.error || !Array.isArray(res.data)) { ALIVE[key] = { v: c ? c.v : undefined, t: Date.now() }; return; }
                let v = false;
                if (res.data.length) { const x = parseVal(res.data[0].value); const arr = Array.isArray(x) ? x : (x && x.soal); v = !!x && (Array.isArray(x) || x.aktif !== false) && Array.isArray(arr) && arr.length > 0; }
                const changed = !c || c.v !== v; ALIVE[key] = { v, t: Date.now() };
                if (changed && typeof window.__a9RenderPeng === 'function') window.__a9RenderPeng();
            }).catch(() => { ALIVE[key] = { v: c ? c.v : undefined, t: Date.now() }; });
        }
        return c ? c.v : undefined;
    };
    function paintNav() {
        syncPaket();
        const okMK = curMK && PAKET.some(p => p.mk === curMK);
        if (curP && okMK && (curP === ALLP || curPaket())) paintSetup();
        else if (okMK) { curP = null; paintPaket(); }
        else paintHome();
    }
    function paintMK() {
        const seen = new Set(ls.get(seenKey(), []));
        host.innerHTML = '<div class="card"><div class="card-header"><h3 class="card-title">\u270d\ufe0f Soal Latihan</h3></div>'
            + '<p style="color:var(--text-muted);margin-bottom:4px;">Pilih mata kuliah dulu, lalu pilih paket soalnya.</p>'
            + '<div class="lat-pkgrid">' + mkNames().map(m => {
                const ps = PAKET.filter(p => p.mk === m), all = [].concat.apply([], ps.map(p => p.soal));
                return pkCard('data-mk', m, m, '', ps.length + ' paket \u00b7 ' + all.length + ' soal \u00b7 ' + all.filter(q => !seen.has(q.id)).length + ' belum dikerjakan');
            }).join('') + '</div></div>';
    }
    function paintPaket() {
        const list = inMK();
        if (!list.length) { paintHome(); return; }
        const seen = new Set(ls.get(seenKey(), []));
        const meta = l => l.length + ' soal \u00b7 ' + l.filter(q => !seen.has(q.id)).length + ' belum dikerjakan';
        const all = [].concat.apply([], list.map(p => p.soal));
        host.innerHTML = '<div class="card"><div class="card-header"><h3 class="card-title">\u270d\ufe0f ' + esc(curMK) + '</h3></div>'
            + (mkNames().length > 1 ? '<div class="lat-nav">' + navBtn('mk', 'Ganti mata kuliah') + '</div>' : '')
            + '<p style="color:var(--text-muted);margin-bottom:4px;">Pilih paket soal yang mau kamu kerjakan. Setelah itu kamu bisa mengatur jumlah soalnya.</p>'
            + '<div class="lat-pkgrid">' + list.map(p => pkCard('data-pk', p.key, p.nama, '', meta(p.soal) + ' \u00b7 ' + (p.tipe === 'isian' ? 'Isian' : 'Pilihan ganda'))).join('')
            + (list.length > 1 ? pkCard('data-pk', ALLP, 'Campuran semua paket', 'Soal diacak dari seluruh paket.', meta(all)) : '') + '</div></div>';
    }

    function init() {
        host = $('tab-soal');
        if (!host) return;
        host.innerHTML = '';
        bind();
        paintHome();   // tampil dari cache dulu, lalu diperbarui setelah data dari server masuk
        Promise.all([Promise.resolve(dbReady), loadPaket()]).then(() => { bankReady = true; if (!L) { pendingOpen ? openPending() : paintNav(); } });
        const prev = window.switchTab;
        window.switchTab = function (t) {
            const r = prev.apply(this, arguments);
            try { if (t === 'soal' && !L) { pendingOpen ? openPending() : paintNav(); } } catch (e) { }
            return r;
        };
    }
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();
})();


// ==========================================================================
// BAGIAN 22 - LOGIN AMAN (Supabase) + PENGATURAN AKUN + PANEL ADMIN
//   Layar login hanya untuk mahasiswa: NIM + password.
//     - Pertama kali (belum punya password): isi email + buat password. Disimpan di Supabase.
//     - Berikutnya: NIM + password (bisa dari perangkat mana pun).
//     - Lupa password: kode 6 digit dikirim ke email terdaftar (lewat Apps Script email-reset.gs).
//   Mode admin: tulis NIM "A9" lalu password admin. Pemeriksaan dilakukan di server.
//   Password tidak pernah dibaca dari browser: semua lewat fungsi RPC di setup-supabase.sql.
//   Pengaturan (tombol di samping nama): profil, password, email pemulihan, notifikasi, versi web.
//   Admin: panel "password mahasiswa" yang meminta kode khusus.
// ==========================================================================
const APP_VERSION = '4.0.0';
const APP_BUILD = '2026-12-01';   // ubah dua baris ini setiap kali web diperbarui, lalu tambahkan juga barisnya di script.js (daftar VERSI)
// URL Web App Apps Script "email-reset.gs" (lihat PANDUAN-LOGIN.md langkah 2). Kosong = lupa password nonaktif.
const RESET_MAIL_URL = '';
window.A9_VERSION = APP_VERSION;

(function () {
    'use strict';
    const $ = id => document.getElementById(id);
    const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
    const ls = {
        get(k) { try { return localStorage.getItem(k); } catch (e) { return null; } },
        set(k, v) { try { localStorage.setItem(k, v); return true; } catch (e) { return false; } }
    };
    const getJSON = k => { try { return JSON.parse(ls.get(k) || 'null'); } catch (e) { return null; } };
    const MIN_PW = 6;
    const profKey = () => 'a9_prof_' + ((currentUser && currentUser.nim) || 'admin');
    const getProfile = () => getJSON(profKey()) || {};
    const isAdminNim = v => String(v || '').trim().toUpperCase() === 'A9';
    const nimEl = () => $('login-nim-input');
    const nimVal = () => (nimEl() ? nimEl().value.trim().toUpperCase() : '');
    const fmtDetik = s => { s = Math.max(1, Math.round(s || 0)); return s >= 60 ? Math.ceil(s / 60) + ' menit' : s + ' detik'; };

    // ---------------- komunikasi dengan server ----------------
    async function rpc(name, args) {
        if (!supabaseClient) return { ok: false, alasan: 'offline' };
        const tries = name === 'a9_status' ? 2 : 1;   // a9_status hanya membaca, aman diulang; login tidak diulang otomatis
        let last = { ok: false, alasan: 'offline' };
        for (let i = 0; i < tries; i++) {
            if (i) await a9Sleep(900);
            try {
                const { data, error, status } = await a9WithTimeout(supabaseClient.rpc(name, args), 16000);
                if (!error) return data || { ok: false, alasan: 'server' };
                console.error(name, error);
                const code = String(error.code || ''), msg = String(error.message || '');
                if (status === 404 || code === 'PGRST202' || code === '42883') return { ok: false, alasan: 'belum_setup' };   // fungsi SQL belum dipasang: mengulang tidak membantu
                last = { ok: false, alasan: (/abort/i.test(msg) || status >= 500) ? 'lambat' : (!status || /fetch|network/i.test(msg)) ? 'offline' : 'server' };
            } catch (e) { last = { ok: false, alasan: e && e.message === 'timeout' ? 'lambat' : 'offline' }; }
        }
        return last;
    }
    const ERR = {
        offline: 'Tidak bisa terhubung ke server. Periksa internet lalu coba lagi.',
        server: 'Server menolak permintaan. Coba lagi sebentar lagi; kalau terus begini, hubungi admin.',
        belum_setup: 'Server belum siap. Pastikan setup-supabase.sql sudah dijalankan.',
        lambat: 'Server lambat menjawab. Tunggu sebentar lalu coba lagi.',
        tidak_terdaftar: 'NIM tidak terdaftar di server. Minta admin menambahkannya.',
        sudah_ada: 'Akun ini sudah punya password. Silakan login.',
        email_salah: 'Format email tidak valid.',
        email_tidak_cocok: 'Email tidak sama dengan email yang didaftarkan admin untuk NIM ini.',
        pw_pendek: 'Password minimal ' + MIN_PW + ' karakter.',
        pw_panjang: 'Password maksimal 64 karakter.',
        pw_sama_nim: 'Password tidak boleh sama dengan NIM.',
        kode_salah: 'Kode salah.',
        kedaluwarsa: 'Kode sudah kedaluwarsa. Minta kode baru.',
        terlalu_cepat: 'Tunggu 1 menit sebelum meminta kode lagi.',
        terlalu_sering: 'Terlalu sering meminta kode. Coba lagi nanti.',
        tanpa_email: 'Akun ini belum punya email. Minta admin mereset password kamu.',
        belum_punya_pw: 'Akun ini belum punya password. Buat password lewat halaman login.',
        ditolak: 'Ditolak oleh server. Periksa API_SECRET di Apps Script.'
    };
    function errText(r) {
        r = r || {};
        if (r.alasan === 'terkunci') return 'Terlalu banyak percobaan salah. Coba lagi dalam ' + fmtDetik(r.detik) + '.';
        if (r.alasan === 'salah') return r.sisa > 0 ? 'Password salah. Sisa percobaan: ' + r.sisa + '.' : 'Password salah. Akses dikunci sementara.';
        if (r.alasan === 'kode_salah' && r.sisa != null) return r.sisa > 0 ? 'Kode salah. Sisa percobaan: ' + r.sisa + '.' : 'Kode salah. Dikunci sementara, minta kode baru nanti.';
        return ERR[r.alasan] || ('Gagal' + (r.alasan ? ' (' + r.alasan + ')' : '') + '.');
    }

    // ---------------- NIM + password bisa disimpan browser ----------------
    const LAST_NIM = 'a9_last_nim';
    // Formulir sungguhan + name/autocomplete yang benar = browser menawarkan "Simpan sandi" dan mengisi otomatis.
    function prepareForm() {
        const n = nimEl(); if (!n) return;
        n.setAttribute('name', 'username');
        n.setAttribute('autocomplete', 'username');
        n.setAttribute('autocapitalize', 'off'); n.setAttribute('autocorrect', 'off'); n.setAttribute('spellcheck', 'false');
        ['data-lpignore', 'data-1p-ignore', 'data-bwignore', 'data-form-type'].forEach(a => n.removeAttribute(a));
        const adm = $('login-admin-code');            // kolom kode admin lama (sudah tidak dipakai): matikan supaya tidak mengacaukan simpan sandi
        if (adm) { adm.disabled = true; adm.setAttribute('autocomplete', 'off'); adm.setAttribute('name', 'a9-unused'); }
        let form = n.closest('form');
        const host = $('guest-fields');
        if (!form && host && host.parentNode) {
            form = document.createElement('form');
            form.id = 'a9-login-form';
            host.parentNode.insertBefore(form, host);
            form.appendChild(host);
        }
        if (form && !form.dataset.a9f) {
            form.dataset.a9f = '1';
            form.setAttribute('autocomplete', 'on');
            form.setAttribute('method', 'post');
            form.addEventListener('submit', e => { e.preventDefault(); window.handleLogin(); });
        }
    }
    // Dipanggil setelah login BERHASIL (sebelum kolom dikosongkan).
    function offerSaveCreds(nim, pw, nama) {
        try {   // Chrome / Edge / Opera
            if (window.PasswordCredential && navigator.credentials && navigator.credentials.store) {
                navigator.credentials.store(new PasswordCredential({ id: nim, password: pw, name: nama || nim })).catch(() => { });
                return;
            }
        } catch (e) { }
        try {   // Safari / Firefox: kirim formulir ke iframe tersembunyi supaya browser menawarkan simpan sandi
            const f = $('a9-login-form') || (nimEl() && nimEl().closest('form')); if (!f) return;
            ['a9l-pw1', 'a9l-pw2'].forEach(id => { if ($(id)) $(id).type = 'password'; });
            if ($('a9l-showcb')) $('a9l-showcb').checked = false;
            if (!$('a9-cred-frame')) {
                const fr = document.createElement('iframe');
                fr.name = 'a9-cred-frame'; fr.id = 'a9-cred-frame'; fr.tabIndex = -1; fr.setAttribute('aria-hidden', 'true');
                fr.style.cssText = 'display:none;width:0;height:0;border:0;';
                document.body.appendChild(fr);
            }
            const old = { t: f.getAttribute('target'), a: f.getAttribute('action'), m: f.getAttribute('method') };
            f.setAttribute('target', 'a9-cred-frame'); f.setAttribute('action', 'about:blank'); f.setAttribute('method', 'post');
            f.submit();
            const back = (k, v) => v == null ? f.removeAttribute(k) : f.setAttribute(k, v);
            back('target', old.t); back('action', old.a); back('method', old.m || 'post');
        } catch (e) { }
    }

    // ---------------- layar login (khusus mahasiswa) ----------------
    // L.mode: idle | cek | err | buat | login | admin | reset1 | reset2
    const L = { mode: 'idle', busy: false, info: null, cache: {}, timer: null, seq: 0, nim: '', err: '', sentTo: '' };

    function userOnlyLayout() {
        const r = $('login-role');
        if (r) {
            r.value = 'guest';
            let w = r.closest('.form-group') || r;
            if (nimEl() && w.contains(nimEl())) w = r;
            w.style.display = 'none';
            const pv = w.previousElementSibling;
            if (pv && pv.tagName === 'LABEL') pv.style.display = 'none';
        }
        if ($('admin-fields')) $('admin-fields').style.display = 'none';
        if ($('guest-fields')) $('guest-fields').style.display = 'block';
        const n = nimEl();
        if (n) n.setAttribute('inputmode', 'text');   // NIM angka, tetapi mode admin memakai huruf "A9"
    }

    function buildBox() {
        let b = $('a9l-box');
        if (b) return b;
        const host = $('guest-fields') || (nimEl() && nimEl().parentElement);
        if (!host) return null;
        b = document.createElement('div'); b.id = 'a9l-box'; b.style.display = 'none';
        b.innerHTML = '<p id="a9l-note" class="a9l-note"></p>'
            + '<div class="form-group" id="a9l-w-email"><label for="a9l-email">Email (untuk reset password)</label><input type="email" id="a9l-email" name="email" class="modern-input" autocomplete="email" placeholder="nama@email.com"></div>'
            + '<div class="form-group" id="a9l-w-kode"><label for="a9l-kode">Kode dari email</label><input type="text" id="a9l-kode" class="modern-input" inputmode="numeric" maxlength="6" autocomplete="one-time-code" placeholder="6 digit"></div>'
            + '<div class="form-group" id="a9l-w-pw1"><label for="a9l-pw1" id="a9l-l1">Password</label><input type="password" id="a9l-pw1" name="password" class="modern-input" autocomplete="current-password" placeholder="Password"></div>'
            + '<div class="form-group" id="a9l-w-pw2"><label for="a9l-pw2">Ulangi password</label><input type="password" id="a9l-pw2" name="password2" class="modern-input" autocomplete="new-password" placeholder="Ketik sekali lagi"></div>'
            + '<label class="a9l-show" id="a9l-show"><input type="checkbox" id="a9l-showcb"> Tampilkan password</label>'
            + '<button type="button" class="btn btn-primary" id="a9l-btn"></button>'
            + '<div class="a9l-links"><a href="#" id="a9l-forgot">Lupa password?</a><a href="#" id="a9l-resend">Kirim ulang kode</a><a href="#" id="a9l-back">Kembali ke login</a></div>';
        host.appendChild(b);

        const enter = e => { if (e.key === 'Enter') window.handleLogin(); };
        ['a9l-email', 'a9l-kode', 'a9l-pw1', 'a9l-pw2'].forEach(id => $(id).addEventListener('keypress', enter));
        $('a9l-showcb').addEventListener('change', e => { const t = e.target.checked ? 'text' : 'password'; $('a9l-pw1').type = t; $('a9l-pw2').type = t; });
        $('a9l-forgot').addEventListener('click', e => { e.preventDefault(); L.mode = 'reset1'; paint(); });
        $('a9l-back').addEventListener('click', e => { e.preventDefault(); L.mode = 'login'; paint(); });
        $('a9l-resend').addEventListener('click', e => { e.preventDefault(); guarded(() => kirimKode(nimVal())); });
        $('a9l-btn').addEventListener('click', () => guarded(() => actionReset()));
        return b;
    }

    function paint() {
        const b = buildBox(); if (!b) return;
        const M = L.mode;
        b.style.display = 'block';
        const on = (id, v) => { const e = $(id); if (e) e.style.display = v ? '' : 'none'; };
        const pwMode = M === 'idle' || M === 'buat' || M === 'login' || M === 'admin' || M === 'reset2';
        on('a9l-w-email', M === 'buat');
        on('a9l-w-kode', M === 'reset2');
        on('a9l-w-pw1', pwMode);
        on('a9l-w-pw2', M === 'buat' || M === 'reset2');
        on('a9l-show', pwMode);
        on('a9l-btn', M === 'reset1' || M === 'reset2');
        on('a9l-forgot', M === 'login');
        on('a9l-resend', M === 'reset2');
        on('a9l-back', M === 'reset1' || M === 'reset2');

        const info = L.info || {};
        let note = '';
        if (M === 'cek') note = 'Memeriksa NIM\u2026';
        else if (M === 'err') note = L.err;
        else if (M === 'buat') note = 'Pertama kali masuk. Buat password untuk akunmu (minimal ' + MIN_PW + ' karakter) dan isi email aktif untuk reset jika suatu saat lupa password.' + (info.email_terdaftar ? ' Pakai email yang didaftarkan admin.' : '');
        else if (M === 'login') note = 'Masukkan password kamu.';
        else if (M === 'admin') note = 'Mode admin. Masukkan password admin.';
        else if (M === 'reset1') note = 'Kode reset 6 digit akan dikirim ke email yang terdaftar' + (info.email_mask ? ' (' + info.email_mask + ')' : '') + '.';
        else if (M === 'reset2') note = 'Kode sudah dikirim ke ' + L.sentTo + '. Berlaku 15 menit (cek folder Spam). Isi kode, lalu buat password baru.';
        $('a9l-note').textContent = note;
        $('a9l-note').style.display = note ? '' : 'none';
        $('a9l-l1').textContent = M === 'buat' ? 'Buat password' : (M === 'reset2' ? 'Password baru' : 'Password');
        $('a9l-pw1').setAttribute('autocomplete', (M === 'buat' || M === 'reset2') ? 'new-password' : 'current-password');
        $('a9l-pw1').placeholder = M === 'buat' ? 'Buat password' : (M === 'reset2' ? 'Password baru' : 'Password');
        $('a9l-btn').textContent = M === 'reset1' ? 'Kirim kode ke email' : 'Simpan password baru';
    }

    async function refreshMode() {
        const nim = nimVal(), my = ++L.seq;
        if (!nim) { L.mode = 'idle'; paint(); return; }
        if (isAdminNim(nim)) { L.nim = nim; L.mode = 'admin'; paint(); return; }
        if (!allowedUsers[nim]) { L.mode = 'idle'; paint(); return; }
        if ((L.mode === 'reset1' || L.mode === 'reset2') && L.nim === nim) return;   // jangan putus langkah reset
        L.nim = nim;
        let info = L.cache[nim];
        if (!info) {
            L.mode = 'cek'; paint();
            info = await rpc('a9_status', { p_nim: nim });
            if (my !== L.seq) return;
            if (info && info.terdaftar !== undefined) L.cache[nim] = info;
        }
        L.info = info;
        if (info.alasan) { L.mode = 'err'; L.err = errText(info); }
        else if (!info.terdaftar) { L.mode = 'err'; L.err = ERR.tidak_terdaftar; }
        else L.mode = info.punya_pw ? 'login' : 'buat';
        paint();
    }
    function onNim() { clearTimeout(L.timer); L.timer = setTimeout(refreshMode, 250); }
    async function guarded(fn) {
        if (L.busy && Date.now() - (L.busyAt || 0) < 25000) return;   // pengaman: tombol tidak boleh macet selamanya
        L.busy = true; L.busyAt = Date.now();
        try { await fn(); } finally { L.busy = false; }
    }

    async function doBuat(nim) {
        const email = $('a9l-email').value.trim(), p1 = $('a9l-pw1').value, p2 = $('a9l-pw2').value;
        if (!email) { alert('Isi email untuk reset password.'); return; }
        if (p1.length < MIN_PW) { alert(ERR.pw_pendek); return; }
        if (p1 !== p2) { alert('Ulangi password tidak sama.'); return; }
        const r = await rpc('a9_buat_pw', { p_nim: nim, p_email: email, p_pw: p1 });
        if (!r.ok) {
            alert(errText(r));
            if (r.alasan === 'sudah_ada') { delete L.cache[nim]; refreshMode(); }
            return;
        }
        delete L.cache[nim];
        await doLogin(nim, p1);
    }

    async function doLogin(nim, pwOverride) {
        const pw = pwOverride !== undefined ? pwOverride : $('a9l-pw1').value;
        if (!pw) { alert('Masukkan password.'); return { ok: false, alasan: 'kosong' }; }
        if (!isAdminNim(nim) && dbData.maintenance) { alert('\u26a0\ufe0f PORTAL SEDANG MAINTENANCE.'); return; }
        const r = await rpc('a9_login', { p_nim: nim, p_pw: pw });
        if (!r.ok) { alert(errText(r)); return r; }
        offerSaveCreds(nim, pw, r.nama);
        try { if (window.__a9OnLogin) window.__a9OnLogin(nim, pw, r); } catch (e) { }
        if (r.role !== 'admin') ls.set(LAST_NIM, nim);
        ['a9l-pw1', 'a9l-pw2', 'a9l-email', 'a9l-kode'].forEach(id => { if ($(id)) $(id).value = ''; });
        if (r.role === 'admin') currentUser = { role: 'admin', name: 'Admin Utama' };
        else {
            const prof = getJSON('a9_prof_' + nim) || {};
            currentUser = { role: 'guest', name: prof.name || r.nama, fullName: r.nama, nim: nim };
        }
        finishLogin();
        return r;
    }
    window.__a9Rpc = rpc;
    window.__a9BioLogin = (nim, pw) => { if (L.busy) return Promise.resolve(null); L.busy = true; return doLogin(nim, pw).finally(() => { L.busy = false; }); };

    async function kirimKode(nim) {
        if (!RESET_MAIL_URL) { alert('Fitur kirim kode belum diaktifkan (RESET_MAIL_URL di script.js masih kosong). Hubungi admin.'); return; }
        let j;
        try {
            const resp = await fetch(RESET_MAIL_URL, { method: 'POST', body: JSON.stringify({ aksi: 'kirim_kode', nim: nim }) });
            j = await resp.json();
        } catch (e) { alert(ERR.offline); return; }
        if (!j || !j.ok) { alert(errText(j)); return; }
        L.sentTo = j.email_mask || 'emailmu';
        L.mode = 'reset2';
        if ($('a9l-kode')) $('a9l-kode').value = '';
        paint();
        if ($('a9l-kode')) $('a9l-kode').focus();
    }

    async function simpanReset(nim) {
        const kode = $('a9l-kode').value.trim(), p1 = $('a9l-pw1').value, p2 = $('a9l-pw2').value;
        if (!/^\d{6}$/.test(kode)) { alert('Kode terdiri dari 6 digit angka.'); return; }
        if (p1.length < MIN_PW) { alert(ERR.pw_pendek); return; }
        if (p1 !== p2) { alert('Ulangi password tidak sama.'); return; }
        const r = await rpc('a9_reset_pw', { p_nim: nim, p_kode: kode, p_pw_baru: p1 });
        if (!r.ok) { alert(errText(r)); return; }
        ['a9l-pw1', 'a9l-pw2', 'a9l-kode'].forEach(id => { $(id).value = ''; });
        L.mode = 'login'; paint();
        alert('Password berhasil diubah. Silakan login dengan password baru.');
    }
    function actionReset() {
        const nim = nimVal();
        return L.mode === 'reset1' ? kirimKode(nim) : simpanReset(nim);
    }

    window.handleLogin = function () {
        return guarded(async () => {
            try { await Promise.race([dbReady, new Promise(r => setTimeout(r, 1500))]); } catch (e) { }
            const nim = nimVal();
            if (!nim) { alert('Masukkan NIM.'); return; }
            if (!isAdminNim(nim) && !allowedUsers[nim]) { alert('Nomor Identitas tidak terdaftar!'); return; }
            if (L.mode === 'reset1' || L.mode === 'reset2') return actionReset();
            if (L.mode === 'idle' || L.mode === 'cek' || L.mode === 'err') { await refreshMode(); }
            if (L.mode === 'buat') return doBuat(nim);
            if (L.mode === 'login' || L.mode === 'admin') return doLogin(nim);
            if (L.mode === 'err') alert(L.err);
        });
    };

    // ---------------- profil ----------------
    const fullNameOf = () => (currentUser && (currentUser.fullName || (currentUser.nim && allowedUsers[currentUser.nim]))) || 'Admin Utama';
    function applyProfile() {
        if (!currentUser) return;
        currentUser.fullName = fullNameOf();
        const p = getProfile();
        currentUser.name = (p.name || '').trim() || currentUser.fullName;
        try { sessionStorage.setItem('portal_current_user', JSON.stringify(currentUser)); } catch (e) { }
        const ui = $('user-info');
        if (ui) ui.innerText = currentUser.name + ' (' + (currentUser.role === 'admin' ? 'Admin' : 'Mahasiswa') + ')';
    }
    const avatarHTML = (photo, name, cls) => photo
        ? '<img class="' + cls + '" src="' + esc(photo) + '" alt="">'
        : '<span class="' + cls + ' a9-avtx">' + esc((name || '?').trim().charAt(0).toUpperCase()) + '</span>';
    function mountButton() {
        if (!currentUser) return;
        const ui = $('user-info'); if (!ui) return;
        let btn = $('a9-set-btn');
        if (!btn) {
            btn = document.createElement('button');
            btn.id = 'a9-set-btn'; btn.type = 'button'; btn.className = 'btn btn-outline btn-sm';
            btn.setAttribute('aria-label', 'Pengaturan akun');
            btn.addEventListener('click', openSettings);
            ui.parentNode.insertBefore(btn, ui.nextSibling);
        }
        btn.innerHTML = avatarHTML(getProfile().photo, currentUser.name, 'a9-av') + '<span class="a9-lb">\u2699\ufe0f Pengaturan</span>';
    }
    const prevFinish = window.finishLogin;
    window.finishLogin = function () {
        applyProfile();
        const r = prevFinish.apply(this, arguments);
        try { applyProfile(); mountButton(); } catch (e) { console.error(e); }
        return r;
    };
    function resizePhoto(file) {
        return new Promise((res, rej) => {
            const img = new Image(), url = URL.createObjectURL(file);
            img.onload = () => {
                const S = 256, c = document.createElement('canvas'); c.width = c.height = S;
                const m = Math.min(img.width, img.height);
                c.getContext('2d').drawImage(img, (img.width - m) / 2, (img.height - m) / 2, m, m, 0, 0, S, S);
                URL.revokeObjectURL(url); res(c.toDataURL('image/jpeg', 0.85));
            };
            img.onerror = () => { URL.revokeObjectURL(url); rej(new Error('Gambar tidak bisa dibaca.')); };
            img.src = url;
        });
    }

    // ---------------- layar Pengaturan ----------------
    let overlay = null, draftPhoto, kkKode = '', kkTimer = null;   // draftPhoto: undefined = tetap, '' = dihapus, teks = foto baru
    const onKey = e => { if (e.key === 'Escape') closeSettings(); };
    function closeSettings() {
        if (!overlay) return;
        if (window.a9Notif) window.a9Notif.onPaint = null;
        hideKK();
        overlay.remove(); overlay = null;
        document.removeEventListener('keydown', onKey);
    }
    const msg = (id, text, ok) => { const e = $(id); if (!e) return; e.textContent = text || ''; e.className = 'a9s-msg' + (text ? (ok ? ' ok' : ' bad') : ''); };

    function paintNf() {
        const sw = $('a9s-nf'), tx = $('a9s-nf-txt'), tb = $('a9s-nf-test'); if (!sw || !tx) return;
        const N = window.a9Notif;
        if (!N) { sw.disabled = true; sw.checked = false; tx.textContent = 'Fitur notifikasi belum tersedia.'; return; }
        const s = N.state();
        let t = '', off = false;
        if (!s.hasKey) { t = 'Notifikasi belum disiapkan oleh admin.'; off = true; }
        else if (s.ios) { t = 'Di iPhone: ketuk tombol Bagikan lalu Tambah ke Layar Utama. Buka portal dari ikon itu, lalu aktifkan di sini.'; off = true; }
        else if (s.unsupported) { t = 'Browser ini belum mendukung notifikasi. Coba Chrome (Android) atau Safari terbaru.'; off = true; }
        else if (s.denied) { t = 'Notifikasi diblokir. Izinkan lewat pengaturan browser, lalu muat ulang halaman.'; off = true; }
        else if (s.active) t = 'Aktif. Jadwal masuk otomatis pukul 06.00 (hari ini) dan 19.00 (besok), walau portal tertutup.';
        else t = 'Terima jadwal kuliah tiap pagi dan malam tanpa perlu membuka portal.';
        sw.checked = !!s.active;
        sw.disabled = off || !!s.working;
        tx.textContent = s.working ? 'Memproses\u2026' : t;
        if (tb) tb.style.display = s.active ? '' : 'none';
    }

    // ---- panel admin: password mahasiswa (butuh kode khusus) ----
    function hideKK() {
        clearTimeout(kkTimer); kkTimer = null; kkKode = '';
        const l = $('a9s-kk-list'); if (l) l.innerHTML = '';
        const h = $('a9s-kk-hide'); if (h) h.style.display = 'none';
        const k = $('a9s-kk'); if (k) k.value = '';
    }
    function renderKK(rows) {
        const el = $('a9s-kk-list'); if (!el) return;
        el.innerHTML = '<div class="a9s-tw"><table class="a9s-tbl"><thead><tr><th>NIM</th><th>Nama</th><th>Email</th><th>Password</th><th></th></tr></thead><tbody>'
            + rows.map(x => '<tr><td>' + esc(x.nim) + '</td><td>' + esc(x.nama) + '</td><td>' + esc(x.email || '\u2014') + '</td><td><code>' + (x.password ? esc(x.password) : '\u2014') + '</code></td>'
                + '<td>' + (x.password ? '<button type="button" class="btn btn-outline btn-sm" data-rs="' + esc(x.nim) + '">Reset</button>' : '') + '</td></tr>').join('')
            + '</tbody></table></div>';
    }
    function kkErr(r) {
        if (r && r.alasan === 'salah') return r.sisa > 0 ? 'Kode khusus salah. Sisa percobaan: ' + r.sisa + '.' : 'Kode khusus salah. Dikunci sementara.';
        return errText(r);
    }
    async function loadKK(kode) {
        const r = await rpc('a9_admin_lihat', { p_kode: kode });
        if (!r.ok) { hideKK(); msg('a9s-kk-msg', kkErr(r), false); return; }
        kkKode = kode;
        renderKK(r.data || []);
        $('a9s-kk-hide').style.display = '';
        $('a9s-kk').value = '';
        msg('a9s-kk-msg', 'Tampil otomatis disembunyikan dalam 90 detik.', true);
        clearTimeout(kkTimer); kkTimer = setTimeout(() => { hideKK(); msg('a9s-kk-msg', 'Disembunyikan otomatis.', true); }, 90000);
    }

    async function openSettings() {
        if (!currentUser) return;
        closeSettings();
        draftPhoto = undefined;
        const guest = currentUser.role === 'guest', admin = currentUser.role === 'admin', nim = currentUser.nim || '';
        const prof = getProfile();
        let built = new Date(APP_BUILD + 'T00:00:00');
        built = isNaN(built) ? APP_BUILD : built.toLocaleDateString('id-ID', { day: 'numeric', month: 'long', year: 'numeric' });

        overlay = document.createElement('div');
        overlay.id = 'a9-set'; overlay.setAttribute('role', 'dialog'); overlay.setAttribute('aria-modal', 'true'); overlay.setAttribute('aria-label', 'Pengaturan');
        overlay.innerHTML = '<div class="a9s-sheet">'
            + '<div class="a9s-top"><h3>\u2699\ufe0f Pengaturan</h3><button type="button" class="btn btn-outline btn-sm" id="a9s-close">Tutup</button></div>'

            + '<section class="a9s-card"><h4>Profil</h4>'
            + '<div class="a9s-prof"><div id="a9s-av">' + avatarHTML(prof.photo, currentUser.name, 'a9s-avimg') + '</div>'
            + '<div class="a9s-prof-b"><label class="btn btn-outline btn-sm" for="a9s-photo">Ganti foto</label><input type="file" id="a9s-photo" accept="image/*" hidden>'
            + '<button type="button" class="btn btn-outline btn-sm" id="a9s-rmphoto">Hapus foto</button></div></div>'
            + '<div class="form-group"><label for="a9s-name">Nama tampilan</label><input type="text" id="a9s-name" class="modern-input" maxlength="40" value="' + esc(prof.name || '') + '" placeholder="' + esc(fullNameOf()) + '"></div>'
            + (guest ? '<div class="a9s-row"><span>NIM</span><b>' + esc(nim) + '</b></div>' : '')
            + '<div class="a9s-row"><span>Peran</span><b>' + (guest ? 'Mahasiswa' : 'Admin') + '</b></div>'
            + '<p class="a9s-hint">Kosongkan nama untuk memakai nama asli (' + esc(fullNameOf()) + '). Nama dan foto tersimpan di perangkat ini.</p>'
            + '<button type="button" class="btn btn-primary btn-sm" id="a9s-saveprof">Simpan profil</button><div id="a9s-prof-msg" class="a9s-msg"></div></section>'

            + (guest ? '<section class="a9s-card"><h4>Ganti password</h4>'
                + '<div class="form-group"><label for="a9s-pw0">Password sekarang</label><input type="password" id="a9s-pw0" class="modern-input" autocomplete="current-password"></div>'
                + '<div class="form-group"><label for="a9s-pw1">Password baru</label><input type="password" id="a9s-pw1" class="modern-input" autocomplete="new-password" placeholder="Minimal ' + MIN_PW + ' karakter"></div>'
                + '<div class="form-group"><label for="a9s-pw2">Ulangi password baru</label><input type="password" id="a9s-pw2" class="modern-input" autocomplete="new-password"></div>'
                + '<button type="button" class="btn btn-primary btn-sm" id="a9s-savepw">Ganti password</button><div id="a9s-pw-msg" class="a9s-msg"></div></section>'

                + '<section class="a9s-card"><h4>Email pemulihan</h4>'
                + '<div class="a9s-row"><span>Email sekarang</span><b id="a9s-em-now">\u2026</b></div>'
                + '<p class="a9s-hint">Kode reset password dikirim ke email ini. Pastikan masih aktif.</p>'
                + '<div class="form-group"><label for="a9s-em1">Email baru</label><input type="email" id="a9s-em1" class="modern-input" autocomplete="email" placeholder="nama@email.com"></div>'
                + '<div class="form-group"><label for="a9s-em-pw">Password sekarang</label><input type="password" id="a9s-em-pw" class="modern-input" autocomplete="current-password"></div>'
                + '<button type="button" class="btn btn-primary btn-sm" id="a9s-em-save">Simpan email</button><div id="a9s-em-msg" class="a9s-msg"></div></section>' : '')

            + '<section class="a9s-card"><h4>Notifikasi</h4>'
            + '<div class="a9s-nf"><div class="a9s-nf-t"><b>Notifikasi jadwal harian</b><small id="a9s-nf-txt"></small></div>'
            + '<label class="a9s-sw"><input type="checkbox" id="a9s-nf" aria-label="Notifikasi jadwal harian"><span></span></label></div>'
            + '<button type="button" class="btn btn-outline btn-sm" id="a9s-nf-test" style="display:none">Coba tampilan notifikasi</button></section>'

            + (admin ? '<section class="a9s-card"><h4>Panel admin: password mahasiswa</h4>'
                + '<p class="a9s-hint">Masukkan kode khusus untuk melihat password. Data hanya tampil di layar ini dan disembunyikan otomatis setelah 90 detik. Tombol Reset mengosongkan password mahasiswa supaya ia bisa membuat yang baru.</p>'
                + '<div class="form-group"><input type="password" id="a9s-kk" class="modern-input" placeholder="Kode khusus" autocomplete="off"></div>'
                + '<div class="a9s-act"><button type="button" class="btn btn-primary btn-sm" id="a9s-kk-go">Tampilkan password</button>'
                + '<button type="button" class="btn btn-outline btn-sm" id="a9s-kk-hide" style="display:none">Sembunyikan</button></div>'
                + '<div id="a9s-kk-msg" class="a9s-msg"></div><div id="a9s-kk-list"></div></section>' : '')

            + '<section class="a9s-card"><h4>Tentang web</h4>'
            + '<div class="a9s-row"><span>Versi web sekarang</span><b>v' + esc(APP_VERSION) + '</b></div>'
            + '<div class="a9s-row"><span>Tanggal rilis</span><b>' + esc(built) + '</b></div>'
            + (window.A9Versi ? '<div class="form-group" style="margin-top:10px;"><label for="a9s-ver">Versi yang dijalankan</label><select id="a9s-ver" class="modern-input">' + window.A9Versi.opsiHtml() + '</select><p class="a9s-hint">Kalau versi terbaru bermasalah, pilih versi lama. Pilihanmu tersimpan di perangkat ini.</p>' + ((typeof currentUser !== 'undefined' && currentUser && currentUser.role === 'admin' && window.A9Versi.bisaDihapus && window.A9Versi.bisaDihapus.length) ? '<p class="a9s-hint">Admin: file versi lama ini sudah keluar dari daftar dan boleh dihapus dari hosting: ' + window.A9Versi.bisaDihapus.map(esc).join(', ') + '</p>' : '') + '</div>' : '')
            + '<div class="a9s-act"><button type="button" class="btn btn-outline btn-sm" id="a9s-reload">Muat ulang versi terbaru</button><button type="button" class="btn btn-outline btn-sm" id="a9s-net">Tes koneksi</button><button type="button" class="btn btn-outline btn-sm" id="a9s-err">Salin catatan error</button>'
            + '<button type="button" class="btn btn-outline btn-sm" id="a9s-logout">Keluar</button></div></section>'
            + '</div>';
        document.body.appendChild(overlay);
        document.addEventListener('keydown', onKey);
        overlay.addEventListener('click', e => { if (e.target === overlay) closeSettings(); });
        $('a9s-close').onclick = closeSettings;

        // profil (disimpan di perangkat ini)
        const setAv = () => { $('a9s-av').innerHTML = avatarHTML(draftPhoto === undefined ? prof.photo : draftPhoto, $('a9s-name').value.trim() || fullNameOf(), 'a9s-avimg'); };
        $('a9s-name').addEventListener('input', setAv);
        $('a9s-photo').addEventListener('change', async e => {
            const f = e.target.files && e.target.files[0]; if (!f) return;
            try { draftPhoto = await resizePhoto(f); setAv(); msg('a9s-prof-msg', 'Foto dipilih. Klik Simpan profil.', true); }
            catch (err) { msg('a9s-prof-msg', err.message, false); }
            e.target.value = '';
        });
        $('a9s-rmphoto').onclick = () => { draftPhoto = ''; setAv(); msg('a9s-prof-msg', 'Foto dihapus. Klik Simpan profil.', true); };
        $('a9s-saveprof').onclick = () => {
            const np = { name: $('a9s-name').value.trim().slice(0, 40), photo: draftPhoto === undefined ? prof.photo : draftPhoto };
            if (!np.photo) delete np.photo;
            if (!ls.set(profKey(), JSON.stringify(np))) { msg('a9s-prof-msg', 'Gagal menyimpan (penyimpanan browser penuh atau mode privat).', false); return; }
            prof.name = np.name; prof.photo = np.photo; draftPhoto = undefined;
            applyProfile(); mountButton();
            try { renderAll(); } catch (e) { }
            msg('a9s-prof-msg', 'Profil disimpan.', true);
        };

        if (guest) {
            // ganti password (diperiksa server)
            $('a9s-savepw').onclick = async () => {
                const a = $('a9s-pw0').value, b = $('a9s-pw1').value, c = $('a9s-pw2').value;
                if (!a) { msg('a9s-pw-msg', 'Isi password sekarang.', false); return; }
                if (b.length < MIN_PW) { msg('a9s-pw-msg', ERR.pw_pendek, false); return; }
                if (b !== c) { msg('a9s-pw-msg', 'Ulangi password baru tidak sama.', false); return; }
                const btn = $('a9s-savepw'); btn.disabled = true; msg('a9s-pw-msg', 'Memproses\u2026', true);
                const r = await rpc('a9_ganti_pw', { p_nim: nim, p_lama: a, p_baru: b });
                btn.disabled = false;
                if (!r.ok) { msg('a9s-pw-msg', errText(r), false); return; }
                msg('a9s-pw-msg', 'Password berhasil diganti. Pakai password baru saat login berikutnya.', true);
                ['a9s-pw0', 'a9s-pw1', 'a9s-pw2'].forEach(id => { $(id).value = ''; });
            };
            // email pemulihan
            rpc('a9_status', { p_nim: nim }).then(r => { const e = $('a9s-em-now'); if (e) e.textContent = (r && r.email_mask) || 'belum diisi'; });
            $('a9s-em-save').onclick = async () => {
                const em = $('a9s-em1').value.trim(), pw = $('a9s-em-pw').value;
                if (!em) { msg('a9s-em-msg', 'Isi email baru.', false); return; }
                if (!pw) { msg('a9s-em-msg', 'Isi password sekarang.', false); return; }
                const btn = $('a9s-em-save'); btn.disabled = true; msg('a9s-em-msg', 'Memproses\u2026', true);
                const r = await rpc('a9_ganti_email', { p_nim: nim, p_pw: pw, p_email: em });
                btn.disabled = false;
                if (!r.ok) { msg('a9s-em-msg', errText(r), false); return; }
                if ($('a9s-em-now')) $('a9s-em-now').textContent = r.email_mask || '';
                $('a9s-em1').value = ''; $('a9s-em-pw').value = '';
                msg('a9s-em-msg', 'Email pemulihan disimpan.', true);
            };
        }

        // notifikasi
        const N = window.a9Notif;
        if (N) {
            N.onPaint = paintNf;
            $('a9s-nf').addEventListener('change', e => { if (e.target.checked) N.enable(); else N.disable(); });
            $('a9s-nf-test').onclick = () => N.test();
        }
        paintNf();

        // panel admin
        if (admin) {
            const go = async () => {
                const k = $('a9s-kk').value;
                if (!k) { msg('a9s-kk-msg', 'Isi kode khusus.', false); return; }
                const btn = $('a9s-kk-go'); btn.disabled = true; msg('a9s-kk-msg', 'Memproses\u2026', true);
                await loadKK(k);
                btn.disabled = false;
            };
            $('a9s-kk-go').onclick = go;
            $('a9s-kk').addEventListener('keypress', e => { if (e.key === 'Enter') go(); });
            $('a9s-kk-hide').onclick = () => { hideKK(); msg('a9s-kk-msg', '', true); };
            $('a9s-kk-list').addEventListener('click', async e => {
                const b = e.target.closest('[data-rs]'); if (!b || !kkKode) return;
                if (!confirm('Kosongkan password ' + b.dataset.rs + '? Mahasiswa itu harus membuat password baru saat login berikutnya.')) return;
                const r = await rpc('a9_admin_reset', { p_kode: kkKode, p_nim: b.dataset.rs });
                if (!r.ok) { msg('a9s-kk-msg', kkErr(r), false); return; }
                await loadKK(kkKode);
                msg('a9s-kk-msg', 'Password ' + b.dataset.rs + ' dikosongkan.', true);
            });
        }

        // tentang
        const netBtn = $('a9s-net');
        if (netBtn) netBtn.onclick = async () => {
            if (!supabaseClient) { alert('Server belum terhubung (pustaka Supabase gagal dimuat). Periksa internet lalu muat ulang halaman.'); return; }
            netBtn.disabled = true; const t0 = Date.now(); let msg;
            try {
                const r = await a9WithTimeout(supabaseClient.from('portal_db').select('key').limit(1), 15000), ms = Date.now() - t0;
                msg = r.error ? 'Server menjawab dengan error: ' + (r.error.message || r.error.code) : 'Server terhubung. Waktu jawab: ' + ms + ' ms' + (ms > 3000 ? ' (lambat)' : '');
            } catch (e) { msg = 'Tidak ada jawaban dari server dalam 15 detik. Periksa internet, atau proyek Supabase mungkin sedang tidur/dijeda.'; }
            netBtn.disabled = false; alert(msg);
        };
        const errBtn = $('a9s-err');
        if (errBtn) errBtn.onclick = async () => {
            const t = window.__a9ErrLog ? window.__a9ErrLog.text() : '';
            try { await navigator.clipboard.writeText(t || 'Tidak ada error tercatat.'); alert(t ? 'Catatan error disalin. Kirim ke admin/pengembang.' : 'Tidak ada error tercatat.'); } catch (e) { prompt('Salin catatan error ini:', t); }
        };
        const verSel = $('a9s-ver'); if (verSel) verSel.onchange = () => window.A9Versi.pilih(verSel.value);
        $('a9s-reload').onclick = async () => {
            try { const r = navigator.serviceWorker && await navigator.serviceWorker.getRegistration(); if (r) await r.update(); } catch (e) { }
            location.reload();
        };
        $('a9s-logout').onclick = () => { closeSettings(); window.handleLogout(); };
    }
    window.openSettings = openSettings;

    // ---------------- gaya ----------------
    const css = document.createElement('style');
    css.textContent = `
label[for="login-role"] { display: none !important; }
#a9l-box { margin-top: 4px; }
#a9l-box .a9l-note { font-size: 13px; color: var(--text-muted); margin: 0 0 10px; text-align: left !important; line-height: 1.45; }
#a9l-box .a9l-show { display: flex; align-items: center; gap: 8px; font-size: 13px; color: var(--text-muted); margin: 2px 0 10px; cursor: pointer; }
#a9l-box #a9l-btn { margin-bottom: 8px; }
#a9l-box .a9l-links { display: flex; flex-wrap: wrap; gap: 6px 16px; font-size: 13px; margin-bottom: 6px; }
#a9l-box .a9l-links a { color: var(--primary); }
#a9-set-btn { display: inline-flex !important; align-items: center; gap: 6px; width: auto !important; margin-left: 8px; }
.a9-av { width: 24px; height: 24px; border-radius: 50%; object-fit: cover; flex: none; }
.a9-avtx { display: inline-flex; align-items: center; justify-content: center; background: var(--primary); color: #fff; font-weight: 700; font-size: 13px; }
body.cbt-locked #a9-set-btn { display: none !important; }
@media (max-width: 560px) { #a9-set-btn .a9-lb { display: none; } #a9-set-btn { padding: 4px 8px; } }
#a9-set { position: fixed; inset: 0; z-index: 100000; background: rgba(0,0,0,.45); display: flex; align-items: flex-start; justify-content: center; overflow-y: auto; padding: 16px 12px calc(24px + env(safe-area-inset-bottom)); }
#a9-set .a9s-sheet { width: 100%; max-width: 560px; background: var(--bg-base); color: var(--text-main); border: 1px solid var(--border-color); border-radius: 18px; padding: 14px; box-shadow: 0 20px 50px rgba(0,0,0,.3); }
#a9-set .a9s-top { display: flex; align-items: center; justify-content: space-between; margin-bottom: 10px; }
#a9-set .a9s-top h3 { margin: 0; font-size: 18px; }
#a9-set .a9s-card { background: var(--bg-card); border: 1px solid var(--border-color); border-radius: 14px; padding: 14px; margin-bottom: 12px; }
#a9-set .a9s-card h4 { margin: 0 0 10px; font-size: 15px; }
#a9-set .a9s-prof { display: flex; align-items: center; gap: 14px; margin-bottom: 12px; }
#a9-set .a9s-prof-b { display: flex; gap: 8px; flex-wrap: wrap; }
#a9-set .a9s-avimg { width: 64px; height: 64px; border-radius: 50%; object-fit: cover; display: inline-flex; font-size: 26px; }
#a9-set .a9s-row { display: flex; justify-content: space-between; gap: 12px; padding: 7px 0; border-bottom: 1px dashed var(--border-color); font-size: 14px; }
#a9-set .a9s-row span { color: var(--text-muted); }
#a9-set .a9s-hint { font-size: 12.5px; color: var(--text-muted); margin: 8px 0 10px; line-height: 1.45; }
#a9-set .form-group { margin-bottom: 10px; }
#a9-set .a9s-msg { font-size: 13px; margin-top: 8px; }
#a9-set .a9s-msg.ok { color: var(--primary); }
#a9-set .a9s-msg.bad { color: #c0392b; }
#a9-set .a9s-nf { display: flex; align-items: center; justify-content: space-between; gap: 14px; margin-bottom: 10px; }
#a9-set .a9s-nf-t b { display: block; font-size: 14px; }
#a9-set .a9s-nf-t small { display: block; color: var(--text-muted); font-size: 12.5px; line-height: 1.4; margin-top: 2px; }
#a9-set .a9s-sw { position: relative; flex: none; width: 46px; height: 26px; }
#a9-set .a9s-sw input { opacity: 0; width: 100%; height: 100%; position: absolute; inset: 0; margin: 0; cursor: pointer; z-index: 1; }
#a9-set .a9s-sw span { position: absolute; inset: 0; background: var(--border-color); border-radius: 26px; transition: background .2s; }
#a9-set .a9s-sw span::before { content: ''; position: absolute; width: 20px; height: 20px; left: 3px; top: 3px; background: #fff; border-radius: 50%; transition: transform .2s; box-shadow: 0 1px 3px rgba(0,0,0,.3); }
#a9-set .a9s-sw input:checked + span { background: var(--primary); }
#a9-set .a9s-sw input:checked + span::before { transform: translateX(20px); }
#a9-set .a9s-sw input:disabled { cursor: not-allowed; }
#a9-set .a9s-sw input:disabled + span { opacity: .5; }
#a9-set .a9s-act { display: flex; gap: 8px; flex-wrap: wrap; margin-top: 12px; }
#a9-set .a9s-tw { overflow-x: auto; margin-top: 10px; }
#a9-set .a9s-tbl { width: 100%; border-collapse: collapse; font-size: 12.5px; }
#a9-set .a9s-tbl th, #a9-set .a9s-tbl td { text-align: left; padding: 6px 8px; border-bottom: 1px solid var(--border-color); vertical-align: middle; }
#a9-set .a9s-tbl code { font-family: ui-monospace, Menlo, Consolas, monospace; background: var(--primary-light, rgba(0,0,0,.06)); padding: 2px 6px; border-radius: 6px; word-break: break-all; }
`;
    document.head.appendChild(css);

    // ---------------- pemasangan ----------------
    function init() {
        userOnlyLayout();
        prepareForm();
        const n = nimEl();
        if (n && !n.dataset.a9pw) { n.dataset.a9pw = '1'; n.addEventListener('input', onNim); n.addEventListener('change', onNim); }
        buildBox();
        prepareForm();
        if (n && !n.dataset.a9last) {   // cadangan bila browser tidak menawarkan simpan sandi: ingat NIM terakhir di perangkat ini
            n.dataset.a9last = '1';
            const last = ls.get(LAST_NIM);
            if (last && !n.value) { n.value = last; onNim(); }
        }
        const ui = $('user-info');
        if (ui && !ui.dataset.a9set) { ui.dataset.a9set = '1'; ui.style.cursor = 'pointer'; ui.addEventListener('click', openSettings); }
    }
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();
    setTimeout(init, 450);   // sesudah "hardenLogin" (Bagian 17) selesai, supaya inputmode & tampilan tidak ditimpa
})();

// ==========================================================================
// BAGIAN 23 - PENGUMUMAN SEBAGAI PUSAT INFO + TEMPLATE PERUBAHAN SPESIFIK + BERANDA HP LEBIH LEGA + PENGATURAN BARU
//   TEMPEL DI PALING BAWAH script.js, tanpa menghapus apa pun.
//   1) Pengumuman: kartu baru yang rapi (jenis berwarna, label BARU, ringkas + "Selengkapnya", filter jenis).
//      Baris perubahan tampil spesifik: "Jam: 07.50 -> 09.40" (lama dicoret, baru ditebalkan), BARU, atau DIHAPUS.
//   2) Pengingat & Info (daftar lama + form lama) dihilangkan, karena sudah masuk ke Pengumuman.
//      Kartu "Jadwal" di Beranda hanya berisi Hari ini & Besok (deadline tugas sudah ada di Pengumuman).
//   3) Admin: "Template perubahan / update" - pilih apa yang diubah, isi bagian + sebelum + sesudah.
//      Edit jadwal lewat editor otomatis menulis pengumuman yang menyebut persis apa yang berubah.
//   4) Beranda HP: jadwal bisa dilipat, pengumuman naik ke atas, jalan pintas satu baris.
//   5) Pengaturan: tampilan bottom-sheet, bagian bisa dibuka-tutup, ada pilihan tema.
// ==========================================================================
(function () {
    'use strict';
    const $ = id => document.getElementById(id);
    const esc = x => String(x == null ? '' : x).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
    const isAdmin = () => !!currentUser && currentUser.role === 'admin';
    const clone = o => JSON.parse(JSON.stringify(o));
    const sod = d => new Date(d.getFullYear(), d.getMonth(), d.getDate());
    const isMobile = () => window.innerWidth <= 768;
    const stripEmoji = s => String(s || '').replace(/^[\s\u200d\ufe0f\u2190-\u2bff\u{1F000}-\u{1FAFF}]+/u, '');
    const MK = { chg: '\u2022', add: '\uff0b', del: '\u2715' };   // penanda baris: berubah / ditambah / dihapus
    const ARROW = ' \u2192 ';

    // Popup "pengingat" saat login tidak dipakai lagi (isinya sudah ada di Pengumuman)
    try { sessionStorage.setItem('a9_rem_shown', '1'); } catch (e) { }

    // ======================================================================
    // CSS
    // ======================================================================
    const css = document.createElement('style');
    css.id = 'a9-b23';
    css.textContent = `
/* ---------- Pengingat & Info lama disembunyikan (sudah jadi satu dengan Pengumuman) ---------- */
#reminder-list, #jadwal-update-list, #smart-rem { display: none !important; }
[onclick*="addReminder"], [onclick*="addJadwalUpdateWithFile"] { display: none !important; }
.grid-2-1:has(#pengumuman-list) { grid-template-columns: minmax(0, 1fr) !important; }

/* ---------- Pengumuman ---------- */
.an-bar { display: flex; gap: 6px; overflow-x: auto; padding: 2px 0 10px; scrollbar-width: none; -webkit-overflow-scrolling: touch; }
.an-bar::-webkit-scrollbar { display: none; }
.an-chip { flex: none; border: 1px solid var(--border-color); background: var(--bg-card); color: var(--text-main); border-radius: 999px; padding: 6px 12px; font: inherit; font-size: 13px; font-weight: 600; cursor: pointer; min-height: 0; white-space: nowrap; }
.an-chip i { font-style: normal; opacity: .7; margin-left: 4px; font-weight: 700; }
.an-chip.on { background: var(--primary); border-color: var(--primary); color: var(--on-primary, #fff); }
.an-card { --ac: var(--primary); position: relative; background: var(--bg-card); border: 1px solid var(--border-color); border-left: 4px solid var(--ac); border-radius: 14px; padding: 12px 14px; margin-bottom: 10px; }
.an-card.k-jadwal { --ac: #3b82f6; } .an-card.k-tugas { --ac: #f59e0b; } .an-card.k-ujian { --ac: #ef4444; }
.an-card.k-materi, .an-card.k-file { --ac: #10b981; } .an-card.k-penting { --ac: #dc2626; background: rgba(220, 38, 38, .06); }
.an-top { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; font-size: 12px; color: var(--text-muted); margin-bottom: 6px; }
.an-kind { display: inline-flex; align-items: center; gap: 4px; font-weight: 700; color: var(--ac); background: color-mix(in srgb, var(--ac) 14%, transparent); border-radius: 999px; padding: 2px 9px; }
.an-new { background: #ef4444; color: #fff; border-radius: 999px; padding: 1px 8px; font-size: 11px; font-weight: 800; }
.an-t { margin: 0 0 6px; font-size: 15.5px; line-height: 1.35; color: var(--text-main); overflow-wrap: anywhere; font-weight: 700; }
.an-lead, .an-tail { margin: 0 0 8px; font-size: 13.5px; color: var(--text-muted); white-space: pre-line; overflow-wrap: anywhere; line-height: 1.5; }
.an-card.fold .an-lead { display: -webkit-box; -webkit-line-clamp: 3; -webkit-box-orient: vertical; overflow: hidden; }
.an-rows { display: grid; gap: 6px; margin: 0 0 8px; }
.an-r { display: grid; grid-template-columns: minmax(84px, 32%) minmax(0, 1fr); gap: 4px 10px; font-size: 13.5px; padding: 7px 10px; border-radius: 10px; background: var(--bg-base); align-items: start; }
.an-r.nolab { grid-template-columns: minmax(0, 1fr); }
.an-r .l { color: var(--text-muted); font-weight: 600; overflow-wrap: anywhere; }
.an-r .v { overflow-wrap: anywhere; min-width: 0; }
.an-r.chg .v s { color: var(--text-muted); text-decoration-color: #ef4444; }
.an-r.chg .v .ar { color: var(--text-muted); margin: 0 5px; }
.an-r.chg .v b { background: rgba(16, 185, 129, .18); border-radius: 6px; padding: 0 5px; }
.an-r.add { background: rgba(16, 185, 129, .1); } .an-r.del { background: rgba(239, 68, 68, .09); }
.an-r .tg { display: inline-block; font-size: 10.5px; font-weight: 800; letter-spacing: .3px; border-radius: 6px; padding: 1px 6px; margin-right: 6px; vertical-align: middle; color: #fff; }
.an-r.add .tg { background: #10b981; } .an-r.del .tg { background: #ef4444; }
.an-r.del .dt { text-decoration: line-through; text-decoration-color: #ef4444; color: var(--text-muted); }
.an-rest { font-size: 12.5px; color: var(--text-muted); margin: -2px 0 8px; }
.an-foot { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; margin-top: 4px; }
.an-dl { font-size: 12.5px; color: var(--text-muted); font-weight: 600; } .an-dl.hot { color: #ef4444; }
.an-acts { display: flex; gap: 6px; margin-left: auto; flex-wrap: wrap; }
.an-btn { border: 1px solid var(--border-color); background: var(--bg-base); color: var(--text-main); border-radius: 999px; padding: 5px 12px; font: inherit; font-size: 12.5px; font-weight: 600; cursor: pointer; min-height: 0; text-decoration: none; display: inline-flex; align-items: center; }
.an-btn.danger { color: #dc2626; }
.an-empty { text-align: center; padding: 22px 10px; color: var(--text-muted); }
.an-more { width: 100%; border: 1px dashed var(--border-color); background: transparent; color: var(--text-main); border-radius: 12px; padding: 10px; font: inherit; font-size: 13.5px; font-weight: 600; cursor: pointer; min-height: 0; }

/* ---------- Template perubahan (admin) ---------- */
.ut-tabs { display: flex; gap: 6px; margin: 0 0 10px; }
.ut-tab { flex: 1; border: 1px solid var(--border-color); background: var(--bg-card); color: var(--text-main); border-radius: 12px; padding: 9px 8px; font: inherit; font-size: 13.5px; font-weight: 700; cursor: pointer; min-height: 0; }
.ut-tab.on { background: var(--primary); border-color: var(--primary); color: var(--on-primary, #fff); }
.ut-box { border: 1.5px dashed var(--primary); border-radius: 16px; padding: 14px; margin-bottom: 16px; background: var(--primary-light); }
.ut-h { display: block; font-weight: 800; margin-bottom: 10px; }
.ut-l { display: block; font-size: 12.5px; font-weight: 700; color: var(--text-muted); margin: 6px 0 4px; }
.ut-l small { font-weight: 500; }
.ut-g2 { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; }
.ut-box .modern-input { margin-bottom: 8px; width: 100%; box-sizing: border-box; }
.ut-chips { display: flex; gap: 6px; flex-wrap: wrap; margin-bottom: 8px; }
.ut-chips button { border: 1px solid var(--border-color); background: var(--bg-card); color: var(--text-main); border-radius: 999px; padding: 4px 11px; font: inherit; font-size: 12.5px; cursor: pointer; min-height: 0; }
.ut-row { background: var(--bg-card); border: 1px solid var(--border-color); border-radius: 12px; padding: 8px; margin-bottom: 8px; }
.ut-r1 { display: grid; grid-template-columns: 112px minmax(0, 1fr) auto; gap: 6px; align-items: center; }
.ut-r2 { display: grid; grid-template-columns: minmax(0, 1fr) auto minmax(0, 1fr); gap: 6px; align-items: center; margin-top: 6px; }
.ut-r2.one { grid-template-columns: minmax(0, 1fr); }
.ut-row .modern-input { margin: 0; min-width: 0; }
.ut-row .ar { color: var(--text-muted); font-weight: 700; }
.ut-rm { border: 0; background: transparent; color: #dc2626; font-size: 16px; cursor: pointer; padding: 4px 8px; min-height: 0; }
.ut-prev { background: var(--bg-base); border: 1px solid var(--border-color); border-radius: 14px; padding: 10px; margin-bottom: 10px; }
.ut-prev .an-card { margin-bottom: 0; }
.ut-prev .hint { margin: 0; color: var(--text-muted); font-size: 13px; }
.ut-acts { display: flex; gap: 8px; flex-wrap: wrap; }
@media (max-width: 560px) { .ut-g2 { grid-template-columns: 1fr; } .ut-r1 { grid-template-columns: 96px minmax(0, 1fr) auto; } .ut-r2 { grid-template-columns: minmax(0, 1fr); } .ut-r2 .ar { display: none; } }

/* ---------- Kartu jadwal di Beranda: bisa dilipat ---------- */
#jb-ticker .jb-head > span:first-child { display: flex; flex-direction: column; min-width: 0; gap: 1px; }
#jb-sum { display: none; font-weight: 500; font-size: 12px; opacity: .92; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
#jb-ticker.jb-fold #jb-sum { display: block; }
#jb-ticker.jb-fold #jb-track { display: none; }
#jb-fold { transition: transform .2s; }
#jb-ticker.jb-fold #jb-fold { transform: rotate(-90deg); }

/* ---------- HP: Beranda lebih lega ---------- */
@media (max-width: 768px) {
  #a9-quick { margin-bottom: 10px; }
  #a9-quick h4 { display: none; }
  #a9-quick .qk-grid { grid-template-columns: repeat(4, 1fr); gap: 6px; }
  #a9-quick .qk { align-items: center; text-align: center; padding: 8px 2px; border-radius: 12px; }
  #a9-quick .qk small { display: none; }
  #a9-quick .qk b { font-size: 12px; }
  #a9-quick .qk .qi { font-size: 20px; }
  #a9-notif.ok { display: none !important; }
  #a9-notif { padding: 8px 10px; margin-bottom: 8px; }
  #a9-notif .nf-ico { font-size: 18px; }
  #a9-notif .nf-tx small { font-size: 12px; }
  #jb-ticker { margin-bottom: 10px; }
  #jb-view { display: none; }
  .an-card { padding: 11px 12px; }
  .an-t { font-size: 15px; }
}

/* ---------- Pengaturan akun ---------- */
#a9-set .a9s-top { position: sticky; top: 0; z-index: 3; background: var(--bg-base); padding: 12px 0 8px; margin: 0 0 6px; }
#a9-set .a9s-hero { display: flex; align-items: center; gap: 14px; padding: 14px; margin-bottom: 4px; border-radius: 16px; background: var(--primary-light); border: 1px solid var(--border-color); }
#a9-set .a9s-hero-av { flex: none; width: 54px; height: 54px; border-radius: 50%; overflow: hidden; display: inline-flex; align-items: center; justify-content: center; background: var(--primary); color: var(--on-primary, #fff); font-size: 22px; font-weight: 800; }
#a9-set .a9s-hero-av img { width: 100%; height: 100%; object-fit: cover; }
#a9-set .a9s-hero b { display: block; font-size: 16px; overflow-wrap: anywhere; }
#a9-set .a9s-hero small { display: block; color: var(--text-muted); font-size: 12.5px; margin-top: 2px; }
#a9-set .a9s-grp { font-size: 11.5px; font-weight: 800; letter-spacing: .6px; text-transform: uppercase; color: var(--text-muted); margin: 14px 4px 6px; }
#a9-set .a9s-card { padding: 0 !important; overflow: hidden; margin-bottom: 8px !important; }
#a9-set .a9s-hd { display: flex; align-items: center; gap: 12px; width: 100%; padding: 12px 14px; border: 0; background: transparent; color: var(--text-main); font: inherit; text-align: left; cursor: pointer; min-height: 0; }
#a9-set .a9s-hd .ic { flex: none; width: 34px; height: 34px; border-radius: 10px; display: inline-flex; align-items: center; justify-content: center; background: var(--primary-light); font-size: 17px; }
#a9-set .a9s-hd .tx { flex: 1; min-width: 0; }
#a9-set .a9s-hd .tx b { display: block; font-size: 14.5px; }
#a9-set .a9s-hd .tx small { display: block; color: var(--text-muted); font-size: 12.5px; }
#a9-set .a9s-hd .chev { flex: none; color: var(--text-muted); transition: transform .2s; }
#a9-set .a9s-card.open .a9s-hd .chev { transform: rotate(90deg); }
#a9-set .a9s-bd { display: none; padding: 12px 14px 14px; border-top: 1px solid var(--border-color); }
#a9-set .a9s-card.open .a9s-bd { display: block; }
#a9-set .a9s-th { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 8px; }
#a9-set .a9s-th button { border: 2px solid var(--border-color); background: var(--bg-base); color: var(--text-main); border-radius: 12px; padding: 8px 4px; font: inherit; font-size: 12.5px; font-weight: 600; cursor: pointer; min-height: 0; display: flex; flex-direction: column; align-items: center; gap: 6px; }
#a9-set .a9s-th button.on { border-color: var(--primary); background: var(--primary-light); }
#a9-set .a9s-th .sw { width: 34px; height: 22px; border-radius: 7px; border: 1px solid rgba(0, 0, 0, .15); }
@media (max-width: 768px) {
  #a9-set { align-items: flex-end !important; padding: 0 !important; }
  #a9-set .a9s-sheet { max-width: none !important; border-radius: 20px 20px 0 0 !important; max-height: 92vh; overflow-y: auto; padding: 0 12px calc(16px + env(safe-area-inset-bottom)) !important; animation: a9up .22s ease; }
}
@keyframes a9up { from { transform: translateY(26px); opacity: .5; } to { transform: none; opacity: 1; } }
#admin-settings-modal > div { max-height: 90vh; overflow-y: auto; }
`;
    document.head.appendChild(css);

    // ======================================================================
    // 1) PENGUMUMAN: kartu baru
    // ======================================================================
    const KM = {
        info: ['\ud83d\udce2', 'Pengumuman'], tugas: ['\ud83d\udcdd', 'Tugas'], materi: ['\ud83d\udcda', 'Materi'], file: ['\ud83d\udcda', 'Berkas baru'],
        jadwal: ['\ud83d\uddd3\ufe0f', 'Jadwal'], ujian: ['\ud83d\udccc', 'Ujian / Kegiatan'], penting: ['\u26a0\ufe0f', 'Penting']
    };
    const FG = [['all', 'Semua'], ['jadwal', 'Jadwal'], ['tugas', 'Tugas'], ['ujian', 'Ujian'], ['materi', 'Materi'], ['penting', 'Penting'], ['info', 'Info']];
    const grpOf = k => k === 'file' ? 'materi' : (KM[k] ? k : 'info');
    const S = { filter: 'all', limit: 0, open: {} };
    const tsOf = p => Date.parse(p.tgl) || p.ts || p.id || 0;
    const pageSize = () => isMobile() ? 3 : 5;

    function rel(ts) {
        const s = Math.max(0, (Date.now() - ts) / 1000);
        if (s < 60) return 'baru saja';
        if (s < 3600) return Math.floor(s / 60) + ' mnt lalu';
        if (s < 86400) return Math.floor(s / 3600) + ' jam lalu';
        if (s < 7 * 86400) return Math.floor(s / 86400) + ' hari lalu';
        return new Date(ts).toLocaleDateString('id-ID', { day: 'numeric', month: 'short' });
    }

    // Pecah isi pengumuman: kalimat pembuka, baris rincian (diawali \u2022 / \uff0b / \u2715), kalimat penutup
    function parseIsi(t) {
        const lead = [], rows = [], tail = [];
        String(t || '').split(/\r?\n/).forEach(raw => {
            const line = raw.trim(); if (!line) return;
            const m = line.match(/^([\u2022\uff0b\u2715])\s*(.*)$/);
            if (m) {
                let lab = '', val = m[2]; const ix = val.indexOf(': ');
                if (ix > 0 && ix < 48) { lab = val.slice(0, ix); val = val.slice(ix + 2); }
                let type = m[1] === MK.add ? 'add' : m[1] === MK.del ? 'del' : 'plain', a = '', b = '';
                if (type === 'plain') { const ar = val.split(ARROW); if (ar.length === 2) { type = 'chg'; a = ar[0]; b = ar[1]; } }
                rows.push({ type, lab, val, a, b });
            } else (rows.length ? tail : lead).push(line);
        });
        return { lead: lead.join('\n'), rows, tail: tail.join('\n') };
    }
    function rowHtml(r) {
        let v;
        if (r.type === 'chg') v = '<s>' + esc(r.a) + '</s><span class="ar">\u2192</span><b>' + esc(r.b) + '</b>';
        else if (r.type === 'add') v = '<span class="tg">BARU</span>' + esc(r.val);
        else if (r.type === 'del') v = '<span class="tg">DIHAPUS</span><span class="dt">' + esc(r.val) + '</span>';
        else v = esc(r.val);
        return '<div class="an-r ' + r.type + (r.lab ? '' : ' nolab') + '">' + (r.lab ? '<div class="l">' + esc(r.lab) + '</div>' : '') + '<div class="v">' + v + '</div></div>';
    }
    function dlHtml(p) {
        const m = String(p.deadline || '').match(/^(\d{4})-(\d{2})-(\d{2})/);
        if (!m) return p.deadline ? '<span class="an-dl">' + esc(p.deadline) + '</span>' : '';
        const d = new Date(+m[1], +m[2] - 1, +m[3]), n = Math.round((d - sod(new Date())) / 864e5);
        const tail = n <= 0 ? ' \u00b7 hari ini' : n === 1 ? ' \u00b7 besok' : '';
        return '<span class="an-dl' + (n <= 1 ? ' hot' : '') + '">\ud83d\udcc5 s/d ' + d.toLocaleDateString('id-ID', { day: 'numeric', month: 'short' }) + tail + '</span>';
    }
    function cardHtml(x, preview) {
        const p = x.p, k = KM[p.kind] ? p.kind : 'info', m = KM[k], t = tsOf(p);
        const q = parseIsi(p.isi);
        const canFold = !preview && (q.rows.length > 3 || q.lead.length + q.tail.length > 170 || q.lead.split('\n').length > 3);
        const open = !canFold || !!S.open[p.id];
        const rows = open ? q.rows : q.rows.slice(0, 3);
        const wa = 'https://wa.me/?text=' + encodeURIComponent('*' + p.judul + '*\n\n' + (p.isi || '') + '\n\n_Portal A9_');
        return '<article class="an-card k-' + k + (open ? '' : ' fold') + '">'
            + '<div class="an-top"><span class="an-kind">' + m[0] + ' ' + esc(m[1]) + '</span><span>' + (preview ? 'pratinjau' : rel(t)) + '</span>' + (!preview && Date.now() - t < 36 * 36e5 ? '<span class="an-new">BARU</span>' : '') + '</div>'
            + '<h4 class="an-t">' + esc(stripEmoji(p.judul)) + '</h4>'
            + (q.lead ? '<p class="an-lead">' + esc(q.lead) + '</p>' : '')
            + (rows.length ? '<div class="an-rows">' + rows.map(rowHtml).join('') + '</div>' : '')
            + (!open && q.rows.length > 3 ? '<div class="an-rest">+' + (q.rows.length - 3) + ' rincian lagi</div>' : '')
            + (open && q.tail ? '<p class="an-tail">' + esc(q.tail) + '</p>' : '')
            + '<div class="an-foot">' + dlHtml(p) + (preview ? '' : '<span class="an-acts">'
                + (p.go ? '<button type="button" class="an-btn" data-an="go" data-id="' + esc(p.id) + '">Buka \u203a</button>' : '')
                + (canFold ? '<button type="button" class="an-btn" data-an="tg" data-id="' + esc(p.id) + '">' + (open ? 'Ringkas \u25b4' : 'Selengkapnya \u25be') + '</button>' : '')
                + '<a class="an-btn" target="_blank" rel="noopener" href="' + wa + '">Bagikan</a>'
                + (isAdmin() ? '<button type="button" class="an-btn danger" data-an="del" data-i="' + x.i + '">Hapus</button>' : '') + '</span>') + '</div>'
            + '</article>';
    }
    // Apakah tujuan pengumuman masih ada? (false = sudah dihapus / dinonaktifkan / diedit sehingga tidak ada lagi)
    function alive(p) {
        const c = p && p.chk; if (!c) return true;
        try {
            if (Date.now() - (p.ts || 0) < 10 * 60000) return true;   // beri waktu data tersinkron
            if (c.paket) return typeof window.__a9PaketAda === 'function' ? window.__a9PaketAda(c.paket) !== false : true;
            if (c.c) { const arr = dbData[c.c]; if (!Array.isArray(arr) || !c.ids || !c.ids.length) return true; return arr.some(it => it && c.ids.indexOf(it.id) >= 0); }
        } catch (e) { }
        return true;
    }
    let pruning = false;
    function pruneDead() {   // hanya admin yang bisa menyimpan; mahasiswa cukup tidak melihatnya
        if (pruning || !isAdmin() || !Array.isArray(dbData.pengumuman)) return;
        const dead = dbData.pengumuman.filter(p => p && p.auto && !alive(p));
        if (!dead.length) return;
        pruning = true;
        dbData.pengumuman = dbData.pengumuman.filter(p => !(p && p.auto && !alive(p)));
        Promise.resolve(typeof saveCategoryData === 'function' ? saveCategoryData('pengumuman') : null).catch(e => console.error(e)).then(() => { pruning = false; });
    }
    function goAnn(p) {
        const g = p && p.go; if (!g) return;
        try { if (g.paket && typeof window.__a9OpenPaket === 'function') window.__a9OpenPaket(g.paket); } catch (e) { console.error(e); }
        if (g.tab && typeof window.switchTab === 'function') window.switchTab(g.tab, null);
        try { window.scrollTo({ top: 0 }); } catch (e) { }
    }
    window.__a9GoAnn = goAnn;
    function renderPengumuman() {
        const el = $('pengumuman-list'); if (!el) return;
        pruneDead();
        const all = (Array.isArray(dbData.pengumuman) ? dbData.pengumuman : []).map((p, i) => ({ p, i })).filter(x => x.p && x.p.judul && !(x.p.auto && !alive(x.p)));
        all.sort((a, b) => (b.p.kind === 'penting') - (a.p.kind === 'penting') || tsOf(b.p) - tsOf(a.p));
        const cnt = {}; all.forEach(x => { const g = grpOf(x.p.kind); cnt[g] = (cnt[g] || 0) + 1; });
        if (S.filter !== 'all' && !cnt[S.filter]) S.filter = 'all';
        const list = S.filter === 'all' ? all : all.filter(x => grpOf(x.p.kind) === S.filter);
        const lim = S.limit || pageSize(), shown = list.slice(0, lim);
        let h = '';
        if (Object.keys(cnt).length > 1) h += '<div class="an-bar">' + FG.filter(f => f[0] === 'all' || cnt[f[0]]).map(f => '<button type="button" class="an-chip' + (S.filter === f[0] ? ' on' : '') + '" data-an="f" data-v="' + f[0] + '">' + f[1] + '<i>' + (f[0] === 'all' ? all.length : cnt[f[0]]) + '</i></button>').join('') + '</div>';
        h += shown.length ? shown.map(x => cardHtml(x)).join('') : '<div class="an-empty">\ud83d\udced<br>Belum ada pengumuman.</div>';
        if (list.length > shown.length) h += '<button type="button" class="an-more" data-an="more">Tampilkan ' + Math.min(pageSize(), list.length - shown.length) + ' lagi (' + (list.length - shown.length) + ' tersisa)</button>';
        const sig = (isAdmin() ? 'A' : 'M') + '|' + h;
        if (el.dataset.sig === sig) return;
        el.dataset.sig = sig; el.innerHTML = h;
    }
    window.__a9RenderPeng = renderPengumuman;
    (function bindAnn() {
        const el = $('pengumuman-list'); if (!el || el.dataset.b23) return; el.dataset.b23 = '1';
        el.addEventListener('click', e => {
            const b = e.target.closest('[data-an]'); if (!b) return;
            const a = b.dataset.an;
            if (a === 'f') { S.filter = b.dataset.v; S.limit = 0; }
            else if (a === 'more') { S.limit = (S.limit || pageSize()) + pageSize(); }
            else if (a === 'tg') { S.open[b.dataset.id] = !S.open[b.dataset.id]; }
            else if (a === 'del') { if (typeof window.deleteItem === 'function') window.deleteItem('pengumuman', +b.dataset.i); return; }
            else if (a === 'go') { goAnn((dbData.pengumuman || []).find(x => x && String(x.id) === b.dataset.id)); return; }
            renderPengumuman();
        });
    })();

    // ======================================================================
    // 2) HILANGKAN "PENGINGAT" & "INFO" LAMA + RAPIKAN KARTU JADWAL
    // ======================================================================
    function killBlock(e) {
        const card = e.closest('.card'), ann = $('pengumuman-list');
        if (card && !(ann && card.contains(ann))) {
            const other = Array.from(card.querySelectorAll('input, select, textarea, table, canvas, ul, ol')).filter(x => !e.contains(x) && !['rem-text', 'up-title'].includes(x.id));
            if (!other.length) { card.style.display = 'none'; return; }
        }
        e.style.display = 'none';
        const pv = e.previousElementSibling;
        if (pv && /^(H3|H4|H5|LABEL|SMALL)$/.test(pv.tagName)) pv.style.display = 'none';
    }
    function killForm(inp) {
        const box = inp.closest('.admin-form-box');
        (inp.closest('.form-group') || inp).style.display = 'none';
        const lb = document.querySelector('label[for="' + inp.id + '"]'); if (lb) lb.style.display = 'none';
        if (box) {
            const others = Array.from(box.querySelectorAll('input, select, textarea')).filter(x => !['rem-text', 'up-title'].includes(x.id) && x.type !== 'hidden');
            if (!others.length) box.style.display = 'none';
        }
    }
    function hideLegacy() {
        ['reminder-list', 'jadwal-update-list'].forEach(id => { const e = $(id); if (e && !e.dataset.k23) { e.dataset.k23 = '1'; killBlock(e); } });
        ['rem-text', 'up-title'].forEach(id => { const e = $(id); if (e && !e.dataset.k23) { e.dataset.k23 = '1'; killForm(e); } });
    }
    window.addReminder = window.addJadwalUpdateWithFile = function () { alert('Pengingat & info jadwal sudah digabung ke Pengumuman. Pakai "Template perubahan / update" di bagian Pengumuman.'); };

    // Kartu jadwal: tanpa "Deadline tugas" & "Kegiatan penting" (sudah ada di Pengumuman), bisa dilipat di HP
    const tk = $('jb-ticker'), track = $('jb-track');
    function foldKey() { try { return sessionStorage.getItem('a9_jb_fold'); } catch (e) { return null; } }
    function trimTicker() {
        if (!tk || !track) return;
        track.querySelectorAll('.jb-day').forEach(d => { const tg = d.querySelector('.jb-tag'); const s = tg ? tg.textContent.trim().charAt(0) : ''; if (s === '\u23f0' || s === '\u2b50') d.remove(); });
        const days = track.querySelectorAll('.jb-day'), cnt = d => d ? d.querySelectorAll('.jb-list li').length : 0;
        const first = days[0] && days[0].querySelector('.jb-list li');
        let sum;
        if (first) sum = first.textContent.replace(/^\s*\u25b6\s*/, '').trim().slice(0, 44) + (cnt(days[0]) > 1 ? ' \u00b7 +' + (cnt(days[0]) - 1) : '') + (cnt(days[1]) ? ' \u00b7 besok ' + cnt(days[1]) : '');
        else sum = 'Hari ini kosong' + (cnt(days[1]) ? ' \u00b7 besok ' + cnt(days[1]) + ' kegiatan' : '');
        const s = $('jb-sum'); if (s && s.textContent !== sum) s.textContent = sum;
    }
    if (tk && track) {
        const t1 = tk.querySelector('.jb-head > span:first-child');
        if (t1) { t1.innerHTML = '\ud83d\udcc5 Jadwal<small id="jb-sum"></small>'; }
        const hb = tk.querySelector('.jb-hbtns');
        if (hb && !$('jb-fold')) {
            const b = document.createElement('button'); b.type = 'button'; b.id = 'jb-fold'; b.className = 'jb-open'; b.setAttribute('aria-label', 'Lipat atau buka jadwal'); b.textContent = '\u25be';
            b.addEventListener('click', () => { const f = tk.classList.toggle('jb-fold'); try { sessionStorage.setItem('a9_jb_fold', f ? '1' : '0'); } catch (e) { } });
            hb.insertBefore(b, hb.firstChild);
        }
        const k = foldKey(); tk.classList.toggle('jb-fold', k === null ? isMobile() : k === '1');
        new MutationObserver(trimTicker).observe(track, { childList: true });
        trimTicker();
    }

    // Urutan Beranda: sapaan > jadwal (ringkas) > pengumuman > jalan pintas > notifikasi
    function arrangeHome() {
        const ann = $('pengumuman-list'), qk = $('a9-quick'), nf = $('a9-notif');
        if (!tk || !ann || !tk.parentElement) return;
        let blk = ann; while (blk && blk.parentElement !== tk.parentElement) blk = blk.parentElement;
        if (!blk || blk === tk || blk.contains(tk) || blk.id === 'tab-home') return;
        if (tk.nextElementSibling !== blk) tk.after(blk);
        if (qk && blk.nextElementSibling !== qk) blk.after(qk);
        if (nf && qk && qk.nextElementSibling !== nf) qk.after(nf);
    }

    // ======================================================================
    // 3) ADMIN: TEMPLATE PERUBAHAN / UPDATE (spesifik: apa yang diganti, ditambah, dihapus)
    // ======================================================================
    const JENIS = {
        jadwal: { lbl: '\ud83d\uddd3\ufe0f Jadwal', nama: 'Jadwal', kind: 'jadwal', parts: ['Hari/tanggal', 'Jam', 'Tempat / ruang', 'Dosen', 'Kegiatan', 'Link kuliah online'] },
        materi: { lbl: '\ud83d\udcda Materi', nama: 'Materi', kind: 'materi', parts: ['Judul materi', 'Berkas / link', 'Slide / halaman', 'Dosen', 'Lokasi di portal'] },
        tugas: { lbl: '\ud83d\udcdd Tugas', nama: 'Tugas', kind: 'tugas', parts: ['Deadline', 'Judul tugas', 'Ketentuan', 'Format berkas', 'Cara mengumpulkan', 'Berkas soal'] },
        ujian: { lbl: '\ud83d\udccc Ujian / Praktikum / OSCE', nama: 'Ujian', kind: 'ujian', parts: ['Hari/tanggal', 'Jam', 'Tempat', 'Cakupan materi', 'Bentuk ujian', 'Yang dibawa', 'Pakaian'] },
        berkas: { lbl: '\ud83d\udcc1 Berkas / link', nama: 'Berkas', kind: 'file', parts: ['Nama berkas', 'Lokasi di portal', 'Link', 'Isi berkas'] },
        lain: { lbl: '\ud83d\udce2 Lainnya', nama: 'Info', kind: 'info', parts: ['Bagian'] }
    };
    const S2 = { jenis: 'jadwal', rows: [] };
    const newRow = (lab, t) => ({ t: t || 'chg', lab: lab || '', a: '', b: '' });
    const plus7 = () => { const d = new Date(); d.setDate(d.getDate() + 7); return isoLocal(d); };

    function buildUpdate(silent) {
        const J = JENIS[S2.jenis], tone = $('ut-tone').value, subj = $('ut-subj').value.trim();
        const rows = S2.rows.map(r => ({ t: r.t, lab: r.lab.trim(), a: r.a.trim(), b: r.b.trim() })).filter(r => r.lab && r.b);
        if (!subj || !rows.length) { if (!silent) alert('Isi dulu "Apa tepatnya?" dan minimal satu rincian (bagian + isinya).'); return null; }
        const lines = rows.map(r => r.t === 'add' ? MK.add + ' ' + r.lab + ': ' + r.b
            : r.t === 'del' ? MK.del + ' ' + r.lab + ': ' + r.b
                : r.a ? MK.chg + ' ' + r.lab + ': ' + r.a + ARROW + r.b : MK.chg + ' ' + r.lab + ': sekarang ' + r.b);
        const types = new Set(rows.map(r => r.t));
        const verb = types.size > 1 ? 'diperbarui' : ({ chg: 'diubah', add: 'ditambah', del: 'dihapus' })[rows[0].t];
        const s = tone === 'santai';
        const why = $('ut-why').value.trim(), todo = $('ut-todo').value.trim(), note = $('ut-note').value.trim();
        const isi = [
            s ? 'Ada update ' + J.nama.toLowerCase() + ' nih, A9! \ud83d\udd04 ' + subj + ' \u2014 ini yang berubah:' : 'Diinformasikan bahwa terdapat pembaruan pada ' + J.nama.toLowerCase() + ' ' + subj + '. Rincian perubahan:',
            lines.join('\n'),
            why ? 'Alasan: ' + why : '', todo ? (s ? 'Yang perlu kamu lakukan: ' : 'Tindak lanjut: ') + todo : '', note ? 'Catatan: ' + note : '',
            s ? 'Mohon disesuaikan ya! \ud83d\ude4f' : 'Mohon menyesuaikan. Terima kasih.'
        ].filter(Boolean).join('\n');
        return { judul: '\ud83d\udd04 ' + (S2.jenis === 'lain' ? 'Pembaruan' : J.nama + ' ' + verb) + ': ' + (subj.length > 70 ? subj.slice(0, 67) + '...' : subj), isi, until: $('ut-until').value || plus7(), kind: J.kind };
    }
    function paintRows() {
        const J = JENIS[S2.jenis];
        $('ut-chips').innerHTML = J.parts.map(p => '<button type="button" data-ut="chip" data-v="' + esc(p) + '">+ ' + esc(p) + '</button>').join('');
        $('ut-dl').innerHTML = J.parts.map(p => '<option value="' + esc(p) + '">').join('');
        $('ut-rows').innerHTML = S2.rows.map((r, i) => {
            const two = r.t === 'chg';
            return '<div class="ut-row" data-i="' + i + '"><div class="ut-r1">'
                + '<select class="modern-input" data-f="t" aria-label="Jenis perubahan"><option value="chg"' + (r.t === 'chg' ? ' selected' : '') + '>Diubah</option><option value="add"' + (r.t === 'add' ? ' selected' : '') + '>Ditambah</option><option value="del"' + (r.t === 'del' ? ' selected' : '') + '>Dihapus</option></select>'
                + '<input class="modern-input" data-f="lab" list="ut-dl" placeholder="Bagian (contoh: Jam)" value="' + esc(r.lab) + '">'
                + '<button type="button" class="ut-rm" data-ut="rm" aria-label="Hapus baris">\u2715</button></div>'
                + '<div class="ut-r2' + (two ? '' : ' one') + '">' + (two ? '<input class="modern-input" data-f="a" placeholder="Sebelumnya (contoh 07.50)" value="' + esc(r.a) + '"><span class="ar">\u2192</span>' : '')
                + '<input class="modern-input" data-f="b" placeholder="' + (r.t === 'add' ? 'Yang ditambahkan' : r.t === 'del' ? 'Yang dihapus / dibatalkan' : 'Menjadi (contoh 09.40)') + '" value="' + esc(r.b) + '"></div></div>';
        }).join('');
        paintPrev();
    }
    function paintPrev() {
        const r = buildUpdate(true), el = $('ut-prev'); if (!el) return;
        el.innerHTML = r ? cardHtml({ p: { judul: r.judul, isi: r.isi, kind: r.kind, deadline: r.until, tgl: new Date().toISOString(), id: 'prev' }, i: -1 }, true) : '<p class="hint">Isi nama dan minimal satu rincian untuk melihat pratinjau.</p>';
    }
    function resetUpdate() {
        S2.rows = [newRow('')]; $('ut-subj').value = ''; $('ut-why').value = ''; $('ut-todo').value = ''; $('ut-note').value = ''; $('ut-until').value = plus7(); paintRows();
    }
    function sendUpdate(publish) {
        const r = buildUpdate(false); if (!r) return;
        $('p-judul').value = r.judul; $('p-isi').value = r.isi; $('p-deadline').value = r.until; $('p-judul').dataset.kind = r.kind;
        if (!publish) { alert('Template terisi ke form di bawah. Periksa lalu klik simpan pengumuman.'); return; }
        if (!confirm('Terbitkan ke semua mahasiswa?\n\n' + r.judul)) return;
        Promise.resolve(typeof window.addPengumuman === 'function' ? window.addPengumuman() : null).then(() => { if (!$('p-judul').value) resetUpdate(); });
    }
    (function mountBuilder() {
        const jf = $('p-judul'); if (!jf || $('ut-box')) return;
        const old = document.querySelector('.tpl-box');
        const wrap = document.createElement('div'); wrap.id = 'ut-wrap';
        wrap.innerHTML = '<div class="ut-tabs"><button type="button" class="ut-tab on" data-ut="tab" data-v="upd">\ud83d\udd04 Perubahan / update</button><button type="button" class="ut-tab" data-ut="tab" data-v="new">\u2728 Pengumuman baru</button></div>'
            + '<div class="ut-box" id="ut-box"><label class="ut-h">\ud83d\udd04 Template perubahan / update</label>'
            + '<div class="ut-g2"><div><span class="ut-l">Yang berubah</span><select id="ut-jenis" class="modern-input">' + Object.keys(JENIS).map(k => '<option value="' + k + '">' + JENIS[k].lbl + '</option>').join('') + '</select></div>'
            + '<div><span class="ut-l">Gaya bahasa</span><select id="ut-tone" class="modern-input"><option value="resmi">Resmi</option><option value="santai">Santai</option></select></div></div>'
            + '<span class="ut-l">Apa tepatnya? <small>(nama kuliah / tugas / materi)</small></span><input id="ut-subj" class="modern-input" placeholder="Contoh: Kuliah Anatomi Blok 1.3 (dr. Rina)" autocomplete="off">'
            + '<span class="ut-l">Rincian yang berubah <small>(ketuk bagian untuk menambah baris)</small></span><div id="ut-chips" class="ut-chips"></div><datalist id="ut-dl"></datalist><div id="ut-rows"></div>'
            + '<button type="button" class="btn btn-outline btn-sm" data-ut="add" style="margin-bottom:10px;">+ Tambah baris</button>'
            + '<div class="ut-g2"><div><span class="ut-l">Alasan <small>(opsional)</small></span><input id="ut-why" class="modern-input" autocomplete="off"></div><div><span class="ut-l">Tampil sampai</span><input id="ut-until" type="date" class="modern-input"></div></div>'
            + '<span class="ut-l">Yang perlu dilakukan mahasiswa <small>(opsional)</small></span><input id="ut-todo" class="modern-input" autocomplete="off" placeholder="Contoh: unduh ulang slide terbaru">'
            + '<span class="ut-l">Catatan <small>(opsional)</small></span><input id="ut-note" class="modern-input" autocomplete="off">'
            + '<span class="ut-l">Pratinjau (seperti yang dilihat mahasiswa)</span><div id="ut-prev" class="ut-prev"></div>'
            + '<div class="ut-acts"><button type="button" class="btn btn-outline btn-sm" data-ut="fill">Isi ke form di bawah</button><button type="button" class="btn btn-primary btn-sm" data-ut="pub">Terbitkan sekarang</button></div></div>';
        (old || jf.closest('.form-group') || jf).before(wrap);
        if (old) old.style.display = 'none';
        resetUpdate();
        wrap.addEventListener('click', e => {
            const b = e.target.closest('[data-ut]'); if (!b) return;
            const a = b.dataset.ut;
            if (a === 'tab') {
                const upd = b.dataset.v === 'upd';
                wrap.querySelectorAll('.ut-tab').forEach(t => t.classList.toggle('on', t === b));
                $('ut-box').style.display = upd ? '' : 'none'; if (old) old.style.display = upd ? 'none' : '';
            } else if (a === 'add') { S2.rows.push(newRow('')); paintRows(); }
            else if (a === 'chip') {
                const empty = S2.rows.find(r => !r.lab && !r.a && !r.b);
                if (empty) empty.lab = b.dataset.v; else S2.rows.push(newRow(b.dataset.v));
                paintRows();
            } else if (a === 'rm') { const i = +b.closest('.ut-row').dataset.i; S2.rows.splice(i, 1); if (!S2.rows.length) S2.rows.push(newRow('')); paintRows(); }
            else if (a === 'fill') sendUpdate(false);
            else if (a === 'pub') sendUpdate(true);
        });
        wrap.addEventListener('input', e => {
            const t = e.target, row = t.closest && t.closest('.ut-row');
            if (row && t.dataset.f && S2.rows[+row.dataset.i]) S2.rows[+row.dataset.i][t.dataset.f] = t.value;
            clearTimeout(wrap._t); wrap._t = setTimeout(paintPrev, 150);
        });
        wrap.addEventListener('change', e => {
            const t = e.target;
            if (t.id === 'ut-jenis') { S2.jenis = t.value; paintRows(); }
            else if (t.id === 'ut-tone' || t.id === 'ut-until') paintPrev();
            else if (t.dataset && t.dataset.f === 't') { const row = t.closest('.ut-row'); S2.rows[+row.dataset.i].t = t.value; paintRows(); }
        });
    })();

    // ======================================================================
    // 4) EDIT JADWAL OTOMATIS -> PENGUMUMAN SPESIFIK (apa yang berubah)
    // ======================================================================
    const jSnap = { s: null };
    let savingJ = false, lastJDiff = null;
    const norm = s => String(s || '').trim().toLowerCase().replace(/\s+/g, ' ');
    const realSesi = j => ((j && Array.isArray(j.sesi)) ? j.sesi : []).filter(s => s && String(s.kegiatan || '').trim() && String(s.kegiatan).trim() !== '-');
    function dayShort(iso) {
        const m = String(iso).match(/^(\d{4})-(\d{2})-(\d{2})$/);
        return m ? new Date(+m[1], +m[2] - 1, +m[3]).toLocaleDateString('id-ID', { weekday: 'short', day: 'numeric', month: 'short' }) : String(iso);
    }
    function diffJadwal(oldL, newL) {
        const keyOf = j => { const d = (typeof a9ParseTgl === 'function') ? a9ParseTgl(j.tgl) : null; return d ? isoLocal(d) : String(j.tgl); };
        const O = {}, N = {};
        (oldL || []).forEach(j => { if (j && Array.isArray(j.sesi)) O[keyOf(j)] = j; });
        (newL || []).forEach(j => { if (j && Array.isArray(j.sesi)) N[keyOf(j)] = j; });
        const lines = [], touched = [];
        const lab = (k, jam) => dayShort(k) + (jam ? ' \u00b7 ' + jam : '');
        Array.from(new Set(Object.keys(O).concat(Object.keys(N)))).sort().forEach(k => {
            const os = realSesi(O[k]), ns = realSesi(N[k]), used = new Set(), rest = [];
            ns.forEach(n => {
                const i = os.findIndex((o, ix) => !used.has(ix) && norm(o.jam) === norm(n.jam));
                if (i >= 0) {
                    used.add(i);
                    if (norm(os[i].kegiatan) !== norm(n.kegiatan)) { lines.push(MK.chg + ' ' + lab(k, n.jam) + ': ' + String(os[i].kegiatan).trim() + ARROW + String(n.kegiatan).trim()); touched.push(k); }
                } else rest.push(n);
            });
            const oleft = os.filter((o, ix) => !used.has(ix)), nleft = [];
            rest.forEach(n => {
                const i = oleft.findIndex(o => norm(o.kegiatan) === norm(n.kegiatan));
                if (i >= 0) { const o = oleft.splice(i, 1)[0]; lines.push(MK.chg + ' ' + lab(k, '') + ' \u00b7 ' + String(n.kegiatan).trim() + ': jam ' + (o.jam || '-') + ARROW + (n.jam || '-')); touched.push(k); }
                else nleft.push(n);
            });
            nleft.forEach(n => { lines.push(MK.add + ' ' + lab(k, n.jam) + ': ' + String(n.kegiatan).trim()); touched.push(k); });
            oleft.forEach(o => { lines.push(MK.del + ' ' + lab(k, o.jam) + ': ' + String(o.kegiatan).trim()); touched.push(k); });
        });
        return { lines, dates: Array.from(new Set(touched)) };
    }
    const _save = window.saveCategoryData;
    if (typeof _save === 'function') window.saveCategoryData = async function (cat) {
        if (cat === 'jadwal') {
            savingJ = true;
            try { lastJDiff = jSnap.s ? Object.assign(diffJadwal(JSON.parse(jSnap.s), dbData.jadwalCustom), { ts: Date.now() }) : null; } catch (e) { lastJDiff = null; }
        }
        try {
            const ok = await _save.apply(this, arguments);
            if (cat === 'jadwal' && ok) { try { jSnap.s = JSON.stringify(dbData.jadwalCustom || []); } catch (e) { } }
            return ok;
        } finally { if (cat === 'jadwal') savingJ = false; }
    };
    const _post = window.postUpdate;
    if (typeof _post === 'function') window.postUpdate = function (kind, judul, isi, opt) {
        try {
            opt = opt || {};
            const D = lastJDiff;
            if (kind === 'jadwal' && (opt.key === 'jadwal-edit' || opt.key === 'jadwal') && D && D.lines.length && Date.now() - D.ts < 20000) {
                const shown = D.lines.slice(0, 12), extra = D.lines.length - shown.length;
                judul = '\ud83d\uddd3\ufe0f Jadwal diubah: ' + (D.dates.length === 1 ? dayShort(D.dates[0]) : D.dates.length + ' tanggal');
                isi = 'Ada perubahan jadwal kuliah. Yang berubah:\n' + shown.join('\n') + (extra > 0 ? '\n' + MK.chg + ' dan ' + extra + ' perubahan lain' : '') + '\nCek menu Kuliah \u203a Jadwal.';
                const o2 = Object.assign({}, opt), key = opt.key;
                o2.merge = n => {
                    const ex = (dbData.pengumuman || []).find(p => p && p.auto && p.key === key);
                    const labOf = l => l.replace(/^[\u2022\uff0b\u2715]\s*/, '').split(': ')[0];
                    const prev = ex ? String(ex.isi || '').split('\n').map(l => l.trim()).filter(l => /^[\u2022\uff0b\u2715]/.test(l)) : [];
                    const mine = new Set(D.lines.map(labOf));
                    const all = prev.filter(l => !mine.has(labOf(l))).concat(D.lines).slice(-14);
                    if (ex) ex.judul = '\ud83d\uddd3\ufe0f Jadwal diubah' + (n > 1 ? ' (' + n + ' pembaruan)' : '');
                    return 'Ada perubahan jadwal kuliah. Yang berubah:\n' + all.join('\n') + '\nCek menu Kuliah \u203a Jadwal.';
                };
                opt = o2;
            }
        } catch (e) { console.error(e); }
        return _post.call(this, kind, judul, isi, opt);
    };

    // ======================================================================
    // 5) PENGATURAN: bottom-sheet, bagian bisa dibuka-tutup, pilihan tema
    // ======================================================================
    const SMETA = { 'Profil': ['\ud83d\udc64', 'Nama & foto', 'Akun'], 'Ganti password': ['\ud83d\udd11', 'Ubah password login', 'Keamanan'], 'Email pemulihan': ['\u2709\ufe0f', 'Untuk reset password', 'Keamanan'], 'Notifikasi': ['\ud83d\udd14', 'Jadwal harian', 'Preferensi'], 'Tampilan': ['\ud83c\udfa8', 'Warna & tema', 'Preferensi'], 'Tentang web': ['\u2139\ufe0f', 'Versi & keluar', 'Lainnya'] };
    const THEMES = [['tinta', 'Gelap', '#07080b'], ['awan', 'Terang', '#f5f6f8'], ['hogwarts', 'Hogwarts', 'linear-gradient(135deg,#0a0d1f 50%,#d9b24c 50%)'], ['perkamen', 'Perkamen', 'linear-gradient(135deg,#eadcb8 50%,#8e1a14 50%)'], ['auto', 'Otomatis', 'linear-gradient(90deg,#f5f6f8 50%,#07080b 50%)']];
    const curTheme = () => { try { return localStorage.getItem('a9_theme2') || 'auto'; } catch (e) { return 'auto'; } };
    function heroHtml() {
        let prof = {}; try { prof = JSON.parse(localStorage.getItem('a9_prof_' + ((currentUser && currentUser.nim) || 'admin')) || '{}') || {}; } catch (e) { }
        const nm = (currentUser && currentUser.name) || 'Pengguna';
        return '<div class="a9s-hero-av">' + (prof.photo ? '<img alt="" src="' + esc(prof.photo) + '">' : esc(nm.trim().charAt(0).toUpperCase())) + '</div><div><b>' + esc(nm) + '</b><small>' + (isAdmin() ? 'Admin' : 'Mahasiswa' + (currentUser && currentUser.nim ? ' \u00b7 ' + esc(currentUser.nim) : '')) + '</small></div>';
    }
    function enhanceSettings(ov) {
        if (ov.dataset.b23) return; ov.dataset.b23 = '1';
        const sheet = ov.querySelector('.a9s-sheet'); if (!sheet) return;
        const top = sheet.querySelector('.a9s-top');
        const hero = document.createElement('div'); hero.className = 'a9s-hero'; hero.innerHTML = heroHtml();
        if (top) top.after(hero); else sheet.prepend(hero);
        const sp = $('a9s-saveprof'); if (sp) sp.addEventListener('click', () => setTimeout(() => { hero.innerHTML = heroHtml(); }, 60));

        // kartu "Tampilan" (tema) disisipkan setelah Notifikasi
        const cards0 = Array.from(sheet.querySelectorAll(':scope > .a9s-card'));
        const titleOf = c => { const h = c.querySelector(':scope > h4'); return h ? h.textContent.trim() : ''; };
        const th = document.createElement('section'); th.className = 'a9s-card';
        th.innerHTML = '<h4>Tampilan</h4><div class="a9s-th">' + THEMES.map(t => '<button type="button" data-th="' + t[0] + '"><span class="sw" style="background:' + t[2] + '"></span>' + t[1] + '</button>').join('') + '</div>'
            + '<p class="a9s-hint">Otomatis mengikuti mode terang atau gelap di perangkatmu.</p>';
        const nfc = cards0.find(c => titleOf(c) === 'Notifikasi'), tentang = cards0.find(c => titleOf(c) === 'Tentang web');
        if (nfc) nfc.after(th); else if (tentang) tentang.before(th); else sheet.appendChild(th);
        if (window.__a9HW) window.__a9HW.mount(th);
        const markTh = () => { th.querySelectorAll('[data-th]').forEach(b => b.classList.toggle('on', b.dataset.th === curTheme())); if (window.__a9HW) window.__a9HW.refresh(th); };
        th.addEventListener('click', e => {
            const b = e.target.closest('[data-th]'); if (!b) return;
            try { localStorage.setItem('a9_theme2', b.dataset.th); } catch (x) { }
            if (typeof window.applyTheme === 'function') window.applyTheme();
            markTh();
        });
        markTh();
        const markSt = () => th.querySelectorAll('[data-style]').forEach(b => b.classList.toggle('on', window.__a9Style && b.dataset.style === window.__a9Style.get()));
        th.addEventListener('click', e => {
            const b = e.target.closest('[data-style]'); if (!b || !window.__a9Style) return;
            window.__a9Style.set(b.dataset.style); markSt();
        });
        markSt();

        // ubah tiap kartu jadi bagian yang bisa dibuka-tutup + judul kelompok
        let lastGrp = '';
        Array.from(sheet.querySelectorAll(':scope > .a9s-card')).forEach(c => {
            const h = c.querySelector(':scope > h4'); if (!h) return;
            const title = h.textContent.trim();
            const meta = title.indexOf('Panel admin') === 0 ? ['\ud83d\udee1\ufe0f', 'Lihat & reset password mahasiswa', 'Admin'] : (SMETA[title] || ['\u2699\ufe0f', '', 'Lainnya']);
            if (meta[2] !== lastGrp) { lastGrp = meta[2]; const g = document.createElement('div'); g.className = 'a9s-grp'; g.textContent = meta[2]; c.before(g); }
            const body = document.createElement('div'); body.className = 'a9s-bd';
            while (h.nextSibling) body.appendChild(h.nextSibling);
            const hd = document.createElement('button'); hd.type = 'button'; hd.className = 'a9s-hd'; hd.setAttribute('aria-expanded', 'false');
            hd.innerHTML = '<span class="ic">' + meta[0] + '</span><span class="tx"><b>' + esc(title.indexOf('Panel admin') === 0 ? 'Panel admin' : title) + '</b><small>' + esc(title === 'Tentang web' ? 'Versi & keluar' : meta[1]) + '</small></span><span class="chev">\u203a</span>';
            h.remove(); c.appendChild(hd); c.appendChild(body);
            hd.addEventListener('click', () => {
                const open = !c.classList.contains('open');
                sheet.querySelectorAll(':scope > .a9s-card.open').forEach(x => { x.classList.remove('open'); const b = x.querySelector('.a9s-hd'); if (b) b.setAttribute('aria-expanded', 'false'); });
                c.classList.toggle('open', open); hd.setAttribute('aria-expanded', open ? 'true' : 'false');
                if (open) setTimeout(() => { try { c.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); } catch (e) { } }, 30);
            });
        });
    }
    new MutationObserver(ms => { for (const m of ms) for (const n of m.addedNodes) if (n && n.id === 'a9-set') enhanceSettings(n); }).observe(document.body, { childList: true });

    // ======================================================================
    // Pemasangan
    // ======================================================================
    const prevRender = window.renderAll;
    window.renderAll = function () {
        const r = prevRender.apply(this, arguments);
        try {
            if (!savingJ) jSnap.s = JSON.stringify(dbData.jadwalCustom || []);
            renderPengumuman(); hideLegacy(); arrangeHome();
        } catch (e) { console.error(e); }
        return r;
    };
    window.A9_B23 = { parseIsi, diffJadwal, buildUpdate, S2 };   // untuk pengujian
    try { window.renderAll(); } catch (e) { console.error(e); }
    setTimeout(() => { try { hideLegacy(); arrangeHome(); } catch (e) { } }, 800);
})();

// ==========================================================================

// ==========================================================================
// BAGIAN 24 - TAMPILAN BARU "AURA" (lembut di mata, interaktif, gaya Apple)
//   Ditaruh paling akhir. Hanya menambah tampilan & gerak, tidak menyentuh data atau fungsi.
//   - Palet baru (Awan, Lembayung, Tinta, Nebula). Tidak ada putih/hitam murni, kontras tetap nyaman dibaca.
//   - Huruf sistem Apple (SF Pro) dengan cadangan Inter; sudut besar, bayangan berlapis, kaca buram di navigasi.
//   - Interaktif: penanda menu yang meluncur, efek riak pada tombol, sorotan mengikuti kursor pada kartu,
//     bilah progres gulir, latar halus yang bergerak pelan, animasi masuk per halaman.
//   - Semua gerak otomatis mati bila perangkat memilih "kurangi gerakan".
//   Pilihan tema tetap di Pengaturan > Tampilan atau ikon tema.
// ==========================================================================
(function () {
    'use strict';
    const $ = id => document.getElementById(id);
    const REDUCED = (() => { try { return window.matchMedia('(prefers-reduced-motion: reduce)').matches; } catch (e) { return false; } })();

    // ---------- 1) Huruf cadangan (Windows / Android) ----------
    if (!$('a9-font-aura')) {
        const f = document.createElement('link'); f.id = 'a9-font-aura'; f.rel = 'stylesheet';
        f.href = 'https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&display=swap';
        document.head.appendChild(f);
    }

    // ---------- 2) Gaya ----------
    const css = document.createElement('style');
    css.id = 'a9-aura';
    css.textContent = `
/* ================= Palet baru ================= */
html body.a9soft.th-awan { --bg-base:#eef0f4; --bg-card:#f8f9fb; --text-main:#25272d; --text-muted:#646a76; --border-color:#dde1e8; --border-strong:#c3cad6;
  --primary:#3d68d0; --primary-hover:#3256b3; --on-primary:#ffffff; --primary-light:#e3e9f8; --primary-text:#2e51a8; --primary-bd:#b4c4ea; --input-bg:#f1f3f7;
  --accent2:#5560d4; --ring:rgba(61,104,208,.26); --danger:#b0413b; --danger-bg:#f8e7e4; --danger-bd:#e4bcb7; --warning:#8f6310; --gold:#8f6310;
  --shadow-sm:0 1px 2px rgba(30,36,60,.05); --shadow-lg:0 16px 38px -18px rgba(30,36,60,.25); --shadow-glow:0 0 0 3px rgba(61,104,208,.26); }
html body.a9soft.th-lembayung { --bg-base:#efedf6; --bg-card:#f9f8fc; --text-main:#2a2838; --text-muted:#686479; --border-color:#dedbea; --border-strong:#c6c1d8;
  --primary:#6657c4; --primary-hover:#5646ab; --on-primary:#ffffff; --primary-light:#e8e4f6; --primary-text:#4f40a6; --primary-bd:#bdb4e6; --input-bg:#f2f0f8;
  --accent2:#8a63c9; --ring:rgba(102,87,196,.26); --danger:#b0413b; --danger-bg:#f8e7e4; --danger-bd:#e4bcb7; --warning:#8f6310; --gold:#8f6310;
  --shadow-sm:0 1px 2px rgba(42,40,56,.05); --shadow-lg:0 16px 38px -18px rgba(42,40,56,.25); --shadow-glow:0 0 0 3px rgba(102,87,196,.26); }
html body.a9soft.th-tinta { --bg-base:#17181b; --bg-card:#202226; --text-main:#dcdee3; --text-muted:#9a9ea8; --border-color:#31343a; --border-strong:#454a52;
  --primary:#7ba3f0; --primary-hover:#94b5f4; --on-primary:#0f1d3a; --primary-light:rgba(123,163,240,.14); --primary-text:#a9c3f6; --primary-bd:rgba(123,163,240,.4); --input-bg:#1b1d20;
  --accent2:#a690ee; --ring:rgba(123,163,240,.32); --danger:#e58a82; --danger-bg:rgba(229,138,130,.12); --danger-bd:rgba(229,138,130,.35); --warning:#e0b45a; --gold:#e0b45a;
  --shadow-sm:0 1px 2px rgba(0,0,0,.3); --shadow-lg:0 18px 40px -16px rgba(0,0,0,.6); --shadow-glow:0 0 0 3px rgba(123,163,240,.32); }
html body.a9soft.th-nebula { --bg-base:#171828; --bg-card:#20223a; --text-main:#dadcee; --text-muted:#9a9dbd; --border-color:#343658; --border-strong:#4a4d78;
  --primary:#a39af2; --primary-hover:#b7b0f6; --on-primary:#1a1640; --primary-light:rgba(163,154,242,.15); --primary-text:#c4bdf7; --primary-bd:rgba(163,154,242,.4); --input-bg:#1b1d33;
  --accent2:#7fb6dd; --ring:rgba(163,154,242,.32); --danger:#e58a82; --danger-bg:rgba(229,138,130,.12); --danger-bd:rgba(229,138,130,.35); --warning:#e0b45a; --gold:#e0b45a;
  --shadow-sm:0 1px 2px rgba(0,0,0,.3); --shadow-lg:0 18px 40px -16px rgba(0,0,0,.6); --shadow-glow:0 0 0 3px rgba(163,154,242,.32); }
/* tema lama tetap ada: beri warna kedua untuk gradasi */
html body.a9soft.th-embun { --accent2:#3f7f8a; } html body.a9soft.th-kapas { --accent2:#b3794a; } html body.a9soft.th-langit { --accent2:#5a64b0; }
html body.a9soft.th-senja { --accent2:#8fb4d9; } html body.a9soft.th-malam { --accent2:#a79ae0; }

/* ================= Dasar ================= */
html body.a9soft.a9aura {
  --font: -apple-system, BlinkMacSystemFont, 'SF Pro Text', 'Inter', 'Segoe UI', Roboto, 'Helvetica Neue', Arial, sans-serif;
  --font-head: -apple-system, BlinkMacSystemFont, 'SF Pro Display', 'Inter', 'Segoe UI', Roboto, 'Helvetica Neue', Arial, sans-serif;
  --radius-sm: 10px; --radius-md: 14px; --radius-lg: 20px; --radius-xl: 24px;
  --ease: cubic-bezier(.22, .8, .3, 1);
  --aura1: rgba(120,140,200,.12); --aura2: rgba(150,120,200,.10); --aura3: rgba(110,170,190,.10);
  font-family: var(--font); line-height: 1.6; letter-spacing: -.005em; text-rendering: optimizeLegibility;
}
@supports (background: color-mix(in srgb, red 10%, transparent)) {
  html body.a9soft.a9aura { --aura1: color-mix(in srgb, var(--primary) 16%, transparent); --aura2: color-mix(in srgb, var(--accent2) 13%, transparent); --aura3: color-mix(in srgb, var(--primary) 8%, transparent); }
}
html body.a9soft.a9aura.theme-dark { --aura1: rgba(110,140,230,.16); --aura2: rgba(150,110,230,.12); --aura3: rgba(90,170,200,.09); }
html body.a9soft.a9aura h1, html body.a9soft.a9aura h2, html body.a9soft.a9aura h3, html body.a9soft.a9aura h4,
html body.a9soft.a9aura .card-title { font-family: var(--font-head); font-weight: 650; letter-spacing: -.018em; }
html body.a9soft.a9aura ::selection { background: var(--primary-light); }

/* latar halus yang bergerak pelan */
html body.a9soft.a9aura::before { content: ''; position: fixed; inset: -10vmax; z-index: -1; pointer-events: none;
  background: radial-gradient(48vmax 38vmax at 10% 0%, var(--aura1), transparent 70%), radial-gradient(42vmax 34vmax at 100% 8%, var(--aura2), transparent 70%), radial-gradient(52vmax 40vmax at 55% 105%, var(--aura3), transparent 70%);
  animation: a9drift 36s ease-in-out infinite alternate; }
@keyframes a9drift { from { transform: translate3d(0,0,0) scale(1); } to { transform: translate3d(-2.5vmax, 2vmax, 0) scale(1.06); } }

/* bilah progres gulir */
#a9-prog { position: fixed; top: 0; left: 0; height: 3px; width: 100%; z-index: 99990; pointer-events: none; transform-origin: 0 50%; transform: scaleX(0);
  background: linear-gradient(90deg, var(--primary), var(--accent2)); opacity: .9; transition: transform .12s linear; }

/* ================= Kartu ================= */
html body.a9soft.a9aura .card { border-radius: 22px; border: 1px solid var(--border-color); background: var(--bg-card);
  box-shadow: var(--shadow-sm), 0 12px 30px -20px rgba(20,24,40,.18) !important; transition: box-shadow .35s var(--ease), border-color .35s var(--ease); }
html body.a9soft.a9aura .card:hover { border-color: var(--border-strong); box-shadow: var(--shadow-sm), 0 18px 40px -20px rgba(20,24,40,.26) !important; }
html body.a9soft.a9aura.theme-dark .card { box-shadow: var(--shadow-sm), 0 14px 32px -20px rgba(0,0,0,.7) !important; }
html body.a9soft.a9aura .card-header { border-bottom: 1px solid var(--border-color); }

/* kartu sapaan: gradasi tenang + kilau pelan */
html body.a9soft.a9aura .greeting { position: relative; overflow: hidden; color: var(--on-primary); border: 0; border-radius: 26px;
  background: var(--primary); background: linear-gradient(135deg, var(--primary), var(--accent2)); box-shadow: 0 22px 44px -24px var(--primary) !important; }
html body.a9soft.a9aura .greeting::after { content: ''; position: absolute; width: 340px; height: 340px; right: -90px; top: -150px; border-radius: 50%; pointer-events: none;
  background: radial-gradient(circle, rgba(255,255,255,.28), transparent 65%); animation: a9glow 9s ease-in-out infinite alternate; }
@keyframes a9glow { from { transform: translate(0,0) scale(1); opacity: .8; } to { transform: translate(-30px, 24px) scale(1.15); opacity: 1; } }
html body.a9soft.a9aura .greeting h1, html body.a9soft.a9aura .greeting h2, html body.a9soft.a9aura .greeting h3, html body.a9soft.a9aura .greeting p { color: var(--on-primary); position: relative; z-index: 1; }

/* kartu kecil: terangkat + sorotan mengikuti kursor */
html body.a9soft.a9aura .jd, html body.a9soft.a9aura .fv-folder, html body.a9soft.a9aura .fv-file, html body.a9soft.a9aura .lb-card,
html body.a9soft.a9aura .osce-st, html body.a9soft.a9aura .sm-card, html body.a9soft.a9aura .prog-stat, html body.a9soft.a9aura .upd-card,
html body.a9soft.a9aura .sj-bloks button { border-radius: 18px; transition: transform .3s var(--ease), box-shadow .3s var(--ease), border-color .3s var(--ease), background-color .3s var(--ease); }
@media (hover: hover) {
  html body.a9soft.a9aura .fv-folder:hover, html body.a9soft.a9aura .fv-file:hover, html body.a9soft.a9aura .lb-card:hover, html body.a9soft.a9aura .osce-st:hover,
  html body.a9soft.a9aura .sm-card:hover, html body.a9soft.a9aura .prog-stat:hover, html body.a9soft.a9aura .jd:hover, html body.a9soft.a9aura .upd-card:hover,
  html body.a9soft.a9aura .sj-bloks button:hover { transform: translateY(-3px); border-color: var(--primary-bd); box-shadow: 0 16px 30px -18px rgba(20,24,40,.35); }
  html body.a9soft.a9aura .fv-folder:hover, html body.a9soft.a9aura .fv-file:hover, html body.a9soft.a9aura .lb-card:hover, html body.a9soft.a9aura .osce-st:hover,
  html body.a9soft.a9aura .sm-card:hover, html body.a9soft.a9aura .prog-stat:hover, html body.a9soft.a9aura .upd-card:hover {
    background-image: radial-gradient(260px circle at var(--mx, 50%) var(--my, 0%), var(--primary-light), transparent 65%) !important; }
}
html body.a9soft.a9aura .fv-folder:active, html body.a9soft.a9aura .fv-file:active, html body.a9soft.a9aura .lb-card:active { transform: scale(.985); }

/* ================= Tombol ================= */
html body.a9soft.a9aura .btn { position: relative; overflow: hidden; border-radius: 13px; font-weight: 600; letter-spacing: -.005em;
  transition: transform .2s var(--ease), box-shadow .3s var(--ease), background-color .2s, border-color .2s, color .2s; }
html body.a9soft.a9aura .btn:active:not(:disabled) { transform: scale(.965); }
html body.a9soft.a9aura .btn:disabled { opacity: .5; cursor: not-allowed; }
html body.a9soft.a9aura .btn-primary { background: var(--primary); background: linear-gradient(180deg, color-mix(in srgb, var(--primary) 90%, #fff), var(--primary));
  box-shadow: 0 8px 18px -10px var(--primary), inset 0 1px 0 rgba(255,255,255,.2); }
html body.a9soft.a9aura .btn-primary:hover:not(:disabled) { transform: translateY(-1px); box-shadow: 0 14px 24px -12px var(--primary), inset 0 1px 0 rgba(255,255,255,.22); }
html body.a9soft.a9aura .btn-outline:hover:not(:disabled) { transform: translateY(-1px); }
.a9-rip { position: absolute; border-radius: 50%; pointer-events: none; background: currentColor; opacity: .22; transform: scale(0); animation: a9rip .6s var(--ease, ease-out) forwards; }
@keyframes a9rip { to { transform: scale(1); opacity: 0; } }

/* ================= Isian ================= */
html body.a9soft.a9aura .modern-input { border-radius: 14px; transition: border-color .2s, box-shadow .25s var(--ease), background-color .2s; }
html body.a9soft.a9aura .modern-input:focus { border-color: var(--primary); box-shadow: 0 0 0 4px var(--ring); background: var(--bg-card); }
html body.a9soft.a9aura .option-label { border-radius: 16px; transition: transform .25s var(--ease), border-color .2s, background-color .2s, box-shadow .25s; }
@media (hover: hover) { html body.a9soft.a9aura .option-label:hover { transform: translateX(3px); border-color: var(--primary-bd); } }

/* ================= Navigasi: kaca buram + penanda meluncur ================= */
html body.a9soft.a9aura .simple-nav { background: var(--bg-card); border-bottom: 1px solid var(--border-color); transition: box-shadow .3s, background-color .3s; }
@supports (backdrop-filter: blur(8px)) and (background: color-mix(in srgb, red 10%, transparent)) {
  @media (min-width: 769px) { html body.a9soft.a9aura .simple-nav { background: color-mix(in srgb, var(--bg-card) 74%, transparent); -webkit-backdrop-filter: saturate(1.5) blur(18px); backdrop-filter: saturate(1.5) blur(18px); } }
  @media (max-width: 768px) { html body.a9soft.a9aura #sn-main { background: color-mix(in srgb, var(--bg-card) 78%, transparent); -webkit-backdrop-filter: saturate(1.5) blur(18px); backdrop-filter: saturate(1.5) blur(18px); } }
}
html body.a9soft.a9aura.a9-scrolled .simple-nav { box-shadow: 0 10px 30px -18px rgba(20,24,40,.35); }
html body.a9soft.a9aura #sn-sub { background: var(--bg-base); border-radius: 16px; }
@media (min-width: 769px) { #sn-main { position: relative; } }
#sn-sub { position: relative; }
html body.a9soft.a9aura .nav-pill, html body.a9soft.a9aura .sn-chip { position: relative; z-index: 1; border-radius: 999px !important; transition: color .25s, transform .2s var(--ease), background-color .25s; }
html body.a9soft.a9aura .nav-pill:active, html body.a9soft.a9aura .sn-chip:active { transform: scale(.94); }
.a9-ind { position: absolute; z-index: 0; pointer-events: none; border-radius: 999px; background: var(--primary-light); box-shadow: inset 0 0 0 1px var(--primary-bd);
  transition: left .42s cubic-bezier(.3,1.25,.4,1), top .42s cubic-bezier(.3,1.25,.4,1), width .42s cubic-bezier(.3,1.25,.4,1), height .42s cubic-bezier(.3,1.25,.4,1), opacity .2s; }
.a9-has-ind .nav-pill.active, .a9-has-ind .sn-chip.active { background: transparent !important; box-shadow: none !important; border-color: transparent !important; color: var(--primary-text) !important; font-weight: 650; }
html body.a9soft.a9aura .sn-badge { box-shadow: 0 0 0 2px var(--bg-card); }

/* ================= Tabel ================= */
html body.a9soft.a9aura .table-responsive { border-radius: 18px; overflow: auto; }
html body.a9soft.a9aura .modern-table tr { transition: background-color .2s; }

/* ================= Animasi masuk halaman ================= */
html body.a9soft.a9aura .tab-content { animation: a9tab .5s var(--ease) both !important; }
html body.a9soft.a9aura .tab-content > .card, html body.a9soft.a9aura .tab-content > .greeting { animation: a9up .6s var(--ease) both; }
html body.a9soft.a9aura .tab-content > :nth-child(2) { animation-delay: .05s; } html body.a9soft.a9aura .tab-content > :nth-child(3) { animation-delay: .1s; }
html body.a9soft.a9aura .tab-content > :nth-child(4) { animation-delay: .15s; } html body.a9soft.a9aura .tab-content > :nth-child(5) { animation-delay: .2s; }
html body.a9soft.a9aura .tab-content > :nth-child(n+6) { animation-delay: .25s; }
@keyframes a9tab { from { opacity: 0; } to { opacity: 1; } }
@keyframes a9up { from { opacity: 0; transform: translateY(14px); } to { opacity: 1; transform: none; } }

/* ================= Lain-lain ================= */
html body.a9soft.a9aura .toast { border-radius: 16px; animation: a9up .4s var(--ease) both; }
html body.a9soft.a9aura #to-top { border-radius: 50%; transition: transform .25s var(--ease), box-shadow .25s; }
html body.a9soft.a9aura #to-top:hover { transform: translateY(-3px); }
html body.a9soft.a9aura .modal-content, html body.a9soft.a9aura #preview-modal > div, html body.a9soft.a9aura #admin-settings-modal > div, html body.a9soft.a9aura .fd-modal { border-radius: 24px; animation: a9pop .4s var(--ease) both; }
@keyframes a9pop { from { opacity: 0; transform: scale(.95) translateY(8px); } to { opacity: 1; transform: none; } }
.a9-thm { max-height: min(78vh, 600px); overflow: auto; border-radius: 20px; animation: a9pop .3s var(--ease, ease-out) both; }
html body.a9soft.a9aura * { scrollbar-width: thin; scrollbar-color: var(--border-strong) transparent; }
html body.a9soft.a9aura ::-webkit-scrollbar { width: 10px; height: 10px; } html body.a9soft.a9aura ::-webkit-scrollbar-thumb { background: var(--border-strong); border-radius: 10px; border: 2px solid transparent; background-clip: content-box; }

/* ================= Halaman masuk ================= */
html body.a9soft.a9aura #login-page { overflow: hidden; isolation: isolate; }
html body.a9soft.a9aura #login-page .card, html body.a9soft.a9aura #login-page .login-card, html body.a9soft.a9aura #login-page .login-box, html body.a9soft.a9aura #login-page .login-container {
  border-radius: 28px; animation: a9up .8s var(--ease) both; background: var(--bg-card); }
@supports (backdrop-filter: blur(8px)) and (background: color-mix(in srgb, red 10%, transparent)) {
  html body.a9soft.a9aura #login-page .card, html body.a9soft.a9aura #login-page .login-card, html body.a9soft.a9aura #login-page .login-box, html body.a9soft.a9aura #login-page .login-container {
    background: color-mix(in srgb, var(--bg-card) 80%, transparent); -webkit-backdrop-filter: blur(22px) saturate(1.4); backdrop-filter: blur(22px) saturate(1.4); }
}
.a9-orb { position: absolute; z-index: -1; border-radius: 50%; pointer-events: none; filter: blur(60px); opacity: .5; will-change: transform;
  transform: translate3d(calc(var(--px, 0) * var(--k, 20px)), calc(var(--py, 0) * var(--k, 20px)), 0); transition: transform .5s ease-out; }
.a9-orb i { display: block; width: 100%; height: 100%; border-radius: 50%; animation: a9float 14s ease-in-out infinite alternate; }
.a9-orb.o1 { width: 46vmax; height: 46vmax; left: -14vmax; top: -16vmax; --k: 26px; } .a9-orb.o1 i { background: var(--primary); }
.a9-orb.o2 { width: 40vmax; height: 40vmax; right: -12vmax; bottom: -14vmax; --k: -22px; } .a9-orb.o2 i { background: var(--accent2); animation-duration: 18s; }
.a9-orb.o3 { width: 26vmax; height: 26vmax; right: 18%; top: -8vmax; --k: 14px; opacity: .3; } .a9-orb.o3 i { background: var(--primary-bd); animation-duration: 22s; }
@keyframes a9float { from { transform: translate(0,0) scale(1); } to { transform: translate(5vmax, 3vmax) scale(1.12); } }

@media (prefers-reduced-motion: reduce) {
  html body.a9soft.a9aura::before, html body.a9soft.a9aura .greeting::after, .a9-orb i { animation: none !important; }
  html body.a9soft.a9aura .tab-content, html body.a9soft.a9aura .tab-content > *, html body.a9soft.a9aura .card, html body.a9soft.a9aura #login-page .card { animation: none !important; }
  .a9-ind { transition: none; } .a9-rip { display: none; }
}
`;
    document.head.appendChild(css);
    document.body.classList.add('a9aura');

    // ---------- 3) Pakai tema baru sebagai awal (sekali saja per perangkat) ----------
    try {
        if (localStorage.getItem('a9_look') !== 'rv1') {
            localStorage.setItem('a9_look', 'rv1');
            localStorage.setItem('a9_theme2', 'tinta');      // Otomatis = Awan (terang) / Tinta (gelap). Tema lama tetap bisa dipilih lagi.
            if (typeof window.applyTheme === 'function') window.applyTheme();
        }
    } catch (e) { }

    // ---------- 4) Interaksi ----------
    // 4a) Bilah progres gulir + bayangan navigasi saat digulir
    const bar = document.createElement('div'); bar.id = 'a9-prog'; bar.setAttribute('aria-hidden', 'true'); document.body.appendChild(bar);
    let tick = false;
    function onScroll() {
        if (tick) return; tick = true;
        requestAnimationFrame(() => {
            tick = false;
            const el = document.documentElement, max = el.scrollHeight - el.clientHeight, y = window.scrollY || el.scrollTop || 0;
            document.body.classList.toggle('a9-scrolled', y > 8);
        });
    }
    window.addEventListener('scroll', onScroll, { passive: true }); window.addEventListener('resize', onScroll, { passive: true }); onScroll();

    // 4b) Efek riak pada tombol
    if (false) document.addEventListener('pointerdown', e => {
        const t = e.target.closest && e.target.closest('.btn'); if (!t || t.disabled) return;
        const r = t.getBoundingClientRect(), d = Math.max(r.width, r.height) * 2, sp = document.createElement('span');
        sp.className = 'a9-rip'; sp.style.cssText = 'width:' + d + 'px;height:' + d + 'px;left:' + (e.clientX - r.left - d / 2) + 'px;top:' + (e.clientY - r.top - d / 2) + 'px;';
        t.appendChild(sp); setTimeout(() => sp.remove(), 650);
    }, { passive: true });

    // 4c) Sorotan mengikuti kursor pada kartu kecil
    const TILES = '.jd, .fv-folder, .fv-file, .lb-card, .osce-st, .sm-card, .prog-stat, .upd-card';
    let raf = 0;
    if (false) document.addEventListener('pointermove', e => {
        if (e.pointerType !== 'mouse' || raf) return;
        const t = e.target.closest && e.target.closest(TILES); if (!t) return;
        raf = requestAnimationFrame(() => { raf = 0; const r = t.getBoundingClientRect(); t.style.setProperty('--mx', (e.clientX - r.left) + 'px'); t.style.setProperty('--my', (e.clientY - r.top) + 'px'); });
    }, { passive: true });

    // 4d) Penanda menu yang meluncur (menu dibuat ulang tiap pindah halaman, penanda dipasang lagi dan bergeser mulus)
    function slider(id) {
        const c = $(id); if (!c || c.dataset.a9ind) return !!c;
        c.dataset.a9ind = '1';
        const ind = document.createElement('span'); ind.className = 'a9-ind'; ind.setAttribute('aria-hidden', 'true');
        function place() {
            try {
                if (!c.contains(ind)) c.insertBefore(ind, c.firstChild);
                const a = c.querySelector('.active');
                if (!a || !c.getClientRects().length) { ind.style.opacity = '0'; c.classList.remove('a9-has-ind'); return; }
                ind.style.opacity = '1'; c.classList.add('a9-has-ind');
                ind.style.left = a.offsetLeft + 'px'; ind.style.top = a.offsetTop + 'px'; ind.style.width = a.offsetWidth + 'px'; ind.style.height = a.offsetHeight + 'px';
            } catch (e) { }
        }
        new MutationObserver(place).observe(c, { childList: true });
        window.addEventListener('resize', place, { passive: true });
        setTimeout(place, 60); setTimeout(place, 600);
        return true;
    }
    let tries = 0;
    const wait = setInterval(() => { tries++; const a = slider('sn-main'), b = slider('sn-sub'); if ((a && b) || tries > 40) clearInterval(wait); }, 250);

    // 4e) Halaman masuk: bola cahaya melayang yang sedikit mengikuti kursor
    function loginFx() {
        return;
        const lp = $('login-page'); if (!lp || lp.dataset.a9fx) return; lp.dataset.a9fx = '1';
        try { if (getComputedStyle(lp).position === 'static') lp.style.position = 'relative'; } catch (e) { }
        ['o1', 'o2', 'o3'].forEach(k => { const o = document.createElement('div'); o.className = 'a9-orb ' + k; o.innerHTML = '<i></i>'; lp.insertBefore(o, lp.firstChild); });
        if (!REDUCED) lp.addEventListener('pointermove', e => {
            lp.style.setProperty('--px', ((e.clientX / window.innerWidth) - .5).toFixed(3)); lp.style.setProperty('--py', ((e.clientY / window.innerHeight) - .5).toFixed(3));
        }, { passive: true });
    }
    loginFx(); window.addEventListener('DOMContentLoaded', loginFx); setTimeout(loginFx, 400);
})();

// ==========================================================================
// BAGIAN 25 - BENTUK BARU "KAPSUL & SQUIRCLE" (bukan sekadar ganti warna)
//   - Navigasi: HP = dock melayang berbentuk kapsul; laptop = pulau kapsul di tengah (menu ganti halaman meluncur).
//   - Kartu: sudut sangat bulat tanpa garis tepi, judul diberi lencana ikon, tiap judul bagian punya penanda warna.
//   - Isian, tombol, filter: semua berbentuk kapsul. Kotak filter berkas diubah jadi deretan kapsul.
//   - Daftar berkas Materi/Lab/Tutorial: kartu poster, kartu pertama lebih besar (gaya bento), kondisi kosong yang ramah.
//   - Seret-untuk-urut (dipakai Rangkuman pertanyaan & daftar Pertanyaan belum terjawab).
//   Hanya tampilan; data dan fungsi tidak disentuh.
// ==========================================================================
(function () {
    'use strict';

    // ---------- Seret untuk mengatur urutan (mouse & sentuh) ----------
    window.__a9Sortable = function (list, itemSel, onDrop) {
        if (!list || list.dataset.a9sort) return;
        list.dataset.a9sort = '1';
        const items = () => Array.prototype.filter.call(list.children, el => el.matches(itemSel));
        list.addEventListener('pointerdown', e => {
            if (e.button != null && e.button > 0) return;
            const grip = e.target.closest && e.target.closest('.a9-grip'); if (!grip || !list.contains(grip)) return;
            const item = grip.closest(itemSel); if (!item || item.parentNode !== list) return;
            e.preventDefault();
            const group = item.dataset.n || '', before = items();
            item.classList.add('a9-dragging'); list.classList.add('a9-sorting');
            try { grip.setPointerCapture(e.pointerId); } catch (x) { }
            let lastY = e.clientY, raf = 0;
            const place = y => {
                const sibs = items().filter(x => x !== item && (x.dataset.n || '') === group);
                let tgt = null;
                for (const s of sibs) { const r = s.getBoundingClientRect(); if (y < r.top + r.height / 2) { tgt = s; break; } }
                if (tgt) { if (item.nextElementSibling !== tgt) list.insertBefore(item, tgt); }
                else if (sibs.length) { const last = sibs[sibs.length - 1]; if (last.nextElementSibling !== item) last.after(item); }
            };
            const auto = () => {
                raf = 0; const h = window.innerHeight, edge = 70; let dy = 0;
                if (lastY < edge) dy = -Math.ceil((edge - lastY) / 5); else if (lastY > h - edge) dy = Math.ceil((lastY - (h - edge)) / 5);
                if (dy) { window.scrollBy(0, dy); place(lastY); raf = requestAnimationFrame(auto); }
            };
            const move = ev => { lastY = ev.clientY; place(lastY); if (!raf) raf = requestAnimationFrame(auto); };
            const end = () => {
                grip.removeEventListener('pointermove', move); grip.removeEventListener('pointerup', end); grip.removeEventListener('pointercancel', end);
                cancelAnimationFrame(raf); item.classList.remove('a9-dragging'); list.classList.remove('a9-sorting');
                try { grip.releasePointerCapture(e.pointerId); } catch (x) { }
                const after = items();
                if (after.some((el, i) => el !== before[i])) { try { onDrop(); } catch (x) { console.error(x); } }
            };
            grip.addEventListener('pointermove', move); grip.addEventListener('pointerup', end); grip.addEventListener('pointercancel', end);
        });
    };

    // ---------- Gaya bentuk ----------
    const css = document.createElement('style');
    css.id = 'a9-shape';
    css.textContent = `
html body.a9soft.a9aura.a9shape { --r-xl: 32px; --r-lg: 24px; --r-md: 18px; --pill: 999px; }

/* titik-titik halus di latar (bentuk, bukan warna) */
html body.a9soft.a9aura.a9shape::after { content: ''; position: fixed; inset: 0; z-index: -1; pointer-events: none; opacity: .5;
  background-image: radial-gradient(var(--border-strong) 1px, transparent 1.3px); background-size: 26px 26px;
  -webkit-mask-image: radial-gradient(ellipse 70% 55% at 50% 0%, #000, transparent 75%); mask-image: radial-gradient(ellipse 70% 55% at 50% 0%, #000, transparent 75%); }

/* ================= Navigasi ================= */
@media (min-width: 769px) {
  html body.a9soft.a9aura.a9shape .simple-nav { background: linear-gradient(var(--bg-base) 62%, transparent) !important; -webkit-backdrop-filter: none !important; backdrop-filter: none !important; border: 0 !important; box-shadow: none !important; padding: 14px 16px 8px; }
  html body.a9soft.a9aura.a9shape #sn-main { width: fit-content; max-width: 100%; margin: 0 auto; padding: 6px; gap: 2px; border-radius: 30px; border: 1px solid var(--border-color); background: var(--bg-card); box-shadow: var(--shadow-lg); }
  html body.a9soft.a9aura.a9shape #sn-sub { width: fit-content; max-width: 100%; margin: 10px auto 0; padding: 5px; border-radius: 24px; background: var(--input-bg); border: 1px solid var(--border-color); box-shadow: none; }
  html body.a9soft.a9aura.a9shape #sn-main .nav-pill { transition: transform .3s cubic-bezier(.3,1.4,.4,1), color .25s; }
  html body.a9soft.a9aura.a9shape #sn-main .nav-pill:hover { transform: translateY(-3px) scale(1.07); }
  html body.a9soft.a9aura.a9shape #sn-main .nav-pill:active { transform: scale(.95); }
}
@media (max-width: 768px) {
  html body.a9soft.a9aura.a9shape { padding-bottom: 112px; }
  html body.a9soft.a9aura.a9shape #sn-main { left: 12px !important; right: 12px !important; bottom: calc(10px + env(safe-area-inset-bottom)) !important; border-radius: 30px !important; border: 1px solid var(--border-color) !important;
    padding: 6px !important; background: var(--bg-card); box-shadow: 0 22px 44px -14px rgba(10,14,30,.42), 0 2px 6px rgba(10,14,30,.08) !important; }
  html body.a9soft.a9aura.a9shape #sn-sub { border-radius: 22px; background: var(--input-bg); border: 1px solid var(--border-color); }
  html body.a9soft.a9aura.a9shape #toast-wrap { bottom: 124px; } html body.a9soft.a9aura.a9shape #to-top { bottom: 128px; }
}

/* ================= Kartu & judul ================= */
html body.a9soft.a9aura.a9shape .card { border: 0; border-radius: var(--r-xl);
  box-shadow: 0 0 0 1px color-mix(in srgb, var(--border-color) 70%, transparent), 0 1px 2px rgba(20,24,40,.04), 0 24px 48px -28px rgba(20,24,40,.28) !important; }
html body.a9soft.a9aura.a9shape .card:hover { box-shadow: 0 0 0 1px var(--border-strong), 0 1px 2px rgba(20,24,40,.05), 0 30px 56px -28px rgba(20,24,40,.36) !important; }
html body.a9soft.a9aura.a9shape.theme-dark .card { box-shadow: 0 0 0 1px color-mix(in srgb, var(--border-color) 80%, transparent), 0 28px 52px -28px rgba(0,0,0,.8) !important; }
html body.a9soft.a9aura.a9shape .card-header { border-bottom: 0 !important; padding-bottom: 4px; }
html body.a9soft.a9aura.a9shape .card-title, html body.a9soft.a9aura.a9shape .card-header > h1, html body.a9soft.a9aura.a9shape .card-header > h2, html body.a9soft.a9aura.a9shape .card-header > h3 { font-size: 1.35rem; display: flex; align-items: center; gap: 12px; }
.a9-ib { display: inline-grid; place-items: center; flex: none; width: 44px; height: 44px; border-radius: 16px; font-size: 22px; line-height: 1;
  background: var(--primary-light); box-shadow: inset 0 0 0 1px var(--primary-bd); transform: rotate(-4deg); transition: transform .35s cubic-bezier(.3,1.5,.4,1); }
.card:hover .a9-ib { transform: rotate(3deg) scale(1.08); }
html body.a9soft.a9aura.a9shape .greeting { border-radius: 38px 38px 38px 10px; }

/* ================= Tombol, chip, isian ================= */
html body.a9soft.a9aura.a9shape .btn, html body.a9soft.a9aura.a9shape .chip, html body.a9soft.a9aura.a9shape .sj-tabs button, html body.a9soft.a9aura.a9shape .sjx-tabs button,
html body.a9soft.a9aura.a9shape .sjx-chips button, html body.a9soft.a9aura.a9shape .sj-bloks button, html body.a9soft.a9aura.a9shape .sj-hints button, html body.a9soft.a9aura.a9shape .sjx-acts button { border-radius: var(--pill); }
html body.a9soft.a9aura.a9shape .btn-sm { padding-left: 14px; padding-right: 14px; }
html body.a9soft.a9aura.a9shape .modern-input { border-radius: 18px; }
html body.a9soft.a9aura.a9shape select.modern-input { border-radius: var(--pill); }
html body.a9soft.a9aura.a9shape .option-label { border-radius: 22px; }
html body.a9soft.a9aura.a9shape .modal-content, html body.a9soft.a9aura.a9shape #preview-modal > div, html body.a9soft.a9aura.a9shape #admin-settings-modal > div, html body.a9soft.a9aura.a9shape .fd-modal, html body.a9soft.a9aura.a9shape .a9s-sheet { border-radius: 32px; }
html body.a9soft.a9aura.a9shape .a9s-card { border-radius: 26px; }

/* ================= Daftar berkas (Materi, Lab, Skills Lab, Tutorial) ================= */
html body.a9soft.a9aura.a9shape .lb-top { display: flex; gap: 12px; align-items: center; }
html body.a9soft.a9aura.a9shape .lb-top .fd-search { flex: 1; min-width: 0; height: 54px; padding: 0 22px; border-radius: var(--pill); font-size: 16px; background: var(--input-bg); border: 1px solid transparent; box-shadow: inset 0 0 0 1px var(--border-color); }
html body.a9soft.a9aura.a9shape .lb-top .fd-search:focus { background: var(--bg-card); box-shadow: 0 0 0 4px var(--ring), inset 0 0 0 1px var(--primary); }
html body.a9soft.a9aura.a9shape .fd-views { display: inline-flex; padding: 5px; gap: 4px; border-radius: var(--pill); background: var(--input-bg); box-shadow: inset 0 0 0 1px var(--border-color); border: 0; }
html body.a9soft.a9aura.a9shape .fd-vbtn { width: 44px; height: 44px; border-radius: 50%; border: 0; background: transparent; color: var(--text-muted); font-size: 18px; cursor: pointer; transition: background-color .25s, transform .25s cubic-bezier(.3,1.5,.4,1), color .2s; }
html body.a9soft.a9aura.a9shape .fd-vbtn.active { background: var(--bg-card); color: var(--primary-text); box-shadow: 0 6px 14px -6px rgba(20,24,40,.35); transform: scale(1.06); }
html body.a9soft.a9aura.a9shape .lb-filters { display: flex; flex-wrap: wrap; gap: 10px; margin: 14px 0 6px; }
html body.a9soft.a9aura.a9shape .lb-f { display: inline-flex; flex-direction: row; align-items: center; gap: 8px; margin: 0; padding: 2px 6px 2px 16px; border-radius: var(--pill); background: var(--input-bg); box-shadow: inset 0 0 0 1px var(--border-color); transition: box-shadow .25s; }
html body.a9soft.a9aura.a9shape .lb-f:focus-within { box-shadow: 0 0 0 3px var(--ring), inset 0 0 0 1px var(--primary); }
html body.a9soft.a9aura.a9shape .lb-f > span { font-size: 12px; font-weight: 700; letter-spacing: .02em; text-transform: uppercase; color: var(--text-muted); white-space: nowrap; }
html body.a9soft.a9aura.a9shape .lb-f select.modern-input { width: auto; min-width: 120px; max-width: 220px; border: 0; background-color: transparent; box-shadow: none; padding: 10px 8px; margin: 0; }
html body.a9soft.a9aura.a9shape .lb-bar { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; margin: 12px 0 6px; }
html body.a9soft.a9aura.a9shape .lb-count { margin-right: auto; font-weight: 600; color: var(--text-muted); padding: 6px 14px; border-radius: var(--pill); background: var(--primary-light); color: var(--primary-text); }
html body.a9soft.a9aura.a9shape .lb-bar .chip.active { background: var(--primary); color: var(--on-primary); border-color: transparent; }
html body.a9soft.a9aura.a9shape .lb:not(.lb-list) .lb-grid { grid-template-columns: repeat(auto-fill, minmax(210px, 1fr)); gap: 18px; }
@media (min-width: 900px) { html body.a9soft.a9aura.a9shape .lb:not(.lb-list) .lb-grid > .lb-card:first-child { grid-column: span 2; } html body.a9soft.a9aura.a9shape .lb:not(.lb-list) .lb-grid > .lb-card:first-child .lb-thumb { aspect-ratio: 21 / 9; } }
html body.a9soft.a9aura.a9shape .lb-card { border: 0; border-radius: 28px; overflow: hidden; background: var(--bg-card); box-shadow: 0 0 0 1px var(--border-color), 0 18px 36px -24px rgba(20,24,40,.35); }
html body.a9soft.a9aura.a9shape .lb:not(.lb-list) .lb-thumb { margin: 8px 8px 0; border-radius: 22px; overflow: hidden; }
html body.a9soft.a9aura.a9shape .lb:not(.lb-list) .lb-body { padding: 12px 18px 18px; }
html body.a9soft.a9aura.a9shape .lb-title { font-weight: 650; letter-spacing: -.01em; }
html body.a9soft.a9aura.a9shape .lb-tag { border-radius: var(--pill); padding: 3px 11px; }
html body.a9soft.a9aura.a9shape .lb-kind { border-radius: var(--pill); }
html body.a9soft.a9aura.a9shape .lb-fav, html body.a9soft.a9aura.a9shape .lb-more { border-radius: 50%; }
html body.a9soft.a9aura.a9shape .lb-sec { display: inline-block; margin: 18px 0 10px; padding: 5px 14px; border-radius: var(--pill); background: var(--input-bg); font-weight: 700; font-size: 13px; }
html body.a9soft.a9aura.a9shape .lb-empty { grid-column: 1 / -1; padding: 56px 20px; border: 2px dashed var(--border-strong); border-radius: 30px; background: color-mix(in srgb, var(--primary-light) 40%, transparent); color: var(--text-muted); text-align: center; }
html body.a9soft.a9aura.a9shape .lb-empty::before { content: '\\1F5C2\\FE0F'; display: block; font-size: 46px; margin-bottom: 10px; animation: a9bob 3.4s ease-in-out infinite; }
@keyframes a9bob { 50% { transform: translateY(-7px) rotate(-4deg); } }
@media (max-width: 640px) { html body.a9soft.a9aura.a9shape .lb-f { flex: 1 1 100%; } html body.a9soft.a9aura.a9shape .lb-f select.modern-input { flex: 1; max-width: none; } }

/* ================= Tutorial (Seven Jump) ================= */
html body.a9soft.a9aura.a9shape .sj-card { border: 0; border-radius: 30px; box-shadow: 0 0 0 1px var(--border-color), 0 22px 44px -30px rgba(20,24,40,.3); }
html body.a9soft.a9aura.a9shape .sj-card h4 { position: relative; padding-left: 16px; }
html body.a9soft.a9aura.a9shape .sj-card h4::before { content: ''; position: absolute; left: 0; top: .18em; bottom: .18em; width: 6px; border-radius: 6px; background: var(--primary); background: linear-gradient(var(--primary), var(--accent2)); }
html body.a9soft.a9aura.a9shape .sj-q { border-radius: 24px; transition: box-shadow .4s, background-color .4s; }
.sj-q.a9-flash { animation: a9flash 1.2s ease; } @keyframes a9flash { 0%, 100% { box-shadow: 0 0 0 0 transparent; } 30% { box-shadow: 0 0 0 6px var(--ring); } }
.a9-grip { display: inline-grid; place-items: center; flex: none; width: 32px; height: 32px; border-radius: 12px; font-size: 18px; line-height: 1; color: var(--text-muted); cursor: grab; touch-action: none; user-select: none; -webkit-user-select: none; transition: background-color .2s, color .2s; }
.a9-grip:hover { background: var(--primary-light); color: var(--primary-text); } .a9-grip:active { cursor: grabbing; }
.sj-sumrow { display: flex; align-items: center; gap: 12px; padding: 8px 14px 8px 8px; margin-bottom: 8px; border-radius: 22px; background: var(--input-bg); box-shadow: inset 0 0 0 1px var(--border-color); cursor: pointer; transition: background-color .2s, box-shadow .25s, transform .25s; }
.sj-sumrow:hover { background: var(--primary-light); }
.sj-sumn { display: inline-grid; place-items: center; flex: none; width: 30px; height: 30px; border-radius: 50%; font-weight: 700; font-size: 13px; background: var(--primary); color: var(--on-primary); }
.sj-sumq { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-weight: 550; }
.sj-sumc { flex: none; font-size: 12px; padding: 3px 10px; border-radius: 999px; background: var(--bg-card); color: var(--text-muted); box-shadow: inset 0 0 0 1px var(--border-color); }
.a9-dragging { position: relative; z-index: 5; background: var(--bg-card) !important; transform: scale(1.025); box-shadow: 0 24px 48px -14px rgba(0,0,0,.45), 0 0 0 2px var(--primary) !important; cursor: grabbing; transition: none !important; }
.a9-sorting { user-select: none; -webkit-user-select: none; }
.sjx-item.a9-has-grip { position: relative; padding-left: 48px; }
.sjx-item.a9-has-grip > .a9-grip { position: absolute; left: 10px; top: 10px; }
html body.a9soft.a9aura.a9shape .sjx-item { border-radius: 22px; }

/* ================= Halaman masuk ================= */
html body.a9soft.a9aura.a9shape #login-page .card, html body.a9soft.a9aura.a9shape #login-page .login-card, html body.a9soft.a9aura.a9shape #login-page .login-box, html body.a9soft.a9aura.a9shape #login-page .login-container { border-radius: 40px; }
html body.a9soft.a9aura.a9shape #login-page .modern-input, html body.a9soft.a9aura.a9shape #login-page .btn { border-radius: var(--pill); }
@media (prefers-reduced-motion: reduce) { .a9-ib, .lb-empty::before { animation: none !important; transition: none !important; } }
`;
    document.head.appendChild(css);
    document.body.classList.add('a9shape');

    // ---------- Lencana ikon di judul (emoji di depan judul jadi kotak melengkung) ----------
    const EM = /^\s*((?:\p{Extended_Pictographic}|\p{Emoji_Presentation})(?:\uFE0F|\u200D\p{Extended_Pictographic}|[\u{1F3FB}-\u{1F3FF}])*)\s*/u;
    function badges() {
        document.querySelectorAll('.card-title, .card-header > h1, .card-header > h2, .card-header > h3').forEach(el => {
            const f = el.firstChild; if (!f) return;
            if (f.nodeType === 1 && f.classList && f.classList.contains('a9-ib')) return;
            if (f.nodeType !== 3) return;
            const m = f.nodeValue.match(EM); if (!m) return;
            const sp = document.createElement('span'); sp.className = 'a9-ib'; sp.setAttribute('aria-hidden', 'true'); sp.textContent = m[1];
            f.nodeValue = f.nodeValue.slice(m[0].length);
            el.insertBefore(sp, f);
        });
    }
    try { badges(); setInterval(() => { if (!document.hidden) badges(); }, 3000); } catch (e) { }
})();

// ==========================================================================
// BAGIAN 26 - LOGIN CEPAT: FACE ID / SIDIK JARI / WINDOWS HELLO
//   Cara kerja (jujur): setelah login normal, kamu bisa mengaktifkan login cepat di perangkat ini.
//   - Perangkat membuat kunci WebAuthn (Face ID / sidik jari / PIN layar). Password TIDAK disimpan polos.
//   - Password dienkripsi AES-GCM. Kuncinya diturunkan dari verifikasi biometrik (ekstensi PRF) bila didukung,
//     atau disimpan sebagai kunci non-ekspor di IndexedDB perangkat ini (cadangan).
//   - Saat "Masuk cepat": biometrik diverifikasi dulu, lalu password terbuka dan dipakai login resmi ke server
//     seperti biasa (server tetap memeriksa password). Tidak ada server yang diubah.
//   Wajib HTTPS. Satu akun per perangkat. Bisa dimatikan kapan saja di Pengaturan.
// ==========================================================================
(function () {
    'use strict';
    const $ = id => document.getElementById(id);
    const KEY = 'a9_bio_v1', enc = new TextEncoder(), dec = new TextDecoder();
    const rand = n => crypto.getRandomValues(new Uint8Array(n));
    const b64u = buf => { const b = new Uint8Array(buf); let s = ''; b.forEach(x => { s += String.fromCharCode(x); }); return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''); };
    const unb64 = str => { str = String(str).replace(/-/g, '+').replace(/_/g, '/'); while (str.length % 4) str += '='; const s = atob(str), b = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) b[i] = s.charCodeAt(i); return b; };
    const esc = t => String(t == null ? '' : t).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

    // ---------- dukungan perangkat ----------
    let supported = false;
    const ready = (async () => {
        try {
            supported = !!(window.isSecureContext && window.PublicKeyCredential && navigator.credentials && window.crypto && crypto.subtle && window.indexedDB
                && await PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable());
        } catch (e) { supported = false; }
        return supported;
    })();

    // ---------- penyimpanan ----------
    const getRec = () => { try { const r = JSON.parse(localStorage.getItem(KEY) || 'null'); return r && r.cid && r.ct ? r : null; } catch (e) { return null; } };
    const idb = () => new Promise((res, rej) => { const q = indexedDB.open('a9bio', 1); q.onupgradeneeded = () => q.result.createObjectStore('k'); q.onsuccess = () => res(q.result); q.onerror = () => rej(q.error); });
    const idbGet = async k => { const db = await idb(); return new Promise((res, rej) => { const r = db.transaction('k').objectStore('k').get(k); r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); }); };
    const idbSet = async (k, v) => { const db = await idb(); return new Promise((res, rej) => { const t = db.transaction('k', 'readwrite'); t.objectStore('k').put(v, k); t.oncomplete = () => res(); t.onerror = () => rej(t.error); }); };
    const idbDel = async k => { try { const db = await idb(); await new Promise(res => { const t = db.transaction('k', 'readwrite'); t.objectStore('k').delete(k); t.oncomplete = res; t.onerror = res; }); } catch (e) { } };
    async function clearRec() { try { localStorage.removeItem(KEY); } catch (e) { } await idbDel('aes'); }

    const aes = (raw) => crypto.subtle.importKey('raw', raw, { name: 'AES-GCM' }, false, ['encrypt', 'decrypt']);
    async function prfGet(rawId, salt) {
        const asr = await navigator.credentials.get({ publicKey: { challenge: rand(32), allowCredentials: [{ type: 'public-key', id: rawId }], userVerification: 'required', timeout: 60000, extensions: { prf: { eval: { first: salt } } } } });
        const x = asr && asr.getClientExtensionResults && asr.getClientExtensionResults();
        return x && x.prf && x.prf.results && x.prf.results.first || null;
    }

    // ---------- aktifkan ----------
    async function enable(nim, pw, nama) {
        if (!(await ready)) throw new Error('tidak_didukung');
        const salt = rand(32);
        const mk = withExt => ({ publicKey: Object.assign({
            rp: { name: 'Portal A9' }, user: { id: rand(16), name: nim, displayName: nama || nim }, challenge: rand(32),
            pubKeyCredParams: [{ type: 'public-key', alg: -7 }, { type: 'public-key', alg: -257 }],
            authenticatorSelection: { authenticatorAttachment: 'platform', userVerification: 'required', residentKey: 'discouraged' },
            timeout: 60000, attestation: 'none' }, withExt ? { extensions: { prf: { eval: { first: salt } } } } : {}) });
        let cred;
        try { cred = await navigator.credentials.create(mk(true)); }
        catch (e) { if (e && (e.name === 'NotAllowedError' || e.name === 'AbortError')) throw e; cred = await navigator.credentials.create(mk(false)); }   // browser lama: ulangi tanpa ekstensi
        if (!cred) throw new Error('batal');
        const ext = (cred.getClientExtensionResults && cred.getClientExtensionResults()) || {};
        let first = ext.prf && ext.prf.results && ext.prf.results.first || null;
        if (!first && ext.prf && ext.prf.enabled) { try { first = await prfGet(cred.rawId, salt); } catch (e) { first = null; } }
        let mode, key;
        if (first) { mode = 'prf'; key = await aes(first); }
        else { mode = 'key'; key = await crypto.subtle.generateKey({ name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']); await idbSet('aes', key); }
        const iv = rand(12), ct = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, enc.encode(pw));
        localStorage.setItem(KEY, JSON.stringify({ v: 1, nim, nama: nama || '', cid: b64u(cred.rawId), mode, salt: b64u(salt), iv: b64u(iv), ct: b64u(ct) }));
        return mode;
    }

    // ---------- masuk cepat ----------
    let viaBio = false, busy = false;
    async function quickLogin() {
        const rec = getRec(); if (!rec || busy) return;
        busy = true; setBtn(true);
        let pw = null;
        try {
            const pk = { challenge: rand(32), allowCredentials: [{ type: 'public-key', id: unb64(rec.cid) }], userVerification: 'required', timeout: 60000 };
            if (rec.mode === 'prf') pk.extensions = { prf: { eval: { first: unb64(rec.salt) } } };
            const asr = await navigator.credentials.get({ publicKey: pk });
            let key;
            if (rec.mode === 'prf') {
                const x = asr.getClientExtensionResults && asr.getClientExtensionResults();
                const first = x && x.prf && x.prf.results && x.prf.results.first; if (!first) throw new Error('prf');
                key = await aes(first);
            } else key = await idbGet('aes');
            if (!key) throw new Error('kunci');
            pw = dec.decode(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: unb64(rec.iv) }, key, unb64(rec.ct)));
        } catch (e) {
            busy = false; setBtn(false);
            if (e && (e.name === 'NotAllowedError' || e.name === 'AbortError')) return;   // dibatalkan
            if (confirm('Login cepat di perangkat ini rusak atau tidak bisa dibuka. Hapus lalu atur ulang dari Pengaturan?')) { await clearRec(); refreshLoginBtn(); }
            return;
        }
        try {
            viaBio = true;
            const r = await window.__a9BioLogin(rec.nim, pw);
            if (r && r.ok === false && r.alasan === 'salah') {
                if (confirm('Password yang tersimpan sudah tidak cocok (mungkin sudah diganti). Hapus login cepat di perangkat ini? Masuk manual lalu aktifkan lagi di Pengaturan.')) { await clearRec(); refreshLoginBtn(); }
            }
        } finally { viaBio = false; busy = false; setBtn(false); pw = null; }
    }

    // ---------- tombol di halaman masuk ----------
    function setBtn(on) { const b = $('a9-bio-login'); if (b) b.classList.toggle('busy', !!on); }
    function refreshLoginBtn() {
        const lp = $('login-page'); if (!lp) return;
        let box = $('a9-bio-login'); const rec = getRec();
        if (!rec || !supported) { if (box) box.style.display = 'none'; return; }
        if (!box) {
            box = document.createElement('div'); box.id = 'a9-bio-login';
            box.innerHTML = '<button type="button" class="a9-bio-btn" id="a9-bio-go"><span class="a9-bio-ic" aria-hidden="true">\uD83D\uDD10</span><span class="a9-bio-t"><b>Masuk cepat</b><small></small></span><span class="a9-bio-arr" aria-hidden="true">\u2192</span></button><button type="button" class="a9-bio-x" id="a9-bio-x">Lupakan perangkat ini</button>';
            const anchor = $('a9-login-form') || $('guest-fields');
            if (!anchor || !anchor.parentNode) return;
            anchor.parentNode.insertBefore(box, anchor);
            $('a9-bio-go').addEventListener('click', quickLogin);
            $('a9-bio-x').addEventListener('click', async () => { if (confirm('Hapus login cepat (Face ID / sidik jari) dari perangkat ini?')) { await clearRec(); refreshLoginBtn(); } });
        }
        box.style.display = '';
        box.querySelector('small').textContent = 'Face ID / sidik jari \u00b7 ' + (rec.nama || rec.nim);
    }

    // ---------- tawaran setelah login ----------
    let pending = null, lastNim = '';
    window.__a9OnLogin = function (nim, pw, r) {
        lastNim = nim;
        if (viaBio) { pending = null; return; }
        pending = { nim, pw, nama: r && r.nama };
        setTimeout(offer, 1800);
    };
    const noKey = nim => 'a9_bio_no_' + nim;
    async function offer() {
        if (!pending || !(await ready) || getRec() || $('a9-bio-card')) return;
        try { if (localStorage.getItem(noKey(pending.nim))) return; } catch (e) { }
        const c = document.createElement('div'); c.id = 'a9-bio-card'; c.setAttribute('role', 'dialog'); c.setAttribute('aria-label', 'Aktifkan login cepat');
        c.innerHTML = '<div class="a9-bio-card-ic" aria-hidden="true">\u26A1</div><div class="a9-bio-card-b"><b>Masuk lebih cepat?</b><span>Aktifkan Face ID / sidik jari di perangkat ini. Lain kali cukup satu sentuhan.</span><div class="a9-bio-card-a"><button type="button" class="btn btn-primary btn-sm" data-a="on">Aktifkan</button><button type="button" class="btn btn-outline btn-sm" data-a="later">Nanti</button><button type="button" class="a9-bio-never" data-a="never">Jangan tanya lagi</button></div></div>';
        document.body.appendChild(c);
        c.addEventListener('click', async e => {
            const a = e.target.closest('[data-a]'); if (!a) return;
            const act = a.dataset.a;
            if (act === 'on') {
                a.disabled = true;
                try { await enable(pending.nim, pending.pw, pending.nama); pending = null; c.remove(); toast('Login cepat aktif. Lain kali tekan \u201cMasuk cepat\u201d.'); }
                catch (err) { a.disabled = false; if (!(err && (err.name === 'NotAllowedError' || err.name === 'AbortError'))) toast('Gagal mengaktifkan: perangkat ini belum mendukung.'); }
            } else { if (act === 'never') { try { localStorage.setItem(noKey(pending.nim), '1'); } catch (x) { } } pending = null; c.remove(); }
        });
    }
    function toast(t) {
        const d = document.createElement('div'); d.className = 'a9-bio-toast'; d.textContent = t; document.body.appendChild(d);
        setTimeout(() => d.classList.add('out'), 3200); setTimeout(() => d.remove(), 3700);
    }

    // ---------- bagian di Pengaturan ----------
    function drawSettings(sec) {
        const body = sec.querySelector('#a9s-bio-body'), msg = sec.querySelector('#a9s-bio-msg'); if (!body) return;
        const rec = getRec(), say = (t, ok) => { msg.textContent = t || ''; msg.style.color = ok ? 'var(--primary-text)' : 'var(--danger)'; };
        const nimNow = (typeof currentUser !== 'undefined' && currentUser && (currentUser.nim || (currentUser.role === 'admin' ? lastNim : ''))) || '';
        if (!supported) { body.innerHTML = '<p class="a9s-hint">Perangkat atau browser ini belum mendukung. Syaratnya: alamat web memakai HTTPS, serta Face ID, sidik jari, atau PIN layar sudah diaktifkan di perangkat.</p>'; return; }
        if (rec) {
            body.innerHTML = '<div class="a9s-row"><span>Status</span><b>Aktif \u00b7 ' + esc(rec.nama || rec.nim) + '</b></div><p class="a9s-hint">Tombol \u201cMasuk cepat\u201d muncul di halaman masuk perangkat ini.</p><button type="button" class="btn btn-outline btn-sm" id="a9s-bio-off">Matikan di perangkat ini</button>';
            body.querySelector('#a9s-bio-off').onclick = async () => { await clearRec(); drawSettings(sec); };
            return;
        }
        if (!nimNow) { body.innerHTML = '<p class="a9s-hint">Keluar lalu masuk dengan password sekali, kemudian buka lagi menu ini untuk mengaktifkannya.</p>'; return; }
        body.innerHTML = '<div class="form-group"><label for="a9s-bio-pw">Password sekarang (untuk memastikan ini kamu)</label><input type="password" id="a9s-bio-pw" class="modern-input" autocomplete="current-password"></div><button type="button" class="btn btn-primary btn-sm" id="a9s-bio-on">Aktifkan Face ID / sidik jari</button>';
        body.querySelector('#a9s-bio-on').onclick = async () => {
            const pw = $('a9s-bio-pw').value; if (!pw) { say('Isi password dulu.'); return; }
            const b = $('a9s-bio-on'); b.disabled = true; say('Memeriksa password\u2026', true);
            try {
                const r = await window.__a9Rpc('a9_login', { p_nim: nimNow, p_pw: pw });
                if (!r || !r.ok) { say('Password salah atau server tidak terjangkau.'); b.disabled = false; return; }
                say('Ikuti perintah Face ID / sidik jari\u2026', true);
                await enable(nimNow, pw, r.nama || (currentUser && (currentUser.fullName || currentUser.name)));
                drawSettings(sec); say('Login cepat aktif di perangkat ini.', true);
            } catch (e) { b.disabled = false; say(e && (e.name === 'NotAllowedError' || e.name === 'AbortError') ? 'Dibatalkan.' : 'Gagal mengaktifkan di perangkat ini.'); }
        };
    }
    function injectSettings(ov) {
        if (ov.querySelector('#a9s-bio')) return;
        const secs = Array.prototype.slice.call(ov.querySelectorAll('section.a9s-card'));
        const anchor = secs.find(s => /Tentang web/.test((s.querySelector('h4') || {}).textContent || '')) || secs[secs.length - 1]; if (!anchor) return;
        const sec = document.createElement('section'); sec.className = 'a9s-card'; sec.id = 'a9s-bio';
        sec.innerHTML = '<h4>Login cepat (Face ID / sidik jari)</h4><p class="a9s-hint">Password disimpan terenkripsi di perangkat ini dan hanya terbuka setelah verifikasi Face ID, sidik jari, atau PIN perangkat.</p><div id="a9s-bio-body"></div><div id="a9s-bio-msg" class="a9s-msg"></div>';
        anchor.parentNode.insertBefore(sec, anchor);
        ready.then(() => drawSettings(sec));
    }
    new MutationObserver(() => { const ov = $('a9-set'); if (ov) injectSettings(ov); }).observe(document.body, { childList: true });

    // ---------- gaya ----------
    const css = document.createElement('style'); css.id = 'a9-bio-css';
    css.textContent = `
#a9-bio-login { display: flex; flex-direction: column; align-items: stretch; gap: 6px; margin: 0 0 16px; }
.a9-bio-btn { display: flex; align-items: center; gap: 14px; width: 100%; padding: 12px 18px 12px 12px; border: 0; border-radius: 999px; cursor: pointer; text-align: left; font: inherit; color: var(--on-primary);
  background: var(--primary); background: linear-gradient(135deg, var(--primary), var(--accent2, var(--primary))); box-shadow: 0 16px 30px -16px var(--primary); transition: transform .25s cubic-bezier(.3,1.4,.4,1), box-shadow .25s; }
.a9-bio-btn:hover { transform: translateY(-2px); box-shadow: 0 22px 36px -16px var(--primary); } .a9-bio-btn:active { transform: scale(.97); }
.a9-bio-ic { display: grid; place-items: center; width: 46px; height: 46px; border-radius: 50%; font-size: 22px; background: rgba(255,255,255,.22); flex: none; animation: a9pulse 2.6s ease-in-out infinite; }
@keyframes a9pulse { 50% { box-shadow: 0 0 0 9px rgba(255,255,255,.12); } }
.a9-bio-t { display: flex; flex-direction: column; flex: 1; min-width: 0; line-height: 1.25; } .a9-bio-t b { font-size: 16px; } .a9-bio-t small { opacity: .9; font-size: 12.5px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.a9-bio-arr { font-size: 20px; opacity: .9; }
#a9-bio-login.busy .a9-bio-btn { opacity: .7; pointer-events: none; }
.a9-bio-x { align-self: center; border: 0; background: none; color: var(--text-muted); font-size: 12px; cursor: pointer; padding: 4px 10px; text-decoration: underline; }
#a9-bio-card { position: fixed; z-index: 100001; left: 50%; bottom: calc(24px + env(safe-area-inset-bottom)); width: min(440px, calc(100vw - 24px)); transform: translateX(-50%); display: flex; gap: 14px; padding: 16px 18px; border-radius: 28px;
  background: var(--bg-card); color: var(--text-main); box-shadow: 0 0 0 1px var(--border-color), 0 30px 60px -20px rgba(0,0,0,.5); animation: a9cardin .55s cubic-bezier(.2,1.2,.3,1) both; }
@keyframes a9cardin { from { opacity: 0; transform: translate(-50%, 30px) scale(.94); } to { opacity: 1; transform: translate(-50%, 0) scale(1); } }
.a9-bio-card-ic { display: grid; place-items: center; flex: none; width: 48px; height: 48px; border-radius: 18px; font-size: 24px; background: var(--primary-light); box-shadow: inset 0 0 0 1px var(--primary-bd); }
.a9-bio-card-b { display: flex; flex-direction: column; gap: 4px; min-width: 0; } .a9-bio-card-b span { font-size: 13.5px; color: var(--text-muted); }
.a9-bio-card-a { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; margin-top: 8px; }
.a9-bio-never { border: 0; background: none; color: var(--text-muted); font-size: 12px; cursor: pointer; text-decoration: underline; padding: 4px; }
.a9-bio-toast { position: fixed; z-index: 100002; left: 50%; bottom: calc(96px + env(safe-area-inset-bottom)); transform: translateX(-50%); padding: 12px 20px; border-radius: 999px; background: var(--text-main); color: var(--bg-card); font-size: 14px; box-shadow: 0 20px 40px -14px rgba(0,0,0,.5); animation: a9cardin .4s ease both; transition: opacity .4s; max-width: calc(100vw - 24px); }
.a9-bio-toast.out { opacity: 0; }
@media (prefers-reduced-motion: reduce) { .a9-bio-ic, #a9-bio-card, .a9-bio-toast { animation: none !important; } }
`;
    document.head.appendChild(css);

    // pasang tombol di halaman masuk (setelah form login siap)
    ready.then(() => { refreshLoginBtn(); setTimeout(refreshLoginBtn, 500); setTimeout(refreshLoginBtn, 1500); });
})();

// ==========================================================================
// BAGIAN 27 - KELOLA SOAL (khusus admin): Latihan > Kelola Soal
//   Satu tempat untuk dua jenis soal:
//     1) Soal Latihan  -> dikelompokkan per PAKET (tampil di Latihan > Soal Latihan)
//     2) Soal CBT      -> dikelompokkan per KATEGORI (tampil di Latihan > CBT;
//                         mahasiswa memilih kategori dan jumlah soalnya sendiri)
//   Penyimpanan memakai tabel portal_db, key "paket:<nama>" (latihan) dan "paket:cbt~<nama>" (CBT).
//   Fitur: kartu paket/kategori, formulir soal (A-E + gambar + pembahasan), tempel banyak soal,
//   impor/ekspor JSON-CSV-TXT, daftar soal dengan pencarian + filter topik + filter tanpa pembahasan,
//   pratinjau soal (klik barisnya), edit, salin, hapus, urutan (seret atau tombol),
//   dan AKSI MASSAL: pilih banyak soal lalu pindahkan / salin ke paket lain, ganti topik, atau hapus.
// ==========================================================================
(function () {
    'use strict';
    const $ = id => document.getElementById(id);
    const esc = x => String(x == null ? '' : x).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
    const isAdm = () => typeof currentUser !== 'undefined' && currentUser && currentUser.role === 'admin';
    const L5 = ['A', 'B', 'C', 'D', 'E'];
    const main = document.querySelector('.main-content');
    if (!main || $('tab-kelola-soal')) return;
    main.insertAdjacentHTML('beforeend', '<div id="tab-kelola-soal" class="tab-content" style="display:none;"><div id="ks-root"></div></div>');
    const root = $('ks-root');

    const MODES = {
        latihan: { label: 'Soal Latihan', ico: '\u270D\uFE0F', unit: 'paket', Unit: 'Paket', pre: '', eg: 'mis. Paket 1' },
        cbt: { label: 'Soal CBT', ico: '\uD83D\uDDA5\uFE0F', unit: 'kategori', Unit: 'Kategori', pre: 'cbt~', eg: 'mis. Paket CBT 1' }
    };
    let mode = 'latihan', cur = null;           // jenis yang sedang dibuka dan paket/kategori yang dipilih
    const curBy = { latihan: null, cbt: null };
    let rows = {};                              // key (tanpa "paket:") -> isi paket/kategori
    let editing = null;                         // id soal yang sedang diubah
    let loaded = false, busy = false;
    let filter = '', fTopic = '', fNoExp = false;
    const picked = new Set(), opened = new Set();

    const U = () => MODES[mode];
    const keyFor = nama => U().pre + nama;
    const normQ = s => String(s || '').toLowerCase().replace(/\s+/g, ' ').trim();
    const topicOf = x => String((x && (x.topic || x.category)) || 'Umum');
    const splitAns = s => (Array.isArray(s) ? s : String(s == null ? '' : s).split('|')).map(t => String(t == null ? '' : t).trim()).filter(Boolean);
    const ansIdx = x => { const o = (x && x.options) || []; return typeof x.answer === 'number' ? x.answer : o.indexOf(x.answer); };

    // ---------- data ----------
    const parseVal = v => { if (typeof v === 'string') { try { v = JSON.parse(v); } catch (e) { return null; } } return v; };
    function norm(v, key) {
        const arr = Array.isArray(v);
        const o = arr || !v || typeof v !== 'object' ? {} : v;
        const k = String(key || '');
        return {
            jenis: (o.jenis === 'cbt' || /^cbt~/.test(k)) ? 'cbt' : 'latihan',
            tipe: (o.tipe === 'isian' && o.jenis !== 'cbt' && !/^cbt~/.test(k)) ? 'isian' : 'pilihan',
            nama: String(o.nama || k.replace(/^cbt~/, '')), deskripsi: String(o.deskripsi || ''), mk: String(o.mk || o.mata_kuliah || 'Umum') || 'Umum',
            urutan: Number.isFinite(+o.urutan) && o.urutan !== '' && o.urutan != null ? +o.urutan : 999, aktif: o.aktif !== false, nid: +o.nid || 0,
            soal: Array.isArray(o.soal) ? o.soal : (arr ? v : [])
        };
    }
    async function getRow(key) {
        const r = await supabaseClient.from('portal_db').select('value').eq('key', 'paket:' + key).maybeSingle();
        if (r.error) throw r.error;
        return r.data ? norm(parseVal(r.data.value), key) : null;
    }
    async function putRow(key, v) {
        const old = rows[key];   // keadaan sebelum disimpan (rows[key] baru diganti oleh pemanggil setelah putRow)
        const r = await supabaseClient.from('portal_db').upsert({ key: 'paket:' + key, value: v }, { onConflict: 'key' });
        if (r.error) throw r.error;
        try { announceNew(key, v, old); } catch (e) { console.error(e); }
    }
    // Pengumuman otomatis: paket yang BARU bisa dikerjakan (aktif dan sudah berisi soal). Hanya menyebut nama paket dan jumlah soal.
    function announceNew(key, v, old) {
        const n = v && Array.isArray(v.soal) ? v.soal.length : 0;
        if (!v || v.aktif === false || !n) return;
        if (old && old.aktif !== false && Array.isArray(old.soal) && old.soal.length) return;   // sebelumnya sudah bisa dikerjakan
        if (typeof postUpdate !== 'function') return;
        const nama = String(v.nama || key.replace(/^cbt~/, '')), cbt = v.jenis === 'cbt' || /^cbt~/.test(key);
        const isi = 'Paket "' + nama + '" (' + n + ' soal) sudah bisa dikerjakan di menu ' + (cbt ? 'Latihan \u203a CBT.' : 'Latihan \u203a Soal Latihan.');
        Promise.resolve(postUpdate('info', '\ud83d\udcdd Paket soal baru: ' + nama, isi, { key: 'paket-baru:' + key, days: 14, go: { tab: cbt ? 'cbt' : 'soal', paket: key }, chk: { paket: key } })).catch(e => console.error(e));
    }
    async function loadAll() {
        if (typeof supabaseClient === 'undefined' || !supabaseClient) throw new Error('offline');
        const r = await supabaseClient.from('portal_db').select('key,value').like('key', 'paket:%');
        if (r.error) throw r.error;
        rows = {};
        (r.data || []).forEach(d => { const k = String(d.key).replace(/^paket:/, ''); if (k) rows[k] = norm(parseVal(d.value), k); });
        loaded = true;
    }
    // baca terbaru -> ubah -> tulis (supaya perubahan admin lain tidak tertimpa)
    async function change(fn) {
        if (!cur) throw new Error('Pilih ' + U().unit + ' dulu.');
        const v = (await getRow(cur)) || norm(null, cur);
        const res = fn(v);
        const maxId = v.soal.reduce((m, x) => Math.max(m, +x.id || 0), 0);
        v.nid = Math.max(v.nid || 0, maxId);
        await putRow(cur, v); rows[cur] = v;
        return res;
    }
    const nextId = v => { v.nid = Math.max(v.nid || 0, v.soal.reduce((m, x) => Math.max(m, +x.id || 0), 0)) + 1; return v.nid; };
    const keysOf = m => Object.keys(rows).filter(k => rows[k].jenis === m).sort((a, b) => (rows[a].urutan - rows[b].urutan) || rows[a].nama.localeCompare(rows[b].nama, 'id'));

    // ---------- kerangka ----------
    function say(t, ok) { const m = $('ks-msg'); if (!m) return; m.textContent = t || ''; m.className = 'ks-msg ' + (ok ? 'ok' : 'err'); if (t && ok) setTimeout(() => { if (m.textContent === t) m.textContent = ''; }, 3500); }
    function shell() {
        root.innerHTML = `<div class="card ks-card">
  <div class="card-header"><h3 class="card-title">\uD83D\uDEE0\uFE0F Kelola Soal</h3></div>
  <div class="ks-seg ks-mode" id="ks-mode" role="tablist"></div>
  <p class="ks-hint" id="ks-modehint"></p>
  <div class="ks-cats" id="ks-cats"></div>
  <div id="ks-infobox" class="ks-panel" hidden></div>
  <details id="ks-imp" class="ks-panel ks-imp"><summary>\uD83D\uDCC2 Impor &amp; ekspor file</summary>
    <p class="ks-hint">Punya soal buatan AI atau dari Excel? Pilih file <b>.json</b>, <b>.csv</b>, atau <b>.txt</b> (boleh juga seret filenya ke kotak ini). Kalau di dalam file ada <code>nama</code>, soal masuk ke paket/kategori dengan nama itu (dibuat baru kalau belum ada). Kalau tidak ada, soal masuk ke yang sedang dipilih. <b>Soal isian:</b> tulis <code>"tipe": "isian"</code> di JSON dan isi <code>jawaban</code> (beberapa jawaban diterima dipisah <code>|</code>), tanpa pilihan A-E. Tipe paket yang sudah ada tidak berubah: file yang tipenya beda dilewati.</p>
    <div class="ks-btns">
      <label class="btn btn-primary btn-sm ks-filebtn">Pilih file\u2026<input type="file" id="ks-file" accept=".json,.csv,.tsv,.txt,.md,application/json,text/csv,text/plain" hidden></label>
      <button type="button" class="btn btn-outline btn-sm" id="ks-copy-ai">Salin perintah untuk AI</button>
      <button type="button" class="btn btn-outline btn-sm" id="ks-dl-json">Contoh JSON</button>
      <button type="button" class="btn btn-outline btn-sm" id="ks-dl-csv">Contoh CSV</button>
      <button type="button" class="btn btn-outline btn-sm" id="ks-copy-ai-is">Perintah AI (isian)</button>
      <button type="button" class="btn btn-outline btn-sm" id="ks-dl-json-is">Contoh JSON isian</button>
      <button type="button" class="btn btn-outline btn-sm" id="ks-dl-csv-is">Contoh CSV isian</button>
    </div>
    <label class="ks-chk"><input type="checkbox" id="ks-upd" checked> Perbarui soal yang sudah ada (dicocokkan lewat kolom <code>id</code> atau teks pertanyaan)</label>
    <h4 style="margin-top:14px;">Ekspor untuk diedit</h4>
    <p class="ks-hint">Unduh paket/kategori yang sedang dipilih, ubah di Excel atau editor teks, lalu impor kembali. Jangan ubah kolom <code>id</code>, supaya soal lama diperbarui dan tidak ditambah ganda.</p>
    <div class="ks-btns"><button type="button" class="btn btn-outline btn-sm" id="ks-ex-json">Unduh (JSON)</button><button type="button" class="btn btn-outline btn-sm" id="ks-ex-csv">Unduh (CSV)</button></div>
  </details>
  <div id="ks-work"></div>
  <div id="ks-msg" class="ks-msg" role="status"></div>
</div>`;
        bindImport(); paintAll();
    }
    function paintAll() { paintMode(); paintCats(); paintWork(); }
    function refresh() { paintMode(); paintCats(); paintList(); }

    function paintMode() {
        const el = $('ks-mode'); if (!el) return;
        el.innerHTML = Object.keys(MODES).map(m => {
            const ks = keysOf(m), n = ks.reduce((s, k) => s + rows[k].soal.length, 0);
            return `<button type="button" data-mode="${m}" class="${m === mode ? 'on' : ''}">${MODES[m].ico} ${MODES[m].label}<small>${ks.length} ${MODES[m].unit} \u00b7 ${n} soal</small></button>`;
        }).join('');
        const h = $('ks-modehint'); if (h) h.innerHTML = mode === 'cbt'
            ? 'Soal CBT dikelompokkan per <b>kategori</b>. Di <b>Latihan, CBT</b>, mahasiswa memilih kategori dan jumlah soal sendiri. Bank CBT lama tetap dipakai dan digabung otomatis.'
            : 'Soal latihan dikelompokkan per <b>paket</b> dalam mata kuliah. Soal langsung tersimpan dan muncul di <b>Latihan, Soal Latihan</b> setelah mahasiswa memuat ulang halaman. Tiap paket bisa bertipe <b>pilihan ganda</b> atau <b>isian</b> (diatur saat membuat paket, lewat Info paket).';
    }
    function paintCats() {
        const el = $('ks-cats'); if (!el) return;
        const ks = keysOf(mode);
        if (cur && !rows[cur]) cur = null;
        if (!cur && ks.length) cur = ks[0];
        curBy[mode] = cur;
        el.innerHTML = ks.map(k => {
            const v = rows[k];
            return `<button type="button" class="ks-cat${k === cur ? ' on' : ''}" data-cat="${esc(k)}"><b>${esc(v.nama)}</b><span>${esc(v.mk)} \u00b7 ${v.soal.length} soal${v.tipe === 'isian' ? ' \u00b7 Isian' : ''}</span>${v.aktif ? '' : '<em>Disembunyikan</em>'}</button>`;
        }).join('') + `<button type="button" class="ks-cat ks-cat-new" data-new="1"><b>\uFF0B ${U().Unit} baru</b><span>${esc(U().eg)}</span></button>`;
    }
    function resetView() { editing = null; filter = ''; fTopic = ''; fNoExp = false; picked.clear(); opened.clear(); const b = $('ks-infobox'); if (b) b.hidden = true; }
    function switchMode(m) {
        if (!MODES[m] || m === mode) return;
        curBy[mode] = cur; mode = m; cur = curBy[m]; resetView(); paintAll();
    }
    function pickCat(k) {
        if (!rows[k]) return;
        cur = k; curBy[mode] = k; resetView(); paintCats(); paintWork();
    }

    // ---------- info paket / kategori ----------
    function infoBox(isNew) {
        const b = $('ks-infobox'); if (!b) return;
        if (!b.hidden && b.dataset.mode === (isNew ? 'new' : 'edit')) { b.hidden = true; return; }
        if (!isNew && (!cur || !rows[cur])) { say('Pilih ' + U().unit + ' dulu, atau buat yang baru.'); return; }
        const v = isNew ? { nama: '', mk: 'Umum', deskripsi: '', urutan: keysOf(mode).length + 1, aktif: true, tipe: 'pilihan', soal: [] } : rows[cur];
        const mks = Array.from(new Set(Object.keys(rows).map(k => rows[k].mk)));
        b.dataset.mode = isNew ? 'new' : 'edit'; b.hidden = false;
        b.innerHTML = `<h4>${isNew ? U().Unit + ' baru' : 'Info ' + U().unit}</h4>
<div class="ks-grid">
  <label>Nama ${U().unit}<input id="ks-in-nama" class="modern-input" value="${esc(v.nama)}" placeholder="${esc(U().eg)}"></label>
  <label>Mata kuliah<input id="ks-in-mk" class="modern-input" list="ks-mks" value="${esc(v.mk)}" placeholder="mis. Fisiologi"><datalist id="ks-mks">${mks.map(m => `<option value="${esc(m)}">`).join('')}</datalist></label>
  <label>Urutan tampil<input id="ks-in-urut" type="number" class="modern-input" value="${esc(v.urutan)}"></label>
</div>
${mode === 'latihan' ? `<label>Tipe soal<select id="ks-in-tipe" class="modern-input"${(!isNew && v.soal.length) ? ' disabled' : ''}><option value="pilihan"${v.tipe !== 'isian' ? ' selected' : ''}>Pilihan ganda (A-E)</option><option value="isian"${v.tipe === 'isian' ? ' selected' : ''}>Isian (mahasiswa mengetik jawaban)</option></select>${(!isNew && v.soal.length) ? '<small>Tipe tidak bisa diubah setelah paket berisi soal. Buat paket baru untuk tipe lain.</small>' : ''}</label>` : ''}
<label>Deskripsi (opsional)<input id="ks-in-desk" class="modern-input" value="${esc(v.deskripsi)}"></label>
<label class="ks-chk"><input type="checkbox" id="ks-in-aktif"${v.aktif ? ' checked' : ''}> Tampilkan ke mahasiswa</label>
<div class="ks-btns"><button type="button" class="btn btn-primary btn-sm" id="ks-in-save">Simpan</button><button type="button" class="btn btn-outline btn-sm" id="ks-in-cancel">Tutup</button>${isNew ? '' : '<button type="button" class="btn btn-outline btn-sm ks-danger" id="ks-in-del">Hapus ' + U().unit + '</button>'}</div>`;
        $('ks-in-cancel').onclick = () => { b.hidden = true; };
        $('ks-in-save').onclick = async () => {
            const nama = $('ks-in-nama').value.trim().replace(/[:\/\\]/g, '-'); if (!nama) { say('Nama ' + U().unit + ' wajib diisi.'); return; }
            let key = isNew ? keyFor(nama) : cur;
            if (isNew && mode === 'latihan') key = key.replace(/^cbt~/i, 'cbt-');
            if (isNew && rows[key]) { say('Nama itu sudah dipakai.'); return; }
            try {
                const old = isNew ? norm(null, key) : ((await getRow(key)) || rows[key]);
                const nv = Object.assign({}, old, { jenis: mode, nama, mk: $('ks-in-mk').value.trim() || 'Umum', deskripsi: $('ks-in-desk').value.trim(), urutan: +$('ks-in-urut').value || 1, aktif: $('ks-in-aktif').checked, tipe: (mode === 'latihan' && $('ks-in-tipe') && !$('ks-in-tipe').disabled) ? $('ks-in-tipe').value : (old.tipe || 'pilihan') });
                await putRow(key, nv); rows[key] = nv; cur = key; curBy[mode] = key; b.hidden = true; resetView();
                paintMode(); paintCats(); paintWork();
                say(isNew ? U().Unit + ' dibuat. Sekarang tambahkan soalnya di bawah.' : 'Info ' + U().unit + ' disimpan.', true);
                if (isNew) pane('form');
            } catch (e) { console.error(e); say('Gagal menyimpan. Periksa koneksi atau izin database.'); }
        };
        const del = $('ks-in-del');
        if (del) del.onclick = async () => {
            if (!confirm('Hapus ' + U().unit + ' "' + rows[cur].nama + '" beserta ' + rows[cur].soal.length + ' soal di dalamnya? Tidak bisa dibatalkan.')) return;
            try {
                const r = await supabaseClient.from('portal_db').delete().eq('key', 'paket:' + cur);
                if (r.error) throw r.error;
                delete rows[cur]; cur = null; curBy[mode] = null; b.hidden = true; resetView(); paintAll(); say(U().Unit + ' dihapus.', true);
            } catch (e) { console.error(e); say('Tidak bisa menghapus (mungkin tidak diizinkan database). Matikan opsi \u201cTampilkan ke mahasiswa\u201d untuk menyembunyikannya.'); }
        };
    }

    // ---------- area kerja ----------
    function paintWork() {
        const w = $('ks-work'); if (!w) return;
        if (!cur || !rows[cur]) { w.innerHTML = `<div class="ks-empty"><div>\uD83D\uDDC2\uFE0F</div><p>Belum ada ${U().unit}. Klik <b>\uFF0B ${U().Unit} baru</b> untuk mulai.</p></div>`; return; }
        const v = rows[cur];
        const topics = Array.from(new Set(v.soal.map(x => x.topic || x.category).filter(Boolean)));
        const IS = v.tipe === 'isian';
        const ISF = '<label>Jawaban benar<input id="ks-ans-text" class="modern-input" placeholder="mis. Clavicula"></label><label>Jawaban lain yang juga diterima <small>(opsional, pisahkan dengan tanda |)</small><input id="ks-ans-alt" class="modern-input" placeholder="mis. Os clavicula | Tulang selangka"></label><p class="ks-hint">Mahasiswa mengetik jawabannya. Huruf besar/kecil dan tanda baca tidak berpengaruh, awalan Os / M. / N. diabaikan, dan jawaban dianggap benar kalau kata kuncinya ada.</p>';
        const ISBULK = '<p class="ks-hint"><b>Paket isian:</b> tulis soal, lalu satu baris <code>Jawaban: ...</code> (beberapa jawaban yang diterima dipisah tanda |). Tidak perlu pilihan A-E. Pisahkan tiap soal dengan satu baris kosong. Contoh:</p><pre class="ks-pre">Topik: Anatomi\nSebutkan tulang selangka!\nJawaban: Clavicula | Os clavicula\nPembahasan: Tulang penghubung sternum dan scapula.</pre>';
        w.innerHTML = `<div class="ks-wh"><div class="ks-wh-t"><h4>${esc(v.nama)}</h4><div class="ks-stats" id="ks-stats"></div></div><button type="button" class="btn btn-outline btn-sm" id="ks-info">\u2699\uFE0F Info ${U().unit}</button></div>
<div class="ks-seg" role="tablist"><button type="button" data-pane="list" class="on">Daftar soal</button><button type="button" data-pane="form">\uFF0B Tambah / ubah</button><button type="button" data-pane="bulk">Tempel banyak</button></div>
<div class="ks-pane" data-p="form"><div class="ks-form ks-panel" id="ks-form">
  <h4 id="ks-ftitle">Tambah soal</h4>
  <label>Topik<input id="ks-topic" class="modern-input" list="ks-topics" placeholder="mis. Termoregulasi"><datalist id="ks-topics">${topics.map(t => `<option value="${esc(t)}">`).join('')}</datalist></label>
  <label>Pertanyaan<textarea id="ks-q" class="modern-input" rows="3" placeholder="Tulis soalnya di sini"></textarea></label>
  ${IS ? ISF : ''}<div class="ks-optlabel"${IS ? ' style="display:none"' : ''}>Pilihan jawaban <small>(kosongkan yang tidak dipakai, minimal 2. Bulatan = jawaban benar)</small></div>
  <div id="ks-opts"${IS ? ' style="display:none"' : ''}>${L5.map((l, i) => `<div class="ks-opt"><label class="ks-ans" title="Jawaban benar: ${l}"><input type="radio" name="ks-a" value="${i}"><span>${l}</span></label><input class="modern-input" data-o="${i}" placeholder="Pilihan ${l}"></div>`).join('')}</div>
  <label>Pembahasan <small>(opsional, tampil setelah jawaban diperiksa)</small><textarea id="ks-e" class="modern-input" rows="2"></textarea></label>
  <label>Link gambar <small>(opsional)</small><input id="ks-img" class="modern-input" placeholder="https://..."></label>
  <label class="ks-chk"${IS ? ' style="display:none"' : ''}><input type="checkbox" id="ks-fix"> Jangan acak urutan pilihan (untuk soal \u201csemua benar\u201d dsb.)</label>
  <div class="ks-btns"><button type="button" class="btn btn-primary" id="ks-save">Simpan soal</button><button type="button" class="btn btn-outline" id="ks-cancel" hidden>Batal ubah</button></div>
  <p class="ks-hint" style="margin:8px 0 0;">Tips: tekan <b>Ctrl + Enter</b> untuk menyimpan cepat. Topik terakhir tetap terisi supaya input soal berikutnya lebih cepat.</p>
</div></div>
<div class="ks-pane" data-p="bulk"><div class="ks-panel ks-bulk"><h4>Tempel banyak soal sekaligus</h4>
  ${IS ? ISBULK : ''}<div${IS ? ' style="display:none"' : ''}><p class="ks-hint">Pisahkan tiap soal dengan satu baris kosong. Soal yang pertanyaannya sudah ada otomatis dilewati. Contoh:</p>
  <pre class="ks-pre">Topik: Termoregulasi
Pusat pengatur suhu tubuh terletak di ...
A. Talamus
B. Hipotalamus
C. Serebelum
D. Medula oblongata
E. Korteks serebri
Jawaban: B
Pembahasan: Hipotalamus anterior dan posterior mengatur suhu tubuh.</pre></div>
  <textarea id="ks-bulk" class="modern-input" rows="8" placeholder="Tempel soal di sini"></textarea>
  <div class="ks-btns"><button type="button" class="btn btn-primary btn-sm" id="ks-bulk-go">Baca &amp; tambahkan</button></div>
</div></div>
<div class="ks-pane on" data-p="list">
  <div class="ks-listhead"><h4>Daftar soal <span id="ks-count"></span></h4></div>
  <div class="ks-tools">
    <input id="ks-search" class="modern-input" placeholder="Cari soal atau topik\u2026" value="${esc(filter)}">
    <select id="ks-ftopic" class="modern-input" aria-label="Filter topik"></select>
    <label class="ks-chk"><input type="checkbox" id="ks-fnoexp"${fNoExp ? ' checked' : ''}> Tanpa pembahasan</label>
    <label class="ks-chk"><input type="checkbox" id="ks-pickall"> Pilih semua yang tampil</label>
  </div>
  <div class="ks-selbar" id="ks-selbar" hidden>
    <b id="ks-selcount"></b>
    <span class="ks-selrow"><select id="ks-target" class="modern-input" aria-label="Tujuan"></select>
      <button type="button" class="btn btn-outline btn-sm" data-bulk="move">Pindahkan</button><button type="button" class="btn btn-outline btn-sm" data-bulk="copy">Salin</button></span>
    <span class="ks-selrow"><input id="ks-newtopic" class="modern-input" list="ks-topics" placeholder="Topik baru"><button type="button" class="btn btn-outline btn-sm" data-bulk="topic">Ubah topik</button></span>
    <span class="ks-selrow"><button type="button" class="btn btn-outline btn-sm ks-danger" data-bulk="del">Hapus</button><button type="button" class="btn btn-outline btn-sm" data-bulk="clear">Batal pilih</button></span>
  </div>
  <div id="ks-list"></div>
</div>`;
        $('ks-save').onclick = saveForm;
        $('ks-cancel').onclick = () => { editing = null; clearForm(); setFormMode(); pane('list'); };
        $('ks-bulk-go').onclick = bulkAdd;
        $('ks-info').onclick = () => infoBox(false);
        $('ks-form').addEventListener('keydown', e => { if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') { e.preventDefault(); saveForm(); } });
        document.querySelectorAll('#ks-work .ks-seg button').forEach(b => { b.onclick = () => pane(b.dataset.pane); });
        $('ks-search').oninput = e => { filter = e.target.value; paintList(); };
        $('ks-ftopic').onchange = e => { fTopic = e.target.value; paintList(); };
        $('ks-fnoexp').onchange = e => { fNoExp = e.target.checked; paintList(); };
        $('ks-pickall').onchange = e => {
            view(rows[cur]).show.forEach(o => { const id = String(o.x.id); if (e.target.checked) picked.add(id); else picked.delete(id); });
            paintList();
        };
        paintList();
    }
    function pane(name) {
        document.querySelectorAll('#ks-work .ks-pane').forEach(p => p.classList.toggle('on', p.dataset.p === name));
        document.querySelectorAll('#ks-work .ks-seg button').forEach(b => b.classList.toggle('on', b.dataset.pane === name));
    }
    function paintStats(v) {
        const el = $('ks-stats'); if (!el) return;
        const tp = new Set(v.soal.map(topicOf)), noExp = v.soal.filter(x => !String(x.explanation || '').trim()).length;
        el.innerHTML = '<span><b>' + v.soal.length + '</b> soal</span><span><b>' + tp.size + '</b> topik</span>'
            + (noExp ? '<span class="warn"><b>' + noExp + '</b> tanpa pembahasan</span>' : '<span class="on">Semua ada pembahasan</span>')
            + '<span>' + esc(v.mk) + '</span>' + (v.tipe === 'isian' ? '<span class="on">Tipe isian</span>' : '<span>Pilihan ganda</span>') + '<span class="' + (v.aktif ? 'on' : 'off') + '">' + (v.aktif ? 'Tampil ke mahasiswa' : 'Disembunyikan') + '</span>';
    }
    function setFormMode() {
        const t = $('ks-ftitle'), c = $('ks-cancel'), s = $('ks-save'); if (!t) return;
        t.textContent = editing != null ? 'Ubah soal' : 'Tambah soal'; c.hidden = editing == null; s.textContent = editing != null ? 'Simpan perubahan' : 'Simpan soal';
    }
    function clearForm(keepTopic) {
        const topic = $('ks-topic').value;
        $('ks-q').value = ''; $('ks-e').value = ''; $('ks-img').value = ''; $('ks-fix').checked = false;
        document.querySelectorAll('#ks-opts [data-o]').forEach(i => { i.value = ''; });
        document.querySelectorAll('#ks-opts input[type=radio]').forEach(r => { r.checked = false; });
        if ($('ks-ans-text')) { $('ks-ans-text').value = ''; $('ks-ans-alt').value = ''; }
        $('ks-topic').value = keepTopic ? topic : '';
    }
    function readForm() {
        const q = $('ks-q').value.trim(), topic = $('ks-topic').value.trim() || 'Umum';
        if (rows[cur] && rows[cur].tipe === 'isian') {
            if (!q) return { err: 'Pertanyaan belum diisi.' };
            const all = splitAns($('ks-ans-text') ? $('ks-ans-text').value : '').concat(splitAns($('ks-ans-alt') ? $('ks-ans-alt').value : '')).filter((s, i, a) => a.indexOf(s) === i);
            if (!all.length) return { err: 'Jawaban benar belum diisi.' };
            return { ok: { topic, question: q, answer: all[0], alt: all.slice(1), explanation: $('ks-e').value.trim(), image: $('ks-img').value.trim() } };
        }
        const sel = document.querySelector('#ks-opts input[type=radio]:checked');
        const opts = []; let ans = -1;
        document.querySelectorAll('#ks-opts [data-o]').forEach(inp => {
            const t = inp.value.trim(); if (!t) return;
            if (sel && +sel.value === +inp.dataset.o) ans = opts.length;
            opts.push(t);
        });
        if (!q) return { err: 'Pertanyaan belum diisi.' };
        if (opts.length < 2) return { err: 'Isi minimal 2 pilihan jawaban.' };
        if (new Set(opts.map(o => o.toLowerCase())).size !== opts.length) return { err: 'Ada dua pilihan yang sama.' };
        if (!sel) return { err: 'Tandai jawaban yang benar (bulatan di kiri pilihan).' };
        if (ans < 0) return { err: 'Pilihan yang ditandai benar masih kosong.' };
        return { ok: { topic, question: q, options: opts, answer: ans, explanation: $('ks-e').value.trim(), image: $('ks-img').value.trim(), fixed_order: $('ks-fix').checked } };
    }
    async function saveForm() {
        if (busy) return; const r = readForm(); if (r.err) { say(r.err); return; }
        if (editing == null) {
            const nq = normQ(r.ok.question);
            if (rows[cur].soal.some(x => normQ(x.question) === nq) && !confirm('Soal dengan pertanyaan yang sama sudah ada di ' + U().unit + ' ini. Tetap tambahkan?')) return;
        }
        busy = true; $('ks-save').disabled = true;
        try {
            let n = 0;
            await change(v => {
                if (editing != null) { const i = v.soal.findIndex(x => String(x.id) === String(editing)); if (i < 0) throw new Error('Soal yang diubah sudah tidak ada.'); v.soal[i] = Object.assign({}, v.soal[i], r.ok); n = i + 1; }
                else { v.soal.push(Object.assign({ id: nextId(v) }, r.ok)); n = v.soal.length; }
            });
            const wasEdit = editing != null; editing = null; clearForm(true); setFormMode(); refresh(); if (wasEdit) pane('list');
            say(wasEdit ? 'Perubahan disimpan.' : 'Soal nomor ' + n + ' tersimpan. Lanjut isi soal berikutnya.', true);
            if (!wasEdit) $('ks-q').focus();
        } catch (e) { console.error(e); say(e && e.message && /sudah tidak ada/.test(e.message) ? e.message : 'Gagal menyimpan. Periksa koneksi atau izin database.'); }
        finally { busy = false; const b = $('ks-save'); if (b) b.disabled = false; }
    }

    // ---------- daftar ----------
    function view(v) {
        const f = filter.trim().toLowerCase();
        const all = v.soal.map((x, i) => ({ x, i }));
        const show = all.filter(o => {
            const x = o.x;
            if (f && (String(x.question || '') + ' ' + topicOf(x)).toLowerCase().indexOf(f) < 0) return false;
            if (fTopic && topicOf(x) !== fTopic) return false;
            if (fNoExp && String(x.explanation || '').trim()) return false;
            return true;
        });
        return { all, show, filtered: !!(f || fTopic || fNoExp) };
    }
    function paintTopicFilter(v) {
        const s = $('ks-ftopic'); if (!s) return;
        const tp = {}; v.soal.forEach(x => { const t = topicOf(x); tp[t] = (tp[t] || 0) + 1; });
        if (fTopic && !tp[fTopic]) fTopic = '';
        s.innerHTML = '<option value="">Semua topik (' + v.soal.length + ')</option>' + Object.keys(tp).sort((a, b) => a.localeCompare(b, 'id')).map(t => `<option value="${esc(t)}"${t === fTopic ? ' selected' : ''}>${esc(t)} (${tp[t]})</option>`).join('');
    }
    function paintList() {
        const box = $('ks-list'), v = rows[cur]; if (!box || !v) return;
        paintStats(v); paintTopicFilter(v);
        const w = view(v), cut = w.show.slice(0, 300), canSort = !w.filtered && w.all.length <= 300;
        $('ks-count').textContent = '(' + (w.filtered ? w.show.length + ' dari ' : '') + w.all.length + ')';
        const pa = $('ks-pickall'); if (pa) pa.checked = w.show.length > 0 && w.show.every(o => picked.has(String(o.x.id)));
        if (!cut.length) {
            box.innerHTML = '<p class="ks-hint">' + (w.all.length ? 'Tidak ada soal yang cocok dengan pencarian atau filter.' : 'Belum ada soal. Buka tab <b>\uFF0B Tambah / ubah</b>, <b>Tempel banyak</b>, atau impor file.') + '</p>';
            paintSelbar(); return;
        }
        box.innerHTML = cut.map(o => {
            const x = o.x, opts = x.options || [], a = ansIdx(x), id = String(x.id), isOpen = opened.has(id), isPick = picked.has(id);
            const noExp = !String(x.explanation || '').trim();
            return `<div class="ks-item${isPick ? ' picked' : ''}${isOpen ? ' open' : ''}" data-id="${esc(id)}">${canSort ? '<span class="a9-grip" role="button" aria-label="Seret untuk mengubah urutan" title="Seret untuk mengubah urutan">\u283f</span>' : ''}<label class="ks-pick" title="Pilih soal ini"><input type="checkbox" data-pick="1"${isPick ? ' checked' : ''}></label><span class="ks-n">${o.i + 1}</span>
<div class="ks-body" data-ks="toggle" role="button" tabindex="0" title="Klik untuk melihat pilihan dan pembahasan"><div class="ks-q">${esc(x.question)}</div><div class="ks-meta"><span class="ks-tag">${esc(topicOf(x))}</span>${v.tipe === 'isian' ? `<span class="ks-ok">Jawaban: ${esc(String(x.answer == null ? '' : x.answer).slice(0, 60))}</span><span>Isian</span>` : `<span class="ks-ok">Jawaban: ${a >= 0 ? L5[a] || (a + 1) : '?'}${a >= 0 && opts[a] ? ' - ' + esc(String(opts[a]).slice(0, 40)) : ''}</span><span>${opts.length} pilihan</span>`}${x.image ? '<span>\uD83D\uDDBC Gambar</span>' : ''}${noExp ? '<span class="ks-warn">tanpa pembahasan</span>' : ''}</div></div>
<div class="ks-acts">${canSort ? '<button type="button" class="btn btn-outline btn-sm" data-ks="up" title="Naikkan">\u25B2</button><button type="button" class="btn btn-outline btn-sm" data-ks="down" title="Turunkan">\u25BC</button>' : ''}<button type="button" class="btn btn-outline btn-sm" data-ks="edit">Ubah</button><button type="button" class="btn btn-outline btn-sm" data-ks="dup" title="Gandakan soal ini">Salin</button><button type="button" class="btn btn-outline btn-sm ks-danger" data-ks="del">Hapus</button></div>
<div class="ks-detail"${isOpen ? '' : ' hidden'}>${v.tipe === 'isian' ? '<div class="ks-exp"><b>Jawaban diterima:</b> ' + esc([x.answer].concat(x.alt || []).join(' | ')) + '</div>' : ''}<ol class="ks-opts">${opts.map((t, i) => `<li class="${i === a ? 'ok' : ''}"><b>${L5[i]}.</b> ${esc(t)}${i === a ? ' <em>\u2713 benar</em>' : ''}</li>`).join('')}</ol>${noExp ? '<div class="ks-exp none">Belum ada pembahasan.</div>' : '<div class="ks-exp"><b>Pembahasan:</b> ' + esc(x.explanation) + '</div>'}${x.fixed_order ? '<div class="ks-exp none">Urutan pilihan tidak diacak.</div>' : ''}${x.image ? '<div class="ks-img"><img src="' + esc(x.image) + '" alt="Gambar soal" loading="lazy" referrerpolicy="no-referrer" onerror="this.style.display=\'none\'"></div>' : ''}</div></div>`;
        }).join('') + (w.show.length > cut.length ? '<p class="ks-hint">Menampilkan 300 pertama. Gunakan pencarian atau filter untuk yang lain.</p>' : '');
        paintSelbar();
        if (canSort && window.__a9Sortable) { box._ksdrop = dropOrder; window.__a9Sortable(box, '.ks-item', () => box._ksdrop && box._ksdrop()); }
    }
    function paintSelbar() {
        const bar = $('ks-selbar'); if (!bar) return;
        const n = picked.size; bar.hidden = n === 0; if (!n) return;
        $('ks-selcount').textContent = n + ' soal dipilih';
        const targets = keysOf(mode).filter(k => k !== cur && rows[cur] && rows[k].tipe === rows[cur].tipe), sig = targets.join('|') + '|' + (rows[cur] && rows[cur].tipe);
        if (bar.dataset.sig !== sig) {
            bar.dataset.sig = sig;
            $('ks-target').innerHTML = targets.length ? targets.map(k => `<option value="${esc(k)}">${esc(rows[k].nama)} (${rows[k].soal.length})</option>`).join('') : '<option value="">(belum ada ' + U().unit + ' lain)</option>';
        }
    }
    async function dropOrder() {
        const ids = Array.from(document.querySelectorAll('#ks-list > .ks-item')).map(e => e.dataset.id);
        try { await change(v => { const m = {}; v.soal.forEach(x => { m[String(x.id)] = x; }); if (ids.length === v.soal.length && ids.every(i => m[i])) v.soal = ids.map(i => m[i]); }); say('Urutan disimpan.', true); }
        catch (e) { console.error(e); say('Gagal menyimpan urutan.'); }
        paintList();
    }

    // ---------- aksi massal ----------
    async function bulk(act) {
        if (busy) return;
        if (act === 'clear') { picked.clear(); paintList(); return; }
        if (!picked.size || !cur) return;
        const ids = Array.from(picked), n = ids.length, has = s => ids.indexOf(String(s.id)) >= 0;
        let msg = '';
        try {
            if (act === 'del') {
                if (!confirm('Hapus ' + n + ' soal terpilih? Tidak bisa dibatalkan.')) return;
                busy = true; await change(p => { p.soal = p.soal.filter(s => !has(s)); }); msg = n + ' soal dihapus.';
            } else if (act === 'topic') {
                const nt = ($('ks-newtopic').value || '').trim(); if (!nt) { say('Tulis nama topik barunya dulu.'); return; }
                busy = true; await change(p => { p.soal.forEach(s => { if (has(s)) s.topic = nt; }); }); msg = 'Topik ' + n + ' soal diganti menjadi "' + nt + '".';
            } else if (act === 'move' || act === 'copy') {
                const tk = $('ks-target').value; if (!tk || !rows[tk]) { say('Pilih ' + U().unit + ' tujuan dulu.'); return; }
                if (rows[tk].tipe !== rows[cur].tipe) { say('Tipe soal paket tujuan berbeda (pilihan ganda dan isian tidak bisa dicampur).'); return; }
                if (!confirm((act === 'move' ? 'Pindahkan ' : 'Salin ') + n + ' soal ke "' + rows[tk].nama + '"?')) return;
                busy = true;
                const src = (await getRow(cur)) || rows[cur], dst = (await getRow(tk)) || rows[tk];
                const items = src.soal.filter(has);
                if (!items.length) { say('Soal yang dipilih sudah tidak ada.'); return; }
                items.forEach(s => { const c = JSON.parse(JSON.stringify(s)); c.id = nextId(dst); dst.soal.push(c); });
                await putRow(tk, dst); rows[tk] = dst;                       // tulis tujuan dulu supaya soal tidak hilang kalau gagal
                if (act === 'move') { src.soal = src.soal.filter(s => !has(s)); await putRow(cur, src); rows[cur] = src; }
                msg = items.length + ' soal ' + (act === 'move' ? 'dipindahkan' : 'disalin') + ' ke "' + dst.nama + '".';
            }
            picked.clear(); opened.clear(); refresh(); say(msg, true);
        } catch (e) { console.error(e); say('Gagal memproses. Periksa koneksi atau izin database.'); }
        finally { busy = false; }
    }

    root.addEventListener('click', async e => {
        const t = e.target; if (!t || !t.closest) return;
        let el;
        if ((el = t.closest('[data-mode]'))) { switchMode(el.dataset.mode); return; }
        if ((el = t.closest('[data-cat]'))) { pickCat(el.dataset.cat); return; }
        if (t.closest('[data-new]')) { infoBox(true); return; }
        if ((el = t.closest('[data-bulk]'))) { bulk(el.dataset.bulk); return; }
        const b = t.closest('[data-ks]'); if (!b) return;
        const it = b.closest('.ks-item'); if (!it) return;
        const id = it.dataset.id, act = b.dataset.ks, v = rows[cur];
        if (act === 'toggle') {
            if (opened.has(id)) opened.delete(id); else opened.add(id);
            it.classList.toggle('open', opened.has(id)); const d = it.querySelector('.ks-detail'); if (d) d.hidden = !opened.has(id);
        } else if (act === 'edit') {
            const x = v.soal.find(s => String(s.id) === id); if (!x) return;
            editing = x.id; setFormMode(); pane('form');
            $('ks-topic').value = x.topic || x.category || ''; $('ks-q').value = x.question || ''; $('ks-e').value = x.explanation || ''; $('ks-img').value = x.image || x.image_path || ''; $('ks-fix').checked = !!x.fixed_order;
            if ($('ks-ans-text')) { $('ks-ans-text').value = x.answer == null ? '' : String(x.answer); $('ks-ans-alt').value = (x.alt || []).join(' | '); }
            const opts = x.options || [], a = ansIdx(x);
            document.querySelectorAll('#ks-opts [data-o]').forEach(inp => { inp.value = opts[+inp.dataset.o] || ''; });
            document.querySelectorAll('#ks-opts input[type=radio]').forEach(r => { r.checked = (+r.value === a); });
            $('ks-form').scrollIntoView({ behavior: 'smooth', block: 'start' }); $('ks-q').focus();
        } else if (act === 'del') {
            if (!confirm('Hapus soal ini?')) return;
            try { await change(p => { p.soal = p.soal.filter(s => String(s.id) !== id); }); picked.delete(id); opened.delete(id); if (editing != null && String(editing) === id) { editing = null; clearForm(); setFormMode(); } refresh(); say('Soal dihapus.', true); }
            catch (err) { console.error(err); say('Gagal menghapus.'); }
        } else if (act === 'dup') {
            try { await change(p => { const i = p.soal.findIndex(s => String(s.id) === id); if (i >= 0) { const c = JSON.parse(JSON.stringify(p.soal[i])); c.id = nextId(p); p.soal.splice(i + 1, 0, c); } }); refresh(); say('Soal digandakan tepat di bawahnya. Klik Ubah untuk mengeditnya.', true); }
            catch (err) { console.error(err); say('Gagal menggandakan.'); }
        } else if (act === 'up' || act === 'down') {
            try { await change(p => { const i = p.soal.findIndex(s => String(s.id) === id), j = act === 'up' ? i - 1 : i + 1; if (i >= 0 && j >= 0 && j < p.soal.length) { const t2 = p.soal[i]; p.soal[i] = p.soal[j]; p.soal[j] = t2; } }); paintList(); }
            catch (err) { console.error(err); say('Gagal mengubah urutan.'); }
        }
    });
    root.addEventListener('keydown', e => {
        if ((e.key === 'Enter' || e.key === ' ') && e.target && e.target.matches && e.target.matches('.ks-body[data-ks="toggle"]')) { e.preventDefault(); e.target.click(); }
    });
    root.addEventListener('change', e => {
        const c = e.target; if (!c || !c.matches || !c.matches('[data-pick]')) return;
        const it = c.closest('.ks-item'); if (!it) return;
        const id = it.dataset.id; if (c.checked) picked.add(id); else picked.delete(id);
        it.classList.toggle('picked', c.checked); paintSelbar();
        const pa = $('ks-pickall'); if (pa && !c.checked) pa.checked = false;
    });

    // ---------- tempel banyak soal ----------
    function parseBulk(text, defTopic, isian) {
        const blocks = String(text).replace(/\r/g, '').split(/\n\s*\n+/).map(b => b.trim()).filter(Boolean), ok = [], bad = [];
        blocks.forEach((b, bi) => {
            let topic = defTopic, q = [], opts = [], ans = '', exp = '', img = '', mode = 'q', m;
            b.split('\n').map(l => l.trim()).filter(Boolean).forEach(l => {
                if ((m = l.match(/^(?:topik|kategori)\s*[:=]\s*(.+)$/i))) { topic = m[1].trim(); return; }
                if ((m = l.match(/^(?:jawaban|kunci|answer)\s*[:=]\s*(.+)$/i))) { ans = m[1].trim(); mode = 'x'; return; }
                if ((m = l.match(/^(?:pembahasan|penjelasan|explanation)\s*[:=]\s*(.*)$/i))) { exp = m[1].trim(); mode = 'e'; return; }
                if ((m = l.match(/^(?:gambar|image)\s*[:=]\s*(.+)$/i))) { img = m[1].trim(); return; }
                if ((m = l.match(/^\(?([A-Ea-e])[\.\)]\s+(.+)$/)) && !isian && (q.length || mode === 'q')) { opts.push({ k: m[1].toUpperCase(), t: m[2].trim() }); mode = 'o'; return; }
                if (mode === 'o' && opts.length) opts[opts.length - 1].t += ' ' + l; else if (mode === 'e') exp += ' ' + l; else if (mode === 'q') q.push(l);
            });
            const qt = q.join(' ').replace(/^\s*(?:soal\s*)?\d+\s*[\.\):]\s*/i, '').trim(), no = 'Soal ke-' + (bi + 1);
            if (!qt) { bad.push(no + ': pertanyaan tidak terbaca'); return; }
            if (isian) {
                const all = splitAns(ans);
                if (!all.length) { bad.push(no + ': baris "Jawaban:" belum ada'); return; }
                ok.push({ topic: topic || 'Umum', question: qt, answer: all[0], alt: all.slice(1), explanation: exp.trim(), image: img });
                return;
            }
            if (opts.length < 2) { bad.push(no + ': pilihan jawaban kurang dari 2'); return; }
            let ai = -1; const letter = ans.replace(/[\.\)\s]/g, '').toUpperCase();
            if (/^[A-E]$/.test(letter)) ai = opts.findIndex(o => o.k === letter);
            if (ai < 0 && ans) ai = opts.findIndex(o => o.t.toLowerCase() === ans.toLowerCase());
            if (ai < 0) { bad.push(no + ': jawaban benar tidak ditemukan'); return; }
            ok.push({ topic: topic || 'Umum', question: qt, options: opts.map(o => o.t), answer: ai, explanation: exp.trim(), image: img, fixed_order: false });
        });
        return { ok, bad };
    }
    async function bulkAdd() {
        if (busy) return; const txt = $('ks-bulk').value; if (!txt.trim()) { say('Tempel soalnya dulu.'); return; }
        const r = parseBulk(txt, ($('ks-topic') && $('ks-topic').value.trim()) || 'Umum', rows[cur].tipe === 'isian');
        if (!r.ok.length) { say(r.bad.length ? r.bad.slice(0, 4).join('; ') : 'Tidak ada soal yang terbaca.'); return; }
        const have = new Set(rows[cur].soal.map(x => normQ(x.question)));
        const fresh = r.ok.filter(s => { const k = normQ(s.question); if (have.has(k)) return false; have.add(k); return true; });
        const dup = r.ok.length - fresh.length;
        if (!fresh.length) { say('Semua soal yang ditempel sudah ada di ' + U().unit + ' ini.'); return; }
        const note = (dup ? '\n\n' + dup + ' soal dilewati karena pertanyaannya sudah ada.' : '') + (r.bad.length ? '\n\n' + r.bad.length + ' soal tidak terbaca:\n- ' + r.bad.slice(0, 6).join('\n- ') : '');
        if (!confirm('Terbaca ' + fresh.length + ' soal baru. Tambahkan ke ' + U().unit + ' "' + rows[cur].nama + '"?' + note)) return;
        busy = true;
        try { await change(v => { fresh.forEach(s => v.soal.push(Object.assign({ id: nextId(v) }, s))); }); $('ks-bulk').value = ''; refresh(); pane('list'); say(fresh.length + ' soal ditambahkan.', true); }
        catch (e) { console.error(e); say('Gagal menyimpan. Periksa koneksi atau izin database.'); }
        finally { busy = false; }
    }

    // ---------- impor dari file (JSON / CSV / TXT) ----------
    // ---------- impor dari file (JSON / CSV / TXT) ----------
    const KEYS = {
        q: ['question', 'pertanyaan', 'soal', 'q'], opts: ['options', 'opsi', 'pilihan', 'choices'], ans: ['answer', 'jawaban', 'kunci', 'jawaban_benar', 'correct', 'kunci_jawaban'],
        topic: ['topic', 'topik', 'kategori', 'category'], exp: ['explanation', 'pembahasan', 'penjelasan'], img: ['image', 'gambar', 'image_path', 'link_gambar'], fix: ['fixed_order', 'urutan_tetap', 'tetap'], alt: ['alt', 'jawaban_lain', 'jawaban_alternatif', 'alternatif', 'sinonim']
    };
    function gk(x, list) { const lk = {}; Object.keys(x).forEach(k => { lk[String(k).trim().toLowerCase().replace(/\s+/g, '_')] = x[k]; }); for (const k of list) { const v = lk[k]; if (v != null && String(v).trim() !== '') return v; } return ''; }
    // gambar hanya diterima kalau berupa alamat/berkas gambar; deskripsi atau prompt gambar diabaikan
    const imgOf = v => {
        if (v && typeof v === 'object' && !Array.isArray(v)) v = v.url || v.src || v.link || v.path || '';
        const t = String(v == null ? '' : v).trim();
        return /^(https?:\/\/|data:image\/)\S+$/i.test(t) || /\.(png|jpe?g|gif|webp|svg)(\?\S*)?$/i.test(t) ? t : '';
    };
    function normItem(x, no, zeroBased) {
        const bad = m => ({ bad: 'Soal ke-' + no + ': ' + m });
        if (!x || typeof x !== 'object') return bad('bentuknya tidak dikenali');
        const q = String(gk(x, KEYS.q)).trim(); if (!q) return bad('pertanyaan kosong');
        let raw = gk(x, KEYS.opts), texts = [], letters = [];
        if (Array.isArray(raw)) raw.forEach((t, i) => {
            const isObj = t && typeof t === 'object';   // bentuk {"label": "A", "teks": "..."}
            const s = String(isObj ? (t.teks != null ? t.teks : t.text != null ? t.text : t.t != null ? t.t : t.isi != null ? t.isi : '') : (t == null ? '' : t)).replace(/^\s*\(?[A-Ea-e][\.\)]\s+/, '').trim();
            const lb = isObj ? String(t.label != null ? t.label : t.kode != null ? t.kode : '').trim().toUpperCase() : '';
            if (s) { texts.push(s); letters.push(/^[A-E]$/.test(lb) ? lb : L5[i]); }
        });
        else if (raw && typeof raw === 'object') L5.forEach(l => { const s = String(raw[l] != null ? raw[l] : (raw[l.toLowerCase()] != null ? raw[l.toLowerCase()] : '')).trim(); if (s) { texts.push(s); letters.push(l); } });
        else L5.forEach(l => { const s = String(gk(x, [l.toLowerCase(), 'opsi_' + l.toLowerCase(), 'pilihan_' + l.toLowerCase(), 'option_' + l.toLowerCase()])).trim(); if (s) { texts.push(s); letters.push(l); } });
        const tp = String(gk(x, ['tipe', 'type', 'jenis'])).trim().toLowerCase(), rawAns = gk(x, KEYS.ans);
        // Soal yang memang belum bisa dinilai aplikasi: dilewati (dihitung terpisah, bukan dianggap rusak)
        // isian dengan jawaban berupa daftar (mis. "Sebutkan empat bagian pancreas"): semua istilah di daftar jadi kunci yang diterima (salah satu cukup)
        if (texts.length >= 2 && Array.isArray(rawAns) && rawAns.length > 1) return { skip: 'multi' };                                   // pilihan ganda dengan lebih dari satu jawaban benar
        if (texts.length === 0) {   // tanpa pilihan A-E = soal isian: kolom "jawaban" boleh berisi beberapa jawaban dipisah |
            const all = splitAns(gk(x, KEYS.ans)).concat(splitAns(gk(x, KEYS.alt))).filter((s, i, a) => a.indexOf(s) === i);
            if (!all.length) return bad('pilihan jawaban kurang dari 2 (untuk soal isian, isi kolom "jawaban")');
            return { ok: { id: String(gk(x, ['id', 'kode'])).trim(), topic: String(gk(x, KEYS.topic)).trim() || 'Umum', question: q, answer: all[0], alt: all.slice(1), explanation: String(gk(x, KEYS.exp)).trim(), image: imgOf(gk(x, KEYS.img)) } };
        }
        if (texts.length < 2) return bad('pilihan jawaban kurang dari 2');
        if (new Set(texts.map(t => t.toLowerCase())).size !== texts.length) return bad('ada dua pilihan yang sama');
        const a = gk(x, KEYS.ans); let ai = -1;
        if (typeof a === 'number' || /^\d+$/.test(String(a).trim())) { const n = +a, k = zeroBased ? n : n - 1; if (k >= 0 && k < texts.length) ai = k; }
        else { const s = String(a).trim(), lt = s.replace(/[\.\)\s]/g, '').toUpperCase(); if (/^[A-E]$/.test(lt)) ai = letters.indexOf(lt); if (ai < 0 && s) ai = texts.findIndex(t => t.toLowerCase() === s.toLowerCase()); }
        if (ai < 0) return bad('jawaban benar tidak ditemukan (tulis huruf A-E)');
        const fx = String(gk(x, KEYS.fix)).trim().toLowerCase();
        return { ok: { id: String(gk(x, ['id', 'kode'])).trim(), topic: String(gk(x, KEYS.topic)).trim() || 'Umum', question: q, options: texts, answer: ai, explanation: String(gk(x, KEYS.exp)).trim(), image: imgOf(gk(x, KEYS.img)), fixed_order: fx === 'true' || fx === '1' || fx === 'ya' } };
    }
    function parseCSV(text) {
        text = text.replace(/^\uFEFF/, '');
        const first = text.split('\n')[0] || '', d = [';', '\t', ','].map(c => [c, first.split(c).length]).sort((a, b) => b[1] - a[1])[0][0];
        const out = []; let row = [], f = '', q = false;
        for (let i = 0; i < text.length; i++) {
            const c = text[i];
            if (q) { if (c === '"') { if (text[i + 1] === '"') { f += '"'; i++; } else q = false; } else f += c; }
            else if (c === '"') q = true;
            else if (c === d) { row.push(f); f = ''; }
            else if (c === '\n') { row.push(f); out.push(row); row = []; f = ''; }
            else if (c !== '\r') f += c;
        }
        row.push(f); out.push(row);
        return out.filter(r => r.some(c => String(c).trim() !== ''));
    }
    function fromList(list, meta) {
        const nums = list.map(x => x && typeof x === 'object' ? gk(x, KEYS.ans) : '');
        const zero = nums.some(a => (typeof a === 'number' && a === 0) || String(a).trim() === '0');
        const ok = [], bad = [], skip = {};
        list.forEach((x, i) => { const r = normItem(x, i + 1, zero); if (r.ok) ok.push(r.ok); else if (r.skip) skip[r.skip] = (skip[r.skip] || 0) + 1; else bad.push(r.bad); });
        return { ok, bad, skip, meta: meta || {} };
    }
    function readText(text, name) {
        text = String(text).replace(/^\uFEFF/, '');
        const ext = (String(name).split('.').pop() || '').toLowerCase(), t0 = text.trim()[0];
        if (ext === 'json' || t0 === '{' || t0 === '[') {
            let j; try { j = JSON.parse(text.replace(/^\s*```(?:json)?\s*/i, '').replace(/\s*```\s*$/, '')); } catch (e) { throw new Error('File JSON tidak valid (' + e.message + '). Pastikan AI mengeluarkan JSON saja, tanpa kalimat pembuka.'); }
            if (Array.isArray(j)) return fromList(j, {});
            const list = j.soal || j.questions || j.items || j.data;
            if (!Array.isArray(list)) throw new Error('Daftar soal tidak ditemukan. Di JSON harus ada bagian "soal": [ ... ].');
            return fromList(list, { nama: j.nama || j.name || '', mk: j.mk || j.mata_kuliah || '', deskripsi: j.deskripsi || '', urutan: j.urutan, tipe: j.tipe || '' });
        }
        if (ext === 'csv' || ext === 'tsv') {
            const rows2 = parseCSV(text); if (rows2.length < 2) throw new Error('CSV kosong atau tidak ada baris soal.');
            const head = rows2[0].map(h => String(h).trim());
            return fromList(rows2.slice(1).map(r => { const o = {}; head.forEach((h, i) => { o[h] = r[i]; }); return o; }), {});
        }
        const r = parseBulk(text, 'Umum', !!(mode === 'latihan' && cur && rows[cur] && rows[cur].tipe === 'isian'));
        return { ok: r.ok, bad: r.bad, meta: {} };
    }
    async function importFile(file) {
        if (busy || !file) return;
        if (file.size > 2 * 1024 * 1024) { say('File terlalu besar (maksimal 2 MB).'); return; }
        let r; try { r = readText(await file.text(), file.name); } catch (e) { say(e.message || 'File tidak bisa dibaca.'); return; }
        if (!r.ok.length) { say((r.bad.length ? 'Tidak ada soal yang valid. ' + r.bad.slice(0, 3).join('; ') : 'Tidak ada soal yang bisa diimpor dari file ini.') + skipNote(r.skip).replace(/^\n/, ' ')); return; }
        // file campuran (pilihan ganda + isian) yang punya nama: dipecah jadi dua paket, karena satu paket hanya satu tipe
        const nPil = r.ok.filter(q => Array.isArray(q.options)).length;
        if (mode === 'latihan' && String(r.meta.nama || '').trim() && !String(r.meta.tipe || '').trim() && nPil && nPil < r.ok.length) {
            await doImport(r, 'pilihan', '', true); await doImport(r, 'isian', ' (Isian)', false); return;
        }
        await doImport(r, null, '', true);
    }
    const SKIP_TXT = { multi: 'pilihan ganda dengan lebih dari satu jawaban benar', daftar: 'isian yang jawabannya daftar beberapa komponen (tidak bisa dinilai otomatis)' };
    const skipNote = sk => { const k = Object.keys(sk || {}); return k.length ? '\nDilewati karena belum didukung aplikasi: ' + k.map(x => sk[x] + ' soal ' + (SKIP_TXT[x] || x)).join('; ') : ''; };
    async function doImport(r, forceTipe, suffix, showSkip) {
        const nama = (String(r.meta.nama || '').trim() + suffix).replace(/[:\/\\]/g, '-');
        let key = nama ? keyFor(nama) : cur;
        if (nama && mode === 'latihan') key = key.replace(/^cbt~/i, 'cbt-');
        if (!key) { say('Pilih ' + U().unit + ' dulu, atau tulis "nama" di dalam file.'); return; }
        busy = true;
        try {
            const exist = await getRow(key), isNew = !exist, v = exist || norm(null, key);
            // tipe paket: paket yang sudah ada tetap; paket baru ikut tulisan "tipe" di file, kalau tidak ada ikut isi file
            let tipe = 'pilihan';
            if (mode === 'latihan') {
                if (exist) tipe = exist.tipe;
                else if (forceTipe) tipe = forceTipe; else { const mt = String(r.meta.tipe || '').toLowerCase(); tipe = mt === 'isian' ? 'isian' : mt === 'pilihan' ? 'pilihan' : (r.ok.filter(s => !Array.isArray(s.options)).length > r.ok.length / 2 ? 'isian' : 'pilihan'); }
            }
            const okAll = r.ok.filter(s => (Array.isArray(s.options) ? 'pilihan' : 'isian') === tipe), skipKind = r.ok.length - okAll.length;
            if (!okAll.length) { say('Paket "' + v.nama + '" bertipe ' + (tipe === 'isian' ? 'isian' : 'pilihan ganda') + ', tapi isi file ini bertipe ' + (tipe === 'isian' ? 'pilihan ganda' : 'isian') + '. Pilih paket lain atau buat paket baru dengan tipe yang sesuai.'); return; }
            const upd = $('ks-upd') ? $('ks-upd').checked : true;
            const byId = {}, byQ = {}; v.soal.forEach(x => { byId[String(x.id)] = x; byQ[normQ(x.question)] = x; });
            const fresh = [], changed = []; let dup = 0;
            okAll.forEach(s => {
                const hit = (s.id && byId[s.id]) || byQ[normQ(s.question)];
                if (hit) { if (upd) changed.push([hit, s]); else dup++; }
                else { const c = Object.assign({}, s); delete c.id; fresh.push(c); byQ[normQ(c.question)] = c; }
            });
            if (!fresh.length && !changed.length) { say('Semua soal di file ini sudah ada di ' + U().unit + ' "' + v.nama + '".'); return; }
            const s0 = fresh[0] || changed[0][1], note = (skipKind ? '\nDilewati karena tipenya beda dengan paket (' + tipe + '): ' + skipKind : '') + (dup ? '\nDilewati karena sudah ada: ' + dup : '') + (showSkip ? skipNote(r.skip) : '') + (r.bad.length ? '\nBermasalah (dilewati): ' + r.bad.length + '\n- ' + r.bad.slice(0, 5).join('\n- ') : '');
            if (!confirm(U().Unit + ': "' + v.nama + '" (' + (isNew ? 'baru' : 'sudah ada, berisi ' + v.soal.length + ' soal') + ')\nAkan ditambahkan: ' + fresh.length + ' soal' + (changed.length ? '\nAkan diperbarui: ' + changed.length + ' soal' : '') + note
                + '\n\nPeriksa contoh:\n"' + s0.question.slice(0, 90) + '"\nJawaban benar: ' + (Array.isArray(s0.options) ? s0.options[s0.answer] : s0.answer) + '\n\nLanjutkan?')) return;
            if (isNew) {
                v.jenis = mode; v.tipe = tipe; v.nama = nama || String(key).replace(/^cbt~/, ''); v.mk = String(r.meta.mk || '').trim() || 'Umum'; v.deskripsi = String(r.meta.deskripsi || '').trim();
                v.urutan = Number.isFinite(+r.meta.urutan) && r.meta.urutan !== '' && r.meta.urutan != null ? +r.meta.urutan : keysOf(mode).length + 1;
            }
            changed.forEach(pr => { const h = pr[0], s2 = pr[1]; Object.assign(h, tipe === 'isian' ? { topic: s2.topic, question: s2.question, answer: s2.answer, alt: s2.alt || [], explanation: s2.explanation, image: s2.image } : { topic: s2.topic, question: s2.question, options: s2.options, answer: s2.answer, explanation: s2.explanation, image: s2.image, fixed_order: s2.fixed_order }); });
            fresh.forEach(s => v.soal.push(Object.assign({}, s, { id: nextId(v) })));
            await putRow(key, v); rows[key] = v; cur = key; curBy[mode] = key; resetView();
            paintAll(); say(fresh.length + ' soal ditambah, ' + changed.length + ' diperbarui di "' + v.nama + '".', true);
        } catch (e) { console.error(e); say('Gagal menyimpan. Periksa koneksi atau izin database.'); }
        finally { busy = false; }
    }
    // dipakai AI Pembuat Soal (Bagian 30): memasukkan teks JSON lewat alur impor yang sama dengan unggah file
    window.__a9ImportText = (text, name) => importFile({ size: String(text).length, name: name || 'ai-soal.json', text: async () => String(text) });
    const SAMPLE = { nama: 'Contoh Paket Termoregulasi', mk: 'Fisiologi', deskripsi: 'Soal latihan blok 1.3', soal: [
        { topik: 'Termoregulasi', pertanyaan: 'Pusat pengatur suhu tubuh terletak di ...', opsi: ['Talamus', 'Hipotalamus', 'Serebelum', 'Medula oblongata', 'Korteks serebri'], jawaban: 'B', pembahasan: 'Hipotalamus anterior dan posterior mengatur suhu tubuh.', gambar: '' },
        { topik: 'Termoregulasi', pertanyaan: 'Mekanisme kehilangan panas tubuh melalui kontak langsung dengan benda dingin disebut ...', opsi: ['Konduksi', 'Konveksi', 'Radiasi', 'Evaporasi', 'Metabolisme'], jawaban: 'A', pembahasan: 'Konduksi adalah perpindahan panas melalui kontak langsung.', gambar: '' } ] };
    const SAMPLE_CSV = '\uFEFFtopik,pertanyaan,A,B,C,D,E,jawaban,pembahasan,gambar\r\nTermoregulasi,Pusat pengatur suhu tubuh terletak di ...,Talamus,Hipotalamus,Serebelum,Medula oblongata,Korteks serebri,B,Hipotalamus mengatur suhu tubuh.,\r\nTermoregulasi,"Konduksi adalah perpindahan panas melalui ...",Kontak langsung,Aliran udara,Gelombang elektromagnetik,Penguapan,Metabolisme,A,,\r\n';
    const SAMPLE_ISIAN = { nama: 'Contoh Paket Isian Anatomi', mk: 'Anatomi', tipe: 'isian', deskripsi: 'Soal isian lab anatomi', soal: [
        { topik: 'Osteologi', pertanyaan: 'Sebutkan nama tulang selangka!', jawaban: 'Clavicula', jawaban_lain: 'Os clavicula | Tulang selangka', pembahasan: 'Tulang penghubung sternum dan scapula.', gambar: '' },
        { topik: 'Osteologi', pertanyaan: 'Tulang terpanjang dan terkuat pada tubuh disebut ...', jawaban: 'Femur', jawaban_lain: 'Os femur | Tulang paha', pembahasan: 'Femur menopang berat badan saat berdiri dan berjalan.', gambar: '' } ] };
    const SAMPLE_ISIAN_CSV = '\uFEFFtopik,pertanyaan,jawaban,jawaban_lain,pembahasan,gambar\r\nOsteologi,Sebutkan nama tulang selangka!,Clavicula,Os clavicula | Tulang selangka,Tulang penghubung sternum dan scapula.,\r\nOsteologi,Tulang terpanjang dan terkuat pada tubuh disebut ...,Femur,Os femur | Tulang paha,,\r\n';
    const AI_PROMPT_ISIAN = [
        'Buatkan soal isian singkat dari materi yang saya lampirkan di bawah. Keluarkan HANYA JSON yang valid (tanpa kalimat pembuka, tanpa penjelasan, tanpa tanda ```), persis dengan bentuk ini:',
        '', '{', '  "nama": "NAMA PAKET",', '  "mk": "MATA KULIAH",', '  "tipe": "isian",', '  "deskripsi": "satu kalimat singkat",', '  "soal": [', '    {', '      "topik": "nama topik singkat",', '      "pertanyaan": "teks soal",', '      "jawaban": "jawaban benar yang singkat",', '      "jawaban_lain": "penulisan lain yang juga benar, pisahkan dengan |",', '      "pembahasan": "alasan jawaban benar, 1-3 kalimat"', '    }', '  ]', '}', '',
        'Aturan:', '- Jumlah soal: GANTI_JUMLAH.', '- Jawaban harus pendek (satu istilah atau frasa singkat) supaya mudah diketik dan dicocokkan.', '- Isi "jawaban_lain" dengan istilah Latin atau Indonesia lain yang sah.', '- Tiap soal wajib punya "topik" dan "pembahasan".', '- Jangan ada soal kembar.', '- Gunakan Bahasa Indonesia, gaya soal ujian kedokteran.', '', 'MATERI:', '(tempel materi di sini)'
    ].join('\n');
    const AI_PROMPT = [
        'Buatkan soal pilihan ganda dari materi yang saya lampirkan di bawah. Keluarkan HANYA JSON yang valid (tanpa kalimat pembuka, tanpa penjelasan, tanpa tanda ```), persis dengan bentuk ini:',
        '', '{', '  "nama": "NAMA PAKET",', '  "mk": "MATA KULIAH",', '  "deskripsi": "satu kalimat singkat",', '  "soal": [', '    {', '      "topik": "nama topik singkat",', '      "pertanyaan": "teks soal",', '      "opsi": ["pilihan A", "pilihan B", "pilihan C", "pilihan D", "pilihan E"],', '      "jawaban": "B",', '      "pembahasan": "alasan jawaban benar, 1-3 kalimat"', '    }', '  ]', '}', '',
        'Aturan:', '- Jumlah soal: GANTI_JUMLAH.', '- Tiap soal punya 5 pilihan (A sampai E). Teks pilihan JANGAN diawali huruf "A." atau "B.".', '- "jawaban" berupa satu huruf A sampai E saja.', '- Tiap soal wajib punya "topik" dan "pembahasan".', '- Jangan ada soal kembar. Sebarkan jawaban benar secara acak di A sampai E.', '- Gunakan Bahasa Indonesia, gaya soal ujian kedokteran.', '', 'MATERI:', '(tempel materi di sini)'
    ].join('\n');
    function download(name, text, type) { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([text], { type: type })); a.download = name; document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 500); }
    async function copyText(t) { try { await navigator.clipboard.writeText(t); return true; } catch (e) { try { const ta = document.createElement('textarea'); ta.value = t; ta.style.cssText = 'position:fixed;opacity:0'; document.body.appendChild(ta); ta.select(); const ok = document.execCommand('copy'); ta.remove(); return ok; } catch (x) { return false; } } }
    function exportRows(v) {
        if (v.tipe === 'isian') return v.soal.map(x => ({ id: x.id, topik: x.topic || x.category || 'Umum', pertanyaan: x.question || '', jawaban: x.answer == null ? '' : x.answer, jawaban_lain: (x.alt || []).join(' | '), pembahasan: x.explanation || '', gambar: x.image || x.image_path || '' }));
        return v.soal.map(x => { const o = x.options || [], a = typeof x.answer === 'number' ? x.answer : o.indexOf(x.answer);
            return { id: x.id, topik: x.topic || x.category || 'Umum', pertanyaan: x.question || '', opsi: o, jawaban: a >= 0 ? L5[a] || '' : '', pembahasan: x.explanation || '', gambar: x.image || x.image_path || '', urutan_tetap: x.fixed_order ? 'ya' : '' }; });
    }
    const csvCell = t => '"' + String(t == null ? '' : t).replace(/"/g, '""') + '"';
    function csvOf(v) {
        if (v.tipe === 'isian') { const L2 = ['id,topik,pertanyaan,jawaban,jawaban_lain,pembahasan,gambar']; exportRows(v).forEach(r => L2.push([r.id, r.topik, r.pertanyaan, r.jawaban, r.jawaban_lain, r.pembahasan, r.gambar].map(csvCell).join(','))); return '\uFEFF' + L2.join('\r\n'); }
        const lines = ['id,topik,pertanyaan,A,B,C,D,E,jawaban,pembahasan,gambar,urutan_tetap'];
        exportRows(v).forEach(r => lines.push([r.id, r.topik, r.pertanyaan, r.opsi[0], r.opsi[1], r.opsi[2], r.opsi[3], r.opsi[4], r.jawaban, r.pembahasan, r.gambar, r.urutan_tetap].map(csvCell).join(',')));
        return '\uFEFF' + lines.join('\r\n');
    }
    const fname = v => String(v.nama).replace(/[^\w\- ]+/g, '').trim().replace(/\s+/g, '-') || 'paket';
    function bindImport() {
        const inp = $('ks-file'), box = $('ks-imp'); if (!inp || !box) return;
        inp.onchange = () => { const f = inp.files && inp.files[0]; inp.value = ''; if (f) importFile(f); };
        $('ks-dl-json').onclick = () => download('contoh-soal.json', JSON.stringify(SAMPLE, null, 2), 'application/json');
        $('ks-dl-csv').onclick = () => download('contoh-soal.csv', SAMPLE_CSV, 'text/csv');
        $('ks-ex-json').onclick = () => { const v = cur && rows[cur]; if (!v) { say('Pilih ' + U().unit + ' dulu.'); return; } download(fname(v) + '.json', JSON.stringify({ nama: v.nama, mk: v.mk, deskripsi: v.deskripsi, urutan: v.urutan, tipe: v.tipe, soal: exportRows(v) }, null, 2), 'application/json'); };
        $('ks-ex-csv').onclick = () => { const v = cur && rows[cur]; if (!v) { say('Pilih ' + U().unit + ' dulu.'); return; } download(fname(v) + '.csv', csvOf(v), 'text/csv'); };
        $('ks-dl-json-is').onclick = () => download('contoh-soal-isian.json', JSON.stringify(SAMPLE_ISIAN, null, 2), 'application/json');
        $('ks-dl-csv-is').onclick = () => download('contoh-soal-isian.csv', SAMPLE_ISIAN_CSV, 'text/csv');
        $('ks-copy-ai-is').onclick = async () => { say((await copyText(AI_PROMPT_ISIAN)) ? 'Perintah AI untuk soal isian sudah disalin. Tempel ke ChatGPT / Claude / Gemini bersama materimu.' : 'Tidak bisa menyalin otomatis. Coba lagi lewat tombol Contoh JSON isian.', true); };
        $('ks-copy-ai').onclick = async () => { say((await copyText(AI_PROMPT.replace('NAMA PAKET', mode === 'cbt' ? 'NAMA KATEGORI' : 'NAMA PAKET'))) ? 'Perintah untuk AI sudah disalin. Tempel ke ChatGPT / Claude / Gemini bersama materimu.' : 'Tidak bisa menyalin otomatis. Coba lagi lewat tombol Contoh JSON.', true); };
        ['dragenter', 'dragover'].forEach(ev => box.addEventListener(ev, e => { e.preventDefault(); box.classList.add('drag'); }));
        ['dragleave', 'drop'].forEach(ev => box.addEventListener(ev, e => { e.preventDefault(); box.classList.remove('drag'); }));
        box.addEventListener('drop', e => { const f = e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files[0]; if (f) importFile(f); });
    }

    // ---------- buka tab ----------
    async function open() {
        if (!isAdm()) { root.innerHTML = '<div class="card"><p>Halaman ini khusus admin.</p></div>'; return; }
        if (!loaded) { root.innerHTML = '<div class="card"><p class="ks-hint">\u23F3 Memuat soal\u2026</p></div>'; try { await loadAll(); } catch (e) { root.innerHTML = '<div class="card"><p class="ks-hint">Gagal memuat. Periksa koneksi lalu buka ulang menu ini.</p></div>'; return; } }
        shell();
    }
    const prev = window.switchTab;
    window.switchTab = function (t) { const r = prev.apply(this, arguments); if (t === 'kelola-soal') { loaded = false; open(); } return r; };

    // ---------- gaya ----------
    const st = document.createElement('style');
    st.textContent = `
#ks-root .ks-hint { color: var(--text-muted); font-size: 14px; margin: 4px 0 12px; }
#ks-root .ks-bar { display: flex; flex-wrap: wrap; align-items: flex-end; gap: 10px; margin-bottom: 12px; }
#ks-root .ks-sel { display: flex; flex-direction: column; gap: 4px; flex: 1 1 260px; font-size: 12px; font-weight: 700; color: var(--text-muted); text-transform: uppercase; letter-spacing: .03em; }
#ks-root .ks-sel select { margin: 0; text-transform: none; letter-spacing: 0; font-weight: 500; font-size: 15px; color: var(--text-main); }
#ks-root .ks-panel { background: var(--input-bg); border-radius: 24px; padding: 18px; margin: 12px 0; box-shadow: inset 0 0 0 1px var(--border-color); }
#ks-root .ks-panel[hidden] { display: none; }
#ks-root .ks-panel h4, #ks-root .ks-listhead h4 { margin: 0 0 10px; }
#ks-root label { display: block; font-size: 13px; font-weight: 600; color: var(--text-main); margin-bottom: 10px; }
#ks-root label small { font-weight: 400; color: var(--text-muted); }
#ks-root label .modern-input, #ks-root label textarea { display: block; width: 100%; box-sizing: border-box; margin-top: 5px; font-weight: 400; }
#ks-root .ks-grid { display: grid; grid-template-columns: 2fr 1.2fr .8fr; gap: 10px; }
#ks-root .ks-optlabel { font-size: 13px; font-weight: 600; margin: 4px 0 8px; } #ks-root .ks-optlabel small { font-weight: 400; color: var(--text-muted); }
#ks-root .ks-opt { display: flex; align-items: center; gap: 10px; margin-bottom: 8px; }
#ks-root .ks-opt .modern-input { margin: 0; flex: 1; width: auto; }
#ks-root .ks-ans { position: relative; margin: 0; cursor: pointer; flex: none; }
#ks-root .ks-ans input { position: absolute; opacity: 0; inset: 0; cursor: pointer; margin: 0; }
#ks-root .ks-ans span { display: grid; place-items: center; width: 42px; height: 42px; border-radius: 50%; font-weight: 700; background: var(--bg-card); color: var(--text-muted); box-shadow: inset 0 0 0 2px var(--border-strong); transition: background-color .2s, color .2s, box-shadow .2s, transform .25s cubic-bezier(.3,1.5,.4,1); }
#ks-root .ks-ans input:checked + span { background: var(--primary); color: var(--on-primary); box-shadow: 0 8px 18px -8px var(--primary); transform: scale(1.1); }
#ks-root .ks-ans input:focus-visible + span { box-shadow: 0 0 0 4px var(--ring); }
#ks-root .ks-chk { display: flex; align-items: center; gap: 8px; font-weight: 500; } #ks-root .ks-chk input { width: auto; margin: 0; }
#ks-root .ks-imp.drag { box-shadow: 0 0 0 3px var(--primary), inset 0 0 0 1px var(--primary); background: var(--primary-light); }
#ks-root .ks-imp code { background: var(--bg-card); padding: 1px 6px; border-radius: 8px; }
#ks-root .ks-filebtn { cursor: pointer; margin: 0; display: inline-flex; align-items: center; color: var(--on-primary); font-weight: 600; }
#ks-root .ks-btns { display: flex; flex-wrap: wrap; gap: 8px; margin-top: 6px; }
#ks-root .ks-danger { color: var(--danger); border-color: var(--danger-bd); }
#ks-root .ks-msg { min-height: 20px; margin-top: 10px; font-size: 14px; font-weight: 600; } #ks-root .ks-msg.ok { color: var(--primary-text); } #ks-root .ks-msg.err { color: var(--danger); }
#ks-root .ks-bulk summary { cursor: pointer; font-weight: 700; } #ks-root .ks-bulk[open] summary { margin-bottom: 8px; }
#ks-root .ks-pre { background: var(--bg-card); border-radius: 16px; padding: 12px 14px; font-size: 12.5px; line-height: 1.5; overflow-x: auto; margin: 0 0 10px; white-space: pre; }
#ks-root .ks-listhead { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 10px; margin: 20px 0 10px; } #ks-root .ks-listhead input { max-width: 280px; margin: 0; }
#ks-root .ks-listhead span { color: var(--text-muted); font-weight: 500; font-size: 14px; }
#ks-root .ks-item { display: flex; align-items: center; gap: 12px; padding: 10px 12px; margin-bottom: 8px; border-radius: 20px; background: var(--bg-card); box-shadow: 0 0 0 1px var(--border-color); transition: box-shadow .25s; }
#ks-root .ks-item:hover { box-shadow: 0 0 0 1px var(--primary-bd), 0 12px 24px -16px rgba(20,24,40,.3); }
#ks-root .ks-n { flex: none; display: grid; place-items: center; min-width: 32px; height: 32px; padding: 0 6px; border-radius: 12px; font-weight: 700; font-size: 13px; background: var(--primary-light); color: var(--primary-text); }
#ks-root .ks-body { flex: 1; min-width: 0; } #ks-root .ks-q { font-weight: 550; display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; }
#ks-root .ks-meta { display: flex; flex-wrap: wrap; gap: 6px 10px; margin-top: 4px; font-size: 12px; color: var(--text-muted); }
#ks-root .ks-tag { padding: 1px 10px; border-radius: 999px; background: var(--input-bg); box-shadow: inset 0 0 0 1px var(--border-color); } #ks-root .ks-ok { color: var(--primary-text); font-weight: 700; }
#ks-root .ks-acts { display: flex; flex-wrap: wrap; justify-content: flex-end; gap: 6px; flex: none; max-width: 210px; }
#ks-root .ks-empty { text-align: center; padding: 44px 16px; border: 2px dashed var(--border-strong); border-radius: 28px; color: var(--text-muted); } #ks-root .ks-empty > div { font-size: 44px; }
#ks-root details.ks-imp > summary { cursor: pointer; font-weight: 700; list-style: none; }
#ks-root details.ks-imp > summary::-webkit-details-marker { display: none; }
#ks-root details.ks-imp[open] > summary { margin-bottom: 10px; }
#ks-root .ks-stats { display: flex; flex-wrap: wrap; gap: 8px; margin: 4px 0 12px; }
#ks-root .ks-stats span { padding: 5px 12px; border-radius: 999px; font-size: 13px; background: var(--input-bg); box-shadow: inset 0 0 0 1px var(--border-color); color: var(--text-muted); }
#ks-root .ks-stats b { color: var(--text-main); font-size: 15px; }
#ks-root .ks-stats .on { background: var(--primary-light); color: var(--primary-text); } #ks-root .ks-stats .off { color: var(--danger); }
#ks-root .ks-seg { display: flex; gap: 4px; padding: 4px; border-radius: 999px; background: var(--input-bg); box-shadow: inset 0 0 0 1px var(--border-color); margin: 0 0 14px; }
#ks-root .ks-seg button { flex: 1; border: 0; background: transparent; color: var(--text-muted); font: inherit; font-weight: 600; font-size: 14px; padding: 9px 10px; border-radius: 999px; cursor: pointer; transition: background-color .2s, color .2s; }
#ks-root .ks-seg button.on { background: var(--primary); color: var(--on-primary); box-shadow: 0 8px 18px -10px var(--primary); }
#ks-root .ks-pane { display: none; } #ks-root .ks-pane.on { display: block; animation: ksfade .25s ease; }
@keyframes ksfade { from { opacity: 0; transform: translateY(6px); } to { opacity: 1; transform: none; } }
#ks-root .ks-pane > .ks-panel:first-child { margin-top: 0; }
@media (max-width: 640px) { #ks-root .ks-seg button { font-size: 13px; padding: 8px 4px; } }
@media (max-width: 640px) { #ks-root .ks-grid { grid-template-columns: 1fr; } #ks-root .ks-item { flex-wrap: wrap; } #ks-root .ks-acts { max-width: none; width: 100%; justify-content: flex-start; } }

#ks-root .ks-card > .ks-seg.ks-mode { margin-top: 2px; }
#ks-root .ks-mode button { display: flex; flex-direction: column; align-items: center; gap: 1px; line-height: 1.25; }
#ks-root .ks-mode button small { font-weight: 500; font-size: 11.5px; opacity: .85; }
#ks-root .ks-cats { display: grid; grid-template-columns: repeat(auto-fill, minmax(190px, 1fr)); gap: 10px; margin: 6px 0 14px; }
#ks-root .ks-cat { text-align: left; display: flex; flex-direction: column; gap: 3px; padding: 12px 14px; border: 0; border-radius: 20px; background: var(--bg-card); color: var(--text-main); font: inherit; cursor: pointer; box-shadow: 0 0 0 1px var(--border-color); transition: box-shadow .15s ease, background .15s ease, transform .15s ease; }
#ks-root .ks-cat b { font-size: 14.5px; overflow-wrap: anywhere; }
#ks-root .ks-cat span { font-size: 12px; color: var(--text-muted); }
#ks-root .ks-cat em { font-style: normal; font-size: 11px; font-weight: 700; color: var(--danger); }
#ks-root .ks-cat:hover { box-shadow: 0 0 0 1px var(--primary-bd), 0 12px 24px -16px rgba(20,24,40,.3); transform: translateY(-1px); }
#ks-root .ks-cat.on { background: var(--primary-light); box-shadow: 0 0 0 2px var(--primary); }
#ks-root .ks-cat-new { background: transparent; box-shadow: none; border: 2px dashed var(--border-strong); color: var(--primary-text); justify-content: center; }
#ks-root .ks-wh { display: flex; flex-wrap: wrap; align-items: flex-start; justify-content: space-between; gap: 10px; margin: 4px 0 4px; }
#ks-root .ks-wh-t { flex: 1 1 260px; min-width: 0; } #ks-root .ks-wh-t h4 { margin: 0 0 6px; font-size: 17px; overflow-wrap: anywhere; }
#ks-root .ks-stats .warn { color: var(--danger); } #ks-root .ks-stats .warn b { color: var(--danger); }
#ks-root .ks-tools { display: flex; flex-wrap: wrap; align-items: center; gap: 8px 14px; margin: 0 0 10px; }
#ks-root .ks-tools .modern-input { margin: 0; flex: 1 1 200px; max-width: 320px; }
#ks-root .ks-tools .ks-chk { margin: 0; font-size: 13px; white-space: nowrap; }
#ks-root .ks-selbar { position: sticky; top: 8px; z-index: 5; display: flex; flex-wrap: wrap; align-items: center; gap: 8px 14px; padding: 10px 14px; margin: 0 0 12px; border-radius: 20px; background: var(--primary-light); box-shadow: 0 0 0 2px var(--primary), 0 14px 28px -18px rgba(20,24,40,.45); }
#ks-root .ks-selbar[hidden] { display: none; }
#ks-root .ks-selbar > b { color: var(--primary-text); }
#ks-root .ks-selrow { display: inline-flex; flex-wrap: wrap; align-items: center; gap: 6px; }
#ks-root .ks-selrow .modern-input { margin: 0; width: auto; min-width: 140px; max-width: 220px; }
#ks-root .ks-item { flex-wrap: wrap; }
#ks-root .ks-item.picked { box-shadow: 0 0 0 2px var(--primary); background: var(--primary-light); }
#ks-root .ks-pick { margin: 0; flex: none; display: grid; place-items: center; width: 28px; height: 28px; cursor: pointer; }
#ks-root .ks-pick input { width: 18px; height: 18px; margin: 0; cursor: pointer; accent-color: var(--primary); }
#ks-root .ks-body { cursor: pointer; }
#ks-root .ks-item.open .ks-q { -webkit-line-clamp: unset; display: block; }
#ks-root .ks-warn { color: var(--danger); font-weight: 600; }
#ks-root .ks-detail { flex: 0 0 100%; margin: 4px 0 2px; padding: 12px 14px; border-radius: 16px; background: var(--input-bg); box-shadow: inset 0 0 0 1px var(--border-color); }
#ks-root .ks-detail[hidden] { display: none; }
#ks-root .ks-opts { list-style: none; margin: 0 0 8px; padding: 0; display: grid; gap: 6px; }
#ks-root .ks-opts li { padding: 7px 12px; border-radius: 12px; background: var(--bg-card); box-shadow: inset 0 0 0 1px var(--border-color); font-size: 14px; overflow-wrap: anywhere; }
#ks-root .ks-opts li.ok { background: #ecfdf5; box-shadow: inset 0 0 0 2px #10b981; color: #065f46; }
#ks-root .ks-opts li em { font-style: normal; font-weight: 700; font-size: 12px; }
#ks-root .ks-exp { font-size: 13.5px; line-height: 1.5; } #ks-root .ks-exp.none { color: var(--text-muted); font-style: italic; }
#ks-root .ks-img img { display: block; max-width: 100%; max-height: 220px; margin-top: 8px; border-radius: 12px; border: 1px solid var(--border-color); background: #fff; }
@media (max-width: 640px) {
  #ks-root .ks-cats { grid-template-columns: repeat(2, 1fr); gap: 8px; }
  #ks-root .ks-tools .modern-input { max-width: none; flex-basis: 100%; }
  #ks-root .ks-selbar { top: 4px; padding: 8px 10px; }
  #ks-root .ks-selrow { width: 100%; } #ks-root .ks-selrow .modern-input { flex: 1; max-width: none; }
  #ks-root .ks-mode button small { font-size: 10.5px; }
}
`;
    document.head.appendChild(st);
})();

// ==========================================================================
// BAGIAN 28 - GESER URUTAN LEBIH SIMPLE + TOMBOL PASANG APLIKASI
//   1) Seret urutan (Tutorial: Rangkuman pertanyaan & Pertanyaan belum terjawab, juga Kelola Soal):
//      cukup seret kartunya langsung. Di HP: tahan sebentar lalu geser. Pegangan titik-titik tetap bisa dipakai.
//   2) Tombol "Pasang aplikasi" (Android/Chrome/Edge langsung, iPhone lewat petunjuk Safari).
//      Aplikasi memakai alamat web yang sama, jadi login, data Supabase, dan notifikasi tetap satu.
// ==========================================================================
(function () {
    'use strict';
    const SKIP = 'button, a, input, textarea, select, label, summary, [contenteditable], .sjx-acts, .ks-acts';
    window.__a9Sortable = function (list, itemSel, onDrop) {
        if (!list || list.dataset.a9sort) return;
        list.dataset.a9sort = '1';
        const items = () => Array.prototype.filter.call(list.children, el => el.matches(itemSel));
        let pressing = false;
        list.addEventListener('contextmenu', e => { if (pressing) e.preventDefault(); });
        list.addEventListener('pointerdown', e => {
            if (e.button != null && e.button > 0) return;
            const t = e.target; if (!t || !t.closest) return;
            const grip = t.closest('.a9-grip'), item = t.closest(itemSel);
            if (!item || item.parentNode !== list) return;
            if (!grip && t.closest(SKIP)) return;
            const touch = e.pointerType === 'touch' || e.pointerType === 'pen';
            const x0 = e.clientX, y0 = e.clientY, group = item.dataset.n || '', before = items();
            let on = false, timer = 0, lastY = y0, raf = 0, mvRaf = 0;
            const flip = fn => {   // animasi halus saat baris lain bergeser
                const els = items(), first = els.map(el => el === item ? null : el.getBoundingClientRect().top);
                fn();
                els.forEach((el, i) => {
                    if (first[i] == null) return; const dy = first[i] - el.getBoundingClientRect().top; if (!dy) return;
                    el.style.transition = 'none'; el.style.transform = 'translateY(' + dy + 'px)'; void el.offsetHeight;
                    el.style.transition = 'transform 140ms ease'; el.style.transform = '';
                    setTimeout(() => { el.style.transition = ''; }, 200);
                });
            };
            const place = y => {
                const sibs = items().filter(x => x !== item && (x.dataset.n || '') === group);
                let tgt = null;
                for (const s of sibs) { const r = s.getBoundingClientRect(); if (y < r.top + r.height / 2) { tgt = s; break; } }
                if (tgt) { if (item.nextElementSibling !== tgt) flip(() => list.insertBefore(item, tgt)); }
                else if (sibs.length) { const last = sibs[sibs.length - 1]; if (last.nextElementSibling !== item) flip(() => last.after(item)); }
            };
            const auto = () => {
                raf = 0; const h = window.innerHeight, edge = 70; let dy = 0;
                if (lastY < edge) dy = -Math.ceil((edge - lastY) / 5); else if (lastY > h - edge) dy = Math.ceil((lastY - (h - edge)) / 5);
                if (dy) { window.scrollBy(0, dy); place(lastY); raf = requestAnimationFrame(auto); }
            };
            const block = ev => { if (on && ev.cancelable) ev.preventDefault(); };
            const start = () => {
                if (on) return; on = true; pressing = true;
                item.classList.add('a9-dragging'); list.classList.add('a9-sorting');
                if (navigator.vibrate) { try { navigator.vibrate(12); } catch (x) { } }
                document.addEventListener('touchmove', block, { passive: false });
            };
            const move = ev => {
                lastY = ev.clientY;
                if (!on) {
                    const d = Math.abs(ev.clientX - x0) + Math.abs(ev.clientY - y0);
                    if (touch && !grip) { if (d > 8) end(); return; }   // jari bergeser sebelum "tahan" selesai: biarkan layar menggulir
                    if (d > 5) start(); else return;
                }
                if (!mvRaf) mvRaf = requestAnimationFrame(() => { mvRaf = 0; place(lastY); });   // satu kali per frame, bukan tiap gerakan jari
                if (!raf) raf = requestAnimationFrame(auto);
            };
            const end = () => {
                clearTimeout(timer); cancelAnimationFrame(raf); cancelAnimationFrame(mvRaf);
                document.removeEventListener('pointermove', move); document.removeEventListener('pointerup', end); document.removeEventListener('pointercancel', end);
                document.removeEventListener('touchmove', block);
                setTimeout(() => { pressing = false; }, 400);
                if (!on) return;
                item.classList.remove('a9-dragging'); list.classList.remove('a9-sorting');
                const swallow = ev => { ev.stopPropagation(); ev.preventDefault(); };
                window.addEventListener('click', swallow, true); setTimeout(() => window.removeEventListener('click', swallow, true), 60);
                if (items().some((el, i) => el !== before[i])) { try { onDrop(); } catch (x) { console.error(x); } }
            };
            document.addEventListener('pointermove', move); document.addEventListener('pointerup', end); document.addEventListener('pointercancel', end);
            if (grip) { e.preventDefault(); start(); }
            else if (touch) { pressing = true; timer = setTimeout(start, 350); }
        });
    };

    // ---------- Unduh / pasang aplikasi (pengguna memilih sendiri) ----------
    const APK_URL = 'portal-a9.apk';   // taruh file APK di folder yang sama dengan index.html; kosongkan '' bila tidak ada
    const PLAY_URL = '';               // tautan Google Play (opsional)
    const WIN_URL = '', MAC_URL = '';  // file pemasang Windows / Mac (opsional, mis. 'portal-a9-setup.exe', 'portal-a9.dmg')
    const standalone = () => navigator.standalone === true || (window.matchMedia && window.matchMedia('(display-mode: standalone)').matches);
    const onIOS = () => /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
    const onAndroid = () => /android/i.test(navigator.userAgent);
    const onMacSafari = () => /Macintosh/.test(navigator.userAgent) && /Safari/.test(navigator.userAgent) && !/Chrome|Chromium|Edg|OPR|Firefox/.test(navigator.userAgent) && !(navigator.maxTouchPoints > 1);
    const KEY = 'a9-install-off';
    let dip = null, pill = null;
    const off = () => { try { return localStorage.getItem(KEY) === '1'; } catch (e) { return false; } };
    function sheet() {
        if (document.getElementById('a9-dl')) return;
        const box = document.createElement('div'); box.id = 'a9-dl';
        box.innerHTML = '<div class="dl-card" role="dialog" aria-label="Unduh aplikasi"><div class="dl-h"><b>Unduh aplikasi Portal A9</b><button type="button" class="dl-x" aria-label="Tutup">\u2715</button></div><p class="dl-sub">Pilih cara yang kamu mau. Semuanya memakai akun dan data yang sama.</p><div class="dl-list"></div></div>';
        document.body.appendChild(box);
        const list = box.querySelector('.dl-list'), close = () => box.remove();
        const add = (ico, title, sub, fn) => { const x = document.createElement('button'); x.type = 'button'; x.className = 'dl-opt'; x.innerHTML = '<span class="dl-ico">' + ico + '</span><span><b>' + title + '</b><small>' + sub + '</small></span>'; x.onclick = fn; list.appendChild(x); return x; };
        box.querySelector('.dl-x').onclick = close; box.onclick = e => { if (e.target === box) close(); };
        add('\uD83D\uDCF2', 'Pasang langsung', 'Tanpa mengunduh file, selalu versi terbaru (disarankan)', async () => {
            if (dip) { dip.prompt(); try { await dip.userChoice; } catch (e) { } dip = null; close(); if (pill) { pill.remove(); pill = null; } }
            else if (onIOS()) alert('Di Safari: ketuk tombol Bagikan (kotak dengan panah ke atas), lalu pilih "Tambah ke Layar Utama".');
            else alert('Buka menu browser, lalu pilih "Instal aplikasi" atau "Tambahkan ke layar utama".');
        });
        if (PLAY_URL) add('\u25B6\uFE0F', 'Google Play', 'Dari toko aplikasi resmi', () => { window.open(PLAY_URL, '_blank', 'noopener'); });
        add('\uD83C\uDF4E', 'iPhone / iPad', 'Lewat Safari: Bagikan, lalu Tambah ke Layar Utama', () => { alert('Buka portal ini di Safari, ketuk tombol Bagikan (kotak dengan panah ke atas), lalu pilih "Tambah ke Layar Utama".'); });
        add('\uD83D\uDCBB', 'Windows / Mac', 'Chrome atau Edge: ikon pasang di kolom alamat. Safari Mac: Bagikan, lalu Tambahkan ke Dock', () => { alert('Chrome atau Edge: klik ikon Pasang di ujung kanan kolom alamat, lalu Pasang.\nSafari di Mac (macOS 14 ke atas): menu File > Tambahkan ke Dock.'); });
        [[WIN_URL, '\uD83E\uDE9F', 'Unduh untuk Windows'], [MAC_URL, '\uD83C\uDF4F', 'Unduh untuk Mac']].forEach(a => {
            if (!a[0]) return;
            fetch(a[0], { method: 'HEAD', cache: 'no-store' }).then(r => { if (r.ok) add(a[1], a[2], 'File pemasang. Buka setelah selesai diunduh', () => { const l = document.createElement('a'); l.href = a[0]; l.download = ''; document.body.appendChild(l); l.click(); l.remove(); }); }).catch(() => { });
        });
        if (APK_URL) fetch(APK_URL, { method: 'HEAD', cache: 'no-store' }).then(r => {
            if (!r.ok) return;
            const x = add('\uD83E\uDD16', 'Unduh APK (Android)', 'File .apk. Izinkan "instal dari sumber tidak dikenal" bila diminta', () => { const l = document.createElement('a'); l.href = APK_URL; l.download = ''; document.body.appendChild(l); l.click(); l.remove(); });
            list.insertBefore(x, list.children[1] || null);
        }).catch(() => { });
    }
    function show() {
        if (pill || standalone() || off()) return;
        pill = document.createElement('div'); pill.id = 'a9-install';
        pill.innerHTML = '<button type="button" class="in-go">\uD83D\uDCF2 Unduh aplikasi</button><button type="button" class="in-x" aria-label="Tutup">\u2715</button>';
        document.body.appendChild(pill);
        pill.querySelector('.in-go').onclick = sheet;
        pill.querySelector('.in-x').onclick = () => { try { localStorage.setItem(KEY, '1'); } catch (e) { } pill.remove(); pill = null; };
    }
    window.addEventListener('beforeinstallprompt', e => { e.preventDefault(); dip = e; show(); });
    window.addEventListener('appinstalled', () => { if (pill) { pill.remove(); pill = null; } });
    if ((onIOS() || onAndroid() || onMacSafari()) && !standalone()) setTimeout(show, 3000);

    const st = document.createElement('style'); st.id = 'a9-b28';
    st.textContent = `
.sjx-item.a9-has-grip, .sj-sumrow { cursor: grab; }
.sjx-item.a9-has-grip .sjx-acts button { cursor: pointer; }
@media (pointer: coarse) { .sjx-item.a9-has-grip, .sj-sumrow, .ks-item { -webkit-touch-callout: none; -webkit-user-select: none; user-select: none; } }
#a9-install { position: fixed; left: 12px; bottom: calc(120px + env(safe-area-inset-bottom)); z-index: 40; display: flex; align-items: center; background: var(--primary); color: var(--on-primary); border-radius: 999px; box-shadow: 0 14px 30px -12px rgba(0,0,0,.45); }
#a9-install button { border: 0; background: transparent; color: inherit; font: inherit; font-weight: 600; font-size: 13.5px; cursor: pointer; }
#a9-install .in-go { padding: 10px 6px 10px 16px; } #a9-install .in-x { padding: 10px 14px 10px 8px; opacity: .8; }
@media (min-width: 769px) { #a9-install { bottom: 20px; left: 20px; } }
body.cbt-locked #a9-install, body.cbt-locked #a9-dl { display: none !important; }
#a9-dl { position: fixed; inset: 0; z-index: 900; background: rgba(0,0,0,.45); display: flex; align-items: flex-end; justify-content: center; }
#a9-dl .dl-card { width: min(100%, 460px); background: var(--bg-card); color: var(--text-main); border-radius: 20px 20px 0 0; padding: 16px 16px calc(16px + env(safe-area-inset-bottom)); max-height: 85vh; overflow: auto; }
#a9-dl .dl-h { display: flex; justify-content: space-between; align-items: center; font-size: 16px; }
#a9-dl .dl-x { border: 0; background: transparent; color: var(--text-muted); font-size: 18px; padding: 6px; cursor: pointer; }
#a9-dl .dl-sub { color: var(--text-muted); font-size: 13px; margin: 4px 0 10px; }
#a9-dl .dl-opt { display: flex; align-items: center; gap: 12px; width: 100%; text-align: left; margin-top: 8px; padding: 12px; border: 1px solid var(--border-color); border-radius: 14px; background: var(--bg-base); color: inherit; font: inherit; cursor: pointer; }
#a9-dl .dl-ico { font-size: 24px; flex: none; } #a9-dl .dl-opt b { display: block; font-size: 14px; } #a9-dl .dl-opt small { display: block; color: var(--text-muted); font-size: 12px; margin-top: 2px; }
@media (min-width: 769px) { #a9-dl { align-items: center; } #a9-dl .dl-card { border-radius: 20px; } }
@media (display-mode: standalone) { body { overscroll-behavior-y: none; -webkit-tap-highlight-color: transparent; } }
`;
    document.head.appendChild(st);
})();

// ==========================================================================
// BAGIAN 29 - HP LEBIH RINGKAS (ukuran huruf, kartu, tombol, jarak seragam)
//   Kolom isian tetap 16px agar iPhone tidak memperbesar layar otomatis saat mengetik.
// ==========================================================================
(function () {
    'use strict';
    const st = document.createElement('style'); st.id = 'a9-b29';
    st.textContent = `
@media (max-width: 768px) {
  html body:not(#z) { font-size: 14px; line-height: 1.45; }
  body:not(#z) .main-content { padding-inline: 10px; margin: 8px auto; }
  body:not(#z) .card { padding: 12px; margin-bottom: 10px; }
  body:not(#z) .card > :first-child { margin-top: 0; } body:not(#z) .card > :last-child { margin-bottom: 0; }
  body:not(#z) h1 { font-size: 21px; } body:not(#z) h2 { font-size: 17.5px; margin-bottom: 8px; }
  body:not(#z) h3 { font-size: 15.5px; margin-bottom: 6px; } body:not(#z) h4 { font-size: 14px; margin-bottom: 6px; }
  body:not(#z) .greeting h3 { font-size: 18px; } body:not(#z) .greeting .quote { font-size: 13px; margin-top: 4px; }
  body:not(#z) .btn { padding: 8px 14px; font-size: 13.5px; min-height: 38px; }
  body:not(#z) .btn-sm { padding: 6px 10px; font-size: 12.5px; min-height: 32px; }
  body:not(#z) .modern-input { font-size: 16px; padding: 9px 12px; }
  body:not(#z) .q-text { font-size: 14.5px; line-height: 1.5; }
  body:not(#z) .option-label { padding: 10px 12px; font-size: 14px; min-height: 0; }
  body:not(#z) .cbtx-title { font-size: 14.5px; } body:not(#z) .cbtx-head { margin-bottom: 8px; }
  body:not(#z) .cbtx-nav { margin-top: 12px; padding: 8px 0; }
  body:not(#z) .cx-btn { min-height: 34px; font-size: 12px; }
  body:not(#z) .apres .big { font-size: 32px; } body:not(#z) .prog-stat b { font-size: 20px; }
  body:not(#z) .lb-body { padding: 10px 12px; } body:not(#z) .vw-t b { font-size: 15px; }
  body:not(#z) .sj-card { padding: 12px; }
  body:not(#z) #ks-root .ks-panel { padding: 12px; }
  body:not(#z) #ks-root .ks-seg button { font-size: 12.5px; padding: 7px 4px; }
}
`;
    document.head.appendChild(st);
})();

// ==========================================================================
// BAGIAN 25 - TUTORIAL: KOTAK TULISAN MELEBAR OTOMATIS, SPLIT SCREEN, GAMBAR BISA DIPERBESAR
//   1) Semua kotak tulisan (textarea) di Seven Jump, Pertanyaan belum terjawab, dan Notulen melebar
//      ke bawah mengikuti isinya, jadi seluruh tulisan terlihat tanpa menggulir di dalam kotak.
//      Baris Rangkuman pertanyaan juga tidak dipotong lagi (teks panjang turun ke baris berikutnya).
//   2) Tombol "Split screen" di bilah atas menu Tutorial (layar lebar): teks skenario tetap terlihat
//      di kiri, isian di kanan. Pilihan diingat di perangkat ini. Bisa dipakai bersama Layar penuh.
//   3) Gambar di Seven Jump (termasuk gambar tiap laporan Langkah 7) bisa diketuk untuk diperbesar.
//   Hanya menambah tampilan, tidak menyentuh data.
// ==========================================================================
(function () {
    'use strict';
    const SEL = '#sj-root textarea, #sjx-box textarea';
    const SPLIT_KEY = 'a9_tut_split';
    let split = false; try { split = localStorage.getItem(SPLIT_KEY) === '1'; } catch (e) { }
    const host = () => { const l = document.getElementById('tutorial-list'); return l ? l.closest('.tab-content') : null; };

    if (!document.getElementById('tut-grow-css')) {
        const st = document.createElement('style'); st.id = 'tut-grow-css';
        st.textContent = `
#sj-root textarea, #sjx-box textarea { overflow-y:hidden !important; resize:none !important; max-height:none !important; }
html body .sj-sumq { white-space:normal !important; overflow:visible !important; text-overflow:clip !important; overflow-wrap:anywhere; line-height:1.4; }
.sj-img img { height:auto !important; max-height:320px; object-fit:contain !important; cursor:zoom-in; }
#tut-bar .tb-split.on { box-shadow:0 0 0 2px var(--primary, #2563eb); }
@media (max-width:899px) { #tut-bar .tb-split { display:none; } }
@media (min-width:900px) {
html { scrollbar-gutter:stable; }
.tab-content.tut-split #sj-root { display:grid; grid-template-columns:minmax(300px, 40%) minmax(0, 1fr); column-gap:18px; row-gap:0; align-items:start; }
.tab-content.tut-split #sj-root > * { grid-column:2; min-width:0; }
.tab-content.tut-split #sj-root > :nth-child(-n+5) { grid-column:1 / -1; }
.tab-content.tut-split #sj-root > .sj-case { grid-column:1; grid-row:6 / span 120; align-self:start; position:sticky; top:12px; max-height:calc(100vh - 24px); overflow-y:auto; margin-bottom:12px; overscroll-behavior:contain; scrollbar-gutter:stable; contain:layout; }
.tab-content.tut-full.tut-split #sj-root > .sj-case { top:62px; max-height:calc(100vh - 76px); }
}`;
        document.head.appendChild(st);
    }

    // ---------- kotak tulisan melebar ----------
    function fit(t, force) {
        if (!t || !t.isConnected || t.offsetParent === null) return;
        if (!force && t.scrollHeight <= t.clientHeight + 1) return;
        const extra = t.offsetHeight - t.clientHeight, cur = t.offsetHeight, prev = t.style.height;
        t.style.height = 'auto';
        const need = t.scrollHeight + extra + 1;
        if (Math.abs(need - cur) <= 2) { t.style.height = prev; return; }   // selisih kecil diabaikan: mencegah bolak-balik yang tampak berkedip
        t.style.height = need + 'px';
    }
    const sweep = force => { const y = window.scrollY, x = window.scrollX; document.querySelectorAll(SEL).forEach(t => fit(t, force)); if (window.scrollY !== y) window.scrollTo(x, y); };
    let raf = 0;
    const later = () => { if (raf) return; raf = requestAnimationFrame(() => { raf = 0; sweep(true); }); };
    window.__tutRefit = later;

    document.addEventListener('input', e => {
        const t = e.target;
        if (t && t.tagName === 'TEXTAREA' && t.closest && t.closest('#sj-root, #sjx-box')) fit(t, true);
    }, true);
    document.addEventListener('toggle', later, true);
    window.addEventListener('resize', later);
    try {
        new MutationObserver(ms => {
            for (const m of ms) {
                const tg = m.target;
                if (tg && tg.closest && tg.closest('#sj-root, #sjx-box')) { later(); return; }
                for (const n of m.addedNodes) {
                    if (n.nodeType === 1 && (n.id === 'sj-root' || n.id === 'sjx-box' || (n.querySelector && n.querySelector('#sj-root, #sjx-box')))) { later(); return; }
                }
            }
        }).observe(document.body, { childList: true, subtree: true });
    } catch (e) { }

    // ---------- split screen ----------
    function applySplit() {
        const h = host(); if (h && h.classList.contains('tut-split') !== split) h.classList.toggle('tut-split', split);
        const b = document.getElementById('tut-split-btn');
        if (b) { const lb = split ? '\u25e7 Tutup split' : '\u25e7 Split screen'; if (b.textContent !== lb) b.textContent = lb; if (b.classList.contains('on') !== split) b.classList.toggle('on', split); }
    }
    function ensureBtn() {
        const bar = document.getElementById('tut-bar'); if (!bar) return;
        let b = document.getElementById('tut-split-btn');
        if (!b) {
            b = document.createElement('button'); b.type = 'button'; b.id = 'tut-split-btn'; b.className = 'btn btn-outline btn-sm tb-split';
            b.title = 'Skenario di kiri, isian di kanan (layar lebar)';
            b.addEventListener('click', () => { split = !split; try { localStorage.setItem(SPLIT_KEY, split ? '1' : '0'); } catch (e) { } applySplit(); later(); });
            const f = document.getElementById('tut-full-btn');
            if (f) f.insertAdjacentElement('afterend', b); else bar.insertBefore(b, bar.firstChild);
        }
        applySplit();
    }
    setInterval(() => { if (document.hidden) return; try { document.querySelectorAll(SEL).forEach(t => fit(t, false)); ensureBtn(); } catch (e) { } }, 2500);

    // ---------- gambar diperbesar ----------
    document.addEventListener('click', e => {
        const img = e.target && e.target.closest ? e.target.closest('#sj-root .sj-img img, #sj-root .sj-limg img') : null;
        if (!img) return;
        e.preventDefault();
        const ov = document.createElement('div');
        ov.id = 'tut-lb'; ov.style.cssText = 'position:fixed;inset:0;z-index:20000;background:rgba(0,0,0,.88);display:flex;align-items:center;justify-content:center;padding:16px;cursor:zoom-out;';
        const im = document.createElement('img');
        const big = String(img.currentSrc || img.src).replace(/sz=w\d+/, 'sz=w1600');
        let tried = false;
        im.referrerPolicy = 'no-referrer'; im.alt = img.alt || '';
        im.style.cssText = 'max-width:100%;max-height:100%;object-fit:contain;border-radius:8px;background:#fff;';
        im.onerror = () => { if (!tried) { tried = true; im.src = img.src; } };
        im.src = big;
        const close = () => { ov.remove(); window.removeEventListener('keydown', onKey, true); };
        const onKey = ev => { if (ev.key === 'Escape') { ev.stopPropagation(); close(); } };
        ov.addEventListener('click', close);
        window.addEventListener('keydown', onKey, true);
        ov.appendChild(im); document.body.appendChild(ov);
    });
})();

// ==========================================================================
// BAGIAN 26 - TUTORIAL: BAGIAN BISA DITUTUP / DIBUKA (SUPAYA LAYAR TIDAK PENUH)
//   Klik judul tiap bagian (Langkah 1, Rangkuman, Langkah 2-3, LO, Langkah 7, Gambar pendukung,
//   dan kotak Pertanyaan & Notulen) untuk menutup atau membuka. Tombol "Lipat semua" dan "Buka semua"
//   ada di bilah atas menu Tutorial. Pilihan diingat di perangkat ini. Isian yang tertutup tidak hilang
//   dan tetap ikut tersimpan. Hanya menambah tampilan, tidak menyentuh data.
// ==========================================================================
(function () {
    'use strict';
    const KEY = 'a9_tut_fold', SJX = '__sjx';
    let fold = new Set(); try { fold = new Set(JSON.parse(localStorage.getItem(KEY) || '[]')); } catch (e) { }
    const save = () => { try { localStorage.setItem(KEY, JSON.stringify(Array.from(fold))); } catch (e) { } };
    const refit = () => { try { if (window.__tutRefit) window.__tutRefit(); } catch (e) { } };

    if (!document.getElementById('tut-fold-css')) {
        const st = document.createElement('style'); st.id = 'tut-fold-css';
        st.textContent = `
#sj-root .sj-card.sj-foldable > h4 { cursor:pointer; user-select:none; -webkit-user-select:none; display:flex; align-items:center; gap:8px; }
#sj-root .sj-card.sj-foldable > h4::after { content:'\u25be'; margin-left:auto; flex:none; opacity:.65; font-size:15px; }
#sj-root .sj-card.sj-fold > h4::after { content:'\u25b8'; }
#sj-root .sj-card.sj-fold > :not(h4) { display:none !important; }
#sj-root .sj-card.sj-fold > h4 { margin-bottom:0; }
#sjx-box.sj-foldable > .sjx-head { cursor:pointer; user-select:none; -webkit-user-select:none; display:flex; align-items:center; gap:8px; flex-wrap:wrap; }
#sjx-box.sj-foldable > .sjx-head::after { content:'\u25be'; margin-left:auto; opacity:.65; font-size:15px; }
#sjx-box.sj-fold > .sjx-head::after { content:'\u25b8'; }
#sjx-box.sj-fold > :not(.sjx-head) { display:none !important; }`;
        document.head.appendChild(st);
    }

    const cards = () => Array.from(document.querySelectorAll('#sj-root .sj-card:not(.sj-case)')).filter(c => c.querySelector(':scope > h4'));
    const titleOf = c => (c.querySelector(':scope > h4').textContent || '').trim();

    function apply() {
        cards().forEach(c => {
            const h = c.querySelector(':scope > h4'), t = titleOf(c);
            if (!c.classList.contains('sj-foldable')) {
                c.classList.add('sj-foldable');
                h.title = 'Klik untuk menutup / membuka bagian ini'; h.setAttribute('role', 'button'); h.tabIndex = 0;
            }
            const on = fold.has(t);
            c.classList.toggle('sj-fold', on); h.setAttribute('aria-expanded', on ? 'false' : 'true');
        });
        const bx = document.getElementById('sjx-box');
        if (bx) {
            const h = bx.querySelector(':scope > .sjx-head');
            if (h) {
                if (!bx.classList.contains('sj-foldable')) { bx.classList.add('sj-foldable'); h.title = 'Klik untuk menutup / membuka bagian ini'; }
                bx.classList.toggle('sj-fold', fold.has(SJX));
            }
        }
    }
    function toggle(key) { if (fold.has(key)) fold.delete(key); else fold.add(key); save(); apply(); refit(); }

    document.addEventListener('click', e => {
        const t = e.target; if (!t || !t.closest) return;
        const sr = t.closest('#sj-root .sj-sumrow');
        if (sr) {            // lompat ke masalah: buka dulu bagian Langkah 2-3 bila sedang tertutup
            if (t.closest('.a9-grip')) return;
            const q = document.querySelector('#sj-root #sj-soal'), c = q && q.closest('.sj-card');
            if (c && c.classList.contains('sj-fold')) { fold.delete(titleOf(c)); save(); apply(); refit(); }
            return;
        }
        const h = t.closest('#sj-root .sj-card.sj-foldable > h4');
        if (h) { toggle(titleOf(h.parentElement)); return; }
        if (t.closest('#sjx-box.sj-foldable > .sjx-head')) toggle(SJX);
    }, true);
    document.addEventListener('keydown', e => {
        if (e.key !== 'Enter' && e.key !== ' ') return;
        const h = e.target && e.target.closest ? e.target.closest('#sj-root .sj-card.sj-foldable > h4') : null;
        if (h) { e.preventDefault(); toggle(titleOf(h.parentElement)); }
    });

    function ensureBtns() {
        const bar = document.getElementById('tut-bar'); if (!bar || document.getElementById('tut-fold-btn')) return;
        const mk = (id, txt, title, fn) => { const b = document.createElement('button'); b.type = 'button'; b.id = id; b.className = 'btn btn-outline btn-sm'; b.textContent = txt; b.title = title; b.addEventListener('click', fn); return b; };
        const a = mk('tut-fold-btn', '\u25b4 Lipat semua', 'Tutup semua bagian isian (judulnya tetap terlihat)', () => { cards().forEach(c => fold.add(titleOf(c))); fold.add(SJX); save(); apply(); refit(); });
        const b = mk('tut-unfold-btn', '\u25be Buka semua', 'Buka semua bagian', () => { fold.clear(); save(); apply(); refit(); });
        const ref = document.getElementById('tut-split-btn') || document.getElementById('tut-full-btn');
        if (ref) { ref.insertAdjacentElement('afterend', b); ref.insertAdjacentElement('afterend', a); }
        else { bar.insertBefore(b, bar.firstChild); bar.insertBefore(a, bar.firstChild); }
    }

    // render ulang Seven Jump membuat kartu baru: terapkan lipatan sebelum layar sempat digambar
    try {
        new MutationObserver(ms => {
            for (const m of ms) {
                const tg = m.target;
                if (tg && tg.closest && tg.closest('#sj-root, #sjx-box')) { apply(); return; }
                for (const n of m.addedNodes) {
                    if (n.nodeType === 1 && (n.id === 'sj-root' || n.id === 'sjx-box' || (n.querySelector && n.querySelector('#sj-root, #sjx-box')))) { apply(); return; }
                }
            }
        }).observe(document.body, { childList: true, subtree: true });
    } catch (e) { }
    setInterval(() => { if (document.hidden) return; try { ensureBtns(); apply(); } catch (e) { } }, 2500);
})();

// ==========================================================================
// BAGIAN 30 - AI PEMBUAT SOAL (khusus admin)
//   PPT atau teks  ->  AI membuat soal pilihan ganda / isian  ->  diperiksa otomatis terhadap isi slide
//   ->  admin meninjau (dan menambah gambar)  ->  masuk ke alur impor Kelola Soal yang sudah ada.
//   Independen: memakai alamat "kompatibel OpenAI", jadi bisa Ollama (komputer sendiri), Groq, OpenRouter,
//   Google AI Studio, atau yang lain. Kunci API hanya disimpan di perangkat admin. Pembaca PPT ditulis sendiri
//   (tanpa library pihak ketiga). Tidak ada soal yang tersimpan tanpa ditinjau admin.
// ==========================================================================
(function () {
    'use strict';
    const CFG_KEY = 'a9_ai_cfg_v1';
    const PRESETS = {
        ollama: { label: 'Ollama di komputer sendiri (gratis, open source, data tidak keluar)', base: 'http://localhost:11434/v1', model: 'qwen2.5:7b', needKey: false },
        groq: { label: 'Groq (gratis dengan batas pemakaian, perlu akun)', base: 'https://api.groq.com/openai/v1', model: 'llama-3.3-70b-versatile', needKey: true },
        openrouter: { label: 'OpenRouter (pilih model bertanda :free)', base: 'https://openrouter.ai/api/v1', model: 'meta-llama/llama-3.3-70b-instruct:free', needKey: true },
        gemini: { label: 'Google AI Studio / Gemini (gratis dengan batas)', base: 'https://generativelanguage.googleapis.com/v1beta/openai', model: 'gemini-2.5-flash', needKey: true },
        custom: { label: 'Lainnya (alamat kompatibel OpenAI)', base: '', model: '', needKey: true }
    };
    const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
    const sleep = ms => new Promise(r => setTimeout(r, ms));
    const nz = s => String(s || '').toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, ' ').trim();

    // ---------- membaca file PPTX (ZIP) tanpa library ----------
    function readZip(buf) {
        const dv = new DataView(buf), u8 = new Uint8Array(buf);
        let e = -1;
        for (let i = buf.byteLength - 22; i >= Math.max(0, buf.byteLength - 65557); i--) if (dv.getUint32(i, true) === 0x06054b50) { e = i; break; }
        if (e < 0) throw new Error('Bukan file PPTX/ZIP yang valid.');
        const n = dv.getUint16(e + 10, true); let p = dv.getUint32(e + 16, true);
        const files = {};
        for (let i = 0; i < n; i++) {
            if (dv.getUint32(p, true) !== 0x02014b50) break;
            const method = dv.getUint16(p + 10, true), csize = dv.getUint32(p + 20, true), usize = dv.getUint32(p + 24, true);
            const nl = dv.getUint16(p + 28, true), el = dv.getUint16(p + 30, true), cl = dv.getUint16(p + 32, true), off = dv.getUint32(p + 42, true);
            files[new TextDecoder().decode(u8.subarray(p + 46, p + 46 + nl))] = { method, csize, usize, off };
            p += 46 + nl + el + cl;
        }
        return files;
    }
    async function zipGet(buf, f) {
        const dv = new DataView(buf), u8 = new Uint8Array(buf);
        const nl = dv.getUint16(f.off + 26, true), el = dv.getUint16(f.off + 28, true), st = f.off + 30 + nl + el;
        const data = u8.subarray(st, st + f.csize);
        if (f.method === 0) return data;
        if (f.method !== 8) throw new Error('Jenis kompresi ZIP tidak didukung.');
        if (typeof DecompressionStream === 'undefined') throw new Error('Browser ini terlalu lama untuk membaca PPTX. Pakai Chrome/Edge/Firefox/Safari versi terbaru.');
        const out = new Blob([data]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
        return new Uint8Array(await new Response(out).arrayBuffer());
    }
    const dec = s => s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&#x([0-9a-f]+);/gi, (m, h) => String.fromCodePoint(parseInt(h, 16))).replace(/&#(\d+);/g, (m, d) => String.fromCodePoint(+d)).replace(/&amp;/g, '&');
    function paraText(xml) {
        xml = xml.replace(/<a:t\s*\/>/g, '');
        return (xml.match(/<a:p[ >][\s\S]*?<\/a:p>/g) || []).map(p => dec((p.match(/<a:t(?:\s[^>]*)?>[\s\S]*?<\/a:t>/g) || []).map(t => t.replace(/<[^>]+>/g, '')).join('')).trim()).filter(Boolean);
    }
    const attr = (tag, a) => { const m = new RegExp('\\b' + a + '="([^"]*)"').exec(tag); return m ? m[1] : ''; };
    async function parsePptx(buf) {
        const files = readZip(buf);
        const get = async n => files[n] ? new TextDecoder().decode(await zipGet(buf, files[n])) : '';
        const norm = t => 'ppt/' + t.replace(/^\/?(ppt\/)?/, '').replace(/^\.\.\//, '');
        const relMap = {};
        (await get('ppt/_rels/presentation.xml.rels')).match(/<Relationship\b[^>]*>/g)?.forEach(r => { relMap[attr(r, 'Id')] = attr(r, 'Target'); });
        let order = [];
        ((await get('ppt/presentation.xml')).match(/<p:sldId\b[^>]*>/g) || []).forEach(t => { const tg = relMap[attr(t, 'r:id')]; if (tg) order.push(norm(tg)); });
        if (!order.length) order = Object.keys(files).filter(n => /^ppt\/slides\/slide\d+\.xml$/.test(n)).sort((a, b) => +a.match(/(\d+)\.xml/)[1] - +b.match(/(\d+)\.xml/)[1]);
        const slides = [];
        for (let i = 0; i < order.length; i++) {
            const xml = await get(order[i]); if (!xml) continue;
            const rels = await get('ppt/slides/_rels/' + order[i].split('/').pop() + '.rels');
            const imgs = [], notesP = [];
            (rels.match(/<Relationship\b[^>]*>/g) || []).forEach(r => {
                const ty = attr(r, 'Type'), tg = attr(r, 'Target'); if (!tg) return;
                if (/\/image$/.test(ty)) imgs.push(norm(tg)); else if (/\/notesSlide$/.test(ty)) notesP.push(norm(tg));
            });
            let notes = ''; for (const np of notesP) notes = paraText(await get(np)).filter(t => !/^\d+$/.test(t)).join('\n');
            slides.push({ no: i + 1, text: paraText(xml).join('\n'), notes, images: [...new Set(imgs)].filter(p => files[p] && /\.(png|jpe?g|gif|webp|bmp)$/i.test(p)).map(p => ({ path: p, name: p.split('/').pop() })) });
        }
        return { slides, buf, files };
    }
    async function imageBlob(parsed, img) {
        const ext = (img.name.split('.').pop() || '').toLowerCase();
        const type = { png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', webp: 'image/webp', bmp: 'image/bmp' }[ext] || 'image/png';
        return new Blob([await zipGet(parsed.buf, parsed.files[img.path])], { type });
    }
    function textToSlides(t) {
        const parts = String(t || '').replace(/\r/g, '').split(/\n{2,}/).map(s => s.trim()).filter(Boolean), out = []; let cur = '';
        parts.forEach(p => { if (cur && (cur + '\n' + p).length > 1200) { out.push(cur); cur = p; } else cur = cur ? cur + '\n' + p : p; });
        if (cur) out.push(cur);
        return out.map((x, i) => ({ no: i + 1, text: x, notes: '', images: [] }));
    }

    // ---------- pembagian materi, perintah ke AI, pembacaan jawaban ----------
    const slideBlock = s => '[Slide ' + s.no + ']\n' + s.text + (s.notes ? '\nCatatan pembicara: ' + s.notes : '');
    function chunkSlides(slides, maxChars) {
        const out = []; let cur = [], len = 0;
        slides.forEach(s => { const l = slideBlock(s).length; if (cur.length && len + l > maxChars) { out.push(cur); cur = []; len = 0; } cur.push(s); len += l; });
        if (cur.length) out.push(cur);
        return out;
    }
    function splitCount(total, weights) {
        const sum = weights.reduce((a, b) => a + b, 0) || 1, raw = weights.map(w => total * w / sum), base = raw.map(Math.floor);
        let rem = total - base.reduce((a, b) => a + b, 0);
        const ord = raw.map((r, i) => [r - Math.floor(r), i]).sort((a, b) => b[0] - a[0]);
        for (let k = 0; k < rem; k++) base[ord[k % ord.length][1]]++;
        return base;
    }
    function buildPrompt(slides, np, ni, o) {
        const src = slides.map(slideBlock).join('\n\n');
        const system = 'Kamu penyusun soal ujian kedokteran dan kesehatan yang teliti. Kamu membuat soal HANYA dari materi sumber yang diberikan dan tidak memakai fakta dari luar sumber. Jawab HANYA dengan JSON valid, tanpa teks lain.';
        const want = [np ? np + ' soal pilihan ganda' : '', ni ? ni + ' soal isian' : ''].filter(Boolean).join(' dan ');
        const user = 'MATERI SUMBER:\n<<<\n' + src + '\n>>>\n\nBuat ' + want + ' dalam Bahasa Indonesia (istilah Latin ditulis seperti di sumber). Tingkat kesulitan: ' + (o.level || 'sedang') + '.\n'
            + 'Aturan:\n'
            + '1. Setiap soal harus bisa dijawab dari sumber. "bukti" = kutipan PERSIS (maksimal 25 kata) dari sumber yang mendukung jawaban, "slide" = nomor slide asal kutipan.\n'
            + '2. Pilihan ganda: tepat ' + (o.nOpt || 5) + ' opsi, hanya satu yang benar, pengecoh masuk akal dan panjangnya setara, tanpa "semua benar" atau "semua salah". "jawaban" = satu huruf. Acak posisi jawaban benar.\n'
            + '3. Isian: jawaban singkat (1-4 kata) yang tidak ambigu. "jawaban_lain" = 1-2 istilah lain yang juga benar (nama Latin/Indonesia/singkatan), dipisah tanda |. Kosongkan bila tidak ada.\n'
            + '4. "penjelasan" = 1-2 kalimat berdasarkan sumber. Jangan ada dua soal yang sama.\n'
            + (o.needImg ? '5. "butuh_gambar" true HANYA jika soal jauh lebih baik dengan gambar (mis. mengenali struktur); isi "saran_gambar" dengan deskripsi singkat gambar yang dibutuhkan. Jangan menulis "pada gambar" di pertanyaan kecuali butuh_gambar true. Selain itu butuh_gambar false.\n' : '5. Semua soal harus bisa dijawab tanpa gambar; butuh_gambar selalu false.\n')
            + '\nFormat keluaran (JSON saja):\n{"soal":[{"tipe":"pilihan_ganda","topik":"","pertanyaan":"","opsi":["...","..."],"jawaban":"B","penjelasan":"","slide":1,"bukti":"","butuh_gambar":false,"saran_gambar":""},{"tipe":"isian","topik":"","pertanyaan":"","jawaban":"","jawaban_lain":"","penjelasan":"","slide":1,"bukti":"","butuh_gambar":false,"saran_gambar":""}]}';
        return [{ role: 'system', content: system }, { role: 'user', content: user }];
    }
    function extractJson(text) {
        let t = String(text || '').replace(/^\uFEFF/, '').replace(/```(?:json)?/gi, '').trim();
        const tryP = s => { try { return JSON.parse(s); } catch (e) { return undefined; } };
        let v = tryP(t);
        if (v === undefined) { const a = t.indexOf('{'), b = t.lastIndexOf('}'); if (a >= 0 && b > a) v = tryP(t.slice(a, b + 1)); }
        if (v === undefined) { const a = t.indexOf('['), b = t.lastIndexOf(']'); if (a >= 0 && b > a) v = tryP(t.slice(a, b + 1)); }
        if (v === undefined) throw new Error('Jawaban AI bukan JSON yang valid.');
        return Array.isArray(v) ? { soal: v } : v;
    }
    // Pemeriksaan: apakah kutipan "bukti" benar-benar ada di sumber? (cara paling kuat melawan karangan AI)
    function makeIndex(slides) {
        const per = {}; let all = '';
        slides.forEach(s => { const t = nz(s.text + ' ' + s.notes); per[s.no] = t; all += ' ' + t; });
        return { per, all: all.trim(), set: new Set(all.split(' ')) };
    }
    function verify(it, idx) {
        const b = nz(it.bukti);
        if (b.length < 8) return { s: 'tidak', m: 'Tidak ada kutipan bukti dari sumber.' };
        if (it.tipe === 'isian' && !idx.all.includes(nz(it.jawaban))) return { s: 'tidak', m: 'Jawaban tidak ditemukan di sumber.' };
        if ((idx.per[it.slide] || '').includes(b)) return { s: 'ok', m: 'Kutipan ditemukan di slide ' + it.slide + '.' };
        if (idx.all.includes(b)) return { s: 'ok', m: 'Kutipan ditemukan di sumber (nomor slide dari AI kurang tepat).' };
        const tk = b.split(' '), hit = tk.filter(t => idx.set.has(t)).length / tk.length;
        return hit >= 0.9 ? { s: 'mirip', m: 'Kutipan mirip sumber, periksa kembali.' } : { s: 'tidak', m: 'Kutipan tidak ditemukan di sumber, kemungkinan karangan AI.' };
    }
    const LET = ['A', 'B', 'C', 'D', 'E'];
    function cleanItem(x, idx) {
        if (!x || typeof x !== 'object') return null;
        const q = String(x.pertanyaan || x.question || '').trim(); if (q.length < 8) return null;
        const isIs = /isian/i.test(String(x.tipe || '')) || (!Array.isArray(x.opsi) && x.jawaban != null && !/^[A-E]$/i.test(String(x.jawaban).trim()));
        const it = { tipe: isIs ? 'isian' : 'pilihan_ganda', topik: String(x.topik || '').trim(), pertanyaan: q, penjelasan: String(x.penjelasan || '').trim(), slide: +x.slide || 0, bukti: String(x.bukti || '').trim(), butuhGambar: x.butuh_gambar === true, saranGambar: String(x.saran_gambar || '').trim() };
        if (isIs) {
            const a = String(Array.isArray(x.jawaban) ? x.jawaban[0] : (x.jawaban || '')).trim(); if (!a || a.length > 80) return null;
            let lain = x.jawaban_lain; lain = Array.isArray(lain) ? lain : String(lain || '').split('|');
            it.jawaban = a; it.jawabanLain = lain.map(s => String(s).trim()).filter(s => s && nz(s) !== nz(a)).slice(0, 3);
        } else {
            const op = (Array.isArray(x.opsi) ? x.opsi : []).map(o => String(o && typeof o === 'object' ? (o.teks || o.text || '') : o).replace(/^\s*\(?[A-Ea-e][\.\)]\s+/, '').trim()).filter(Boolean);
            if (op.length < 3 || op.length > 5 || new Set(op.map(nz)).size !== op.length) return null;
            let k = String(x.jawaban == null ? '' : x.jawaban).trim(), ai = LET.indexOf(k.toUpperCase().charAt(0));
            if (!(k.length === 1 && ai >= 0 && ai < op.length)) { ai = op.findIndex(o => nz(o) === nz(k)); }
            if (ai < 0 || ai >= op.length) return null;
            it.opsi = op; it.jawaban = LET[ai];
        }
        const v = verify(it, idx); it.status = v.s; it.pesan = v.m; it.pakai = v.s === 'ok';
        return it;
    }

    // ---------- panggilan ke penyedia AI (kompatibel OpenAI) ----------
    async function chat(cfg, messages, o) {
        o = o || {};
        const url = String(cfg.base || '').trim().replace(/\/+$/, '') + '/chat/completions';
        const body = { model: cfg.model, messages, temperature: 0.4 }; if (o.max) body.max_tokens = o.max; if (o.json) body.response_format = { type: 'json_object' };
        const headers = { 'Content-Type': 'application/json' }; if (cfg.key) headers.Authorization = 'Bearer ' + cfg.key;
        for (let tr = 0; tr < 4; tr++) {
            const ac = new AbortController(), to = setTimeout(() => ac.abort(), o.timeout || 240000);
            let res;
            try { res = await fetch(url, { method: 'POST', headers, body: JSON.stringify(body), signal: ac.signal }); }
            catch (e) { throw new Error(e.name === 'AbortError' ? 'Waktu habis: AI terlalu lama menjawab.' : 'Tidak bisa terhubung ke ' + (cfg.base || '(alamat kosong)') + '. Cek alamat, apakah layanan jalan, dan izin CORS.'); }
            finally { clearTimeout(to); }
            if (res.status === 429 || res.status === 503) { const w = (+res.headers.get('retry-after') || 0) * 1000 || (6000 * (tr + 1)); if (tr < 3) { if (o.onWait) o.onWait(Math.round(w / 1000)); await sleep(w); continue; } }
            if (res.status === 400 && body.response_format) { delete body.response_format; continue; }   // sebagian penyedia tidak mendukung mode JSON
            if (!res.ok) { let t = ''; try { t = (await res.text()).slice(0, 220); } catch (e) { } throw new Error('Penyedia AI menjawab ' + res.status + (t ? ': ' + t : '')); }
            const j = await res.json(); const c = j && j.choices && j.choices[0] && j.choices[0].message && j.choices[0].message.content;
            if (!c) throw new Error('Jawaban AI kosong.'); return String(c);
        }
        throw new Error('Penyedia AI sedang membatasi pemakaian. Coba lagi beberapa menit lagi.');
    }

    // ---------- gambar ----------
    async function shrink(blob) {
        try {
            if (blob.size < 500 * 1024 || !/^image\/(png|jpeg|bmp)$/.test(blob.type) || typeof createImageBitmap === 'undefined') return blob;
            const bm = await createImageBitmap(blob), sc = Math.min(1, 1400 / Math.max(bm.width, bm.height));
            const cv = document.createElement('canvas'); cv.width = Math.round(bm.width * sc); cv.height = Math.round(bm.height * sc);
            const cx = cv.getContext('2d'); cx.fillStyle = '#fff'; cx.fillRect(0, 0, cv.width, cv.height); cx.drawImage(bm, 0, 0, cv.width, cv.height);
            const out = await new Promise(r => cv.toBlob(r, 'image/jpeg', 0.85)); return out && out.size < blob.size ? out : blob;
        } catch (e) { return blob; }
    }
    async function uploadImg(blob, name) {
        if (typeof supabaseClient === 'undefined' || !supabaseClient) throw new Error('Server belum terhubung, gambar tidak bisa diunggah.');
        const b = await shrink(blob), ext = b.type === 'image/jpeg' ? 'jpg' : ((b.type.split('/')[1] || 'png').replace('jpeg', 'jpg'));
        const path = 'uploads/' + Date.now() + '_' + String(name || 'gambar').replace(/\.[^.]*$/, '').replace(/[^\w\-]+/g, '_') + '.' + ext;
        const r = await supabaseClient.storage.from('portal-files').upload(path, b, { contentType: b.type }); if (r.error) throw r.error;
        return supabaseClient.storage.from('portal-files').getPublicUrl(path).data.publicUrl;
    }

    // ---------- ekspor untuk pengujian ----------
    window.__a9AI = { readZip, zipGet, parsePptx, textToSlides, chunkSlides, splitCount, buildPrompt, extractJson, makeIndex, verify, cleanItem, chat, nz, PRESETS };

    // ======================= TAMPILAN =======================
    const isAdminNow = () => { try { return !!(currentUser && currentUser.role === 'admin'); } catch (e) { return false; } };
    const loadCfg = () => { try { return Object.assign({ preset: 'ollama', base: PRESETS.ollama.base, model: PRESETS.ollama.model, key: '' }, JSON.parse(localStorage.getItem(CFG_KEY) || '{}')); } catch (e) { return { preset: 'ollama', base: PRESETS.ollama.base, model: PRESETS.ollama.model, key: '' }; } };
    const saveCfg = c => { try { localStorage.setItem(CFG_KEY, JSON.stringify(c)); } catch (e) { } };
    const S = { parsed: null, slides: [], items: [], busy: false, stop: false, urls: [] };

    function css() {
        if (document.getElementById('a9-ai-css')) return;
        const st = document.createElement('style'); st.id = 'a9-ai-css';
        st.textContent = `
#a9-ai { position: fixed; inset: 0; z-index: 100001; background: rgba(0,0,0,.5); display: flex; align-items: flex-start; justify-content: center; padding: 16px; overflow-y: auto; }
#a9-ai .ai-box { background: var(--bg-card, #fff); color: var(--text-main, #111); width: min(100%, 760px); border-radius: 18px; padding: 18px; box-shadow: 0 20px 60px rgba(0,0,0,.35); }
#a9-ai h3 { margin: 0 0 4px; font-size: 18px; } #a9-ai h4 { margin: 14px 0 6px; font-size: 14px; }
#a9-ai .ai-sub { color: var(--text-muted, #667); font-size: 13px; margin: 0 0 8px; }
#a9-ai label { display: block; font-size: 13px; margin: 8px 0 4px; font-weight: 600; }
#a9-ai .ai-row { display: grid; grid-template-columns: repeat(auto-fit, minmax(150px, 1fr)); gap: 10px; }
#a9-ai .ai-btns { display: flex; flex-wrap: wrap; gap: 8px; margin-top: 12px; align-items: center; }
#a9-ai details { margin: 8px 0; padding: 8px 12px; border-radius: 12px; background: var(--input-bg, rgba(127,127,127,.1)); }
#a9-ai summary { cursor: pointer; font-weight: 600; font-size: 14px; }
#a9-ai .ai-msg { margin-top: 10px; padding: 8px 12px; border-radius: 10px; font-size: 13px; background: rgba(127,127,127,.12); white-space: pre-line; }
#a9-ai .ai-msg.err { background: #fee2e2; color: #991b1b; } #a9-ai .ai-msg.ok { background: #dcfce7; color: #166534; }
#a9-ai .ai-q { border: 1px solid var(--border-color, #ddd); border-radius: 14px; padding: 12px; margin: 10px 0; }
#a9-ai .ai-q.off { opacity: .6; }
#a9-ai .ai-b { display: inline-block; font-size: 12px; padding: 2px 9px; border-radius: 999px; margin-left: 6px; }
#a9-ai .ai-b.ok { background: #dcfce7; color: #166534; } #a9-ai .ai-b.mirip { background: #fef3c7; color: #92400e; } #a9-ai .ai-b.tidak { background: #fee2e2; color: #991b1b; }
#a9-ai .ai-o { padding: 3px 0; font-size: 14px; } #a9-ai .ai-o.c { font-weight: 700; color: #15803d; }
#a9-ai .ai-ev { font-size: 12.5px; color: var(--text-muted, #667); margin-top: 6px; }
#a9-ai .ai-th { display: flex; gap: 6px; flex-wrap: wrap; margin: 6px 0; } #a9-ai .ai-th img { height: 64px; border-radius: 8px; border: 2px solid transparent; cursor: pointer; background: #fff; } #a9-ai .ai-th img.on { border-color: #2563eb; }
#a9-ai input[type=text], #a9-ai input[type=password], #a9-ai input[type=number], #a9-ai select, #a9-ai textarea { width: 100%; box-sizing: border-box; }`;
        document.head.appendChild(st);
    }
    const $a = id => document.getElementById(id);
    function say(t, k) { const m = $a('ai-msg'); if (m) { m.className = 'ai-msg' + (k ? ' ' + k : ''); m.textContent = t || ''; m.style.display = t ? '' : 'none'; } }
    function closeDlg() { const d = $a('a9-ai'); if (d) d.remove(); S.urls.forEach(u => { try { URL.revokeObjectURL(u); } catch (e) { } }); S.urls = []; }

    function openDlg() {
        if (!isAdminNow() || $a('a9-ai')) return;
        css();
        const c = loadCfg();
        const ov = document.createElement('div'); ov.id = 'a9-ai';
        ov.innerHTML = `<div class="ai-box" role="dialog" aria-label="AI pembuat soal">
<h3>\uD83E\uDD16 AI Pembuat Soal</h3><p class="ai-sub">Dari PPT atau teks materi \u2192 soal pilihan ganda dan isian \u2192 kamu tinjau \u2192 masuk ke Kelola Soal. AI bisa salah, jadi setiap soal diperiksa terhadap isi slide dan baru disimpan setelah kamu setujui.</p>
<details id="ai-cfg-box" ${c.base && c.model ? '' : 'open'}><summary>1. Pengaturan AI</summary>
<label for="ai-preset">Penyedia</label><select id="ai-preset" class="modern-input">${Object.keys(PRESETS).map(k => `<option value="${k}"${c.preset === k ? ' selected' : ''}>${esc(PRESETS[k].label)}</option>`).join('')}</select>
<div class="ai-row"><div><label for="ai-base">Alamat (base URL)</label><input id="ai-base" type="text" class="modern-input" value="${esc(c.base)}"></div><div><label for="ai-model">Nama model</label><input id="ai-model" type="text" class="modern-input" value="${esc(c.model)}"></div></div>
<label for="ai-key">Kunci API <small>(kosongkan untuk Ollama; hanya disimpan di perangkat ini)</small></label><input id="ai-key" type="password" class="modern-input" value="${esc(c.key)}" autocomplete="off">
<p class="ai-sub">Nama model dan batas gratis penyedia sering berubah, jadi cek di situs penyedianya bila gagal.</p>
<div class="ai-btns"><button type="button" class="btn btn-outline btn-sm" id="ai-test">Tes koneksi</button></div></details>
<details open><summary>2. Sumber materi</summary>
<label for="ai-file">File PPTX (atau .txt / .md)</label><input id="ai-file" type="file" accept=".pptx,.txt,.md,text/plain" class="modern-input">
<label for="ai-text">atau tempel teks materi</label><textarea id="ai-text" class="modern-input" rows="4" placeholder="Tempel materi di sini kalau tidak memakai file"></textarea>
<div id="ai-src-info" class="ai-sub"></div>
<div class="ai-row"><div><label for="ai-from">Dari slide / bagian</label><input id="ai-from" type="number" min="1" value="1" class="modern-input"></div><div><label for="ai-to">Sampai</label><input id="ai-to" type="number" min="1" value="1" class="modern-input"></div></div></details>
<details open><summary>3. Pengaturan soal</summary>
<div class="ai-row"><div><label for="ai-n">Jumlah soal</label><input id="ai-n" type="number" min="1" max="60" value="10" class="modern-input"></div>
<div><label for="ai-type">Jenis</label><select id="ai-type" class="modern-input"><option value="campuran">Campuran (70% pilihan, 30% isian)</option><option value="pilihan">Pilihan ganda saja</option><option value="isian">Isian saja</option></select></div>
<div><label for="ai-nopt">Jumlah opsi</label><select id="ai-nopt" class="modern-input"><option value="5">5 (A\u2013E)</option><option value="4">4 (A\u2013D)</option></select></div>
<div><label for="ai-level">Tingkat</label><select id="ai-level" class="modern-input"><option>sedang</option><option>mudah</option><option>sulit</option><option>campuran mudah-sedang-sulit</option></select></div></div>
<label class="ks-chk" style="font-weight:400;"><input type="checkbox" id="ai-img" checked> Minta AI menandai soal yang sebaiknya pakai gambar</label>
<div class="ai-row"><div><label for="ai-nama">Nama paket (kosongkan untuk menambah ke paket yang sedang dibuka)</label><input id="ai-nama" type="text" class="modern-input" placeholder="mis. Paket Anatomi 1"></div><div><label for="ai-mk">Mata kuliah</label><input id="ai-mk" type="text" class="modern-input" placeholder="mis. Anatomi"></div></div></details>
<div class="ai-btns"><button type="button" class="btn btn-primary" id="ai-go">Buat soal</button><button type="button" class="btn btn-outline btn-sm" id="ai-stop" style="display:none;">Berhenti</button><button type="button" class="btn btn-outline btn-sm" id="ai-close">Tutup</button></div>
<div id="ai-msg" class="ai-msg" style="display:none;"></div>
<div id="ai-res"></div></div>`;
        document.body.appendChild(ov);
        ov.addEventListener('mousedown', e => { if (e.target === ov) ov._down = true; else ov._down = false; });
        ov.addEventListener('click', e => { if (e.target === ov && ov._down) closeDlg(); });
        $a('ai-close').onclick = closeDlg;
        $a('ai-preset').onchange = () => { const p = PRESETS[$a('ai-preset').value]; if (p && $a('ai-preset').value !== 'custom') { $a('ai-base').value = p.base; $a('ai-model').value = p.model; } };
        $a('ai-test').onclick = testConn;
        $a('ai-file').onchange = readSource;
        $a('ai-text').oninput = () => { if ($a('ai-text').value.trim()) { S.parsed = null; S.slides = textToSlides($a('ai-text').value); srcInfo(); } };
        $a('ai-go').onclick = generate;
        $a('ai-stop').onclick = () => { S.stop = true; say('Menghentikan setelah bagian ini selesai\u2026'); };
        if (S.slides.length) srcInfo();
    }
    const readCfg = () => ({ preset: $a('ai-preset').value, base: $a('ai-base').value.trim(), model: $a('ai-model').value.trim(), key: $a('ai-key').value.trim() });
    function cfgProblem(c) {
        if (!c.base || !c.model) return 'Isi alamat dan nama model dulu di bagian Pengaturan AI.';
        if ((PRESETS[c.preset] || {}).needKey && !c.key) return 'Penyedia ini memerlukan kunci API.';
        if (location.protocol === 'https:' && /^http:\/\//i.test(c.base) && !/^http:\/\/(localhost|127\.0\.0\.1)/i.test(c.base)) return 'Situs ini memakai https, jadi alamat http:// biasa diblokir browser. Pakai alamat https, atau localhost.';
        return '';
    }
    async function testConn() {
        const c = readCfg(), pr = cfgProblem(c); if (pr) return say(pr, 'err');
        saveCfg(c); say('Menguji koneksi\u2026');
        try { const r = await chat(c, [{ role: 'user', content: 'Balas hanya dengan kata: OK' }], { max: 8, timeout: 60000 }); say('Terhubung. Jawaban AI: ' + r.trim().slice(0, 40), 'ok'); }
        catch (e) { say(e.message + (c.preset === 'ollama' ? '\nUntuk Ollama: pastikan sudah berjalan dan izinkan alamat web ini lewat variabel OLLAMA_ORIGINS (lihat tutorial).' : ''), 'err'); }
    }
    function srcInfo() {
        const n = S.slides.filter(s => s.text.length >= 15).length, chars = S.slides.reduce((a, s) => a + s.text.length + s.notes.length, 0), el = $a('ai-src-info');
        if (el) el.textContent = S.slides.length ? 'Terbaca ' + S.slides.length + ' slide/bagian (' + n + ' berisi teks), ' + chars.toLocaleString('id-ID') + ' karakter' + (S.parsed ? ', ' + S.slides.reduce((a, s) => a + s.images.length, 0) + ' gambar.' : '.') + ' Teks ini dikirim ke penyedia AI yang kamu pilih.' : '';
        if ($a('ai-to') && S.slides.length) { $a('ai-from').max = $a('ai-to').max = S.slides.length; $a('ai-from').value = 1; $a('ai-to').value = S.slides.length; }
    }
    async function readSource() {
        const f = $a('ai-file').files[0]; if (!f) return;
        try {
            say('Membaca ' + f.name + '\u2026');
            if (/\.pptx$/i.test(f.name)) { S.parsed = await parsePptx(await f.arrayBuffer()); S.slides = S.parsed.slides; }
            else { S.parsed = null; S.slides = textToSlides(await f.text()); }
            $a('ai-text').value = ''; srcInfo();
            say(S.slides.length ? '' : 'Tidak ada teks yang terbaca di file ini.', S.slides.length ? '' : 'err');
            if (/\.ppt$/i.test(f.name)) say('Format .ppt lama tidak didukung. Simpan ulang sebagai .pptx.', 'err');
        } catch (e) { S.slides = []; say('Gagal membaca file: ' + e.message, 'err'); }
    }

    async function generate() {
        if (S.busy) return;
        const c = readCfg(), pr = cfgProblem(c); if (pr) return say(pr, 'err'); saveCfg(c);
        if (!S.slides.length) return say('Pilih file PPTX atau tempel teks materi dulu.', 'err');
        const from = Math.max(1, +$a('ai-from').value || 1), to = Math.max(from, +$a('ai-to').value || S.slides.length);
        const use = S.slides.filter(s => s.no >= from && s.no <= to && s.text.length >= 15);
        if (!use.length) return say('Tidak ada slide berisi teks pada rentang itu.', 'err');
        const total = Math.min(60, Math.max(1, +$a('ai-n').value || 10)), type = $a('ai-type').value, nOpt = +$a('ai-nopt').value, level = $a('ai-level').value, needImg = $a('ai-img').checked;
        const chunks = chunkSlides(use, /localhost|127\.0\.0\.1/.test(c.base) ? 3000 : 5000), cnt = splitCount(total, chunks.map(ch => ch.reduce((a, s) => a + slideBlock(s).length, 0)));
        const idx = makeIndex(use);
        S.busy = true; S.stop = false; S.items = []; $a('ai-res').innerHTML = ''; $a('ai-go').disabled = true; $a('ai-stop').style.display = '';
        let dropped = 0, fails = [];
        for (let i = 0; i < chunks.length; i++) {
            if (S.stop) break; if (!cnt[i]) continue;
            let np = type === 'isian' ? 0 : type === 'pilihan' ? cnt[i] : Math.round(cnt[i] * 0.7), ni = cnt[i] - np; if (type === 'campuran' && cnt[i] === 1) { np = 1; ni = 0; }
            say('Membuat soal, bagian ' + (i + 1) + ' dari ' + chunks.length + '\u2026 (' + S.items.length + ' soal sejauh ini)');
            try {
                const txt = await chat(c, buildPrompt(chunks[i], np, ni, { nOpt, level, needImg }), { json: true, onWait: s => say('Penyedia AI membatasi pemakaian, menunggu ' + s + ' detik\u2026') });
                const arr = extractJson(txt).soal; if (!Array.isArray(arr)) throw new Error('Format jawaban AI tidak sesuai.');
                arr.forEach(x => { const it = cleanItem(x, idx); if (!it) { dropped++; return; } if (S.items.some(y => nz(y.pertanyaan) === nz(it.pertanyaan))) { dropped++; return; } if (it.tipe === 'pilihan_ganda' && it.opsi.length !== nOpt) it.pesan += ' (jumlah opsi ' + it.opsi.length + ', bukan ' + nOpt + ')'; S.items.push(it); });
            } catch (e) { fails.push('Bagian ' + (i + 1) + ': ' + e.message); if (/membatasi|terhubung|menjawab 4(01|03)/.test(e.message)) break; }
            if (i < chunks.length - 1 && !S.stop) await sleep(1200);
        }
        S.busy = false; $a('ai-go').disabled = false; $a('ai-stop').style.display = 'none';
        const ok = S.items.filter(x => x.status === 'ok').length;
        say(S.items.length + ' soal dibuat (' + ok + ' terverifikasi di sumber).' + (dropped ? '\n' + dropped + ' dibuang karena format tidak valid atau kembar.' : '') + (fails.length ? '\n' + fails.join('\n') : ''), S.items.length ? (fails.length ? '' : 'ok') : 'err');
        renderRes();
    }

    function renderRes() {
        const box = $a('ai-res'); if (!box) return;
        if (!S.items.length) { box.innerHTML = ''; return; }
        box.innerHTML = '<h4>4. Tinjau soal</h4><p class="ai-sub">\u2705 = kutipan bukti ditemukan di sumber. \uD83D\uDFE1 / \uD83D\uDD34 = periksa dulu, bisa jadi karangan AI (tidak dicentang otomatis). Soal yang dicentang akan dimasukkan.</p>'
            + S.items.map((it, i) => `<div class="ai-q${it.pakai ? '' : ' off'}" data-i="${i}">
<label style="display:flex;gap:8px;align-items:flex-start;font-weight:600;margin:0 0 6px;"><input type="checkbox" data-on${it.pakai ? ' checked' : ''}><span>${i + 1}. ${esc(it.pertanyaan)}<span class="ai-b ${it.status}">${it.status === 'ok' ? '\u2705 terverifikasi' : it.status === 'mirip' ? '\uD83D\uDFE1 periksa' : '\uD83D\uDD34 tidak ditemukan'}</span><span class="ai-b" style="background:rgba(127,127,127,.15)">${it.tipe === 'isian' ? 'isian' : 'pilihan'}</span></span></label>
${it.tipe === 'isian' ? `<div class="ai-o c">Jawaban: ${esc(it.jawaban)}${it.jawabanLain.length ? ' <span style="font-weight:400;color:var(--text-muted)">(juga diterima: ' + esc(it.jawabanLain.join(' / ')) + ')</span>' : ''}</div>` : it.opsi.map((o, k) => `<div class="ai-o${LET[k] === it.jawaban ? ' c' : ''}">${LET[k]}. ${esc(o)}</div>`).join('')}
${it.penjelasan ? `<div class="ai-ev"><b>Penjelasan:</b> ${esc(it.penjelasan)}</div>` : ''}
<div class="ai-ev"><b>Bukti${it.slide ? ' (slide ' + it.slide + ')' : ''}:</b> \u201C${esc(it.bukti || '-')}\u201D<br>${esc(it.pesan)}</div>
<details ${it.butuhGambar ? 'open' : ''}><summary>Gambar${it.butuhGambar ? ' (disarankan' + (it.saranGambar ? ': ' + esc(it.saranGambar) : '') + ')' : ' (opsional)'}</summary>
<div class="ai-th" data-th="${i}"></div>
<div class="ai-row"><div><label>Unggah gambar</label><input type="file" accept="image/*" data-imgfile></div><div><label>atau tempel link gambar</label><input type="text" class="modern-input" data-imgurl placeholder="https://..."></div></div>
<div class="ai-btns"><a class="btn btn-outline btn-sm" target="_blank" rel="noopener" href="https://commons.wikimedia.org/w/index.php?ns6=1&search=${encodeURIComponent(it.topik || it.saranGambar || it.jawaban || '')}">Cari di Wikimedia Commons</a><button type="button" class="btn btn-outline btn-sm" data-noimg>Tanpa gambar</button><span class="ai-sub" data-imgst></span></div></details></div>`).join('')
            + '<div class="ai-btns"><button type="button" class="btn btn-primary" id="ai-save">Simpan soal terpilih ke Kelola Soal</button><span class="ai-sub" id="ai-cnt"></span></div>';
        const upd = () => { const n = S.items.filter(x => x.pakai).length; const e = $a('ai-cnt'); if (e) e.textContent = n + ' soal dipilih'; };
        box.onchange = e => {
            const q = e.target.closest('.ai-q'); if (!q) return; const it = S.items[+q.dataset.i];
            if (e.target.matches('[data-on]')) { it.pakai = e.target.checked; q.classList.toggle('off', !it.pakai); upd(); }
            else if (e.target.matches('[data-imgfile]') && e.target.files[0]) { it.img = { type: 'file', blob: e.target.files[0] }; imgState(q, it, 'Gambar: ' + e.target.files[0].name); }
            else if (e.target.matches('[data-imgurl]')) { const v = e.target.value.trim(); it.img = v ? { type: 'url', url: v } : null; imgState(q, it, v ? 'Gambar dari link.' : ''); }
        };
        box.onclick = e => {
            const q = e.target.closest('.ai-q'); if (q && e.target.matches('[data-noimg]')) { const it = S.items[+q.dataset.i]; it.img = null; imgState(q, it, 'Tanpa gambar.'); }
            if (e.target.id === 'ai-save') save();
        };
        S.items.forEach((it, i) => thumbs(box.querySelector('.ai-q[data-i="' + i + '"]'), it));
        upd();
    }
    function imgState(q, it, t) { const s = q.querySelector('[data-imgst]'); if (s) s.textContent = t || ''; q.querySelectorAll('.ai-th img').forEach(im => im.classList.toggle('on', !!(it.img && it.img.type === 'slide' && im.dataset.p === it.img.path))); }
    async function thumbs(q, it) {
        if (!q || !S.parsed || !it.slide) return;
        const sl = S.slides.find(s => s.no === it.slide); if (!sl || !sl.images.length) return;
        const host = q.querySelector('.ai-th');
        for (const im of sl.images.slice(0, 6)) {
            try {
                const b = await imageBlob(S.parsed, im), u = URL.createObjectURL(b); S.urls.push(u);
                const el = document.createElement('img'); el.src = u; el.dataset.p = im.path; el.title = 'Pakai gambar ini dari slide ' + it.slide; el.alt = 'Gambar slide ' + it.slide;
                el.onclick = () => { it.img = { type: 'slide', path: im.path, name: im.name }; imgState(q, it, 'Gambar dari slide ' + it.slide + '.'); };
                host.appendChild(el);
            } catch (e) { }
        }
    }
    async function save() {
        const picked = S.items.filter(x => x.pakai); if (!picked.length) return say('Centang minimal satu soal.', 'err');
        if (typeof window.__a9ImportText !== 'function') return say('Buka dulu menu Kelola Soal.', 'err');
        const btn = $a('ai-save'); btn.disabled = true;
        try {
            const soal = [];
            for (let i = 0; i < picked.length; i++) {
                const it = picked[i]; let g = '';
                if (it.img) {
                    say('Mengunggah gambar ' + (i + 1) + ' dari ' + picked.length + '\u2026');
                    if (it.img.type === 'url') g = it.img.url;
                    else if (it.img.type === 'file') g = await uploadImg(it.img.blob, it.img.blob.name);
                    else if (it.img.type === 'slide') g = await uploadImg(await imageBlob(S.parsed, it.img), it.img.name);
                }
                const o = { tipe: it.tipe, topik: it.topik, pertanyaan: it.pertanyaan, penjelasan: it.penjelasan };
                if (it.tipe === 'isian') { o.jawaban = it.jawaban; if (it.jawabanLain.length) o.jawaban_lain = it.jawabanLain.join(' | '); } else { o.opsi = it.opsi; o.jawaban = it.jawaban; }
                if (g) o.gambar = g; soal.push(o);
            }
            const data = { nama: $a('ai-nama').value.trim(), mk: $a('ai-mk').value.trim(), soal };
            if (!data.mk) delete data.mk; if (!data.nama) delete data.nama;
            say(''); closeDlg();
            await window.__a9ImportText(JSON.stringify(data), 'ai-soal.json');
        } catch (e) { say('Gagal menyimpan: ' + (e && e.message ? e.message : e), 'err'); btn.disabled = false; }
    }

    // tombol di Kelola Soal (hanya admin)
    let raf = 0;
    function mount() {
        raf = 0;
        if (!isAdminNow()) return;
        const imp = document.getElementById('ks-imp'); if (!imp || document.getElementById('ks-ai-wrap')) return;
        const w = document.createElement('div'); w.id = 'ks-ai-wrap'; w.className = 'ks-panel';
        w.innerHTML = '<button type="button" class="btn btn-primary btn-sm" id="ks-ai-btn">\uD83E\uDD16 Buat soal dengan AI</button> <span class="ks-hint" style="margin-left:8px;">dari PPT atau teks, pilihan ganda &amp; isian, bisa dengan gambar</span>';
        imp.parentNode.insertBefore(w, imp); w.querySelector('button').onclick = openDlg;
    }
    try { new MutationObserver(() => { if (!raf) raf = requestAnimationFrame(mount); }).observe(document.body, { childList: true, subtree: true }); } catch (e) { }
})();

// ==========================================================================
// BAGIAN 31 - CATATAN ERROR (membantu mencari penyebab "error" yang muncul kadang-kadang)
// Menyimpan 20 error terakhir di perangkat ini saja. Dibuka lewat Setelan > Tentang web > Salin catatan error.
// ==========================================================================
(function () {
    'use strict';
    const K = 'a9_err_log';
    const get = () => { try { return JSON.parse(localStorage.getItem(K) || '[]') || []; } catch (e) { return []; } };
    function add(msg, where) {
        msg = String(msg || '').slice(0, 300);
        if (!msg || /ResizeObserver|Script error\.?$/i.test(msg)) return;
        const l = get(), last = l[l.length - 1];
        if (last && last.m === msg) { last.n = (last.n || 1) + 1; last.t = Date.now(); }
        else l.push({ t: Date.now(), m: msg, w: String(where || '').slice(0, 120), n: 1 });
        try { localStorage.setItem(K, JSON.stringify(l.slice(-20))); } catch (e) { }
    }
    window.addEventListener('error', e => add(e.message, (e.filename || '').split('/').pop() + ':' + (e.lineno || 0)));
    window.addEventListener('unhandledrejection', e => { const r = e.reason; add('Promise: ' + (r && r.message ? r.message : r), ''); });
    window.__a9ErrLog = {
        get, clear: () => { try { localStorage.removeItem(K); } catch (e) { } },
        text: () => {
            const l = get(); if (!l.length) return '';
            return 'Portal A9 v' + (window.A9_VERSION || '?') + ' | ' + navigator.userAgent + '\n' + l.map(x => new Date(x.t).toLocaleString('id-ID') + (x.n > 1 ? ' (x' + x.n + ')' : '') + ': ' + x.m + (x.w ? ' [' + x.w + ']' : '')).join('\n');
        }
    };
})();

// ==========================================================================
// BAGIAN 34 - TAMPILAN BARU "RV": SATU GAYA, DUA TEMA (GELAP / TERANG), RINGAN
//   Lapisan paling atas. Menggantikan lapisan lama (Lembut, Klasik, Aura, Kapsul, Atlas, Hogwarts):
//   - satu keluarga huruf (Figtree), satu aksen biru, tanpa gradasi dekoratif kecuali satu sorotan di kartu sapaan
//   - kartu rata bergaris tipis (tanpa bayangan), tombol bulat penuh, banyak ruang kosong
//   - tanpa blur kaca (backdrop-filter), tanpa animasi latar, tanpa efek kursor: jauh lebih ringan di HP
//   Tidak menyentuh data, fungsi, atau susunan halaman.
// ==========================================================================
(function () {
    'use strict';
    if (typeof document === 'undefined' || !document.body || !document.head) return;
    const d = document;

    // 1) buang lapisan gaya lama + huruf lama yang tidak dipakai lagi
    ['a9-classic', 'a9-soft', 'a9-aura', 'a9-shape', 'a9-fresh', 'a9-hp-css', 'a9-rv'].forEach(id => { const e = d.getElementById(id); if (e) e.remove(); });
    d.querySelectorAll('link[id^="a9-font"]').forEach(l => l.remove());
    ['hp-bg', 'hp-fx', 'a9-prog'].forEach(id => { const e = d.getElementById(id); if (e) e.remove(); });
    ['a9aura', 'a9shape', 'a9fresh', 'a9hp'].forEach(c => d.body.classList.remove(c));

    // 2) satu huruf saja
    const f = d.createElement('link'); f.id = 'a9-font-rv'; f.rel = 'stylesheet';
    f.href = 'https://fonts.googleapis.com/css2?family=Figtree:wght@400;500;600;700;800&display=swap';
    d.head.appendChild(f);

    const B = 'html body.a9r';
    const css = d.createElement('style'); css.id = 'a9-rv';
    css.textContent = `
/* ---------- Token: terang ---------- */
${B} {
  --bg-base:#f5f6f8; --bg-card:#ffffff; --raise:#eff1f4; --text-main:#0a0c10; --text-muted:#5b6472;
  --border-color:rgba(10,12,16,.09); --border-strong:rgba(10,12,16,.2); --control-bd:rgba(10,12,16,.26);
  --primary:#1f55e8; --primary-hover:#1745c0; --on-primary:#ffffff; --primary-light:rgba(31,85,232,.09); --primary-text:#1a47c4; --primary-bd:rgba(31,85,232,.35);
  --input-bg:#f3f4f7; --accent2:#1f55e8; --ring:rgba(31,85,232,.3);
  --danger:#c62f26; --danger-bg:rgba(198,47,38,.08); --danger-bd:rgba(198,47,38,.3); --warning:#8a6508; --gold:#8a6508;
  --shadow-sm:none; --shadow-lg:none; --shadow-glow:0 0 0 3px rgba(31,85,232,.3);
  --radius-sm:10px; --radius-md:14px; --radius-lg:20px; --radius-xl:28px;
  --font:'Figtree',system-ui,-apple-system,'Segoe UI',Roboto,'Helvetica Neue',Arial,sans-serif; --font-head:var(--font);
}
/* ---------- Token: gelap ---------- */
${B}.theme-dark {
  --bg-base:#07080b; --bg-card:#0e1015; --raise:#161922; --text-main:#f1f2f4; --text-muted:#8b92a0;
  --border-color:rgba(255,255,255,.08); --border-strong:rgba(255,255,255,.17); --control-bd:rgba(255,255,255,.2);
  --primary:#3f78ff; --primary-hover:#6190ff; --on-primary:#ffffff; --primary-light:rgba(63,120,255,.14); --primary-text:#93b2ff; --primary-bd:rgba(63,120,255,.45);
  --input-bg:#0b0d12; --accent2:#3f78ff; --ring:rgba(63,120,255,.42);
  --danger:#ff8379; --danger-bg:rgba(255,131,121,.1); --danger-bd:rgba(255,131,121,.35); --warning:#f0c060; --gold:#f0c060;
  --shadow-glow:0 0 0 3px rgba(63,120,255,.42);
}

/* ---------- Dasar ---------- */
html { scroll-behavior: auto !important; }
${B} { background: var(--bg-base) !important; background-image: none !important; color: var(--text-main); font-family: var(--font); font-size: 16px; line-height: 1.6; letter-spacing: 0; -webkit-font-smoothing: antialiased; text-rendering: optimizeLegibility; }
${B} h1, ${B} h2, ${B} h3, ${B} h4, ${B} .card-title { font-family: var(--font-head); font-weight: 700; letter-spacing: -.02em; line-height: 1.2; color: var(--text-main); }
${B} .card-title { font-size: 19px; }
${B} p, ${B} li { max-width: 72ch; }
${B} .card p, ${B} td p { max-width: none; }
${B} ::selection { background: var(--primary-light); color: var(--text-main); }
${B} *:focus-visible { outline: 2px solid var(--primary); outline-offset: 2px; }
${B} .tab-content { max-width: 1120px; margin-left: auto; margin-right: auto; }
${B} .modern-table td, ${B} .jd, ${B} .prog-stat, ${B} .report-value, ${B} #cbt-timer, ${B} .cbt-timer { font-variant-numeric: tabular-nums; }

/* ---------- Matikan hiasan dan efek berat ---------- */
${B} #a9-prog, ${B} .a9-orb, ${B} .a9-rip, ${B} .a9-ind, ${B} .greeting::after { display: none !important; }
${B} *, ${B} *::before, ${B} *::after { -webkit-backdrop-filter: none !important; backdrop-filter: none !important; }
${B} .tab-content, ${B} .tab-content > *, ${B} .card, ${B} .toast, ${B} .modal-content, ${B} #preview-modal > div, ${B} #admin-settings-modal > div, ${B} .fd-modal, ${B} .a9-thm, ${B} #login-page .card, ${B} #login-page .login-card, ${B} #login-page .login-box, ${B} #login-page .login-container { animation: none !important; }

/* ---------- Kartu: rata, garis tipis, ruang lega ---------- */
${B} .card { background: var(--bg-card) !important; border: 1px solid var(--border-color); border-radius: 20px; box-shadow: none !important; margin-bottom: 20px; }
${B} .card-header { border-bottom: 1px solid var(--border-color); }
${B} .jd, ${B} .fv-folder, ${B} .fv-file, ${B} .lb-card, ${B} .osce-st, ${B} .osce-stase, ${B} .sm-card, ${B} .prog-stat, ${B} .upd-card, ${B} .sj-bloks button, ${B} .cbtx-side {
  background: var(--raise); background-image: none !important; border: 1px solid transparent; border-radius: 14px; box-shadow: none !important; transform: none !important; transition: border-color .15s, background-color .15s; }
@media (hover:hover) {
  ${B} .jd:hover, ${B} .fv-folder:hover, ${B} .fv-file:hover, ${B} .lb-card:hover, ${B} .osce-st:hover, ${B} .sm-card:hover, ${B} .prog-stat:hover, ${B} .upd-card:hover, ${B} .sj-bloks button:hover { border-color: var(--border-strong); transform: none !important; box-shadow: none !important; }
}
${B} .lb-card, ${B} .fv-file { content-visibility: auto; contain-intrinsic-size: auto 76px; }
${B} .jd.today { background: var(--primary-light); border-color: var(--primary-bd); }
${B} .sn-badge { background: var(--primary); color: var(--on-primary); box-shadow: 0 0 0 2px var(--bg-base); }

/* ---------- Kartu sapaan: satu-satunya momen besar ---------- */
${B} .greeting { margin-bottom: 20px; position: relative; overflow: hidden; border: 1px solid var(--border-color); border-radius: 28px; box-shadow: none !important; color: var(--text-main);
  padding: clamp(26px, 5vw, 56px); background-color: var(--bg-card); background-image: radial-gradient(90% 130% at 100% 0%, var(--primary-light), transparent 62%) !important; }
${B} .greeting h1, ${B} .greeting h2, ${B} .greeting h3 { color: var(--text-main); font-size: clamp(30px, 5.4vw, 54px); font-weight: 750; line-height: 1.04; letter-spacing: -.035em; margin: 0 0 10px; max-width: 18ch; }
${B} .greeting p { color: var(--text-muted); font-size: clamp(15px, 2vw, 18px); max-width: 52ch; }

/* ---------- Tombol: bulat penuh ---------- */
${B} .btn { border-radius: 999px; min-height: 44px; font-weight: 600; letter-spacing: 0; text-transform: none; box-shadow: none !important; transition: background-color .15s, border-color .15s, color .15s; }
${B} .btn:hover:not(:disabled), ${B} .btn:active:not(:disabled) { transform: none !important; box-shadow: none !important; }
${B} .btn-primary { background: var(--primary) !important; background-image: none !important; border: 1px solid var(--primary); color: var(--on-primary) !important; }
${B} .btn-primary:hover:not(:disabled) { background: var(--primary-hover) !important; border-color: var(--primary-hover); }
${B} .btn-outline { background: transparent !important; border: 1px solid var(--control-bd); color: var(--text-main) !important; }
${B} .btn-outline:hover:not(:disabled) { background: var(--raise) !important; border-color: var(--border-strong); }
${B} .btn-danger { background: var(--danger-bg) !important; color: var(--danger) !important; border: 1px solid var(--danger-bd); }
${B} .btn:disabled { opacity: .45; cursor: not-allowed; }

/* ---------- Isian ---------- */
${B} .modern-input { background: var(--input-bg); color: var(--text-main); border: 1px solid var(--control-bd); border-radius: 14px; transition: border-color .15s, box-shadow .15s; }
${B} .modern-input::placeholder { color: var(--text-muted); opacity: .8; }
${B} .modern-input:focus { border-color: var(--primary); box-shadow: 0 0 0 3px var(--ring); outline: none; }
${B} .option-label { border-radius: 14px; border-width: 1px; transform: none !important; transition: border-color .15s, background-color .15s; }
${B} .admin-form-box { border-radius: 16px; }

/* ---------- Navigasi: polos, penanda lewat warna ---------- */
${B} .simple-nav { background: var(--bg-base); border-bottom: 1px solid var(--border-color); box-shadow: none; }
${B} #sn-sub { background: transparent; border-radius: 0; }
${B} .nav-pill, ${B} .sn-chip { background: transparent; color: var(--text-muted); border: 0; border-radius: 999px !important; font-weight: 600; transition: color .15s, background-color .15s; }
${B} .nav-pill:hover, ${B} .sn-chip:hover { color: var(--text-main); }
${B} .nav-pill.active, ${B} .sn-chip.active { background: var(--raise); color: var(--text-main); box-shadow: none; }
${B} .chip { border-radius: 999px !important; font-weight: 600; }
@media (max-width: 768px) {
  ${B} #sn-main { background: var(--bg-card); border-top: 1px solid var(--border-color); box-shadow: none; }
  ${B} #sn-main .nav-pill.active { background: var(--primary-light); color: var(--primary-text); }
}
${B} .jd-tag, ${B} .dl-badge, ${B} .sm-badge, ${B} .osce-chip, ${B} .lb-tag, ${B} .lb-kind, ${B} .sj-sumc { border-radius: 999px !important; background: var(--raise); color: var(--text-muted); border: 0; font-weight: 600; }

/* ---------- Tabel ---------- */
${B} .table-responsive { border: 1px solid var(--border-color); border-radius: 16px; }
${B} .modern-table th { background: transparent; color: var(--text-muted); font-weight: 600; text-transform: none; letter-spacing: 0; border-bottom: 1px solid var(--border-color); }
${B} .modern-table td { border-bottom: 1px solid var(--border-color); }
${B} .modern-table tr:hover td { background: var(--raise); }

/* ---------- Jendela dan pemberitahuan ---------- */
${B} .modal-content, ${B} #preview-modal > div, ${B} #admin-settings-modal > div, ${B} .fd-modal { background: var(--bg-card); border: 1px solid var(--border-color); border-radius: 24px; box-shadow: 0 30px 80px -24px rgba(0,0,0,.55); }
${B} .toast { border-radius: 14px; box-shadow: none; border: 1px solid var(--border-strong); }
${B} .a9-thm { background: var(--bg-card); border: 1px solid var(--border-color); border-radius: 18px; box-shadow: 0 24px 60px -24px rgba(0,0,0,.55); }
${B} .a9-thm button { border-radius: 12px; }
${B} .a9-thm button.on, ${B} .a9-thm button:hover { background: var(--raise); }
${B} .a9s-th button { border-radius: 999px; }
${B} .a9s-th button.on { border-color: var(--primary); background: var(--primary-light); }

/* ---------- Perpustakaan dan Tutorial ---------- */
${B} .lb-empty { border: 1px dashed var(--border-strong); border-radius: 18px; background: transparent; }
${B} .sj-card { background: var(--bg-card); border: 1px solid var(--border-color); border-radius: 20px; box-shadow: none; }
${B} .sj-q, ${B} .sjx-item { border-radius: 14px; }
${B} .sjx-chips button, ${B} .sj-hints button, ${B} .sj-tabs button { border-radius: 999px !important; }

/* ---------- Halaman masuk ---------- */
${B} #login-page { background: var(--bg-base) !important; background-image: none !important; }
${B} #login-page .card, ${B} #login-page .login-card, ${B} #login-page .login-box, ${B} #login-page .login-container { background: var(--bg-card); border: 1px solid var(--border-color); border-radius: 28px; box-shadow: none !important; }
${B} #login-page h1, ${B} #login-page h2, ${B} #login-page h3 { color: var(--text-main) !important; font-size: clamp(26px, 6vw, 36px); letter-spacing: -.03em; }
${B} #login-page .modern-input, ${B} #login-page .btn { border-radius: 999px; }

/* ---------- Layar kecil: lebih lega dan mudah disentuh ---------- */
@media (max-width: 768px) {
  ${B} { font-size: 15px; }
  ${B} .card { border-radius: 18px; margin-bottom: 16px; }
  ${B} .greeting { border-radius: 24px; }
  ${B} .modal-content, ${B} #preview-modal > div, ${B} #admin-settings-modal > div, ${B} .fd-modal { border-radius: 22px; }
}
@media (prefers-reduced-motion: reduce) {
  ${B}, ${B} *, ${B} *::before, ${B} *::after { transition: none !important; animation: none !important; scroll-behavior: auto !important; }
}
`;
    d.head.appendChild(css);
    d.body.classList.add('a9r');
})();

// ==========================================================================
// BAGIAN 35 - VERSI 4.0.0: MENU LATIHAN BERUPA KOTAK TERPISAH, "CBT" (BUKAN "SIMULASI CBT"),
//             BONEKA YANG BISA DIGERAKKAN + EASTER EGG
//   - Latihan: halaman pilihan berisi kotak terpisah (CBT, Soal Latihan, Progres, Game, Kelola Soal untuk admin).
//   - Boneka teman belajar: langsung ada di pojok layar, menyapa, dan bisa diseret atau dilempar.
//     Kejutan kecil gampang ditemukan: ketuk boneka 3 kali cepat (hati), 7 kali (jubah Dokter Super),
//     atau ketuk sapaan di Beranda 3 kali. Bisa disembunyikan, tombol kecil di pojok memanggilnya lagi.
//   - Hemat tenaga: tidak ada animasi yang berjalan terus. Gerak hanya aktif saat boneka sedang bergerak.
// ==========================================================================
(function () {
    'use strict';
    if (typeof document === 'undefined' || !document.body || !document.head) return;
    const d = document, $ = id => d.getElementById(id);
    const esc = x => String(x == null ? '' : x).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
    const LS = {
        get(k) { try { return localStorage.getItem(k); } catch (e) { return null; } },
        set(k, v) { try { localStorage.setItem(k, v); } catch (e) { } }
    };
    const isAdm = () => { try { return typeof isAdmin === 'function' && isAdmin(); } catch (e) { return false; } };
    const loggedIn = () => { try { return typeof currentUser !== 'undefined' && !!currentUser; } catch (e) { return false; } };

    // ======================================================================
    // A) LATIHAN: KOTAK TERPISAH
    // ======================================================================
    function ensureHub() {
        let h = $('tab-latihan'); if (h) return h;
        const soal = $('tab-soal'); if (!soal || !soal.parentNode) return null;
        h = d.createElement('div'); h.id = 'tab-latihan'; h.className = 'tab-content'; h.style.display = 'none';
        h.addEventListener('click', e => {
            const b = e.target.closest('[data-go]');
            if (b && typeof window.switchTab === 'function') window.switchTab(b.dataset.go, null);
        });
        soal.parentNode.insertBefore(h, soal);
        return h;
    }
    function paintHub() {
        const h = ensureHub(); if (!h) return;
        const adm = isAdm();
        const T = [
            { go: 'cbt', ico: '\ud83d\udda5\ufe0f', cls: 'lh-cbt', t: 'CBT', dsc: 'Simulasi ujian model CBT, satu soal per halaman. Kamu memilih kategori dan jumlah soalnya.', tag: 'Ada mode ujian berwaktu' },
            { go: 'soal', ico: '\u270d\ufe0f', cls: '', t: 'Soal Latihan', dsc: 'Latihan per mata kuliah dan paket soal. Pilih paket, atur jumlah soal, lalu kerjakan.', tag: 'Per paket' },
            adm ? { go: 'progres-admin', ico: '\ud83d\udcc8', cls: '', t: 'Progres Mahasiswa', dsc: 'Lihat nilai dan riwayat pengerjaan semua mahasiswa.', tag: 'Admin' }
                : { go: 'progres', ico: '\ud83d\udcc8', cls: '', t: 'Progres Saya', dsc: 'Lihat nilai dan riwayat pengerjaan CBT dan Soal Latihan milikmu.', tag: 'Nilai tersimpan' },
            { go: 'game', ico: '\ud83c\udfae', cls: '', t: 'Game Santai', dsc: 'Memory medis, ular, dan 2048 untuk rehat sebentar.', tag: 'Istirahat' }
        ];
        if (adm) T.push({ go: 'kelola-soal', ico: '\ud83d\udee0\ufe0f', cls: '', t: 'Kelola Soal', dsc: 'Tambah, ubah, dan atur soal latihan serta soal CBT.', tag: 'Admin' });
        h.innerHTML = '<div class="lh-head"><h2>Latihan</h2><p>Pilih salah satu kotak di bawah.</p></div><div class="lh-grid">'
            + T.map(x => '<button type="button" class="lh-tile ' + x.cls + '" data-go="' + x.go + '"><span class="lh-ic" aria-hidden="true">' + x.ico + '</span><b>' + esc(x.t) + '</b><span class="lh-d">' + esc(x.dsc) + '</span><em class="lh-tag">' + esc(x.tag) + '</em></button>').join('')
            + '</div>';
    }
    // judul lama "Simulasi CBT" di halaman CBT ikut menjadi "CBT"
    function fixCbtTitle() {
        try {
            d.querySelectorAll('#tab-cbt h1, #tab-cbt h2, #tab-cbt h3, #tab-cbt .card-title').forEach(h => {
                if (/Simulasi CBT/.test(h.textContent)) h.innerHTML = h.innerHTML.replace(/Simulasi CBT/g, 'CBT');
            });
        } catch (e) { }
    }
    const prevSw = window.switchTab;
    window.switchTab = function (t) {
        if (t === 'latihan') { try { paintHub(); } catch (e) { console.error(e); } }
        const r = typeof prevSw === 'function' ? prevSw.apply(this, arguments) : undefined;
        if (t === 'cbt') { fixCbtTitle(); setTimeout(fixCbtTitle, 120); }
        return r;
    };
    if (d.readyState === 'loading') d.addEventListener('DOMContentLoaded', ensureHub); else ensureHub();

    // ======================================================================
    // B) BONEKA
    // ======================================================================
    const TOY = 'a9_toy', CH = 'a9_toy_c', POS = 'a9_toy_pos', SUP = 'a9_toy_super';
    const TW = 76, TH = 84;
    const REDUCED = (() => { try { return window.matchMedia('(prefers-reduced-motion: reduce)').matches; } catch (e) { return false; } })();
    const SAY = [
        'Minum air dulu. Otak juga butuh cairan.',
        'Belajar 25 menit, istirahat 5 menit. Coba Pomodoro di Alat Belajar.',
        'Hipotalamus adalah pusat pengatur suhu tubuh.',
        'Denyut nadi istirahat orang dewasa sekitar 60 sampai 100 kali per menit.',
        'Satu blok selesai, satu langkah lebih dekat ke jas putih.',
        'Jangan hafal sendirian. Jelaskan ke teman, itu cara belajar yang kuat.',
        'Sudah kerjakan Soal Latihan hari ini?',
        'Tidur cukup membantu ingatan lebih awet.',
        'Salah di latihan itu bagus. Lebih baik salah sekarang daripada saat ujian.',
        'Aku bisa dilempar. Coba seret lalu lepas!',
        'Ketuk aku beberapa kali, ada kejutan kecil.'
    ];
    const CTX = {
        home: 'Halo! Cek jadwal dan tugasmu hari ini ya.', jadwal: 'Jadwal hari ini sudah kamu cek?', tugas: 'Cicil tugas sedikit demi sedikit, pasti beres.', materi: 'Baca materi pelan-pelan, tidak perlu buru-buru.',
        latihan: 'Mau CBT atau Soal Latihan? Dua-duanya bagus untuk berlatih.', cbt: 'Tenang dan teliti. Kamu pasti bisa.', soal: 'Salah itu bagian dari belajar. Semangat!', progres: 'Lihat perkembanganmu, pelan-pelan naik kok.', game: 'Rehat sebentar boleh. Jangan lama-lama ya.'
    };
    const FUR = '#b9824f', FUR2 = '#e9c9a0';
    const CAPE = '<path class="tz-cape" d="M22 56 Q50 70 78 56 L100 106 Q50 120 0 106Z" fill="#e5484d"/>';
    const SVG = {
        bear: '<svg viewBox="0 0 100 112" width="' + TW + '" height="' + TH + '" aria-hidden="true">' + CAPE
            + '<ellipse cx="38" cy="102" rx="10" ry="6" fill="' + FUR + '"/><ellipse cx="62" cy="102" rx="10" ry="6" fill="' + FUR + '"/>'
            + '<ellipse cx="50" cy="82" rx="22" ry="22" fill="#fff"/>'
            + '<ellipse cx="26" cy="80" rx="8" ry="11" fill="' + FUR + '" transform="rotate(20 26 80)"/><ellipse cx="74" cy="80" rx="8" ry="11" fill="' + FUR + '" transform="rotate(-20 74 80)"/>'
            + '<path d="M38 66 Q50 82 62 66" stroke="#3f78ff" stroke-width="3" fill="none" stroke-linecap="round"/><circle cx="50" cy="83" r="4" fill="#3f78ff"/>'
            + '<circle cx="26" cy="22" r="11" fill="' + FUR + '"/><circle cx="26" cy="22" r="6" fill="' + FUR2 + '"/><circle cx="74" cy="22" r="11" fill="' + FUR + '"/><circle cx="74" cy="22" r="6" fill="' + FUR2 + '"/>'
            + '<circle cx="50" cy="42" r="28" fill="' + FUR + '"/><ellipse cx="50" cy="52" rx="13" ry="10" fill="' + FUR2 + '"/>'
            + '<ellipse cx="50" cy="48" rx="4.5" ry="3.2" fill="#3a2414"/><path d="M50 51 v4 M44 56 q6 4 12 0" stroke="#3a2414" stroke-width="2" fill="none" stroke-linecap="round"/>'
            + '<g class="tz-eyes"><circle class="tz-eye" cx="39" cy="38" r="3.4" fill="#2a1a0e"/><circle class="tz-eye" cx="61" cy="38" r="3.4" fill="#2a1a0e"/></g></svg>',
        robot: '<svg viewBox="0 0 100 112" width="' + TW + '" height="' + TH + '" aria-hidden="true">' + CAPE
            + '<rect x="34" y="98" width="12" height="9" rx="4" fill="#8b92a0"/><rect x="54" y="98" width="12" height="9" rx="4" fill="#8b92a0"/>'
            + '<rect x="14" y="70" width="12" height="22" rx="6" fill="#cfd5df"/><rect x="74" y="70" width="12" height="22" rx="6" fill="#cfd5df"/>'
            + '<rect x="30" y="68" width="40" height="32" rx="10" fill="#e6eaf0"/><rect x="43" y="76" width="14" height="14" rx="4" fill="#3f78ff"/><path d="M50 79v8M46 83h8" stroke="#fff" stroke-width="2.2" stroke-linecap="round"/>'
            + '<line x1="50" y1="8" x2="50" y2="20" stroke="#8b92a0" stroke-width="3"/><circle cx="50" cy="8" r="5" fill="#3f78ff"/>'
            + '<rect x="22" y="20" width="56" height="46" rx="14" fill="#cfd5df"/><rect x="28" y="27" width="44" height="32" rx="10" fill="#10131a"/>'
            + '<g class="tz-eyes"><rect class="tz-eye" x="36" y="35" width="8" height="11" rx="3" fill="#5ee0ff"/><rect class="tz-eye" x="56" y="35" width="8" height="11" rx="3" fill="#5ee0ff"/></g>'
            + '<path d="M42 52 q8 5 16 0" stroke="#5ee0ff" stroke-width="2.4" fill="none" stroke-linecap="round"/></svg>'
    };
    const char = () => (LS.get(CH) === 'robot' ? 'robot' : 'bear');

    let el = null, bub = null, raf = 0, last = 0, drag = null, taps = 0, bubT = 0, eyeRaf = 0;
    const st = { x: 0, y: 0, vx: 0, vy: 0 };
    const vw = () => window.innerWidth, vh = () => window.innerHeight;
    const floorY = () => vh() - TH - (vw() <= 768 ? 78 : 12);
    const clampX = x => Math.max(4, Math.min(vw() - TW - 4, x));
    const place = () => { if (el) el.style.transform = 'translate3d(' + Math.round(st.x) + 'px,' + Math.round(st.y) + 'px,0)'; };
    const savePos = () => LS.set(POS, JSON.stringify({ x: Math.round(st.x), y: Math.round(st.y) }));

    function loop(t) {
        raf = 0; if (!el || drag) return;
        const dt = Math.min(2.2, (t - last) / 16.67 || 1); last = t;
        st.vy += 0.8 * dt; st.x += st.vx * dt; st.y += st.vy * dt; st.vx *= Math.pow(0.992, dt);
        const fl = floorY(), mx = vw() - TW - 4;
        if (st.x < 4) { st.x = 4; st.vx = Math.abs(st.vx) * 0.6; }
        if (st.x > mx) { st.x = mx; st.vx = -Math.abs(st.vx) * 0.6; }
        if (st.y < 4) { st.y = 4; st.vy = Math.abs(st.vy) * 0.5; }
        if (st.y >= fl) { st.y = fl; if (Math.abs(st.vy) > 2.2) st.vy = -st.vy * 0.5; else st.vy = 0; st.vx *= Math.pow(0.88, dt); }
        place();
        if (st.y >= fl - 0.5 && st.vy === 0 && Math.abs(st.vx) < 0.15) { st.vx = 0; el.classList.remove('moving'); savePos(); return; }
        el.classList.add('moving');
        raf = requestAnimationFrame(loop);
    }
    function kick() { if (!raf && el) { last = performance.now(); raf = requestAnimationFrame(loop); } }

    function hideBub() { clearTimeout(bubT); if (bub) bub.classList.remove('on'); }
    function say(text, quiet) {
        if (!el || !bub || el.style.display === 'none') return;
        bub.className = 'tz-bub on ' + (st.y < 140 ? 'below ' : '') + (st.x > vw() / 2 ? 'r' : 'l');
        bub.innerHTML = '<p>' + esc(text) + '</p>' + (quiet ? '' : '<div class="tz-row"><button type="button" class="tz-b" data-a="swap">Ganti teman</button><button type="button" class="tz-b" data-a="hide">Sembunyikan</button></div>');
        clearTimeout(bubT); bubT = setTimeout(hideBub, quiet ? 4500 : 7000);
    }
    function hearts() {
        if (!el || REDUCED) return;
        for (let i = 0; i < 5; i++) {
            const h = d.createElement('span'); h.className = 'tz-heart'; h.textContent = '\u2665';
            h.style.left = (14 + Math.random() * (TW - 28)) + 'px'; el.appendChild(h);
            const an = h.animate([{ transform: 'translateY(0) scale(.6)', opacity: 1 }, { transform: 'translateY(' + (-46 - Math.random() * 30) + 'px) scale(1.1)', opacity: 0 }], { duration: 900 + i * 90, easing: 'ease-out' });
            an.onfinish = () => h.remove();
        }
    }
    const tapTimes = [];
    function tap() {
        taps++;
        const now = Date.now(); tapTimes.push(now); while (tapTimes.length && now - tapTimes[0] > 1300) tapTimes.shift();
        st.vy = -7; st.vx = 0; kick();   // lompatan kecil supaya ketukan beruntun tetap kena
        if (taps % 7 === 0) {
            const on = !el.classList.contains('super'); el.classList.toggle('super', on); LS.set(SUP, on ? '1' : '0');
            say(on ? 'Mode Dokter Super aktif. Jubah merah terpasang!' : 'Jubahnya kulepas dulu ya.', true); hearts(); return;
        }
        if (tapTimes.length >= 3) { tapTimes.length = 0; hearts(); say('Hehe, makasih sudah ditemani. Semangat belajarnya!', true); return; }
        say(SAY[Math.floor(Math.random() * SAY.length)]);
    }
    function render() { if (!el) return; el.querySelector('.tz-body').innerHTML = SVG[char()]; el.classList.toggle('super', LS.get(SUP) === '1'); }

    function mount() {
        if (el) return;
        el = d.createElement('div'); el.id = 'a9-toy'; el.setAttribute('role', 'button'); el.tabIndex = 0; el.setAttribute('aria-label', 'Boneka. Ketuk untuk bermain, seret untuk memindahkan.');
        el.innerHTML = '<div class="tz-body"></div><div class="tz-bub"></div>';
        bub = el.querySelector('.tz-bub');
        let p = null; try { p = JSON.parse(LS.get(POS)); } catch (e) { }
        st.x = clampX(p && isFinite(p.x) ? p.x : vw() - TW - 14);
        st.y = p && isFinite(p.y) ? Math.max(4, Math.min(floorY(), p.y)) : 0;   // mulai dari atas lalu jatuh ke lantai
        d.body.appendChild(el); render(); place(); kick();

        el.addEventListener('pointerdown', e => {
            if (e.target.closest('.tz-bub')) return;
            e.preventDefault();
            try { el.setPointerCapture(e.pointerId); } catch (x) { }
            if (raf) { cancelAnimationFrame(raf); raf = 0; }
            drag = { id: e.pointerId, sx: e.clientX, sy: e.clientY, ox: st.x, oy: st.y, moved: false, pts: [{ x: e.clientX, y: e.clientY, t: performance.now() }] };
            el.classList.add('drag'); el.classList.remove('moving');
        });
        el.addEventListener('pointermove', e => {
            if (!drag || e.pointerId !== drag.id) return;
            const dx = e.clientX - drag.sx, dy = e.clientY - drag.sy;
            if (!drag.moved && Math.abs(dx) + Math.abs(dy) > 6) { drag.moved = true; hideBub(); }
            if (!drag.moved) return;
            st.x = clampX(drag.ox + dx); st.y = Math.max(4, Math.min(vh() - TH - 4, drag.oy + dy)); st.vx = st.vy = 0; place();
            drag.pts.push({ x: e.clientX, y: e.clientY, t: performance.now() }); if (drag.pts.length > 6) drag.pts.shift();
        });
        const end = e => {
            if (!drag || e.pointerId !== drag.id) return;
            const g = drag; drag = null; el.classList.remove('drag');
            try { el.releasePointerCapture(e.pointerId); } catch (x) { }
            if (!g.moved) { if (e.type === 'pointerup') tap(); return; }
            const a = g.pts[0], b = g.pts[g.pts.length - 1], dt = Math.max(16, b.t - a.t);
            const cl = v => Math.max(-38, Math.min(38, v));
            st.vx = cl((b.x - a.x) / dt * 16.67); st.vy = cl((b.y - a.y) / dt * 16.67); kick();
        };
        el.addEventListener('pointerup', end); el.addEventListener('pointercancel', end);
        el.addEventListener('keydown', e => { if (e.target === el && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); tap(); } });
        bub.addEventListener('click', e => {
            const b = e.target.closest('[data-a]'); if (!b) return;
            if (b.dataset.a === 'swap') { LS.set(CH, char() === 'bear' ? 'robot' : 'bear'); render(); say(char() === 'bear' ? 'Halo! Aku beruang dokter.' : 'Bip bip. Aku robot mungil.'); }
            else { LS.set(TOY, '2'); hideBub(); el.style.display = 'none'; sync(); }
        });
    }
    function show() { if (!el) mount(); if (el) { el.style.display = ''; place(); kick(); } }

    // boneka tampil bawaan (selama sudah masuk dan tidak sedang CBT). Bila disembunyikan, tombol kecil memanggilnya lagi.
    let back = null;
    function ensureBack() {
        if (back) return back;
        back = d.createElement('button'); back.type = 'button'; back.id = 'a9-toy-back'; back.setAttribute('aria-label', 'Panggil boneka teman belajar'); back.textContent = '\ud83e\uddf8';
        back.addEventListener('click', () => { LS.set(TOY, '1'); sync(); setTimeout(() => say('Aku kembali! Ada yang bisa kutemani?', true), 200); });
        d.body.appendChild(back); return back;
    }
    const mayShow = () => loggedIn() && !d.body.classList.contains('cbt-locked');
    function sync() {
        if (d.hidden) return;
        const ok = mayShow(), hid = LS.get(TOY) === '2';
        if (ok && !hid) {
            const first = !el;
            if (first) mount(); else if (el.style.display === 'none') show();
            if (first) { let seen = null; try { seen = sessionStorage.getItem('a9_toy_hi'); } catch (e) { } if (!seen) { try { sessionStorage.setItem('a9_toy_hi', '1'); } catch (e) { } const nm = String((currentUser && currentUser.name) || '').trim().split(/\s+/)[0]; setTimeout(() => say('Halo' + (nm ? ', ' + nm : '') + '! Aku temani belajar ya.', true), 1500); } }
        } else if (el) { el.style.display = 'none'; hideBub(); }
        ensureBack().style.display = (ok && hid) ? 'block' : 'none';
    }
    setInterval(sync, 2500);
    d.addEventListener('visibilitychange', sync);
    window.addEventListener('resize', () => { if (!el) return; st.x = clampX(st.x); st.y = Math.min(st.y, floorY()); place(); kick(); }, { passive: true });
    // mata mengikuti kursor (hanya mouse)
    d.addEventListener('pointermove', e => {
        if (!el || e.pointerType !== 'mouse' || eyeRaf || drag || el.style.display === 'none') return;
        eyeRaf = requestAnimationFrame(() => {
            eyeRaf = 0; if (!el) return;
            const cx = st.x + TW / 2, cy = st.y + TH * 0.4, dx = e.clientX - cx, dy = e.clientY - cy, m = Math.hypot(dx, dy) || 1, k = Math.min(3, m / 40);
            el.style.setProperty('--ex', (dx / m * k).toFixed(1) + 'px'); el.style.setProperty('--ey', (dy / m * k).toFixed(1) + 'px');
        });
    }, { passive: true });

    // ---------- Kejutan kecil ----------
    const hits = { g: [] };
    const multi = (arr, n, ms) => { const t = Date.now(); arr.push(t); while (arr.length && t - arr[0] > ms) arr.shift(); if (arr.length >= n) { arr.length = 0; return true; } return false; };
    d.addEventListener('click', e => {
        const t = e.target; if (!t || !t.closest || !el || el.style.display === 'none') return;
        if (t.closest('.greeting') && multi(hits.g, 3, 2500)) {
            st.vy = -9; kick(); hearts();
            const nm = String((currentUser && currentUser.name) || '').trim().split(/\s+/)[0];
            say('Hai' + (nm ? ' ' + nm : '') + '! Kamu menyapaku lewat kartu sapaan. Pintar!', true);
        }
    });
    const KON = ['arrowup', 'arrowup', 'arrowdown', 'arrowdown', 'arrowleft', 'arrowright', 'arrowleft', 'arrowright', 'b', 'a'];
    let ki = 0, typed = '';
    d.addEventListener('keydown', e => {
        const tg = e.target, tag = tg && tg.tagName;
        if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || (tg && tg.isContentEditable)) { ki = 0; typed = ''; return; }
        const k = String(e.key || '').toLowerCase();
        ki = (k === KON[ki]) ? ki + 1 : (k === KON[0] ? 1 : 0);
        if (ki === KON.length) { ki = 0; if (el && el.style.display !== 'none') { el.classList.add('super'); LS.set(SUP, '1'); hearts(); say('Kode rahasia! Jubah Dokter Super untukmu.', true); } }
        if (k.length === 1) {
            typed = (typed + k).slice(-4);
            if (typed === 'koas' && el && el.style.display !== 'none') { el.classList.add('spin'); setTimeout(() => el && el.classList.remove('spin'), 900); say('Semangat koas! Tinggal sedikit lagi.', true); typed = ''; }
        }
    });
    // celetuk singkat saat pindah menu (jarang, tidak mengganggu)
    let lastCtx = 0;
    const prevSw2 = window.switchTab;
    window.switchTab = function (t) {
        const r = typeof prevSw2 === 'function' ? prevSw2.apply(this, arguments) : undefined;
        try { const m = CTX[t]; if (m && el && el.style.display !== 'none' && Date.now() - lastCtx > 90000 && !drag) { lastCtx = Date.now(); setTimeout(() => say(m, true), 500); } } catch (e) { }
        return r;
    };
    window.__a9Toy = { say: (t) => say(t, true) };

    // ======================================================================
    // C) GAYA KOTAK LATIHAN DAN BONEKA
    // ======================================================================
    if (!$('a9-b35')) {
        const B = 'html body.a9r';
        const css = d.createElement('style'); css.id = 'a9-b35';
        css.textContent = `
${B} .lh-head { margin: 4px 0 22px; }
${B} .lh-head h2 { font-size: clamp(28px, 5vw, 42px); font-weight: 750; letter-spacing: -.035em; margin: 0 0 6px; }
${B} .lh-head p { color: var(--text-muted); margin: 0; }
${B} .lh-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(260px, 1fr)); gap: 16px; }
${B} .lh-tile { display: flex; flex-direction: column; align-items: flex-start; gap: 10px; text-align: left; min-height: 188px; padding: 24px; background: var(--bg-card); border: 1px solid var(--border-color); border-radius: 24px; color: var(--text-main); font: inherit; cursor: pointer; box-shadow: none; transition: border-color .15s, background-color .15s; }
${B} .lh-tile:hover { border-color: var(--border-strong); }
${B} .lh-tile:active { background: var(--raise); }
${B} .lh-tile b { font-size: 21px; font-weight: 700; letter-spacing: -.02em; line-height: 1.2; }
${B} .lh-d { color: var(--text-muted); font-size: 14.5px; line-height: 1.5; }
${B} .lh-ic { width: 48px; height: 48px; display: grid; place-items: center; border-radius: 14px; background: var(--raise); font-size: 24px; line-height: 1; }
${B} .lh-tag { margin-top: auto; font-style: normal; font-size: 12.5px; font-weight: 600; padding: 3px 11px; border-radius: 999px; background: var(--raise); color: var(--text-muted); }
${B} .lh-cbt { background: var(--primary-light); border-color: var(--primary-bd); }
${B} .lh-cbt:hover { border-color: var(--primary); }
${B} .lh-cbt .lh-ic { background: var(--primary); }
${B} .lh-cbt .lh-tag { background: var(--primary); color: var(--on-primary); }
@media (max-width: 560px) {
  ${B} .lh-grid { grid-template-columns: 1fr; gap: 10px; }
  ${B} .lh-tile { display: grid; grid-template-columns: 44px 1fr; column-gap: 14px; row-gap: 4px; align-items: start; min-height: 0; padding: 16px; border-radius: 20px; }
  ${B} .lh-ic { grid-row: 1 / 4; width: 44px; height: 44px; font-size: 22px; }
  ${B} .lh-tile b { font-size: 18px; }
  ${B} .lh-d { font-size: 13.5px; }
  ${B} .lh-tag { margin-top: 6px; justify-self: start; }
}

#a9-toy { position: fixed; left: 0; top: 0; width: ${TW}px; height: ${TH}px; z-index: 920; cursor: grab; touch-action: none; user-select: none; -webkit-user-select: none; -webkit-tap-highlight-color: transparent; outline: none; will-change: transform; }
#a9-toy.drag { cursor: grabbing; }
#a9-toy:focus-visible .tz-body { outline: 2px solid var(--primary); outline-offset: 4px; border-radius: 16px; }
#a9-toy .tz-body { width: 100%; height: 100%; transform-origin: 50% 100%; animation: tzbob 2.6s ease-in-out infinite; }
#a9-toy.moving .tz-body, #a9-toy.drag .tz-body { animation: none; }
#a9-toy.drag .tz-body { transform: scale(1.06) rotate(-4deg); }
#a9-toy.spin .tz-body { animation: tzspin .9s ease-in-out 1; }
#a9-toy svg { display: block; overflow: visible; pointer-events: none; }
#a9-toy .tz-eyes { transform: translate(var(--ex, 0px), var(--ey, 0px)); }
#a9-toy .tz-eye { transform-box: fill-box; transform-origin: center; animation: tzblink 4.8s infinite; }
#a9-toy .tz-cape { display: none; }
#a9-toy.super .tz-cape { display: block; }
#a9-toy .tz-bub { display: none; position: absolute; width: 224px; padding: 12px 14px; background: var(--bg-card); color: var(--text-main); border: 1px solid var(--border-strong); border-radius: 16px; font-size: 13.5px; line-height: 1.45; cursor: default; box-shadow: 0 16px 40px -18px rgba(0,0,0,.55); bottom: calc(100% + 8px); }
#a9-toy .tz-bub.on { display: block; }
#a9-toy .tz-bub.below { bottom: auto; top: calc(100% + 8px); }
#a9-toy .tz-bub.l { left: 0; }
#a9-toy .tz-bub.r { right: 0; }
#a9-toy .tz-bub p { margin: 0 0 10px; max-width: none; }
#a9-toy .tz-row { display: flex; gap: 6px; flex-wrap: wrap; }
#a9-toy .tz-b { font: inherit; font-size: 12.5px; font-weight: 600; min-height: 32px; padding: 4px 12px; border-radius: 999px; border: 1px solid var(--control-bd); background: transparent; color: var(--text-main); cursor: pointer; }
#a9-toy .tz-b:hover { background: var(--raise); }
#a9-toy .tz-bub small { display: block; margin-top: 8px; color: var(--text-muted); font-size: 11.5px; }
#a9-toy .tz-heart { position: absolute; bottom: 52px; color: #e5484d; font-size: 16px; pointer-events: none; }
#a9-toy-back { position: fixed; left: 14px; bottom: 90px; z-index: 920; width: 44px; height: 44px; border-radius: 50%; border: 1px solid var(--border-strong); background: var(--bg-card); font-size: 22px; line-height: 1; cursor: pointer; display: none; }
@media (min-width: 769px) { #a9-toy-back { bottom: 18px; } }
body.cbt-locked #a9-toy, body.cbt-locked #a9-toy-back { display: none !important; }
@keyframes tzbob { 0%, 100% { transform: translateY(0); } 50% { transform: translateY(-3px); } }
@keyframes tzblink { 0%, 93%, 100% { transform: scaleY(1); } 96% { transform: scaleY(.1); } }
@keyframes tzspin { 0% { transform: rotate(0); } 60% { transform: rotate(360deg) scale(1.1); } 100% { transform: rotate(360deg); } }
@media (prefers-reduced-motion: reduce) { #a9-toy .tz-body, #a9-toy .tz-eye, #a9-toy.spin .tz-body { animation: none !important; } }
`;
        d.head.appendChild(css);
    }
})();

// ==========================================================================
// BAGIAN 36 - TEMA HOGWARTS (HARRY POTTER) VERSI RINGAN
//   Dua tema: "Hogwarts" (malam di kastil) dan "Perkamen" (versi terang). Dipilih lewat Pengaturan > Tampilan.
//   Isi: empat Rumah (Gryffindor, Slytherin, Ravenclaw, Hufflepuff) mengganti warna utama + Topi Seleksi (acak),
//   latar langit berbintang + bulan + siluet kastil (perkamen untuk versi terang), huruf judul Cinzel,
//   lambang A9 dan mantra harian di kartu sapaan, percikan bintang saat ketuk tombol (bisa dimatikan).
//   Dibuat ringan: semua latar statis (tanpa animasi terus-menerus), tanpa jejak tongkat dan lilin melayang.
//   Hanya aktif saat tema Hogwarts/Perkamen dipilih. Tidak menyentuh data, fungsi, atau susunan halaman.
// ==========================================================================
(function () {
    'use strict';
    if (typeof document === 'undefined' || !document.body || !document.head) return;
    const d = document, $ = id => d.getElementById(id), b = d.body;
    const LS = {
        get(k) { try { return localStorage.getItem(k); } catch (e) { return null; } },
        set(k, v) { try { localStorage.setItem(k, v); } catch (e) { } }
    };
    const REDUCED = (() => { try { return window.matchMedia('(prefers-reduced-motion: reduce)').matches; } catch (e) { return false; } })();
    const KEY_HOUSE = 'a9_house', KEY_FX = 'a9_hwfx';

    const HOUSES = {
        g: {
            n: 'Gryffindor', c1: '#8e1a14', c2: '#d3a625',
            L: { p: '#8e1a14', ph: '#741410', on: '#fff6e6', pl: '#f4ded3', pt: '#6f120e', pb: '#d9a99a', b1: '#a42a20', b2: '#7d140f', g1: '#4f0b09', g2: '#9b2118', ring: 'rgba(142,26,20,.28)' },
            D: { p: '#e9786c', ph: '#f08f84', on: '#260807', pl: 'rgba(233,120,108,.14)', pt: '#ff9d92', pb: 'rgba(233,120,108,.42)', b1: '#f08a7f', b2: '#d85d51', g1: '#46090a', g2: '#8a1f17', ring: 'rgba(233,120,108,.34)' }
        },
        s: {
            n: 'Slytherin', c1: '#1f5a3a', c2: '#b8c2c8',
            L: { p: '#1f5a3a', ph: '#184a2f', on: '#f2fff6', pl: '#d9eadf', pt: '#174229', pb: '#9fc7ae', b1: '#2c7a4e', b2: '#194d31', g1: '#0c2a1b', g2: '#2a6b47', ring: 'rgba(31,90,58,.28)' },
            D: { p: '#5fc58b', ph: '#7ad6a1', on: '#05200f', pl: 'rgba(95,197,139,.14)', pt: '#8fe0b0', pb: 'rgba(95,197,139,.42)', b1: '#7ad6a1', b2: '#4bb77a', g1: '#082418', g2: '#1f5a3a', ring: 'rgba(95,197,139,.34)' }
        },
        r: {
            n: 'Ravenclaw', c1: '#25437f', c2: '#a9793a',
            L: { p: '#25437f', ph: '#1d3668', on: '#f4f7ff', pl: '#dce4f5', pt: '#1c366b', pb: '#a5b6dd', b1: '#34569e', b2: '#1f3b75', g1: '#0d1c4a', g2: '#34569e', ring: 'rgba(37,67,127,.28)' },
            D: { p: '#7ea0ee', ph: '#9ab5f5', on: '#06122e', pl: 'rgba(126,160,238,.14)', pt: '#a6bef7', pb: 'rgba(126,160,238,.42)', b1: '#98b4f5', b2: '#6f93e6', g1: '#0a1740', g2: '#26468f', ring: 'rgba(126,160,238,.34)' }
        },
        h: {
            n: 'Hufflepuff', c1: '#8a6200', c2: '#2b2b2b',
            L: { p: '#8a6200', ph: '#6f4f00', on: '#fff9e8', pl: '#f6e8bd', pt: '#6a4b00', pb: '#dcc26f', b1: '#a97800', b2: '#7a5600', g1: '#5e4200', g2: '#b88b0f', ring: 'rgba(138,98,0,.28)' },
            D: { p: '#f0c64f', ph: '#f6d672', on: '#261b00', pl: 'rgba(240,198,79,.14)', pt: '#f7d97f', pb: 'rgba(240,198,79,.42)', b1: '#f6d672', b2: '#e8b92f', g1: '#473200', g2: '#a67c0a', ring: 'rgba(240,198,79,.34)' }
        }
    };

    const houseVars = o => '--primary:' + o.p + ';--primary-hover:' + o.ph + ';--on-primary:' + o.on + ';--primary-light:' + o.pl + ';--primary-text:' + o.pt
        + ';--primary-bd:' + o.pb + ';--hp-b1:' + o.b1 + ';--hp-b2:' + o.b2 + ';--hp-g1:' + o.g1 + ';--hp-g2:' + o.g2 + ';--ring:' + o.ring + ';--shadow-glow:0 0 0 3px ' + o.ring + ';';

    const mk = seed => { let s = seed; return () => { s |= 0; s = s + 0x6D2B79F5 | 0; let t = Math.imul(s ^ s >>> 15, 1 | s); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; };
    function stars(n, seed, maxVh) {
        const rnd = mk(seed), a = [];
        for (let i = 0; i < n; i++) a.push((rnd() * 100).toFixed(1) + 'vw ' + (rnd() * maxVh).toFixed(1) + 'vh 0 0 rgba(255,246,214,' + (0.45 + rnd() * 0.55).toFixed(2) + ')');
        return a.join(',');
    }
    function castleSvg(dark) {
        const rnd = mk(7), W = 1440, H = 320, G = 34;
        let p = '<rect x="0" y="' + (H - G) + '" width="' + W + '" height="' + G + '"/>', win = '', x = 40;
        while (x < W - 70) {
            const w = 34 + Math.floor(rnd() * 56), h = 70 + Math.floor(rnd() * 170), y = H - G - h, roof = rnd() < 0.62;
            p += '<rect x="' + x + '" y="' + y + '" width="' + w + '" height="' + (h + 2) + '"/>';
            if (roof) {
                const rh = 44 + Math.floor(rnd() * 70);
                p += '<polygon points="' + (x - 5) + ',' + y + ' ' + (x + w / 2) + ',' + (y - rh) + ' ' + (x + w + 5) + ',' + y + '"/>';
                if (rnd() < 0.5) p += '<rect x="' + (x + w / 2 - 1) + '" y="' + (y - rh - 16) + '" width="2" height="18"/>';
            } else {
                const n = Math.max(2, Math.floor(w / 12));
                for (let i = 0; i < n; i++) p += '<rect x="' + (x + i * (w / n) + 1).toFixed(1) + '" y="' + (y - 7) + '" width="' + (w / n - 3).toFixed(1) + '" height="8"/>';
            }
            if (dark) {
                const nw = 1 + Math.floor(rnd() * 3);
                for (let i = 0; i < nw; i++) {
                    const wx = x + 8 + rnd() * Math.max(2, w - 18), wy = y + 14 + rnd() * Math.max(2, h - 40);
                    if (rnd() < 0.6) win += '<rect x="' + wx.toFixed(0) + '" y="' + wy.toFixed(0) + '" width="4" height="7" rx="1.5"/>';
                }
            }
            x += w - (rnd() < 0.35 ? 10 : 0) + Math.floor(rnd() * 14) - 2;
        }
        return '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ' + W + ' ' + H + '"><g fill="' + (dark ? '#060914' : '#4a3720') + '" fill-opacity="' + (dark ? 1 : 0.2) + '">' + p + '</g>'
            + (dark ? '<g fill="#ffd36a" fill-opacity=".85">' + win + '</g>' : '') + '</svg>';
    }
    const svgUrl = svg => 'url("data:image/svg+xml,' + encodeURIComponent(svg) + '")';

    const SPELLS = [
        ['Lumos', 'terangi materi yang belum kamu pahami.'], ['Accio', 'panggil catatan dan checklist yang kamu perlukan.'],
        ['Alohomora', 'buka bab berikutnya hari ini.'], ['Revelio', 'temukan bagian yang masih samar.'],
        ['Wingardium Leviosa', 'angkat semangatmu, satu soal setiap kali.'], ['Nox', 'istirahat yang cukup juga bagian dari belajar.'],
        ['Expecto Patronum', 'usir cemas ujian dengan latihan rutin.']
    ];

    const CREST = '<svg class="hp-crest" viewBox="0 0 64 72" aria-hidden="true"><path d="M32 2 L60 10 V34 C60 52 48 64 32 70 C16 64 4 52 4 34 V10 Z" style="fill:var(--hp-b2);stroke:var(--hp-gold);stroke-width:2.5"/>'
        + '<path d="M32 8 L54 14 V34 C54 48 45 58 32 63 C19 58 10 48 10 34 V14 Z" style="fill:none;stroke:var(--hp-gold);stroke-opacity:.55"/>'
        + '<text x="32" y="44" text-anchor="middle" style="font-family:Cinzel,Georgia,serif;font-weight:700;font-size:22px;fill:var(--hp-gold)">A9</text></svg>';


    const active = () => b.classList.contains('th-hogwarts') || b.classList.contains('th-perkamen');
    const house = () => { const h = LS.get(KEY_HOUSE); return HOUSES[h] ? h : null; };
    const fxOn = () => LS.get(KEY_FX) !== 'off' && !REDUCED && !b.classList.contains('cbt-locked');

    // ---------- CSS ----------
    const P = 'html body.a9r.a9hw', PD = P + '.theme-dark', PL = P + ':not(.theme-dark)';
    const out = [];
    out.push(PD + '{--bg-base:#0a0d1f;--bg-card:#10152c;--raise:#192040;--text-main:#f1ead6;--text-muted:#aaa8a0;--border-color:rgba(217,178,76,.2);--border-strong:rgba(217,178,76,.4);--control-bd:rgba(217,178,76,.45);--input-bg:#0b1024;--hp-gold:#d9b24c;}');
    out.push(PL + '{--bg-base:#eadcb8;--bg-card:#f6ecd0;--raise:#ecdcb2;--text-main:#2b1f12;--text-muted:#695739;--border-color:rgba(110,78,28,.28);--border-strong:rgba(110,78,28,.5);--control-bd:rgba(110,78,28,.55);--input-bg:#f1e5c3;--hp-gold:#8a6414;}');
    Object.keys(HOUSES).forEach(k => {
        out.push(PD + '.hp-' + k + '{' + houseVars(HOUSES[k].D) + '}');
        out.push(PL + '.hp-' + k + '{' + houseVars(HOUSES[k].L) + '}');
    });
    const HEADF = "'Cinzel','Cormorant Garamond',Georgia,'Times New Roman',serif";
    out.push(P + ' h1,' + P + ' h2,' + P + ' h3,' + P + ' .card-title,' + P + ' .lh-head h2,' + P + ' .lh-tile b{font-family:' + HEADF + ';font-weight:700;letter-spacing:0}');
    out.push(P + ' .btn-primary{border:1px solid var(--hp-gold)}');
    out.push(P + ' .btn-outline{border-color:var(--hp-gold);border-color:color-mix(in srgb,var(--hp-gold) 55%,transparent)}');
    out.push(P + ' .card,' + P + ' .greeting,' + P + ' .lh-tile,' + P + ' .modal-content{border-color:var(--border-color)}');
    out.push(P + ' .nav-pill.active,' + P + ' .sn-chip.active{background:var(--primary-light);color:var(--primary-text)}');
    out.push(P + ' .greeting{padding-right:clamp(26px,12vw,120px)}');
    out.push('.hp-crest,.hp-spell,.hp-tag{display:none}');
    out.push(P + ' .hp-crest{display:block;position:absolute;right:clamp(16px,4vw,40px);top:clamp(16px,3vw,28px);width:clamp(40px,7vw,64px);height:auto}');
    out.push(P + ' .hp-spell{display:block;margin-top:14px;font-size:14px;color:var(--text-muted)}');
    out.push(P + ' .hp-spell b{font-family:' + HEADF + ';color:var(--hp-gold);font-weight:700}');
    out.push(P + ' .hp-tag{display:block;text-align:center;color:var(--text-muted);font-size:14px;margin:6px 0 14px}');
    out.push(P + ' #login-page .hp-crest{position:static;margin:0 auto 6px;width:56px}');
    // latar statis
    out.push('#hw-bg{display:none;position:fixed;left:0;top:0;right:0;bottom:0;z-index:-1;pointer-events:none;overflow:hidden}');
    out.push(P + ' #hw-bg{display:block}');
    out.push(PD + ' #hw-bg{background:linear-gradient(180deg,#070a1a 0%,#121838 62%,#251c3d 100%)}');
    out.push(PL + ' #hw-bg{background:radial-gradient(120% 90% at 50% 0%,#f3e7c6 0%,#e6d5a8 68%,#d8c18a 100%)}');
    out.push('#hw-bg .hw-st{position:absolute;left:0;top:0;width:2px;height:2px;border-radius:50%}');
    out.push('#hw-bg .hw-moon{position:absolute;right:8vw;top:9vh;width:clamp(44px,7vw,84px);aspect-ratio:1;border-radius:50%;background:radial-gradient(circle at 35% 35%,#fffbe8,#e9e1bd 60%,#cfc79e);box-shadow:0 0 40px rgba(255,246,214,.3)}');
    out.push(PL + ' #hw-bg .hw-st,' + PL + ' #hw-bg .hw-moon{display:none}');
    out.push('#hw-bg .hw-castle{position:absolute;left:0;right:0;bottom:0;height:clamp(120px,26vh,260px);background-position:center bottom;background-size:auto 100%;background-repeat:repeat-x}');
    out.push(PD + ' #hw-bg .hw-castle{background-image:' + svgUrl(castleSvg(true)) + '}');
    out.push(PL + ' #hw-bg .hw-castle{background-image:' + svgUrl(castleSvg(false)) + '}');
    out.push('.hw-sp{position:fixed;z-index:9999;pointer-events:none;color:var(--hp-gold,#d9b24c);font-size:14px;line-height:1}');
    // panel Rumah di Pengaturan
    out.push('.a9s-hw{margin-top:12px;padding-top:12px;border-top:1px solid var(--border-color)}');
    out.push('.a9s-hw[hidden]{display:none}');
    out.push('.a9s-hw h5{margin:0 0 8px;font-size:14px}');
    out.push('.a9s-hw .hwr{display:flex;flex-wrap:wrap;gap:8px;margin-bottom:10px}');
    out.push('.a9s-hw .hwr button{display:inline-flex;align-items:center;gap:8px;min-height:40px;padding:6px 14px;border-radius:999px;border:1px solid var(--control-bd);background:transparent;color:var(--text-main);font:inherit;font-size:14px;font-weight:600;cursor:pointer}');
    out.push('.a9s-hw .hwr button.on{border-color:var(--primary);background:var(--primary-light)}');
    out.push('.a9s-hw .hwr i{width:12px;height:12px;border-radius:50%;display:inline-block}');
    out.push('.a9s-hw label{display:flex;gap:8px;align-items:center;font-size:14px;margin-top:10px;color:var(--text-muted)}');
    const css = d.createElement('style'); css.id = 'a9-hogw'; css.textContent = out.join('\n'); d.head.appendChild(css);

    // ---------- Latar + huruf + hiasan ----------
    let bg = null;
    function ensureBg() {
        if (bg || !b) return;
        bg = d.createElement('div'); bg.id = 'hw-bg'; bg.setAttribute('aria-hidden', 'true');
        bg.innerHTML = '<div class="hw-st"></div><div class="hw-moon"></div><div class="hw-castle"></div>';
        bg.querySelector('.hw-st').style.boxShadow = stars(80, 11, 72);
        b.insertBefore(bg, b.firstChild);
    }
    function ensureFont() {
        if ($('a9-font-hw')) return;
        const f = d.createElement('link'); f.id = 'a9-font-hw'; f.rel = 'stylesheet';
        f.href = 'https://fonts.googleapis.com/css2?family=Cinzel:wght@500..800&display=swap';
        d.head.appendChild(f);
    }
    function decorate() {
        const sp = SPELLS[Math.floor(Date.now() / 864e5) % SPELLS.length];
        d.querySelectorAll('.greeting').forEach(g => {
            if (!g.querySelector('.hp-spell')) {
                const s = d.createElement('div'); s.className = 'hp-spell'; s.innerHTML = '\u2726 <b>' + sp[0] + '</b> \u2014 ' + sp[1]; g.appendChild(s);
            }
            if (!g.querySelector('.hp-crest')) { const w = d.createElement('div'); w.innerHTML = CREST; g.appendChild(w.firstChild); }
        });
        const lp = $('login-page');
        if (lp && !lp.querySelector('.hp-crest')) {
            const card = lp.querySelector('.card,.login-card,.login-box,.login-container');
            if (card) {
                const w = d.createElement('div'); w.innerHTML = CREST + '<div class="hp-tag">Selamat datang di Aula Besar Portal A9</div>';
                while (w.lastChild) card.insertBefore(w.lastChild, card.firstChild);
            }
        }
    }
    function pickHat(announce) {
        const keys = Object.keys(HOUSES), k = keys[Math.floor(Math.random() * keys.length)];
        LS.set(KEY_HOUSE, k); sync(true);
        if (announce && window.__a9Toy) window.__a9Toy.say('Topi Seleksi berseru: ' + HOUSES[k].n + '!');
        return k;
    }
    let sig = '';
    function sync(force) {
        const on = active();
        if (on && !house()) { pickHat(true); return; }
        const h = house(), s = (on ? '1' : '0') + (h || '');
        if (s === sig && !force) return; sig = s;
        b.classList.toggle('a9hw', on);
        Object.keys(HOUSES).forEach(k => b.classList.toggle('hp-' + k, on && h === k));
        if (on) { ensureBg(); ensureFont(); decorate(); }
        if (bg) bg.style.display = on ? '' : 'none';
    }
    try { new MutationObserver(() => sync(false)).observe(b, { attributes: true, attributeFilter: ['class'] }); } catch (e) { }
    setInterval(() => { if (!d.hidden && active()) decorate(); }, 3000);
    sync(true);

    // ---------- Percikan bintang saat ketuk tombol ----------
    d.addEventListener('pointerdown', e => {
        if (!b.classList.contains('a9hw') || !fxOn()) return;
        const t = e.target.closest && e.target.closest('.btn,.lh-tile'); if (!t) return;
        for (let i = 0; i < 6; i++) {
            const s = d.createElement('span'); s.className = 'hw-sp'; s.textContent = '\u2726'; s.style.left = e.clientX + 'px'; s.style.top = e.clientY + 'px'; d.body.appendChild(s);
            const a = Math.random() * 6.28, r = 22 + Math.random() * 26;
            const an = s.animate([{ transform: 'translate(-50%,-50%) scale(.4)', opacity: 1 }, { transform: 'translate(calc(-50% + ' + (Math.cos(a) * r).toFixed(0) + 'px),calc(-50% + ' + (Math.sin(a) * r).toFixed(0) + 'px)) scale(1)', opacity: 0 }], { duration: 560, easing: 'ease-out' });
            an.onfinish = () => s.remove();
        }
    }, { passive: true });

    // ---------- Panel Rumah di Pengaturan > Tampilan ----------
    window.__a9HW = {
        mount(th) {
            if (th.querySelector('.a9s-hw')) return;
            const w = d.createElement('div'); w.className = 'a9s-hw'; w.hidden = true;
            w.innerHTML = '<h5>Rumah Hogwarts</h5><div class="hwr">'
                + Object.keys(HOUSES).map(k => '<button type="button" data-hk="' + k + '"><i style="background:' + HOUSES[k].c1 + '"></i>' + HOUSES[k].n + '</button>').join('')
                + '<button type="button" data-hk="hat">Topi Seleksi (acak)</button></div>'
                + '<label><input type="checkbox" data-hfx> Percikan bintang saat ketuk tombol</label>';
            th.appendChild(w);
            w.addEventListener('click', e => {
                const k = e.target.closest('[data-hk]'); if (!k) return;
                if (k.dataset.hk === 'hat') pickHat(true); else { LS.set(KEY_HOUSE, k.dataset.hk); sync(true); }
                this.refresh(th);
            });
            w.addEventListener('change', e => { if (e.target.matches('[data-hfx]')) LS.set(KEY_FX, e.target.checked ? 'on' : 'off'); });
        },
        refresh(th) {
            const w = th.querySelector('.a9s-hw'); if (!w) return;
            w.hidden = !active();
            const h = house();
            w.querySelectorAll('[data-hk]').forEach(x => x.classList.toggle('on', x.dataset.hk === h));
            const c = w.querySelector('[data-hfx]'); if (c) c.checked = LS.get(KEY_FX) !== 'off';
        }
    };
})();
