/**
 * api/_edge-neural-tts.js
 * Pure Node.js (0 external dependencies) Neural TTS client (24kHz 96kbps MP3)
 * Hỗ trợ chuẩn xác 6 thanh điệu Tiếng Việt (NamMinhNeural / HoaiMyNeural),
 * Tiếng Anh (AndrewMultilingualNeural / AvaMultilingualNeural / AriaNeural / BrianMultilingualNeural / GuyNeural),
 * Tiếng Trung (YunxiNeural / XiaoxiaoNeural / YunjianNeural / XiaoyiNeural / YunyangNeural).
 * Đồng bộ 100% giới tính và sắc thái cho cả 5 Mentor Persona (Aoede, Kore, Charon, Orus, Puck).
 */

import https from "https";
import crypto from "crypto";

const TRUSTED_CLIENT_TOKEN = "6A5AA1D4EAFF4E9FB37E23D68491D6F4";
const WIN_EPOCH = 11644473600;
const CHROMIUM_FULL_VERSION = "143.0.3650.75";
const EDGE_HOST = "api.msedgeservices.com";

function generateSecMsGec(unixSeconds = Date.now() / 1000) {
  let ticks = Math.floor(unixSeconds) + WIN_EPOCH;
  ticks -= ticks % 300;
  ticks *= 1e7;
  return crypto
    .createHash("sha256")
    .update(`${ticks.toFixed(0)}${TRUSTED_CLIENT_TOKEN}`, "ascii")
    .digest("hex")
    .toUpperCase();
}

function makeMaskedWsFrame(opcode, payloadBuf) {
  const mask = crypto.randomBytes(4);
  const len = payloadBuf.length;
  let header;
  if (len < 126) {
    header = Buffer.alloc(2);
    header[0] = 0x80 | opcode;
    header[1] = 0x80 | len;
  } else if (len < 65536) {
    header = Buffer.alloc(4);
    header[0] = 0x80 | opcode;
    header[1] = 0x80 | 126;
    header.writeUInt16BE(len, 2);
  } else {
    header = Buffer.alloc(10);
    header[0] = 0x80 | opcode;
    header[1] = 0x80 | 127;
    header.writeBigUInt64BE(BigInt(len), 2);
  }
  const masked = Buffer.alloc(len);
  for (let i = 0; i < len; i++) {
    masked[i] = payloadBuf[i] ^ mask[i & 3];
  }
  return Buffer.concat([header, mask, masked]);
}

export function resolveNeuralVoiceProfile({ lang = "vi", level = "Junior", voiceName = "", gender = "" }) {
  const resolvedGender =
    gender === "female" || gender === "male"
      ? gender
      : ["Aoede", "Kore", "Leda", "Zephyr"].includes(voiceName)
      ? "female"
      : ["Charon", "Orus", "Puck", "Fenrir"].includes(voiceName)
      ? "male"
      : level === "Intern/Fresher"
      ? "female"
      : "male";

  if (lang === "en") {
    if (resolvedGender === "female") {
      if (voiceName === "Kore") {
        return { voice: "en-US-AriaNeural", xmlLang: "en-US", pitch: "+1Hz", rate: "+2%", gender: "female" };
      }
      return { voice: "en-US-AvaMultilingualNeural", xmlLang: "en-US", pitch: "+0Hz", rate: "+0%", gender: "female" };
    }
    if (voiceName === "Orus" || (level === "Senior" && !voiceName)) {
      return { voice: "en-US-BrianMultilingualNeural", xmlLang: "en-US", pitch: "-2Hz", rate: "-2%", gender: "male" };
    }
    if (voiceName === "Puck") {
      return { voice: "en-US-GuyNeural", xmlLang: "en-US", pitch: "+2Hz", rate: "+3%", gender: "male" };
    }
    return { voice: "en-US-AndrewMultilingualNeural", xmlLang: "en-US", pitch: "+0Hz", rate: "+0%", gender: "male" };
  }

  if (lang === "zh") {
    if (resolvedGender === "female") {
      if (voiceName === "Kore") {
        return { voice: "zh-CN-XiaoyiNeural", xmlLang: "zh-CN", pitch: "+1Hz", rate: "+2%", gender: "female" };
      }
      return { voice: "zh-CN-XiaoxiaoNeural", xmlLang: "zh-CN", pitch: "+0Hz", rate: "+0%", gender: "female" };
    }
    if (voiceName === "Orus" || (level === "Senior" && !voiceName)) {
      return { voice: "zh-CN-YunjianNeural", xmlLang: "zh-CN", pitch: "-2Hz", rate: "-2%", gender: "male" };
    }
    if (voiceName === "Puck") {
      return { voice: "zh-CN-YunyangNeural", xmlLang: "zh-CN", pitch: "+2Hz", rate: "+2%", gender: "male" };
    }
    return { voice: "zh-CN-YunxiNeural", xmlLang: "zh-CN", pitch: "+0Hz", rate: "+0%", gender: "male" };
  }

  // Tiếng Việt bản địa chuẩn 6 thanh điệu (HoaiMyNeural Nữ & NamMinhNeural Nam)
  if (resolvedGender === "female") {
    if (voiceName === "Kore") {
      return { voice: "vi-VN-HoaiMyNeural", xmlLang: "vi-VN", pitch: "+3Hz", rate: "+3%", gender: "female" };
    }
    return { voice: "vi-VN-HoaiMyNeural", xmlLang: "vi-VN", pitch: "+0Hz", rate: "+0%", gender: "female" };
  }
  if (voiceName === "Orus" || (level === "Senior" && !voiceName)) {
    return { voice: "vi-VN-NamMinhNeural", xmlLang: "vi-VN", pitch: "-4Hz", rate: "-2%", gender: "male" };
  }
  if (voiceName === "Puck") {
    return { voice: "vi-VN-NamMinhNeural", xmlLang: "vi-VN", pitch: "+3Hz", rate: "+4%", gender: "male" };
  }
  return { voice: "vi-VN-NamMinhNeural", xmlLang: "vi-VN", pitch: "+0Hz", rate: "+0%", gender: "male" };
}

