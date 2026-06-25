/**
 * VCB TikTok Clone — Content Script
 * Inject nút "Clone" lên từng video TikTok + floating panel chọn pages
 */

// ── State ──────────────────────────────────────────────────────────────────

interface VideoInfo {
  videoId: string;
  pageUrl: string;
  title: string;
  author: string;
  thumbnailUrl: string;
  downloadUrl: string;
}

interface FbAccount {
  id: string;
  name: string;
  platform?: string;
  avatar_url?: string;
  extra_data?: { type?: string };
}

let panel: HTMLElement | null = null;
let shadowRoot: ShadowRoot | null = null;
let fbAccounts: FbAccount[] = [];
let selectedIds = new Set<string>();
let currentVideo: VideoInfo | null = null;
let isLoadingAccounts = false;

// ── Nhãn / màu theo nền tảng ────────────────────────────────────────────────

function platformLabel(acc: FbAccount): string {
  switch (acc.platform) {
    case 'FACEBOOK': return acc.extra_data?.type === 'page' ? 'Facebook Page' : 'Facebook';
    case 'INSTAGRAM': return 'Instagram';
    case 'YOUTUBE': return 'YouTube';
    case 'THREADS': return 'Threads';
    default: return acc.platform || '';
  }
}

function platformColor(platform?: string): string {
  switch (platform) {
    case 'FACEBOOK': return '#1877f2';
    case 'INSTAGRAM': return '#E1306C';
    case 'YOUTUBE': return '#FF0000';
    case 'THREADS': return '#111111';
    default: return '#888888';
  }
}

// ── Khởi tạo panel + load accounts ────────────────────────────────────────

function init() {
  createPanel();
  loadAccounts();
  injectButtons();

  // Theo dõi DOM thay đổi (TikTok là SPA)
  const observer = new MutationObserver(() => injectButtons());
  observer.observe(document.body, { childList: true, subtree: true });
}

async function loadAccounts() {
  if (isLoadingAccounts) return;
  isLoadingAccounts = true;
  try {
    const res = await chrome.runtime.sendMessage({ type: 'GET_ACCOUNTS_WITH_SETTINGS' });
    if (res?.accounts) {
      fbAccounts = res.accounts;
      // Không auto-chọn — người dùng tự tick mỗi lần đăng
      selectedIds = new Set();
    }
  } catch { /* extension context bị invalidate khi reload */ }
  isLoadingAccounts = false;
}

// ── Inject nút Clone lên video cards ──────────────────────────────────────

const VIDEO_SELECTORS = [
  // Feed
  '[data-e2e="recommend-list-item-container"]',
  '[data-e2e="following-item"]',
  // Profile grid
  '[data-e2e="user-post-item"]',
  // Trending
  '[data-e2e="search_top-item"]',
  // Video detail action bar
  '[data-e2e="browse-video"]',
];

function injectButtons() {
  for (const selector of VIDEO_SELECTORS) {
    document.querySelectorAll<HTMLElement>(selector).forEach(card => {
      if (card.dataset.vcbInjected) return;
      card.dataset.vcbInjected = '1';

      const btn = createCloneButton();
      btn.addEventListener('click', (e) => {
        e.preventDefault();
        e.stopPropagation();
        const info = extractVideoInfoFromCard(card);
        openPanel(info);
      });

      // Vị trí: góc trên-phải của card
      card.style.position = card.style.position || 'relative';
      card.appendChild(btn);
    });
  }

  // Xử lý riêng trang detail video (URL chứa /video/)
  if (location.href.match(/\/video\/\d+/) && !document.querySelector('[data-vcb-detail-btn]')) {
    injectDetailButton();
  }
}

