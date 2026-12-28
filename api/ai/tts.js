/**
 * POST /api/ai/tts
 * Giọng đọc AI Mentor tự nhiên theo kiến trúc Hybrid Multi-Tier:
 *   1. Mặc định (Tối ưu chi phí & tốc độ): Google Gemini 3.8 TTS (`gemini-3.8-flash-lite-tts` -> `gemini-3.8-flash-tts`)
 *      qua Interactions API (`v1beta/interactions`), fallback an toàn sang `gemini-2.5-flash-preview-tts`.
 *   2. Auto-Fallback / Chế độ Pro: ElevenLabs `eleven_flash_v2_5` (hỗ trợ tiếng Việt/Anh/Trung bản địa, ~75-100ms TTFA)
 *      tự động kích hoạt khi Gemini TTS bị 429/lỗi hoặc khi chọn `provider: "elevenlabs"` (yêu cầu ELEVENLABS_API_KEY).
 *   3. Warm Serverless Cache (LRU 48 mục) giúp lớp 40+ sinh viên phát câu hỏi chuẩn tức thì (< 50ms, 0 quota).
 */

import {
  enforceRateLimit,
  resolveGeminiKeyPool,
  resolveVieNeuKeyPool,
  markGeminiKeyCooldown,
  sanitizeHeaderApiKey,
  redactSecrets
} from "../_rate-limit.js";
import { synthesizeEdgeNeuralStudio } from "../_edge-neural-tts.js";

let elevenLabsQuotaExhaustedUntil = 0;
let geminiTtsDailyQuotaExhaustedUntil = 0;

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

const FEMALE_GEMINI_VOICES = new Set(["Aoede", "Kore", "Leda", "Zephyr"]);
const MALE_GEMINI_VOICES = new Set(["Charon", "Orus", "Puck", "Fenrir"]);

function resolveVoiceGender(voiceName = "", level = "Junior") {
  if (FEMALE_GEMINI_VOICES.has(voiceName)) return "female";
  if (MALE_GEMINI_VOICES.has(voiceName)) return "male";
  return level === "Intern/Fresher" ? "female" : "male";
}

function pickDefaultVoiceByLevel(level = "Junior", requestedVoice = "") {
  if (requestedVoice && ALLOWED_VOICES.has(requestedVoice)) {
    return requestedVoice;
  }
  if (level === "Intern/Fresher") return "Aoede";
  if (level === "Senior") return "Orus";
  return "Charon";
}

function pickElevenLabsVoiceId(level = "Junior", requestedVoiceId = "", lang = "vi", voiceName = "") {
  if (requestedVoiceId && /^[A-Za-z0-9_-]{10,64}$/.test(requestedVoiceId)) {
    return requestedVoiceId;
  }
  if (process.env.ELEVENLABS_VOICE_ID && process.env.ELEVENLABS_VOICE_ID.trim()) {
    return process.env.ELEVENLABS_VOICE_ID.trim();
  }
  const gender = resolveVoiceGender(voiceName, level);
  // Khóa chặt giới tính giọng đọc đồng bộ với Mentor (Nam luôn là giọng Nam, Nữ luôn là giọng Nữ — tuyệt đối không nhảy giới tính khi fallback)
  if (gender === "female") {
    return lang === "vi"
      ? "Xb7hH8MSUJpSbSDYk0k2" // Alice (Nữ — giữ dấu thanh Tiếng Việt rõ nhất trong nhóm premade)
      : "EXAVITQu4vr4xnSDxMaL"; // Sarah (Nữ)
  }
  if (level === "Senior") return "JBFqnCBsd6RMkjVDRZzb"; // George (Nam trầm ấm — Quản lý cấp cao)
  return "cjVigY5qzO86Huf0OWal"; // Eric (Nam tự nhiên — Anh Hoàng Nam)
}

