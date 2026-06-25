/**
 * Copy build/extension.crx + build/updates.xml vào BE public/extension/
 * Chạy từ thư mục AutomationGenVideo_Extension/
 *
 * Usage:
 *   npm run deploy
 */

import { copyFileSync, mkdirSync, existsSync, readFileSync } from 'fs';
import { join, resolve } from 'path';

const BUILD_DIR = 'build';
const BE_DIR    = resolve('..', 'AutomationGenVideo_BE', 'public', 'extension');

const files = ['extension.crx', 'updates.xml', 'extension-id.txt'];

// Kiểm tra build đã tồn tại
for (const f of files.slice(0, 2)) {
  if (!existsSync(join(BUILD_DIR, f))) {
    console.error(`❌ Chưa có ${BUILD_DIR}/${f}. Chạy "npm run pack-crx" trước.`);
    process.exit(1);
  }
}

mkdirSync(BE_DIR, { recursive: true });

for (const f of files) {
  const src = join(BUILD_DIR, f);
  if (!existsSync(src)) continue;
  const dst = join(BE_DIR, f);
  copyFileSync(src, dst);
  console.log(`✅ Copied: ${f}`);
}

const id = readFileSync(join(BUILD_DIR, 'extension-id.txt'), 'utf8').trim();
console.log(``);
console.log(`Extension đã sẵn sàng trên BE:`);
console.log(`  GET /api/extension/updates.xml`);
console.log(`  GET /api/extension/extension.crx`);
console.log(`  Extension ID: ${id}`);
