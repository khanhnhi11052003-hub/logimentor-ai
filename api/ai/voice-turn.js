/**
 * POST /api/ai/voice-turn
 * Xử lý trọn vẹn 1 lượt hội thoại Voice-to-Voice bằng Gemini 3.6 / 3.8 Flash Multimodal:
 * 1. Nghe trực tiếp file ghi âm của ứng viên (hiểu cực chuẩn cả Tiếng Việt lẫn thuật ngữ Logistics tiếng Anh:
 *    FEFO, FIFO, WMS, TMS, OMS, Bill of Lading, C/O Form E, Safety Stock, ROP, Cost per Drop, Overselling...).
 * 2. Quyết định thông minh xem cần hỏi xoáy thêm 1 ý ngắn (Follow-up) hay ghi nhận tích cực để chuyển sang câu tiếp theo.
 * 3. Sinh lời đáp tự nhiên, ấm áp như Quản lý Nhân sự / Vận hành thật đang đối thoại trực tiếp (tách biệt sạch 100% Việt hoặc Anh).
 */

import {
  enforceRateLimit,
  sanitizeUntrustedText,
  ANTI_PROMPT_INJECTION_CLAUSE
} from "../_rate-limit.js";

const VOICE_TURN_SCHEMA = {
  type: "OBJECT",
  required: ["transcript", "needs_followup", "display_reply", "spoken_reply"],
  properties: {
    transcript: {
      type: "STRING",
      description:
        "Bản phiên âm sạch sẽ, chính xác câu trả lời giọng nói của ứng viên, viết đúng các thuật ngữ chuyên ngành Logistics và con số."
    },
    needs_followup: {
      type: "BOOLEAN",
      description:
        "Đặt true nếu câu trả lời của ứng viên còn quá ngắn, thiếu con số tính toán trọng tâm của Case Study hoặc bỏ sót ý chính và chưa từng hỏi phụ ở câu này. Đặt false nếu ứng viên đã trả lời khá đầy đủ hoặc đã hỏi phụ rồi."
    },
    display_reply: {
      type: "STRING",
      description:
        "Lời phản hồi ngắn gọn (1-3 câu) hiển thị trên khung chat của Mentor: khen đúng ý ứng viên vừa nêu, sau đó hỏi thêm 1 câu gợi mở (nếu needs_followup=true) hoặc lời khích lệ chuyển câu (nếu needs_followup=false). BẮT BUỘC giữ nguyên chính xác các thuật ngữ chuyên ngành Logistics chuẩn quốc tế (CIF, FOB, FCA, CY, Incoterms, WMS, TMS, FEFO, B/L, C/O Form E, DEM/DET, Safety Stock...). TUYỆT ĐỐI CẤM phiên âm bồi tiếng Việt (như 'Xi-đúp', 'Ép-xê-ay', 'Ép-o-bê', 'bãi xê-i')."
    },
    spoken_reply: {
      type: "STRING",
      description:
        "Kịch bản lời nói tự nhiên dành cho bộ đọc giọng nói AI (1-3 câu). Giữ nguyên các thuật ngữ chuyên ngành quốc tế chuẩn (CIF, FOB, FCA, CY, Incoterms, WMS, FEFO...) hoặc dùng cụm từ tiếng Việt chuẩn học thuật (phí lưu bãi, vận đơn đường biển); TUYỆT ĐỐI CẤM tự bịa chữ phiên âm bồi có gạch ngang như 'Xi-đúp', 'Ép-o-bê', 'Ép-xê-ay', 'xê-i'."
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
    return res.status(405).json({ error: "Method Not Allowed. Use POST /api/ai/voice-turn" });
  }

  const allowed = await enforceRateLimit(req, res, {
    namespace: "voice-turn",
    maxRequests: 160,
    windowMs: 10 * 60 * 1000,
    scope: "ip"
  });
  if (!allowed) return;

  try {
    const body = typeof req.body === "string" ? JSON.parse(req.body) : req.body || {};
    const apiKey = (
      req.headers["x-gemini-api-key"] ||
      body.apiKey ||
      process.env.GEMINI_API_KEY ||
      process.env.GOOGLE_API_KEY ||
      ""
    ).trim();

    if (!apiKey) {
      return res.status(400).json({
        error: "MISSING_GEMINI_KEY",
        message: "Missing GEMINI_API_KEY"
      });
    }

    const {
      audioDataUrl = "",
      draftText = "",
      lang = "vi",
      level = "Junior",
      mentorName = "Anh Hoàng Nam",
      trackName = "Logistics",
      questionText = "",
      expectedKeywords = [],
      caseHint = "",
      fallbackProbe = "",
      alreadyAskedFollowup = false,
      hasNextQuestion = true,
      nextQuestionNumber = 2
    } = body;

    const isEn = lang === "en";
    const isZh = lang === "zh";
    const parts = [];

    let hasAudioPart = false;
    if (audioDataUrl && audioDataUrl.includes(",")) {
      const [meta, base64Data] = audioDataUrl.split(",");
      const mimeMatch = meta.match(/data:([^;]+)/);
      const cleanMime = mimeMatch ? mimeMatch[1] : "audio/webm";
      // Chỉ gửi inlineData audio khi dung lượng thực tế đủ lớn (> 2400 ký tự base64) để tránh lỗi 400 file rỗng/hỏng
      if (base64Data && base64Data.length > 2400) {
        parts.push({
          inlineData: {
            mimeType: cleanMime,
            data: base64Data
          }
        });
        hasAudioPart = true;
      }
    }

    const systemPrompt = isEn
      ? `You are ${mentorName}, a warm, sharp, and encouraging ${level}-level Logistics Interviewer (${trackName}).
TASKS:
1. If audio is attached, transcribe the candidate's spoken answer accurately into English (preserving exact logistics terms like WMS, TMS, FEFO, Bill of Lading, Safety Stock, C/O Form E, and numbers). If audio is silent/empty, use the provided draftText.
2. Decide needs_followup:
   - If alreadyAskedFollowup is true, you MUST set needs_followup = false.
   - Otherwise, set needs_followup = true ONLY IF the candidate missed key quantitative calculations or gave a very brief/incomplete answer (< 30 words or missing core constraint).
3. Write display_reply and spoken_reply in 100% NATURAL CONVERSATIONAL ENGLISH (zero Vietnamese words):
   - Specifically acknowledge 1 concrete point the candidate just said so they feel truly heard!
   - If needs_followup = true: naturally ask 1 concise, supportive follow-up question (inspired by: "${fallbackProbe}").
   - If needs_followup = false: give a warm, brief 1-sentence compliment on their answer${hasNextQuestion ? ` (do NOT ask Question ${nextQuestionNumber} yet—just acknowledge smoothly in 1 short sentence)` : ", and congratulate them on completing the final question"}.`
      : isZh
      ? `你是 ${mentorName}，一位专业、敏锐且善于鼓励学生的${level}级别物流与供应链面试官（方向：${trackName}）。
任务要求：
1. 如果附带了语音文件（inlineData），请将其准确转录为简体中文存入 "transcript" 字段（准确保留 WMS、TMS、OMS、FEFO、Safety Stock、ROP、Cost per Drop、FADR、NDR、C/O Form E、HS Code、DEM/DET 等专业术语及计算数字）。如果音频为空或静音，则使用提供的 draftText。
2. 判断 "needs_followup"：
   - 如果 alreadyAskedFollowup 为 true，必须强制设为 false。
   - 如果 alreadyAskedFollowup 为 false：仅当回答过短（少于 35 个汉字）或遗漏关键计算数字、核心约束条件时设为 true；若思路清晰且数据合理则设为 false。
3. 使用 100% 自然流畅的中文普通话撰写 "display_reply" 和 "spoken_reply"（严禁混杂越南语）：
   - 明确复述或肯定候选人刚才提到的 1 个具体要点，让对方感受到被认真倾听！
   - 若 needs_followup = true：自然地提出 1 个简练且有启发性的追问（可参考："${fallbackProbe}"）。
   - 若 needs_followup = false：用温暖简短的一句话给予肯定${hasNextQuestion ? `（请勿提前问第 ${nextQuestionNumber} 题，只需自然承接过渡即可）` : "，并祝贺候选人顺利完成最后一题"}。
   - 对 "spoken_reply" 特别要求：表达口语化、自然流畅，适合语音合成朗读。`
      : `Bạn là ${mentorName}, người phỏng vấn thực chiến thân thiện, điềm đạm và sắc bén ngành ${trackName} (cấp độ ${level}).
NHIỆM VỤ:
1. Nếu có đính kèm file ghi âm (inlineData), hãy nghe và phiên âm CHÍNH XÁC lời nói của sinh viên sang văn bản Tiếng Việt trong trường "transcript" (tự động viết chuẩn các thuật ngữ chuyên ngành sinh viên nói như WMS, TMS, OMS, FEFO, FIFO, Quarantine, Cycle Count, Safety Stock, ROP, Cost per Drop, FADR, NDR, B/L, C/O Form E, HS Code, DEM/DET, CBM, TEU, 3PL, OTIF và các con số tính toán; giữ nguyên từ đệm nếu có để đánh giá độ trôi chảy). Nếu không có file âm thanh hoặc âm thanh rỗng, dùng nội dung draftText.
2. Quyết định "needs_followup":
   - Nếu alreadyAskedFollowup = true: BẮT BUỘC đặt needs_followup = false.
   - Nếu alreadyAskedFollowup = false: Đặt needs_followup = true khi câu trả lời quá ngắn (< 25 từ) hoặc bỏ sót con số tính toán/ràng buộc cốt lõi của tình huống; ngược lại nếu sinh viên trả lời đã có hướng giải quyết và số liệu hợp lý thì đặt needs_followup = false.
3. Viết "display_reply" và "spoken_reply" tự nhiên, chuẩn chuyên môn Logistics như quản lý doanh nghiệp đang trò chuyện trực tiếp 1-1:
   - Nhắc lại ngắn gọn 1 ý đúng mà sinh viên vừa nói để sinh viên thấy người phỏng vấn thực sự lắng nghe mình!
   - Nếu needs_followup = true: Hỏi gợi mở thêm 1 câu ngắn gọn, tự nhiên (bám sát ý gợi ý: "${fallbackProbe}").
   - Nếu needs_followup = false: Khen/ghi nhận ngắn gọn trong ĐÚNG 1 câu súc tích${hasNextQuestion ? ` (chưa tự đặt câu hỏi số ${nextQuestionNumber}, chỉ chốt 1 câu chuyển ý mượt mà)` : " và chúc mừng bạn ấy vừa hoàn thành câu hỏi cuối cùng"}.
   - QUAN TRỌNG TUYỆT ĐỐI CHO CẢ "display_reply" VÀ "spoken_reply":
     + BẮT BUỘC sử dụng đúng thuật ngữ chuyên ngành Logistics chuẩn quốc tế (CIF, FOB, FCA, EXW, DDP, bãi CY, Incoterms, Local Charges, B/L, C/O Form E, HS Code, DEM/DET, WMS, TMS, FEFO, FIFO, Safety Stock, OTIF...) — KHÔNG được xóa bỏ thuật ngữ chuyên ngành!
     + TUYỆT ĐỐI CẤM phiên âm bồi kiểu tiếng Việt có gạch ngang (CẤM viết "Xi-đúp", "Ép-xê-ay", "Ép-o-bê", "bãi xê-i", "Đắp-liu-em-ét", "phê-phô"...). Chỉ viết đúng chuẩn thuật ngữ hoặc diễn giải bằng tiếng Việt chuẩn học thuật.`;

    parts.push({
      text: JSON.stringify({
        current_question: sanitizeUntrustedText(questionText, 1800),
        expected_keywords: Array.isArray(expectedKeywords) ? expectedKeywords.slice(0, 20) : [],
        case_calculation_hint: sanitizeUntrustedText(caseHint, 1200),
        already_asked_followup: Boolean(alreadyAskedFollowup),
        browser_draft_transcript_fallback: sanitizeUntrustedText(draftText || "", 3500)
      })
    });

    const hardenedSystemPrompt = `${systemPrompt}\n${ANTI_PROMPT_INJECTION_CLAUSE}`;

    const candidateConfigs = [
      { model: "gemini-3.5-flash-lite", thinkingConfig: { thinkingLevel: "MINIMAL" } },
      { model: "gemini-3.6-flash", thinkingConfig: { thinkingLevel: "LOW" } },
      { model: "gemini-3.8-flash", thinkingConfig: { thinkingLevel: "LOW" } }
    ];
    let lastErr = "";
    let lastStatus = 500;

    for (const cfg of candidateConfigs) {
      try {
        const genConfig = {
          maxOutputTokens: 2048,
          responseMimeType: "application/json",
          responseSchema: VOICE_TURN_SCHEMA
        };
        if (cfg.thinkingConfig) {
          genConfig.thinkingConfig = cfg.thinkingConfig;
        }

        const resp = await fetch(
          `https://generativelanguage.googleapis.com/v1beta/models/${cfg.model}:generateContent`,
          {
            method: "POST",
            signal: AbortSignal.timeout(12000),
            headers: {
              "Content-Type": "application/json",
              "x-goog-api-key": apiKey
            },
            body: JSON.stringify({
              system_instruction: {
                parts: [{ text: hardenedSystemPrompt }]
              },
              contents: [{ role: "user", parts }],
              generationConfig: genConfig
            })
          }
        );

        if (!resp.ok) {
          lastStatus = resp.status;
          lastErr = await resp.text();
          // Nếu file audio từ mic trình duyệt bị rỗng/lỗi (400) mà có sẵn draftText, gỡ audio để chấm tiếp bằng text sạch
          if (resp.status === 400 && hasAudioPart && String(draftText || "").trim()) {
            const textOnlyParts = parts.filter(p => !p.inlineData);
            parts.length = 0;
            textOnlyParts.forEach(p => parts.push(p));
            hasAudioPart = false;
            continue;
          }
          if (resp.status === 401 || resp.status === 403) break;
          continue;
        }

        const data = await resp.json();
        const rawJson = (data?.candidates?.[0]?.content?.parts || [])
          .filter(p => !p.thought)
          .map(p => p.text || "")
          .join("")
          .trim();
        if (!rawJson) continue;

        const parsed = JSON.parse(rawJson);
        if (alreadyAskedFollowup) {
          parsed.needs_followup = false;
        }
        res.setHeader("X-VoiceTurn-Model", cfg.model);
        return res.status(200).json(parsed);
      } catch (loopErr) {
        lastErr = loopErr?.message || String(loopErr);
        continue;
      }
    }

    return res.status(lastStatus).json({
      error: "GEMINI_VOICE_TURN_FAILED",
      details: lastErr.slice(0, 500)
    });
  } catch (err) {
    return res.status(500).json({
      error: "INTERNAL_VOICE_TURN_ERROR",
      message: err?.message || String(err)
    });
  }
}