function connectAndSynthesizeOnce({ rawText, profile, unixSeconds, timeoutMs = 6500 }) {
  return new Promise((resolve, reject) => {
    const reqId = crypto.randomBytes(16).toString("hex");
    const muid = crypto.randomBytes(16).toString("hex").toUpperCase();
    const secMsGec = generateSecMsGec(unixSeconds);
    const wsKey = crypto.randomBytes(16).toString("base64");
    const pathUrl =
      `/tts/cognitiveservices/websocket/v1?Ocp-Apim-Subscription-Key=${TRUSTED_CLIENT_TOKEN}` +
      `&Sec-MS-GEC=${secMsGec}&Sec-MS-GEC-Version=1-${CHROMIUM_FULL_VERSION}&ConnectionId=${reqId}`;

    const req = https.request({
      hostname: EDGE_HOST,
      port: 443,
      path: pathUrl,
      method: "GET",
      family: 4,
      headers: {
        Host: EDGE_HOST,
        Connection: "Upgrade",
        Upgrade: "websocket",
        "Sec-WebSocket-Version": "13",
        "Sec-WebSocket-Key": wsKey,
        Pragma: "no-cache",
        "Cache-Control": "no-cache",
        Origin: "chrome-extension://jdiccldimpdaibmpdkjnbmckianbfold",
        Cookie: `muid=${muid};`,
        "User-Agent": `Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Safari/537.36 Edg/${CHROMIUM_FULL_VERSION}`
      }
    });

    const timer = setTimeout(() => {
      req.destroy();
      reject(new Error("Edge Neural TTS timeout"));
    }, timeoutMs);

    req.on("response", res => {
      clearTimeout(timer);
      const serverDateSec = res.headers?.date ? Date.parse(res.headers.date) / 1000 : null;
      let errBody = "";
      res.on("data", c => (errBody += c.toString()));
      res.on("end", () => {
        const err = new Error(`Edge Neural HTTP ${res.statusCode}: ${errBody.slice(0, 160)}`);
        err.statusCode = res.statusCode;
        err.serverDateSec = serverDateSec;
        reject(err);
      });
    });

    req.on("upgrade", (res, socket, head) => {
      const audioChunks = [];
      let recvBuf = head && head.length ? Buffer.from(head) : Buffer.alloc(0);
      let fragOpcode = 0;
      let fragChunks = [];
      let settled = false;

      const finishOk = () => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        try {
          socket.end();
        } catch (_) {}
        const merged = Buffer.concat(audioChunks);
        if (merged.length < 256) {
          reject(new Error("Edge Neural returned empty audio buffer"));
        } else {
          resolve(merged);
        }
      };

      const finishErr = err => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        try {
          socket.destroy();
        } catch (_) {}
        reject(err);
      };

      const configMsg =
        `X-Timestamp:${new Date().toUTCString()}\r\n` +
        `Content-Type:application/json; charset=utf-8\r\n` +
        `Path:speech.config\r\n\r\n` +
        JSON.stringify({
          context: {
            synthesis: {
              audio: {
                metadataoptions: {
                  sentenceBoundaryEnabled: "false",
                  wordBoundaryEnabled: "false"
                },
                outputFormat: "audio-24khz-96kbitrate-mono-mp3"
              }
            }
          }
        });
      socket.write(makeMaskedWsFrame(0x1, Buffer.from(configMsg, "utf8")));

      const escapedText = String(rawText || "")
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;");
      const ssml =
        `<speak version='1.0' xmlns='http://www.w3.org/2001/10/synthesis' xml:lang='${profile.xmlLang}'>` +
        `<voice name='${profile.voice}'>` +
        `<prosody pitch='${profile.pitch}' rate='${profile.rate}'>${escapedText}</prosody>` +
        `</voice></speak>`;
      const ssmlMsg =
        `X-RequestId:${reqId}\r\n` +
        `Content-Type:application/ssml+xml\r\n` +
        `X-Timestamp:${new Date().toUTCString()}Z\r\n` +
        `Path:ssml\r\n\r\n` +
        ssml;
      socket.write(makeMaskedWsFrame(0x1, Buffer.from(ssmlMsg, "utf8")));

      const handleWsMessage = (opcode, msgBuf) => {
        if (opcode === 0x1) {
          if (msgBuf.toString("utf8").includes("Path:turn.end")) {
            finishOk();
          }
        } else if (opcode === 0x2 && msgBuf.length >= 2) {
          const headerLen = msgBuf.readUInt16BE(0);
          if (msgBuf.length >= 2 + headerLen) {
            const headerStr = msgBuf.subarray(2, 2 + headerLen).toString("utf8");
            if (headerStr.includes("Path:audio")) {
              audioChunks.push(msgBuf.subarray(2 + headerLen));
            }
          }
        } else if (opcode === 0x8) {
          if (audioChunks.length > 0) finishOk();
          else finishErr(new Error("Edge Neural WS closed before audio"));
        } else if (opcode === 0x9) {
          socket.write(makeMaskedWsFrame(0xa, msgBuf));
        }
      };

      const parseIncomingFrames = () => {
        while (recvBuf.length >= 2) {
          const fin = (recvBuf[0] & 0x80) !== 0;
          const opcode = recvBuf[0] & 0x0f;
          const masked = (recvBuf[1] & 0x80) !== 0;
          let len = recvBuf[1] & 0x7f;
          let offset = 2;
          if (len === 126) {
            if (recvBuf.length < 4) return;
            len = recvBuf.readUInt16BE(2);
            offset = 4;
          } else if (len === 127) {
            if (recvBuf.length < 10) return;
            len = Number(recvBuf.readBigUInt64BE(2));
            offset = 10;
          }
          if (masked) offset += 4;
          if (recvBuf.length < offset + len) return;
          let payload = recvBuf.subarray(offset, offset + len);
          if (masked) {
            const maskBytes = recvBuf.subarray(offset - 4, offset);
            payload = Buffer.from(payload);
            for (let i = 0; i < payload.length; i++) payload[i] ^= maskBytes[i & 3];
          }
          recvBuf = recvBuf.subarray(offset + len);

          if (opcode >= 0x8) {
            handleWsMessage(opcode, payload);
            continue;
          }
          if (opcode !== 0x0) {
            fragOpcode = opcode;
            fragChunks = [Buffer.from(payload)];
          } else {
            fragChunks.push(Buffer.from(payload));
          }
          if (fin) {
            const fullMsg = Buffer.concat(fragChunks);
            fragChunks = [];
            handleWsMessage(fragOpcode, fullMsg);
          }
        }
      };

      socket.on("data", chunk => {
        recvBuf = Buffer.concat([recvBuf, chunk]);
        parseIncomingFrames();
      });
      socket.on("error", finishErr);
      parseIncomingFrames();
    });

    req.on("error", err => {
      clearTimeout(timer);
      reject(err);
    });
    req.end();
  });
}

