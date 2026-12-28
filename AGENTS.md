# LogiMentor AI — Workspace Rules

## 1. Ngôn ngữ hiển thị vs. Giọng đọc (TTS)
- **Hiển thị UI (`question_text`, case board)**: Giữ nguyên thuật ngữ Logistics quốc tế chuẩn (`CIF`, `FOB`, `O/F`, `MAWB/HAWB`, `THC`, `CIC`, `SCSC`, `TCS`, `Shipper`).
- **Văn bản đọc (`spoken_vi`, `spoken_probe_vi`, `prepareCleanSpokenScript`)**:
  - Chuyển sang cách diễn đạt tiếng Việt tự nhiên; **không** dùng tiếng lóng phiên âm như `"Xi-đúp"`, `"Ép-o-bê"`.
  - Trong `prepareCleanSpokenScript`, thay dấu hai chấm ngoài định dạng giờ (`08:00`) bằng `", "` thay vì `". "` để giữ nhịp nối tự nhiên, và viết hoa chữ cái ngay sau `. `, `! `, `? `.

## 2. Giọng đọc Studio & Tối ưu Quota
- **Khóa giới tính Mentor theo cấp độ**: `Intern/Fresher` → Nữ (`Aoede`); `Junior`/`Senior` → Nam (`Charon`/`Orus`), đồng bộ xuyên suốt giữa Gemini TTS và kênh fallback.
- **Tách cụm câu & Prefetch**: Luôn tách văn bản dài qua `buildStudioSentenceChunks` (≤215 ký tự với VI/EN, ≤95 ký tự với ZH). Khi tải trước (`prefetchNextQuestionStudioAudio`), chỉ tải **cụm đầu tiên (`chunk 0`)** để khớp `cacheKey` và tránh timeout/lãng phí quota.
- **Đa key dự phòng**: Hỗ trợ pool `GEMINI_API_KEY`, `GEMINI_API_KEYS`, `GEMINI_API_KEY_2`, `GEMINI_API_KEY_3` trong `api/ai/tts.js`.

## 3. Giao diện, Cache & Git Safety
- Khi sửa `app.js`, `data.js`, hoặc `styles.css`, luôn nâng query string `?v=YYYYMMDDx` trong `index.html`.
- Khi chỉnh CSS, kiểm tra tương phản ở cả Light Mode và Dark Mode (`[data-theme="dark"]`).
- **Không** commit `*.docx`, `.env.local`, hoặc `VietNote/`.
- Trước khi commit, chạy `node --check` cho mọi file `.js` đã sửa. Trên Windows PowerShell 5.1, truyền script Node nhiều dòng qua `@' ... '@ | node` thay vì `node -e '...'`.

## 4. Chủ động Tự phát hiện & Sửa lỗi (Proactive Self-Healing)
- Trong mọi lần làm việc, khi phát hiện bất kỳ lỗi tiềm ẩn hoặc lỗi thực tế nào (UI, Dark Mode, Mobile, TTS/STT, đồng bộ điểm Supabase/Cổng Giảng viên, timeout, rate-limit), **tự động sửa triệt để, kiểm thử `node --check` / E2E và deploy ngay** mà không dừng lại hỏi xin phép người dùng đối với các bản vá giúp hệ thống vận hành trơn tru.
- Chỉ hỏi ý kiến người dùng khi có quyết định liên quan đến chi phí phát sinh hoặc thay đổi lớn về định hướng nghiệp vụ/giao diện.
