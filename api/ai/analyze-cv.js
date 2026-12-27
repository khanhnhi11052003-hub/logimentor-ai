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
    "question_text",
    "spoken_vi",
    "expected_keywords",
    "followup_probe_vi",
    "spoken_probe_vi",
    "ideal_answer"
  ],
  properties: {
    candidate_summary: {
      type: "STRING",
      description: "1 short sentence (max 160 chars) summarizing CV strengths and what to probe."
    },
    detected_highlights: {
      type: "ARRAY",
      items: { type: "STRING" },
      description: "3-4 short skills/tools/experiences extracted from the CV."
    },
    title: {
      type: "STRING",
      description: "Short question title (max 85 chars), e.g. '[Hỏi xoáy từ CV] Kiểm chứng thực tập chứng từ XNK & luồng đỏ'."
    },
    question_text: {
      type: "STRING",
      description:
        "1 crisp, natural interview question (2 sentences, max 280 chars) referencing a real detail in the CV and tying it to an operational challenge. Keep standard international terms (CIF, FOB, B/L, C/O Form E, VNACCS, WMS, TMS, DEM/DET, SLA, OTIF, CW)."
    },
    spoken_vi: {
      type: "STRING",
      description:
        "Natural Vietnamese spoken version of question_text (max 290 chars). NO hyphenated phonetic slang like 'Xi-đúp' or 'Ép-o-bê'."
    },
    expected_keywords: {
      type: "ARRAY",
      items: { type: "STRING" },
      description: "4-5 key Logistics terms expected in a strong STAR answer."
    },
    followup_probe_vi: {
      type: "STRING",
      description: "1 short follow-up question (max 160 chars) probing quantitative results or risk control."
    },
    spoken_probe_vi: {
      type: "STRING",
      description: "Natural Vietnamese spoken version of followup_probe_vi (max 170 chars)."
    },
    ideal_answer: {
      type: "STRING",
      description: "Concise STAR expert answer guide (3-4 short sentences, max 420 chars)."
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
   - Trên "spoken_vi" và "spoken_probe_vi": Diễn đạt tiếng Việt tự nhiên, mượt mà khi đọc thành tiếng; TUYỆT ĐỐI CẤM dùng từ lóng phiên âm gạch ngang kiểu "Xi-đúp", "Ép-o-bê", "bãi xê-i". Dịch chuẩn: Cut-off = "giờ chốt hạ hàng" (KHÔNG dịch "cắt máng"), DEM/DET = "phí lưu bãi và lưu vỏ công ten nơ", STAR = "mô hình Tình huống, Hành động và Kết quả".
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
      { api: "interactions", model: "gemini-4-hydrogen", thinkingLevel: "low" }
    ];

    let lastErr = "";
    const startedAt = Date.now();

    for (const cfg of candidateConfigs) {
      if (Date.now() - startedAt > 16000) break;
      if (cfg.api === "interactions" && hasPdfPart) continue;
      for (let keyIdx = 0; keyIdx < geminiKeys.length; keyIdx++) {
        if (Date.now() - startedAt > 16000) break;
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
              timeoutMs: 6500
            });
            if (!interRes.ok) {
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
              signal: AbortSignal.timeout(hasPdfPart ? 9500 : 6200),
              headers: {
                "Content-Type": "application/json",
                "x-goog-api-key": activeKey
              },
              body: JSON.stringify({
                system_instruction: { parts: [{ text: systemPrompt }] },
                contents: [{ role: "user", parts }],
                generationConfig: {
                  maxOutputTokens: 768,
                  thinkingConfig: cfg.thinkingConfig,
                  responseMimeType: "application/json",
                  responseSchema: ANALYZE_CV_SCHEMA
                }
              })
            }
          );

          if (!resp.ok) {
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

    // Fallback thông minh trên server khi Gemini quá tải tạm thời (đảm bảo 100% HTTP 200 cho lớp 50 sinh viên)
    const detected = [];
    const termPairs = [
      [/ecus5?|vnaccs/i, "ECUS5/VNACCS"],
      [/c\/o(?:\s*form\s*[edab])?/i, "C/O Form E"],
      [/invoice|packing\s*list|b\/l|bill\s*of\s*lading/i, "Bộ chứng từ XNK"],
      [/wms|sap|erp/i, "WMS/ERP"],
      [/tms|gps|điều\s*phối/i, "Điều phối TMS"],
      [/fefo|fifo|cycle\s*count/i, "Kiểm soát tồn kho FEFO"],
      [/quotation|sales|fcl|lcl|scsc|tcs/i, "Báo giá Freight Sales"],
      [/excel|pivot|power\s*bi|sql/i, "Phân tích dữ liệu"]
    ];
    for (const [rx, label] of termPairs) {
      if (rx.test(cvText)) detected.push(label);
    }
    if (detected.length === 0) detected.push(trackName, "Mô hình STAR", "Kiểm soát KPI");
    const mainSkill = detected.slice(0, 2).join(" & ");

    return res.status(200).json({
      ok: true,
      model: "deterministic-cv-fallback",
      note: redactSecrets(lastErr, 180),
      data: {
        candidate_summary: `Hồ sơ nổi bật với ${mainSkill}; câu hỏi sẽ kiểm chứng cách xử lý sự cố thực chiến ở cấp độ ${level}.`,
        detected_highlights: detected.slice(0, 4),
        title: `[Hỏi xoáy từ CV] Kiểm chứng trải nghiệm thực tế về ${mainSkill}`,
        question_text: `Mình thấy trong CV bạn có kinh nghiệm thực tế về ${mainSkill}. Hãy kể lại theo cấu trúc STAR một tình huống sai lệch số liệu hoặc áp lực tiến độ Cut-off căng thẳng nhất bạn từng xử lý và kết quả định lượng đạt được?`,
        spoken_vi: `Mình thấy trong hồ sơ bạn có kinh nghiệm thực tế về ${mainSkill}. Bạn hãy kể lại theo mô hình Tình huống, Hành động và Kết quả một lần xử lý sai lệch số liệu hoặc áp lực sát giờ chốt hàng căng thẳng nhất và kết quả cụ thể bạn đạt được nhé?`,
        expected_keywords: [...detected.slice(0, 3), "STAR", "KPI / SLA"],
        followup_probe_vi: "Nếu sản lượng mùa cao điểm tăng gấp 3 lần, bạn sẽ chuẩn hóa bước kiểm soát nào để ngăn lỗi đó lặp lại?",
        spoken_probe_vi: "Nếu vào mùa cao điểm sản lượng tăng gấp ba lần, bạn sẽ chuẩn hóa bước kiểm soát nào để ngăn lỗi đó lặp lại?",
        ideal_answer: "Trình bày rõ 4 bước STAR bám sát trải nghiệm thật trong CV: (S) Quy mô lô hàng/dự án; (T) Ràng buộc Cut-off/SLA cần bảo vệ; (A) Các bước đối chiếu và phối hợp xử lý trực tiếp; (R) Kết quả định lượng (0 lỗi chứng từ, tiết kiệm chi phí DEM/DET hoặc tăng hiệu suất)."
      }
    });
  } catch (err) {
    return res.status(500).json({
      ok: false,
      error: "INTERNAL_CV_ERROR",
      message: redactSecrets(err?.message || String(err), 400)
    });
  }
}
