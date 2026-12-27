/**
 * POST /api/ai/analyze-cv
 * Phân tích CV Sinh viên (văn bản hoặc file PDF trực tiếp qua Gemini Multimodal)
 * và tự động sinh Câu hỏi phỏng vấn thực chiến cá nhân hóa bám sát đúng trải nghiệm, đồ án, thực tập trong CV.
 */

import {
  enforceRateLimit,
  sanitizeUntrustedText,
  resolveGeminiKeyPool,
  markGeminiKeyCooldown,
  redactSecrets,
  callGeminiInteractionsJson,
  ANTI_PROMPT_INJECTION_CLAUSE
} from "../_rate-limit.js";

const ANALYZE_CV_SCHEMA = {
  type: "OBJECT",
  required: [
    "candidate_summary",
    "detected_highlights",
    "title",
    "title_en",
    "title_zh",
    "question_text",
    "spoken_vi",
    "question_text_en",
    "question_text_zh",
    "expected_keywords",
    "followup_probe_vi",
    "spoken_probe_vi",
    "followup_probe_en",
    "followup_probe_zh",
    "ideal_answer"
  ],
  properties: {
    candidate_summary: {
      type: "STRING",
      description:
        "Tóm tắt sắc bén 1-2 câu về điểm nổi bật trong CV của ứng viên và lỗ hổng thực chiến cần kiểm chứng."
    },
    detected_highlights: {
      type: "ARRAY",
      items: { type: "STRING" },
      description: "3-5 kỹ năng, công cụ, môn học hoặc kinh nghiệm thực tế trích từ CV."
    },
    title: {
      type: "STRING",
      description: "Tiêu đề ngắn gọn cho câu hỏi phỏng vấn từ CV (VD: '[Hỏi xoáy từ CV] Kiểm chứng kinh nghiệm chứng từ XNK & xử lý luồng đỏ')."
    },
    title_en: { type: "STRING" },
    title_zh: { type: "STRING" },
    question_text: {
      type: "STRING",
      description:
        "Câu hỏi phỏng vấn tiếng Việt tự nhiên, nhắc đích danh 1 chi tiết thực tế trong CV của ứng viên và đặt vào 1 tình huống sự cố/KPI chuyên ngành mục tiêu. Giữ nguyên thuật ngữ Logistics quốc tế chuẩn (CIF, FOB, B/L, C/O Form E, VNACCS, WMS, TMS, DEM/DET, CW, MAWB/HAWB, SLA, OTIF...)."
    },
    spoken_vi: {
      type: "STRING",
      description:
        "Bản văn bản đọc tiếng Việt mượt mà, tự nhiên như người thật trò chuyện cho câu hỏi trên. TUYỆT ĐỐI KHÔNG dùng tiếng lóng phiên âm gạch ngang như 'Xi-đúp', 'Ép-o-bê'."
    },
    question_text_en: { type: "STRING" },
    question_text_zh: { type: "STRING" },
    expected_keywords: {
      type: "ARRAY",
      items: { type: "STRING" },
      description: "4-6 từ khóa chuyên môn Logistics chuẩn xác mà câu trả lời tốt cần có."
    },
    followup_probe_vi: {
      type: "STRING",
      description: "1 câu hỏi xoáy tầng 2 ngắn gọn kiểm tra số liệu/rủi ro thực tế của kinh nghiệm trong CV."
    },
    spoken_probe_vi: {
      type: "STRING",
      description: "Bản đọc tiếng Việt tự nhiên cho followup_probe_vi, không dùng phiên âm bồi."
    },
    followup_probe_en: { type: "STRING" },
    followup_probe_zh: { type: "STRING" },
    ideal_answer: {
      type: "STRING",
      description: "Gợi ý trả lời chuẩn chuyên gia theo cấu trúc STAR (Situation - Task - Action - Result) có số liệu định lượng cụ thể."
    }
  }
};