function createCloneButton(): HTMLElement {
  const btn = document.createElement('button');
  btn.title = 'Clone video → Facebook';
  btn.style.cssText = `
    position: absolute;
    top: 8px;
    right: 8px;
    z-index: 9999;
    width: 32px;
    height: 32px;
    border-radius: 50%;
    background: rgba(254, 44, 85, 0.92);
    border: 2px solid rgba(255,255,255,0.8);
    cursor: pointer;
    display: flex;
    align-items: center;
    justify-content: center;
    box-shadow: 0 2px 8px rgba(0,0,0,0.3);
    transition: transform 0.15s, opacity 0.15s;
    padding: 0;
    backdrop-filter: blur(4px);
  `;
  btn.innerHTML = `<svg width="16" height="16" viewBox="0 0 24 24" fill="white">
    <path d="M19.59 6.69a4.83 4.83 0 01-3.77-4.25V2h-3.45v13.67a2.89 2.89 0 01-2.88 2.5 2.89 2.89 0 01-2.89-2.89 2.89 2.89 0 012.89-2.89c.28 0 .54.04.79.1V9.01a6.34 6.34 0 106.33 6.35V8.69a8.27 8.27 0 004.84 1.55V6.78a4.85 4.85 0 01-1.07-.09z"/>
  </svg>`;
  btn.onmouseenter = () => { btn.style.transform = 'scale(1.15)'; };
  btn.onmouseleave = () => { btn.style.transform = 'scale(1)'; };
  return btn;
}

function injectDetailButton() {
  // Trên trang detail: thêm nút vào action bar bên phải
  const actionBar = document.querySelector('[data-e2e="browse-video-action-bar"], [class*="DivActionItemList"]');
  if (!actionBar) return;

  const wrapper = document.createElement('div');
  wrapper.setAttribute('data-vcb-detail-btn', '1');
  wrapper.style.cssText = `
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 4px;
    margin-top: 8px;
    cursor: pointer;
  `;

  const btn = document.createElement('button');
  btn.style.cssText = `
    width: 48px;
    height: 48px;
    border-radius: 50%;
    background: #FE2C55;
    border: none;
    cursor: pointer;
    display: flex;
    align-items: center;
    justify-content: center;
    box-shadow: 0 2px 12px rgba(254,44,85,0.4);
  `;
  btn.innerHTML = `<svg width="22" height="22" viewBox="0 0 24 24" fill="white">
    <path d="M19.59 6.69a4.83 4.83 0 01-3.77-4.25V2h-3.45v13.67a2.89 2.89 0 01-2.88 2.5 2.89 2.89 0 01-2.89-2.89 2.89 2.89 0 012.89-2.89c.28 0 .54.04.79.1V9.01a6.34 6.34 0 106.33 6.35V8.69a8.27 8.27 0 004.84 1.55V6.78a4.85 4.85 0 01-1.07-.09z"/>
  </svg>`;

  const label = document.createElement('span');
  label.textContent = 'Clone FB';
  label.style.cssText = 'color: white; font-size: 11px; font-weight: 600; text-align: center; text-shadow: 0 1px 2px rgba(0,0,0,0.5);';

  wrapper.appendChild(btn);
  wrapper.appendChild(label);
  wrapper.onclick = (e) => {
    e.preventDefault();
    e.stopPropagation();
    openPanel(extractVideoInfoFromPage());
  };

  actionBar.appendChild(wrapper);
}

// ── Trích xuất thông tin video ─────────────────────────────────────────────

function extractVideoInfoFromCard(card: HTMLElement): VideoInfo {
  // Video ID từ href trong card
  const link = card.querySelector<HTMLAnchorElement>('a[href*="/video/"]');
  const href = link?.href || '';
  const videoId = href.match(/\/video\/(\d+)/)?.[1] || '';
  const pageUrl = href || location.href;

  // Thumbnail
  const img = card.querySelector<HTMLImageElement>('img');
  const thumbnailUrl = img?.src || '';

  // Username từ link profile
  const authorLink = card.querySelector<HTMLAnchorElement>('a[href*="/@"]');
  const author = authorLink?.href?.match(/@([^/?]+)/)?.[1] || '';

  // Caption/title
  const caption = card.querySelector('[data-e2e="video-desc"], [class*="SpanText"]')?.textContent?.trim() || '';

  return { videoId, pageUrl, title: caption, author, thumbnailUrl, downloadUrl: '' };
}

