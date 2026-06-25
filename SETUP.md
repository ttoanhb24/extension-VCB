# VCB TikTok Clone Extension

## Build

```bash
cd AutomationGenVideo_Extension
npm install
npm run build   # output → dist/
```

## Cài đặt vào Chrome

1. Mở Chrome → `chrome://extensions`
2. Bật **Developer mode** (góc phải trên)
3. Nhấn **Load unpacked** → chọn thư mục `dist/`

## Cấu hình lần đầu

1. Click icon extension → màn hình **Cài đặt** hiện ra
2. Nhập **API URL**: địa chỉ BE server (vd: `https://api.yourdomain.com`)
3. Nhập **API Token**: mở app web → F12 → Console → gõ `localStorage.getItem('auth_token')`
4. Nhấn **Lưu cài đặt**

## Sử dụng

1. Đăng video lên TikTok như thường
2. Vào trang video TikTok vừa đăng (URL dạng `tiktok.com/@user/video/123`)
3. Click icon extension → extension tự đọc video
4. Chọn Facebook Pages muốn đăng
5. Chỉnh caption nếu cần
6. Nhấn **Clone & Đăng**

## Luồng kỹ thuật

```
TikTok page
  └─ content.ts     đọc __NEXT_DATA__ / SIGI_STATE → lấy downloadUrl
       ↓ chrome.runtime.sendMessage
  popup/App.tsx     hiển thị preview + form chọn pages
       ↓ chrome.runtime.sendMessage(CLONE_VIDEO)
  background/service-worker.ts
       ↓ POST /social/tiktok-clone
  BE: TiktokCloneService
       ↓ download video → Drive → QueueService.enqueue()
  Facebook Publisher (queue worker)
```
