# LogiMentor AI — Workspace Rules

## 1. Ngôn ngữ hiển thị vs. Giọng đọc (TTS)
- **Hiển thị UI (`question_text`, case board)**: Giữ nguyên thuật ngữ Logistics quốc tế chuẩn (`CIF`, `FOB`, `O/F`, `MAWB/HAWB`, `THC`, `CIC`, `SCSC`, `TCS`, `Shipper`).
- **Văn bản đọc (`spoken_vi`, `spoken_probe_vi`, `prepareCleanSpokenScript`)**:
  - Chuyển sang cách diễn đạt tiếng Việt tự nhiên; **không** dùng tiếng lóng phiên âm gạch ngang như `"Xi-đúp"`, `"Ép-o-bê"`, và **không** dịch `"Cut-off"` thành `"giờ cắt máng"` (dùng `"giờ chốt hạ hàng"`).
  - Trong `prepareCleanSpokenScript`, thay dấu hai chấm ngoài định dạng giờ (`08:00`) bằng `", "` thay vì `". "` để giữ nhịp nối tự nhiên, và viết hoa chữ cái ngay sau `. `, `! `, `? `.
  - Trong `/api/ai/voice-turn`, chặn câu chuyển ý thừa (`"Chuyển sang câu tiếp theo nhé..."`) vì UI đã tự ghép mượt lời nhận xét với câu hỏi kế tiếp qua Web Audio Gapless.

## 2. Giọng đọc Studio, Thu âm Mobile & Tối ưu Quota
- **Chuỗi TTS Tiếng Việt**: Ưu tiên `VieNeu v4 48kHz` (`VIENEU_API_KEY`, nhóm giọng hội thoại/podcast `thuy-vien`, `tuan-huy`, `tieu-long`, `chi-khang`, `tuong-vy`, `dang-quan`, `the-anh`, timeout `≥13s`) → `gemini-3.8-flash-tts` → `eleven_multilingual_v2` → `Edge Neural Studio (0đ)`. **Tuyệt đối không** dùng `gemini-3.8-flash-lite-tts` cho Tiếng Việt vì sai thanh điệu.
- **Khóa giới tính & Vùng miền**: `Intern/Fresher` → Nữ (`Aoede`); `Junior`/`Senior` → Nam (`Charon`/`Orus`), đọc vùng miền từ `state.detectedRegion` (`north`/`central`/`south`).
- **Tách cụm câu & Prefetch**: Tách qua `buildStudioSentenceChunks` (`≤185` ký tự với VI, `≤215` với EN, `≤95` với ZH). Khi `prefetchNextQuestionStudioAudio`, chỉ tải **cụm đầu tiên (`chunk 0`)**.
- **Thu âm Mobile không mất tiếng**: Khi chốt lượt nói, luôn gọi `await stopAndCollectRecordedAudio()` **trước** `stopMicRecording()`, đồng thời loại bỏ đoạn thu im lặng (`< 3.5 KB` hoặc `< 6` voice frames).
- **Minh bạch kiểm thử âm thanh**: Script tự động chỉ xác minh được `HTTP 200`, header (`X-TTS-Provider`, `X-Gemini-Voice`) và dung lượng byte — không tự nhận đã "nghe" độ mượt chủ quan.

## 3. Quy mô Lớp học (40–50 SV), Dữ liệu & Git Safety
- **Chống nghẽn chung IP Wi-Fi trường**: Mọi rate-limit cho sinh viên dùng `scope: "ip-ua"` và xoay vòng đa khóa qua `markGeminiKeyCooldown` (`GEMINI_API_KEY*`, `VIENEU_API_KEY*`).
- **Đồng bộ điểm Cổng Giảng viên**: Kết quả chấm lưu tại `sessionRecord.reportJson` (kèm `createdIso` / `createdDateIso`). Mọi luồng đọc/đồng bộ Supabase phải đọc `sess.reportJson || sess.evaluation`. Khi chạy test tự động vào `/api/sessions`, luôn dùng `class_code: "__QA_TEST__"`.
- **Cache, Dark Mode & Git**:
  - Khi sửa `app.js`, `data.js`, hoặc `styles.css`, luôn nâng `?v=YYYYMMDDx` trong `index.html`.
  - Kiểm tra tương phản ở cả Light Mode và Dark Mode (`html[data-theme="dark"]`).
  - **Không** commit `*.docx`, `.env.local`, hoặc `VietNote/`. Chạy `node --check` mọi file `.js` đã sửa; trên Windows PowerShell 5.1 dùng `@' ... '@ | node` kèm `dns.setDefaultResultOrder("ipv4first")` khi gọi HTTPS.

## 4. Chủ động Tự phát hiện & Sửa lỗi (Proactive Self-Healing)
- Trong mọi lần làm việc hoặc lịch chạy tự động, khi phát hiện bất kỳ lỗi tiềm ẩn hay lỗi thực tế nào (UI, Dark Mode, Mobile, TTS/STT, đồng bộ điểm Supabase, timeout, rate-limit), **tự động sửa triệt để, kiểm thử `node --check` / E2E và deploy ngay** mà không dừng lại hỏi xin phép đối với các bản vá giúp hệ thống vận hành trơn tru.
- Chỉ hỏi ý kiến người dùng khi có quyết định phát sinh chi phí hoặc thay đổi lớn về định hướng nghiệp vụ/giao diện.