function extractVideoInfoFromPage(): VideoInfo {
  const url = location.href;
  const videoId = url.match(/\/video\/(\d+)/)?.[1] || '';

  // Từ SIGI_STATE (TikTok mới nhất)
  try {
    const sigiEl = document.getElementById('SIGI_STATE');
    if (sigiEl) {
      const state = JSON.parse(sigiEl.textContent || '{}');
      const item = state?.ItemModule?.[videoId] || Object.values(state?.ItemModule || {})[0] as any;
      if (item) {
        return {
          videoId,
          pageUrl: url,
          title: item.desc || '',
          author: item.author || '',
          thumbnailUrl: item.video?.cover || '',
          downloadUrl: item.video?.downloadAddr || item.video?.playAddr || '',
        };
      }
    }
  } catch { /* ignore */ }

  // Fallback OG tags
  const getOg = (prop: string) =>
    (document.querySelector(`meta[property="og:${prop}"]`) as HTMLMetaElement)?.content || '';

  return {
    videoId,
    pageUrl: url,
    title: document.title.replace(' | TikTok', '').trim(),
    author: url.match(/@([^/]+)/)?.[1] || '',
    thumbnailUrl: getOg('image'),
    downloadUrl: getOg('video'),
  };
}

// ── Floating Panel ─────────────────────────────────────────────────────────

