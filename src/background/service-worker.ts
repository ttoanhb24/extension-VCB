/** VCB TikTok Clone — Background Service Worker (Manifest V3) */

const API_BASE_KEY = 'vcb_api_base';
const API_TOKEN_KEY = 'vcb_api_token';

// ── Message handler từ popup / content script ──────────────────────────────

chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
  switch (msg.type) {
    case 'GET_SETTINGS':
      handleGetSettings().then(sendResponse);
      return true;

    case 'SAVE_SETTINGS':
      handleSaveSettings(msg.payload).then(sendResponse);
      return true;

    // Web app content script (auth-sync) tự đẩy token → lưu, không cần user thao tác
    case 'AUTH_SYNC':
      handleAuthSync(msg.payload).then(sendResponse);
      return true;

    case 'GET_ACCOUNTS':
      handleGetAccounts(msg.token).then(sendResponse);
      return true;

    case 'GET_TIKTOK_PREVIEW':
      handleGetPreview(msg.token, msg.tiktokUrl).then(sendResponse);
      return true;

    case 'CLONE_VIDEO':
      handleCloneVideo(msg.token, msg.payload).then(sendResponse);
      return true;

    case 'DOWNLOAD_VIDEO':
      handleDownloadVideo(msg.videoUrl, msg.tiktokUrl).then(sendResponse);
      return true;

    // Content script dùng — tự lấy token từ storage (không cần popup truyền)
    case 'GET_ACCOUNTS_WITH_SETTINGS':
      getSettings().then(s => handleGetAccounts(s.token)).then(sendResponse);
      return true;

    case 'CLONE_VIDEO_WITH_SETTINGS':
      getSettings().then(s => handleCloneVideo(s.token, msg.payload)).then(sendResponse);
      return true;

    case 'TIKTOK_VIDEO_DETECTED':
      // Content script phát hiện video → cache lại cho popup
      chrome.storage.session.set({ lastDetectedVideo: msg.data });
      return false;

    default:
      return false;
  }
});

// ── API helpers ────────────────────────────────────────────────────────────

async function getSettings(): Promise<{ apiBase: string; token: string }> {
  const result = await chrome.storage.local.get([API_BASE_KEY, API_TOKEN_KEY]);
  return {
    apiBase: result[API_BASE_KEY] || '',
    token: result[API_TOKEN_KEY] || '',
  };
}

async function handleGetSettings() {
  return getSettings();
}

async function handleSaveSettings(payload: { apiBase?: string; token?: string }) {
  const updates: Record<string, string> = {};
  if (payload.apiBase !== undefined) updates[API_BASE_KEY] = payload.apiBase;
  if (payload.token !== undefined) updates[API_TOKEN_KEY] = payload.token;
  await chrome.storage.local.set(updates);
  return { success: true };
}

/**
 * Tự lưu token + apiBase do auth-sync content script đẩy từ web app.
 * apiBase do web app suy ra theo domain (đã kèm /api) → luôn ghi đè để đảm bảo đúng BE.
 */
async function handleAuthSync(payload: { token?: string; apiBase?: string }) {
  const updates: Record<string, string> = {};
  if (payload.apiBase) updates[API_BASE_KEY] = payload.apiBase;
  if (payload.token) updates[API_TOKEN_KEY] = payload.token;
  if (Object.keys(updates).length) await chrome.storage.local.set(updates);
  return { success: true };
}

// Các nền tảng extension cho phép đăng video clone (bỏ TikTok vì là nguồn, bỏ Zalo)
const PUBLISHABLE_PLATFORMS = ['FACEBOOK', 'INSTAGRAM', 'YOUTUBE', 'THREADS'];
// Thứ tự gom nhóm hiển thị theo nền tảng
const PLATFORM_ORDER: Record<string, number> = { FACEBOOK: 0, INSTAGRAM: 1, YOUTUBE: 2, THREADS: 3 };

async function handleGetAccounts(token: string) {
  const { apiBase } = await getSettings();
  if (!apiBase || !token) return { error: 'Chưa cấu hình API' };

  try {
    const res = await fetch(`${apiBase}/social/accounts`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const accounts = await res.json();
    const publishable = accounts
      .filter((a: any) => {
        if (!PUBLISHABLE_PLATFORMS.includes(a.platform)) return false;
        // Facebook: chỉ hiện Page, ẩn trang cá nhân (account OAuth gốc không có type='page')
        if (a.platform === 'FACEBOOK') return a.extra_data?.type === 'page';
        return true;
      })
      // Gom cùng nền tảng cạnh nhau, trong mỗi nền tảng sắp theo tên
      .sort((a: any, b: any) =>
        (PLATFORM_ORDER[a.platform] - PLATFORM_ORDER[b.platform]) ||
        (a.name || '').localeCompare(b.name || '')
      );
    return { accounts: publishable };
  } catch (err: any) {
    return { error: err.message };
  }
}

async function handleGetPreview(token: string, tiktokUrl: string) {
  const { apiBase } = await getSettings();
  if (!apiBase || !token) return { error: 'Chưa cấu hình API' };

  try {
    const url = new URL(`${apiBase}/social/tiktok-clone/preview`);
    url.searchParams.set('url', tiktokUrl);
    const res = await fetch(url.toString(), {
      headers: { Authorization: `Bearer ${token}` },
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return await res.json();
  } catch (err: any) {
    return { error: err.message };
  }
}

async function handleCloneVideo(token: string, payload: {
  tiktokUrl: string;
  caption: string;
  accountIds: string[];
  videoUrl?: string;
  thumbnailUrl?: string;
  originalTitle?: string;
}) {
  const { apiBase } = await getSettings();
  if (!apiBase || !token) return { error: 'Chưa cấu hình API' };

  try {
    const res = await fetch(`${apiBase}/social/tiktok-clone`, {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(payload),
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({ message: `HTTP ${res.status}` }));
      throw new Error(err.message || `HTTP ${res.status}`);
    }
    return await res.json();
  } catch (err: any) {
    return { error: err.message };
  }
}

/**
 * Download video từ TikTok trong background worker.
 * Background worker có full network access, không bị CORS block.
 * Dùng khi content script không lấy được video URL từ page.
 */
async function handleDownloadVideo(videoUrl: string, referer: string) {
  try {
    const res = await fetch(videoUrl, {
      headers: {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36',
        'Referer': referer || 'https://www.tiktok.com/',
      },
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const blob = await res.blob();
    const arrayBuffer = await blob.arrayBuffer();
    return { success: true, size: arrayBuffer.byteLength, mimeType: blob.type };
  } catch (err: any) {
    return { error: err.message };
  }
}

// ── Install / Update lifecycle ─────────────────────────────────────────────

chrome.runtime.onInstalled.addListener((details) => {
  if (details.reason === 'install') {
    console.log('[VCB Extension] Đã cài đặt — mở settings để cấu hình API URL và token');
  }
});
