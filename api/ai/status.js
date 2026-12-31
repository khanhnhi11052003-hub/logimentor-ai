/**
 * GET /api/ai/status
 * Kiểm tra trạng thái cấu hình GEMINI_API_KEY & ELEVENLABS_API_KEY trên máy chủ Vercel (không bao giờ lộ khóa bí mật ra client).
 * Giúp toàn bộ sinh viên tự động được kích hoạt chế độ "AI Voice Studio (Gemini 4 Live & 3.8)" ngay khi mở trang!
 */

import { resolveGeminiKeyPool, resolveVieNeuKeyPool, sanitizeHeaderApiKey } from "../_rate-limit.js";

const BRAIN_FALLBACK_CHAIN = [
  "gemini-3.5-flash-lite",
  "gemini-3.6-flash",
  "gemini-3.8-flash",
  "gemini-4-hydrogen"
];

export default async function handler(req, res) {
  res.setHeader("Access-Control-Allow-Methods", "GET, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type");

  if (req.method === "OPTIONS") {
    return res.status(200).end();
  }

  const geminiPool = resolveGeminiKeyPool();
  const vieneuPool = resolveVieNeuKeyPool();
  const hasServerKey = geminiPool.length > 0;
  const hasVieNeuKey = vieneuPool.length > 0;
  const hasElevenLabsKey = Boolean(sanitizeHeaderApiKey(process.env.ELEVENLABS_API_KEY || ""));
  const hasFptAiKey = Boolean(sanitizeHeaderApiKey(process.env.FPT_AI_API_KEY || ""));
  const hasDeepgramKey = Boolean(sanitizeHeaderApiKey(process.env.DEEPGRAM_API_KEY || ""));

  const hasCustomPasscode = Boolean(
    (process.env.LECTURER_PASSCODE && process.env.LECTURER_PASSCODE.trim()) ||
      (process.env.TEACHER_PASSCODE && process.env.TEACHER_PASSCODE.trim())
  );

  const chain = [];
  if (hasVieNeuKey) chain.push("vieneu-v4");
  chain.push("gemini-3.8-flash-tts");
  if (hasElevenLabsKey) chain.push("eleven_multilingual_v2");
  chain.push("azure_neural_studio");

  return res.status(200).json({
    ok: true,
    geminiServerConfigured: hasServerKey,
    vieneuConfigured: hasVieNeuKey,
    elevenLabsConfigured: hasElevenLabsKey,
    fptAiConfigured: hasFptAiKey,
    deepgramConfigured: hasDeepgramKey,
    smartVadEnabled: true,
    sileroNeuralVadSupported: true,
    rateLimitProtected: true,
    customPasscodeConfigured: hasCustomPasscode,
    ttsModel: hasVieNeuKey ? "vieneu-v4" : "gemini-3.8-flash-tts",
    liveModel: "gemini-4-live",
    liveVoiceSupported: hasServerKey,
    ttsFallbackChain: chain,
    brainModel: BRAIN_FALLBACK_CHAIN[0],
    brainFallbackChain: BRAIN_FALLBACK_CHAIN,
    voices: ["Aoede", "Charon", "Orus", "Kore", "Puck", "Leda"]
  });
}
