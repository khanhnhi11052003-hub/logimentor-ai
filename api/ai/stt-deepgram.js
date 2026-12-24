/**
 * POST /api/ai/stt-deepgram
 * Nhận diện giọng nói chuyên sâu Vietlish / Đa ngôn ngữ bằng Deepgram Nova-3 (`language=multi` + `keyterm`).
 * Tối ưu cho thuật ngữ Logistics (FOB, CIF, FEFO, B/L, C/O Form E, DEM/DET, WMS, OTIF...) và trình duyệt iOS Safari.
 */

import { enforceRateLimit, sanitizeHeaderApiKey, redactSecrets } from "../_rate-limit.js";

const DEFAULT_LOGISTICS_KEYTERMS = [
  "FOB",
  "CIF",
  "FCA",
  "DDP",
  "EXW",
  "Bill of Lading",
  "C/O Form E",
  "HS Code",
  "VNACCS",
  "DEM/DET",
  "Cut-off",
  "FEFO",
  "FIFO",
  "WMS",
  "TMS",
  "OMS",
  "Safety Stock",
  "Reorder Point",
  "Cycle Count",
  "Quarantine",
  "Audit Trail",
  "Cost per Drop",
  "Load Factor",
  "Empty Miles",
  "Backhaul",
  "Time Window",
  "OTIF",
  "Last Mile",
  "3PL",
  "TEU"
];

export default async function handler(req, res) {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Methods", "POST, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type, x-deepgram-api-key");

  if (req.method === "OPTIONS") {
    return res.status(200).end();
  }

  if (req.method !== "POST") {
    return res.status(405).json({ error: "Method Not Allowed. Use POST /api/ai/stt-deepgram" });
  }

  const allowed = await enforceRateLimit(req, res, {
    namespace: "stt-deepgram",
    maxRequests: 140,
    windowMs: 10 * 60 * 1000,
    scope: "ip"
  });
  if (!allowed) return;

  try {
    const body = typeof req.body === "string" ? JSON.parse(req.body) : req.body || {};
    const deepgramKey = sanitizeHeaderApiKey(
      req.headers["x-deepgram-api-key"] ||
        body.deepgramApiKey ||
        process.env.DEEPGRAM_API_KEY ||
        ""
    );

    if (!deepgramKey) {
      return res.status(400).json({
        ok: false,
        error: "MISSING_DEEPGRAM_KEY",
        message: "Chưa cấu hình DEEPGRAM_API_KEY trên Vercel hoặc trình duyệt."
      });
    }

    const audioDataUrl = String(body.audioDataUrl || "");
    if (!audioDataUrl.includes(",")) {
      return res.status(400).json({ ok: false, error: "MISSING_AUDIO_DATA" });
    }

    const [meta, base64Data] = audioDataUrl.split(",");
    if (!base64Data || base64Data.length < 2400) {
      return res.status(400).json({ ok: false, error: "AUDIO_TOO_SHORT" });
    }

    const mimeMatch = meta.match(/data:([^;]+)/);
    const contentType = mimeMatch ? mimeMatch[1] : "audio/webm";
    const audioBuffer = Buffer.from(base64Data, "base64");

    const params = new URLSearchParams({
      model: "nova-3",
      language: "multi",
      smart_format: "true",
      punctuate: "true"
    });

    const extraTerms = Array.isArray(body.keyterms) ? body.keyterms : [];
    const mergedTerms = Array.from(
      new Set(
        [...extraTerms, ...DEFAULT_LOGISTICS_KEYTERMS]
          .map(t => String(t || "").trim())
          .filter(t => t.length >= 2 && t.length <= 40)
      )
    ).slice(0, 35);

    for (const term of mergedTerms) {
      params.append("keyterm", term);
    }

    const dgResp = await fetch(`https://api.deepgram.com/v1/listen?${params.toString()}`, {
      method: "POST",
      signal: AbortSignal.timeout(12000),
      headers: {
        Authorization: `Token ${deepgramKey}`,
        "Content-Type": contentType
      },
      body: audioBuffer
    });

    if (!dgResp.ok) {
      const errText = await dgResp.text();
      return res.status(dgResp.status).json({
        ok: false,
        error: "DEEPGRAM_API_ERROR",
        details: redactSecrets(errText, 400)
      });
    }

    const dgJson = await dgResp.json();
    const alt = dgJson?.results?.channels?.[0]?.alternatives?.[0] || {};
    const transcript = String(alt.transcript || "").trim();

    return res.status(200).json({
      ok: true,
      model: "nova-3",
      transcript,
      confidence: Number(alt.confidence || 0)
    });
  } catch (err) {
    return res.status(500).json({
      ok: false,
      error: "INTERNAL_DEEPGRAM_ERROR",
      message: redactSecrets(err?.message || String(err), 400)
    });
  }
}