function createPanel() {
  const host = document.createElement('div');
  host.id = 'vcb-panel-host';
  document.body.appendChild(host);

  shadowRoot = host.attachShadow({ mode: 'open' });

  const style = document.createElement('style');
  style.textContent = `
    :host { all: initial; }
    * { box-sizing: border-box; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif; }

    #panel {
      position: fixed;
      top: 50%;
      right: 20px;
      transform: translateY(-50%) translateX(420px);
      width: 380px;
      max-height: 90vh;
      background: #fff;
      border-radius: 16px;
      box-shadow: 0 8px 40px rgba(0,0,0,0.2), 0 2px 8px rgba(0,0,0,0.1);
      z-index: 2147483647;
      overflow: hidden;
      display: flex;
      flex-direction: column;
      transition: transform 0.3s cubic-bezier(0.34, 1.56, 0.64, 1);
    }
    #panel.open { transform: translateY(-50%) translateX(0); }

    .header {
      display: flex;
      align-items: center;
      gap: 10px;
      padding: 14px 16px;
      background: linear-gradient(135deg, #FE2C55, #ff5c7a);
      color: white;
      flex-shrink: 0;
    }
    .header .logo { font-size: 18px; font-weight: 900; letter-spacing: -0.5px; }
    .header .title { flex: 1; font-size: 13px; font-weight: 700; }
    .close-btn {
      background: rgba(255,255,255,0.2);
      border: none;
      color: white;
      width: 28px;
      height: 28px;
      border-radius: 50%;
      cursor: pointer;
      font-size: 16px;
      display: flex;
      align-items: center;
      justify-content: center;
      transition: background 0.15s;
      flex-shrink: 0;
    }
    .close-btn:hover { background: rgba(255,255,255,0.35); }

    .video-preview {
      display: flex;
      gap: 10px;
      padding: 12px 16px;
      border-bottom: 1px solid #f0f0f0;
      flex-shrink: 0;
    }
    .thumb {
      width: 52px;
      height: 68px;
      border-radius: 8px;
      object-fit: cover;
      background: #f5f5f5;
      flex-shrink: 0;
    }
    .thumb-placeholder {
      width: 52px;
      height: 68px;
      border-radius: 8px;
      background: linear-gradient(135deg, #FE2C55 0%, #ff7093 100%);
      display: flex;
      align-items: center;
      justify-content: center;
      flex-shrink: 0;
    }
    .video-meta { flex: 1; min-width: 0; }
    .video-title { font-size: 12px; font-weight: 600; color: #111; line-height: 1.4; margin-bottom: 4px; display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; }
    .video-author { font-size: 11px; color: #888; }
    .url-badge { display: inline-flex; align-items: center; gap: 4px; margin-top: 5px; font-size: 10px; font-weight: 600; color: #10b981; background: #ecfdf5; padding: 2px 7px; border-radius: 20px; }

    .section { padding: 10px 16px; }
    .label { font-size: 11px; font-weight: 700; color: #555; margin-bottom: 6px; display: block; }

    textarea {
      width: 100%;
      padding: 9px 12px;
      border: 1.5px solid #e5e7eb;
      border-radius: 10px;
      font-size: 13px;
      resize: none;
      outline: none;
      transition: border-color 0.15s;
      font-family: inherit;
      color: #111;
      background: #fafafa;
    }
    textarea:focus { border-color: #FE2C55; background: #fff; }

    .accounts-list {
      max-height: 200px;
      overflow-y: auto;
      display: flex;
      flex-direction: column;
      gap: 5px;
      padding-right: 2px;
    }
    .accounts-list::-webkit-scrollbar { width: 4px; }
    .accounts-list::-webkit-scrollbar-track { background: transparent; }
    .accounts-list::-webkit-scrollbar-thumb { background: #ddd; border-radius: 2px; }

    .acc-item {
      display: flex;
      align-items: center;
      gap: 9px;
      padding: 9px 10px;
      border-radius: 10px;
      border: 1.5px solid #f0f0f0;
      cursor: pointer;
      transition: all 0.15s;
      background: #fafafa;
      user-select: none;
    }
    .acc-item:hover { border-color: #fca5a5; background: #fff5f5; }
    .acc-item.selected { border-color: #1877f2; background: #eff6ff; }

    .acc-item input[type=checkbox] { accent-color: #1877f2; width: 15px; height: 15px; flex-shrink: 0; cursor: pointer; }
    .acc-avatar { width: 30px; height: 30px; border-radius: 50%; object-fit: cover; background: #dbeafe; flex-shrink: 0; display: flex; align-items: center; justify-content: center; font-size: 13px; font-weight: 700; color: #1877f2; }
    .acc-name { font-size: 12px; font-weight: 600; color: #1a1a1a; flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    .acc-type { font-size: 10px; color: #999; }

    .no-accounts { text-align: center; padding: 16px; color: #aaa; font-size: 12px; background: #fafafa; border-radius: 10px; }

    .select-all-row {
      display: flex;
      justify-content: space-between;
      align-items: center;
      margin-bottom: 6px;
    }
    .select-all-btn {
      font-size: 11px;
      color: #FE2C55;
      background: none;
      border: none;
      cursor: pointer;
      font-weight: 700;
      padding: 0;
    }
    .count-badge { font-size: 11px; color: #888; }

    .clone-btn {
      width: 100%;
      padding: 13px;
      background: linear-gradient(135deg, #FE2C55, #e0254a);
      color: white;
      border: none;
      border-radius: 12px;
      font-size: 14px;
      font-weight: 800;
      cursor: pointer;
      display: flex;
      align-items: center;
      justify-content: center;
      gap: 8px;
      transition: all 0.15s;
      letter-spacing: 0.3px;
    }
    .clone-btn:hover:not(:disabled) { transform: translateY(-1px); box-shadow: 0 4px 16px rgba(254,44,85,0.4); }
    .clone-btn:active:not(:disabled) { transform: translateY(0); }
    .clone-btn:disabled { opacity: 0.6; cursor: not-allowed; }

    .error { background: #fff1f2; border: 1px solid #fca5a5; color: #dc2626; font-size: 12px; padding: 8px 12px; border-radius: 8px; margin-bottom: 8px; }
    .success { background: #f0fdf4; border: 1px solid #86efac; color: #16a34a; font-size: 12px; padding: 8px 12px; border-radius: 8px; margin-bottom: 8px; }

    .spinner { width: 16px; height: 16px; border: 2.5px solid rgba(255,255,255,0.4); border-top-color: white; border-radius: 50%; animation: spin 0.7s linear infinite; }
    @keyframes spin { to { transform: rotate(360deg); } }

    .footer { padding: 12px 16px 16px; flex-shrink: 0; }

    .overlay {
      position: fixed;
      inset: 0;
      z-index: 2147483640;
      background: rgba(0,0,0,0);
    }
  `;

  const container = document.createElement('div');
  container.innerHTML = `
    <div class="overlay" id="overlay" style="display:none"></div>
    <div id="panel">
      <div class="header">
        <span class="logo">▶ VCB</span>
        <span class="title">Clone TikTok → Facebook</span>
        <button class="close-btn" id="close-btn">✕</button>
      </div>

      <div class="video-preview" id="video-preview">
        <div class="thumb-placeholder" id="thumb-placeholder">
          <svg width="20" height="20" viewBox="0 0 24 24" fill="white">
            <path d="M19.59 6.69a4.83 4.83 0 01-3.77-4.25V2h-3.45v13.67a2.89 2.89 0 01-2.88 2.5 2.89 2.89 0 01-2.89-2.89 2.89 2.89 0 012.89-2.89c.28 0 .54.04.79.1V9.01a6.34 6.34 0 106.33 6.35V8.69a8.27 8.27 0 004.84 1.55V6.78a4.85 4.85 0 01-1.07-.09z"/>
          </svg>
        </div>
        <img class="thumb" id="thumb" style="display:none" />
        <div class="video-meta">
          <div class="video-title" id="video-title">Đang tải thông tin video...</div>
          <div class="video-author" id="video-author"></div>
          <div class="url-badge" id="url-badge" style="display:none">
            <svg width="10" height="10" viewBox="0 0 20 20" fill="currentColor"><path fill-rule="evenodd" d="M10 18a8 8 0 100-16 8 8 0 000 16zm3.707-9.293a1 1 0 00-1.414-1.414L9 10.586 7.707 9.293a1 1 0 00-1.414 1.414l2 2a1 1 0 001.414 0l4-4z" clip-rule="evenodd" /></svg>
            Đã đọc video URL
          </div>
        </div>
      </div>

      <div class="section">
        <span class="label">Caption Facebook</span>
        <textarea id="caption" rows="2" placeholder="Nhập caption cho bài đăng..."></textarea>
      </div>

      <div class="section" style="padding-top: 4px; padding-bottom: 4px; flex: 1; overflow: hidden; display: flex; flex-direction: column;">
        <div class="select-all-row">
          <span class="label" style="margin-bottom:0">Đăng lên <span class="count-badge" id="count-badge"></span></span>
          <button class="select-all-btn" id="select-all-btn">Chọn tất cả</button>
        </div>
        <div class="accounts-list" id="accounts-list">
          <div class="no-accounts">Đang tải danh sách trang...</div>
        </div>
      </div>

      <div class="footer">
        <div id="status-msg"></div>
        <button class="clone-btn" id="clone-btn" disabled>
          <svg width="16" height="16" viewBox="0 0 24 24" fill="white"><path d="M19.59 6.69a4.83 4.83 0 01-3.77-4.25V2h-3.45v13.67a2.89 2.89 0 01-2.88 2.5 2.89 2.89 0 01-2.89-2.89 2.89 2.89 0 012.89-2.89c.28 0 .54.04.79.1V9.01a6.34 6.34 0 106.33 6.35V8.69a8.27 8.27 0 004.84 1.55V6.78a4.85 4.85 0 01-1.07-.09z"/></svg>
          Clone & Đăng Facebook
        </button>
      </div>
    </div>
  `;

  shadowRoot.appendChild(style);
  shadowRoot.appendChild(container);
  panel = shadowRoot.getElementById('panel');

  // Events
  shadowRoot.getElementById('close-btn')!.onclick = closePanel;
  shadowRoot.getElementById('overlay')!.onclick = closePanel;
  shadowRoot.getElementById('select-all-btn')!.onclick = toggleSelectAll;
  shadowRoot.getElementById('clone-btn')!.onclick = handleClone;
}

