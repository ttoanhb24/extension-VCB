import { useState, useEffect, useCallback } from 'react';

// ── Types ──────────────────────────────────────────────────────────────────

interface Settings {
  apiBase: string;
  token: string;
}

interface FbAccount {
  id: string;
  name: string;
  platform: string;
  avatar_url?: string;
  extra_data?: { type?: string; pageId?: string };
}

interface VideoData {
  videoId: string;
  pageUrl: string;
  title: string;
  author: string;
  thumbnailUrl: string;
  playUrl: string;
  downloadUrl: string;
  duration: number;
}

type Screen = 'settings' | 'main' | 'posting' | 'done';

// ── Helpers ────────────────────────────────────────────────────────────────

function msg<T = any>(message: Record<string, any>): Promise<T> {
  return chrome.runtime.sendMessage(message);
}

const PLATFORM_LABEL: Record<string, string> = {
  FACEBOOK: 'Facebook', INSTAGRAM: 'Instagram', YOUTUBE: 'YouTube', THREADS: 'Threads',
};
const PLATFORM_COLOR: Record<string, string> = {
  FACEBOOK: '#1877f2', INSTAGRAM: '#E1306C', YOUTUBE: '#FF0000', THREADS: '#111111',
};
function platformInfo(acc: FbAccount): { label: string; color: string } {
  const p = acc.platform || '';
  let label = PLATFORM_LABEL[p] || p;
  if (p === 'FACEBOOK' && acc.extra_data?.type === 'page') label = 'Facebook Page';
  return { label, color: PLATFORM_COLOR[p] || '#888888' };
}

// ── App ────────────────────────────────────────────────────────────────────

