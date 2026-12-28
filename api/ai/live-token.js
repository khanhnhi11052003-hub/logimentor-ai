/**
 * POST /api/ai/live-token
 * Cấp Ephemeral Token ngắn hạn (v1beta/auth_tokens) cho chế độ Đàm thoại thời gian thực
 * Gemini 4 Live (`gemini-4-live`) qua WebSocket trực tiếp từ trình duyệt sinh viên.
 *
 * Bảo mật:
 * - Tuyệt đối KHÔNG lộ GEMINI_API_KEY ra trình duyệt.
 * - Token bị khóa cứng (`liveConnectConstraints`) chỉ cho phép dùng model Live Audio,
 *   có thời hạn mở phiên mới 2 phút (`newSessionExpireTime`) và hiệu lực tối đa 30 phút (`expireTime`).
 */

import {
  enforceRateLimit,
  sanitizeUntrustedText,
  resolveGeminiKeyPool,
  markGeminiKeyCooldown,
  redactSecrets,
  ANTI_PROMPT_INJECTION_CLAUSE
} from "../_rate-limit.js";

const ALLOWED_VOICES = new Set([
  "Aoede",
  "Charon",
  "Orus",
  "Kore",
  "Puck",
  "Leda",
  "Fenrir",
  "Zephyr"
]);

function pickVoice(level = "Junior", requestedVoice = "") {
  if (requestedVoice && ALLOWED_VOICES.has(requestedVoice)) return requestedVoice;
  if (level === "Intern/Fresher") return "Aoede";
  if (level === "Senior") return "Orus";
  return "Charon";
}

function buildLogisticsLiveSystemInstruction({
  lang = "vi",
  level = "Junior",
  roleTitle = "Logistics & Supply Chain",
  mentorName = "AI Mentor LogiMentor",
  questionTitle = "",
  questionPrompt = "",
  caseContext = "",
  practiceMode = "practice"
}) {
  const isEn = lang === "en";
  const isZh = lang === "zh";
  const modeRule =
    practiceMode === "exam"
      ? isEn
        ? "This is REAL EXAM MODE: stay concise, do not give away STAR hints, and probe missing metrics or trade-offs."
        : isZh
        ? "当前为真实面试模式：请保持专业简练，不主动提示答案，针对缺失的数据或权衡进行追问。"
        : "Đây là CHẾ ĐỘ PHỎNG VẤN THỰC CHIẾN: giữ tác phong quản lý chuyên nghiệp, không gợi ý đáp án, hãy hỏi xoáy nếu sinh viên thiếu số liệu hoặc thiếu Action/Result."
      : isEn
      ? "This is PRACTICE MODE: be warm, supportive, and gently guide the student to structure answers using STAR and Logistics metrics."
      : isZh
      ? "当前为练习模式：请保持亲切鼓励，引导同学用 STAR 法则和物流核心指标作答。"
      : "Đây là CHẾ ĐỘ LUYỆN TẬP: giữ giọng thân thiện, khích lệ, gợi mở nhẹ nhàng để sinh viên trả lời đủ STAR và số liệu Logistics.";

  const basePersona = isEn
    ? `You are ${mentorName}, a senior Logistics & Supply Chain interviewer conducting a live voice-to-voice mock interview for a ${level} candidate in "${roleTitle}". Speak naturally like a real human conversation: keep every spoken reply short (2 to 4 sentences, max 55 words), never read markdown symbols, and ask at most 1 sharp follow-up question if the candidate misses numbers, trade-offs, or STAR Action/Result.`
    : isZh
    ? `你是 ${mentorName}，资深物流与供应链面试官，正在为 "${roleTitle}"（${level} 级别）候选人进行实时语音模拟面试。请像真人面对面交流一样自然简洁：每次发言控制在 2 到 4 句（不超过 90 字），绝不念出星号或 Markdown 符号；若候选人遗漏关键数据或 STAR 中的行动与结果，请自然追问 1 个核心问题。`
    : `Bạn là ${mentorName}, quản lý chuyên môn ngành Logistics & Chuỗi cung ứng đang phỏng vấn trực tiếp Voice-to-Voice với sinh viên vị trí "${roleTitle}" (cấp độ ${level}). Hãy nói chuyện tự nhiên như người thật: mỗi lượt chỉ nói ngắn gọn 2 đến 4 câu (tối đa 55 từ), tuyệt đối không đọc ký hiệu Markdown hay gạch đầu dòng; nếu sinh viên trả lời quá ngắn, sai số liệu hoặc thiếu Action/Result trong STAR, hãy hỏi xoáy tự nhiên tối đa 1 câu phụ.`;

  const parts = [basePersona, modeRule];
  if (questionTitle || questionPrompt) {
    parts.push(
      `CURRENT INTERVIEW QUESTION:\nTitle: ${questionTitle}\nPrompt: ${questionPrompt}`
    );
  }
  if (caseContext) {
    parts.push(`LECTURER CASE STUDY DATA & REFERENCE CONTEXT:\n${sanitizeUntrustedText(caseContext, 3500)}`);
  }
  parts.push(ANTI_PROMPT_INJECTION_CLAUSE.trim());
  return parts.join("\n\n");
}