function openPanel(info: VideoInfo) {
  currentVideo = info;
  if (!shadowRoot || !panel) return;

  // Update video info UI
  const title = shadowRoot.getElementById('video-title')!;
  const author = shadowRoot.getElementById('video-author')!;
  const thumb = shadowRoot.getElementById('thumb') as HTMLImageElement;
  const placeholder = shadowRoot.getElementById('thumb-placeholder')!;
  const urlBadge = shadowRoot.getElementById('url-badge')!;
  const caption = shadowRoot.getElementById('caption') as HTMLTextAreaElement;

  title.textContent = info.title || '(Chưa có tiêu đề)';
  author.textContent = info.author ? `@${info.author}` : '';
  caption.value = info.title || '';

  if (info.thumbnailUrl) {
    thumb.src = info.thumbnailUrl;
    thumb.style.display = 'block';
    placeholder.style.display = 'none';
  } else {
    thumb.style.display = 'none';
    placeholder.style.display = 'flex';
  }

  urlBadge.style.display = info.downloadUrl ? 'inline-flex' : 'none';

  // Render accounts
  renderAccounts();

  // Show panel + overlay
  shadowRoot.getElementById('overlay')!.style.display = 'block';
  panel.classList.add('open');
  shadowRoot.getElementById('status-msg')!.innerHTML = '';
  updateCloneBtn();

  // Focus caption
  setTimeout(() => caption.focus(), 350);
}

