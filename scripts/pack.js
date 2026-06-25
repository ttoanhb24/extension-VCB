/**
 * Đóng gói thư mục dist/ thành vcb-tiktok-clone.zip để submit Chrome Web Store
 */
import { createWriteStream, readdirSync, statSync, readFileSync } from 'fs';
import { join, relative } from 'path';

const DIST_DIR = 'dist';
const OUTPUT = 'vcb-tiktok-clone.zip';

// Mini ZIP writer (không cần thư viện ngoài — chỉ dùng Node built-ins)
// Dùng deflateRawSync từ zlib
import { deflateRawSync } from 'zlib';

function dosTime(date = new Date()) {
  const t = ((date.getHours() << 11) | (date.getMinutes() << 5) | (date.getSeconds() >> 1));
  const d = (((date.getFullYear() - 1980) << 9) | ((date.getMonth() + 1) << 5) | date.getDate());
  return { time: t, date: d };
}

function u16(n) { const b = Buffer.alloc(2); b.writeUInt16LE(n >>> 0, 0); return b; }
function u32(n) { const b = Buffer.alloc(4); b.writeUInt32LE(n >>> 0, 0); return b; }

function crc32(data) {
  let crc = 0xFFFFFFFF;
  for (const byte of data) {
    crc ^= byte;
    for (let i = 0; i < 8; i++) crc = (crc >>> 1) ^ (0xEDB88320 & -(crc & 1));
  }
  return (crc ^ 0xFFFFFFFF) >>> 0;
}

const entries = [];
const localHeaders = [];

function collectFiles(dir, baseDir = dir) {
  for (const name of readdirSync(dir)) {
    const full = join(dir, name);
    if (statSync(full).isDirectory()) {
      collectFiles(full, baseDir);
    } else {
      const zipPath = relative(baseDir, full).replace(/\\/g, '/');
      const raw = readFileSync(full);
      const compressed = deflateRawSync(raw, { level: 9 });
      const useCompressed = compressed.length < raw.length;
      const data = useCompressed ? compressed : raw;
      const crc = crc32(raw);
      const { time, date } = dosTime();

      const name_ = Buffer.from(zipPath, 'utf8');
      const localHeader = Buffer.concat([
        Buffer.from([0x50, 0x4B, 0x03, 0x04]), // local file sig
        u16(20), // version needed
        u16(0),  // flags
        u16(useCompressed ? 8 : 0), // compression
        u16(time), u16(date),
        u32(crc),
        u32(data.length),
        u32(raw.length),
        u16(name_.length),
        u16(0), // extra len
        name_,
        data,
      ]);

      entries.push({ zipPath, raw, data, crc, time, date, useCompressed, offset: 0, name_ });
      localHeaders.push(localHeader);
    }
  }
}

collectFiles(DIST_DIR);

// Calc offsets
let offset = 0;
for (let i = 0; i < entries.length; i++) {
  entries[i].offset = offset;
  offset += localHeaders[i].length;
}

// Central directory
const centralDir = entries.map((e) => Buffer.concat([
  Buffer.from([0x50, 0x4B, 0x01, 0x02]), // central dir sig
  u16(20), u16(20), // version made, needed
  u16(0),           // flags
  u16(e.useCompressed ? 8 : 0),
  u16(e.time), u16(e.date),
  u32(e.crc),
  u32(e.data.length),
  u32(e.raw.length),
  u16(e.name_.length),
  u16(0), u16(0), u16(0), u16(0), // extra, comment, disk, int attr
  u32(0),           // ext attr
  u32(e.offset),    // local header offset
  e.name_,
]));

const cdSize = centralDir.reduce((s, b) => s + b.length, 0);
const eocd = Buffer.concat([
  Buffer.from([0x50, 0x4B, 0x05, 0x06]), // EOCD sig
  u16(0), u16(0),   // disk number
  u16(entries.length), u16(entries.length),
  u32(cdSize),
  u32(offset),
  u16(0),           // comment len
]);

const zip = Buffer.concat([...localHeaders, ...centralDir, eocd]);
import { writeFileSync } from 'fs';
writeFileSync(OUTPUT, zip);

const sizeMB = (zip.length / 1024).toFixed(1);
console.log(`✅ ${OUTPUT} (${sizeMB} KB) — ${entries.length} files`);
console.log('');
console.log('Bước tiếp theo — Submit Chrome Web Store:');
console.log('1. Vào: https://chrome.google.com/webstore/devconsole');
console.log('2. Đăng ký tài khoản developer ($5 một lần)');
console.log('3. "New Item" → Upload vcb-tiktok-clone.zip');
console.log('4. Điền thông tin: tên, mô tả, screenshots');
console.log('5. Chọn "Unlisted" (chỉ ai có link mới thấy) hoặc "Public"');
console.log('6. Submit → Google review 1-3 ngày → Duyệt → Share link');
