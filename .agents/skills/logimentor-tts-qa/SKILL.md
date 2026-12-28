---
name: logimentor-tts-qa
description: >-
  Runbook kiểm tra toàn diện sức khỏe hệ thống, chất lượng giọng đọc AI (TTS)
  trên 7 nhóm ngành LogiMentor AI và xác minh các API live trên Vercel sau khi
  sửa code hoặc trước giờ lớp học 40-50 sinh viên chạy thử.
---

# LogiMentor Full-Stack & TTS Live QA Runbook

## Bước 1: Kiểm tra cú pháp & chuẩn hóa kịch bản nói 7 ngành
1. Chạy `node --check` cho `app.js`, `data.js`, `live-voice.js`, và toàn bộ `api/**/*.js`.
2. Dùng `@' ... '@ | node` kiểm tra toàn bộ `spoken_vi` và `spoken_probe_vi` của 7 ngành (`tms`, `wms`, `last_mile`, `customs`, `supply_chain`, `logistics_ba`, `sales_logistics`), đảm bảo:
   - Không có từ lóng phiên âm (`"Xi-đúp"`, `"Ép-o-bê"`, `"giờ cắt máng"`).
   - Không còn từ viết tắt tiếng Anh thô (`FOB`, `CIF`, `MAWB`, `DEM/DET`, `FEFO`...) chưa chuyển sang cách đọc tự nhiên trong `spoken_vi`.

## Bước 2: Cập nhật cache & đẩy code an toàn
1. Nâng query string `?v=YYYYMMDDx` của các file đã sửa trong `index.html`.
2. Kiểm tra `git status -s` (tuyệt đối không stage `*.docx`, `.env.local`, `VietNote/`), commit và `git push origin master`.

## Bước 3: Xác minh live trên Vercel (bật `ipv4first` trên Windows)
Trong script Node kiểm thử live, luôn đặt `require("dns").setDefaultResultOrder("ipv4first")`:
1. **HTML Version & Status**: Xác nhận `https://logimentor-ai.vercel.app` phục vụ đúng `?v=` mới và `GET /api/ai/status` trả `HTTP 200` (`ok: true`).
2. **TTS Đa vùng miền & Đa ngôn ngữ**: Gọi `POST /api/ai/tts` với mẫu Tiếng Việt (`dialect: "north"` & `"south"`), Tiếng Anh (`en`), Tiếng Trung (`zh`):
   - Xác nhận `HTTP 200`, kiểm tra header `X-TTS-Provider` / `X-Gemini-Voice`.
   - Ngưỡng dung lượng hợp lệ: `byteLength > 15000` cho MP3 (`VieNeu v4` / `ElevenLabs` / `Edge Neural`) hoặc `> 80000` cho WAV (`Gemini 3.8 TTS`).
3. **Các API Hội thoại, Chấm điểm, CV & Cloud Sync**:
   - `POST /api/ai/voice-turn` → `HTTP 200`, phản hồi JSON hợp lệ.
   - `POST /api/ai/score-session` → `HTTP 200`, trả đủ `total_score`, `radar_scores`, `cheating_risk_level`.
   - `POST /api/ai/analyze-cv` → `HTTP 200`, tạo được câu hỏi cá nhân hóa.
   - `POST /api/sessions` (bắt buộc truyền `class_code: "__QA_TEST__"` để không lẫn vào danh sách lớp thật) → `HTTP 201`.