function closePanel() {
  panel?.classList.remove('open');
  if (shadowRoot) {
    shadowRoot.getElementById('overlay')!.style.display = 'none';
    shadowRoot.getElementById('status-msg')!.innerHTML = '';
  }
  currentVideo = null;
}

function renderAccounts() {
  const list = shadowRoot?.getElementById('accounts-list');
  const badge = shadowRoot?.getElementById('count-badge');
  if (!list) return;

  if (fbAccounts.length === 0) {
    list.innerHTML = '<div class="no-accounts">Chưa có trang Facebook nào.<br>Kết nối trong app trước.</div>';
    if (badge) badge.textContent = '';
    return;
  }

  if (badge) badge.textContent = `(${selectedIds.size}/${fbAccounts.length})`;

  list.innerHTML = fbAccounts.map(acc => {
    const isSelected = selectedIds.has(acc.id);
    const initial = acc.name.charAt(0).toUpperCase();
    const label = platformLabel(acc);
    const color = platformColor(acc.platform);
    return `
      <label class="acc-item ${isSelected ? 'selected' : ''}" data-id="${acc.id}">
        <input type="checkbox" ${isSelected ? 'checked' : ''} data-id="${acc.id}" />
        ${acc.avatar_url
          ? `<img class="acc-avatar" src="${acc.avatar_url}" />`
          : `<div class="acc-avatar">${initial}</div>`
        }
        <div style="flex:1;min-width:0">
          <div class="acc-name">${acc.name}</div>
          <div class="acc-type"><span style="display:inline-block;width:7px;height:7px;border-radius:50%;background:${color};margin-right:5px;vertical-align:middle"></span>${label}</div>
        </div>
      </label>
    `;
  }).join('');

  // Bind checkbox events
  list.querySelectorAll<HTMLInputElement>('input[type=checkbox]').forEach(cb => {
    cb.addEventListener('change', () => {
      const id = cb.dataset.id!;
      if (cb.checked) selectedIds.add(id);
      else selectedIds.delete(id);
      cb.closest('.acc-item')?.classList.toggle('selected', cb.checked);
      if (badge) badge.textContent = `(${selectedIds.size}/${fbAccounts.length})`;
      updateCloneBtn();
    });
  });
}

