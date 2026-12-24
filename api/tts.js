/**
 * GET /api/tts?tl=vi&q=...
 * Serverless TTS Audio Proxy cho Vercel — giúp trình duyệt phát giọng đọc mượt mà
 * khi máy tính/điện thoại người dùng không có sẵn giọng Web Speech API tiếng Việt.
 */

import { enforceRateLimit } from "./_rate-limit.js";
import { synthesizeEdgeNeuralStudio } from "./_edge-neural-tts.js";

export default async function handler(req, res) {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Methods", "GET, OPTIONS");
  if (req.method === "OPTIONS") {
    return res.status(200).end();
  }

  const allowed = await enforceRateLimit(req, res, {
    namespace: "tts-fallback-proxy",
    maxRequests: 180,
    windowMs: 10 * 60 * 1000,
    scope: "ip"
  });
  if (!allowed) return;

  const text = String(req.query?.q || "").trim().slice(0, 350);
  const rawTl = String(req.query?.tl || "vi").trim().slice(0, 10);
  const tl = /^[a-z]{2,3}(?:-[a-z0-9]{2,8})?$/i.test(rawTl) ? rawTl : "vi";
  const gender = String(req.query?.gender || "").toLowerCase() === "female" ? "female" : "male";
  const voiceName = String(req.query?.voice || "").trim();

  if (!text) {
    return res.status(400).json({ error: "Missing query text (q)" });
  }

  // Ưu tiên số 1: Giọng Neural NamMinh / HoaiMy / Multilingual khóa chuẩn giới tính Nam/Nữ
  try {
    const shortLang = tl.toLowerCase().startsWith("en")
      ? "en"
      : tl.toLowerCase().startsWith("zh")
      ? "zh"
      : "vi";
    const neural = await synthesizeEdgeNeuralStudio({
      rawText: text,
      lang: shortLang,
      voiceName,
      gender
    });
    if (neural.ok) {
      res.setHeader("Content-Type", "audio/mpeg");
      res.setHeader("X-TTS-Provider", "azure_neural");
      res.setHeader("X-Gemini-Voice", neural.model);
      res.setHeader("Cache-Control", "public, max-age=86400");
      return res.status(200).send(neural.buffer);
    }
  } catch (_) {}

  try {
    const ttsUrl = `https://translate.googleapis.com/translate_tts?ie=UTF-8&client=tw-ob&tl=${encodeURIComponent(
      tl
    )}&q=${encodeURIComponent(text)}`;

    const upstream = await fetch(ttsUrl, {
      headers: {
        "User-Agent":
          "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36",
        Referer: "https://translate.google.com/"
      }
    });

    if (!upstream.ok) {
      return res.status(upstream.status).json({ error: `TTS upstream error ${upstream.status}` });
    }

    const arrayBuffer = await upstream.arrayBuffer();
    const buffer = Buffer.from(arrayBuffer);

    res.setHeader("Content-Type", "audio/mpeg");
    res.setHeader("Cache-Control", "public, max-age=86400");
    return res.status(200).send(buffer);
  } catch (err) {
    return res.status(500).json({ error: "TTS Proxy Error", message: err?.message || String(err) });
  }
}
