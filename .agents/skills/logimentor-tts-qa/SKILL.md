---
name: logimentor-tts-qa
description: >-
  Runbook kiểm tra chất lượng giọng đọc AI (TTS) trên toàn bộ 7 nhóm ngành
  LogiMentor AI và xác minh API `/api/ai/tts` live trên Vercel sau khi sửa
  `app.js`, `data.js`, hoặc `api/ai/tts.js`.
---

# LogiMentor TTS QA & Live Verification

## Bước 1: Kiểm tra cú pháp & chuẩn hóa văn bản 7 ngành
1. Chạy `node --check app.js` và `node --check api/ai/tts.js`.
2. Dùng `@' ... '@ | node` chạy `prepareCleanSpokenScript` qua toàn bộ `spoken_vi` và `spoken_probe_vi` của 7 ngành (`tms`, `wms`, `last_mile`, `customs`, `supply_chain`, `ba`, `sales_logistics`), đảm bảo:
   - Không còn từ viết tắt tiếng Anh chưa Việt hóa trong luồng VI.
   - Không có chữ viết thường ngay sau `. `, `! `, `? `.

## Bước 2: Cập nhật cache & đẩy code
1. Nâng `?v=` của file đã sửa trong `index.html`.
2. Chỉ stage các file code sạch (tránh `*.docx`, `.env.local`, `VietNote/`), chạy `git pull --rebase origin master` rồi `git push origin master`.

## Bước 3: Xác minh live trên Vercel
1. Kiểm tra `https://logimentor-ai.vercel.app/index.html` đã phục vụ đúng `?v=` mới.
2. Gọi `POST https://logimentor-ai.vercel.app/api/ai/tts` với cụm câu đầu của 7 ngành (VI) + 1 mẫu EN + 1 mẫu ZH; xác nhận toàn bộ trả `HTTP 200` và `buffer.byteLength > 100000`.