function toggleSelectAll() {
  const allSelected = selectedIds.size === fbAccounts.length;
  if (allSelected) {
    selectedIds.clear();
  } else {
    fbAccounts.forEach(a => selectedIds.add(a.id));
  }
  renderAccounts();
  updateCloneBtn();

  const btn = shadowRoot?.getElementById('select-all-btn');
  if (btn) btn.textContent = selectedIds.size === fbAccounts.length ? 'Bỏ chọn tất cả' : 'Chọn tất cả';
}

function updateCloneBtn() {
  const btn = shadowRoot?.getElementById('clone-btn') as HTMLButtonElement;
  if (btn) btn.disabled = selectedIds.size === 0 || !currentVideo;
}

// ── Clone ──────────────────────────────────────────────────────────────────

async function handleClone() {
  if (!currentVideo || selectedIds.size === 0) return;

  const caption = (shadowRoot?.getElementById('caption') as HTMLTextAreaElement)?.value?.trim() || '';
  const btn = shadowRoot?.getElementById('clone-btn') as HTMLButtonElement;
  const statusEl = shadowRoot?.getElementById('status-msg')!;

  btn.disabled = true;
  btn.innerHTML = '<div class="spinner"></div> Đang clone...';
  statusEl.innerHTML = '';

  try {
    const payload = {
      tiktokUrl: currentVideo.pageUrl,
      caption,
      accountIds: Array.from(selectedIds),
      videoUrl: currentVideo.downloadUrl || undefined,
      thumbnailUrl: currentVideo.thumbnailUrl || undefined,
      originalTitle: currentVideo.title || undefined,
    };

    const res = await chrome.runtime.sendMessage({ type: 'CLONE_VIDEO_WITH_SETTINGS', payload });

    if (res?.error) throw new Error(res.error);

    const count = res.jobIds?.length || selectedIds.size;
    statusEl.innerHTML = `<div class="success">✅ Đã queue ${count} bài đăng lên Facebook!</div>`;
    btn.innerHTML = `<svg width="16" height="16" viewBox="0 0 20 20" fill="white"><path fill-rule="evenodd" d="M10 18a8 8 0 100-16 8 8 0 000 16zm3.707-9.293a1 1 0 00-1.414-1.414L9 10.586 7.707 9.293a1 1 0 00-1.414 1.414l2 2a1 1 0 001.414 0l4-4z" clip-rule="evenodd" /></svg> Thành công!`;

    setTimeout(() => {
      closePanel();
      btn.innerHTML = `<svg width="16" height="16" viewBox="0 0 24 24" fill="white"><path d="M19.59 6.69a4.83 4.83 0 01-3.77-4.25V2h-3.45v13.67a2.89 2.89 0 01-2.88 2.5 2.89 2.89 0 01-2.89-2.89 2.89 2.89 0 012.89-2.89c.28 0 .54.04.79.1V9.01a6.34 6.34 0 106.33 6.35V8.69a8.27 8.27 0 004.84 1.55V6.78a4.85 4.85 0 01-1.07-.09z"/></svg> Clone & Đăng Facebook`;
      btn.disabled = false;
    }, 2000);

  } catch (err: any) {
    statusEl.innerHTML = `<div class="error">❌ ${err.message || 'Lỗi không xác định'}</div>`;
    btn.innerHTML = `<svg width="16" height="16" viewBox="0 0 24 24" fill="white"><path d="M19.59 6.69a4.83 4.83 0 01-3.77-4.25V2h-3.45v13.67a2.89 2.89 0 01-2.88 2.5 2.89 2.89 0 01-2.89-2.89 2.89 2.89 0 012.89-2.89c.28 0 .54.04.79.1V9.01a6.34 6.34 0 106.33 6.35V8.69a8.27 8.27 0 004.84 1.55V6.78a4.85 4.85 0 01-1.07-.09z"/></svg> Clone & Đăng Facebook`;
    btn.disabled = false;
  }
}

// ── Start ──────────────────────────────────────────────────────────────────

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', init);
} else {
  init();
}