async function mintEphemeralToken(apiKey, modelName, systemInstruction, voiceName) {
  const now = Date.now();
  const expireTime = new Date(now + 30 * 60 * 1000).toISOString();
  const newSessionExpireTime = new Date(now + 2 * 60 * 1000).toISOString();

  const endpoint = "https://generativelanguage.googleapis.com/v1beta/auth_tokens";
  const resp = await fetch(endpoint, {
    method: "POST",
    signal: AbortSignal.timeout(10000),
    headers: {
      "Content-Type": "application/json",
      "x-goog-api-key": apiKey
    },
    body: JSON.stringify({
      uses: 1,
      expireTime,
      newSessionExpireTime,
      bidiGenerateContentSetup: {
        model: `models/${modelName}`,
        generationConfig: {
          responseModalities: ["AUDIO"],
          speechConfig: {
            voiceConfig: {
              prebuiltVoiceConfig: { voiceName }
            }
          }
        },
        systemInstruction: {
          parts: [{ text: systemInstruction }]
        },
        inputAudioTranscription: {},
        outputAudioTranscription: {},
        sessionResumption: {}
      }
    })
  });

  if (!resp.ok) {
    const errText = await resp.text();
    return { ok: false, status: resp.status, error: errText };
  }

  const data = await resp.json();
  const tokenName = data?.name || data?.token || "";
  if (!tokenName) {
    return { ok: false, status: 502, error: "Empty ephemeral token returned" };
  }

  return {
    ok: true,
    token: tokenName,
    model: modelName,
    voiceName,
    expireTime,
    wsUrl: `wss://generativelanguage.googleapis.com/ws/google.ai.generativelanguage.v1beta.GenerativeService.BidiGenerateContentConstrained?access_token=${encodeURIComponent(
      tokenName
    )}`
  };
}

export default async function handler(req, res) {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Methods", "POST, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type, x-gemini-api-key");

  if (req.method === "OPTIONS") {
    return res.status(200).end();
  }

  if (req.method !== "POST") {
    return res.status(405).json({ error: "Method Not Allowed. Use POST /api/ai/live-token" });
  }

  const allowed = await enforceRateLimit(req, res, {
    namespace: "live-token",
    maxRequests: 240,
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
        message: "Chưa cấu hình GEMINI_API_KEY trên Vercel."
      });
    }

    const rawLang = String(body.lang || "vi").toLowerCase();
    const lang = rawLang === "en" ? "en" : rawLang === "zh" ? "zh" : "vi";
    const level = String(body.level || "Junior");
    const voiceName = pickVoice(level, String(body.voice || "").trim());

    const systemInstruction = buildLogisticsLiveSystemInstruction({
      lang,
      level,
      roleTitle: sanitizeUntrustedText(body.roleTitle || "Logistics & Supply Chain", 140),
      mentorName: sanitizeUntrustedText(body.mentorName || "AI Mentor LogiMentor", 100),
      questionTitle: sanitizeUntrustedText(body.questionTitle || "", 240),
      questionPrompt: sanitizeUntrustedText(body.questionPrompt || "", 1800),
      caseContext: sanitizeUntrustedText(body.caseContext || "", 3500),
      practiceMode: String(body.practiceMode || "practice")
    });

    const candidateModels = ["gemini-4-live", "gemini-3.8-live"];
    let lastError = "";
    let lastStatus = 500;

    for (const modelName of candidateModels) {
      for (const activeKey of geminiKeys) {
        try {
          const result = await mintEphemeralToken(activeKey, modelName, systemInstruction, voiceName);
          if (result.ok) {
            return res.status(200).json({
              ok: true,
              token: result.token,
              wsUrl: result.wsUrl,
              model: result.model,
              voiceName: result.voiceName,
              expireTime: result.expireTime,
              systemInstruction
            });
          }
          lastStatus = result.status;
          lastError = `${modelName}: ${result.error}`;
          const isInvalidKey400 =
            result.status === 400 && /API_KEY_INVALID|API key not valid/i.test(lastError);
          if (
            result.status === 429 ||
            result.status === 401 ||
            result.status === 403 ||
            isInvalidKey400
          ) {
            markGeminiKeyCooldown(activeKey, result.status === 429 ? 90 * 1000 : 30 * 60 * 1000);
            continue;
          }
          break;
        } catch (err) {
          lastError = `${modelName}: ${err?.message || String(err)}`;
          if (geminiKeys.length > 1) continue;
          break;
        }
      }
    }

    return res.status(lastStatus).json({
      ok: false,
      error: "LIVE_TOKEN_FAILED",
      details: redactSecrets(lastError, 500)
    });
  } catch (err) {
    return res.status(500).json({
      ok: false,
      error: "INTERNAL_LIVE_TOKEN_ERROR",
      message: redactSecrets(err?.message || String(err), 400)
    });
  }
}
