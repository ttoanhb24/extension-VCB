import { copyFileSync, mkdirSync, existsSync, readdirSync, readFileSync, writeFileSync } from 'fs';
import { join } from 'path';

// 1. Copy manifest.json
copyFileSync('public/manifest.json', 'dist/manifest.json');
console.log('✓ Copied manifest.json');

// 2. Copy icons if exist
const iconsDir = 'public/icons';
const distIconsDir = 'dist/icons';
if (existsSync(iconsDir)) {
  mkdirSync(distIconsDir, { recursive: true });
  for (const file of readdirSync(iconsDir)) {
    copyFileSync(join(iconsDir, file), join(distIconsDir, file));
  }
  console.log('✓ Copied icons');
}

// 3. Tạo popup.html ở root dist với paths đúng
// Vite build ra dist/src/popup/index.html với paths ../../assets/... (relative từ 2 cấp sâu)
// Khi đưa về root (dist/popup.html), cần đổi ../../assets/ → assets/
const srcHtmlPath = 'dist/src/popup/index.html';
const destHtmlPath = 'dist/popup.html';
if (existsSync(srcHtmlPath)) {
  let html = readFileSync(srcHtmlPath, 'utf8');
  // Fix relative paths: từ 2 cấp sâu (src/popup/) về root
  html = html.replace(/\.\.\/\.\.\/assets\//g, 'assets/');
  // Fallback: bất kỳ relative path nào đến assets
  html = html.replace(/href="\.\.\/\.\.\/([^"]+)"/g, 'href="$1"');
  html = html.replace(/src="\.\.\/\.\.\/([^"]+)"/g, 'src="$1"');
  writeFileSync(destHtmlPath, html, 'utf8');
  console.log('✓ Created popup.html with fixed asset paths');
}

console.log('✅ Extension build hoàn tất — load dist/ vào chrome://extensions');
