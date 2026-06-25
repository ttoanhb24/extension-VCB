/**
 * Tạo gói cài đặt Windows cho extension (không cần Chrome Web Store)
 *
 * Input:  build/extension-id.txt, build/extension.crx, build/updates.xml
 * Output: installer/
 *   ├── install.bat       ← user double-click để cài (yêu cầu Admin)
 *   ├── uninstall.bat     ← gỡ cài đặt
 *   └── README.txt        ← hướng dẫn
 *
 * Cơ chế hoạt động:
 *   install.bat → ghi registry HKLM\SOFTWARE\Policies\Google\Chrome\ExtensionInstallForcelist
 *   Chrome đọc policy này mỗi lần mở → tự download và cài extension từ BE URL
 */

import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'fs';

const BUILD_DIR     = 'build';
const INSTALLER_DIR = 'installer';
const ID_FILE       = `${BUILD_DIR}/extension-id.txt`;
const XML_FILE      = `${BUILD_DIR}/updates.xml`;

if (!existsSync(ID_FILE)) {
  console.error('❌ Chưa có build/extension-id.txt. Chạy "npm run pack-crx" trước.');
  process.exit(1);
}

const extensionId = readFileSync(ID_FILE, 'utf8').trim();
const updatesXml  = readFileSync(XML_FILE, 'utf8');

// Cảnh báo nếu URL vẫn là placeholder
if (updatesXml.includes('your-api.com')) {
  console.warn('');
  console.warn('⚠️  CẢNH BÁO: URL vẫn là placeholder "your-api.com"');
  console.warn('   Sửa vcb.config.json → beUrl → URL thực của BE server');
  console.warn('   Sau đó chạy lại: npm run pack-crx && npm run make-installer');
  console.warn('');
}

// Lấy URL update từ updates.xml để hiển thị trong README
const urlMatch = updatesXml.match(/codebase='([^']+)'/);
const crxUrl   = urlMatch ? urlMatch[1] : '(chưa cấu hình)';
const baseUrl  = crxUrl.replace('/api/extension/extension.crx', '');

mkdirSync(INSTALLER_DIR, { recursive: true });

// ── install.bat ─────────────────────────────────────────────────────────────

const installBat = `@echo off
chcp 65001 >nul
echo.
echo ========================================================
echo   VCB TikTok Clone - Cai dat Chrome Extension
echo ========================================================
echo.

:: Kiem tra quyen Admin
net session >nul 2>&1
if %errorLevel% NEQ 0 (
    echo [LOI] Can chay voi quyen Administrator!
    echo.
    echo Huong dan:
    echo   1. Click phai vao file install.bat
    echo   2. Chon "Run as administrator"
    echo.
    pause
    exit /b 1
)

echo [1/3] Ghi policy Chrome...

:: Tao key registry neu chua co
reg add "HKLM\\SOFTWARE\\Policies\\Google\\Chrome" /f >nul 2>&1
reg add "HKLM\\SOFTWARE\\Policies\\Google\\Chrome\\ExtensionInstallForcelist" /f >nul 2>&1

:: Force-install extension (Chrome tu download va cai khi mo)
reg add "HKLM\\SOFTWARE\\Policies\\Google\\Chrome\\ExtensionInstallForcelist" ^
    /v "1" ^
    /t REG_SZ ^
    /d "${extensionId};${baseUrl}/api/extension/updates.xml" ^
    /f >nul

if %errorLevel% NEQ 0 (
    echo [LOI] Khong the ghi registry. Thu lai voi quyen Admin.
    pause
    exit /b 1
)

echo [OK] Da ghi policy.

echo [2/3] Tat developer mode check (tranh canh bao)...
reg add "HKLM\\SOFTWARE\\Policies\\Google\\Chrome" ^
    /v "ExtensionInstallBlocklist" ^
    /t REG_SZ ^
    /d "" ^
    /f >nul 2>&1

echo [3/3] Hoan tat!
echo.
echo ========================================================
echo   CAI DAT THANH CONG
echo ========================================================
echo.
echo Extension ID : ${extensionId}
echo Server URL   : ${baseUrl}
echo.
echo Buoc tiep theo:
echo   1. Dong tat ca cua so Chrome (neu dang mo)
echo   2. Mo lai Chrome
echo   3. Chrome se tu dong tai va cai extension (mat 1-2 phut)
echo   4. Sau khi cai xong, mo tiktok.com la thay nut Clone
echo.
echo Neu chua thay extension sau 2 phut:
echo   - Vao chrome://extensions va kiem tra
echo   - Hoac vao chrome://policy de xem policy da duoc ap dung chua
echo.
pause
`;

// ── uninstall.bat ────────────────────────────────────────────────────────────

const uninstallBat = `@echo off
chcp 65001 >nul
echo.
echo ========================================================
echo   VCB TikTok Clone - Go cai dat
echo ========================================================
echo.

net session >nul 2>&1
if %errorLevel% NEQ 0 (
    echo [LOI] Can chay voi quyen Administrator!
    echo Click phai → "Run as administrator"
    pause
    exit /b 1
)

echo Dang xoa registry policy...

reg delete "HKLM\\SOFTWARE\\Policies\\Google\\Chrome\\ExtensionInstallForcelist" /v "1" /f >nul 2>&1
reg delete "HKLM\\SOFTWARE\\Policies\\Google\\Chrome\\ExtensionInstallForcelist" /f >nul 2>&1

echo [OK] Da xoa policy.
echo.
echo Dong va mo lai Chrome de hoan tat go cai dat.
echo.
pause
`;

// ── README.txt ───────────────────────────────────────────────────────────────

const readme = `VCB TikTok Clone Extension - Huong dan cai dat
================================================

YEU CAU:
  - Windows 7/10/11
  - Google Chrome da cai san
  - Quyen Administrator tren may tinh

CAI DAT:
  1. Mo thu muc nay
  2. Click PHAI vao file "install.bat"
  3. Chon "Run as administrator"
  4. Nhan Enter de xac nhan
  5. Dong va mo lai Chrome
  6. Vao tiktok.com → thay nut clone tren moi video

GO CAI DAT:
  - Click phai vao "uninstall.bat" → "Run as administrator"

LUU Y:
  - May tinh can co ket noi internet de Chrome tai extension
  - Extension ID: ${extensionId}
  - Server: ${baseUrl}

HO TRO:
  - Lien he team IT neu gap loi
`;

writeFileSync(`${INSTALLER_DIR}/install.bat`,   installBat,   'utf8');
writeFileSync(`${INSTALLER_DIR}/uninstall.bat`, uninstallBat, 'utf8');
writeFileSync(`${INSTALLER_DIR}/README.txt`,    readme,       'utf8');

console.log(`✅ Gói cài đặt tạo xong tại: ${INSTALLER_DIR}/`);
console.log(`   install.bat   ← gửi cho team, double-click để cài`);
console.log(`   uninstall.bat ← gỡ cài đặt`);
console.log(`   README.txt    ← hướng dẫn`);
console.log(``);
console.log(`Extension ID: ${extensionId}`);
console.log(`Server URL  : ${baseUrl}`);
console.log(``);
console.log(`👉 Bước cuối: đảm bảo BE đang serve:`);
console.log(`   GET ${baseUrl}/api/extension/updates.xml`);
console.log(`   GET ${baseUrl}/api/extension/extension.crx`);