export default function App() {
  const [screen, setScreen] = useState<Screen>('main');
  const [settings, setSettings] = useState<Settings>({ apiBase: '', token: '' });
  const [settingsDraft, setSettingsDraft] = useState<Settings>({ apiBase: '', token: '' });
  const [videoData, setVideoData] = useState<VideoData | null>(null);
  const [accounts, setAccounts] = useState<FbAccount[]>([]);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [caption, setCaption] = useState('');
  const [loading, setLoading] = useState(false);
  const [status, setStatus] = useState('');
  const [error, setError] = useState('');
  const [jobIds, setJobIds] = useState<string[]>([]);
  const [currentTabUrl, setCurrentTabUrl] = useState('');

  // Load settings + video data khi mở popup
  useEffect(() => {
    (async () => {
      const saved = await msg<Settings>({ type: 'GET_SETTINGS' });
      setSettings(saved);
      setSettingsDraft(saved);

      if (!saved.token || !saved.apiBase) {
        setScreen('settings');
        return;
      }

      // Lấy tab hiện tại
      const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
      const tabUrl = tab?.url || '';
      setCurrentTabUrl(tabUrl);

      const isTiktok = /tiktok\.com/.test(tabUrl);
      if (!isTiktok) {
        setStatus('Mở trang video TikTok để bắt đầu clone.');
        return;
      }

      setLoading(true);
      setStatus('Đang đọc thông tin video...');

      // Yêu cầu content script đọc video từ page
      try {
        const res = await chrome.tabs.sendMessage(tab.id!, { type: 'GET_CURRENT_VIDEO' });
        if (res?.data) {
          setVideoData(res.data);
          setCaption(res.data.title || '');
          setStatus('');
        } else {
          // Không có data từ content script → dùng URL trực tiếp
          const preview = await msg({ type: 'GET_TIKTOK_PREVIEW', token: saved.token, tiktokUrl: tabUrl });
          if (!preview.error) {
            setVideoData({
              videoId: preview.videoId || '',
              pageUrl: tabUrl,
              title: preview.title || '',
              author: preview.author || '',
              thumbnailUrl: preview.thumbnailUrl || '',
              playUrl: '',
              downloadUrl: '',
              duration: 0,
            });
            setCaption(preview.title || '');
          }
          setStatus(preview.error ? `Không đọc được video: ${preview.error}` : '');
        }
      } catch {
        setStatus('Không giao tiếp được với trang TikTok. Thử reload trang.');
      }

      // Load danh sách account (mọi nền tảng) + bộ mặc định
      const res = await msg({ type: 'GET_ACCOUNTS', token: saved.token });
      if (res.accounts) {
        setAccounts(res.accounts);
        // Không auto-chọn — người dùng tự tick mỗi lần
        setSelectedIds(new Set());
      }

      setLoading(false);
    })();
  }, []);

  const saveSettings = async () => {
    await msg({ type: 'SAVE_SETTINGS', payload: settingsDraft });
    setSettings(settingsDraft);
    setScreen('main');
    window.location.reload();
  };

  const toggleAccount = (id: string) => {
    setSelectedIds(prev => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const handlePost = async () => {
    if (selectedIds.size === 0) { setError('Chọn ít nhất 1 trang để đăng'); return; }
    if (!caption.trim()) { setError('Nhập caption cho bài đăng'); return; }
    setError('');
    setScreen('posting');
    setStatus('Đang clone video và đăng lên Facebook...');

    const payload = {
      tiktokUrl: videoData?.pageUrl || currentTabUrl,
      caption: caption.trim(),
      accountIds: Array.from(selectedIds),
      videoUrl: videoData?.downloadUrl || videoData?.playUrl || undefined,
      thumbnailUrl: videoData?.thumbnailUrl || undefined,
      originalTitle: videoData?.title || undefined,
    };

    const result = await msg({ type: 'CLONE_VIDEO', token: settings.token, payload });

    if (result.error) {
      setError(result.error);
      setScreen('main');
    } else {
      setJobIds(result.jobIds || []);
      setScreen('done');
    }
  };

  // ── Screens ──────────────────────────────────────────────────────────────

  if (screen === 'settings') {
    return (
      <div className="p-4 w-[380px]">
        <div className="flex items-center gap-2 mb-4">
          <TiktokIcon />
          <h1 className="text-base font-bold text-gray-900">Cài đặt VCB Extension</h1>
        </div>
        <div className="space-y-3">
          <div>
            <label className="text-xs font-semibold text-gray-600 mb-1 block">API URL (BE server)</label>
            <input
              type="text"
              value={settingsDraft.apiBase}
              onChange={e => setSettingsDraft(p => ({ ...p, apiBase: e.target.value.trim() }))}
              placeholder="https://api.yourdomain.com"
              className="w-full px-3 py-2 text-sm border border-gray-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-tiktok-red"
            />
          </div>
          <div>
            <label className="text-xs font-semibold text-gray-600 mb-1 block">
              API Token{' '}
              <span className="font-normal text-gray-400">(copy từ localStorage của app)</span>
            </label>
            <input
              type="password"
              value={settingsDraft.token}
              onChange={e => setSettingsDraft(p => ({ ...p, token: e.target.value.trim() }))}
              placeholder="eyJhbGciO..."
              className="w-full px-3 py-2 text-sm border border-gray-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-tiktok-red font-mono"
            />
            <p className="text-xs text-gray-400 mt-1">
              Mở DevTools (F12) → Console → gõ: <code className="bg-gray-100 px-1 rounded">localStorage.getItem('auth_token')</code>
            </p>
          </div>
          <button
            onClick={saveSettings}
            disabled={!settingsDraft.apiBase || !settingsDraft.token}
            className="w-full py-2.5 bg-tiktok-red text-white text-sm font-bold rounded-xl hover:bg-red-600 transition-colors disabled:opacity-50"
          >
            Lưu cài đặt
          </button>
        </div>
      </div>
    );
  }

  if (screen === 'posting') {
    return (
      <div className="p-6 w-[380px] flex flex-col items-center justify-center gap-4 min-h-[180px]">
        <div className="w-8 h-8 border-4 border-tiktok-red border-t-transparent rounded-full animate-spin" />
        <p className="text-sm font-semibold text-gray-700 text-center">{status}</p>
        <p className="text-xs text-gray-400 text-center">Đang upload lên Drive và queue đăng {selectedIds.size} trang...</p>
      </div>
    );
  }

  if (screen === 'done') {
    return (
      <div className="p-6 w-[380px] flex flex-col items-center gap-4 min-h-[180px]">
        <div className="w-12 h-12 bg-green-100 rounded-full flex items-center justify-center">
          <svg className="w-6 h-6 text-green-600" fill="none" viewBox="0 0 24 24" stroke="currentColor">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" />
          </svg>
        </div>
        <div className="text-center">
          <p className="font-bold text-gray-900 text-sm">Clone thành công!</p>
          <p className="text-xs text-gray-500 mt-1">
            Đã queue <strong>{jobIds.length}</strong> bài đăng — video đang upload lên các trang Facebook.
          </p>
        </div>
        <div className="flex gap-2 w-full">
          <button
            onClick={() => { setScreen('main'); setJobIds([]); }}
            className="flex-1 py-2 text-sm font-semibold text-gray-600 bg-gray-100 hover:bg-gray-200 rounded-xl transition-colors"
          >
            Clone thêm
          </button>
          <button
            onClick={() => chrome.tabs.create({ url: `${settings.apiBase?.replace('/api', '')}/dashboard/social/history` })}
            className="flex-1 py-2 text-sm font-semibold text-white bg-tiktok-red hover:bg-red-600 rounded-xl transition-colors"
          >
            Xem lịch sử
          </button>
        </div>
      </div>
    );
  }

  // ── Main Screen ───────────────────────────────────────────────────────────

  const isTiktok = /tiktok\.com/.test(currentTabUrl);

  return (
    <div className="w-[380px] bg-white">
      {/* Header */}
      <div className="flex items-center justify-between px-4 py-3 border-b border-gray-100">
        <div className="flex items-center gap-2">
          <TiktokIcon />
          <span className="font-bold text-gray-900 text-sm">TikTok → Facebook</span>
        </div>
        <button
          onClick={() => setScreen('settings')}
          className="text-gray-400 hover:text-gray-600 transition-colors"
          title="Cài đặt"
        >
          <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M10.325 4.317c.426-1.756 2.924-1.756 3.35 0a1.724 1.724 0 002.573 1.066c1.543-.94 3.31.826 2.37 2.37a1.724 1.724 0 001.065 2.572c1.756.426 1.756 2.924 0 3.35a1.724 1.724 0 00-1.066 2.573c.94 1.543-.826 3.31-2.37 2.37a1.724 1.724 0 00-2.572 1.065c-.426 1.756-2.924 1.756-3.35 0a1.724 1.724 0 00-2.573-1.066c-1.543.94-3.31-.826-2.37-2.37a1.724 1.724 0 00-1.065-2.572c-1.756-.426-1.756-2.924 0-3.35a1.724 1.724 0 001.066-2.573c-.94-1.543.826-3.31 2.37-2.37.996.608 2.296.07 2.572-1.065z" />
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 12a3 3 0 11-6 0 3 3 0 016 0z" />
          </svg>
        </button>
      </div>

      {/* Not on TikTok */}
      {!isTiktok && (
        <div className="px-4 py-8 text-center text-gray-400">
          <TiktokIcon className="mx-auto mb-2 opacity-30 w-8 h-8" />
          <p className="text-sm font-semibold">Mở trang video TikTok</p>
          <p className="text-xs mt-1">để bắt đầu clone video</p>
        </div>
      )}

      {isTiktok && (
        <>
          {/* Video Preview */}
          {loading ? (
            <div className="px-4 py-4 flex items-center gap-3">
              <div className="w-5 h-5 border-2 border-tiktok-red border-t-transparent rounded-full animate-spin flex-shrink-0" />
              <p className="text-sm text-gray-500">Đang đọc video...</p>
            </div>
          ) : videoData ? (
            <div className="px-4 py-3 flex items-start gap-3 border-b border-gray-100">
              {videoData.thumbnailUrl ? (
                <img
                  src={videoData.thumbnailUrl}
                  alt=""
                  className="w-16 h-20 rounded-lg object-cover flex-shrink-0 bg-gray-100"
                  onError={e => { (e.target as HTMLImageElement).style.display = 'none'; }}
                />
              ) : (
                <div className="w-16 h-20 rounded-lg bg-gray-100 flex-shrink-0 flex items-center justify-center">
                  <TiktokIcon className="w-6 h-6 opacity-30" />
                </div>
              )}
              <div className="flex-1 min-w-0">
                <p className="text-xs font-semibold text-gray-900 line-clamp-2 leading-snug">
                  {videoData.title || '(Chưa có tiêu đề)'}
                </p>
                {videoData.author && (
                  <p className="text-xs text-gray-400 mt-1">@{videoData.author}</p>
                )}
                {videoData.downloadUrl && (
                  <span className="inline-flex items-center gap-1 mt-1.5 text-[10px] font-semibold text-green-600 bg-green-50 px-2 py-0.5 rounded-full">
                    <svg className="w-2.5 h-2.5" fill="currentColor" viewBox="0 0 20 20">
                      <path fillRule="evenodd" d="M10 18a8 8 0 100-16 8 8 0 000 16zm3.707-9.293a1 1 0 00-1.414-1.414L9 10.586 7.707 9.293a1 1 0 00-1.414 1.414l2 2a1 1 0 001.414 0l4-4z" clipRule="evenodd" />
                    </svg>
                    Đã đọc video URL
                  </span>
                )}
              </div>
            </div>
          ) : status ? (
            <div className="px-4 py-3 border-b border-gray-100">
              <p className="text-xs text-amber-600 bg-amber-50 px-3 py-2 rounded-lg">{status}</p>
            </div>
          ) : null}

          {/* Caption */}
          <div className="px-4 pt-3 pb-2">
            <label className="text-xs font-semibold text-gray-600 mb-1.5 block">Caption Facebook</label>
            <textarea
              value={caption}
              onChange={e => setCaption(e.target.value)}
              rows={3}
              placeholder="Nhập caption cho bài đăng Facebook..."
              className="w-full px-3 py-2 text-sm border border-gray-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-tiktok-red resize-none"
            />
          </div>

          {/* Account selector */}
          {accounts.length > 0 && (
            <div className="px-4 pb-3">
              <div className="flex items-center justify-between mb-2">
                <label className="text-xs font-semibold text-gray-600">
                  Đăng lên ({selectedIds.size}/{accounts.length})
                </label>
                <button
                  onClick={() => {
                    if (selectedIds.size === accounts.length) setSelectedIds(new Set());
                    else setSelectedIds(new Set(accounts.map(a => a.id)));
                  }}
                  className="text-xs text-tiktok-red hover:underline"
                >
                  {selectedIds.size === accounts.length ? 'Bỏ chọn tất cả' : 'Chọn tất cả'}
                </button>
              </div>
              <div className="space-y-1.5 max-h-[160px] overflow-y-auto pr-1">
                {accounts.map(acc => (
                  <label
                    key={acc.id}
                    className={`flex items-center gap-2.5 px-3 py-2.5 rounded-xl cursor-pointer border transition-all ${
                      selectedIds.has(acc.id)
                        ? 'border-blue-300 bg-blue-50'
                        : 'border-gray-100 hover:border-gray-200 bg-gray-50'
                    }`}
                  >
                    <input
                      type="checkbox"
                      checked={selectedIds.has(acc.id)}
                      onChange={() => toggleAccount(acc.id)}
                      className="accent-blue-600 w-3.5 h-3.5 flex-shrink-0"
                    />
                    {acc.avatar_url ? (
                      <img
                        src={acc.avatar_url}
                        alt=""
                        className="w-7 h-7 rounded-full object-cover flex-shrink-0 bg-gray-200"
                        onError={e => { (e.target as HTMLImageElement).style.display = 'none'; }}
                      />
                    ) : (
                      <div className="w-7 h-7 rounded-full bg-blue-100 flex-shrink-0 flex items-center justify-center text-xs font-bold text-blue-600">
                        {acc.name.charAt(0).toUpperCase()}
                      </div>
                    )}
                    <div className="flex-1 min-w-0">
                      <p className="text-xs font-semibold text-gray-900 truncate">{acc.name}</p>
                      <p className="text-[10px] text-gray-400 truncate flex items-center gap-1">
                        <span
                          className="inline-block w-1.5 h-1.5 rounded-full flex-shrink-0"
                          style={{ background: platformInfo(acc).color }}
                        />
                        {platformInfo(acc).label}
                      </p>
                    </div>
                  </label>
                ))}
              </div>
            </div>
          )}

          {accounts.length === 0 && !loading && (
            <div className="px-4 pb-3">
              <p className="text-xs text-gray-400 text-center bg-gray-50 px-3 py-3 rounded-xl">
                Chưa có tài khoản Facebook nào. Kết nối tài khoản trong app trước.
              </p>
            </div>
          )}

          {/* Error */}
          {error && (
            <div className="px-4 pb-2">
              <p className="text-xs text-red-600 bg-red-50 px-3 py-2 rounded-lg">{error}</p>
            </div>
          )}

          {/* Post button */}
          <div className="px-4 pb-4">
            <button
              onClick={handlePost}
              disabled={selectedIds.size === 0 || loading || !videoData}
              className="w-full py-3 bg-tiktok-red text-white text-sm font-bold rounded-xl hover:bg-red-600 active:scale-95 transition-all disabled:opacity-50 flex items-center justify-center gap-2"
            >
              <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M7 16a4 4 0 01-.88-7.903A5 5 0 1115.9 6L16 6a5 5 0 011 9.9M15 13l-3-3m0 0l-3 3m3-3v12" />
              </svg>
              Clone & Đăng {selectedIds.size > 0 ? `(${selectedIds.size} trang)` : ''}
            </button>
          </div>
        </>
      )}
    </div>
  );
}

// ── Icons ──────────────────────────────────────────────────────────────────

function TiktokIcon({ className = 'w-5 h-5' }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 24 24" fill="currentColor">
      <path d="M19.59 6.69a4.83 4.83 0 01-3.77-4.25V2h-3.45v13.67a2.89 2.89 0 01-2.88 2.5 2.89 2.89 0 01-2.89-2.89 2.89 2.89 0 012.89-2.89c.28 0 .54.04.79.1V9.01a6.33 6.33 0 00-.79-.05 6.34 6.34 0 00-6.34 6.34 6.34 6.34 0 006.34 6.34 6.34 6.34 0 006.33-6.34V8.69a8.27 8.27 0 004.84 1.55V6.78a4.85 4.85 0 01-1.07-.09z" />
    </svg>
  );
}