export async function synthesizeEdgeNeuralStudio({
  rawText,
  lang = "vi",
  level = "Junior",
  voiceName = "",
  gender = ""
}) {
  const profile = resolveNeuralVoiceProfile({ lang, level, voiceName, gender });
  try {
    const buffer = await connectAndSynthesizeOnce({
      rawText,
      profile,
      unixSeconds: Date.now() / 1000
    });
    return {
      ok: true,
      buffer,
      contentType: "audio/mpeg",
      model: profile.voice,
      provider: "azure_neural",
      voiceLabel: voiceName || profile.voice
    };
  } catch (firstErr) {
    // Nếu đồng hồ container lệch > 5 phút gây 403, đồng bộ ngay theo header Date của Microsoft và thử lại 1 lần
    if (firstErr?.statusCode === 403 && firstErr?.serverDateSec) {
      try {
        const buffer = await connectAndSynthesizeOnce({
          rawText,
          profile,
          unixSeconds: firstErr.serverDateSec
        });
        return {
          ok: true,
          buffer,
          contentType: "audio/mpeg",
          model: profile.voice,
          provider: "azure_neural",
          voiceLabel: voiceName || profile.voice
        };
      } catch (retryErr) {
        return { ok: false, status: 502, error: retryErr?.message || String(retryErr) };
      }
    }
    return { ok: false, status: 502, error: firstErr?.message || String(firstErr) };
  }
}