function pickVieNeuVoiceId(level = "Junior", requestedVoiceId = "", dialect = "neutral", voiceName = "") {
  if (requestedVoiceId && /^[A-Za-z0-9_-]{3,64}$/.test(requestedVoiceId)) {
    return requestedVoiceId;
  }
  if (process.env.VIENEU_VOICE_ID && process.env.VIENEU_VOICE_ID.trim()) {
    return process.env.VIENEU_VOICE_ID.trim();
  }
  const reg = String(dialect || "neutral").toLowerCase();
  // Tuyển chọn nhóm giọng HỘI THOẠI / PODCAST tự nhiên như người thật (loại bỏ tông phát thanh viên tin tức cứng nhắc)
  if (voiceName === "Kore") return "tuong-vy"; // Nữ miền Nam truyền cảm, thân thiện (Chị Thảo Vy)
  if (voiceName === "Puck") return reg === "south" ? "dang-quan" : "chi-khang"; // Nam Podcast nhịp nhanh, sắc bén (Anh Minh Khôi / Khách hàng Đàm phán)
  if (voiceName === "Aoede") {
    if (reg === "south") return "tuong-vy";
    if (reg === "central") return "thanh-sen";
    return "thuy-vien"; // Nữ miền Bắc trẻ trung, nhẹ nhàng, hội thoại gần gũi (Chị Minh Anh)
  }
  if (voiceName === "Orus") {
    return reg === "south" ? "the-anh" : "tieu-long"; // Nam điềm đạm, chững chạc cấp Giám đốc (Anh Quốc Bảo)
  }
  if (voiceName === "Charon") {
    if (reg === "south") return "dang-quan";
    if (reg === "central") return "trung-dung";
    return "tuan-huy"; // Nam miền Bắc trầm ấm, đối thoại tự nhiên 100% (Anh Hoàng Nam)
  }

  const gender = resolveVoiceGender(voiceName, level);
  if (gender === "female") {
    if (reg === "south") return "tuong-vy";
    if (reg === "central") return "thanh-sen";
    return "thuy-vien";
  }
  if (level === "Senior") return reg === "south" ? "the-anh" : "tieu-long";
  if (reg === "south") return "dang-quan";
  if (reg === "central") return "trung-dung";
  return "tuan-huy";
}

