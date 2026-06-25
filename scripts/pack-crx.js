/**
 * Tạo file CRX3 (Chrome Extension package) từ thư mục dist/
 * Không cần Chrome Web Store, không cần thư viện ngoài — chỉ dùng Node built-ins
 *
 * Output:
 *   build/extension.crx    ← file cài đặt
 *   build/extension.pem    ← private key (giữ lại để update sau)
 *   build/extension-id.txt ← extension ID (cần để tạo registry key)
 *   build/updates.xml      ← update manifest (host trên BE)
 */

import { generateKeyPairSync, createSign, createHash } from 'crypto';
import { readFileSync, writeFileSync, readdirSync, statSync, mkdirSync, existsSync } from 'fs';
import { join, relative } from 'path';
import { deflateRawSync } from 'zlib';

const DIST_DIR  = 'dist';
const BUILD_DIR = 'build';
const PEM_FILE  = `${BUILD_DIR}/extension.pem`;
const CRX_FILE  = `${BUILD_DIR}/extension.crx`;
const ID_FILE   = `${BUILD_DIR}/extension-id.txt`;
const XML_FILE  = `${BUILD_DIR}/updates.xml`;

mkdirSync(BUILD_DIR, { recursive: true });

// ── 1. RSA-2048 key pair ────────────────────────────────────────────────────

let privateKeyDer, publicKeyDer;

const { createPrivateKey, createPublicKey } = await import('crypto');

if (existsSync(PEM_FILE)) {
  // Dùng lại key cũ để ID extension không đổi khi update
  const pem = readFileSync(PEM_FILE, 'utf8');
  const privObj = createPrivateKey(pem);
  const pubObj  = createPublicKey(privObj);
  privateKeyDer = privObj.export({ type: 'pkcs8', format: 'der' });
  publicKeyDer  = pubObj.export({ type: 'spki',  format: 'der' });
  console.log('♻️  Reusing existing key (extension ID stays the same)');
} else {
  const pair = generateKeyPairSync('rsa', {
    modulusLength: 2048,
    privateKeyEncoding: { type: 'pkcs8', format: 'der' },
    publicKeyEncoding:  { type: 'spki',  format: 'der' },
  });
  privateKeyDer = pair.privateKey;
  publicKeyDer  = pair.publicKey;
  const privPem = createPrivateKey({ key: privateKeyDer, format: 'der', type: 'pkcs8' })
    .export({ type: 'pkcs8', format: 'pem' });
  writeFileSync(PEM_FILE, privPem);
  console.log('🔑 Generated new RSA-2048 key pair');
}

// ── 2. Extension ID từ public key ─────────────────────────────────────────

// CRX ID = first 16 bytes of SHA-256(DER public key)
const crxId = createHash('sha256').update(publicKeyDer).digest().slice(0, 16);

// Extension ID = CRX ID encoded base16 với a-p thay vì 0-9a-f
function crxIdToExtId(buf) {
  let s = '';
  for (const b of buf) {
    s += String.fromCharCode(97 + (b >> 4));
    s += String.fromCharCode(97 + (b & 0xf));
  }
  return s;
}
const extensionId = crxIdToExtId(crxId);
writeFileSync(ID_FILE, extensionId, 'utf8');
console.log(`🆔 Extension ID: ${extensionId}`);

// ── 3. Tạo ZIP từ dist/ ────────────────────────────────────────────────────

function u16LE(n) { const b = Buffer.alloc(2); b.writeUInt16LE(n >>> 0); return b; }
function u32LE(n) { const b = Buffer.alloc(4); b.writeUInt32LE(n >>> 0); return b; }

function crc32(data) {
  let c = 0xffffffff;
  for (const b of data) { c ^= b; for (let i = 0; i < 8; i++) c = (c >>> 1) ^ (0xedb88320 & -(c & 1)); }
  return (c ^ 0xffffffff) >>> 0;
}

const entries = [];
const locals  = [];
let   offset  = 0;

function collectFiles(dir, base = dir) {
  for (const name of readdirSync(dir)) {
    const full = join(dir, name);
    if (statSync(full).isDirectory()) { collectFiles(full, base); continue; }
    const zipPath = relative(base, full).replace(/\\/g, '/');
    const raw  = readFileSync(full);
    const comp = deflateRawSync(raw, { level: 9 });
    const use  = comp.length < raw.length;
    const data = use ? comp : raw;
    const crc  = crc32(raw);
    const nameBuf = Buffer.from(zipPath, 'utf8');
    const now = new Date();
    const dosT = ((now.getHours()<<11)|(now.getMinutes()<<5)|(now.getSeconds()>>1));
    const dosD = (((now.getFullYear()-1980)<<9)|((now.getMonth()+1)<<5)|now.getDate());
    const local = Buffer.concat([
      Buffer.from([0x50,0x4b,0x03,0x04]),
      u16LE(20), u16LE(0), u16LE(use?8:0),
      u16LE(dosT), u16LE(dosD),
      u32LE(crc), u32LE(data.length), u32LE(raw.length),
      u16LE(nameBuf.length), u16LE(0),
      nameBuf, data,
    ]);
    entries.push({ zipPath, raw, data, crc, dosT, dosD, use, offset, nameBuf });
    locals.push(local);
    offset += local.length;
  }
}
collectFiles(DIST_DIR);

