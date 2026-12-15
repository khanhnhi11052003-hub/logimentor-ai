/**
 * LogiMentorLiveEngine — Real-time Voice-to-Voice Engine dùng Google Gemini 4 Live (`gemini-4-live`)
 * Giao tiếp WebSocket 2 chiều qua Ephemeral Token cấp từ /api/ai/live-token (không lộ API Key).
 *
 * Tính năng:
 * - Thu âm Mic -> downsample 16kHz 16-bit LE Mono PCM -> stream realtimeInput.audio
 * - Phát phản hồi 24kHz PCM gapless qua Web Audio API timeline (< 1s Time-to-First-Audio)
 * - Barge-in tức thì: dừng & xả hàng đợi âm thanh ngay khi server báo `interrupted: true`
 * - Xuất đồng thời `inputTranscription` & `outputTranscription` để chấm điểm STAR & Case Study
 * - Hỗ trợ Session Resumption (`sessionResumptionUpdate.newHandle`) và fallback an toàn khi rớt mạng
 */
(function (global) {
  "use strict";

  function downsampleTo16kInt16(float32Array, inputSampleRate) {
    const targetRate = 16000;
    if (inputSampleRate === targetRate) {
      const out = new Int16Array(float32Array.length);
      for (let i = 0; i < float32Array.length; i++) {
        const s = Math.max(-1, Math.min(1, float32Array[i]));
        out[i] = s < 0 ? s * 0x8000 : s * 0x7fff;
      }
      return out;
    }
    const ratio = inputSampleRate / targetRate;
    const newLength = Math.max(1, Math.round(float32Array.length / ratio));
    const result = new Int16Array(newLength);
    let offsetResult = 0;
    let offsetBuffer = 0;
    while (offsetResult < result.length) {
      const nextOffsetBuffer = Math.round((offsetResult + 1) * ratio);
      let accum = 0;
      let count = 0;
      for (let i = offsetBuffer; i < nextOffsetBuffer && i < float32Array.length; i++) {
        accum += float32Array[i];
        count++;
      }
      const sample = count > 0 ? Math.max(-1, Math.min(1, accum / count)) : 0;
      result[offsetResult] = sample < 0 ? sample * 0x8000 : sample * 0x7fff;
      offsetResult++;
      offsetBuffer = nextOffsetBuffer;
    }
    return result;
  }

  function int16ToBase64(int16Arr) {
    const bytes = new Uint8Array(int16Arr.buffer, int16Arr.byteOffset, int16Arr.byteLength);
    let binary = "";
    const chunk = 0x8000;
    for (let i = 0; i < bytes.length; i += chunk) {
      binary += String.fromCharCode.apply(null, bytes.subarray(i, i + chunk));
    }
    return btoa(binary);
  }

  function base64Pcm24kToFloat32(base64) {
    const binary = atob(base64);
    const byteLen = binary.length;
    const bytes = new Uint8Array(byteLen);
    for (let i = 0; i < byteLen; i++) bytes[i] = binary.charCodeAt(i);
    const view = new DataView(bytes.buffer);
    const sampleCount = Math.floor(byteLen / 2);
    const float32 = new Float32Array(sampleCount);
    for (let i = 0; i < sampleCount; i++) {
      float32[i] = view.getInt16(i * 2, true) / 32768;
    }
    return float32;
  }

  class LogiMentorLiveEngine {
    constructor(callbacks = {}) {
      this.cb = callbacks;
      this.ws = null;
      this.isConnected = false;
      this.isSetupComplete = false;
      this.isAiSpeaking = false;
      this.isMuted = false;

      this.captureCtx = null;
      this.captureStream = null;
      this.captureSource = null;
      this.captureHighpass = null;
      this.captureLowpass = null;
      this.captureProcessor = null;

      // Smart Speech-Band VAD + Silero ONNX Neural VAD + Adaptive Noise Floor + Pre-roll Buffer
      this.vadEnabled = true;
      this.noiseFloorRms = 0.006;
      this.vadSpeechActive = false;
      this.vadLastSpeechAt = 0;
      this.vadHangoverMs = 700;
      this.vadPreRollFrames = [];
      this.vadMaxPreRoll = 3;
      this.vadFramesTotal = 0;
      this.vadFramesSkipped = 0;
      this.neuralVadInstance = null;
      this.neuralVadActive = false;
      this.neuralVadSpeech = false;

      this.playCtx = null;
      this.nextPlayTime = 0;
      this.activeSources = new Set();

      this.resumptionHandle = null;
      this.lastOptions = null;
      this.aiTurnBuffer = "";
      this.userTurnBuffer = "";
      this.manualClose = false;
    }

    _emitState(stateName, detail = "") {
      if (typeof this.cb.onStateChange === "function") {
        this.cb.onStateChange(stateName, detail);
      }
    }

    async connect(options = {}) {
      this.lastOptions = options;
      this.manualClose = false;
      this.aiTurnBuffer = "";
      this.userTurnBuffer = "";
      this._emitState("connecting", "Đang khởi tạo phiên Gemini 4 Live...");

      // 1. Xin Ephemeral Token bảo mật từ Vercel Serverless
      const headers = { "Content-Type": "application/json" };
      if (options.apiKey) headers["x-gemini-api-key"] = options.apiKey;

      let tokenPayload;
      try {
        const resp = await fetch("/api/ai/live-token", {
          method: "POST",
          headers,
          body: JSON.stringify({
            lang: options.lang || "vi",
            level: options.level || "Junior",
            voice: options.voice || "",
            roleTitle: options.roleTitle || "Logistics & Supply Chain",
            mentorName: options.mentorName || "AI Mentor LogiMentor",
            questionTitle: options.questionTitle || "",
            questionPrompt: options.questionPrompt || "",
            caseContext: options.caseContext || "",
            practiceMode: options.practiceMode || "practice"
          })
        });
        tokenPayload = await resp.json();
        if (!resp.ok || !tokenPayload?.ok || !tokenPayload?.wsUrl) {
          throw new Error(tokenPayload?.details || tokenPayload?.message || "Không cấp được Live Token");
        }
      } catch (err) {
        this._emitState("fallback", err?.message || "Live Token Error");
        if (typeof this.cb.onFallback === "function") {
          this.cb.onFallback(err?.message || "LIVE_TOKEN_ERROR");
        }
        return false;
      }

      // 2. Mở Web Audio Playback Context + Mic Capture
      try {
        const AudioCtx = global.AudioContext || global.webkitAudioContext;
        if (!this.playCtx || this.playCtx.state === "closed") {
          this.playCtx = new AudioCtx({ sampleRate: 24000 });
        }
        if (this.playCtx.state === "suspended") {
          await this.playCtx.resume();
        }
        await this._startMicCapture();
      } catch (micErr) {
        this._emitState("fallback", "Không truy cập được Micro");
        if (typeof this.cb.onFallback === "function") {
          this.cb.onFallback(micErr?.message || "MIC_PERMISSION_DENIED");
        }
        return false;
      }

      // 3. Kết nối WebSocket trực tiếp tới Gemini 4 Live
      return new Promise(resolve => {
        let settled = false;
        const ws = new WebSocket(tokenPayload.wsUrl);
        this.ws = ws;

        const connectTimeout = setTimeout(() => {
          if (!settled) {
            settled = true;
            this.disconnect(true);
            if (typeof this.cb.onFallback === "function") {
              this.cb.onFallback("LIVE_WS_TIMEOUT");
            }
            resolve(false);
          }
        }, 9000);

        ws.onopen = () => {
          this.isConnected = true;
          const setupMsg = {
            setup: {
              model: `models/${tokenPayload.model || "gemini-4-live"}`,
              generationConfig: {
                responseModalities: ["AUDIO"],
                speechConfig: {
                  voiceConfig: {
                    prebuiltVoiceConfig: {
                      voiceName: tokenPayload.voiceName || "Charon"
                    }
                  }
                }
              },
              systemInstruction: {
                parts: [{ text: tokenPayload.systemInstruction || "" }]
              },
              inputAudioTranscription: {},
              outputAudioTranscription: {},
              sessionResumption: this.resumptionHandle ? { handle: this.resumptionHandle } : {}
            }
          };
          ws.send(JSON.stringify(setupMsg));
        };

        ws.onmessage = async evt => {
          try {
            const rawText = evt.data instanceof Blob ? await evt.data.text() : String(evt.data);
            const msg = JSON.parse(rawText);

            if (msg.setupComplete) {
              this.isSetupComplete = true;
              clearTimeout(connectTimeout);
              this._emitState("listening", `Đã kết nối ${tokenPayload.model || "gemini-4-live"}`);
              if (!settled) {
                settled = true;
                resolve(true);
              }
              if (options.initialGreetingPrompt) {
                this.sendText(options.initialGreetingPrompt);
              }
              return;
            }

            if (msg.sessionResumptionUpdate?.newHandle) {
              this.resumptionHandle = msg.sessionResumptionUpdate.newHandle;
            }

            if (msg.goAway) {
              this._emitState("reconnecting", "Đang nối lại phiên Live...");
              if (typeof this.cb.onGoAway === "function") {
                this.cb.onGoAway(msg.goAway);
              }
            }

            const sc = msg.serverContent;
            if (!sc) return;

            if (sc.interrupted === true) {
              this.clearPlaybackQueue();
              this.isAiSpeaking = false;
              this._emitState("interrupted", "Đã ngắt lời — AI đang lắng nghe bạn...");
              if (typeof this.cb.onInterrupted === "function") this.cb.onInterrupted();
            }

            if (sc.modelTurn?.parts) {
              for (const part of sc.modelTurn.parts) {
                if (part?.inlineData?.data) {
                  this._enqueuePcm24k(part.inlineData.data);
                }
              }
            }

            if (sc.inputTranscription?.text) {
              this.userTurnBuffer += sc.inputTranscription.text;
              if (typeof this.cb.onUserTranscript === "function") {
                this.cb.onUserTranscript(this.userTurnBuffer.trim(), sc.inputTranscription.text);
              }
            }

            if (sc.outputTranscription?.text) {
              this.aiTurnBuffer += sc.outputTranscription.text;
              if (typeof this.cb.onAiTranscript === "function") {
                this.cb.onAiTranscript(this.aiTurnBuffer.trim(), sc.outputTranscription.text);
              }
            }

            if (sc.turnComplete) {
              const completedAi = this.aiTurnBuffer.trim();
              const completedUser = this.userTurnBuffer.trim();
              this.aiTurnBuffer = "";
              this.userTurnBuffer = "";
              if (typeof this.cb.onTurnComplete === "function") {
                this.cb.onTurnComplete({ userText: completedUser, aiText: completedAi });
              }
            }
          } catch (_) {
            // Bỏ qua khung tin nhắn không phải JSON chuẩn
          }
        };

        ws.onerror = () => {
          clearTimeout(connectTimeout);
          if (!settled) {
            settled = true;
            this._emitState("fallback", "Lỗi kết nối WebSocket Live");
            if (typeof this.cb.onFallback === "function") this.cb.onFallback("LIVE_WS_ERROR");
            resolve(false);
          }
        };

        ws.onclose = evt => {
          clearTimeout(connectTimeout);
          this.isConnected = false;
          this.isSetupComplete = false;
          this._stopMicCapture();
          this.clearPlaybackQueue();
          if (!settled) {
            settled = true;
            resolve(false);
          }
          if (!this.manualClose) {
            this._emitState("disconnected", `Phiên Live đóng (${evt.code})`);
            if (typeof this.cb.onFallback === "function") {
              this.cb.onFallback(`WS_CLOSED_${evt.code}`);
            }
          } else {
            this._emitState("disconnected", "Đã tắt chế độ Live");
          }
        };
      });
    }

    async _startMicCapture() {
      this._stopMicCapture();
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          channelCount: 1,
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true
        }
      });
      this.captureStream = stream;
      const AudioCtx = global.AudioContext || global.webkitAudioContext;
      this.captureCtx = new AudioCtx();
      if (this.captureCtx.state === "suspended") {
        await this.captureCtx.resume();
      }
      this.captureSource = this.captureCtx.createMediaStreamSource(stream);

      // Lọc thông dải giọng nói người (120Hz – 3600Hz) loại bỏ tiếng ù quạt máy lạnh và tạp âm cao tần phòng học
      this.captureHighpass = this.captureCtx.createBiquadFilter();
      this.captureHighpass.type = "highpass";
      this.captureHighpass.frequency.value = 120;
      this.captureHighpass.Q.value = 0.7;

      this.captureLowpass = this.captureCtx.createBiquadFilter();
      this.captureLowpass.type = "lowpass";
      this.captureLowpass.frequency.value = 3600;
      this.captureLowpass.Q.value = 0.7;

      const bufferSize = 2048;
      this.captureProcessor = this.captureCtx.createScriptProcessor(bufferSize, 1, 1);
      this.noiseFloorRms = 0.006;
      this.vadSpeechActive = false;
      this.vadLastSpeechAt = 0;
      this.vadPreRollFrames = [];
      this.vadFramesTotal = 0;
      this.vadFramesSkipped = 0;

      const sendPcmBase64 = base64 => {
        try {
          this.ws.send(
            JSON.stringify({
              realtimeInput: {
                audio: {
                  data: base64,
                  mimeType: "audio/pcm;rate=16000"
                }
              }
            })
          );
        } catch (_) {}
      };

      this.captureProcessor.onaudioprocess = evt => {
        if (!this.isConnected || !this.isSetupComplete || this.isMuted) return;
        if (!this.ws || this.ws.readyState !== WebSocket.OPEN) return;

        const input = evt.inputBuffer.getChannelData(0);
        // Tính mức âm lượng RMS sau lọc thông dải giọng nói
        let sumSq = 0;
        for (let i = 0; i < input.length; i++) sumSq += input[i] * input[i];
        const rms = Math.sqrt(sumSq / input.length);
        if (typeof this.cb.onMicLevel === "function") {
          this.cb.onMicLevel(rms);
        }

        const pcm16 = downsampleTo16kInt16(input, this.captureCtx.sampleRate);
        const base64 = int16ToBase64(pcm16);
        this.vadFramesTotal += 1;

        if (!this.vadEnabled) {
          sendPcmBase64(base64);
          return;
        }

        const now = Date.now();
        const dynamicThreshold = Math.max(0.011, Math.min(0.055, this.noiseFloorRms * 2.5));
        const isVoiceFrame = this.neuralVadActive
          ? this.neuralVadSpeech || rms >= dynamicThreshold * 1.35
          : rms >= dynamicThreshold;

        if (isVoiceFrame) {
          this.vadLastSpeechAt = now;
          if (!this.vadSpeechActive) {
            this.vadSpeechActive = true;
            // Xả Pre-roll buffer (~130-250ms) để không bao giờ bị nuốt âm tiết đầu câu
            for (const preFrame of this.vadPreRollFrames) {
              sendPcmBase64(preFrame);
            }
            this.vadPreRollFrames = [];
            if (typeof this.cb.onVadState === "function") {
              this.cb.onVadState(true);
            }
          }
          sendPcmBase64(base64);
          return;
        }

        // Hiệu chuẩn nền tiếng ồn khi không có giọng nói
        this.noiseFloorRms = this.noiseFloorRms * 0.94 + rms * 0.06;

        if (this.vadSpeechActive) {
          if (now - this.vadLastSpeechAt <= this.vadHangoverMs) {
            // Giữ đuôi câu 700ms để không cắt cụt âm cuối
            sendPcmBase64(base64);
            return;
          }
          // Đóng cổng VAD khi sinh viên im lặng (vd: đang bấm máy tính giải Case Study)
          this.vadSpeechActive = false;
          try {
            this.ws.send(JSON.stringify({ realtimeInput: { audioStreamEnd: true } }));
          } catch (_) {}
          if (typeof this.cb.onVadState === "function") {
            this.cb.onVadState(false);
          }
        }

        this.vadFramesSkipped += 1;
        this.vadPreRollFrames.push(base64);
        if (this.vadPreRollFrames.length > this.vadMaxPreRoll) {
          this.vadPreRollFrames.shift();
        }
      };

      this.captureSource.connect(this.captureHighpass);
      this.captureHighpass.connect(this.captureLowpass);
      this.captureLowpass.connect(this.captureProcessor);
      // Kết nối qua GainNode 0 để tránh tự phát ngược ra loa gây vọng
      const silentGain = this.captureCtx.createGain();
      silentGain.gain.value = 0;
      this.captureProcessor.connect(silentGain);
      silentGain.connect(this.captureCtx.destination);

      // Kích hoạt song song Silero Neural VAD (ONNX WebAssembly) nếu trình duyệt đã nạp @ricky0123/vad-web
      this._initSileroNeuralVad(stream);
    }

    async _initSileroNeuralVad(existingStream) {
      if (typeof global.vad?.MicVAD?.new !== "function") return;
      try {
        const vadInstance = await global.vad.MicVAD.new({
          getStream: async () => existingStream,
          pauseStream: async () => {},
          resumeStream: async () => existingStream,
          onnxWASMBasePath: "https://cdn.jsdelivr.net/npm/onnxruntime-web@1.22.0/dist/",
          baseAssetPath: "https://cdn.jsdelivr.net/npm/@ricky0123/vad-web@latest/dist/",
          positiveSpeechThreshold: 0.55,
          negativeSpeechThreshold: 0.35,
          onSpeechStart: () => {
            this.neuralVadSpeech = true;
          },
          onSpeechEnd: () => {
            this.neuralVadSpeech = false;
          }
        });
        if (!this.captureStream) {
          if (typeof vadInstance.destroy === "function") vadInstance.destroy();
          return;
        }
        this.neuralVadInstance = vadInstance;
        this.neuralVadActive = true;
        if (typeof vadInstance.start === "function") vadInstance.start();
      } catch (_) {
        this.neuralVadActive = false;
      }
    }

    _stopMicCapture() {
      try {
        if (this.neuralVadInstance) {
          if (typeof this.neuralVadInstance.pause === "function") this.neuralVadInstance.pause();
          if (typeof this.neuralVadInstance.destroy === "function") this.neuralVadInstance.destroy();
        }
      } catch (_) {}
      this.neuralVadInstance = null;
      this.neuralVadActive = false;
      this.neuralVadSpeech = false;

      try {
        if (this.captureProcessor) this.captureProcessor.disconnect();
        if (this.captureLowpass) this.captureLowpass.disconnect();
        if (this.captureHighpass) this.captureHighpass.disconnect();
        if (this.captureSource) this.captureSource.disconnect();
        if (this.captureStream) {
          this.captureStream.getTracks().forEach(t => t.stop());
        }
        if (this.captureCtx && this.captureCtx.state !== "closed") {
          this.captureCtx.close().catch(() => {});
        }
      } catch (_) {}
      this.captureProcessor = null;
      this.captureLowpass = null;
      this.captureHighpass = null;
      this.captureSource = null;
      this.captureStream = null;
      this.captureCtx = null;
      this.vadPreRollFrames = [];
      this.vadSpeechActive = false;
    }

    _enqueuePcm24k(base64Data) {
      if (!this.playCtx || this.playCtx.state === "closed") return;
      if (this.playCtx.state === "suspended") {
        this.playCtx.resume().catch(() => {});
      }
      const float32 = base64Pcm24kToFloat32(base64Data);
      if (!float32.length) return;

      const audioBuffer = this.playCtx.createBuffer(1, float32.length, 24000);
      audioBuffer.getChannelData(0).set(float32);

      const src = this.playCtx.createBufferSource();
      src.buffer = audioBuffer;
      src.connect(this.playCtx.destination);

      const now = this.playCtx.currentTime;
      const startAt = Math.max(now + 0.02, this.nextPlayTime);
      this.nextPlayTime = startAt + audioBuffer.duration;

      this.activeSources.add(src);
      if (!this.isAiSpeaking) {
        this.isAiSpeaking = true;
        this._emitState("speaking", "AI Mentor đang đối đáp trực tiếp...");
      }

      src.onended = () => {
        this.activeSources.delete(src);
        if (this.activeSources.size === 0) {
          this.isAiSpeaking = false;
          if (this.isConnected) {
            this._emitState("listening", "Đang lắng nghe — bạn cứ nói tự nhiên!");
          }
        }
      };

      src.start(startAt);
    }

    clearPlaybackQueue() {
      for (const src of this.activeSources) {
        try {
          src.stop();
          src.disconnect();
        } catch (_) {}
      }
      this.activeSources.clear();
      this.nextPlayTime = 0;
      this.isAiSpeaking = false;
    }

    sendText(text) {
      if (!this.ws || this.ws.readyState !== WebSocket.OPEN || !text) return;
      this.ws.send(
        JSON.stringify({
          realtimeInput: { text: String(text) }
        })
      );
    }

    sendContextUpdate(systemInstruction) {
      if (!this.ws || this.ws.readyState !== WebSocket.OPEN || !systemInstruction) return;
      this.ws.send(
        JSON.stringify({
          contextUpdate: {
            systemInstruction: {
              parts: [{ text: String(systemInstruction) }]
            }
          }
        })
      );
    }

    setMuted(muted) {
      this.isMuted = Boolean(muted);
      if (this.isMuted && this.ws && this.ws.readyState === WebSocket.OPEN) {
        try {
          this.ws.send(JSON.stringify({ realtimeInput: { audioStreamEnd: true } }));
        } catch (_) {}
      }
    }

    disconnect(silent = false) {
      this.manualClose = true;
      this._stopMicCapture();
      this.clearPlaybackQueue();
      if (this.ws) {
        try {
          this.ws.close(1000, "Client disconnect");
        } catch (_) {}
        this.ws = null;
      }
      this.isConnected = false;
      this.isSetupComplete = false;
      if (!silent) {
        this._emitState("disconnected", "Đã ngắt chế độ Live");
      }
    }
  }

  global.LogiMentorLiveEngine = LogiMentorLiveEngine;
})(window);
