/**
 * GET /api/ai/status
 * Kiểm tra trạng thái cấu hình GEMINI_API_KEY & ELEVENLABS_API_KEY trên máy chủ Vercel (không bao giờ lộ khóa bí mật ra client).
 * Giúp toàn bộ sinh viên tự động được kích hoạt chế độ "AI Voice Studio (Gemini 4 Live & 3.8)" ngay khi mở trang!
 */

export default async function handler(req, res) {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Methods", "GET, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type, x-gemini-api-key");

  if (req.method === "OPTIONS") {
    return res.status(200).end();
  }

  const hasServerKey = Boolean(
    (process.env.GEMINI_API_KEY && process.env.GEMINI_API_KEY.trim()) ||
      (process.env.GOOGLE_API_KEY && process.env.GOOGLE_API_KEY.trim())
  );
  const hasElevenLabsKey = Boolean(
    process.env.ELEVENLABS_API_KEY && process.env.ELEVENLABS_API_KEY.trim()
  );
  const hasFptAiKey = Boolean(
    process.env.FPT_AI_API_KEY && process.env.FPT_AI_API_KEY.trim()
  );
  const hasDeepgramKey = Boolean(
    process.env.DEEPGRAM_API_KEY && process.env.DEEPGRAM_API_KEY.trim()
  );

  const hasCustomPasscode = Boolean(
    (process.env.LECTURER_PASSCODE && process.env.LECTURER_PASSCODE.trim()) ||
      (process.env.TEACHER_PASSCODE && process.env.TEACHER_PASSCODE.trim())
  );

  return res.status(200).json({
    ok: true,
    geminiServerConfigured: hasServerKey,
    elevenLabsConfigured: hasElevenLabsKey,
    fptAiConfigured: hasFptAiKey,
    deepgramConfigured: hasDeepgramKey,
    smartVadEnabled: true,
    sileroNeuralVadSupported: true,
    rateLimitProtected: true,
    customPasscodeConfigured: hasCustomPasscode,
    ttsModel: "gemini-3.8-flash-tts",
    liveModel: "gemini-4-live",
    liveVoiceSupported: hasServerKey,
    ttsFallbackChain: hasElevenLabsKey
      ? ["gemini-3.8-flash-tts", "gemini-3.8-flash-lite-tts", "gemini-2.5-flash-preview-tts", "eleven_multilingual_v2"]
      : ["gemini-3.8-flash-tts", "gemini-3.8-flash-lite-tts", "gemini-2.5-flash-preview-tts"],
    brainModel: "gemini-3.8-flash",
    voices: ["Aoede", "Charon", "Orus", "Kore", "Puck", "Leda"]
  });
}