const centrals = entries.map(e => Buffer.concat([
  Buffer.from([0x50,0x4b,0x01,0x02]),
  u16LE(20), u16LE(20), u16LE(0), u16LE(e.use?8:0),
  u16LE(e.dosT), u16LE(e.dosD),
  u32LE(e.crc), u32LE(e.data.length), u32LE(e.raw.length),
  u16LE(e.nameBuf.length), u16LE(0), u16LE(0), u16LE(0), u16LE(0),
  u32LE(0), u32LE(e.offset), e.nameBuf,
]));
const cdSize  = centrals.reduce((s,b) => s+b.length, 0);
const eocd    = Buffer.concat([
  Buffer.from([0x50,0x4b,0x05,0x06]), u16LE(0), u16LE(0),
  u16LE(entries.length), u16LE(entries.length),
  u32LE(cdSize), u32LE(offset), u16LE(0),
]);
const zipBuf = Buffer.concat([...locals, ...centrals, eocd]);
console.log(`📦 ZIP: ${(zipBuf.length/1024).toFixed(1)} KB  (${entries.length} files)`);

// ── 4. CRX3 ────────────────────────────────────────────────────────────────

// Minimal protobuf encoder
function varint(n) {
  const b = [];
  while (n > 0x7f) { b.push((n&0x7f)|0x80); n>>>=7; }
  b.push(n); return Buffer.from(b);
}
function pbField(field, wire, data) {
  const tag = varint((field<<3)|wire);
  return wire===2
    ? Buffer.concat([tag, varint(data.length), data])
    : Buffer.concat([tag, data]);
}

// SignedData { crx_id: bytes }
const signedDataPb = pbField(1, 2, crxId);

// Data to sign = magic_string + uint32(len(signed_data_pb)) + signed_data_pb + zip
const MAGIC_STRING = Buffer.from('CRX3 SignedData\x00', 'binary');
const lenBuf = Buffer.alloc(4); lenBuf.writeUInt32LE(signedDataPb.length);
const toSign = Buffer.concat([MAGIC_STRING, lenBuf, signedDataPb, zipBuf]);

// Sign with RSA-SHA256
const privKey = createPrivateKey({ key: privateKeyDer, format: 'der', type: 'pkcs8' });
const signature = createSign('RSA-SHA256').update(toSign).sign(privKey);

// AsymmetricKeyProof { public_key, signature }
const proof = Buffer.concat([
  pbField(1, 2, publicKeyDer),
  pbField(2, 2, signature),
]);

// CrxFileHeader { sha256_with_rsa: proof, signed_header_data: signedDataPb }
const header = Buffer.concat([
  pbField(2,  2, proof),
  pbField(10, 2, signedDataPb),
]);

// CRX3 file structure
const u32 = (n) => { const b=Buffer.alloc(4); b.writeUInt32LE(n); return b; };
const crx = Buffer.concat([
  Buffer.from('Cr24'),   // magic
  u32(3),               // version = 3
  u32(header.length),   // header size
  header,               // protobuf header
  zipBuf,               // zip archive
]);

writeFileSync(CRX_FILE, crx);
console.log(`✅ CRX3: ${CRX_FILE}  (${(crx.length/1024).toFixed(1)} KB)`);

// ── 5. Update manifest XML ─────────────────────────────────────────────────

const version = JSON.parse(readFileSync(`${DIST_DIR}/manifest.json`,'utf8')).version;
// Đọc BE_URL từ vcb.config.json hoặc env
let BE_URL = process.env.BE_URL;
if (!BE_URL) {
  try { BE_URL = JSON.parse(readFileSync('vcb.config.json','utf8')).beUrl; } catch {}
}
BE_URL = BE_URL || 'https://your-api.com';
if (BE_URL === 'https://your-api.com') {
  console.warn('⚠️  BE URL chưa được cấu hình. Sửa file vcb.config.json trước khi deploy.');
}

const xml = `<?xml version='1.0' encoding='UTF-8'?>
<gupdate xmlns='http://www.google.com/update2/response' protocol='2.0'>
  <app appid='${extensionId}'>
    <updatecheck codebase='${BE_URL}/api/extension/extension.crx' version='${version}' />
  </app>
</gupdate>`;

writeFileSync(XML_FILE, xml, 'utf8');
console.log(`📄 Update manifest: ${XML_FILE}`);
console.log(`\n👉 Bước tiếp:`);
console.log(`   1. Copy build/ lên BE server (endpoint /extension/*)`);
console.log(`   2. npm run make-installer  →  tạo install.bat`);
console.log(`   3. Gửi install.bat cho team → double-click → done`);