export default async function handler(req, res) {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Methods", "POST, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type, x-gemini-api-key");

  if (req.method === "OPTIONS") {
    return res.status(200).end();
  }

  if (req.method !== "POST") {
    return res.status(405).json({ error: "Method Not Allowed. Use POST /api/ai/analyze-cv" });
  }

  const allowed = await enforceRateLimit(req, res, {
    namespace: "analyze-cv",
    maxRequests: 180,
    windowMs: 10 * 60 * 1000,
    scope: "ip-ua"
  });
  if (!allowed) return;

  try {
    const body = typeof req.body === "string" ? JSON.parse(req.body) : req.body || {};
    const geminiKeys = resolveGeminiKeyPool(req, body);
    if (geminiKeys.length === 0) {
      return res.status(400).json({
        ok: false,
        error: "MISSING_GEMINI_KEY",
        message: "Chưa cấu hình GEMINI_API_KEY trên máy chủ."
      });
    }

    const cvText = sanitizeUntrustedText(body.cvText || "", 7000);
    const pdfDataUrl = String(body.pdfDataUrl || "").trim();
    const trackName = sanitizeUntrustedText(body.trackName || "Logistics & Chuỗi cung ứng", 140);
    const level = sanitizeUntrustedText(body.level || "Junior", 40);

    let hasPdfPart = false;
    const parts = [];
    if (pdfDataUrl && pdfDataUrl.startsWith("data:application/pdf") && pdfDataUrl.includes(",")) {
      const base64Pdf = pdfDataUrl.split(",")[1] || "";
      if (base64Pdf.length > 200 && base64Pdf.length <= 4_200_000) {
        parts.push({
          inlineData: {
            mimeType: "application/pdf",
            data: base64Pdf
          }
        });
        hasPdfPart = true;
      }
    }

    if (!cvText && !hasPdfPart) {
      return res.status(400).json({
        ok: false,
        error: "EMPTY_CV",
        message: "Vui lòng tải file CV (PDF/DOCX/TXT) hoặc dán tóm tắt hồ sơ của bạn."
      });
    }

    const systemPrompt = `Bạn là Giám đốc Tuyển dụng & Quản lý Vận hành ngành Logistics (${trackName} — cấp độ mục tiêu: ${level}).
Nhiệm vụ của bạn:
1. Đọc kỹ hồ sơ CV đính kèm của sinh viên/ứng viên (trích xuất đúng tên kỳ thực tập, dự án môn học, phần mềm như ECUS5/VNACCS, SAP/WMS/TMS, Excel, chứng chỉ hoặc kỹ năng ứng viên đã ghi).
2. Thiết kế ĐÚNG 1 câu hỏi phỏng vấn thực chiến cá nhân hóa sắc bén nối trực tiếp giữa CHI TIẾT CÓ THẬT TRONG CV của bạn ấy với bài toán vận hành của vị trí "${trackName}" (${level}):
   - Ví dụ: "Mình thấy trong CV bạn từng thực tập chứng từ xuất nhập khẩu 3 tháng và sử dụng ECUS5/VNACCS. Hãy kể lại 1 tình huống cụ thể theo mô hình STAR khi bộ chứng từ (Invoice, Packing List, B/L hoặc C/O Form E) bị lệch số liệu sát giờ Cut-off hoặc phân luồng đỏ, bạn đã xử lý ra sao để không phát sinh phí DEM/DET?"
   - Nếu CV của sinh viên năm 1-3 chưa đi làm thực tế (chỉ có đồ án môn học, CLB, làm thêm), hãy hỏi khéo léo từ chính đồ án/hoạt động đó rồi đặt vào tình huống giả định thực tế của ngành "${trackName}".
3. Quy tắc ngôn ngữ bắt buộc:
   - Trên "question_text" và "followup_probe_vi": Giữ chuẩn thuật ngữ quốc tế (CIF, FOB, FCA, B/L, MAWB/HAWB, C/O Form E, HS Code, VNACCS, WMS, TMS, DEM/DET, SLA, OTIF, CW...).
   - Trên "spoken_vi" và "spoken_probe_vi": Diễn đạt tiếng Việt tự nhiên, mượt mà khi đọc thành tiếng; TUYỆT ĐỐI CẤM dùng từ lóng phiên âm gạch ngang kiểu "Xi-đúp", "Ép-o-bê", "bãi xê-i".
4. Trả về đúng JSON theo schema.
${ANTI_PROMPT_INJECTION_CLAUSE}`;

    const serializedPayload = JSON.stringify({
      target_track: trackName,
      target_level: level,
      candidate_cv_text: cvText || "(Xem trong file PDF CV đính kèm)"
    });
    parts.push({ text: serializedPayload });

    const candidateConfigs = [
      { api: "generateContent", model: "gemini-3.5-flash-lite", thinkingConfig: { thinkingLevel: "MINIMAL" } },
      { api: "generateContent", model: "gemini-3.6-flash", thinkingConfig: { thinkingLevel: "MINIMAL" } },
      { api: "generateContent", model: "gemini-3.8-flash", thinkingConfig: { thinkingLevel: "LOW" } },
      { api: "interactions", model: "gemini-4-hydrogen", thinkingLevel: "low" }
    ];

    let lastStatus = 500;
    let lastErr = "";

    for (const cfg of candidateConfigs) {
      if (cfg.api === "interactions" && hasPdfPart) continue;
      for (let keyIdx = 0; keyIdx < geminiKeys.length; keyIdx++) {
        const activeKey = geminiKeys[keyIdx];
        try {
          if (cfg.api === "interactions") {
            const interRes = await callGeminiInteractionsJson({
              apiKey: activeKey,
              model: cfg.model,
              systemInstruction: systemPrompt,
              userText: serializedPayload,
              schema: ANALYZE_CV_SCHEMA,
              thinkingLevel: "low",
              timeoutMs: 8500
            });
            if (!interRes.ok) {
              lastStatus = interRes.status;
              lastErr = interRes.error;
              if (interRes.status === 429 || interRes.status === 401 || interRes.status === 403) {
                markGeminiKeyCooldown(activeKey, interRes.status === 429 ? 90 * 1000 : 30 * 60 * 1000);
                continue;
              }
              break;
            }
            const parsed = JSON.parse(interRes.rawJson);
            return res.status(200).json({ ok: true, model: cfg.model, data: parsed });
          }

          const resp = await fetch(
            `https://generativelanguage.googleapis.com/v1beta/models/${cfg.model}:generateContent`,
            {
              method: "POST",
              signal: AbortSignal.timeout(hasPdfPart ? 12000 : 8500),
              headers: {
                "Content-Type": "application/json",
                "x-goog-api-key": activeKey
              },
              body: JSON.stringify({
                system_instruction: { parts: [{ text: systemPrompt }] },
                contents: [{ role: "user", parts }],
                generationConfig: {
                  maxOutputTokens: 1400,
                  thinkingConfig: cfg.thinkingConfig,
                  responseMimeType: "application/json",
                  responseSchema: ANALYZE_CV_SCHEMA
                }
              })
            }
          );

          if (!resp.ok) {
            lastStatus = resp.status;
            lastErr = await resp.text();
            if (resp.status === 429 || resp.status === 401 || resp.status === 403) {
              markGeminiKeyCooldown(activeKey, resp.status === 429 ? 90 * 1000 : 30 * 60 * 1000);
              continue;
            }
            break;
          }

          const data = await resp.json();
          const rawJson = (data?.candidates?.[0]?.content?.parts || [])
            .filter(p => !p.thought)
            .map(p => p.text || "")
            .join("")
            .trim();
          if (rawJson) {
            const parsed = JSON.parse(rawJson);
            return res.status(200).json({ ok: true, model: cfg.model, data: parsed });
          }
        } catch (err) {
          lastErr = `${cfg.model}: ${err?.message || String(err)}`;
          break;
        }
      }
    }

    return res.status(lastStatus).json({
      ok: false,
      error: "CV_ANALYZE_FAILED",
      details: redactSecrets(lastErr, 500)
    });
  } catch (err) {
    return res.status(500).json({
      ok: false,
      error: "INTERNAL_CV_ERROR",
      message: redactSecrets(err?.message || String(err), 400)
    });
  }
}
