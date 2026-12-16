// Membaca folder versi/ lalu menulis ulang daftar SEMUA di script.js.
// Jalankan: node perbarui-versi.js
const fs = require('fs');

const POLA = /^script-(\d+)[._](\d+)[._](\d+)\.js$/;
const BLOK = /var SEMUA = \[[\s\S]*?\r?\n    \];/;

const isi = fs.readFileSync('script.js', 'utf8');
const blok = isi.match(BLOK);
if (!blok) throw new Error('Daftar "var SEMUA = [...]" tidak ditemukan di script.js');

// data lama dipertahankan (tanggal dan catatan)
const lama = new Function(blok[0] + ' return SEMUA;')();
const hariIni = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Jakarta' }).format(new Date());

const daftar = [];
for (const nama of fs.readdirSync('versi')) {
    const m = nama.match(POLA);
    if (!m) continue;
    const v = `${+m[1]}.${+m[2]}.${+m[3]}`;
    const file = 'versi/' + nama;
    let data = lama.find(x => x.file === file);
    if (!data) {
        const kode = fs.readFileSync(file, 'utf8');
        const catatan = kode.match(/^\s*\/\/\s*CATATAN\s*:\s*(.+)$/m);
        const app = kode.match(/APP_VERSION\s*=\s*['"]([^'"]+)['"]/);
        if (app && app[1] !== v) console.warn(`PERINGATAN: ${nama} berisi APP_VERSION ${app[1]}, seharusnya ${v}`);
        data = { v, tgl: hariIni, file, catatan: catatan ? catatan[1].trim() : 'Pembaharuan.' };
    }
    daftar.push(data);
}
if (!daftar.length) throw new Error('Tidak ada file script-X.Y.Z.js di folder versi/');

// versi tertinggi di paling atas
const angka = x => x.v.split('.').map(Number);
daftar.sort((a, b) => {
    const p = angka(a), q = angka(b);
    return q[0] - p[0] || q[1] - p[1] || q[2] - p[2];
});

const kutip = s => "'" + String(s).replace(/\\/g, '\\\\').replace(/'/g, "\\'") + "'";
const baris = daftar.map(x =>
    `        { v: ${kutip(x.v)}, tgl: ${kutip(x.tgl)}, file: ${kutip(x.file)}, catatan: ${kutip(x.catatan)} }`
);
const baru = 'var SEMUA = [\n' + baris.join(',\n') + '\n    ];';

fs.writeFileSync('script.js', isi.replace(BLOK, () => baru));
console.log('Versi terbaru: ' + daftar[0].v + ' (' + daftar.length + ' versi)');
