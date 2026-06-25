/**
 * VCB — Auth Sync content script
 * Chạy trên domain web app (dashboard). Tự đọc auth_token từ localStorage
 * và đẩy sang extension → người dùng KHÔNG cần mở DevTools / dán token thủ công.
 *
 * Luồng: user đăng nhập web như bình thường → script này gửi token + apiBase
 * cho background → background lưu vào chrome.storage.local. Mở extension là chạy.
 */

const TOKEN_KEY = 'auth_token';

/** Suy ra BE API base theo domain đang chạy (phải có /api vì BE setGlobalPrefix('api')). */
function detectApiBase(): string {
  const host = location.hostname;
  if (host === 'localhost' || host === '127.0.0.1') {
    return 'http://localhost:3000/api';
  }
  return 'https://automationgenvideo-be-production-9770.up.railway.app/api';
}

let lastSent = '';

function sync() {
  let token: string | null = null;
  try {
    token = localStorage.getItem(TOKEN_KEY);
  } catch {
    return; // localStorage bị chặn
  }
  if (!token || token === lastSent) return;
  lastSent = token;

  try {
    chrome.runtime.sendMessage({
      type: 'AUTH_SYNC',
      payload: { token, apiBase: detectApiBase() },
    });
  } catch {
    /* extension context bị invalidate khi reload — bỏ qua */
  }
}

// Lần đầu khi trang load (user đã đăng nhập sẵn)
sync();
// Bắt trường hợp user đăng nhập SAU khi trang đã mở (cùng tab → 'storage' không fire)
setInterval(sync, 2000);
// Bắt đăng nhập/đổi token ở tab khác
window.addEventListener('storage', (e) => {
  if (e.key === TOKEN_KEY) sync();
});
