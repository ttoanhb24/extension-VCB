/**
 * Tạo icon PNG đơn giản cho Chrome Extension (không cần thư viện ngoài)
 * Màu nền TikTok đỏ #FE2C55, chữ T trắng ở giữa
 */
import { deflateSync } from 'zlib';
import { writeFileSync, mkdirSync } from 'fs';

function u32(n) {
  const b = Buffer.alloc(4);
  b.writeUInt32BE(n >>> 0, 0);
  return b;
}

function crc32(buf) {
  let crc = 0xFFFFFFFF;
  for (const byte of buf) {
    crc ^= byte;
    for (let i = 0; i < 8; i++) {
      crc = (crc & 1) ? (0xEDB88320 ^ (crc >>> 1)) : (crc >>> 1);
    }
  }
  return (crc ^ 0xFFFFFFFF) >>> 0;
}

function chunk(type, data) {
  const typeBytes = Buffer.from(type, 'ascii');
  const crcBuf = crc32(Buffer.concat([typeBytes, data]));
  return Buffer.concat([u32(data.length), typeBytes, data, u32(crcBuf)]);
}

/** Tạo PNG RGBA không nén từ pixel data */
function makePNG(width, height, getPixel) {
  const sig = Buffer.from([0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A]);

  const ihdr = chunk('IHDR', Buffer.concat([
    u32(width), u32(height),
    Buffer.from([8, 2, 0, 0, 0]) // 8-bit RGB, non-interlaced
  ]));

  // Build raw scanlines
  const raw = [];
  for (let y = 0; y < height; y++) {
    raw.push(0); // filter = None
    for (let x = 0; x < width; x++) {
      const [r, g, b] = getPixel(x, y, width, height);
      raw.push(r, g, b);
    }
  }
  const idat = chunk('IDAT', deflateSync(Buffer.from(raw), { level: 9 }));
  const iend = chunk('IEND', Buffer.alloc(0));

  return Buffer.concat([sig, ihdr, idat, iend]);
}

/**
 * Kiểm tra pixel (x,y) có nằm trong chữ T không
 * T gồm: thanh ngang trên + thanh đứng giữa
 */
function isLetterT(x, y, size) {
  const pad = Math.round(size * 0.18);
  const barH = Math.round(size * 0.15); // chiều cao thanh ngang
  const stemW = Math.round(size * 0.18); // chiều rộng thân
  const cx = Math.floor(size / 2);
  const topY = pad;
  const botY = size - pad;

  // Thanh ngang trên
  if (y >= topY && y < topY + barH && x >= pad && x < size - pad) return true;
  // Thân đứng
  if (x >= cx - Math.floor(stemW / 2) && x < cx + Math.ceil(stemW / 2) && y >= topY && y < botY) return true;

  return false;
}

function getPixel(x, y, w, h) {
  // Làm tròn góc (corner radius ~ 22% size)
  const r = w * 0.22;
  const inCorner =
    (x < r && y < r && Math.hypot(x - r, y - r) > r) ||
    (x >= w - r && y < r && Math.hypot(x - (w - r), y - r) > r) ||
    (x < r && y >= h - r && Math.hypot(x - r, y - (h - r)) > r) ||
    (x >= w - r && y >= h - r && Math.hypot(x - (w - r), y - (h - r)) > r);

  if (inCorner) return [255, 255, 255]; // nền trắng (transparent workaround)

  // Nền TikTok đỏ
  const bg = [0xFE, 0x2C, 0x55];

  if (isLetterT(x, y, w)) return [255, 255, 255]; // chữ T trắng
  return bg;
}

// Tạo icon các kích thước
mkdirSync('public/icons', { recursive: true });

for (const size of [16, 32, 48, 128]) {
  const png = makePNG(size, size, (x, y, w, h) => getPixel(x, y, w, h));
  writeFileSync(`public/icons/icon${size}.png`, png);
  console.log(`✓ icon${size}.png`);
}

console.log('✅ Icons generated → public/icons/');