async function synthesizeVieNeuV4({ vieneuKey, rawText, level, dialect, voiceName, requestedVoiceId = "" }) {
  const voice = pickVieNeuVoiceId(level, requestedVoiceId, dialect, voiceName);
  const resp = await fetch("https://api.vieneu.io/api/v1/audio/speech", {
    method: "POST",
    signal: AbortSignal.timeout(13000),
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${vieneuKey}`
    },
    body: JSON.stringify({
      model: "vieneu-v4",
      input: rawText,
      voice,
      speed: 1.04,
      response_format: "mp3"
    })
  });

  if (!resp.ok) {
    const errText = await resp.text();
    return { ok: false, status: resp.status, error: errText };
  }

  const arr = await resp.arrayBuffer();
  const buf = Buffer.from(arr);
  if (buf.length < 512) {
    return { ok: false, status: 502, error: "VieNeu v4 returned empty audio payload" };
  }

  return {
    ok: true,
    buffer: buf,
    contentType: resp.headers.get("content-type") || "audio/mpeg",
    model: "vieneu-v4",
    provider: "vieneu",
    voiceLabel: voice
  };
}

function buildStyleDirectorPrefix(lang = "vi", level = "Junior", voiceName = "") {
  const gender = resolveVoiceGender(voiceName, level);
  if (lang === "en") {
    if (level === "Intern/Fresher") {
      return `Warm, friendly, encouraging ${gender} mentor voice at a natural conversational pace`;
    }
    if (level === "Senior") {
      return `Calm, poised, executive ${gender} director voice with natural conversational flow`;
    }
    return `Natural, engaging, conversational ${gender} interviewer voice at a smooth pace`;
  }

  if (lang === "zh") {
    if (level === "Intern/Fresher") {
      return `Warm, friendly, encouraging standard Mandarin Chinese ${gender} mentor voice at a natural conversational pace`;
    }
    if (level === "Senior") {
      return `Calm, poised, executive standard Mandarin Chinese ${gender} voice with natural conversational flow`;
    }
    return `Natural, engaging, conversational standard Mandarin Chinese ${gender} interviewer voice at a smooth pace`;
  }

  if (level === "Intern/Fresher") {
    return `Warm, friendly, expressive native Vietnamese ${gender} mentor voice, speaking smoothly and naturally like a real human HR advisor with authentic 6-tone Vietnamese prosody, soft micro-pauses at commas, and zero robotic monotone`;
  }
  if (level === "Senior") {
    return `Calm, poised, expressive native Vietnamese ${gender} executive interviewer voice with rich human intonation, accurate 6-tone Vietnamese articulation, and effortless conversational flow`;
  }
  return `Warm, natural, expressive native Vietnamese ${gender} interviewer voice with lifelike human cadence, clear 6-tone Vietnamese pronunciation, and smooth conversational breathing pauses`;
}

function pcm16ToWavBuffer(pcmBuffer, sampleRate = 24000, numChannels = 1) {
  const bitsPerSample = 16;
  const byteRate = (sampleRate * numChannels * bitsPerSample) / 8;
  const blockAlign = (numChannels * bitsPerSample) / 8;
  const dataSize = pcmBuffer.length;
  const header = Buffer.alloc(44);

  header.write("RIFF", 0);
  header.writeUInt32LE(36 + dataSize, 4);
  header.write("WAVE", 8);
  header.write("fmt ", 12);
  header.writeUInt32LE(16, 16);
  header.writeUInt16LE(1, 20);
  header.writeUInt16LE(numChannels, 22);
  header.writeUInt32LE(sampleRate, 24);
  header.writeUInt32LE(byteRate, 28);
  header.writeUInt16LE(blockAlign, 32);
  header.writeUInt16LE(bitsPerSample, 34);
  header.write("data", 36);
  header.writeUInt32LE(dataSize, 40);

  return Buffer.concat([header, pcmBuffer]);
}

function normalizeAudioPayload(base64Data, rawMime = "audio/wav") {
  const rawAudioBytes = Buffer.from(base64Data, "base64");
  const mimeLower = String(rawMime || "audio/wav").toLowerCase();

  // Nếu đã có RIFF WAV header hoặc là MP3/OGG thì trả thẳng
  const hasRiffHeader =
    rawAudioBytes.length >= 12 &&
    rawAudioBytes.toString("ascii", 0, 4) === "RIFF" &&
    rawAudioBytes.toString("ascii", 8, 12) === "WAVE";

  if (
    hasRiffHeader ||
    mimeLower.includes("mpeg") ||
    mimeLower.includes("mp3") ||
    mimeLower.includes("ogg")
  ) {
    return {
      buffer: rawAudioBytes,
      contentType: hasRiffHeader ? "audio/wav" : rawMime
    };
  }

  const rateMatch = mimeLower.match(/rate=(\d+)/);
  const sampleRate = rateMatch ? parseInt(rateMatch[1], 10) : 24000;
  return {
    buffer: pcm16ToWavBuffer(rawAudioBytes, sampleRate, 1),
    contentType: "audio/wav"
  };
}

function extractInteractionsAudio(data) {
  if (data?.output_audio?.data) {
    return {
      data: data.output_audio.data,
      mimeType: data.output_audio.mime_type || "audio/wav"
    };
  }
  const outputs = Array.isArray(data?.outputs) ? data.outputs : [];
  for (const item of outputs) {
    if (item?.type === "audio" && item?.data) {
      return { data: item.data, mimeType: item.mime_type || "audio/wav" };
    }
  }
  const steps = Array.isArray(data?.steps) ? data.steps : [];
  for (const step of steps) {
    const content = Array.isArray(step?.content) ? step.content : [];
    for (const part of content) {
      if (part?.type === "audio" && part?.data) {
        return { data: part.data, mimeType: part.mime_type || "audio/wav" };
      }
    }
  }
  return null;
}

const WARM_TTS_CACHE = new Map();
const MAX_WARM_CACHE_ITEMS = 96;

function putWarmTtsCache(key, entry) {
  if (WARM_TTS_CACHE.has(key)) WARM_TTS_CACHE.delete(key);
  WARM_TTS_CACHE.set(key, entry);
  if (WARM_TTS_CACHE.size > MAX_WARM_CACHE_ITEMS) {
    const oldestKey = WARM_TTS_CACHE.keys().next().value;
    if (oldestKey) WARM_TTS_CACHE.delete(oldestKey);
  }
}

function sleepMs(ms) {
  return new Promise(resolve => setTimeout(resolve, ms));
}

async function synthesizeGemini38Interactions({ apiKey, modelName, rawText, stylePrefix, voiceName }) {
  const endpoint = "https://generativelanguage.googleapis.com/v1beta/interactions";
  const timeoutMs = modelName === "gemini-3.8-flash-lite-tts" ? 6500 : 7500;
  const resp = await fetch(endpoint, {
    method: "POST",
    signal: AbortSignal.timeout(timeoutMs),
    headers: {
      "Content-Type": "application/json",
      "x-goog-api-key": apiKey
    },
    body: JSON.stringify({
      model: modelName,
      input: [
        {
          type: "user_input",
          content: [
            {
              type: "text",
              text: rawText,
              annotations: [
                {
                  type: "speech_metadata",
                  style: stylePrefix
                }
              ]
            }
          ]
        }
      ],
      response_format: {
        type: "audio",
        mime_type: "audio/wav"
      },
      generation_config: {
        speech_config: [{ voice: voiceName }]
      }
    })
  });

  if (!resp.ok) {
    const errText = await resp.text();
    return { ok: false, status: resp.status, error: errText };
  }

  const data = await resp.json();
  const audioPart = extractInteractionsAudio(data);
  if (!audioPart) {
    return { ok: false, status: 502, error: `${modelName} returned no audio payload` };
  }

  const normalized = normalizeAudioPayload(audioPart.data, audioPart.mimeType);
  return {
    ok: true,
    buffer: normalized.buffer,
    contentType: normalized.contentType,
    model: modelName,
    provider: "gemini"
  };
}

async function synthesizeGemini25Legacy({ apiKey, modelName, fullPrompt, voiceName }) {
  const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${modelName}:generateContent`;
  const resp = await fetch(endpoint, {
    method: "POST",
    signal: AbortSignal.timeout(7500),
    headers: {
      "Content-Type": "application/json",
      "x-goog-api-key": apiKey
    },
    body: JSON.stringify({
      contents: [{ parts: [{ text: fullPrompt }] }],
      generationConfig: {
        responseModalities: ["AUDIO"],
        speechConfig: {
          voiceConfig: {
            prebuiltVoiceConfig: { voiceName }
          }
        }
      }
    })
  });

  if (!resp.ok) {
    const errText = await resp.text();
    return { ok: false, status: resp.status, error: errText };
  }

  const data = await resp.json();
  const audioPart = (data?.candidates?.[0]?.content?.parts || []).find(
    p => p.inlineData && p.inlineData.data
  );

  if (!audioPart) {
    return { ok: false, status: 502, error: `${modelName} returned no inlineData audio` };
  }

  const normalized = normalizeAudioPayload(
    audioPart.inlineData.data,
    audioPart.inlineData.mimeType || "audio/L16;rate=24000"
  );
  return {
    ok: true,
    buffer: normalized.buffer,
    contentType: normalized.contentType,
    model: modelName,
    provider: "gemini"
  };
}

async function synthesizeElevenLabs({ elevenKey, rawText, lang, level, requestedVoiceId, voiceName }) {
  const voiceId = pickElevenLabsVoiceId(level, requestedVoiceId, lang, voiceName);
  const endpoint = `https://api.elevenlabs.io/v1/text-to-speech/${encodeURIComponent(
    voiceId
  )}?output_format=mp3_44100_128`;

  // Với Tiếng Việt: ưu tiên eleven_multilingual_v2 (phát âm 6 thanh điệu & ngữ điệu tự nhiên hơn hẳn flash_v2_5),
  // điều chỉnh stability=0.48 + style=0.30 để giọng có ngữ điệu lên xuống tự nhiên, không bị đọc ngang đều đều.
  const isVi = lang !== "en" && lang !== "zh";
  const modelPlan = isVi
    ? [
        {
          model_id: "eleven_multilingual_v2",
          voice_settings: {
            stability: 0.48,
            similarity_boost: 0.78,
            style: 0.3,
            use_speaker_boost: true
          }
        },
        {
          model_id: "eleven_flash_v2_5",
          language_code: "vi",
          voice_settings: {
            stability: 0.55,
            similarity_boost: 0.78,
            style: 0.22,
            use_speaker_boost: true
          }
        }
      ]
    : [
        {
          model_id: "eleven_flash_v2_5",
          language_code: lang === "en" ? "en" : "zh",
          voice_settings: {
            stability: 0.48,
            similarity_boost: 0.78,
            style: 0.25,
            use_speaker_boost: true
          }
        }
      ];

  let lastStatus = 500;
  let lastErr = "";

  for (const cfg of modelPlan) {
    for (let attempt = 0; attempt < 2; attempt++) {
      const reqBody = {
        text: rawText,
        model_id: cfg.model_id,
        apply_text_normalization: "on",
        voice_settings: cfg.voice_settings
      };
      if (cfg.language_code) reqBody.language_code = cfg.language_code;

      const resp = await fetch(endpoint, {
        method: "POST",
        signal: AbortSignal.timeout(14000),
        headers: {
          "Content-Type": "application/json",
          Accept: "audio/mpeg",
          "xi-api-key": elevenKey
        },
        body: JSON.stringify(reqBody)
      });

      if (!resp.ok) {
        lastStatus = resp.status;
        lastErr = await resp.text();
        if (resp.status === 401 || resp.status === 402 || resp.status === 403) {
          return { ok: false, status: lastStatus, error: lastErr };
        }
        // Gói ElevenLabs Free giới hạn 2 luồng song song: đợi 500ms rồi thử lại chính model multilingual_v2 trước khi hạ cấp
        if ((resp.status === 429 || resp.status === 503) && attempt === 0) {
          await sleepMs(500 + Math.floor(Math.random() * 250));
          continue;
        }
        break;
      }

      const arrayBuf = await resp.arrayBuffer();
      const buffer = Buffer.from(arrayBuf);
      if (!buffer.length) {
        lastStatus = 502;
        lastErr = "ElevenLabs returned empty audio buffer";
        break;
      }

      return {
        ok: true,
        buffer,
        contentType: "audio/mpeg",
        model: cfg.model_id,
        provider: "elevenlabs",
        voiceLabel: voiceId
      };
    }
  }

  return { ok: false, status: lastStatus, error: lastErr };
}

function pickFptAiVoice(level = "Junior", dialect = "neutral", voiceName = "") {
  const gender = resolveVoiceGender(voiceName, level);
  if (dialect === "south") {
    return gender === "female" ? "lannhi" : "minhquang";
  }
  if (dialect === "central") {
    return gender === "female" ? "myan" : "leminh";
  }
  return gender === "female" ? "banmai" : "leminh";
}

async function synthesizeFptAi({ fptKey, rawText, level, dialect, voiceName }) {
  const voice = pickFptAiVoice(level, dialect, voiceName);
  const resp = await fetch("https://api.fpt.ai/hmi/tts/v5", {
    method: "POST",
    signal: AbortSignal.timeout(10000),
    headers: {
      "api-key": fptKey,
      voice,
      speed: "0",
      format: "mp3"
    },
    body: rawText
  });

  if (!resp.ok) {
    const errText = await resp.text();
    return { ok: false, status: resp.status, error: errText };
  }

  const meta = await resp.json();
  const asyncUrl = meta?.async;
  if (!asyncUrl) {
    return { ok: false, status: 502, error: meta?.message || "FPT.AI returned no async audio URL" };
  }

  // FPT.AI sinh file bất đồng bộ trong ~0.5 - 2.5s; poll nhẹ để lấy thẳng buffer MP3 về cache
  for (let attempt = 0; attempt < 10; attempt++) {
    await sleepMs(attempt === 0 ? 450 : 380);
    try {
      const audioResp = await fetch(asyncUrl, {
        method: "GET",
        signal: AbortSignal.timeout(5000)
      });
      if (audioResp.ok) {
        const arr = await audioResp.arrayBuffer();
        const buf = Buffer.from(arr);
        if (buf.length > 512) {
          return {
            ok: true,
            buffer: buf,
            contentType: "audio/mpeg",
            model: "fpt-tts-v5",
            provider: "fpt_ai",
            voiceLabel: voice
          };
        }
      }
    } catch (_) {}
  }

  return { ok: false, status: 504, error: "FPT.AI audio polling timeout" };
}

export default async function handler(req, res) {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Methods", "POST, OPTIONS");
  res.setHeader(
    "Access-Control-Allow-Headers",
    "Content-Type, x-gemini-api-key, x-vieneu-api-key, x-elevenlabs-api-key, x-fpt-api-key"
  );

  if (req.method === "OPTIONS") {
    return res.status(200).end();
  }

  if (req.method !== "POST") {
    return res.status(405).json({ error: "Method Not Allowed. Use POST /api/ai/tts" });
  }

  try {
    const body = typeof req.body === "string" ? JSON.parse(req.body) : req.body || {};
    const geminiKeys = resolveGeminiKeyPool(req, body);
    const vieneuKeys = resolveVieNeuKeyPool(req, body);
    const apiKey = geminiKeys[0] || "";

    const elevenKey = sanitizeHeaderApiKey(
      req.headers["x-elevenlabs-api-key"] ||
        body.elevenLabsApiKey ||
        process.env.ELEVENLABS_API_KEY ||
        ""
    );

    const fptKey = sanitizeHeaderApiKey(
      req.headers["x-fpt-api-key"] ||
        body.fptApiKey ||
        process.env.FPT_AI_API_KEY ||
        ""
    );

    const rawText = String(body.text || "").trim().slice(0, 2800);
    if (!rawText) {
      return res.status(400).json({ error: "Missing text payload" });
    }

    const rawLang = String(body.lang || "vi").toLowerCase();
    const lang = rawLang === "en" ? "en" : rawLang === "zh" ? "zh" : "vi";
    const level = String(body.level || "Junior");
    const requestedProvider = String(body.provider || "auto").toLowerCase();
    const dialect = String(body.dialect || "neutral").toLowerCase();
    const voiceName = pickDefaultVoiceByLevel(level, String(body.voice || "").trim());
    const voiceGender = resolveVoiceGender(voiceName, level);
    const requestedElevenVoice = String(body.elevenLabsVoiceId || "").trim();
    const requestedVieNeuVoice = String(body.vieneuVoiceId || "").trim();
    const stylePrefix = buildStyleDirectorPrefix(lang, level, voiceName);
    const fullPrompt = `Say in a ${stylePrefix}: ${rawText}`;

    const useVieNeuPrimary =
      lang === "vi" &&
      vieneuKeys.length > 0 &&
      (requestedProvider === "vieneu" || requestedProvider === "auto");
    const useFptPrimary = requestedProvider === "fpt_ai" && lang === "vi" && Boolean(fptKey);
    const cacheProviderKey = useVieNeuPrimary
      ? "vieneu"
      : useFptPrimary
      ? "fpt_ai"
      : requestedProvider === "elevenlabs" && elevenKey
      ? "elevenlabs"
      : "gemini";
    const cacheVoiceKey =
      cacheProviderKey === "vieneu"
        ? pickVieNeuVoiceId(level, requestedVieNeuVoice, dialect, voiceName)
        : cacheProviderKey === "fpt_ai"
        ? pickFptAiVoice(level, dialect, voiceName)
        : cacheProviderKey === "elevenlabs"
        ? requestedElevenVoice || pickElevenLabsVoiceId(level, "", lang, voiceName)
        : voiceName;
    const cacheKey = `${cacheProviderKey}|${lang}|${level}|${cacheVoiceKey}|${rawText}`;
    const cachedHit = WARM_TTS_CACHE.get(cacheKey);
    if (cachedHit) {
      res.setHeader("Content-Type", cachedHit.contentType);
      res.setHeader("X-Gemini-Voice", cachedHit.voiceLabel || voiceName);
      res.setHeader("X-TTS-Gender", voiceGender);
      res.setHeader("X-TTS-Provider", cachedHit.provider || cacheProviderKey);
      res.setHeader("X-TTS-Model", cachedHit.model || "cached");
      res.setHeader("X-TTS-Cache", "HIT");
      res.setHeader("Cache-Control", "public, max-age=86400");
      return res.status(200).send(cachedHit.buffer);
    }

    // Chỉ tính hạn mức Rate Limit khi CACHE MISS; dùng ip-ua để 40-50 sinh viên chung 1 Wi-Fi trường không bị chặn nhầm
    const allowed = await enforceRateLimit(req, res, {
      namespace: "tts-miss",
      maxRequests: 360,
      windowMs: 10 * 60 * 1000,
      scope: "ip-ua"
    });
    if (!allowed) return;

    let lastStatus = 500;
    let lastErrorText = "";

    const sendSuccess = result => {
      putWarmTtsCache(cacheKey, {
        contentType: result.contentType,
        buffer: result.buffer,
        provider: result.provider,
        model: result.model,
        voiceLabel: result.voiceLabel || voiceName
      });
      res.setHeader("Content-Type", result.contentType);
      res.setHeader("X-Gemini-Voice", result.voiceLabel || voiceName);
      res.setHeader("X-TTS-Gender", voiceGender);
      res.setHeader("X-TTS-Provider", result.provider);
      res.setHeader("X-TTS-Model", result.model);
      res.setHeader("X-TTS-Cache", "MISS");
      res.setHeader("Cache-Control", "public, max-age=86400");
      return res.status(200).send(result.buffer);
    };

    // Nhánh 0A: VieNeu v4 Studio (48kHz — Giọng Việt 3 miền bản địa + đọc mượt thuật ngữ tiếng Anh xen kẽ)
    if (useVieNeuPrimary) {
      for (const vnKey of vieneuKeys) {
        try {
          const vnRes = await synthesizeVieNeuV4({
            vieneuKey: vnKey,
            rawText,
            level,
            dialect,
            voiceName,
            requestedVoiceId: requestedVieNeuVoice
          });
          if (vnRes.ok) return sendSuccess(vnRes);
          lastStatus = vnRes.status;
          lastErrorText = `VieNeu v4: ${vnRes.error}`;
          const errStr = String(vnRes.error || "");
          if (vnRes.status === 401 || vnRes.status === 403 || /TRIAL_API_DAILY_LIMIT|Insufficient tokens/i.test(errStr)) {
            markGeminiKeyCooldown(vnKey, 30 * 60 * 1000);
            continue;
          }
          if (vnRes.status === 429) {
            markGeminiKeyCooldown(vnKey, 60 * 1000);
            continue;
          }
          break;
        } catch (vnErr) {
          lastErrorText = `VieNeu v4: ${vnErr?.message || String(vnErr)}`;
          break;
        }
      }
    }

    // Nhánh 0B: Nếu chủ động chọn FPT.AI 3 miền bản địa (chỉ áp dụng Tiếng Việt khi có FPT_AI_API_KEY)
    if (useFptPrimary) {
      try {
        const fptRes = await synthesizeFptAi({ fptKey, rawText, level, dialect, voiceName });
        if (fptRes.ok) return sendSuccess(fptRes);
        lastStatus = fptRes.status;
        lastErrorText = `FPT.AI: ${fptRes.error}`;
      } catch (fptErr) {
        lastErrorText = `FPT.AI: ${fptErr?.message || String(fptErr)}`;
      }
    }

    // Nhánh 1: Nếu chủ động chọn ElevenLabs Pro và có key còn quota -> gọi ElevenLabs trước
    if (requestedProvider === "elevenlabs" && elevenKey && Date.now() > elevenLabsQuotaExhaustedUntil) {
      try {
        const elRes = await synthesizeElevenLabs({
          elevenKey,
          rawText,
          lang,
          level,
          requestedVoiceId: requestedElevenVoice,
          voiceName
        });
        if (elRes.ok) return sendSuccess(elRes);
        if (/quota_exceeded/i.test(String(elRes.error || ""))) {
          elevenLabsQuotaExhaustedUntil = Date.now() + 30 * 60 * 1000;
        }
        lastStatus = elRes.status;
        lastErrorText = `ElevenLabs: ${elRes.error}`;
      } catch (elErr) {
        lastErrorText = `ElevenLabs: ${elErr?.message || String(elErr)}`;
      }
    }

    // Nhánh 2: Chuỗi Gemini 3.8 Flash TTS chính
    // QUAN TRỌNG: TUYỆT ĐỐI KHÔNG dùng `gemini-3.8-flash-lite-tts` cho Tiếng Việt (`lang === "vi"`)
    // vì bản `lite-tts` bị sai dấu thanh Tiếng Việt ("Chà bán, quảng lý vặn hành"). Chỉ dùng bản đầy đủ `gemini-3.8-flash-tts` cho Tiếng Việt!
    const allKeysShareSinglePool = geminiKeys.length === 1;
    if (geminiKeys.length > 0 && !(allKeysShareSinglePool && Date.now() < geminiTtsDailyQuotaExhaustedUntil)) {
      const geminiPlan =
        lang === "vi"
          ? [{ type: "interactions", model: "gemini-3.8-flash-tts" }]
          : [
              { type: "interactions", model: "gemini-3.8-flash-tts" },
              { type: "interactions", model: "gemini-3.8-flash-lite-tts" }
            ];

      for (const step of geminiPlan) {
        for (let keyIdx = 0; keyIdx < geminiKeys.length; keyIdx++) {
          const activeGeminiKey = geminiKeys[keyIdx];
          try {
            const result = await synthesizeGemini38Interactions({
              apiKey: activeGeminiKey,
              modelName: step.model,
              rawText,
              stylePrefix,
              voiceName
            });

            if (result.ok) return sendSuccess(result);

            lastStatus = result.status;
            lastErrorText = `${step.model}: ${result.error}`;
            const errStr = String(result.error || "");
            const isInvalidKey400 =
              result.status === 400 && /API_KEY_INVALID|API key not valid/i.test(errStr);
            if (result.status === 401 || result.status === 403 || isInvalidKey400) {
              markGeminiKeyCooldown(activeGeminiKey, 30 * 60 * 1000);
              continue;
            }
            if (result.status === 429 || /too_many_requests|rate limit exceeded/i.test(errStr)) {
              const isDailyCap = /per day|Free Tier/i.test(errStr);
              markGeminiKeyCooldown(activeGeminiKey, isDailyCap ? 20 * 60 * 1000 : 90 * 1000);
              if (isDailyCap && allKeysShareSinglePool && step.model === "gemini-3.8-flash-tts") {
                geminiTtsDailyQuotaExhaustedUntil = Date.now() + 20 * 60 * 1000;
              }
              continue;
            }
            if (result.status === 503) {
              break;
            }
          } catch (gemErr) {
            lastErrorText = `${step.model}: ${gemErr?.message || String(gemErr)}`;
            break;
          }
        }
      }
    }

    // Nhánh 3: Auto-Fallback sang ElevenLabs nếu còn hạn mức credit
    if (
      requestedProvider !== "elevenlabs" &&
      elevenKey &&
      Date.now() > elevenLabsQuotaExhaustedUntil
    ) {
      try {
        const elFallback = await synthesizeElevenLabs({
          elevenKey,
          rawText,
          lang,
          level,
          requestedVoiceId: requestedElevenVoice,
          voiceName
        });
        if (elFallback.ok) return sendSuccess(elFallback);
        if (/quota_exceeded/i.test(String(elFallback.error || ""))) {
          elevenLabsQuotaExhaustedUntil = Date.now() + 30 * 60 * 1000;
        }
        lastStatus = elFallback.status;
        lastErrorText = `${lastErrorText} | ElevenLabs fallback: ${elFallback.error}`;
      } catch (elErr) {
        lastErrorText = `${lastErrorText} | ElevenLabs fallback: ${elErr?.message || String(elErr)}`;
      }
    }

    // Nhánh 4 (Bất tử — 0 tốn Quota, ~1.2s, chuẩn 100% 6 thanh điệu Tiếng Việt & khóa chặt giới tính Nam/Nữ):
    // Azure/Edge Neural Studio (NamMinhNeural / HoaiMyNeural / AndrewMultilingual / AvaMultilingual / Yunxi / Xiaoxiao)
    const neuralFallback = await synthesizeEdgeNeuralStudio({
      rawText,
      lang,
      level,
      voiceName,
      gender: voiceGender
    });
    if (neuralFallback.ok) {
      return sendSuccess(neuralFallback);
    }
    lastErrorText = `${lastErrorText} | Neural fallback: ${neuralFallback.error}`;

    return res.status(lastStatus).json({
      error: "TTS_ALL_PROVIDERS_FAILED",
      details: redactSecrets(lastErrorText, 600)
    });
  } catch (err) {
    return res.status(500).json({
      error: "INTERNAL_TTS_ERROR",
      message: redactSecrets(err?.message || String(err), 400)
    });
  }
}
