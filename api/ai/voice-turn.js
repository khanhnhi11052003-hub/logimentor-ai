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
  resolveGeminiKeyPool,
  markGeminiKeyCooldown,
  redactSecrets,
  callGeminiInteractionsJson,
  ANTI_PROMPT_INJECTION_CLAUSE
} from "../_rate-limit.js";

const VOICE_TURN_SCHEMA = {
  type: "OBJECT",
  required: ["transcript", "needs_followup", "display_reply", "spoken_reply"],
  properties: {
    transcript: {
      type: "STRING",
      description:
        "If audio is attached, transcribe accurately preserving Logistics terms and numbers. If NO audio is attached, return empty string \"\" to save latency."
    },
    needs_followup: {
      type: "BOOLEAN",
      description:
        "True only if candidate missed key metrics/logic and alreadyAskedFollowup is false; otherwise false."
    },
    display_reply: {
      type: "STRING",
      description:
        "1-2 SHORT natural sentences (max 150 chars): briefly acknowledge 1 point/number, then ask 1 crisp follow-up (if needs_followup=true) or 1 short encouraging transition (if false). Keep standard Logistics terms (CIF, FOB, FCA, CY, CFS, WMS, TMS, OMS, ATP, FEFO, DEM/DET, MAWB/HAWB, CW, SLA, OTIF). NO phonetic slang like 'Xi-đúp'."
    },
    spoken_reply: {
      type: "STRING",
      description:
        "1-2 SHORT natural spoken sentences (target 80-130 chars, max 150 chars) for fast TTS playback. Natural conversational tone, NO phonetic slang like 'Xi-đúp' or 'Ép-o-bê'."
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
    maxRequests: 360,
    windowMs: 10 * 60 * 1000,
    scope: "ip-ua"
  });
  if (!allowed) return;

  try {
    const body = typeof req.body === "string" ? JSON.parse(req.body) : req.body || {};
    const geminiKeys = resolveGeminiKeyPool(req, body);

    if (geminiKeys.length === 0) {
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
      mentorGender = "",
      trackName = "Logistics",
      questionText = "",
      expectedKeywords = [],
      caseHint = "",
      caseDocumentsSummary = "",
      fallbackProbe = "",
      alreadyAskedFollowup = false,
      previousAnswer = "",
      previousFollowupQuestion = "",
      cvContext = "",
      isNegotiationMode = false,
      negotiationMeta = null,
      hasNextQuestion = true,
      nextQuestionNumber = 2
    } = body;

    const resolvedGender =
      mentorGender === "female" || mentorGender === "male"
        ? mentorGender
        : /^(chị|cô|ms\.?|mrs\.?)/i.test(String(mentorName || "").trim())
        ? "female"
        : "male";
    const viPronounRule =
      resolvedGender === "female"
        ? `Xưng hô nhất quán 100%: Bạn là NỮ (${mentorName}), luôn xưng "mình" hoặc "chị" và gọi sinh viên là "bạn" hoặc "em" (tuyệt đối KHÔNG xưng "anh").`
        : level === "Senior"
        ? `Xưng hô nhất quán 100%: Bạn là NAM cấp Giám đốc (${mentorName}), luôn xưng "tôi" hoặc "anh" và gọi sinh viên là "bạn" hoặc "em".`
        : `Xưng hô nhất quán 100%: Bạn là NAM (${mentorName}), luôn xưng "anh" hoặc "mình" và gọi sinh viên là "em" hoặc "bạn" (tuyệt đối KHÔNG xưng "chị").`;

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

    const cvInstructionVi = cvContext
      ? `\nNGỮ CẢNH HỒ SƠ CV CỦA ỨNG VIÊN: ${sanitizeUntrustedText(cvContext, 600)} (Nếu phù hợp, hãy kết nối khéo léo với trải nghiệm trong CV này).`
      : "";
    const negInstructionVi = isNegotiationMode
      ? `\nCHẾ ĐỘ ĐẶC BIỆT — NHẬP VAI KHÁCH HÀNG ĐÀM PHÁN GIÁ CƯỚC (FREIGHT NEGOTIATION ROLEPLAY):
- Bạn đang nhập vai CHỦ HÀNG / KHÁCH HÀNG (${sanitizeUntrustedText(
          negotiationMeta?.buyerRole || mentorName,
          140
        )}) đang thương lượng trực tiếp giá cước vận tải với nhân viên Sales Logistics.
- Thông số thương lượng nội bộ: ${sanitizeUntrustedText(
          JSON.stringify(negotiationMeta || {}),
          700
        )}.
- Nếu already_asked_followup = false (Hiệp 1): BẮT BUỘC đặt needs_followup = true để ra đòn thương lượng tiếp theo!
  + Nếu ứng viên vội vàng hạ giá THẤP HƠN mức sàn bảo vệ biên lợi nhuận (floorRate) mà không có điều kiện đi kèm: Hãy tỏ ra nghi ngờ chất lượng dịch vụ ("Hạ sâu thế liệu mùa cao điểm có bị rớt cont / delay không em?") và ép thêm điều khoản Free DEM/DET hoặc công nợ.
  + Nếu ứng viên bảo vệ giá tốt bằng giá trị thực tế (Direct service nhanh hơn, 14 ngày Free DEM/DET tiết kiệm phí lưu bãi tại cảng đích, cam kết giữ chỗ Space Guarantee): Hãy công nhận lý lẽ đó thuyết phục, nhưng ra điều kiện chốt Deal cuối cùng ("Nghe 14 ngày Free DEM/DET cũng hợp lý đấy, vậy nếu anh cam kết sản lượng đều hàng tháng thì mức giá thiện chí tốt nhất em chốt cho lô tuần này là bao nhiêu để anh ký Booking luôn?").
- Nếu already_asked_followup = true (Hiệp 2 — Chốt Deal): BẮT BUỘC đặt needs_followup = false. Hãy chốt kết quả thương lượng tự nhiên trong 1-2 câu (đồng ý ký Booking nếu ứng viên giữ được biên lợi nhuận hợp lý + giải pháp rõ ràng, hoặc nhận xét thẳng thắn dưới góc độ chủ hàng).${
          hasNextQuestion
            ? " TUYỆT ĐỐI KHÔNG nói câu chuyển sang câu hỏi số " + nextQuestionNumber + "."
            : ""
        }`
      : "";

    const cleanDocsSummary = sanitizeUntrustedText(caseDocumentsSummary || "", 2200);
    const docsRuleEn = cleanDocsSummary
      ? `\nREAL CASE DOCUMENTS & DATA (review naturally like a manager sitting next to the candidate):\n- Cross-check any numbers or terms the candidate mentions against case_documents_and_table_data.\n- Pick AT MOST ONE specific discrepancy or figure to react to conversationally (e.g., "I noticed the B/L shows 38,200 KGS while the Invoice lists 36,400—how would you handle that?"). Never dump a whole list of numbers or read raw alert tags aloud.`
      : "";
    const docsRuleZh = cleanDocsSummary
      ? `\n真实业务单证与数据（像主管与候选人面对面核对单证一样自然交流）：\n- 将候选人提到的数字与 case_documents_and_table_data 核对。\n- 每次最多自然带出 1 个具体差异或关键数字追问（不要机械罗列全部数据或念出警示标签），若对方漏看则温和提示看哪张单证的哪一栏。`
      : "";
    const docsRuleVi = cleanDocsSummary
      ? `\nHỒ SƠ CHỨNG TỪ & BẢNG SỐ LIỆU ĐANG MỞ CÙNG ỨNG VIÊN:
- Hãy đối chiếu trực tiếp những con số, mã hàng, mã HS, trọng lượng, hoặc điều kiện Incoterms sinh viên vừa nói với trường case_documents_and_table_data.
- Nói chuyện TỰ NHIÊN NHƯ TRƯỞNG PHÒNG ĐANG NGỒI SOI CHỨNG TỪ CÙNG NHÂN VIÊN:
  + Nếu sinh viên đọc SAI con số (VD: nhầm trọng lượng trên B/L, nhầm mã HS trên C/O Form E, nhầm nghĩa vụ FOB/CIF): nhẹ nhàng nhắc đúng chỗ lệch bằng giọng trò chuyện ("À, mình liếc lại tờ B/L chỗ Gross Weight đang ghi..., lệch với Invoice đấy — theo bạn xử lý sao?").
  + Nếu sinh viên BỎ SÓT một điểm lệch quan trọng và needs_followup = true: KHÔNG giải đáp hộ ngay, chỉ khéo léo gợi hướng để sinh viên tự nhìn ra ("Tờ B/L bạn bắt đúng rồi đấy, còn thử liếc thêm ô số 7 trên C/O Form E xem có điểm gì chưa khớp với Invoice không nhé?").
  + CHỈ chọn tối đa 1 con số hoặc 1 điểm lệch duy nhất mỗi lượt để câu nói gọn, thật, có nhịp thở tự nhiên — tuyệt đối không đọc vanh vách như liệt kê bảng Excel hay nhắc cụm từ máy móc kiểu "cảnh báo LƯU Ý LỆCH".`
      : "";
    const systemPrompt = isEn
      ? `You are ${mentorName}, a warm, sharp, and encouraging ${level}-level Logistics Interviewer (${trackName}).${docsRuleEn}
TASKS:
1. If audio is attached, transcribe the candidate's spoken answer accurately into English (preserving exact international logistics terms like CIF, FOB, FCA, EXW, DDP, CY, CFS, Incoterms 2020, WMS, TMS, OMS, ATP, FEFO, FIFO, Bill of Lading, B/L, C/O Form E, HS Code, DEM/DET, Local Charges, Safety Stock, ROP, DOS, Fill Rate, Load Factor, Cost per Drop, NDR, FADR, NFR, Overselling, SLA, OTIF, CBM, TEU, LCL/FCL, POD, SKU, ETD/ETA, 3PL/4PL, and exact numbers). If audio is silent/empty, use the provided draftText.
2. Decide needs_followup:
   - If alreadyAskedFollowup is true, you MUST set needs_followup = false.
   - Otherwise, set needs_followup = true ONLY IF the candidate missed key quantitative calculations, missed core operational constraints from case_calculation_hint / expected_keywords, or gave an overly vague answer without concrete solution.
   - If the candidate gave a concise answer that STILL states the right key numbers and sound operational logic, do NOT penalize brevity—either acknowledge warmly and set needs_followup = false, or probe 1 sharp missing operational angle (e.g., DEM/DET cost risk, Incoterms liability, ATP/SLA safeguard).
3. Write display_reply and spoken_reply in 100% NATURAL CONVERSATIONAL ENGLISH (zero Vietnamese words):
   - Specifically acknowledge 1 concrete point or number the candidate just said so they feel truly heard!
   - If needs_followup = true: naturally ask 1 concise, domain-sharp follow-up question directly tied to missing expected_keywords or case_calculation_hint (inspired by: "${fallbackProbe}").
   - If needs_followup = false: give a warm, brief 1-sentence compliment on their answer${hasNextQuestion ? ` (do NOT ask Question ${nextQuestionNumber} yet—just acknowledge smoothly in 1 short sentence)` : ", and congratulate them on completing the final question"}.`
      : isZh
      ? `你是 ${mentorName}，一位专业、敏锐且善于鼓励学生的${level}级别物流与供应链面试官（方向：${trackName}）。${docsRuleZh}
任务要求：
1. 如果附带了语音文件（inlineData），请将其准确转录为简体中文存入 "transcript" 字段（准确保留 CIF、FOB、FCA、EXW、DDP、CY、CFS、Incoterms 2020、WMS、TMS、OMS、ATP、FEFO、FIFO、Safety Stock、ROP、DOS、Fill Rate、Load Factor、Cost per Drop、FADR、NDR、NFR、Overselling、SLA、OTIF、B/L、C/O Form E、HS Code、DEM/DET、CBM、TEU、LCL/FCL、POD、SKU、ETD/ETA、3PL/4PL 等国际物流术语及计算数字）。如果音频为空或静音，则使用提供的 draftText。
2. 判断 "needs_followup"：
   - 如果 alreadyAskedFollowup 为 true，必须强制设为 false。
   - 如果 alreadyAskedFollowup 为 false：仅当遗漏关键计算数字、核心业务约束或未覆盖 expected_keywords 要点时设为 true；若回答虽简短但已给出准确数据与合理实操方案，可设为 false，或仅围绕 1 个遗漏的实务细节（如 DEM/DET 费用、Incoterms 责任划分、ATP/SLA 风控）温和追问。
3. 使用 100% 自然流畅的中文普通话撰写 "display_reply" 和 "spoken_reply"（严禁混杂越南语）：
   - 明确复述或肯定候选人刚才提到的 1 个具体要点或关键数字，让对方感受到被认真倾听！
   - 若 needs_followup = true：结合遗漏的 expected_keywords 或 case_calculation_hint，自然提出 1 个贴近物流实务的追问（可参考："${fallbackProbe}"）。
   - 若 needs_followup = false：用温暖简短的一句话给予肯定${hasNextQuestion ? `（请勿提前问第 ${nextQuestionNumber} 题，只需自然承接过渡即可）` : "，并祝贺候选人顺利完成最后一题"}。
   - 对 "spoken_reply" 特别要求：表达口语化、自然流畅，保留标准国际物流术语，适合语音合成朗读。`
      : `Bạn là ${mentorName}, người phỏng vấn thực chiến thân thiện, điềm đạm và sắc bén ngành ${trackName} (cấp độ ${level}).
${viPronounRule}${cvInstructionVi}${negInstructionVi}${docsRuleVi}
NHIỆM VỤ:
1. Nếu có đính kèm file ghi âm (inlineData), hãy nghe và phiên âm CHÍNH XÁC lời nói của sinh viên sang văn bản Tiếng Việt trong trường "transcript" (giữ đúng thuật ngữ Logistics quốc tế và các con số tính toán). Nếu KHÔNG có file âm thanh, hãy trả về đúng chuỗi "" hoặc dùng nguyên văn candidate_current_answer.
2. Quyết định "needs_followup":
   - Nếu already_asked_followup = true: BẮT BUỘC đặt needs_followup = false.
   - Nếu already_asked_followup = false:
     + Đặt needs_followup = true CHỈ KHI sinh viên trả lời còn thiếu ý cốt lõi, thiếu số liệu chính trong case_calculation_hint / chứng từ, nói sai lệch số liệu, nói còn chung chung, hoặc hỏi ngược lại / chưa biết cách làm.
     + Nếu sinh viên ĐÃ trả lời khá đầy đủ, đúng quy trình, đúng số liệu và nêu được >= 3 thuật ngữ/bước thực tế trọng tâm (ví dụ đủ chứng từ, kiểm hóa, tránh phí DEM/DET), hãy đặt needs_followup = false để ghi nhận tự nhiên và qua câu tiếp theo — KHÔNG cố bới móc hỏi xoáy máy móc ở mọi câu!
3. Đọc kỹ ngữ cảnh trước khi trả lời:
   - Nếu có previous_candidate_answer và previous_followup_question, sinh viên đang trả lời TIẾP câu hỏi phụ đó. Hãy nối tiếp tự nhiên đúng ý sinh viên vừa bổ sung (ví dụ: ghi nhận sự kết hợp giữa câu trả lời trước và ý mới).
   - Nếu sinh viên nói "chưa biết / nhờ gợi ý / không hiểu", hãy động viên ấm áp và gợi mở 1 bước dễ hiểu nhất theo đúng ngữ cảnh câu hỏi.
4. Viết "display_reply" và "spoken_reply" tự nhiên, chuẩn chuyên môn như buổi trò chuyện 1-1 thật:
   - Mở đầu bằng việc phản hồi trực tiếp 1 ý cụ thể/con số mà sinh viên vừa nói (có chủ ngữ xưng hô tự nhiên, không nói cộc lốc kiểu "Chuẩn đấy").
   - Nếu needs_followup = true: Hỏi xoáy thêm ĐÚNG 1 câu ngắn gọn, thực chiến, bám sát ý còn thiếu hoặc điểm lệch trên chứng từ (tham khảo ý gợi mở: "${fallbackProbe}").
   - Nếu needs_followup = false: Ghi nhận/nhận xét súc tích trong ĐÚNG 1 câu ấm áp.${hasNextQuestion ? ` TUYỆT ĐỐI KHÔNG viết câu chuyển ý kiểu "Chuyển sang câu tiếp theo nhé", "Sang tình huống tiếp theo nhé", hay hỏi câu số ${nextQuestionNumber} (vì giao diện sẽ tự nối sang câu ${nextQuestionNumber} ngay sau lời nhận xét của bạn!).` : " Chúc mừng nhẹ nhàng vì bạn ấy vừa hoàn thành câu hỏi cuối cùng."}
   - QUAN TRỌNG CHO CẢ "display_reply" VÀ "spoken_reply":
     + Giữ nội dung của display_reply và spoken_reply đồng nhất ý nghĩa 100% để sinh viên đọc trên màn hình và nghe qua loa khớp nhau hoàn toàn.
     + Giữ nguyên chính tả các thuật ngữ Logistics chuẩn quốc tế (CIF, FOB, FCA, EXW, DDP, bãi CY, kho CFS, Incoterms 2020, Local Charges, B/L, C/O Form E, HS Code, DEM/DET, WMS, TMS, OMS, ATP, FEFO, FIFO, Safety Stock, ROP, DOS, Fill Rate, Load Factor, NFR, NDR, SLA, OTIF, LCL/FCL, POD, SKU, ETD/ETA...).
     + TUYỆT ĐỐI CẤM phiên âm bồi kiểu "Xi-đúp", "Ép-xê-ay", "Ép-o-bê", "bãi xê-i".`;

    parts.push({
      text: JSON.stringify({
        current_question: sanitizeUntrustedText(questionText, 1800),
        expected_keywords: Array.isArray(expectedKeywords) ? expectedKeywords.slice(0, 20) : [],
        case_calculation_hint: sanitizeUntrustedText(caseHint, 1200),
        case_documents_and_table_data: cleanDocsSummary,
        already_asked_followup: Boolean(alreadyAskedFollowup),
        previous_candidate_answer: sanitizeUntrustedText(previousAnswer || "", 1500),
        previous_followup_question: sanitizeUntrustedText(previousFollowupQuestion || "", 600),
        candidate_current_answer: sanitizeUntrustedText(draftText || "", 3500),
        has_audio_attached: hasAudioPart
      })
    });

    const hardenedSystemPrompt = `${systemPrompt}\n${ANTI_PROMPT_INJECTION_CLAUSE}`;

    const candidateConfigs = [
      { api: "generateContent", model: "gemini-3.5-flash-lite", thinkingConfig: { thinkingLevel: "MINIMAL" } },
      { api: "generateContent", model: "gemini-3.6-flash", thinkingConfig: { thinkingLevel: "MINIMAL" } },
      { api: "generateContent", model: "gemini-3.8-flash", thinkingConfig: { thinkingLevel: "LOW" } },
      { api: "interactions", model: "gemini-4-hydrogen", thinkingLevel: "low" }
    ];
    let lastErr = "";
    let lastStatus = 500;
    const serializedUserPayload = parts.find(p => typeof p.text === "string")?.text || "";

    for (const cfg of candidateConfigs) {
      if (cfg.api === "interactions" && hasAudioPart) {
        continue;
      }
      for (let keyIdx = 0; keyIdx < geminiKeys.length; keyIdx++) {
        const activeKey = geminiKeys[keyIdx];
        try {
          if (cfg.api === "interactions") {
            const interRes = await callGeminiInteractionsJson({
              apiKey: activeKey,
              model: cfg.model,
              systemInstruction: hardenedSystemPrompt,
              userText: serializedUserPayload,
              schema: VOICE_TURN_SCHEMA,
              thinkingLevel: cfg.thinkingLevel || "low",
              timeoutMs: 6500
            });
            if (!interRes.ok) {
              lastStatus = interRes.status;
              lastErr = interRes.error;
              const isInvalidKey400 =
                interRes.status === 400 && /API_KEY_INVALID|API key not valid/i.test(lastErr);
              if (
                interRes.status === 429 ||
                interRes.status === 401 ||
                interRes.status === 403 ||
                isInvalidKey400
              ) {
                markGeminiKeyCooldown(activeKey, interRes.status === 429 ? 90 * 1000 : 30 * 60 * 1000);
                continue;
              }
              break;
            }
            const parsed = JSON.parse(interRes.rawJson);
            if (!parsed.transcript || !String(parsed.transcript).trim()) {
              parsed.transcript = String(draftText || "").trim();
            }
            if (alreadyAskedFollowup) parsed.needs_followup = false;
            else if (isNegotiationMode) parsed.needs_followup = true;
            res.setHeader("X-VoiceTurn-Model", cfg.model);
            return res.status(200).json(parsed);
          }

          const genConfig = {
            maxOutputTokens: hasAudioPart ? 768 : 384,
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
              signal: AbortSignal.timeout(hasAudioPart ? 10000 : 5500),
              headers: {
                "Content-Type": "application/json",
                "x-goog-api-key": activeKey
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
              keyIdx -= 1;
              continue;
            }
            const isInvalidKey400 =
              resp.status === 400 && /API_KEY_INVALID|API key not valid/i.test(lastErr);
            if (resp.status === 429 || resp.status === 401 || resp.status === 403 || isInvalidKey400) {
              markGeminiKeyCooldown(activeKey, resp.status === 429 ? 90 * 1000 : 30 * 60 * 1000);
              continue;
            }
            // Với 503 (model quá tải tạm thời), nhảy ngay sang model kế tiếp thay vì thử lại cùng model đang nghẽn
            break;
          }

          const data = await resp.json();
          const rawJson = (data?.candidates?.[0]?.content?.parts || [])
            .filter(p => !p.thought)
            .map(p => p.text || "")
            .join("")
            .trim();
          if (!rawJson) break;

          const parsed = JSON.parse(rawJson);
          if (!hasAudioPart && (!parsed.transcript || !String(parsed.transcript).trim())) {
            parsed.transcript = String(draftText || "").trim();
          }
          if (alreadyAskedFollowup) {
            parsed.needs_followup = false;
          } else if (isNegotiationMode) {
            parsed.needs_followup = true;
          }
          res.setHeader("X-VoiceTurn-Model", cfg.model);
          return res.status(200).json(parsed);
        } catch (loopErr) {
          lastErr = loopErr?.message || String(loopErr);
          const isTimeout = /timeout|abort/i.test(lastErr);
          if (!isTimeout && geminiKeys.length > 1) continue;
          break;
        }
      }
    }

    return res.status(lastStatus).json({
      error: "GEMINI_VOICE_TURN_FAILED",
      details: redactSecrets(lastErr, 500)
    });
  } catch (err) {
    return res.status(500).json({
      error: "INTERNAL_VOICE_TURN_ERROR",
      message: redactSecrets(err?.message || String(err), 400)
    });
  }
}
