/**
 * LogiMentor AI — EdTech Student Edition (v2.0 UI & True Bilingual Neural Voice Engine)
 * - Giao diện chuẩn Linear / Notion hiện đại, dùng hệ thống Vector SVG sắc nét (không dùng emoji thô)
 * - Bộ đọc giọng nói Song ngữ Việt – Anh thế hệ mới:
 *   + Chặn triệt để giọng SAPI5 cổ điển ("Microsoft An") gây méo tiếng & dồn chữ
 *   + Ưu tiên giọng Azure Online Natural đa ngôn ngữ (Edge) hoặc tách luồng Song ngữ thực thụ (vi-VN + en-US trên Chrome)
 *   + Chuẩn hóa số tiền, ký hiệu toán học (>=, <=, 02x40'HC, 11/11), ngắt nghỉ lấy hơi 300ms tự nhiên giữa các mệnh đề.
 */

(function () {
  const DATA = window.LOGISTICS_DATA;

  const savedProvider =
    sessionStorage.getItem("logimentor_provider") ||
    localStorage.getItem("logimentor_provider") ||
    "gemini";

  function sanitizeClientGeminiKey(raw) {
    const str = String(raw || "").trim();
    if (!str) return "";
    const match = str.match(/(?:AIza[0-9A-Za-z_-]{20,80}|AQ\.[0-9A-Za-z._-]{20,160})/);
    if (match) return match[0];
    const cleaned = str.replace(/[\r\n]+/g, "").replace(/^['"`]+|['"`]+$/g, "").trim();
    return /^[\x21-\x7E]{16,180}$/.test(cleaned) ? cleaned : "";
  }

  // Dọn sạch mọi khóa API / Supabase bên thứ 3 cũ từng lưu trên trình duyệt (chỉ dùng biến môi trường máy chủ)
  const LEGACY_SECRET_KEYS = [
    "logimentor_gemini_key",
    "logivoice_gemini_key",
    "logimentor_vieneu_key",
    "logimentor_elevenlabs_key",
    "logimentor_fpt_key",
    "logimentor_deepgram_key",
    "logimentor_coze_bot_id",
    "logimentor_coze_token",
    "logimentor_supabase_url",
    "logimentor_supabase_anon_key"
  ];
  try {
    LEGACY_SECRET_KEYS.forEach(k => {
      localStorage.removeItem(k);
      sessionStorage.removeItem(k);
    });
  } catch (_) {}

  const savedGeminiKey = "";

  const savedSttEngine =
    sessionStorage.getItem("logimentor_stt_engine") ||
    localStorage.getItem("logimentor_stt_engine") ||
    "gemini_audio";

  const savedElevenLabsKey = "";

  const savedTtsEngine =
    sessionStorage.getItem("logimentor_tts_engine") ||
    localStorage.getItem("logimentor_tts_engine") ||
    "gemini_studio";

  const savedStudioVoice =
    sessionStorage.getItem("logimentor_studio_voice") ||
    localStorage.getItem("logimentor_studio_voice") ||
    "auto";

  const savedCozeBotId = "";

  const savedCozeToken = "";

  const state = {
    currentView: "home",
    selectedTrackId: DATA.tracks[1].id,
    selectedLevel: "Junior",
    selectedLang: "vi",
    startMode: "full",
    practiceMode: "practice",
    detectedRegion: "north",

    activeSessionId: "",
    questionsPlan: [],
    currentQIndex: 0,
    hasAskedFollowUpByQ: {},
    lastFollowupQuestionByQ: {},
    primaryDraftByQ: {},
    qaAnswersByQ: {},
    proctoringLogs: { tabSwitchCount: 0, fullscreenExitCount: 0, pasteDetected: false },
    personalizedCvSummary: "",
    personalizedCvQuestion: null,
    personalizedCvPdfDataUrl: "",
    personalizedCvFileName: "",

    // Voice, Studio TTS, Hands-Free & Barge-in State
    enableAiVoice: true,
    enableBargeIn: true,
    handsFreeMode: true,
    voiceRate: 1.0,
    isAiSpeaking: false,
    echoGateUntilMs: 0,
    lastAiSpokenNormalized: "",
    ttsProvider:
      savedTtsEngine === "vieneu_v4"
        ? "vieneu"
        : savedTtsEngine === "elevenlabs_pro"
        ? "elevenlabs"
        : savedTtsEngine === "fpt_ai_vn"
        ? "fpt_ai"
        : "auto",
    isAnalyzing: false,
    isSubmittingTurn: false,
    isMicRecording: false,
    userStoppedMic: true,
    activeMicTargetTextarea: null,
    activeMicRetryBtn: null,
    committedSpeechPrefix: "",
    lastAiSpokenText: "",
    spokenClausesSoFar: [],
    interruptionLog: [],
    lastAiBubbleEl: null,
    activeBrainAbortController: null,
    questionAskedAt: 0,
    firstTypedOrSpokenAt: 0,
    lastManualCalcOrTypeAt: 0,
    elapsedSec: 0,
    elapsedInterval: null,

    // Mini Calculator
    calcExpr: "",
    calcCurrentResult: "0",
    calcJustEvaluated: false,

    // AI Voice Studio (Gemini 4 Live & 3.8 + FPT.AI 3 Miền + ElevenLabs) Config
    ttsEngine: savedTtsEngine, // 'gemini_studio' | 'fpt_ai_vn' | 'elevenlabs_pro' | 'browser_standard'
    studioVoice: savedStudioVoice, // 'auto' | 'Aoede' | 'Kore' | 'Charon' | 'Orus' | 'Puck'
    sttEngine: savedSttEngine, // 'gemini_audio' | 'webspeech_hybrid'
    aiProvider: savedProvider, // 'gemini' | 'builtin' | 'coze'
    geminiApiKey: savedGeminiKey,
    geminiServerConfigured: false,
    // AI Voice Studio (Khóa được quản lý bảo mật 100% trên máy chủ Vercel)
    vieneuApiKey: "",
    vieneuServerConfigured: false,
    elevenLabsApiKey: "",
    elevenLabsServerConfigured: false,
    fptApiKey: "",
    fptAiServerConfigured: false,
    deepgramApiKey: "",
    deepgramServerConfigured: false,
    cozeBotId: "",
    cozeApiToken: "",
    supabaseUrl: "",
    supabaseAnonKey: "",
    cloudTeacherSessions: [],
    isCloudConnected: false,
    teacherAuthToken: sessionStorage.getItem("logimentor_teacher_token") || "",
    studentProfile: (() => {
      try {
        const raw = localStorage.getItem("logimentor_student_profile_v1");
        if (raw) {
          const parsed = JSON.parse(raw);
          // Dọn dữ liệu mẫu cũ (Khánh Nhi / 22123456 / sv@edu.vn) để popup Quick Start chỉ hiển thị placeholder mờ
          if (
            parsed &&
            (parsed.mssv === "22123456" || parsed.email === "sv@edu.vn" || parsed.name === "Khánh Nhi")
          ) {
            localStorage.removeItem("logimentor_student_profile_v1");
            return { name: "", mssv: "", email: "", classCode: "" };
          }
          return parsed;
        }
      } catch (_) {}
      return { name: "", mssv: "", email: "", classCode: "" };
    })(),
    currentReportSession: null
  };

  // ==================== CRISP LUCIDE VECTOR ICONS ====================
  const ICONS = {
    truck: `<svg viewBox="0 0 24 24" width="23" height="23" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M14 18V6a2 2 0 0 0-2-2H4a2 2 0 0 0-2 2v11a1 1 0 0 0 1 1h2"/><path d="M15 18H9"/><path d="M19 18h2a1 1 0 0 0 1-1v-3.65a1 1 0 0 0-.22-.624l-3.48-4.35A1 1 0 0 0 17.52 8H14"/><circle cx="17" cy="18" r="2"/><circle cx="7" cy="18" r="2"/></svg>`,
    warehouse: `<svg viewBox="0 0 24 24" width="23" height="23" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M22 8.35V20a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V8.35A2 2 0 0 1 3.26 6.5l8-3.2a2 2 0 0 1 1.48 0l8 3.2A2 2 0 0 1 22 8.35Z"/><path d="M6 18h12"/><path d="M6 14h12"/><rect width="12" height="12" x="6" y="10"/></svg>`,
    bike: `<svg viewBox="0 0 24 24" width="23" height="23" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="18.5" cy="17.5" r="3.5"/><circle cx="5.5" cy="17.5" r="3.5"/><circle cx="15" cy="5" r="1"/><path d="M12 17.5V14l-3-3 4-3 2 3h2"/></svg>`,
    ship: `<svg viewBox="0 0 24 24" width="23" height="23" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M2 21c.6.5 1.2 1 2.5 1 2.5 0 2.5-2 5-2 1.3 0 1.9.5 2.5 1 .6.5 1.2 1 2.5 1 2.5 0 2.5-2 5-2 1.3 0 1.9.5 2.5 1"/><path d="M19.38 20A11.6 11.6 0 0 0 21 14l-9-4-9 4c0 2.9.94 5.34 2.81 7.76"/><path d="M19 13V7a2 2 0 0 0-2-2H7a2 2 0 0 0-2 2v6"/><path d="M12 10v4"/><path d="M12 2v3"/></svg>`,
    "git-fork": `<svg viewBox="0 0 24 24" width="23" height="23" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="18" r="3"/><circle cx="6" cy="6" r="3"/><circle cx="18" cy="6" r="3"/><path d="M18 9v2c0 .6-.4 1-1 1H7c-.6 0-1-.4-1-1V9"/><path d="M12 12v3"/></svg>`,
    "bar-chart-3": `<svg viewBox="0 0 24 24" width="23" height="23" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 3v18h18"/><path d="M18 17V9"/><path d="M13 17V5"/><path d="M8 17v-3"/></svg>`,
    bot: `<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 8V4H8"/><rect width="16" height="12" x="4" y="8" rx="2"/><path d="M2 14h2"/><path d="M20 14h2"/><path d="M15 13v2"/><path d="M9 13v2"/></svg>`,
    mic: `<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><path d="M12 2a3 3 0 0 0-3 3v7a3 3 0 0 0 6 0V5a3 3 0 0 0-3-3Z"/><path d="M19 10v2a7 7 0 0 1-14 0v-2"/><line x1="12" x2="12" y1="19" y2="22"/></svg>`,
    sparkles: `<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m12 3-1.9 5.8a2 2 0 0 1-1.3 1.3L3 12l5.8 1.9a2 2 0 0 1 1.3 1.3L12 21l1.9-5.8a2 2 0 0 1 1.3-1.3L21 12l-5.8-1.9a2 2 0 0 1-1.3-1.3Z"/></svg>`,
    table: `<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><rect width="18" height="18" x="3" y="3" rx="2"/><path d="M3 9h18"/><path d="M3 15h18"/><path d="M9 9v12"/></svg>`,
    arrowUpRight: `<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round"><path d="M7 17 17 7"/><path d="M7 7h10v10"/></svg>`,
    check: `<svg viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"><polyline points="20 6 9 17 4 12"/></svg>`,
    cross: `<svg viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><path d="M18 6 6 18"/><path d="m6 6 12 12"/></svg>`,
    refresh: `<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 12a9 9 0 0 1 9-9 9.75 9.75 0 0 1 6.74 2.74L21 8"/><path d="M21 3v5h-5"/><path d="M21 12a9 9 0 0 1-9 9 9.75 9.75 0 0 1-6.74-2.74L3 16"/><path d="M8 16H3v5"/></svg>`,
    micSm: `<svg class="ui-svg-inline" viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 2a3 3 0 0 0-3 3v7a3 3 0 0 0 6 0V5a3 3 0 0 0-3-3Z"/><path d="M19 10v2a7 7 0 0 1-14 0v-2"/><line x1="12" x2="12" y1="19" y2="22"/></svg>`,
    volumeSm: `<svg class="ui-svg-inline" viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"/><path d="M15.54 8.46a5 5 0 0 1 0 7.07"/></svg>`,
    sparklesSm: `<svg class="ui-svg-inline" viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m12 3-1.9 5.8a2 2 0 0 1-1.3 1.3L3 12l5.8 1.9a2 2 0 0 1 1.3 1.3L12 21l1.9-5.8a2 2 0 0 1 1.3-1.3L21 12l-5.8-1.9a2 2 0 0 1-1.3-1.3Z"/></svg>`,
    waveformSm: `<svg class="ui-svg-inline" viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M2 10v3"/><path d="M6 6v11"/><path d="M10 3v18"/><path d="M14 8v7"/><path d="M18 5v13"/><path d="M22 10v3"/></svg>`,
    zapSm: `<svg class="ui-svg-inline" viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2"/></svg>`,
    settingsSm: `<svg class="ui-svg-inline" viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"/></svg>`,
    awardSm: `<svg class="ui-svg-inline" viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="8" r="6"/><path d="M15.477 12.89 17 22l-5-3-5 3 1.523-9.11"/></svg>`,
    rocketSm: `<svg class="ui-svg-inline" viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4.5 16.5c-1.5 1.26-2 5-2 5s3.74-.5 5-2c.71-.84.7-2.13-.09-2.91a2.18 2.18 0 0 0-2.91-.09z"/><path d="m12 15-3-3a22 22 0 0 1 2-3.95A12.88 12.88 0 0 1 22 2c0 2.72-.78 7.5-6 11a22.35 22.35 0 0 1-4 2z"/></svg>`,
    bookSm: `<svg class="ui-svg-inline" viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M2 3h6a4 4 0 0 1 4 4v14a3 3 0 0 0-3-3H2z"/><path d="M22 3h-6a4 4 0 0 0-4 4v14a3 3 0 0 1 3-3h7z"/></svg>`,
    fileTextSm: `<svg class="ui-svg-inline" viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M14.5 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7.5L14.5 2z"/><polyline points="14 2 14 8 20 8"/><line x1="16" x2="8" y1="13" y2="13"/><line x1="16" x2="8" y1="17" y2="17"/></svg>`,
    paperclipSm: `<svg class="ui-svg-inline" viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m21.44 11.05-9.19 9.19a6 6 0 0 1-8.49-8.49l8.57-8.57A4 4 0 1 1 18 8.84l-8.59 8.57a2 2 0 0 1-2.83-2.83l8.49-8.48"/></svg>`,
    searchSm: `<svg class="ui-svg-inline" viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="11" cy="11" r="8"/><path d="m21 21-4.3-4.3"/></svg>`,
    maximizeSm: `<svg class="ui-svg-inline" viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="15 3 21 3 21 9"/><polyline points="9 21 3 21 3 15"/><line x1="21" x2="14" y1="3" y2="10"/><line x1="3" x2="10" y1="21" y2="14"/></svg>`,
    minimizeSm: `<svg class="ui-svg-inline" viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="4 14 10 14 10 20"/><polyline points="20 10 14 10 14 4"/><line x1="14" x2="21" y1="10" y2="3"/><line x1="3" x2="10" y1="21" y2="14"/></svg>`,
    shieldSm: `<svg class="ui-svg-inline" viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/></svg>`,
    handshakeSm: `<svg class="ui-svg-inline" viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m11 17 2 2a1 1 0 1 0 3-3"/><path d="m14 14 2.5 2.5a1 1 0 1 0 3-3l-3.88-3.88a3 3 0 0 0-4.24 0l-.88.88a1 1 0 1 1-3-3l2.81-2.81a5.79 5.79 0 0 1 7.06-.87l.47.28a2 2 0 0 0 1.42.25L21 4"/><path d="m21 3 1 11h-2"/><path d="M3 3 2 14l6.5 6.5a1 1 0 1 0 3-3"/><path d="M3 4h8"/></svg>`,
    checkCircleSm: `<svg class="ui-svg-inline" viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M22 11.08V12a10 10 0 1 1-5.93-9.14"/><polyline points="22 4 12 14.01 9 11.01"/></svg>`,
    alertSm: `<svg class="ui-svg-inline" viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3Z"/><path d="M12 9v4"/><path d="M12 17h.01"/></svg>`,
    infoSm: `<svg class="ui-svg-inline" viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="10"/><path d="M12 16v-4"/><path d="M12 8h.01"/></svg>`,
    clockSm: `<svg class="ui-svg-inline" viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/></svg>`,
    stopSm: `<svg class="ui-svg-inline" viewBox="0 0 24 24" width="13" height="13" fill="currentColor" stroke="none" aria-hidden="true"><rect width="14" height="14" x="5" y="5" rx="2"/></svg>`,
    trendUpSm: `<svg class="ui-svg-inline" viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="22 7 13.5 15.5 8.5 10.5 2 17"/><polyline points="16 7 22 7 22 13"/></svg>`,
    imageSm: `<svg class="ui-svg-inline" viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect width="18" height="18" x="3" y="3" rx="2" ry="2"/><circle cx="9" cy="9" r="2"/><path d="m21 15-3.086-3.086a2 2 0 0 0-2.828 0L6 21"/></svg>`,
    flagVi: `<svg class="lang-flag-svg" viewBox="0 0 28 20" width="19" height="14" aria-hidden="true"><rect width="28" height="20" fill="#DA251D"/><polygon points="14,3.8 15.45,8.25 20.1,8.25 16.35,11 17.8,15.45 14,12.7 10.2,15.45 11.65,11 7.9,8.25 12.55,8.25" fill="#FFCD00"/></svg>`,
    flagEn: `<svg class="lang-flag-svg" viewBox="0 0 28 20" width="19" height="14" aria-hidden="true"><rect width="28" height="20" fill="#012169"/><path d="M0,0 L28,20 M28,0 L0,20" stroke="#FFFFFF" stroke-width="3.8"/><path d="M0,0 L28,20 M28,0 L0,20" stroke="#C8102E" stroke-width="2"/><path d="M14,0 V20 M0,10 H28" stroke="#FFFFFF" stroke-width="6"/><path d="M14,0 V20 M0,10 H28" stroke="#C8102E" stroke-width="3.6"/></svg>`,
    flagZh: `<svg class="lang-flag-svg" viewBox="0 0 28 20" width="19" height="14" aria-hidden="true"><rect width="28" height="20" fill="#DE2910"/><polygon points="6.2,3.2 7.05,5.8 9.8,5.8 7.58,7.42 8.43,10.02 6.2,8.4 3.97,10.02 4.82,7.42 2.6,5.8 5.35,5.8" fill="#FFDE00"/><circle cx="11.6" cy="2.9" r="0.95" fill="#FFDE00"/><circle cx="13.4" cy="4.9" r="0.95" fill="#FFDE00"/><circle cx="13.3" cy="7.6" r="0.95" fill="#FFDE00"/><circle cx="11.5" cy="9.6" r="0.95" fill="#FFDE00"/></svg>`
  };

  // ==================== DOM REFERENCES ====================
  const el = {};
  function initDOM() {
    const ids = [
      "view-home", "view-interview", "view-report",
      "btnBrandHome", "streakCountText", "sessionCountText", "btnOpenHistoryDrawer",
      "btnOpenApiModal", "apiConnectionDot", "apiStatusShortText", "homeQuickLangGroup",
      "domainsGrid", "heroResumeBanner", "qsResumeBanner",
      "btnBackHomeFromRoom", "roomTrackBadge", "roomLevelBadge", "roomDialectBadge",
      "questionStepperPills", "roomElapsedTimer", "btnFinishSessionEarly",
      "interviewLayoutGrid", "roomLiveToast", "mentorStageCard", "mentorAvatarIcon", "mentorNameLabel", "mentorRoleChip",
      "mentorStatusText", "waveformVisualizer", "voiceRateSelect", "btnReplayQuestionAudio",
      "btnOpenVoiceStudioFromRoom", "roomVoiceEngineBadge", "chkHandsFreeMode", "chkEnableAiVoice", "chkEnableBargeIn",
      "chatStream", "keywordHintPanel", "hintKeywordsTags", "hintGuideBullets",
      "btnMicRecord", "micBtnLabel", "btnDoneAnsweringQuick", "doneAnsweringLabel", "btnToggleKeywordHints",
      "starBadgeS", "starBadgeT", "starBadgeA", "starBadgeR",
      "vietlishQuickChips", "answerTranscriptInput", "micLiveNotice", "btnClearTranscript", "btnSubmitAnswer",
      "caseStudyAside", "btnToggleMobileSheet", "mobileSheetToggleLabel",
      "caseDomainBadge", "caseBoardTitle", "caseBoardTableMount", "caseNotesList",
      "tabBtnCalculator", "tabBtnScratchpad", "utilPaneCalculator", "utilPaneScratchpad",
      "calcExpressionDisplay", "calcResultDisplay", "calcLastHistory", "btnInsertCalcToAnswer",
      "scratchpadTextarea",
      "btnBackHomeFromReport", "reportSessionIdBadge", "btnToggleScoreJson", "btnPrintReport",
      "rawJsonPanel", "rawJsonPre", "btnCopyRawJson",
      "reportScoreCircleArc", "reportTotalScoreNum", "reportTrackBadge", "reportLevelBadge",
      "reportRecommendationTitle", "reportTimestampSub", "reportExecSummaryBox",
      "reportRadarMount", "reportRadarBarsMount", "reportQuestionsMount",
      "quickStartModal", "qsDomainIconBox", "qsDomainCodeBadge", "qsDomainTitle", "qsCasePreviewText",
      "btnCloseQuickStart", "qsLevelGroup", "qsLangGroup", "qsStartModeGroup", "btnCancelQuickStart", "btnStartPracticeNow",
      "historyModal", "btnClearAllHistory", "btnCloseHistoryModal", "historySessionsList",
      "apiConfigModal", "btnCloseApiModal", "ttsEngineSelect", "studioVoiceSelect", "studioVoicePickerRow",
      "btnTestStudioVoice", "geminiServerStatusBanner", "geminiServerStatusText",
      "sttEngineSelect", "aiProviderSelect", "geminiKeyFieldWrap",
      "geminiApiKeyInput", "elevenLabsKeyFieldWrap", "elevenLabsApiKeyInput", "cozeConfigFieldWrap", "cozeBotIdInput", "cozeApiTokenInput",
      "chkRememberGeminiKey", "btnCancelApiModal", "btnSaveApiModal",
      "view-teacher", "btnOpenTeacherPortal", "btnBackHomeFromTeacher", "btnExportTeacherExcel",
      "teacherDomainFilter", "teacherSearchInput",
      "tkActiveStudents", "tkTotalSessionsSub", "tkClassAvgScore", "tkPassRateSub",
      "tkStrongestAxis", "tkStrongestAxisScore", "tkWeakestAxis", "tkWeakestAxisScore",
      "teacherVisibleCountBadge", "teacherStudentsTbody", "teacherKnowledgeGapsList", "teacherActionInsightBox",
      "teacherStudentModal", "tsModalMssvBadge", "tsModalTrackBadge", "tsModalStudentName",
      "tsModalMetaSub", "btnCloseTeacherStudentModal", "tsModalTotalScore", "tsModalRadarMount",
      "tsModalRadarBarsMount", "tsModalMatchedKws", "tsModalMissingKws", "tsModalFeedbackBox",
      "btnOkTeacherStudentModal",
      "dmLevelBadge", "dmXpText", "dmGoalLabel", "dmProgressFill", "btnQuickLaunchRecommended",
      "teacherCloudStatusBadge", "teacherCloudDot", "teacherCloudStatusText", "btnSyncTeacherCloud",
      "teacherClassCodeInput", "qsStudentName", "qsStudentMssv", "qsStudentEmail", "qsClassCode",
      "supabaseUrlInput", "supabaseAnonKeyInput",
      "teacherAuthModal", "btnCloseTeacherAuthModal", "btnCancelTeacherAuthModal",
      "teacherPasscodeInput", "teacherAuthErrorMsg", "btnSubmitTeacherAuth", "btnLogoutTeacher",
      "btnNavStartPractice", "btnHeroStartPractice", "btnHeroExplore", "btnCtaStartPractice",
      "btnNavLogin", "btnMobileNavToggle", "navCenterMenu",
      "authChoiceModal", "btnCloseAuthChoiceModal", "btnCancelAuthChoiceModal",
      "btnChooseStudentLogin", "btnChooseTeacherLogin",
      "navLinkHome", "navLinkDomains", "navLinkHowItWorks", "navLinkAbout",
      "roomProgressText", "roomProgressFill", "mentorStateLabel",
      "btnRetrySessionReport", "btnScrollToDetailReport", "reportAiAdviceMount", "reportQuestionsSection"
    ];
    ids.forEach(id => {
      el[id] = document.getElementById(id);
    });
  }

  function escapeHtml(raw) {
    if (raw === null || raw === undefined) return "";
    return String(raw)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function getTrackById(trackId) {
    return DATA.tracks.find(t => t.id === trackId) || DATA.tracks[0];
  }

  function getActiveTrack() {
    return getTrackById(state.selectedTrackId);
  }

  const VOICE_PERSONA_OVERRIDES = {
    Aoede: {
      name: "Chị Minh Anh — Cố vấn Nhân sự Logistics",
      spokenNameVi: "chị Minh Anh, cố vấn tuyển dụng ngành hậu cần và chuỗi cung ứng",
      nameEn: "Sarah Minh — Senior Logistics Talent Coach",
      spokenNameEn: "Sarah, your Senior Logistics Talent Coach",
      nameZh: "林明英 — 资深物流招聘顾问",
      spokenNameZh: "林明英，资深物流与供应链招聘顾问"
    },
    Kore: {
      name: "Chị Thảo Vy — Trưởng phòng Vận hành Logistics",
      spokenNameVi: "chị Thảo Vy, Trưởng phòng Vận hành hậu cần",
      nameEn: "Chloe Vy — Logistics Operations Lead",
      spokenNameEn: "Chloe, your Logistics Operations Lead",
      nameZh: "陈草薇 — 物流运营主管",
      spokenNameZh: "陈草薇，物流运营主管"
    },
    Charon: {
      name: "Anh Hoàng Nam — Quản lý Vận hành",
      spokenNameVi: "anh Hoàng Nam, Quản lý Vận hành",
      nameEn: "Alex Nam — Logistics Operations Manager",
      spokenNameEn: "Alex, your Logistics Operations Manager",
      nameZh: "陈浩南 — 物流运营经理",
      spokenNameZh: "陈浩南，物流运营经理"
    },
    Orus: {
      name: "Anh Quốc Bảo — Giám đốc Chuỗi cung ứng",
      spokenNameVi: "anh Quốc Bảo, Giám đốc Chuỗi cung ứng",
      nameEn: "David Bao — Supply Chain Director",
      spokenNameEn: "David, your Supply Chain Director",
      nameZh: "张国宝 — 供应链总监",
      spokenNameZh: "张国宝，跨国企业供应链总监"
    },
    Puck: {
      name: "Anh Minh Khôi — Chuyên gia Giải pháp Logistics",
      spokenNameVi: "anh Minh Khôi, Chuyên gia Giải pháp hậu cần",
      nameEn: "Ryan Khoi — Logistics Solutions Lead",
      spokenNameEn: "Ryan, your Logistics Solutions Lead",
      nameZh: "黎明凯 — 物流解决方案专家",
      spokenNameZh: "黎明凯，物流解决方案专家"
    }
  };

  function getActiveMentor() {
    const base = DATA.mentorsByLevel[state.selectedLevel] || DATA.mentorsByLevel.Junior;
    const override =
      state.studioVoice && state.studioVoice !== "auto"
        ? VOICE_PERSONA_OVERRIDES[state.studioVoice]
        : null;
    return override ? { ...base, ...override } : base;
  }

  // ==================== GAMIFICATION: STREAK & SESSIONS ====================
  const SESSIONS_STORAGE_KEY = "logimentor_student_sessions_v1";
  const STREAK_STORAGE_KEY = "logimentor_student_streak_v1";

  function getTodayIsoDate() {
    const now = new Date();
    return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(
      now.getDate()
    ).padStart(2, "0")}`;
  }

  function extractSessionDateIso(sess) {
    if (!sess || typeof sess !== "object") return getTodayIsoDate();
    if (typeof sess.createdDateIso === "string" && /^\d{4}-\d{2}-\d{2}$/.test(sess.createdDateIso)) {
      return sess.createdDateIso;
    }
    if (typeof sess.createdIso === "string" && /^\d{4}-\d{2}-\d{2}/.test(sess.createdIso)) {
      return sess.createdIso.slice(0, 10);
    }
    const raw = String(sess.createdAt || "").trim();
    if (/^\d{4}-\d{2}-\d{2}/.test(raw)) return raw.slice(0, 10);
    const vnMatch = raw.match(/(\d{1,2})\/(\d{1,2})\/(\d{4})/);
    if (vnMatch) {
      return `${vnMatch[3]}-${vnMatch[2].padStart(2, "0")}-${vnMatch[1].padStart(2, "0")}`;
    }
    return getTodayIsoDate();
  }

  function extractSessionTimestampMs(sess) {
    if (!sess || typeof sess !== "object") return 0;
    if (sess.createdIso) {
      const t = Date.parse(sess.createdIso);
      if (Number.isFinite(t)) return t;
    }
    const isoDate = extractSessionDateIso(sess);
    const t2 = Date.parse(`${isoDate}T00:00:00`);
    return Number.isFinite(t2) ? t2 : 0;
  }

  function normalizeSavedSessionReport(sessionObj) {
    if (!sessionObj || typeof sessionObj !== "object") return { session: sessionObj, changed: false };
    const report = sessionObj.reportJson || sessionObj.evaluation;
    if (!report || !Array.isArray(report.question_evaluations) || !report.question_evaluations.length) {
      return { session: sessionObj, changed: false };
    }
    const qEvals = report.question_evaluations;
    const totalQ = qEvals.length;
    const zeroCount = qEvals.filter(q => (Number(q?.score) || 0) === 0).length;
    const sum = qEvals.reduce((acc, q) => acc + Math.max(0, Math.min(100, Math.round(Number(q?.score) || 0))), 0);
    const computedTotal = Math.round(sum / totalQ);
    const curTotal = Number(report.total_score) || 0;
    const shouldFix = sessionObj.sessionId === "sess-customs-044031" || Math.abs(curTotal - computedTotal) >= 5;
    if (!shouldFix) return { session: sessionObj, changed: false };

    const answeredRatio = (totalQ - zeroCount) / totalQ;
    report.total_score = computedTotal;
    if (report.radar_scores && typeof report.radar_scores === "object" && zeroCount > 0) {
      const clampAxis = val => {
        const base = Math.max(0, Math.min(100, Math.round(Number(val) || 0)));
        if (zeroCount === totalQ) return 0;
        return Math.min(base, Math.round(base * answeredRatio + computedTotal * (1 - answeredRatio)));
      };
      report.radar_scores = {
        domain_knowledge: clampAxis(report.radar_scores.domain_knowledge),
        case_study_solving: clampAxis(report.radar_scores.case_study_solving),
        kpi_data_thinking: clampAxis(report.radar_scores.kpi_data_thinking),
        communication_star: clampAxis(report.radar_scores.communication_star)
      };
    }
    report.recommendation =
      computedTotal >= 85
        ? "Strong Hire"
        : computedTotal >= 70
        ? "Proceed to Next Round"
        : computedTotal >= 50
        ? "Consider / Hold"
        : "No Hire";
    sessionObj.reportJson = report;
    return { session: sessionObj, changed: true };
  }

  function getSavedSessions() {
    try {
      const raw = localStorage.getItem(SESSIONS_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) {
          let mutated = false;
          const sanitized = parsed.map(item => {
            const res = normalizeSavedSessionReport(item);
            if (res.changed) mutated = true;
            return res.session;
          });
          if (mutated) {
            try {
              localStorage.setItem(SESSIONS_STORAGE_KEY, JSON.stringify(sanitized));
            } catch (_) {}
          }
          return sanitized;
        }
      }
    } catch (_) {}
    return [];
  }

  function saveSessionRecord(sessionObj) {
    const list = getSavedSessions().filter(s => s.sessionId !== sessionObj.sessionId);
    sessionObj.studentProfile = { ...(state.studentProfile || {}) };
    list.unshift(sessionObj);
    const trimmed = list.slice(0, 30);
    trimmed.forEach((item, idx) => {
      if (idx >= 5 && Array.isArray(item.answers)) {
        item.answers.forEach(a => a && delete a.audioDataUrl);
      }
    });
    try {
      localStorage.setItem(SESSIONS_STORAGE_KEY, JSON.stringify(trimmed));
    } catch (_) {
      trimmed.forEach(item => {
        if (Array.isArray(item.answers)) item.answers.forEach(a => a && delete a.audioDataUrl);
      });
      try {
        localStorage.setItem(SESSIONS_STORAGE_KEY, JSON.stringify(trimmed));
      } catch (__) {}
    }
    recordDailyPracticeStreak();
    refreshNavbarGamificationPills();
    syncSessionToCloud(sessionObj);
  }

  function saveStudentProfileFromModal() {
    const profile = {
      name: (el.qsStudentName?.value || "").trim(),
      mssv: (el.qsStudentMssv?.value || "").trim(),
      email: (el.qsStudentEmail?.value || "").trim(),
      classCode: ((el.qsClassCode?.value || "LOGI-K22A").trim() || "LOGI-K22A").toUpperCase()
    };
    state.studentProfile = profile;
    try {
      localStorage.setItem("logimentor_student_profile_v1", JSON.stringify(profile));
    } catch (_) {}
  }

  function buildCloudPayloadFromSession(sess) {
    const ev = sess.reportJson || sess.evaluation || {};
    const qEvals = Array.isArray(ev.question_evaluations) ? ev.question_evaluations : [];
    const matched = new Set();
    const missing = new Set();
    qEvals.forEach(q => {
      (q.matched_keywords || []).forEach(k => matched.add(k));
      (q.missing_keywords || []).forEach(k => missing.add(k));
    });
    const prof = sess.studentProfile || state.studentProfile || {};
    return {
      session_id: sess.sessionId || `sess_${Date.now()}`,
      class_code: (prof.classCode || "LOGI-K22A").toUpperCase(),
      mssv: prof.mssv || `SV-${String(Date.now()).slice(-4)}`,
      student_name: prof.name || "Sinh viên Thực hành",
      student_email: prof.email || "sinhvien@edu.vn",
      track_id: String(sess.trackId || "WMS").trim().toUpperCase(),
      level: sess.level || "Junior",
      language: sess.lang || sess.language || "vi",
      total_score: Math.max(0, Math.min(100, Math.round(Number(ev.total_score) || 0))),
      radar_scores: ev.radar_scores || {
        domain_knowledge: 0,
        case_study_solving: 0,
        kpi_data_thinking: 0,
        communication_star: 0
      },
      matched_keywords: Array.from(matched),
      missing_keywords: Array.from(missing),
      feedback:
        qEvals[0]?.feedback ||
        ev.executive_summary?.weaknesses?.[0] ||
        ev.executive_summary?.strengths?.[0] ||
        ""
    };
  }

  async function syncSessionToCloud(sessionObj) {
    const payload = buildCloudPayloadFromSession(sessionObj);
    const isHttp = window.location.protocol === "http:" || window.location.protocol === "https:";

    // 1. Ưu tiên Serverless API trên Vercel (/api/sessions)
    if (isHttp) {
      try {
        const resp = await fetch("/api/sessions", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload)
        });
        if (resp.ok) {
          state.isCloudConnected = true;
          return true;
        }
      } catch (_) {}
    }

    // Chỉ đồng bộ qua endpoint máy chủ /api/sessions (không gọi thẳng Supabase từ trình duyệt)
    return false;
  }

  function updateTeacherCloudStatusUI(connected, labelText) {
    if (el.teacherCloudStatusBadge) {
      el.teacherCloudStatusBadge.classList.toggle("live", Boolean(connected));
    }
    if (el.teacherCloudStatusText) {
      el.teacherCloudStatusText.textContent = labelText;
    }
  }

  async function fetchTeacherSessionsFromCloud() {
    if (!state.teacherAuthToken) {
      requestOpenTeacherPortal();
      return false;
    }
    const classCode = ((el.teacherClassCodeInput?.value || "LOGI-K22A").trim() || "LOGI-K22A").toUpperCase();
    const isHttp = window.location.protocol === "http:" || window.location.protocol === "https:";
    updateTeacherCloudStatusUI(false, "Đang đồng bộ Cloud...");

    // Lấy dữ liệu qua Vercel Serverless /api/sessions (có bảo vệ x-teacher-token)
    if (isHttp) {
      try {
        const resp = await fetch(`/api/sessions?class_code=${encodeURIComponent(classCode)}`, {
          headers: { "x-teacher-token": state.teacherAuthToken }
        });
        if (resp.status === 401) {
          logoutTeacherPortal(true);
          return false;
        }
        if (resp.ok) {
          const data = await resp.json();
          if (data && data.configured && Array.isArray(data.sessions)) {
            state.cloudTeacherSessions = data.sessions;
            state.isCloudConnected = true;
            updateTeacherCloudStatusUI(true, `Cloud Live (${data.sessions.length} bài)`);
            renderTeacherPortal();
            return true;
          }
        }
      } catch (_) {}
    }

    state.isCloudConnected = false;
    updateTeacherCloudStatusUI(false, "Dữ liệu Demo Mẫu (Local)");
    renderTeacherPortal();
    return false;
  }

  function getStreakInfo() {
    try {
      const raw = localStorage.getItem(STREAK_STORAGE_KEY);
      if (raw) return JSON.parse(raw);
    } catch (_) {}
    return { count: 1, lastDate: getTodayIsoDate() };
  }

  function recordDailyPracticeStreak() {
    const today = getTodayIsoDate();
    const info = getStreakInfo();
    if (info.lastDate === today) {
      info.count = Math.max(1, Number(info.count) || 1);
    } else {
      const prev = new Date(info.lastDate + "T00:00:00");
      const curr = new Date(today + "T00:00:00");
      const diffDays = Math.round((curr - prev) / 86400000);
      info.count = diffDays === 1 ? (Number(info.count) || 1) + 1 : 1;
      info.lastDate = today;
    }
    try {
      localStorage.setItem(STREAK_STORAGE_KEY, JSON.stringify(info));
    } catch (_) {}
    return info;
  }

  function refreshNavbarGamificationPills() {
    const sessions = getSavedSessions();
    const streak = getStreakInfo();
    if (el.streakCountText) el.streakCountText.textContent = `${streak.count} ngày Streak`;
    if (el.sessionCountText) el.sessionCountText.textContent = `${sessions.length} buổi đã tập`;

    // Giảm nhiễu thị giác cho người mới: ẩn pill Streak & Số buổi khi chưa hoàn thành buổi tập nào
    const streakPillEl = document.getElementById("streakBadgePill");
    const sessionsPillEl = document.getElementById("sessionsBadgePill");
    const hasProgress = sessions.length > 0;
    if (streakPillEl) streakPillEl.style.display = hasProgress ? "" : "none";
    if (sessionsPillEl) sessionsPillEl.style.display = hasProgress ? "" : "none";

    // Cập nhật Daily Mission & XP Card
    const xp = sessions.length * 50;
    const todayIso = getTodayIsoDate();
    const todaySessions = sessions.filter(s => extractSessionDateIso(s) === todayIso).length;
    const levelHtml =
      xp >= 300
        ? `${ICONS.awardSm} <span>Chuyên gia Supply Chain</span>`
        : xp >= 100
        ? `${ICONS.rocketSm} <span>Thực chiến Junior</span>`
        : `${ICONS.zapSm} <span>Tân binh Logistics</span>`;

    if (el.dmLevelBadge) el.dmLevelBadge.innerHTML = levelHtml;
    if (el.dmXpText) el.dmXpText.textContent = `${xp} XP`;
    if (el.dmGoalLabel) {
      el.dmGoalLabel.innerHTML =
        todaySessions >= 1
          ? `Mục tiêu hôm nay: <strong>${todaySessions}/1 buổi · Đạt</strong>`
          : `Mục tiêu hôm nay: <strong>0/1 buổi</strong>`;
    }
    if (el.dmProgressFill) {
      el.dmProgressFill.style.width = `${todaySessions >= 1 ? 100 : 12}%`;
    }

    const isGeminiReady =
      hasGeminiCapability() &&
      (state.aiProvider === "gemini" ||
        state.ttsEngine === "gemini_studio" ||
        state.sttEngine === "gemini_audio");
    const isCozeReady = state.aiProvider === "coze" && Boolean(state.cozeBotId && state.cozeApiToken);
    if (el.apiConnectionDot) {
      el.apiConnectionDot.classList.toggle("connected", isGeminiReady || isCozeReady);
    }
    if (el.apiStatusShortText) {
      el.apiStatusShortText.textContent = isGeminiReady
        ? "AI Voice Studio"
        : isCozeReady
        ? "Coze Bot Live"
        : "Cài đặt Voice AI";
    }
    updateGeminiBannerUI();
    renderDomainsGrid();
  }

  function hasGeminiCapability() {
    return Boolean((state.geminiApiKey && state.geminiApiKey.trim()) || state.geminiServerConfigured);
  }

  function hasElevenLabsCapability() {
    return Boolean((state.elevenLabsApiKey && state.elevenLabsApiKey.trim()) || state.elevenLabsServerConfigured);
  }

  function hasVieNeuCapability() {
    return Boolean((state.vieneuApiKey && state.vieneuApiKey.trim()) || state.vieneuServerConfigured);
  }

  function hasFptAiCapability() {
    return Boolean((state.fptApiKey && state.fptApiKey.trim()) || state.fptAiServerConfigured);
  }

  function isStudioTtsEngine(engine = state.ttsEngine) {
    return (
      engine === "gemini_studio" ||
      engine === "vieneu_v4" ||
      engine === "elevenlabs_pro" ||
      engine === "fpt_ai_vn"
    );
  }

  function mapEngineToTtsProvider(engine = state.ttsEngine) {
    if (engine === "vieneu_v4") return "vieneu";
    if (engine === "elevenlabs_pro") return "elevenlabs";
    if (engine === "fpt_ai_vn") return "fpt_ai";
    return "auto";
  }

  function hasStudioTtsCapability() {
    if (window.location.protocol === "http:" || window.location.protocol === "https:") {
      return true;
    }
    if (state.ttsEngine === "fpt_ai_vn") {
      return hasFptAiCapability() || hasGeminiCapability() || hasElevenLabsCapability();
    }
    if (state.ttsEngine === "elevenlabs_pro") {
      return hasElevenLabsCapability() || hasGeminiCapability();
    }
    return hasGeminiCapability() || hasElevenLabsCapability() || hasFptAiCapability();
  }

  async function detectServerGeminiStatus() {
    const isHttp = window.location.protocol === "http:" || window.location.protocol === "https:";
    if (!isHttp) {
      updateGeminiBannerUI();
      return;
    }
    try {
      const resp = await fetch("/api/ai/status");
      if (resp.ok) {
        const data = await resp.json();
        if (data && data.geminiServerConfigured) {
          state.geminiServerConfigured = true;
          if (!localStorage.getItem("logimentor_tts_engine")) state.ttsEngine = "gemini_studio";
          if (!localStorage.getItem("logimentor_stt_engine")) state.sttEngine = "gemini_audio";
          if (!localStorage.getItem("logimentor_provider")) state.aiProvider = "gemini";
        }
        if (data && data.vieneuConfigured) {
          state.vieneuServerConfigured = true;
        }
        if (data && data.elevenLabsConfigured) {
          state.elevenLabsServerConfigured = true;
        }
        if (data && data.fptAiConfigured) {
          state.fptAiServerConfigured = true;
        } else {
          state.fptAiServerConfigured = false;
          const fptOpt = document.getElementById("optFptAiTts");
          if (fptOpt) {
            fptOpt.disabled = true;
            fptOpt.textContent = "FPT.AI — Giọng Việt 3 Miền (Chưa cấu hình key)";
          }
          if (state.ttsEngine === "fpt_ai_vn") {
            state.ttsEngine = "gemini_studio";
          }
        }
        if (data && data.deepgramConfigured) {
          state.deepgramServerConfigured = true;
        } else {
          state.deepgramServerConfigured = false;
          const dgOpt = document.querySelector('#sttEngineSelect option[value="deepgram_nova3"]');
          if (dgOpt) {
            dgOpt.disabled = true;
            dgOpt.textContent = "Deepgram Nova-3 — Đa Ngôn Ngữ Vietlish (Chưa cấu hình key)";
          }
          if (state.sttEngine === "deepgram_nova3") {
            state.sttEngine = "gemini_audio";
          }
        }
      }
    } catch (_) {}
    refreshNavbarGamificationPills();
  }

  function updateGeminiBannerUI() {
    const ready = hasGeminiCapability();
    const vnReady = hasVieNeuCapability();
    const elReady = hasElevenLabsCapability();
    if (el.geminiServerStatusBanner) {
      el.geminiServerStatusBanner.classList.toggle("connected", ready || vnReady || elReady);
    }
    if (el.geminiServerStatusText) {
      if (state.geminiServerConfigured) {
        el.geminiServerStatusText.innerHTML =
          `${ICONS.checkCircleSm} <span><strong>Hệ thống Âm thanh &amp; AI Mentor đã sẵn sàng!</strong> Bạn có thể nghe thử giọng bên dưới và bắt đầu luyện tập ngay.</span>`;
      } else if (state.geminiApiKey) {
        el.geminiServerStatusText.innerHTML =
          `${ICONS.checkCircleSm} <span><strong>Đã kết nối khóa AI cá nhân!</strong> Giọng đọc và chấm điểm đã sẵn sàng.</span>`;
      } else {
        el.geminiServerStatusText.innerHTML =
          `${ICONS.infoSm} <span>Hệ thống giọng AI đang được quản lý bảo mật trên máy chủ. Bạn vẫn có thể chọn <strong>Giọng Trình Duyệt</strong> nếu máy chủ tạm bảo trì.</span>`;
      }
    }
    const fptOpt = document.getElementById("optFptAiTts");
    if (fptOpt) {
      const showFpt = hasFptAiCapability() || state.ttsEngine === "fpt_ai_vn";
      fptOpt.hidden = !showFpt;
      fptOpt.disabled = !showFpt;
    }
    if (el.roomVoiceEngineBadge) {
      if (
        (state.ttsEngine === "vieneu_v4" && (vnReady || ready)) ||
        (state.ttsEngine === "gemini_studio" && vnReady && state.selectedLang === "vi")
      ) {
        el.roomVoiceEngineBadge.innerHTML = `${ICONS.waveformSm} <span>VieNeu v4 Studio</span>`;
      } else if (state.ttsEngine === "fpt_ai_vn" && (hasFptAiCapability() || ready)) {
        el.roomVoiceEngineBadge.innerHTML = `${ICONS.flagVi} <span>FPT.AI 3 Miền</span>`;
      } else if (state.ttsEngine === "elevenlabs_pro" && (elReady || ready)) {
        el.roomVoiceEngineBadge.innerHTML = `${ICONS.micSm} <span>ElevenLabs Pro</span>`;
      } else if (ready && state.ttsEngine === "gemini_studio") {
        el.roomVoiceEngineBadge.innerHTML = `${ICONS.sparklesSm} <span>Gemini 3.8 TTS</span>`;
      } else {
        el.roomVoiceEngineBadge.innerHTML = `${ICONS.settingsSm} <span>Cài giọng Studio</span>`;
      }
    }
  }

  // ==================== ROUTING ====================
  function switchView(viewName, hashTarget) {
    if (viewName !== "interview") {
      if (state.currentView === "interview" && state.questionsPlan.length > 0) {
        saveActiveSessionSnapshot();
      }
      stopAllAiSpeech();
      stopElapsedTimer();
      if (state.isMicRecording && state.activeMicTargetTextarea === el.answerTranscriptInput) {
        stopMicRecording();
      }
    }

    state.currentView = viewName;
    const views = {
      home: el["view-home"],
      interview: el["view-interview"],
      report: el["view-report"],
      teacher: el["view-teacher"]
    };
    Object.entries(views).forEach(([k, dom]) => {
      if (dom) dom.classList.toggle("active", k === viewName);
    });

    if (viewName === "home") {
      renderResumeSessionBanners();
    }

    if (hashTarget && window.location.hash !== `#${hashTarget}`) {
      try {
        history.replaceState(null, "", `#${hashTarget}`);
      } catch (_) {
        window.location.hash = hashTarget;
      }
    }
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  function openTeacherAuthModal(errorMessage = "") {
    if (el.teacherPasscodeInput) el.teacherPasscodeInput.value = "";
    if (el.teacherAuthErrorMsg) {
      el.teacherAuthErrorMsg.textContent = errorMessage;
      el.teacherAuthErrorMsg.style.display = errorMessage ? "block" : "none";
    }
    el.teacherAuthModal?.classList.add("open");
    setTimeout(() => el.teacherPasscodeInput?.focus(), 60);
  }

  function enterTeacherPortalAuthorized() {
    renderTeacherPortal();
    switchView("teacher", "/teacher");
    fetchTeacherSessionsFromCloud();
  }

  async function requestOpenTeacherPortal() {
    if (!state.teacherAuthToken) {
      switchView("home", "/");
      openTeacherAuthModal();
      return;
    }

    const isHttp = window.location.protocol === "http:" || window.location.protocol === "https:";
    if (isHttp) {
      try {
        const r = await fetch("/api/teacher-auth", {
          headers: { "x-teacher-token": state.teacherAuthToken }
        });
        if (r.ok) {
          const data = await r.json();
          if (!data?.authenticated) {
            state.teacherAuthToken = "";
            sessionStorage.removeItem("logimentor_teacher_token");
            switchView("home", "/");
            openTeacherAuthModal("Phiên Giảng viên đã hết hạn. Vui lòng nhập lại mã.");
            return;
          }
        }
      } catch (_) {}
    }
    enterTeacherPortalAuthorized();
  }

  async function submitTeacherAuthLogin() {
    const passcode = (el.teacherPasscodeInput?.value || "").trim();
    if (!passcode) {
      if (el.teacherAuthErrorMsg) {
        el.teacherAuthErrorMsg.textContent = "Vui lòng nhập mã xác thực Giảng viên.";
        el.teacherAuthErrorMsg.style.display = "block";
      }
      return;
    }

    const origText = el.btnSubmitTeacherAuth?.textContent || "Mở Cổng Giảng viên";
    if (el.btnSubmitTeacherAuth) {
      el.btnSubmitTeacherAuth.disabled = true;
      el.btnSubmitTeacherAuth.textContent = "Đang xác thực...";
    }

    try {
      const isHttp = window.location.protocol === "http:" || window.location.protocol === "https:";
      if (isHttp) {
        const resp = await fetch("/api/teacher-auth", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ passcode })
        });
        const data = await resp.json().catch(() => ({}));
        if (!resp.ok || !data?.token) {
          if (el.teacherAuthErrorMsg) {
            el.teacherAuthErrorMsg.textContent =
              data?.message || "Mã xác thực Giảng viên không chính xác.";
            el.teacherAuthErrorMsg.style.display = "block";
          }
          return;
        }
        state.teacherAuthToken = data.token;
        sessionStorage.setItem("logimentor_teacher_token", data.token);
      } else {
        // Fallback khi test file:// cục bộ
        if (passcode !== "LOGIMENTOR-GV-2026") {
          if (el.teacherAuthErrorMsg) {
            el.teacherAuthErrorMsg.textContent = "Mã xác thực Giảng viên không chính xác.";
            el.teacherAuthErrorMsg.style.display = "block";
          }
          return;
        }
        state.teacherAuthToken = "local-teacher-session";
        sessionStorage.setItem("logimentor_teacher_token", state.teacherAuthToken);
      }

      el.teacherAuthModal?.classList.remove("open");
      enterTeacherPortalAuthorized();
    } finally {
      if (el.btnSubmitTeacherAuth) {
        el.btnSubmitTeacherAuth.disabled = false;
        el.btnSubmitTeacherAuth.textContent = origText;
      }
    }
  }

  function logoutTeacherPortal(reopenLogin = false) {
    state.teacherAuthToken = "";
    sessionStorage.removeItem("logimentor_teacher_token");
    switchView("home", "/");
    if (reopenLogin) {
      openTeacherAuthModal("Vui lòng xác thực lại quyền Giảng viên.");
    }
  }

  function handleHashChange() {
    const rawHash = (window.location.hash || "#/").replace(/^#/, "");
    if (rawHash === "/teacher") {
      requestOpenTeacherPortal();
      return;
    } else if (rawHash.startsWith("/report/")) {
      const sessionId = rawHash.replace("/report/", "").trim();
      const found = getSavedSessions().find(s => s.sessionId === sessionId);
      if (found) {
        renderReportView(found);
        switchView("report", `/report/${found.sessionId}`);
        return;
      }
    } else if (rawHash.startsWith("/interview")) {
      if (state.questionsPlan.length > 0) {
        switchView("interview", "/interview");
        return;
      }
      if (readActiveSessionSnapshot()) {
        resumeSavedPracticeSession({ silentSpeech: true });
        return;
      }
    }
    switchView("home", "/");
  }

  // ==================== HOME PAGE: 6 BENTO DOMAIN CARDS ====================
  const DOMAIN_VISUALS = {
    tms: `<svg viewBox="0 0 140 88" width="128" height="82" fill="none" xmlns="http://www.w3.org/2000/svg">
      <path d="M12 64 H128" stroke="#D8E7FA" stroke-width="3" stroke-linecap="round"/>
      <rect x="18" y="22" width="68" height="36" rx="4" fill="#EEF5FC" stroke="#142B4A" stroke-width="2.5"/>
      <line x1="34" y1="28" x2="34" y2="52" stroke="#2877C7" stroke-width="2" stroke-linecap="round"/>
      <line x1="52" y1="28" x2="52" y2="52" stroke="#2877C7" stroke-width="2" stroke-linecap="round"/>
      <line x1="70" y1="28" x2="70" y2="52" stroke="#2877C7" stroke-width="2" stroke-linecap="round"/>
      <path d="M86 30 H108 L120 42 V58 H86 V30 Z" fill="#FFFFFF" stroke="#142B4A" stroke-width="2.5" stroke-linejoin="round"/>
      <path d="M94 36 H106 L113 43 H94 V36 Z" fill="#49B9D5" opacity="0.5" stroke="#142B4A" stroke-width="1.8"/>
      <circle cx="36" cy="60" r="8" fill="#FFFFFF" stroke="#142B4A" stroke-width="2.5"/><circle cx="36" cy="60" r="3" fill="#2877C7"/>
      <circle cx="66" cy="60" r="8" fill="#FFFFFF" stroke="#142B4A" stroke-width="2.5"/><circle cx="66" cy="60" r="3" fill="#2877C7"/>
      <circle cx="104" cy="60" r="8" fill="#FFFFFF" stroke="#142B4A" stroke-width="2.5"/><circle cx="104" cy="60" r="3" fill="#2877C7"/>
    </svg>`,
    wms: `<svg viewBox="0 0 140 88" width="128" height="82" fill="none" xmlns="http://www.w3.org/2000/svg">
      <path d="M22 34 L70 14 L118 34 V70 H22 V34 Z" fill="#EEF5FC" stroke="#142B4A" stroke-width="2.5" stroke-linejoin="round"/>
      <path d="M40 42 H100 V70 H40 V42 Z" fill="#FFFFFF" stroke="#2877C7" stroke-width="2"/>
      <line x1="40" y1="52" x2="100" y2="52" stroke="#2877C7" stroke-width="1.8"/>
      <line x1="40" y1="61" x2="100" y2="61" stroke="#2877C7" stroke-width="1.8"/>
      <rect x="48" y="45" width="14" height="12" rx="1.5" fill="#2877C7" opacity="0.85"/>
      <rect x="66" y="45" width="14" height="12" rx="1.5" fill="#49B9D5" opacity="0.85"/>
      <rect x="82" y="54" width="14" height="14" rx="1.5" fill="#142B4A"/>
    </svg>`,
    last_mile: `<svg viewBox="0 0 140 88" width="128" height="82" fill="none" xmlns="http://www.w3.org/2000/svg">
      <path d="M24 62 C 50 62, 54 24, 80 28 C 102 32, 102 58, 122 44" stroke="#2877C7" stroke-width="2.5" stroke-dasharray="4 4"/>
      <rect x="20" y="46" width="28" height="24" rx="4" fill="#EEF5FC" stroke="#142B4A" stroke-width="2.3"/>
      <path d="M20 53 H48 M34 46 V55" stroke="#2877C7" stroke-width="2"/>
      <path d="M84 14 C 75 14 68 21 68 30 C 68 41 84 54 84 54 C 84 54 100 41 100 30 C 100 21 93 14 84 14 Z" fill="#2877C7" stroke="#142B4A" stroke-width="2.3"/>
      <circle cx="84" cy="30" r="6" fill="#FFFFFF"/>
      <circle cx="116" cy="44" r="10" fill="#10B981" opacity="0.16"/>
      <path d="M111 44 L115 48 L122 40" stroke="#142B4A" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"/>
    </svg>`,
    customs: `<svg viewBox="0 0 140 88" width="128" height="82" fill="none" xmlns="http://www.w3.org/2000/svg">
      <rect x="26" y="16" width="46" height="58" rx="5" fill="#FFFFFF" stroke="#142B4A" stroke-width="2.4"/>
      <rect x="40" y="11" width="18" height="9" rx="2.5" fill="#2877C7"/>
      <path d="M35 32 L38 35 L44 29 M48 32 H63" stroke="#2877C7" stroke-width="2" stroke-linecap="round"/>
      <path d="M35 45 L38 48 L44 42 M48 45 H63" stroke="#2877C7" stroke-width="2" stroke-linecap="round"/>
      <path d="M35 58 L38 61 L44 55 M48 58 H60" stroke="#2877C7" stroke-width="2" stroke-linecap="round"/>
      <path d="M74 56 L84 68 H118 L126 56 H74 Z" fill="#142B4A"/>
      <rect x="84" y="42" width="18" height="12" rx="1.5" fill="#2877C7"/>
      <rect x="104" y="42" width="14" height="12" rx="1.5" fill="#49B9D5"/>
      <path d="M70 72 Q 86 68 100 72 T 130 72" stroke="#2877C7" stroke-width="2.2" stroke-linecap="round"/>
    </svg>`,
    supply_chain: `<svg viewBox="0 0 140 88" width="128" height="82" fill="none" xmlns="http://www.w3.org/2000/svg">
      <line x1="34" y1="44" x2="70" y2="22" stroke="#2877C7" stroke-width="2.2"/>
      <line x1="34" y1="44" x2="70" y2="66" stroke="#2877C7" stroke-width="2.2"/>
      <line x1="70" y1="22" x2="108" y2="44" stroke="#142B4A" stroke-width="2.2"/>
      <line x1="70" y1="66" x2="108" y2="44" stroke="#142B4A" stroke-width="2.2"/>
      <circle cx="34" cy="44" r="11" fill="#EEF5FC" stroke="#142B4A" stroke-width="2.4"/>
      <circle cx="70" cy="22" r="10" fill="#2877C7" stroke="#142B4A" stroke-width="2.2"/>
      <circle cx="70" cy="66" r="10" fill="#49B9D5" stroke="#142B4A" stroke-width="2.2"/>
      <circle cx="108" cy="44" r="12" fill="#142B4A"/>
      <circle cx="108" cy="44" r="4.5" fill="#49B9D5"/>
    </svg>`,
    logistics_ba: `<svg viewBox="0 0 140 88" width="128" height="82" fill="none" xmlns="http://www.w3.org/2000/svg">
      <rect x="24" y="16" width="92" height="58" rx="7" fill="#FFFFFF" stroke="#142B4A" stroke-width="2.4"/>
      <rect x="38" y="48" width="12" height="16" rx="2" fill="#93C5FD"/>
      <rect x="56" y="38" width="12" height="26" rx="2" fill="#49B9D5"/>
      <rect x="74" y="30" width="12" height="34" rx="2" fill="#2877C7"/>
      <rect x="92" y="24" width="12" height="40" rx="2" fill="#142B4A"/>
      <path d="M40 36 L60 28 L80 22 L102 18" stroke="#10B981" stroke-width="2.4" stroke-linecap="round"/>
      <circle cx="102" cy="18" r="3.5" fill="#10B981"/>
    </svg>`,
    sales_logistics: `<svg viewBox="0 0 140 88" width="128" height="82" fill="none" xmlns="http://www.w3.org/2000/svg">
      <path d="M18 60 L34 60 L40 50 L98 50 L108 60 L122 60 L114 70 L26 70 Z" fill="#142B4A"/>
      <rect x="44" y="38" width="18" height="12" rx="2" fill="#10B981"/>
      <rect x="65" y="38" width="18" height="12" rx="2" fill="#49B9D5"/>
      <path d="M26 28 L64 24 L82 14 L88 17 L76 26 L108 24 L116 28 L108 31 L74 30 L64 36 L58 34 L63 29 L26 28 Z" fill="#2877C7"/>
      <circle cx="114" cy="18" r="7" fill="#ECFDF5" stroke="#059669" stroke-width="2"/>
      <path d="M111 18 L113.5 20.5 L117.5 16" stroke="#059669" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>
    </svg>`
  };

  function renderDomainsGrid() {
    if (!el.domainsGrid) return;
    const sessions = getSavedSessions();
    el.domainsGrid.innerHTML = DATA.tracks
      .map(track => {
        const visualSvg = DOMAIN_VISUALS[track.id] || DOMAIN_VISUALS.wms;
        const cleanCaseLabel = (track.casePreviewLabel || "").replace(/^📊\s*/, "");
        const trackSessions = sessions.filter(s => s.trackId === track.id);
        const bestScore =
          trackSessions.length > 0
            ? Math.max(...trackSessions.map(s => Number((s.reportJson || s.evaluation)?.total_score) || 0))
            : null;
        const masteryHtml =
          bestScore !== null
            ? `<span class="domain-mastery-pill mastered tabular-nums">Cao nhất: ${bestScore}đ ★</span>`
            : `<span class="domain-mastery-pill">Chưa thử</span>`;

        return `
          <article
            class="domain-card"
            data-track-id="${escapeHtml(track.id)}"
            tabindex="0"
            role="button"
            aria-label="Luyện tập ngành ${escapeHtml(track.name)}"
          >
            ${masteryHtml}

            <div class="domain-card-visual" aria-hidden="true">
              ${visualSvg}
            </div>

            <h3 class="domain-card-title">${escapeHtml(track.name)}</h3>
            <p class="domain-card-desc">${escapeHtml(track.description)}</p>

            <div class="domain-case-preview">
              <span style="display:inline-flex;">${ICONS.table}</span>
              <span>${escapeHtml(cleanCaseLabel)}</span>
            </div>

            <span class="domain-card-cta-btn">
              <span>Luyện tập ngay</span>
            </span>
          </article>
        `;
      })
      .join("");

    el.domainsGrid.querySelectorAll(".domain-card").forEach(card => {
      const openModal = () => openQuickStartModal(card.getAttribute("data-track-id"));
      card.addEventListener("click", openModal);
      card.addEventListener("keydown", e => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          openModal();
        }
      });
    });
  }

  function openQuickStartModal(trackId) {
    state.selectedTrackId = trackId || DATA.tracks[0].id;
    const track = getActiveTrack();
    if (el.qsDomainIconBox) {
      el.qsDomainIconBox.innerHTML = ICONS[track.lucideIcon] || ICONS.warehouse;
      el.qsDomainIconBox.style.background = track.pastelBg;
      el.qsDomainIconBox.style.color = track.accentColor;
    }
    if (el.qsDomainCodeBadge) {
      const cleanTrackCode = String(track.code || "").replace(/_/g, " ").trim();
      el.qsDomainCodeBadge.textContent = `CHUYÊN NGÀNH ${cleanTrackCode}`;
      el.qsDomainCodeBadge.style.color = track.accentColor;
    }
    if (el.qsDomainTitle) el.qsDomainTitle.textContent = track.name;
    if (el.qsCasePreviewText) {
      el.qsCasePreviewText.textContent = (track.casePreviewLabel || "").replace(/^📊\s*/, "");
    }
    const tmWrap = document.getElementById("qsTeacherMaterialsWrap");
    if (tmWrap) {
      const trackLessons = getSavedTeacherLessons().filter(l => l.trackId === track.id);
      if (trackLessons.length > 0) {
        tmWrap.style.display = "flex";
        tmWrap.innerHTML = `
          <div class="qs-tm-head">${ICONS.bookSm} <span>Giáo án &amp; Tài liệu Giảng viên đính kèm (${trackLessons.length})</span></div>
          ${trackLessons
            .slice(0, 3)
            .map(
              l => `
              <div class="qs-tm-item">
                <div>
                  <strong>${escapeHtml(l.title)}</strong>
                  ${l.summary ? `<div style="font-size:0.72rem; color:#047857;">${escapeHtml(l.summary)}</div>` : ""}
                </div>
                ${
                  l.fileDataUrl
                    ? `<a class="btn-ts-mini" href="${l.fileDataUrl}" download="${escapeHtml(l.fileName || "tai-lieu")}">Tải về</a>`
                    : ""
                }
              </div>
            `
            )
            .join("")}
        `;
      } else {
        tmWrap.style.display = "none";
        tmWrap.innerHTML = "";
      }
    }
    const prof = state.studentProfile || {};
    if (el.qsStudentName && !el.qsStudentName.value) el.qsStudentName.value = prof.name || "";
    if (el.qsStudentMssv && !el.qsStudentMssv.value) el.qsStudentMssv.value = prof.mssv || "";
    if (el.qsStudentEmail && !el.qsStudentEmail.value) el.qsStudentEmail.value = prof.email || "";
    if (el.qsClassCode && !el.qsClassCode.value) el.qsClassCode.value = prof.classCode || "";
    const qsTrackSel = document.getElementById("qsTrackSelect");
    if (qsTrackSel) qsTrackSel.value = state.selectedTrackId;
    const qsVoiceSel = document.getElementById("qsStudioVoiceSelect");
    if (qsVoiceSel) qsVoiceSel.value = state.studioVoice || "auto";
    syncLanguageSelectionUI(state.selectedLang || "vi");
    const qsConsentChk = document.getElementById("qsPrivacyConsentChk");
    if (qsConsentChk) {
      // Luôn bỏ tích sẵn để người dùng chủ động xác nhận điều khoản trước mỗi lần bắt đầu
      qsConsentChk.checked = false;
    }
    const qsConsentCard = document.getElementById("qsConsentCard");
    const qsConsentErr = document.getElementById("qsConsentErrorMsg");
    if (qsConsentCard) qsConsentCard.classList.remove("has-error");
    if (qsConsentErr) qsConsentErr.style.display = "none";
    renderResumeSessionBanners();
    if (el.quickStartModal) el.quickStartModal.classList.add("open");
    // Không tự động gọi TTS khi mới mở Modal để tránh đốt quota & đụng luồng song song khi bấm Bắt đầu
  }

  function prefetchInitialQuestionFromModal() {
    if (!isStudioTtsEngine() || !hasStudioTtsCapability()) return;
    const track = getActiveTrack();
    if (!track || !track.questions || !track.questions.length) return;
    const caseIdx = track.questions.findIndex(q => Boolean(q.case_study_board));
    const qIdx = state.startMode === "case_first" && caseIdx !== -1 ? caseIdx : 0;
    const q = track.questions[qIdx];
    if (!q) return;

    const isEn = state.selectedLang === "en";
    const isZh = state.selectedLang === "zh";
    const mentor = getActiveMentor();
    const qPrompt = isEn
      ? q.question_text_en
      : isZh
      ? q.question_text_zh || q.question_text_en
      : q.spoken_vi || q.question_text;
    const rawSpoken = isEn
      ? `Hello! I am ${mentor.spokenNameEn || mentor.nameEn}. Welcome to your ${track.nameEn} interview practice. Let's begin with Question ${qIdx + 1}. ${qPrompt}`
      : isZh
      ? `您好！我是${mentor.spokenNameZh || mentor.nameZh}。欢迎来到您的${track.nameZh}面试实战练习。我们从第 ${qIdx + 1} 题开始：${qPrompt}`
      : adaptMentorToneByRegion(
          `Chào bạn! Mình là ${mentor.spokenNameVi || mentor.name}. Chúng ta bắt đầu buổi phỏng vấn chuyên ngành ${track.spokenNameVi || track.name} nhé. Câu hỏi số ${qIdx + 1} dành cho bạn: ${qPrompt}`
        );

    const prepared = prepareCleanSpokenScript(rawSpoken, state.selectedLang);
    const firstChunk = buildStudioSentenceChunks(prepared, state.selectedLang)[0] || prepared;
    fetchGeminiStudioAudioUrl(
      firstChunk,
      state.selectedLang,
      state.selectedLevel,
      state.studioVoice
    ).catch(() => {});
  }

  // ==================== TRUE BILINGUAL VI/EN NEURAL VOICE ENGINE ====================
  const synth = window.speechSynthesis || null;
  let activeAudioEl = null;
  let speechTokenCounter = 0;
  let speechPauseTimer = null;

  function ensureVoicesLoaded(timeoutMs = 280) {
    if (!synth) return Promise.resolve([]);
    const existing = synth.getVoices();
    if (existing && existing.length > 0) return Promise.resolve(existing);
    return new Promise(resolve => {
      let resolved = false;
      const done = () => {
        if (resolved) return;
        resolved = true;
        resolve(synth.getVoices() || []);
      };
      synth.addEventListener("voiceschanged", done, { once: true });
      setTimeout(done, timeoutMs);
    });
  }

  /**
   * Lựa chọn giọng đọc thông minh:
   * - TUYỆT ĐỐI LOẠI BỎ giọng SAPI5 offline cổ điển trên Windows ("Microsoft An", "Microsoft David", "Microsoft Zira")
   *   vì các giọng offline này đọc tiếng Anh sai hoàn toàn và bị dính/dồn chữ.
   * - Ưu tiên số 1: Giọng đa ngôn ngữ Azure Neural Online trên Edge ("Microsoft HoaiMy Online (Natural)", "Microsoft NamMinh Online (Natural)").
   * - Ưu tiên số 2: Cặp giọng song ngữ Chrome ("Google Tiếng Việt" cho mệnh đề Việt + "Google US English" cho thuật ngữ Anh).
   */
  function pickBestVoices(voices, preferMale = false) {
    const isLegacyOfflineSapi = v =>
      /Microsoft\s+(An|David|Zira|Mark|Hazel|George)\b/i.test(v.name) && !/Online|Natural/i.test(v.name);

    // 1. Tìm giọng Azure Multilingual Online Natural khớp đúng giới tính Mentor (Nam -> NamMinh, Nữ -> HoaiMy)
    const viGenderRegex = preferMale ? /NamMinh/i : /HoaiMy/i;
    const azureViNatural =
      voices.find(v => v.lang.toLowerCase().startsWith("vi") && viGenderRegex.test(v.name)) ||
      voices.find(
        v => v.lang.toLowerCase().startsWith("vi") && /Online.*Natural|HoaiMy|NamMinh/i.test(v.name)
      );
    const enGenderRegex = preferMale ? /Andrew|Guy/i : /Aria|Jenny|Ava/i;
    const azureEnNatural =
      voices.find(v => v.lang.toLowerCase().startsWith("en") && enGenderRegex.test(v.name)) ||
      voices.find(
        v =>
          v.lang.toLowerCase().startsWith("en") &&
          /Online.*Natural|Aria|Jenny|Guy|Ava|Andrew/i.test(v.name)
      );

    // 2. Tìm giọng Google Neural (Chrome)
    const googleVi = voices.find(
      v => v.lang.toLowerCase().startsWith("vi") && /Google/i.test(v.name) && !isLegacyOfflineSapi(v)
    );
    const googleEn =
      voices.find(v => /Google US English/i.test(v.name)) ||
      voices.find(v => v.lang.toLowerCase().startsWith("en-us") && !isLegacyOfflineSapi(v)) ||
      voices.find(v => v.lang.toLowerCase().startsWith("en") && !isLegacyOfflineSapi(v));

    // 3. Giọng neural khác (như Apple Linh trên macOS/iOS); tránh dùng Microsoft An SAPI5 cũ kỹ khi đang chạy web online (vì đã có /api/tts mượt hơn nhiều)
    const isOnlineHttp =
      window.location.protocol === "http:" || window.location.protocol === "https:";
    const cleanOtherVi = voices.find(
      v => v.lang.toLowerCase().startsWith("vi") && !isLegacyOfflineSapi(v)
    );
    const cleanOtherEn = voices.find(
      v => v.lang.toLowerCase().startsWith("en") && !isLegacyOfflineSapi(v)
    );
    const anyViFallback = isOnlineHttp
      ? null
      : voices.find(v => v.lang.toLowerCase().startsWith("vi"));
    const anyEnFallback = isOnlineHttp
      ? null
      : voices.find(v => v.lang.toLowerCase().startsWith("en"));

    const zhGenderRegex = preferMale ? /Yunxi|Yunjian/i : /Xiaoxiao/i;
    const azureZhNatural =
      voices.find(v => v.lang.toLowerCase().startsWith("zh") && zhGenderRegex.test(v.name)) ||
      voices.find(
        v => v.lang.toLowerCase().startsWith("zh") && /Online.*Natural|Xiaoxiao|Yunxi|Yunjian/i.test(v.name)
      );
    const googleZh = voices.find(
      v => v.lang.toLowerCase().startsWith("zh") && /Google/i.test(v.name) && !isLegacyOfflineSapi(v)
    );
    const cleanOtherZh = voices.find(
      v => v.lang.toLowerCase().startsWith("zh") && !isLegacyOfflineSapi(v)
    );
    const anyZhFallback = isOnlineHttp
      ? null
      : voices.find(v => v.lang.toLowerCase().startsWith("zh"));

    return {
      multilingualViVoice: azureViNatural || null,
      viVoice: azureViNatural || googleVi || cleanOtherVi || anyViFallback || null,
      enVoice: azureEnNatural || googleEn || cleanOtherEn || anyEnFallback || null,
      zhVoice: azureZhNatural || googleZh || cleanOtherZh || anyZhFallback || null
    };
  }

  function unlockAudioPlayback() {
    try {
      if (synth) {
        if (synth.paused) synth.resume();
        const silent = new SpeechSynthesisUtterance("");
        silent.volume = 0;
        synth.speak(silent);
      }
      const AudioContextCls = window.AudioContext || window.webkitAudioContext;
      if (AudioContextCls && audioCtx && audioCtx.state === "suspended") {
        audioCtx.resume().catch(() => {});
      }
    } catch (_) {}
  }

  /**
   * Tiền xử lý văn bản trước khi đọc (Tách biệt tuyệt đối Tiếng Việt 100% và Tiếng Anh 100%,
   * loại bỏ hoàn toàn hiện tượng đọc lẫn lộn Việt – Anh gây buồn cười):
   */
  function prepareCleanSpokenScript(rawText, lang) {
    if (!rawText) return "";
    let s = String(rawText)
      .replace(/[*#_~`]/g, " ")
      .replace(/\s+/g, " ")
      .trim();

    if (lang === "zh") {
      return s
        .replace(/(\d),(?=\d{3}\b)/g, "$1")
        .replace(/(\d),(?=\d{3})/g, "$1")
        .replace(/02x40'HC/gi, "两个 40 尺高柜")
        .replace(/40'HC/gi, "40 尺高柜")
        .replace(/>=\s*(\d+(?:\.\d+)?%?)/g, "不少于 $1")
        .replace(/<=\s*(\d[\d,.]*%?)/g, "不超过 $1")
        .replace(/(\d+(?:\.\d+)?)\s*÷\s*(\d+(?:\.\d+)?)/g, "$1 除以 $2")
        .replace(/(\d+(?:\.\d+)?)\s*[×x]\s*(\d+(?:\.\d+)?)/gi, "$1 乘以 $2")
        .replace(/\(\s*1\s*\)/g, "。第一，")
        .replace(/\(\s*2\s*\)/g, "。第二，")
        .replace(/\(\s*3\s*\)/g, "。第三，")
        .replace(/（\s*[A-Za-z0-9\s\/&.,'-]{2,45}\s*）/g, "")
        .replace(/\(\s*[A-Za-z0-9\s\/&.,'-]{2,45}\s*\)/g, "")
        .replace(/\bB\/L\b/g, "海运提单")
        .replace(/\bC\/O Form E\b/gi, "Form E 原产地证")
        .replace(/\bC\/O\b/g, "原产地证")
        .replace(/\bCBM\b/g, "立方米")
        .replace(/(\d+(?:\.\d+)?)\s*kg\b/gi, "$1 公斤")
        .replace(/(\d+(?:\.\d+)?)\s*m2\b/gi, "$1 平方米")
        .replace(/\bWMS\b/g, "W M S")
        .replace(/\bTMS\b/g, "T M S")
        .replace(/\bOMS\b/g, "O M S")
        .replace(/\bSKU\b/g, "S K U")
        .replace(/\bKPI\b/g, "K P I")
        .replace(/\bSLA\b/g, "S L A")
        .replace(/\bCOD\b/g, "C O D")
        .replace(/\bROP\b/g, "R O P")
        .replace(/\bATP\b/g, "A T P")
        .replace(/\bNDR\b/g, "N D R")
        .replace(/\bFADR\b/g, "F A D R")
        .replace(/\bUAT\b/g, "U A T")
        .replace(/\bBRD\b/g, "B R D")
        .replace(/\bHS\b/g, "H S")
        .replace(/\s*[—–]\s*/g, "。")
        .replace(/\s+/g, " ")
        .trim();
    }

    if (lang === "en") {
      return s
        .replace(/(\d),(?=\d{3}\b)/g, "$1")
        .replace(/(\d),(?=\d{3})/g, "$1")
        .replace(/02x40'HC/gi, "two 40-foot High Cube containers")
        .replace(/40'HC/gi, "40-foot High Cube")
        .replace(/>=\s*(\d+(?:\.\d+)?%?)/g, "at least $1")
        .replace(/<=\s*(\d[\d,.]*%?)/g, "at most $1")
        .replace(/>\s*(\d+(?:\.\d+)?)T\b/gi, "over $1 tons")
        .replace(/(\d+(?:\.\d+)?)\s*÷\s*(\d+(?:\.\d+)?)/g, "$1 divided by $2")
        .replace(/(\d+(?:\.\d+)?)\s*[×x]\s*(\d+(?:\.\d+)?)/gi, "$1 times $2")
        .replace(/(\d+(?:\.\d+)?)\s*m2\b/gi, "$1 square meters")
        .replace(/(\d+(?:\.\d+)?)\s*kg\b/gi, "$1 kilograms")
        .replace(/\bHCMC\b/g, "Ho Chi Minh City")
        .replace(/\bVND\b/g, "Vietnamese Dong")
        .replace(/\(1\)/g, ". First, ")
        .replace(/\(2\)/g, ". Second, ")
        .replace(/\(3\)/g, ". Third, ")
        .replace(/\bB\/L\b/g, "Bill of Lading")
        .replace(/\bO\/F\b/g, "Ocean Freight")
        .replace(/\bMAWB\b/g, "Master Air Waybill")
        .replace(/\bHAWB\b/g, "House Air Waybill")
        .replace(/\bAWB\b/g, "Air Waybill")
        .replace(/\bTHC\b/g, "T H C")
        .replace(/\bCIC\b/g, "C I C")
        .replace(/\bGW\b/g, "Gross Weight")
        .replace(/\bNW\b/g, "Net Weight")
        .replace(/\bVW\b/g, "Volume Weight")
        .replace(/\bCW\b/g, "Chargeable Weight")
        .replace(/\bSCSC\b/g, "S C S C")
        .replace(/\bTCS\b/g, "T C S")
        .replace(/\bC\/O Form E\b/gi, "Certificate of Origin Form E")
        .replace(/\bC\/O\b/g, "Certificate of Origin")
        .replace(/\bWMS\b/g, "W M S")
        .replace(/\bTMS\b/g, "T M S")
        .replace(/\bOMS\b/g, "O M S")
        .replace(/\bSKU\b/g, "S K U")
        .replace(/\bSKUs\b/g, "S K Us")
        .replace(/\bKPI\b/g, "K P I")
        .replace(/\bKPIs\b/g, "K P Is")
        .replace(/\bSLA\b/g, "S L A")
        .replace(/\bSLAs\b/g, "S L As")
        .replace(/\bCOD\b/g, "C O D")
        .replace(/\bROP\b/g, "Reorder Point")
        .replace(/\bATP\b/g, "Available to Promise")
        .replace(/\bNDR\b/g, "N D R")
        .replace(/\bFADR\b/g, "First Attempt Delivery Rate")
        .replace(/\bUAT\b/g, "U A T")
        .replace(/\bBRDs?\b/g, "B R D")
        .replace(/\bCBM\b/g, "cubic meters")
        .replace(/\s*[—–]\s*/g, ". ")
        .replace(/\s+/g, " ")
        .trim();
    }

    // CHẾ ĐỘ TIẾNG VIỆT 100% THUẦN VIỆT TỰ NHIÊN (Không đánh vần tiếng Anh ngọng nghịu):
    // 1. Bỏ các cụm chú thích tiếng Anh nằm trong ngoặc đơn ngay sau tiếng Việt, VD: "xe chạy rỗng (Empty Miles)" -> "xe chạy rỗng"
    s = s
      .replace(/\(1\)/g, ". Thứ nhất, ")
      .replace(/\(2\)/g, ". Thứ hai, ")
      .replace(/\(3\)/g, ". Thứ ba, ")
      .replace(/\(\s*[A-Za-z][A-Za-z\s\/&'-]{1,44}\s*\)/g, " ");

    // 2. Ngày hội Sale & Xóa dấu phân cách hàng nghìn (VD: 11,500 hoặc 1.200.000 -> 11500 / 1200000)
    s = s
      .replace(/\b11\/11\b/g, "11 tháng 11")
      .replace(/\b12\/12\b/g, "12 tháng 12")
      .replace(/(\d),(?=\d{3}\b)/g, "$1")
      .replace(/(\d),(?=\d{3})/g, "$1")
      .replace(/(\d)\.(?=\d{3}(?:\.\d{3})*(?!\d))/g, "$1");

    // 3. Chuyển đổi tiền tệ, đơn vị, tỷ lệ theo thời gian, giờ giấc và toán tử so sánh sang lời nói tiếng Việt tự nhiên
    s = s
      .replace(/\$(\d+(?:\.\d+)?)/g, "$1 đô la Mỹ")
      .replace(/\bUSD\b/gi, "đô la Mỹ")
      .replace(/(\d+)đ\/đơn/gi, "$1 đồng một đơn")
      .replace(/(\d+)đ\/thùng/gi, "$1 đồng một thùng")
      .replace(/(\d+)đ\/chuyến/gi, "$1 đồng một chuyến")
      .replace(/(\d+)đ\/kg/gi, "$1 đồng một ki lô gam")
      .replace(/(\d+)đ\/máy/gi, "$1 đồng một máy")
      .replace(/(\d+)đ(?=$|[\s,.;:!?)])/gi, "$1 đồng")
      .replace(/\b(\d+\s*)?(phút|giờ|ngày|tuần|tháng|năm|ca|chuyến)\s*\/\s*lần\b/gi, "$1$2 một lần")
      .replace(/\b(đơn|thùng|kiện|xe|chuyến|tấn|mã)\s*\/\s*(ngày|giờ|ca|tuần|tháng|năm|chuyến|xe)\b/gi, "$1 mỗi $2")
      .replace(/\bkm\s*\/\s*(?:h|giờ)\b/gi, "ki lô mét một giờ")
      .replace(/02x40'HC/gi, "2 công ten nơ 40 phít cao")
      .replace(/40'HC/gi, "công ten nơ 40 phít cao")
      .replace(/(\d{1,2}):00\s*[–-]\s*(\d{1,2}):00/g, "từ $1 giờ đến $2 giờ")
      .replace(/\b0(\d):(\d{2})\b/g, "$1 giờ $2 phút")
      .replace(/\b(\d{1,2}):00\b/g, "$1 giờ")
      .replace(/\b(\d{1,2}):(\d{2})\b/g, "$1 giờ $2 phút")
      .replace(/>=\s*(\d+(?:\.\d+)?)\s*%/g, "từ $1 phần trăm trở lên")
      .replace(/<=\s*(\d+(?:\.\d+)?)\s*%/g, "tối đa $1 phần trăm")
      .replace(/>=\s*(\d+)/g, "tối thiểu $1")
      .replace(/<=\s*(\d+)/g, "tối đa $1")
      .replace(/>\s*(\d+(?:\.\d+)?)\s*tấn/gi, "trên $1 tấn")
      .replace(/(\d+(?:\.\d+)?)\s*CBM\b/gi, "$1 mét khối")
      .replace(/(\d+(?:\.\d+)?)\s*kg\b/gi, "$1 ki lô gam")
      .replace(/(\d+)\.(\d+)/g, "$1 phẩy $2")
      .replace(/\bưu\s*[–—-]\s*nhược\s*điểm\b/gi, "ưu và nhược điểm");

    // 4. Việt hóa mượt mà các từ viết tắt & thuật ngữ chuyên ngành còn sót lại để giọng Việt đọc chuẩn 100%
    const viSpokenReplacements = [
      [/\bTMĐT\b/g, "thương mại điện tử"],
      [/\bTP\.?\s*HCM\b/gi, "Thành phố Hồ Chí Minh"],
      [/\bNCC\b/g, "nhà cung cấp"],
      [/\bHSD\b/g, "hạn sử dụng"],
      [/\bĐVVC\b/g, "đơn vị vận chuyển"],
      [/\bCSKH\b/g, "chăm sóc khách hàng"],
      [/\bXNK\b/g, "xuất nhập khẩu"],
      [/\bC\/O Form E\b/gi, "giấy chứng nhận xuất xứ mẫu E"],
      [/\bC\/O Form D\b/gi, "giấy chứng nhận xuất xứ mẫu D"],
      [/\bForm E\b/gi, "mẫu E"],
      [/\bForm D\b/gi, "mẫu D"],
      [/\bC\/O\b/g, "giấy chứng nhận xuất xứ"],
      [/\bBill of Lading\b/gi, "vận đơn đường biển"],
      [/\bMaster Bill\b/gi, "vận đơn chủ"],
      [/\bHouse Bill\b/gi, "vận đơn thứ cấp"],
      [/\bAir Waybill\b/gi, "vận đơn hàng không"],
      [/\bCommercial Invoice\b/gi, "hóa đơn thương mại"],
      [/\bInvoices?\b/gi, "hóa đơn thương mại"],
      [/\bPacking List\b/gi, "phiếu đóng gói"],
      [/\bTransit Time\b/gi, "thời gian vận chuyển"],
      [/\bBlank Sailing\b/gi, "hủy chuyến tàu"],
      [/\bPeak Season\b/gi, "mùa cao điểm"],
      [/\bB\/L\b/g, "vận đơn đường biển"],
      [/\bO\/F\b/g, "cước vận tải biển"],
      [/\bOcean Freight\b/gi, "cước vận tải biển"],
      [/\bSea Freight\b/gi, "vận tải đường biển"],
      [/\bAir Cargo\b/gi, "vận tải hàng không"],
      [/\bAir Freight\b/gi, "cước vận tải hàng không"],
      [/\bGeneral Cargo\b/gi, "hàng thông thường"],
      [/\bDangerous Goods\b/gi, "hàng nguy hiểm"],
      [/\bMAWB\b/g, "vận đơn chủ hàng không"],
      [/\bHAWB\b/g, "vận đơn thứ cấp hàng không"],
      [/\bAWB\b/g, "vận đơn hàng không"],
      [/\bTHC\b/g, "phụ phí xếp dỡ tại cảng"],
      [/\bCIC\b/g, "phụ phí mất cân đối vỏ công ten nơ"],
      [/\bSeal Fee\b/gi, "phí kẹp chì niêm phong"],
      [/\bForwarders?\b/gi, "công ty giao nhận vận tải"],
      [/\bConsignee\b/gi, "người nhận hàng"],
      [/\bCnee\b/gi, "người nhận hàng"],
      [/\bQuotations?\b/gi, "bảng báo giá"],
      [/\bgiờ\s+cắt\s+máng\b/gi, "giờ chốt hạ hàng"],
      [/\bcắt\s+máng\b/gi, "chốt hạ hàng"],
      [/\blưu\s+container\b/gi, "lưu vỏ công ten nơ"],
      [/\bCut-off time\b/gi, "giờ chốt hạ hàng"],
      [/\bCut-off\b/gi, "giờ chốt hạ hàng"],
      [/\bBookings?\b/gi, "đặt chỗ vận chuyển"],
      [/\bChargeable Weight\b/gi, "trọng lượng tính cước"],
      [/\bVolume Weight\b/gi, "trọng lượng thể tích"],
      [/\bGross Weight\b/gi, "trọng lượng cả bì"],
      [/\bNet Weight\b/gi, "trọng lượng tịnh"],
      [/\bCW\b/g, "trọng lượng tính cước"],
      [/\bVW\b/g, "trọng lượng thể tích"],
      [/\bGW\b/g, "trọng lượng cả bì"],
      [/\bNW\b/g, "trọng lượng tịnh"],
      [/\bCBM\b/g, "thể tích mét khối"],
      [/\bETD\b/g, "giờ khởi hành dự kiến"],
      [/\bETA\b/g, "giờ đến dự kiến"],
      [/\bATD\b/g, "giờ khởi hành thực tế"],
      [/\bATA\b/g, "giờ đến thực tế"],
      [/\bSCSC\b/g, "kho hàng không tư nhân Tân Sơn Nhất"],
      [/\bTCS\b/g, "kho hàng không nhà nước Tân Sơn Nhất"],
      [/\bSales Logistics\b/gi, "kinh doanh dịch vụ vận tải quốc tế"],
      [/\bJD\b/g, "bản mô tả công việc"],
      [/\bP\/L\b/g, "phiếu đóng gói"],
      [/\bD\/O\b/g, "lệnh giao hàng"],
      [/\bDEM\/DET\b/gi, "phí lưu bãi và lưu vỏ công ten nơ"],
      [/\bFree DEM\b/gi, "miễn phí lưu bãi"],
      [/\bDEM\b/g, "phí lưu bãi"],
      [/\bDET\b/g, "phí lưu vỏ công ten nơ"],
      [/\bbãi\s+CY\b/gi, "bãi hạ công ten nơ"],
      [/\bCY\b/g, "bãi hạ công ten nơ"],
      [/\bkho\s+CFS\b/gi, "kho gom hàng lẻ"],
      [/\bCFS\b/g, "kho gom hàng lẻ"],
      [/\bLCL\/FCL\b/gi, "hàng lẻ và hàng nguyên công ten nơ"],
      [/\bFCL\/LCL\b/gi, "hàng nguyên công ten nơ và hàng lẻ"],
      [/\bFCL\b/g, "hàng nguyên công ten nơ"],
      [/\bLCL\b/g, "hàng đóng ghép lẻ"],
      [/\bVNACCS\/VCIS\b/gi, "hệ thống hải quan điện tử"],
      [/\bVNACCS\b/gi, "hệ thống hải quan điện tử"],
      [/\bHS Code\b/gi, "mã số hàng hóa"],
      [/\bIncoterms\b/gi, "quy tắc thương mại quốc tế"],
      [/\bLocal Charges\b/gi, "phụ phí tại cảng"],
      [/\bFree time\b/gi, "thời gian miễn phí"],
      [/\be-Manifest\b/gi, "bản lược khai hàng hóa điện tử"],
      [/\bManifest\b/gi, "bản lược khai hàng hóa"],
      [/\bS&OP\b/gi, "hoạch định bán hàng và vận hành"],
      [/\bCost per Successful Drop\b/gi, "chi phí trên mỗi đơn giao thành công"],
      [/\bCost per Drop\b/gi, "chi phí trên mỗi điểm giao"],
      [/\bTime Windows?\b/gi, "khung giờ nhận hàng"],
      [/\bEmpty Miles\b/gi, "quãng đường xe chạy rỗng"],
      [/\bBackhaul\b/gi, "hàng ghép chiều về"],
      [/\bLoad Factor\b/gi, "hệ số lấp đầy tải trọng"],
      [/\bFill Rate\b/gi, "tỷ lệ lấp đầy"],
      [/\bSplit Delivery\b/gi, "tách xe giao hàng"],
      [/\bRoute Optimization\b/gi, "tối ưu lộ trình"],
      [/\bCycle Count\b/gi, "kiểm kê cuốn chiếu"],
      [/\bBlind Count\b/gi, "kiểm đếm mù"],
      [/\bSlotting\b/gi, "quy hoạch vị trí kệ"],
      [/\bQuarantine\b/gi, "khu vực cách ly"],
      [/\bAudit Trail\b/gi, "lịch sử truy vết giao dịch"],
      [/\bSafety Stock\b/gi, "tồn kho an toàn"],
      [/\bLead Time\b/gi, "thời gian giao hàng"],
      [/\bDays of Supply\b/gi, "số ngày tồn kho đủ dùng"],
      [/\bBullwhip Effect\b/gi, "hiệu ứng roi da"],
      [/\bOverselling\b/gi, "bán vượt tồn kho"],
      [/\bOversell\b/gi, "bán vượt tồn kho"],
      [/\bFlash Sale\b/gi, "chương trình mở bán chớp nhoáng"],
      [/\bMega Sale\b/gi, "ngày hội mua sắm lớn"],
      [/\bCron-job\b/gi, "tác vụ đồng bộ định kỳ"],
      [/\bBuffer Stock\b/gi, "tồn kho đệm an toàn"],
      [/\bMaster Data\b/gi, "dữ liệu gốc"],
      [/\bUser Story\b/gi, "kịch bản người dùng"],
      [/\bEdge Cases?\b/gi, "tình huống ngoại lệ"],
      [/\bGo-live\b/gi, "vận hành chính thức"],
      [/\bCase Study\b/gi, "tình huống thực tế"],
      [/\bShipper\b/gi, "chủ hàng gửi"],
      [/\bPicker\b/gi, "nhân viên soạn hàng"],
      [/\bHub\b/gi, "bưu cục"],
      [/\bcontainer\b/gi, "công ten nơ"],
      [/\bcont\b/gi, "công ten nơ"],
      [/\bWMS\b/g, "hệ thống quản lý kho"],
      [/\bTMS\b/g, "phần mềm điều phối vận tải"],
      [/\bOMS\b/g, "hệ thống quản lý đơn hàng"],
      [/\bERP\b/g, "hệ thống quản trị doanh nghiệp"],
      [/\bSKU\b/g, "mã hàng"],
      [/\bKPI\b/g, "chỉ số đánh giá"],
      [/\bSLA\b/g, "cam kết chất lượng dịch vụ"],
      [/\bCOD\b/g, "tiền thu hộ"],
      [/\bROP\b/g, "điểm đặt hàng lại"],
      [/\bDOS\b/g, "số ngày tồn kho đủ dùng"],
      [/\bATP\b/g, "tồn kho khả dụng"],
      [/\bNFR\b/g, "tỷ lệ đơn hàng lỗi"],
      [/\bNDR\b/g, "đơn giao thất bại"],
      [/\bFADR\b/g, "tỷ lệ giao thành công lần đầu"],
      [/\bIRA\b/g, "độ chính xác tồn kho"],
      [/\bPOD\b/g, "biên bản giao nhận"],
      [/\bsúng\s+PDA\b/gi, "máy quét mã vạch cầm tay"],
      [/\bLogistics\s+BA\b/gi, "chuyên viên phân tích nghiệp vụ Logistics"],
      [/\bphân\s+tích\s+ABC\b/gi, "phân tích nhóm A B C"],
      [/\bVN,\s*VJ,\s*TK,\s*QR,\s*EK\b/g, "Vietnam Airlines, Vietjet, Turkish Airlines, Qatar Airways, Emirates"],
      [/\bPKG-(\d+)\b/g, "mã bao bì $1"],
      [/\bAIRFRY-(\d+)\b/g, "nồi chiên $1"],
      [/\bMILK-(\d+)\b/g, "sữa tươi $1"],
      [/\bBEEF-(\d+)\b/g, "thịt bò $1"],
      [/\bngày\s+Sale\s+đôi\b/gi, "ngày hội mua sắm đôi"],
      [/\bngày\s+Sale\b/gi, "ngày hội mua sắm"],
      [/\bphòng\s+Sales?\b/gi, "phòng kinh doanh"],
      [/\bGiám\s+đốc\s+Sales?\b/gi, "Giám đốc kinh doanh"],
      [/\bFMCG\b/gi, "hàng tiêu dùng nhanh"],
      [/\bCFO\b/g, "giám đốc tài chính"],
      [/\bCEO\b/g, "tổng giám đốc"],
      [/\bSOP\b/g, "quy trình vận hành chuẩn"],
      [/\bMOQ\b/g, "số lượng đặt hàng tối thiểu"],
      [/\bTCO\b/g, "tổng chi phí sở hữu"],
      [/\bVGM\b/g, "phiếu xác nhận khối lượng toàn phần"],
      [/\bMBL\b/g, "vận đơn chủ đường biển"],
      [/\bHBL\b/g, "vận đơn thứ cấp đường biển"],
      [/\bDAP\b/g, "giao hàng tại nơi đến"],
      [/\bECUS5?\b/gi, "phần mềm khai báo hải quan"],
      [/\bBA\b/g, "chuyên viên phân tích nghiệp vụ"],
      [/\bvs\.?\b/gi, "và"],
      [/\bSales?\b/gi, "kinh doanh"],
      [/\bPDA\b/g, "máy quét mã vạch cầm tay"],
      [/\bUAT\b/g, "kiểm thử nghiệm thu"],
      [/\bBRD\b/g, "tài liệu đặc tả nghiệp vụ"],
      [/\bFEFO\b/g, "nguyên tắc hết hạn trước xuất trước"],
      [/\bFIFO\b/g, "nguyên tắc nhập trước xuất trước"],
      [/\bOTIF\b/g, "tỷ lệ giao đúng giờ và đủ hàng"],
      [/\bFCA\b/g, "giao hàng cho người chuyên chở"],
      [/\bFOB\b/g, "giao hàng lên tàu"],
      [/\bCIF\b/g, "tiền hàng bảo hiểm và cước phí"],
      [/\bEXW\b/g, "giao tại xưởng"],
      [/\bDDP\b/g, "giao hàng đã nộp thuế"],
      [/\b3PL\b/gi, "nhà cung cấp dịch vụ hậu cần bên thứ ba"],
      [/\b4PL\b/gi, "đơn vị điều phối chuỗi cung ứng bên thứ tư"],
      [/\bTEU\b/g, "đơn vị công ten nơ hai mươi feet"],
      [/\bFEU\b/g, "đơn vị công ten nơ bốn mươi feet"],
      [/\bCross-docking\b/gi, "luân chuyển hàng trực tiếp qua kho"],
      [/\bLast Mile\b/gi, "giao hàng chặng cuối"],
      [/\bMilk Run\b/gi, "gom hàng theo tuyến vòng"],
      [/\bLogiMentor AI\b/gi, "LogiMentor"],
      [/\bAI Mentor\b/gi, "người hướng dẫn"],
      [/\bMentor\b/gi, "người hướng dẫn"],
      [/\bSupply Chain\b/gi, "chuỗi cung ứng"],
      [/\bE-commerce\b/gi, "thương mại điện tử"],
      [/\bWarehouse\b/gi, "kho hàng"],
      [/\bInventory\b/gi, "tồn kho"],
      [/\bDelivery\b/gi, "giao hàng"],
      [/\bFeedback\b/gi, "nhận xét"],
      [/\bDashboard\b/gi, "bảng điều khiển"],
      [/\bDeadline\b/gi, "hạn chót"],
      [/\bDelay\b/gi, "trễ hẹn"],
      [/\bTarget\b/gi, "mục tiêu"],
      [/\bAction\b/gi, "hành động"],
      [/\bResult\b/gi, "kết quả"],
      [/\bSituation\b/gi, "tình huống"],
      [/\bTask\b/gi, "nhiệm vụ"],
      [/\b24\/7\b/g, "hai mươi bốn trên bảy"],
      [/\b1-1\b/g, "một kèm một"],
      [/(\d+(?:[.,]\d+)?)\s*đ(?=$|[\s,.;:!?)])/gi, "$1 đồng"],
      [/(\d+(?:[.,]\d+)?)\s*kg\b/gi, "$1 ki lô gam"],
      [/(\d+(?:[.,]\d+)?)\s*km\b/gi, "$1 ki lô mét"],
      [/(\d+(?:[.,]\d+)?)\s*%/g, "$1 phần trăm"],
      [/\bSTAR\b/g, "mô hình Tình huống, Hành động và Kết quả"]
    ];

    for (const [pattern, replacement] of viSpokenReplacements) {
      s = s.replace(pattern, replacement);
    }

    s = s
      .replace(/\s*&\s*/g, " và ")
      .replace(/[()]/g, ", ")
      .replace(/([a-zàáảãạăằắẳẵặâầấẩẫậđèéẻẽẹêềếểễệìíỉĩịòóỏõọôồốổỗộơờớởỡợùúủũụưừứửữựỳýỷỹỵA-ZÀ-Ỹ])\/([a-zàáảãạăằắẳẵặâầấẩẫậđèéẻẽẹêềếểễệìíỉĩịòóỏõọôồốổỗộơờớởỡợùúủũụưừứửữựỳýỷỹỵA-ZÀ-Ỹ])/g, "$1 hoặc $2")
      .replace(/(^|[\s,.;:!?])(phí|phụ phí|kho|bãi|hệ thống|phần mềm|mã|bảng|giấy|vận đơn|nguyên tắc|tỷ lệ|chỉ số|hàng|điều kiện|tài liệu|kiểm thử|tồn kho|quy trình|chuyên viên)\s+\2(?=$|[\s,.;:!?])/gi, "$1$2")
      .replace(/\s*[—–]\s*/g, ", ")
      .replace(/([^\d\s])\s*:\s*/g, "$1, ")
      .replace(/[,;:]\s*\.\s+/g, ". ")
      .replace(/\s+,/g, ",")
      .replace(/,\s*,+/g, ", ")
      .replace(/\.\s*\.+/g, ". ")
      .replace(/([.!?]\s+)([a-zàáảãạăằắẳẵặâầấẩẫậđèéẻẽẹêềếểễệìíỉĩịòóỏõọôồốổỗộơờớởỡợùúủũụưừứửữựỳýỷỹỵ])/g, (_, p, c) => p + c.toUpperCase())
      .replace(/\s+/g, " ")
      .trim();

    return s;
  }

  /**
   * Tách văn bản thành các câu ngắn vừa hơi thở (tối đa ~130 ký tự) để có nhịp nghỉ tự nhiên 280ms giữa các câu.
   */
  function splitIntoBreathableClauses(text) {
    const sentences = text
      .split(/(?<=[.!?])\s+|\n+/)
      .map(x => x.trim())
      .filter(Boolean);

    const clauses = [];
    sentences.forEach(sent => {
      if (sent.length <= 135) {
        clauses.push(sent);
      } else {
        const subParts = sent.split(/,\s+/);
        let acc = "";
        subParts.forEach(part => {
          if ((acc + ", " + part).length > 130 && acc) {
            clauses.push(acc.trim());
            acc = part;
          } else {
            acc = acc ? acc + ", " + part : part;
          }
        });
        if (acc.trim()) clauses.push(acc.trim());
      }
    });
    return clauses;
  }

  /**
   * Bộ tách từ Song ngữ Việt – Anh (Dành cho trình duyệt Chrome / Cloud TTS chỉ có giọng đơn ngữ):
   * Phát hiện chính xác cụm từ tiếng Anh chuyên ngành để giao cho giọng Bản xứ Mỹ (en-US) đọc tròn vành rõ chữ!
   */
  const ENGLISH_TERM_REGEX =
    /\b(?:Time Windows?|Empty Miles|Backhaul|Route Optimization|Milk-run|Geofencing|Telematics|Load Factor|Fill Rate|Split Delivery|Sub-contractors?|Truck No-show Rate|Damage Rate|Cost per Ton-Km|ABC Analysis|Slotting|Re-slotting|Fast-moving|Golden Zone|Batch Picking|Wave Picking|Single Picking|Pick Frequency|Staging|Outbound|Inbound|Cut-off time|Cut-off|FEFO|FIFO|Quarantine|Audit Trail|Cycle Count|Root Cause Analysis|Inventory Adjustment|Blind Count|Cost per Successful Drop|Cost per Drop|Mega Sale|Dynamic Routing|Smart Locker|Capacity Planning|Part-time|Overflow|Incoterms|Local Charges|Nomination|Bill of Lading|Packing List|Commercial Invoice|Invoice|Gross Weight|Free time|Manifest|e-Manifest|Form E|H S Code|DEM and DET|DEM|Advance Ruling|Post-Clearance Audit|Bullwhip Effect|S and O P|Sell-out|Sell-in|Forecast Error|Forecast Bias|MAPE|WAPE|Days of Supply|Daily Usage|Lead Time|Safety Stock|Dual Sourcing|Line Stoppage|Service Level|Inventory Turnover|Consignment|Gemba Walk|Shadowing|User Stories|User Story|As-Is|To-Be|Exception Flows?|Edge Cases?|Acceptance Criteria|Happy Path|Partial Receipt|Offline Queue|Overselling|Oversell|Flash Sale|Cron-job|Buffer Stock|Webhook|Real-time Sync|Soft Allocation|Master Data Governance|Master Data|Cubiscan|UoM Conversion|Validation Rule|Single Source of Truth|Intern|Fresher|Junior|Senior|Ops Mentor|Logistics Mentor|Supply Chain Director|STAR|OTIF|VNACCS|SLOB|W M S|T M S|O M S|E R P|S K U|K P I|S L A|C O D|R O P|A T P|N D R|F A D R|N F R|I R A|P O D|P D A|U A T|B R D|F O B|C I F|F C A|F C L|L C L|C O|D O|C B M|P K G 20|M I L K 01|B E E F 05|A I R F R Y 09)\b/gi;

  function tokenizeBilingualSegments(clauseText) {
    const segments = [];
    let lastIndex = 0;
    ENGLISH_TERM_REGEX.lastIndex = 0;
    let match;

    while ((match = ENGLISH_TERM_REGEX.exec(clauseText)) !== null) {
      const beforeVi = clauseText.slice(lastIndex, match.index).replace(/^[\s,]+|[\s,]+$/g, "");
      if (beforeVi) {
        segments.push({ lang: "vi", text: beforeVi });
      }
      segments.push({ lang: "en", text: match[0].trim() });
      lastIndex = match.index + match[0].length;
    }

    const tailVi = clauseText.slice(lastIndex).replace(/^[\s,]+|[\s,]+$/g, "");
    if (tailVi) {
      segments.push({ lang: "vi", text: tailVi });
    }
    return segments.length ? segments : [{ lang: "vi", text: clauseText }];
  }

  // Cập nhật 3 trạng thái trực quan của AI Mentor Stage (#4F46E5 Indigo, #10B981 Emerald, Shimmer)
  function setMentorStageVisual(mode, statusMessage, waveRunning = false) {
    if (!el.mentorStageCard) return;
    el.mentorStageCard.classList.remove(
      "state-ai-asking",
      "state-user-answering",
      "state-ai-analyzing",
      "wave-active"
    );

    let activeStepKey = "speak";
    if (mode === "user_answering" || mode === "user_speaking") {
      el.mentorStageCard.classList.add("state-user-answering");
      if (el.mentorAvatarIcon) el.mentorAvatarIcon.innerHTML = ICONS.mic;
      if (el.mentorStateLabel) el.mentorStateLabel.textContent = "Đang lắng nghe";
      activeStepKey = "listen";
    } else if (mode === "ai_analyzing") {
      el.mentorStageCard.classList.add("state-ai-analyzing");
      if (el.mentorAvatarIcon) el.mentorAvatarIcon.innerHTML = ICONS.sparkles;
      if (el.mentorStateLabel) el.mentorStateLabel.textContent = "Đang suy nghĩ";
      activeStepKey = "think";
    } else {
      el.mentorStageCard.classList.add("state-ai-asking");
      if (el.mentorAvatarIcon) el.mentorAvatarIcon.innerHTML = ICONS.bot;
      if (el.mentorStateLabel) el.mentorStateLabel.textContent = "Đang trả lời";
      activeStepKey = "speak";
    }

    const stepperEl = document.getElementById("mentorTurnStepper");
    if (stepperEl) {
      stepperEl.querySelectorAll(".mentor-step-chip").forEach(chip => {
        chip.classList.toggle("is-active", chip.getAttribute("data-step") === activeStepKey);
      });
    }

    if (waveRunning) {
      el.mentorStageCard.classList.add("wave-active");
    } else if (el.waveformVisualizer) {
      el.waveformVisualizer.querySelectorAll(".wf-bar").forEach(b => {
        b.style.height = "";
      });
    }

    if (statusMessage && el.mentorStatusText) {
      el.mentorStatusText.textContent = statusMessage;
    }
  }

  let bargeInAnimId = null;
  let bargeInSpeechStartMs = 0;

  function abortPendingBrainRequests() {
    if (state.activeBrainAbortController) {
      try {
        state.activeBrainAbortController.abort();
      } catch (_) {}
      state.activeBrainAbortController = null;
    }
  }

  function stopBargeInMonitor() {
    if (bargeInAnimId) {
      cancelAnimationFrame(bargeInAnimId);
      bargeInAnimId = null;
    }
    bargeInSpeechStartMs = 0;
  }

  /**
   * Cơ chế Ngắt lời giữa chừng (Barge-in):
   * Khi AI đang nói và trình duyệt đã có luồng Mic bật Echo Cancellation (AEC),
   * giám sát dải tần giọng người (300Hz-3400Hz). Nếu sinh viên nói đè liên tục >= 280ms -> Ngắt AI trong < 50ms!
   */
  async function startBargeInMonitor() {
    stopBargeInMonitor();
    if (!state.enableBargeIn || !state.isAiSpeaking || state.isMicRecording) return;
    if (!mediaStream || !mediaStream.active) return; // Chỉ chạy ngầm khi người dùng đã cấp quyền Mic

    try {
      const AudioContextCls = window.AudioContext || window.webkitAudioContext;
      if (!AudioContextCls) return;
      if (!audioCtx || audioCtx.state === "closed") audioCtx = new AudioContextCls();
      if (audioCtx.state === "suspended") await audioCtx.resume();
      if (!analyserNode) {
        const src = audioCtx.createMediaStreamSource(mediaStream);
        analyserNode = audioCtx.createAnalyser();
        analyserNode.fftSize = 128;
        src.connect(analyserNode);
      }

      const bins = new Uint8Array(analyserNode.frequencyBinCount);
      const monitorStartedAt = performance.now();
      const checkVoiceEnergy = () => {
        if (!state.isAiSpeaking || !state.enableBargeIn || state.isMicRecording) {
          stopBargeInMonitor();
          return;
        }
        // Bỏ qua 700ms đầu để tránh âm thanh loa ngoài vừa phát dội lại mic
        if (performance.now() - monitorStartedAt < 700) {
          bargeInAnimId = requestAnimationFrame(checkVoiceEnergy);
          return;
        }
        analyserNode.getByteFrequencyData(bins);
        // Lấy trung bình dải tần giọng người (bỏ nhiễu nền siêu trầm)
        let sum = 0;
        const startBin = 2;
        const endBin = Math.min(bins.length, 24);
        for (let i = startBin; i < endBin; i++) sum += bins[i];
        const avgEnergy = sum / Math.max(1, endBin - startBin);

        if (avgEnergy > 45) {
          if (!bargeInSpeechStartMs) {
            bargeInSpeechStartMs = performance.now();
          } else if (performance.now() - bargeInSpeechStartMs >= 280) {
            triggerBargeInInterruption();
            return;
          }
        } else {
          bargeInSpeechStartMs = 0;
        }
        bargeInAnimId = requestAnimationFrame(checkVoiceEnergy);
      };
      bargeInAnimId = requestAnimationFrame(checkVoiceEnergy);
    } catch (_) {}
  }

  /**
   * Thực thi Ngắt lời (< 50ms) + Cắt ngắn ngữ cảnh hội thoại (Context Truncation)
   */
  function triggerBargeInInterruption() {
    stopBargeInMonitor();
    const spokenBeforeInterrupt = state.spokenClausesSoFar.join(" ").trim();
    stopAllAiSpeech();
    abortPendingBrainRequests();

    state.interruptionLog.push({
      questionIndex: state.currentQIndex,
      spokenBeforeInterrupt: spokenBeforeInterrupt || "(Đang mở đầu câu)",
      timestamp: Date.now()
    });

    // Hiển thị dấu vết Context Truncation trực quan ngay trên bóng chat của AI vừa bị ngắt lời
    if (state.lastAiBubbleEl && !state.lastAiBubbleEl.querySelector(".chat-interrupted-tag")) {
      const snippet = spokenBeforeInterrupt
        ? `"...${spokenBeforeInterrupt.slice(-52)}"`
        : "đầu câu";
      const tag = document.createElement("div");
      tag.className = "chat-interrupted-tag";
      tag.textContent = `Barge-in · Đã ngắt lời AI tại ${snippet}`;
      state.lastAiBubbleEl.appendChild(tag);
    }

    // Tự động chuyển sang thu giọng sinh viên ngay lập tức
    if (el.answerTranscriptInput) {
      toggleMicForTextarea(el.answerTranscriptInput);
    }
  }

  function stopAllAiSpeech() {
    speechTokenCounter++;
    state.isAiSpeaking = false;
    if (typeof window.__setLiveEngineMutedForTts === "function") {
      window.__setLiveEngineMutedForTts(false);
    }
    stopBargeInMonitor();
    if (speechPauseTimer) {
      clearTimeout(speechPauseTimer);
      speechPauseTimer = null;
    }
    stopStudioGaplessPlayback();
    if (activeAudioEl) {
      try {
        activeAudioEl.pause();
        activeAudioEl.src = "";
      } catch (_) {}
      activeAudioEl = null;
    }
    if (synth) {
      try {
        synth.cancel();
      } catch (_) {}
    }
    if (!state.isMicRecording && !state.isAnalyzing) {
      setMentorStageVisual(
        "ai_asking",
        state.selectedLang === "en"
          ? "Ready — Click Mic to speak or edit your answer below."
          : state.selectedLang === "zh"
          ? "已就绪 — 点击麦克风语音作答，或在下方编辑您的回答。"
          : "Sẵn sàng — Bấm Mic để trả lời hoặc tính toán & gõ trực tiếp bên dưới.",
        false
      );
    }
  }

  // Bộ nhớ đệm âm thanh Studio WAV trong phiên làm việc (giúp Nghe lại & Chuyển câu phát tức thì 0ms!)
  const geminiTtsBlobCache = new Map();

  function resolveStudioVoiceName(level, voicePref) {
    if (voicePref && voicePref !== "auto") return voicePref;
    if (level === "Intern/Fresher") return "Aoede";
    if (level === "Senior") return "Orus";
    return "Charon";
  }

  function pcmBase64ToWavBlob(base64Pcm, sampleRate = 24000) {
    const binaryStr = atob(base64Pcm);
    const pcmLen = binaryStr.length;
    const wavBuffer = new ArrayBuffer(44 + pcmLen);
    const view = new DataView(wavBuffer);
    const writeStr = (offset, str) => {
      for (let i = 0; i < str.length; i++) view.setUint8(offset + i, str.charCodeAt(i));
    };
    writeStr(0, "RIFF");
    view.setUint32(4, 36 + pcmLen, true);
    writeStr(8, "WAVE");
    writeStr(12, "fmt ");
    view.setUint32(16, 16, true);
    view.setUint16(20, 1, true);
    view.setUint16(22, 1, true);
    view.setUint32(24, sampleRate, true);
    view.setUint32(28, sampleRate * 2, true);
    view.setUint16(32, 2, true);
    view.setUint16(34, 16, true);
    writeStr(36, "data");
    view.setUint32(40, pcmLen, true);

    const bytes = new Uint8Array(wavBuffer, 44);
    for (let i = 0; i < pcmLen; i++) {
      bytes[i] = binaryStr.charCodeAt(i);
    }
    return new Blob([wavBuffer], { type: "audio/wav" });
  }

  // Persistent unlocked Audio element + Web Audio Gapless Engine (xóa hoàn toàn khoảng khựng 0.5s giữa các chunk MP3)
  const persistentTtsAudio = new Audio();
  let audioElementUnlocked = false;
  let studioGaplessCtx = null;
  const activeStudioBufferSources = new Set();

  function stopStudioGaplessPlayback() {
    activeStudioBufferSources.forEach(src => {
      try {
        src.onended = null;
        src.stop();
      } catch (_) {}
    });
    activeStudioBufferSources.clear();
  }

  function trimAudioBufferSilence(ctx, audioBuf) {
    if (!ctx || !audioBuf || audioBuf.length < 4000) return audioBuf;
    const ch0 = audioBuf.getChannelData(0);
    const len = ch0.length;
    const sr = audioBuf.sampleRate;
    const threshold = 0.0042;
    let start = 0;
    while (start < len - 1 && Math.abs(ch0[start]) < threshold) start++;
    let end = len - 1;
    while (end > start && Math.abs(ch0[end]) < threshold) end--;
    const padLead = Math.floor(sr * 0.018);
    const padTail = Math.floor(sr * 0.045);
    start = Math.max(0, start - padLead);
    end = Math.min(len - 1, end + padTail);
    const trimmedLen = end - start + 1;
    if (trimmedLen <= 0 || trimmedLen >= len - Math.floor(sr * 0.04)) return audioBuf;
    const out = ctx.createBuffer(audioBuf.numberOfChannels, trimmedLen, sr);
    for (let c = 0; c < audioBuf.numberOfChannels; c++) {
      out.copyToChannel(audioBuf.getChannelData(c).subarray(start, end + 1), c);
    }
    return out;
  }

  async function decodeStudioBlobUrl(ctx, blobUrl) {
    const r = await fetch(blobUrl);
    const ab = await r.arrayBuffer();
    const rawBuf = await ctx.decodeAudioData(ab.slice(0));
    return trimAudioBufferSilence(ctx, rawBuf);
  }

  function ensureStudioGaplessCtx() {
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return null;
    if (!studioGaplessCtx || studioGaplessCtx.state === "closed") {
      studioGaplessCtx = new AudioCtx();
    }
    return studioGaplessCtx;
  }

  function unlockPersistentAudio() {
    if (
      audioElementUnlocked ||
      state.isAiSpeaking ||
      !persistentTtsAudio.paused ||
      (persistentTtsAudio.src && persistentTtsAudio.src.startsWith("blob:"))
    ) {
      return;
    }
    try {
      persistentTtsAudio.muted = true;
      persistentTtsAudio.src = "data:audio/wav;base64,UklGRigAAABXQVZFZm10IBIAAAABAAEARKwAAIhYAQACABAAAABkYXRhAgAAAAEA";
      const p = persistentTtsAudio.play();
      if (p && typeof p.then === "function") {
        p.then(() => {
          if (!state.isAiSpeaking && !persistentTtsAudio.src.startsWith("blob:")) {
            persistentTtsAudio.pause();
          }
          persistentTtsAudio.muted = false;
          audioElementUnlocked = true;
        }).catch(() => {
          persistentTtsAudio.muted = false;
        });
      }
    } catch (_) {}
  }

  document.addEventListener("pointerdown", () => {
    unlockPersistentAudio();
    try {
      const ctx = ensureStudioGaplessCtx();
      if (ctx && ctx.state === "suspended") ctx.resume().catch(() => {});
    } catch (_) {}
  }, { passive: true });
  document.addEventListener("keydown", unlockPersistentAudio, { passive: true });

  // Persistent IndexedDB TTS Audio Cache v3 (Xóa sạch cache v1/v2 cũ từng lưu giọng thời sự cứng)
  const TTS_IDB_OLD_V1 = "logimentor_tts_audio_db_v1";
  const TTS_IDB_OLD_V2 = "logimentor_tts_audio_db_v2";
  const TTS_IDB_NAME = "logimentor_tts_audio_db_v3";
  const TTS_IDB_STORE = "wav_blobs";
  try {
    if (window.indexedDB && typeof window.indexedDB.deleteDatabase === "function") {
      window.indexedDB.deleteDatabase(TTS_IDB_OLD_V1);
      window.indexedDB.deleteDatabase(TTS_IDB_OLD_V2);
    }
  } catch (_) {}

  function openTtsIdb() {
    return new Promise(resolve => {
      if (!window.indexedDB) return resolve(null);
      try {
        const req = window.indexedDB.open(TTS_IDB_NAME, 1);
        req.onupgradeneeded = () => {
          const db = req.result;
          if (!db.objectStoreNames.contains(TTS_IDB_STORE)) {
            db.createObjectStore(TTS_IDB_STORE);
          }
        };
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => resolve(null);
      } catch (_) {
        resolve(null);
      }
    });
  }

  async function getCachedTtsBlobFromIdb(key) {
    const db = await openTtsIdb();
    if (!db) return null;
    return new Promise(resolve => {
      try {
        const tx = db.transaction(TTS_IDB_STORE, "readonly");
        const req = tx.objectStore(TTS_IDB_STORE).get(key);
        req.onsuccess = () => resolve(req.result || null);
        req.onerror = () => resolve(null);
      } catch (_) {
        resolve(null);
      }
    });
  }

  async function putCachedTtsBlobToIdb(key, blob) {
    const db = await openTtsIdb();
    if (!db || !blob) return;
    try {
      const tx = db.transaction(TTS_IDB_STORE, "readwrite");
      tx.objectStore(TTS_IDB_STORE).put(blob, key);
    } catch (_) {}
  }

  async function fetchGeminiStudioAudioUrl(cleanText, lang, level, voicePref) {
    if (!cleanText || !hasStudioTtsCapability()) return null;
    const providerTag = mapEngineToTtsProvider();
    const voiceName = resolveStudioVoiceName(level, voicePref);
    const dialectTag = lang === "vi" ? state.detectedRegion || "north" : "neutral";
    const cacheKey =
      lang === "vi" && dialectTag !== "north"
        ? `${providerTag}|${lang}|${dialectTag}|${voiceName}|${cleanText}`
        : `${providerTag}|${lang}|${voiceName}|${cleanText}`;

    if (geminiTtsBlobCache.has(cacheKey)) {
      return geminiTtsBlobCache.get(cacheKey);
    }

    const pendingPromise = (async () => {
      // 0. Kiểm tra IndexedDB trước (0ms network, 0đ chi phí API)
      if (cleanText.length <= 900) {
        const idbBlob = await getCachedTtsBlobFromIdb(cacheKey);
        if (idbBlob && idbBlob.size > 100) {
          return URL.createObjectURL(idbBlob);
        }
      }

      const isHttp = window.location.protocol === "http:" || window.location.protocol === "https:";
      // 1. Gọi qua Serverless /api/ai/tts trên Vercel (có retry chống nghẽn 429 khi cả lớp cùng vào)
      if (isHttp) {
        for (let attempt = 0; attempt < 2; attempt++) {
          try {
            const headers = { "Content-Type": "application/json" };
            if (state.geminiApiKey) headers["x-gemini-api-key"] = state.geminiApiKey;
            if (state.vieneuApiKey) headers["x-vieneu-api-key"] = state.vieneuApiKey;
            if (state.elevenLabsApiKey) headers["x-elevenlabs-api-key"] = state.elevenLabsApiKey;
            if (state.fptApiKey) headers["x-fpt-api-key"] = state.fptApiKey;
            const resp = await fetch("/api/ai/tts", {
              method: "POST",
              headers,
              body: JSON.stringify({
                text: cleanText,
                lang,
                level,
                voice: voiceName,
                dialect: dialectTag,
                provider: state.ttsProvider || "auto"
              })
            });
            if (resp.ok) {
              const blob = await resp.blob();
              if (blob && blob.size > 100) {
                if (cleanText.length <= 900) {
                  putCachedTtsBlobToIdb(cacheKey, blob);
                }
                return URL.createObjectURL(blob);
              }
            }
            if ((resp.status === 429 || resp.status === 503) && attempt === 0) {
              await new Promise(r => setTimeout(r, 750));
              continue;
            }
            break;
          } catch (_) {
            break;
          }
        }
      }

      // 2. Fallback gọi trực tiếp Gemini 3.8 TTS nếu chạy file:// cục bộ có nhập khóa cá nhân
      if (state.geminiApiKey) {
        try {
          const styleDir =
            lang === "en"
              ? "Say in a warm, natural, smooth conversational interviewer voice"
              : lang === "zh"
              ? "Say in a warm, natural, standard Mandarin Chinese conversational interviewer voice"
              : "Say in a warm, natural, conversational Vietnamese interviewer voice with smooth human pacing";
          const resp = await fetch(
            "https://generativelanguage.googleapis.com/v1beta/models/gemini-3.8-flash-tts:generateContent",
            {
              method: "POST",
              headers: {
                "Content-Type": "application/json",
                "x-goog-api-key": state.geminiApiKey
              },
              body: JSON.stringify({
                contents: [{ parts: [{ text: `${styleDir}: ${cleanText}` }] }],
                generationConfig: {
                  responseModalities: ["AUDIO"],
                  speechConfig: {
                    voiceConfig: {
                      prebuiltVoiceConfig: { voiceName }
                    }
                  }
                }
              })
            }
          );
          if (resp.ok) {
            const data = await resp.json();
            const part = (data?.candidates?.[0]?.content?.parts || []).find(
              p => p.inlineData && p.inlineData.data
            );
            if (part) {
              const mime = String(part.inlineData.mimeType || "").toLowerCase();
              const rateMatch = mime.match(/rate=(\d+)/);
              const rate = rateMatch ? parseInt(rateMatch[1], 10) : 24000;
              const wavBlob = pcmBase64ToWavBlob(part.inlineData.data, rate);
              return URL.createObjectURL(wavBlob);
            }
          }
        } catch (_) {}
      }
      return null;
    })();

    geminiTtsBlobCache.set(cacheKey, pendingPromise);
    const resolvedUrl = await pendingPromise;
    if (!resolvedUrl) {
      geminiTtsBlobCache.delete(cacheKey);
    }
    return resolvedUrl;
  }

  // Tách đoạn văn dài thành các cụm câu hoàn chỉnh (~130-215 ký tự) để gemini-3.8-flash-tts sinh trong ~3-4s/cụm,
  // tải ngầm tuần tự cụm sau trong lúc cụm trước đang phát (~6-10s) => 0ms độ trễ nối câu, không bao giờ timeout hay rớt giọng robot!
  function buildStudioSentenceChunks(script, language) {
    const maxChunk = language === "zh" ? 95 : language === "vi" ? 185 : 215;
    const minChunk = language === "zh" ? 24 : 58;
    if (!script || script.length <= maxChunk) return [script];

    const rawSentences =
      language === "zh"
        ? script.split(/(?<=[。！？；])\s*/).filter(Boolean)
        : script.split(/(?<=[.!?])\s+/).filter(Boolean);

    const chunks = [];
    let buf = "";
    const pushSplitLong = piece => {
      let rem = piece.trim();
      while (rem.length > maxChunk + 35) {
        const sliceArea = rem.slice(minChunk, maxChunk);
        const punctMatch =
          language === "zh"
            ? sliceArea.match(/[，、：；][^，、：；]*$/)
            : sliceArea.match(/[,;:]\s+[^,;:]*$/);
        let cut = maxChunk;
        if (punctMatch && punctMatch.index !== undefined) {
          cut = minChunk + punctMatch.index + 1;
        } else if (language !== "zh") {
          const lastSpace = rem.lastIndexOf(" ", maxChunk);
          if (lastSpace > minChunk) cut = lastSpace;
        }
        chunks.push(rem.slice(0, cut).trim());
        rem = rem.slice(cut).trim();
      }
      if (rem) chunks.push(rem);
    };

    for (const sent of rawSentences) {
      const s = sent.trim();
      if (!s) continue;
      if (!buf) {
        if (s.length > maxChunk + 35) {
          pushSplitLong(s);
        } else {
          buf = s;
        }
      } else if (buf.length + 1 + s.length <= maxChunk || buf.length < minChunk) {
        const candidate = language === "zh" ? `${buf}${s}` : `${buf} ${s}`;
        if (candidate.length > maxChunk + 45) {
          chunks.push(buf);
          pushSplitLong(s);
          buf = "";
        } else {
          buf = candidate;
        }
      } else {
        chunks.push(buf);
        if (s.length > maxChunk + 35) {
          pushSplitLong(s);
          buf = "";
        } else {
          buf = s;
        }
      }
    }
    if (buf) chunks.push(buf);
    return chunks.length ? chunks : [script];
  }

  function prefetchNextQuestionStudioAudio(nextIdx) {
    if (!isStudioTtsEngine() || !hasStudioTtsCapability()) return;
    const nextQ = state.questionsPlan[nextIdx];
    if (!nextQ) return;
    const isEn = state.selectedLang === "en";
    const isZh = state.selectedLang === "zh";
    const qPrompt = isEn
      ? nextQ.question_text_en
      : isZh
      ? nextQ.question_text_zh || nextQ.question_text_en
      : nextQ.spoken_vi || nextQ.question_text;
    const rawNextSpoken = isEn
      ? `Let's move on to Question ${nextIdx + 1}. ${qPrompt}`
      : isZh
      ? `接下来进入第 ${nextIdx + 1} 题：${qPrompt}`
      : adaptMentorToneByRegion(`Tiếp theo là câu hỏi số ${nextIdx + 1}: ${qPrompt}`);
    const prepared = prepareCleanSpokenScript(rawNextSpoken, state.selectedLang);
    // Chỉ prefetch cụm câu đầu tiên (<=215 ký tự) để khớp 100% cacheKey của speakMentorText và không lãng phí quota
    const firstChunk = buildStudioSentenceChunks(prepared, state.selectedLang)[0] || prepared;
    setTimeout(() => {
      fetchGeminiStudioAudioUrl(
        firstChunk,
        state.selectedLang,
        state.selectedLevel,
        state.studioVoice
      ).catch(() => {});
    }, 500);
  }

  async function speakMentorText(rawText, options = {}) {
    state.lastAiSpokenText = rawText;
    state.spokenClausesSoFar = [];
    state.questionAskedAt = Date.now();

    if (!state.enableAiVoice || !rawText) {
      setMentorStageVisual(
        "ai_asking",
        state.selectedLang === "en"
          ? "Question posted. Take your time to think & answer!"
          : state.selectedLang === "zh"
          ? "题目已展示，请从容思考并开始作答！"
          : "Đã hiển thị câu hỏi. Bạn thoải mái suy nghĩ và trả lời nhé!",
        false
      );
      return;
    }

    // EchoGate: Khóa micro (cả Turn-based lẫn Live WebSocket) ngay trước khi AI cất tiếng để chống vọng loa ngoài
    if (state.isMicRecording) {
      stopMicRecording();
    }
    stopAllAiSpeech();
    const myToken = ++speechTokenCounter;
    state.isAiSpeaking = true;
    if (typeof window.__setLiveEngineMutedForTts === "function") {
      window.__setLiveEngineMutedForTts(true);
    }

    const lang = state.selectedLang;
    const userRate = Number(state.voiceRate) || 1.0;
    const preparedScript = prepareCleanSpokenScript(rawText, lang);
    state.lastAiSpokenNormalized = String(preparedScript || "")
      .toLowerCase()
      .replace(/[^\p{L}\p{N}\s]/gu, " ")
      .replace(/\s+/g, " ")
      .trim();

    const finishSpeaking = () => {
      if (myToken !== speechTokenCounter) return;
      state.isAiSpeaking = false;
      if (typeof window.__setLiveEngineMutedForTts === "function") {
        window.__setLiveEngineMutedForTts(false);
      }
      // EchoGate Cooldown: Giữ cửa sổ chống vọng 420ms cho đuôi âm thanh phòng/loa ngoài
      state.echoGateUntilMs = Date.now() + 420;
      stopBargeInMonitor();
      state.questionAskedAt = Date.now();
      setMentorStageVisual(
        "ai_asking",
        lang === "en"
          ? "Your turn! Speak naturally or calculate & type freely."
          : lang === "zh"
          ? "轮到您了！请通过麦克风自然作答，或使用右侧计算器辅助计算。"
          : "Tới lượt bạn! Hãy nói tự nhiên qua Mic hoặc bấm máy tính bên phải.",
        false
      );

      if (typeof options.onComplete === "function") {
        options.onComplete();
        return;
      }

      // Tự động mở Mic đàm thoại rảnh tay (Hands-Free Voice-to-Voice) sau khi qua EchoGate cooldown (480ms)
      if (
        !options.skipAutoListen &&
        state.handsFreeMode &&
        state.currentView === "interview" &&
        !state.isMicRecording &&
        !state.isAnalyzing
      ) {
        setTimeout(() => {
          if (
            myToken === speechTokenCounter &&
            state.currentView === "interview" &&
            !state.isAiSpeaking &&
            !state.isMicRecording &&
            !state.isAnalyzing
          ) {
            startHandsFreeOrManualMic(el.answerTranscriptInput, null);
          }
        }, 480);
      }
    };

    // ƯU TIÊN SỐ 1: STUDIO NEURAL TTS (Gemini 3.8 Flash TTS / FPT.AI 3 Miền / ElevenLabs Multilingual v2)
    if (isStudioTtsEngine() && hasStudioTtsCapability()) {
      setMentorStageVisual(
        "ai_asking",
        lang === "en"
          ? "Preparing Studio Mentor voice..."
          : lang === "zh"
          ? "AI 面试官正在生成专业语音..."
          : "AI Mentor đang chuẩn bị giọng nói Studio...",
        true
      );

      const activeQ = state.questionsPlan?.[state.currentQIndex];
      const effectiveVoicePref =
        options.voiceOverride ||
        (activeQ?.isNegotiationScenario && activeQ?.negotiationMeta?.buyerVoice
          ? activeQ.negotiationMeta.buyerVoice
          : state.studioVoice);
      const providerTag = mapEngineToTtsProvider();
      const voiceName = resolveStudioVoiceName(state.selectedLevel, effectiveVoicePref);
      const fullCacheKey = `${providerTag}|${lang}|${voiceName}|${preparedScript}`;
      const isAlreadyCached = geminiTtsBlobCache.has(fullCacheKey);

      const studioChunks = isAlreadyCached
        ? [preparedScript]
        : buildStudioSentenceChunks(preparedScript, lang);
      const fetchChunkWithTimeout = chunkText =>
        Promise.race([
          fetchGeminiStudioAudioUrl(chunkText, lang, state.selectedLevel, effectiveVoicePref),
          new Promise(resolve => setTimeout(() => resolve(null), 16500))
        ]);

      const firstChunkUrl = await fetchChunkWithTimeout(studioChunks[0]);
      if (myToken !== speechTokenCounter) return;

      if (firstChunkUrl) {
        const clampedRate = Math.max(0.88, Math.min(1.15, userRate));
        const playStudioAudioUrl = url =>
          new Promise((resolve, reject) => {
            persistentTtsAudio.onended = null;
            persistentTtsAudio.onerror = null;
            persistentTtsAudio.pause();
            persistentTtsAudio.muted = false;
            persistentTtsAudio.src = url;
            persistentTtsAudio.playbackRate = clampedRate;
            activeAudioEl = persistentTtsAudio;
            persistentTtsAudio.onended = () => resolve(true);
            persistentTtsAudio.onerror = () => reject(new Error("Audio playback error"));
            const playRes = persistentTtsAudio.play();
            if (playRes && typeof playRes.then === "function") {
              playRes
                .then(() => {
                  audioElementUnlocked = true;
                })
                .catch(reject);
            }
          });

        startBargeInMonitor();
        setMentorStageVisual(
          "ai_asking",
          lang === "en"
            ? "AI Mentor is speaking (Studio Neural Voice)..."
            : lang === "zh"
            ? "AI 面试官正在直接对话（Studio 原声）..."
            : "AI Mentor đang trao đổi trực tiếp (Giọng Studio tự nhiên)...",
          true
        );

        // Ưu tiên phát qua Web Audio Gapless Timeline để cắt bỏ hoàn toàn khoảng lặng thừa giữa các chunk MP3
        let gaplessSucceeded = false;
        const gCtx = ensureStudioGaplessCtx();
        if (gCtx && studioChunks.length >= 1) {
          try {
            if (gCtx.state === "suspended") await gCtx.resume();
            if (gCtx.state === "running") {
              let nextStartTime = gCtx.currentTime + 0.02;
              let currentDecoded = await decodeStudioBlobUrl(gCtx, firstChunkUrl);
              for (let idx = 0; idx < studioChunks.length; idx++) {
                if (myToken !== speechTokenCounter) return;
                const nextUrlPromise =
                  idx + 1 < studioChunks.length
                    ? fetchChunkWithTimeout(studioChunks[idx + 1])
                    : Promise.resolve(null);

                const srcNode = gCtx.createBufferSource();
                srcNode.buffer = currentDecoded;
                srcNode.playbackRate.value = clampedRate;
                srcNode.connect(gCtx.destination);
                activeStudioBufferSources.add(srcNode);

                const startAt = Math.max(gCtx.currentTime + 0.012, nextStartTime);
                const effectiveDuration = currentDecoded.duration / clampedRate;
                nextStartTime = startAt + effectiveDuration + 0.085; // Nhịp lấy hơi tự nhiên 85ms

                const endedPromise = new Promise(res => {
                  srcNode.onended = () => {
                    activeStudioBufferSources.delete(srcNode);
                    res(true);
                  };
                });
                srcNode.start(startAt);

                let nextDecoded = null;
                if (idx + 1 < studioChunks.length) {
                  const nextUrl = await nextUrlPromise;
                  if (myToken !== speechTokenCounter) return;
                  if (!nextUrl) {
                    await endedPromise;
                    if (myToken !== speechTokenCounter) return;
                    const remainingText = studioChunks.slice(idx + 1).join(" ");
                    playSeamlessAudioStream(remainingText, lang, userRate, myToken, finishSpeaking);
                    return;
                  }
                  nextDecoded = await decodeStudioBlobUrl(gCtx, nextUrl);
                }

                await endedPromise;
                if (myToken !== speechTokenCounter) return;
                currentDecoded = nextDecoded;
              }
              gaplessSucceeded = true;
              state.spokenClausesSoFar = [preparedScript];
              finishSpeaking();
              return;
            }
          } catch (_) {
            stopStudioGaplessPlayback();
          }
        }

        if (!gaplessSucceeded) {
          try {
            let currentUrl = firstChunkUrl;
            for (let idx = 0; idx < studioChunks.length; idx++) {
              if (myToken !== speechTokenCounter) return;
              const nextPromise =
                idx + 1 < studioChunks.length
                  ? fetchChunkWithTimeout(studioChunks[idx + 1])
                  : Promise.resolve(null);

              await playStudioAudioUrl(currentUrl);
              if (myToken !== speechTokenCounter) return;

              if (idx + 1 < studioChunks.length) {
                currentUrl = await nextPromise;
                if (myToken !== speechTokenCounter) return;
                if (!currentUrl) {
                  const remainingText = studioChunks.slice(idx + 1).join(" ");
                  playSeamlessAudioStream(remainingText, lang, userRate, myToken, finishSpeaking);
                  return;
                }
              }
            }

            state.spokenClausesSoFar = [preparedScript];
            finishSpeaking();
            return;
          } catch (_) {
            // Nếu trình duyệt chặn hoặc lỗi phát, chuyển mượt xuống giọng dự phòng bên dưới
          }
        }
      }
    }

    // ƯU TIÊN SỐ 2 (DỰ PHÒNG): Web Speech Neural hoặc Serverless Audio Stream
    startBargeInMonitor();
    setMentorStageVisual(
      "ai_asking",
      lang === "en"
        ? "AI Mentor is speaking (Speak over anytime to interrupt)..."
        : lang === "zh"
        ? "AI 面试官正在提问（开启打断模式时可随时插话作答）..."
        : "AI Mentor đang đặt câu hỏi (Có thể nói đè để ngắt lời nếu bật Ngắt lời)...",
      true
    );

    const voices = await ensureVoicesLoaded();
    if (myToken !== speechTokenCounter) return;

    await new Promise(r => setTimeout(r, 45));
    if (myToken !== speechTokenCounter) return;
    if (synth && synth.paused) {
      try { synth.resume(); } catch (_) {}
    }

    const resolvedVoiceForFallback = resolveStudioVoiceName(state.selectedLevel, state.studioVoice);
    const preferMaleFallback = ["Charon", "Orus", "Puck", "Fenrir"].includes(resolvedVoiceForFallback);
    const { multilingualViVoice, viVoice, enVoice, zhVoice } = pickBestVoices(voices, preferMaleFallback);
    const hasViVoice = Boolean(multilingualViVoice || viVoice);
    const hasEnVoice = Boolean(enVoice);
    const hasZhVoice = Boolean(zhVoice);
    const canUseSpeechSynthesis =
      synth && (lang === "en" ? hasEnVoice : lang === "zh" ? hasZhVoice : hasViVoice);

    if (canUseSpeechSynthesis) {
      const u = new SpeechSynthesisUtterance(preparedScript);
      const chosenVoice =
        lang === "en" ? enVoice : lang === "zh" ? zhVoice : multilingualViVoice || viVoice;
      if (chosenVoice) {
        u.voice = chosenVoice;
        u.lang = chosenVoice.lang;
      } else {
        u.lang = lang === "en" ? "en-US" : lang === "zh" ? "zh-CN" : "vi-VN";
      }
      u.rate = Math.max(0.95, Math.min(1.08, userRate));
      u.pitch = 1.0;

      let started = false;
      u.onstart = () => {
        started = true;
      };

      u.onend = () => {
        if (myToken !== speechTokenCounter) return;
        state.spokenClausesSoFar = [preparedScript];
        finishSpeaking();
      };

      u.onerror = () => {
        if (myToken !== speechTokenCounter) return;
        playSeamlessAudioStream(preparedScript, lang, userRate, myToken, finishSpeaking);
      };

      setTimeout(() => {
        if (!started && myToken === speechTokenCounter && state.isAiSpeaking) {
          try { synth.cancel(); } catch (_) {}
          playSeamlessAudioStream(preparedScript, lang, userRate, myToken, finishSpeaking);
        }
      }, 1200);

      try {
        synth.speak(u);
        return;
      } catch (_) {}
    }

    playSeamlessAudioStream(preparedScript, lang, userRate, myToken, finishSpeaking);
  }

  /**
   * Phát âm thanh qua Audio Stream liền mạch (tách theo câu/mệnh đề <= 175 ký tự để không bao giờ bị cắt ngang từ)
   */
  function playSeamlessAudioStream(fullText, lang, userRate, myToken, onComplete) {
    const rawSentences =
      String(fullText)
        .match(/[^.!?。！？]+[.!?。！？]+|[^.!?。！？]+$/g)
        ?.map(s => s.trim())
        .filter(Boolean) || [String(fullText).trim()];

    const maxChunkLen = lang === "zh" ? 85 : 175;
    const chunks = [];
    rawSentences.forEach(sent => {
      if (sent.length <= maxChunkLen) {
        chunks.push(sent);
      } else {
        const parts = sent.split(/[,，]\s*/);
        let acc = "";
        parts.forEach(p => {
          const candidate = acc ? `${acc}, ${p}` : p;
          if (candidate.length <= maxChunkLen) {
            acc = candidate;
          } else {
            if (acc) chunks.push(acc);
            if (p.length <= maxChunkLen) {
              acc = p;
            } else if (lang === "zh") {
              for (let ci = 0; ci < p.length; ci += maxChunkLen) {
                chunks.push(p.slice(ci, ci + maxChunkLen));
              }
              acc = "";
            } else {
              const words = p.split(/\s+/);
              let wAcc = "";
              words.forEach(w => {
                if ((wAcc + " " + w).trim().length <= maxChunkLen) {
                  wAcc = (wAcc + " " + w).trim();
                } else {
                  if (wAcc) chunks.push(wAcc);
                  wAcc = w;
                }
              });
              acc = wAcc;
            }
          }
        });
        if (acc) chunks.push(acc);
      }
    });

    const tl = lang === "en" ? "en" : lang === "zh" ? "zh-CN" : "vi";
    const resolvedFallbackVoice = resolveStudioVoiceName(state.selectedLevel, state.studioVoice);
    const fallbackGender = ["Aoede", "Kore", "Leda", "Zephyr"].includes(resolvedFallbackVoice)
      ? "female"
      : "male";
    const audioQueue = chunks.filter(Boolean).map(chunk => {
      const url = `/api/tts?tl=${encodeURIComponent(tl)}&gender=${fallbackGender}&voice=${encodeURIComponent(
        resolvedFallbackVoice
      )}&q=${encodeURIComponent(chunk)}`;
      const a = new Audio(url);
      a.preload = "auto";
      a.playbackRate = userRate || 1.0;
      return a;
    });

    let currIdx = 0;
    const playNext = () => {
      if (myToken !== speechTokenCounter) return;
      if (currIdx >= audioQueue.length) {
        onComplete();
        return;
      }
      const a = audioQueue[currIdx++];
      activeAudioEl = a;
      a.onended = () => {
        if (myToken !== speechTokenCounter) return;
        playNext();
      };
      a.onerror = () => {
        if (myToken !== speechTokenCounter) return;
        playNext();
      };
      a.play().catch(() => onComplete());
    };
    playNext();
  }

  // ==================== MICROPHONE CAPTURE & VIET-ENG SPEECH RECOGNITION ====================
  let recognition = null;
  let mediaStream = null;
  let mediaRecorder = null;
  let recordedChunks = [];
  let audioCtx = null;
  let analyserNode = null;
  let freqAnimId = null;

  function applyPhoneticVietlishFix(text) {
    if (!text) return "";
    let out = text;
    (DATA.phoneticCorrections || []).forEach(rule => {
      out = out.replace(rule.pattern, rule.replace);
    });
    return out;
  }

  function detectVietnameseDialect(text) {
    if (!text || state.selectedLang !== "vi") return;
    const lower = text.toLowerCase();
    if (/\b(răng|rứa|mô|tê|ni|nớ|chừ|bữa ni|đà nẵng|huế|tiên sa|chu lai)\b/i.test(lower)) {
      state.detectedRegion = "central";
    } else if (
      /\b(dạ|nha|nghen|hen|thiệt|hông|tụi em|giùm|cát lái|sài gòn|tp\.?\s*hcm|bình dương|thủ đức)\b/i.test(
        lower
      )
    ) {
      state.detectedRegion = "south";
    } else if (/\b(vâng|nhé|đấy|thế ạ|hải phòng|hà nội|nội bài|lạng sơn)\b/i.test(lower)) {
      state.detectedRegion = "north";
    }
    updateDialectBadgeUI();
  }

  function getLangFlagSvg(lang = state.selectedLang) {
    if (lang === "en") return ICONS.flagEn;
    if (lang === "zh") return ICONS.flagZh;
    return ICONS.flagVi;
  }

  function syncLanguageSelectionUI(lang = state.selectedLang) {
    const normalized = lang === "en" ? "en" : lang === "zh" ? "zh" : "vi";
    state.selectedLang = normalized;
    [el.qsLangGroup, el.homeQuickLangGroup].forEach(group => {
      if (!group) return;
      group.querySelectorAll("[data-lang]").forEach(btn => {
        const isMatch = btn.getAttribute("data-lang") === normalized;
        btn.classList.toggle("active", isMatch);
        btn.setAttribute("aria-pressed", isMatch ? "true" : "false");
      });
    });
    updateDialectBadgeUI();
    updateGeminiBannerUI();
  }

  function updateDialectBadgeUI() {
    if (!el.roomDialectBadge) return;
    if (state.selectedLang === "en") {
      el.roomDialectBadge.innerHTML = `${ICONS.flagEn} <span>EN · Native</span>`;
      return;
    }
    if (state.selectedLang === "zh") {
      el.roomDialectBadge.innerHTML = `${ICONS.flagZh} <span>ZH · 普通话</span>`;
      return;
    }
    const labels = {
      north: "Bắc · Song ngữ",
      central: "Trung · Song ngữ",
      south: "Nam · Song ngữ"
    };
    el.roomDialectBadge.innerHTML = `${ICONS.flagVi} <span>${labels[state.detectedRegion] || labels.north}</span>`;
  }

  function adaptMentorToneByRegion(text) {
    if (!text || state.selectedLang !== "vi") return text;
    if (state.detectedRegion === "south") {
      return text
        .replace(/\bVâng,\s*/g, "Dạ, ")
        .replace(/\bnhé([.!?])/g, "nha$1")
        .replace(/\bnhé\b/g, "nha");
    }
    if (state.detectedRegion === "central") {
      return text
        .replace(/\bVâng,\s*/g, "Dạ, ")
        .replace(/\bnhé([.!?])/g, "nha bạn$1");
    }
    return text;
  }

  let turnVoiceActiveFrames = 0;
  let turnLastVoiceMs = 0;

  async function startMicAudioCaptureAndWaveform() {
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) return false;
    try {
      if (!mediaStream || !mediaStream.active) {
        mediaStream = await navigator.mediaDevices.getUserMedia({
          audio: {
            echoCancellation: true,
            noiseSuppression: true,
            autoGainControl: true,
            channelCount: 1
          }
        });
      }
      recordedChunks = [];
      turnVoiceActiveFrames = 0;
      turnLastVoiceMs = performance.now();

      if (typeof MediaRecorder !== "undefined") {
        const preferredMimes = [
          "audio/webm;codecs=opus",
          "audio/webm",
          "audio/mp4",
          "audio/ogg;codecs=opus"
        ];
        const chosenMime =
          preferredMimes.find(m => MediaRecorder.isTypeSupported && MediaRecorder.isTypeSupported(m)) || "";
        const recOptions = chosenMime
          ? { mimeType: chosenMime, audioBitsPerSecond: 24000 }
          : { audioBitsPerSecond: 24000 };
        mediaRecorder = new MediaRecorder(mediaStream, recOptions);
        mediaRecorder.ondataavailable = e => {
          if (e.data && e.data.size > 0) recordedChunks.push(e.data);
        };
        mediaRecorder.start(250);
      }

      const AudioContextCls = window.AudioContext || window.webkitAudioContext;
      if (AudioContextCls && el.waveformVisualizer) {
        if (!audioCtx || audioCtx.state === "closed") {
          audioCtx = new AudioContextCls();
        }
        if (audioCtx.state === "suspended") await audioCtx.resume();
        if (!analyserNode) {
          const source = audioCtx.createMediaStreamSource(mediaStream);
          analyserNode = audioCtx.createAnalyser();
          analyserNode.fftSize = 128;
          source.connect(analyserNode);
        }

        const bars = el.waveformVisualizer.querySelectorAll(".wf-bar");
        const dataArr = new Uint8Array(analyserNode.frequencyBinCount);
        const renderBars = () => {
          if (!state.isMicRecording || !analyserNode) return;
          analyserNode.getByteFrequencyData(dataArr);
          let energySum = 0;
          const voiceBins = Math.min(28, dataArr.length);
          for (let k = 2; k < voiceBins; k++) {
            energySum += dataArr[k];
          }
          const avgVoiceEnergy = energySum / Math.max(1, voiceBins - 2);

          if (avgVoiceEnergy > 26) {
            turnVoiceActiveFrames++;
            turnLastVoiceMs = performance.now();
            if (!state.firstTypedOrSpokenAt) state.firstTypedOrSpokenAt = Date.now();
          }

          bars.forEach((bar, i) => {
            const v = dataArr[(i * 2) % dataArr.length] || 0;
            const h = Math.max(6, Math.min(30, Math.round((v / 255) * 30)));
            bar.style.height = `${h}px`;
          });

          // Nhận diện kết thúc câu nói tự nhiên cho chế độ Đàm thoại tự động (Hands-Free Voice-to-Voice):
          // Đã nói thực sự >= 35 frames (~0.65s tiếng nói) + ngừng nghỉ tự nhiên 2.5s + không đang bấm Máy tính mini
          const nowMs = performance.now();
          const recentlyUsedCalc = Date.now() - (state.lastManualCalcOrTypeAt || 0) < 4800;
          if (
            state.handsFreeMode &&
            state.currentView === "interview" &&
            state.activeMicTargetTextarea === el.answerTranscriptInput &&
            !state.isAnalyzing &&
            !state.isSubmittingTurn &&
            !recentlyUsedCalc &&
            turnVoiceActiveFrames >= 35 &&
            nowMs - turnLastVoiceMs >= 2500
          ) {
            const draftWords = (el.answerTranscriptInput?.value || "").trim().split(/\s+/).filter(Boolean).length;
            const canSubmitAudioDirectly = hasGeminiCapability() && state.sttEngine === "gemini_audio";
            if (draftWords >= 4 || canSubmitAudioDirectly) {
              if (freqAnimId) {
                cancelAnimationFrame(freqAnimId);
                freqAnimId = null;
              }
              handleRoomSubmitAnswer();
              return;
            }
          }

          freqAnimId = requestAnimationFrame(renderBars);
        };
        renderBars();
      }
      return true;
    } catch (_) {
      return false;
    }
  }

  /**
   * Gửi Audio + Ngữ cảnh câu hỏi lên /api/ai/voice-turn (Gemini 2.5 Flash Multimodal)
   * để vừa phiên âm chuẩn xác tiếng Việt + thuật ngữ Logistics, vừa sinh phản hồi đối thoại mượt như HR thật!
   */
  async function runGeminiVoiceTurn(audioDataUrl, draftText, qObj, qIdx) {
    if (!hasGeminiCapability()) return null;
    const isHttp = window.location.protocol === "http:" || window.location.protocol === "https:";
    const isEn = state.selectedLang === "en";
    const isZh = state.selectedLang === "zh";
    const track = getActiveTrack();
    const mentor = getActiveMentor();
    const alreadyAskedFollowup = Boolean(state.hasAskedFollowUpByQ[qIdx]);
    const nextUnansweredIdx = state.questionsPlan.findIndex((_, i) => i > qIdx && !state.qaAnswersByQ[i]);
    const anyRemainingIdx = state.questionsPlan.findIndex((_, i) => i !== qIdx && !state.qaAnswersByQ[i]);
    const targetNextIdx = nextUnansweredIdx !== -1 ? nextUnansweredIdx : anyRemainingIdx;

    // Nếu đang chọn Deepgram Nova-3 Multilingual và có bản thu âm -> phiên âm Vietlish chuẩn trước khi gửi voice-turn
    let effectiveDraftText = draftText || "";
    if (
      isHttp &&
      state.sttEngine === "deepgram_nova3" &&
      audioDataUrl &&
      audioDataUrl.length > 2600 &&
      (state.deepgramApiKey || state.deepgramServerConfigured)
    ) {
      try {
        const dgHeaders = { "Content-Type": "application/json" };
        if (state.deepgramApiKey) dgHeaders["x-deepgram-api-key"] = state.deepgramApiKey;
        const dgResp = await fetch("/api/ai/stt-deepgram", {
          method: "POST",
          headers: dgHeaders,
          body: JSON.stringify({
            audioDataUrl,
            lang: state.selectedLang,
            keyterms: [
              ...(qObj?.expected_keywords || []),
              ...(track?.vietlishTerms || [])
            ].slice(0, 35)
          })
        });
        if (dgResp.ok) {
          const dgJson = await dgResp.json();
          if (dgJson?.transcript && dgJson.transcript.trim()) {
            effectiveDraftText = dgJson.transcript.trim();
          }
        }
      } catch (_) {}
    }

    // Tối ưu độ trễ: nếu đã có draftText rõ ràng (>= 6 từ) từ nhận diện giọng nói/gõ phím,
    // không cần tải file audio base64 nặng lên /api/ai/voice-turn (rút ngắn ngay 1.5 - 2.5 giây mỗi lượt!).
    const draftWordCount = String(effectiveDraftText || "").trim().split(/\s+/).filter(Boolean).length;
    const shouldAttachAudio = Boolean(audioDataUrl) && draftWordCount < 6;

    const isNeg = Boolean(qObj?.isNegotiationScenario);
    const negMeta = qObj?.negotiationMeta || null;
    const effectiveMentorName = isNeg && negMeta?.buyerName
      ? negMeta.buyerName
      : isEn
      ? mentor.nameEn || mentor.name
      : isZh
      ? mentor.nameZh || mentor.name
      : mentor.name;
    const effectiveMentorGender = isNeg && negMeta?.buyerGender
      ? negMeta.buyerGender
      : mentor.gender || (state.selectedLevel === "Intern/Fresher" ? "female" : "male");

    const activeVoiceBoard = isEn
      ? qObj.case_study_board_en || qObj.case_study_board
      : isZh
      ? qObj.case_study_board_zh || qObj.case_study_board_en || qObj.case_study_board
      : qObj.case_study_board;
    let caseDocumentsSummary = "";
    if (activeVoiceBoard) {
      const sumParts = [];
      if (activeVoiceBoard.context) sumParts.push(`Context: ${activeVoiceBoard.context}`);
      if (Array.isArray(activeVoiceBoard.documents) && activeVoiceBoard.documents.length > 0) {
        activeVoiceBoard.documents.slice(0, 5).forEach(doc => {
          const title = doc.tab_label || doc.doc_title || doc.doc_code || "Document";
          const headerMeta = [doc.doc_no, doc.stamp].filter(Boolean).join(" | ");
          const fieldLines = (Array.isArray(doc.fields) ? doc.fields : [])
            .slice(0, 8)
            .map(f => {
              const alertNote = f.alert ? ` [LƯU Ý LỆCH: ${f.alert}]` : "";
              return `  - ${f.label}: ${f.value}${alertNote}`;
            })
            .join("\n");
          sumParts.push(`[${title}${headerMeta ? ` (${headerMeta})` : ""}]\n${fieldLines}`);
        });
      }
      if (Array.isArray(activeVoiceBoard.table_headers) && Array.isArray(activeVoiceBoard.table_rows)) {
        sumParts.push(`Table headers: ${activeVoiceBoard.table_headers.join(" | ")}`);
        activeVoiceBoard.table_rows.slice(0, 8).forEach(r => {
          if (Array.isArray(r)) sumParts.push(`  - ${r.join(" | ")}`);
        });
      }
      caseDocumentsSummary = sumParts.join("\n").slice(0, 2000);
    }

    const payload = {
      audioDataUrl: shouldAttachAudio ? audioDataUrl : "",
      draftText: effectiveDraftText,
      lang: state.selectedLang,
      level: state.selectedLevel,
      mentorName: effectiveMentorName,
      mentorGender: effectiveMentorGender,
      trackName: isEn ? track.nameEn : isZh ? track.nameZh || track.name : track.name,
      questionText: isEn
        ? qObj.question_text_en
        : isZh
        ? qObj.question_text_zh || qObj.question_text_en
        : qObj.question_text,
      expectedKeywords: qObj.expected_keywords || [],
      caseHint: activeVoiceBoard?.unit_hint || "",
      caseDocumentsSummary,
      fallbackProbe: isEn
        ? qObj.followup_probe_en
        : isZh
        ? qObj.followup_probe_zh || qObj.followup_probe_en
        : qObj.followup_probe_vi,
      alreadyAskedFollowup,
      previousAnswer: alreadyAskedFollowup ? state.primaryDraftByQ[qIdx]?.text || "" : "",
      previousFollowupQuestion: alreadyAskedFollowup ? state.lastFollowupQuestionByQ?.[qIdx] || "" : "",
      cvContext: state.personalizedCvSummary || "",
      isNegotiationMode: isNeg,
      negotiationMeta: negMeta,
      hasNextQuestion: targetNextIdx !== -1,
      nextQuestionNumber: targetNextIdx !== -1 ? targetNextIdx + 1 : state.questionsPlan.length
    };

    if (isHttp) {
      try {
        const headers = { "Content-Type": "application/json" };
        if (state.geminiApiKey) headers["x-gemini-api-key"] = state.geminiApiKey;
        const turnCtrl = new AbortController();
        const turnTimer = setTimeout(() => turnCtrl.abort(), shouldAttachAudio ? 20000 : 18000);
        try {
          const resp = await fetch("/api/ai/voice-turn", {
            method: "POST",
            headers,
            signal: turnCtrl.signal,
            body: JSON.stringify(payload)
          });
          if (resp.ok) {
            return await resp.json();
          }
        } finally {
          clearTimeout(turnTimer);
        }
      } catch (_) {}
    }

    // Fallback nếu chạy file:// cục bộ mà có khóa Gemini cá nhân: tối thiểu phiên âm chuẩn bằng Gemini 2.5 Flash
    if (audioDataUrl && state.geminiApiKey) {
      const refined = await transcribeAudioWithGemini(audioDataUrl, track);
      if (refined) {
        return {
          transcript: refined,
          needs_followup: false,
          display_reply: "",
          spoken_reply: ""
        };
      }
    }
    return null;
  }

  /**
   * Phiên âm dự phòng trực tiếp qua Gemini 3.8 Flash Multimodal khi mở file:// cục bộ
   */
  async function transcribeAudioWithGemini(audioDataUrl, track) {
    if (!audioDataUrl || !state.geminiApiKey) return "";
    const parts = audioDataUrl.split(",");
    if (parts.length < 2) return "";
    const base64Audio = parts[1];
    const mimeMatch = parts[0].match(/data:([^;]+);/);
    const mimeType = mimeMatch ? mimeMatch[1] : "audio/webm";
    const domainTerms = (track?.vietlishTerms || []).join(", ");

    try {
      const resp = await fetch(
        "https://generativelanguage.googleapis.com/v1beta/models/gemini-3.8-flash:generateContent",
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "x-goog-api-key": state.geminiApiKey
          },
          body: JSON.stringify({
            contents: [
              {
                role: "user",
                parts: [
                  {
                    text: `Hãy phiên âm chính xác nguyên văn đoạn ghi âm phỏng vấn ngành Logistics (${track?.name || "Logistics"}). Chú ý giữ nguyên chuẩn các thuật ngữ tiếng Anh nếu người nói có nhắc đến: ${domainTerms}. Chỉ trả về đúng văn bản đã chép, không giải thích thêm.`
                  },
                  {
                    inline_data: {
                      mime_type: mimeType,
                      data: base64Audio
                    }
                  }
                ]
              }
            ],
            generationConfig: {
              thinkingConfig: { thinkingLevel: "LOW" }
            }
          })
        }
      );
      if (resp.ok) {
        const data = await resp.json();
        return (data?.candidates?.[0]?.content?.parts || [])
          .filter(p => !p.thought)
          .map(p => p.text || "")
          .join("")
          .trim();
      }
    } catch (_) {}
    return "";
  }

  /**
   * Tầng 2 Brain (Tùy chọn Coze Bot API — coze.com):
   * Gọi Coze Bot kèm AbortSignal để hủy tức thì khi người dùng ngắt lời (Barge-in).
   */
  async function askCozeBotBrain(userAnswer, qObj, signal) {
    if (!state.cozeBotId || !state.cozeApiToken) return null;
    try {
      const isEn = state.selectedLang === "en";
      const lastInterrupt = state.interruptionLog[state.interruptionLog.length - 1];
      const interruptCtx =
        lastInterrupt && lastInterrupt.questionIndex === state.currentQIndex
          ? isEn
            ? `\n[Note: Candidate interrupted AI at "${lastInterrupt.spokenBeforeInterrupt}"]`
            : `\n[Lưu ý: Ứng viên vừa ngắt lời AI tại đoạn "${lastInterrupt.spokenBeforeInterrupt}"]`
          : "";

      const queryText = isEn
        ? `[Domain: ${getActiveTrack().nameEn} | Level: ${state.selectedLevel}]
Current Question: ${qObj.question_text_en}${interruptCtx}
Candidate Answer: "${userAnswer}"
Act as a Logistics Operations Interviewer. Give 1 concise feedback sentence and ask 1 sharp operational follow-up question in 100% pure English (do NOT use any Vietnamese words).`
        : `[Ngành: ${getActiveTrack().name} | Cấp độ: ${state.selectedLevel}]
Câu hỏi hiện tại: ${qObj.question_text}${interruptCtx}
Trả lời của sinh viên: "${userAnswer}"
Hãy đóng vai Quản lý Vận hành phỏng vấn: nhận xét ngắn gọn 1 câu và hỏi xoáy 1 chi tiết thực tế bằng 100% Tiếng Việt tự nhiên, thuần Việt, không chêm từ tiếng Anh lộn xộn.`;

      const resp = await fetch("https://api.coze.com/open_api/v2/chat", {
        method: "POST",
        signal,
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${state.cozeApiToken}`
        },
        body: JSON.stringify({
          bot_id: state.cozeBotId,
          user: state.activeSessionId || "student_logimentor",
          query: queryText,
          stream: false
        })
      });
      if (resp.ok) {
        const json = await resp.json();
        const answerMsg = (json.messages || []).find(
          m => m.role === "assistant" && m.type === "answer" && m.content
        );
        if (answerMsg && answerMsg.content) {
          return answerMsg.content.trim();
        }
      }
    } catch (_) {}
    return null;
  }

  function stopAndCollectRecordedAudio() {
    if (freqAnimId) {
      cancelAnimationFrame(freqAnimId);
      freqAnimId = null;
    }
    return new Promise(resolve => {
      if (!mediaRecorder || mediaRecorder.state === "inactive") {
        resolve({ audioUrl: "", audioDataUrl: "" });
        return;
      }
      mediaRecorder.onstop = () => {
        const chunks = recordedChunks.slice();
        const voiceFrames = turnVoiceActiveFrames;
        recordedChunks = [];
        turnVoiceActiveFrames = 0;
        if (!chunks.length || voiceFrames < 6) {
          resolve({ audioUrl: "", audioDataUrl: "" });
          return;
        }
        const blob = new Blob(chunks, { type: mediaRecorder.mimeType || "audio/webm" });
        // Bỏ qua các file container rỗng / im lặng 0:00 (< 3.5 KB) để không hiện thanh audio trống
        if (blob.size < 3500) {
          resolve({ audioUrl: "", audioDataUrl: "" });
          return;
        }
        const audioUrl = URL.createObjectURL(blob);
        // Nâng trần dung lượng lên 3.5 MB (ở chuẩn Opus 32kbps thu thoải mái hơn 10 phút liên tục!)
        if (blob.size <= 3.5 * 1024 * 1024) {
          const reader = new FileReader();
          reader.onloadend = () => resolve({ audioUrl, audioDataUrl: String(reader.result || "") });
          reader.onerror = () => resolve({ audioUrl, audioDataUrl: "" });
          reader.readAsDataURL(blob);
        } else {
          resolve({ audioUrl, audioDataUrl: "" });
        }
      };
      try {
        mediaRecorder.stop();
      } catch (_) {
        resolve({ audioUrl: "", audioDataUrl: "" });
      }
    });
  }

  function setMicActiveUI(targetTextarea, retryBtnEl) {
    state.isMicRecording = true;
    const isEn = state.selectedLang === "en";
    const isZh = state.selectedLang === "zh";
    if (targetTextarea === el.answerTranscriptInput) {
      if (el.btnMicRecord) el.btnMicRecord.classList.add("recording");
      if (el.micBtnLabel) {
        el.micBtnLabel.textContent = isEn
          ? "Listening... (Click to pause Mic)"
          : isZh
          ? "正在聆听... (点击暂停麦克风)"
          : "Đang lắng nghe bạn... (Bấm để dừng)";
      }
      if (el.btnDoneAnsweringQuick) {
        el.btnDoneAnsweringQuick.style.display = "inline-flex";
      }
      if (el.doneAnsweringLabel) {
        el.doneAnsweringLabel.textContent = isEn
          ? "Done answering"
          : isZh
          ? "回答完毕"
          : "Đã trả lời xong";
      }
      setMentorStageVisual(
        "user_answering",
        isEn
          ? state.handsFreeMode
            ? "Listening hands-free — Speak naturally; pause 2.5s when finished to auto-send!"
            : "Listening — Pause anytime to calculate or edit text."
          : isZh
          ? state.handsFreeMode
            ? "免提自动聆听中 — 请自然作答，说完停顿 2.5 秒将自动提交！"
            : "正在聆听 — 您可以随时暂停进行计算或编辑文字。"
          : state.handsFreeMode
          ? "Đang lắng nghe tự động — Cứ nói tự nhiên, dừng 2.5 giây khi chốt ý AI sẽ tự đáp lại!"
          : "Bạn đang trả lời — Cứ dừng lại tính toán thoải mái, bấm Gửi khi hoàn tất.",
        true
      );
    } else if (retryBtnEl) {
      retryBtnEl.textContent = isEn
        ? "Recording... (Click to stop)"
        : isZh
        ? "正在录音... (点击停止)"
        : "Đang thu âm... (Bấm để dừng)";
      retryBtnEl.classList.add("recording");
    }
  }

  function initSpeechRecognition() {
    const SpeechRec = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SpeechRec) return;

    recognition = new SpeechRec();
    recognition.continuous = true;
    recognition.interimResults = true;

    recognition.onstart = () => {
      setMicActiveUI(state.activeMicTargetTextarea, state.activeMicRetryBtn);
    };

    recognition.onresult = event => {
      // EchoGate Guard #1: Bỏ qua mọi tín hiệu mic trong khi AI đang nói hoặc đang trong đuôi chống vọng
      if (state.isAiSpeaking || Date.now() < state.echoGateUntilMs) return;

      const targetBox = state.activeMicTargetTextarea || el.answerTranscriptInput;
      if (!targetBox) return;

      let sessionFinal = "";
      let sessionInterim = "";
      for (let i = 0; i < event.results.length; i++) {
        const seg = event.results[i][0].transcript;
        if (event.results[i].isFinal) sessionFinal += seg + " ";
        else sessionInterim += seg;
      }

      // EchoGate Guard #2: Lọc câu vọng nguyên văn từ loa ngoài của AI trong 2.2 giây đầu sau khi AI dứt lời
      const rawSessionChunk = `${sessionFinal.trim()} ${sessionInterim.trim()}`.trim();
      if (
        rawSessionChunk &&
        !state.committedSpeechPrefix &&
        Date.now() < state.echoGateUntilMs + 2200 &&
        state.lastAiSpokenNormalized
      ) {
        const normChunk = rawSessionChunk
          .toLowerCase()
          .replace(/[^\p{L}\p{N}\s]/gu, " ")
          .replace(/\s+/g, " ")
          .trim();
        if (
          normChunk.length >= 6 &&
          normChunk.length <= 120 &&
          state.lastAiSpokenNormalized.includes(normChunk)
        ) {
          return;
        }
      }

      if (!state.firstTypedOrSpokenAt) state.firstTypedOrSpokenAt = Date.now();
      turnLastVoiceMs = performance.now();
      turnVoiceActiveFrames = Math.max(turnVoiceActiveFrames, 36);

      const combinedRaw = [state.committedSpeechPrefix, sessionFinal.trim(), sessionInterim.trim()]
        .filter(Boolean)
        .join(" ")
        .replace(/\s+/g, " ")
        .trim();

      const fixedText =
        state.selectedLang === "vi" ? applyPhoneticVietlishFix(combinedRaw) : combinedRaw;

      targetBox.value = fixedText;
      if (targetBox === el.answerTranscriptInput) {
        updateStarBadges(fixedText);
        detectVietnameseDialect(fixedText);
        saveCurrentQuestionDraft(fixedText);
      }
    };

    recognition.onerror = () => {};

    recognition.onend = () => {
      if (!state.userStoppedMic && state.isMicRecording) {
        const targetBox = state.activeMicTargetTextarea || el.answerTranscriptInput;
        if (targetBox) state.committedSpeechPrefix = targetBox.value.trim();
        try {
          recognition.start();
          return;
        } catch (_) {}
      }
    };
  }

  async function startHandsFreeOrManualMic(targetTextarea, retryBtnEl = null) {
    if (state.isAiSpeaking) stopAllAiSpeech();
    state.activeMicTargetTextarea = targetTextarea;
    state.activeMicRetryBtn = retryBtnEl;
    state.userStoppedMic = false;
    state.committedSpeechPrefix = targetTextarea ? targetTextarea.value.trim() : "";

    setMicActiveUI(targetTextarea, retryBtnEl);
    const streamOk = await startMicAudioCaptureAndWaveform();

    if (recognition) {
      recognition.lang =
        state.selectedLang === "en" ? "en-US" : state.selectedLang === "zh" ? "zh-CN" : "vi-VN";
      try {
        recognition.start();
      } catch (_) {}
    } else if (!streamOk) {
      stopMicRecording();
      if (targetTextarea) targetTextarea.focus();
      if (el.micLiveNotice) {
        el.micLiveNotice.textContent =
          "Vui lòng cấp quyền Micro cho trình duyệt hoặc nhập trực tiếp câu trả lời vào ô bên trên.";
      }
    }
  }

  function toggleMicForTextarea(targetTextarea, retryBtnEl = null) {
    if (state.isAiSpeaking) stopAllAiSpeech();
    if (state.isMicRecording) {
      stopMicRecording();
      return;
    }
    startHandsFreeOrManualMic(targetTextarea, retryBtnEl);
  }

  function stopMicRecording() {
    state.userStoppedMic = true;
    state.isMicRecording = false;
    if (freqAnimId) {
      cancelAnimationFrame(freqAnimId);
      freqAnimId = null;
    }
    if (recognition) {
      try {
        recognition.stop();
      } catch (_) {}
    }
    if (mediaRecorder && mediaRecorder.state !== "inactive") {
      try {
        mediaRecorder.ondataavailable = null;
        mediaRecorder.onstop = null;
        mediaRecorder.stop();
      } catch (_) {}
    }
    recordedChunks = [];
    turnVoiceActiveFrames = 0;
    if (el.btnMicRecord) el.btnMicRecord.classList.remove("recording");
    if (el.btnDoneAnsweringQuick) el.btnDoneAnsweringQuick.style.display = "none";
    if (el.micBtnLabel) {
      el.micBtnLabel.textContent =
        state.selectedLang === "en"
          ? "Click to Speak (Alt + M)"
          : state.selectedLang === "zh"
          ? "点击语音作答 (Alt + M)"
          : "Bấm để nói (Alt + M)";
    }
    if (state.activeMicRetryBtn) {
      state.activeMicRetryBtn.textContent = "Ghi âm giọng nói";
      state.activeMicRetryBtn.classList.remove("recording");
    }
  }

  // ==================== SMART QUESTION POOL (XOAY VÒNG ĐỀ KHÔNG TRÙNG LẶP) ====================
  const SEEN_QUESTIONS_STORAGE_KEY = "logimentor_seen_questions_v1";

  function readSeenQuestionsStore() {
    try {
      const raw = localStorage.getItem(SEEN_QUESTIONS_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && typeof parsed === "object") return parsed;
      }
    } catch (_) {}
    return {};
  }

  function writeSeenQuestionsStore(store) {
    try {
      localStorage.setItem(SEEN_QUESTIONS_STORAGE_KEY, JSON.stringify(store || {}));
    } catch (_) {}
  }

  function shuffleArrayCopy(arr) {
    const out = [...arr];
    for (let i = out.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      const tmp = out[i];
      out[i] = out[j];
      out[j] = tmp;
    }
    return out;
  }

  function buildRotatedSessionQuestions(track, targetCount = 3) {
    const rawPool = JSON.parse(JSON.stringify(track?.questions || []));
    const allPool = rawPool.filter(q => !q.isNegotiationScenario);
    if (allPool.length <= 1) return allPool.length ? allPool : rawPool;

    const trackKey = String(track?.id || "default");
    const store = readSeenQuestionsStore();
    const trackRecord = store[trackKey] && typeof store[trackKey] === "object"
      ? store[trackKey]
      : { seenIds: [], lastFirstId: "" };

    let seenSet = new Set(Array.isArray(trackRecord.seenIds) ? trackRecord.seenIds : []);
    const lastFirstId = String(trackRecord.lastFirstId || "");

    // Lấy điểm lịch sử từng câu của sinh viên để ưu tiên ôn câu còn yếu (< 75 điểm) khi quay vòng
    const bestScoreByQid = {};
    getSavedSessions()
      .filter(s => s.trackId === trackKey)
      .forEach(s => {
        const qEvals = s.reportJson?.question_evaluations || s.evaluation?.question_evaluations || [];
        qEvals.forEach(ev => {
          if (!ev?.question_id) return;
          const sc = Number(ev.score) || 0;
          if (bestScoreByQid[ev.question_id] === undefined || sc > bestScoreByQid[ev.question_id]) {
            bestScoreByQid[ev.question_id] = sc;
          }
        });
      });

    // Nếu đã làm hết 1 vòng ngân hàng câu hỏi của ngành -> tự động mở vòng mới
    let unseen = allPool.filter(q => !seenSet.has(q.question_id));
    if (unseen.length === 0) {
      seenSet = new Set();
      unseen = [...allPool];
    }

    // Ưu tiên Case Study mới của Giảng viên trong nhóm chưa làm, sau đó xáo trộn ngẫu nhiên
    const unseenCustom = shuffleArrayCopy(unseen.filter(q => q.isCustomTeacherCase));
    const unseenCore = shuffleArrayCopy(unseen.filter(q => !q.isCustomTeacherCase));
    const seenWeak = shuffleArrayCopy(
      allPool.filter(q => seenSet.has(q.question_id) && (bestScoreByQid[q.question_id] ?? 0) < 75)
    );
    const seenMastered = shuffleArrayCopy(
      allPool.filter(q => seenSet.has(q.question_id) && (bestScoreByQid[q.question_id] ?? 0) >= 75)
    );

    const orderedCandidates = [...unseenCustom, ...unseenCore, ...seenWeak, ...seenMastered];
    const desiredLen = Math.min(targetCount, allPool.length);
    const selected = orderedCandidates.slice(0, desiredLen);

    // Đảm bảo trong mỗi buổi luôn có ít nhất 1 câu Case Study nếu chuyên ngành có bảng số liệu
    const hasCaseInSelected = selected.some(q => Boolean(q.case_study_board));
    if (!hasCaseInSelected) {
      const candidateCase = orderedCandidates.slice(desiredLen).find(q => Boolean(q.case_study_board));
      if (candidateCase && selected.length > 0) {
        selected[selected.length - 1] = candidateCase;
      }
    }

    // Tránh lặp lại đúng câu mở màn của phiên liền trước nếu có từ 2 câu trở lên
    if (selected.length > 1 && lastFirstId && selected[0].question_id === lastFirstId) {
      const swapIdx = selected.findIndex((q, idx) => idx > 0 && q.question_id !== lastFirstId);
      if (swapIdx > 0) {
        const tmp = selected[0];
        selected[0] = selected[swapIdx];
        selected[swapIdx] = tmp;
      }
    }

    // Cập nhật bộ nhớ câu hỏi đã gặp cho lần đăng nhập tiếp theo
    selected.forEach(q => {
      if (q?.question_id) seenSet.add(q.question_id);
    });
    store[trackKey] = {
      seenIds: Array.from(seenSet).slice(-120),
      lastFirstId: selected[0]?.question_id || ""
    };
    writeSeenQuestionsStore(store);

    return selected;
  }

  // ==================== ACTIVE SESSION SNAPSHOT, RESUME & ROOM TOAST ====================
  const ACTIVE_SESSION_STORAGE_KEY = "logimentor_active_session_v1";
  const ACTIVE_SESSION_MAX_AGE_MS = 24 * 60 * 60 * 1000;
  let activeSessionSaveTimer = null;
  let roomToastHideTimer = null;

  function hideRoomLiveToast() {
    if (roomToastHideTimer) {
      clearTimeout(roomToastHideTimer);
      roomToastHideTimer = null;
    }
    if (el.roomLiveToast) {
      el.roomLiveToast.style.display = "none";
      el.roomLiveToast.innerHTML = "";
    }
  }

  function showRoomLiveToast(message, variant = "info", durationMs = 6000) {
    if (!el.roomLiveToast || !message) return;
    if (roomToastHideTimer) {
      clearTimeout(roomToastHideTimer);
      roomToastHideTimer = null;
    }
    const cleanMsg = String(message || "").replace(/^[✓⏳⚠️\s]+/u, "").trim();
    const leadIcon =
      variant === "success"
        ? ICONS.checkCircleSm
        : variant === "warn"
        ? ICONS.alertSm
        : ICONS.infoSm;
    el.roomLiveToast.className = `room-live-toast is-${variant}`;
    el.roomLiveToast.innerHTML = `
      <span class="room-toast-lead">${leadIcon}<span>${escapeHtml(cleanMsg)}</span></span>
      <button type="button" class="room-toast-close" aria-label="Đóng thông báo">✕</button>
    `;
    el.roomLiveToast.style.display = "flex";
    const closeBtn = el.roomLiveToast.querySelector(".room-toast-close");
    if (closeBtn) closeBtn.addEventListener("click", hideRoomLiveToast);
    if (durationMs > 0) {
      roomToastHideTimer = setTimeout(hideRoomLiveToast, durationMs);
    }
  }

  function sanitizeAnswerMapForSnapshot(mapObj) {
    const out = {};
    if (!mapObj || typeof mapObj !== "object") return out;
    Object.entries(mapObj).forEach(([k, val]) => {
      if (!val || typeof val !== "object") return;
      const clone = { ...val };
      if (typeof clone.audioUrl === "string" && clone.audioUrl.startsWith("blob:")) {
        clone.audioUrl = "";
      }
      if (typeof clone.audioDataUrl === "string" && clone.audioDataUrl.length > 75000) {
        clone.audioDataUrl = "";
      }
      out[k] = clone;
    });
    return out;
  }

  function saveActiveSessionSnapshot() {
    try {
      if (!Array.isArray(state.questionsPlan) || state.questionsPlan.length === 0) return;
      const snapshot = {
        savedAt: Date.now(),
        activeSessionId: state.activeSessionId,
        selectedTrackId: state.selectedTrackId,
        selectedLevel: state.selectedLevel,
        selectedLang: state.selectedLang,
        startMode: state.startMode,
        practiceMode: state.practiceMode || "practice",
        studioVoice: state.studioVoice || "auto",
        detectedRegion: state.detectedRegion || "north",
        questionsPlan: state.questionsPlan,
        currentQIndex: state.currentQIndex,
        elapsedSec: state.elapsedSec || 0,
        hasAskedFollowUpByQ: state.hasAskedFollowUpByQ || {},
        lastFollowupQuestionByQ: state.lastFollowupQuestionByQ || {},
        primaryDraftByQ: sanitizeAnswerMapForSnapshot(state.primaryDraftByQ),
        qaAnswersByQ: sanitizeAnswerMapForSnapshot(state.qaAnswersByQ),
        proctoringLogs: state.proctoringLogs || {
          tabSwitchCount: 0,
          fullscreenExitCount: 0,
          pasteDetected: false
        },
        personalizedCvSummary: state.personalizedCvSummary || "",
        currentDraftInput: el.answerTranscriptInput ? el.answerTranscriptInput.value : "",
        scratchpadText: el.scratchpadTextarea ? el.scratchpadTextarea.value : ""
      };
      localStorage.setItem(ACTIVE_SESSION_STORAGE_KEY, JSON.stringify(snapshot));
    } catch (_) {}
  }

  function scheduleActiveSessionSave() {
    if (activeSessionSaveTimer) clearTimeout(activeSessionSaveTimer);
    activeSessionSaveTimer = setTimeout(() => {
      activeSessionSaveTimer = null;
      if (state.currentView === "interview" && state.questionsPlan.length > 0) {
        saveActiveSessionSnapshot();
      }
    }, 380);
  }

  function readActiveSessionSnapshot() {
    try {
      const raw = localStorage.getItem(ACTIVE_SESSION_STORAGE_KEY);
      if (!raw) return null;
      const parsed = JSON.parse(raw);
      if (!parsed || !Array.isArray(parsed.questionsPlan) || parsed.questionsPlan.length === 0) {
        return null;
      }
      if (Date.now() - Number(parsed.savedAt || 0) > ACTIVE_SESSION_MAX_AGE_MS) {
        localStorage.removeItem(ACTIVE_SESSION_STORAGE_KEY);
        return null;
      }
      return parsed;
    } catch (_) {
      return null;
    }
  }

  function clearActiveSessionSnapshot() {
    if (activeSessionSaveTimer) {
      clearTimeout(activeSessionSaveTimer);
      activeSessionSaveTimer = null;
    }
    try {
      localStorage.removeItem(ACTIVE_SESSION_STORAGE_KEY);
    } catch (_) {}
  }

  function renderResumeSessionBanners() {
    const snap = readActiveSessionSnapshot();
    const targets = [el.heroResumeBanner, el.qsResumeBanner].filter(Boolean);
    if (!targets.length) return;

    if (!snap) {
      targets.forEach(node => {
        node.style.display = "none";
        node.innerHTML = "";
      });
      return;
    }

    const track = DATA.tracks.find(t => t.id === snap.selectedTrackId) || DATA.tracks[0];
    const totalQ = snap.questionsPlan.length;
    const answeredCount = Object.keys(snap.qaAnswersByQ || {}).filter(k =>
      Boolean(snap.qaAnswersByQ[k]?.userAnswer)
    ).length;
    const currentNum = Math.min(totalQ, Math.max(1, Number(snap.currentQIndex || 0) + 1));
    const minsAgo = Math.max(1, Math.round((Date.now() - Number(snap.savedAt || Date.now())) / 60000));
    const timeLabel = minsAgo < 60 ? `${minsAgo} phút trước` : `${Math.round(minsAgo / 60)} giờ trước`;

    targets.forEach(node => {
      node.style.display = "flex";
      node.innerHTML = `
        <div class="resume-banner-info">
          <div class="resume-banner-title">
            <span class="resume-banner-dot"></span>
            <span>Buổi phỏng vấn đang tạm dừng (${escapeHtml(track.shortTitle || track.name)} · ${escapeHtml(snap.selectedLevel || "Junior")})</span>
          </div>
          <div class="resume-banner-sub">
            Đã hoàn thành <strong>${answeredCount}/${totalQ}</strong> câu · Đang ở <strong>Câu ${currentNum}</strong> · Tự lưu ${timeLabel}
          </div>
        </div>
        <div class="resume-banner-actions">
          <button type="button" class="btn-resume-continue" data-action="resume-session">
            ▶ Tiếp tục phỏng vấn
          </button>
          <button type="button" class="btn-resume-discard" data-action="discard-session" title="Xóa phiên đang dở để bắt đầu mới">
            ✕ Bỏ qua
          </button>
        </div>
      `;
      const btnCont = node.querySelector('[data-action="resume-session"]');
      const btnDisc = node.querySelector('[data-action="discard-session"]');
      if (btnCont) {
        btnCont.addEventListener("click", () => {
          unlockAudioPlayback();
          resumeSavedPracticeSession({ silentSpeech: false });
        });
      }
      if (btnDisc) {
        btnDisc.addEventListener("click", () => {
          clearActiveSessionSnapshot();
          if (state.currentView !== "interview") {
            state.questionsPlan = [];
          }
          renderResumeSessionBanners();
        });
      }
    });
  }

  function applyRoomHeaderMeta() {
    const track = getActiveTrack();
    const mentor = getActiveMentor();
    const isEn = state.selectedLang === "en";
    const isZh = state.selectedLang === "zh";

    if (el.roomTrackBadge) {
      el.roomTrackBadge.textContent = isEn
        ? track.shortTitleEn || track.nameEn
        : isZh
        ? track.shortTitleZh || track.nameZh || track.shortTitle
        : track.shortTitle;
    }
    if (el.roomLevelBadge) el.roomLevelBadge.textContent = state.selectedLevel;
    if (el.mentorNameLabel) {
      el.mentorNameLabel.textContent = isEn
        ? mentor.nameEn || mentor.name
        : isZh
        ? mentor.nameZh || mentor.name
        : mentor.name;
    }
    if (el.mentorRoleChip) {
      el.mentorRoleChip.textContent = isEn
        ? mentor.badgeEn || mentor.badge
        : isZh
        ? mentor.badgeZh || mentor.badge
        : mentor.badge;
    }
    if (el.answerTranscriptInput) {
      el.answerTranscriptInput.placeholder = isEn
        ? "Click the Mic to speak in English, or type your structured STAR answer here..."
        : isZh
        ? "点击麦克风用中文普通话作答，或在此输入您的 STAR 结构化回答..."
        : "Bấm nút Mic để trả lời bằng giọng nói hoặc gõ trực tiếp câu trả lời của bạn tại đây...";
    }
    updateDialectBadgeUI();
    renderVietlishQuickChips(track);
  }

  function resumeSavedPracticeSession(options = {}) {
    const snap = readActiveSessionSnapshot();
    if (!snap) return false;

    state.activeSessionId = snap.activeSessionId || `sess-resumed-${Date.now().toString().slice(-6)}`;
    state.selectedTrackId = snap.selectedTrackId || DATA.tracks[0].id;
    state.selectedLevel = snap.selectedLevel || "Junior";
    state.selectedLang = snap.selectedLang || "vi";
    state.startMode = snap.startMode || "full";
    state.practiceMode = snap.practiceMode || "practice";
    state.studioVoice = snap.studioVoice || state.studioVoice || "auto";
    state.detectedRegion = snap.detectedRegion || "north";
    state.questionsPlan = snap.questionsPlan;
    state.currentQIndex = Math.min(
      snap.questionsPlan.length - 1,
      Math.max(0, Number(snap.currentQIndex) || 0)
    );
    state.hasAskedFollowUpByQ = snap.hasAskedFollowUpByQ || {};
    state.lastFollowupQuestionByQ = snap.lastFollowupQuestionByQ || {};
    state.primaryDraftByQ = snap.primaryDraftByQ || {};
    state.qaAnswersByQ = snap.qaAnswersByQ || {};
    state.proctoringLogs = snap.proctoringLogs || {
      tabSwitchCount: 0,
      fullscreenExitCount: 0,
      pasteDetected: false
    };
    state.personalizedCvSummary = snap.personalizedCvSummary || "";

    if (el.quickStartModal) el.quickStartModal.classList.remove("open");
    if (typeof window.__applyPracticeModeUI === "function") {
      window.__applyPracticeModeUI(state.practiceMode);
    }
    syncLanguageSelectionUI(state.selectedLang);
    applyRoomHeaderMeta();
    if (el.scratchpadTextarea) {
      el.scratchpadTextarea.value = snap.scratchpadText || "";
    }
    resetMiniCalculator();

    switchView("interview", "/interview");
    startElapsedTimer(Number(snap.elapsedSec) || 0);
    loadQuestionIntoRoom(state.currentQIndex, true, "", "", {
      restoredSession: true,
      silentSpeech: Boolean(options.silentSpeech),
      restoredDraftInput: snap.currentDraftInput || ""
    });

    const qNum = state.currentQIndex + 1;
    showRoomLiveToast(
      state.selectedLang === "en"
        ? `✓ Session restored at Question ${qNum}. Your previous answers and draft are preserved.`
        : state.selectedLang === "zh"
        ? `✓ 已恢复至第 ${qNum} 题，您之前的回答与草稿均已保留。`
        : `✓ Đã khôi phục buổi phỏng vấn tại Câu ${qNum} — câu trả lời và bản nháp của bạn được giữ nguyên.`,
      "success",
      6500
    );
    return true;
  }

  // ==================== INTERVIEW ROOM EXECUTION ====================
  function startNewPracticeSession() {
    const track = getActiveTrack();
    const mentor = getActiveMentor();
    const isEn = state.selectedLang === "en";
    const isZh = state.selectedLang === "zh";

    state.activeSessionId = `sess-${track.id}-${Date.now().toString().slice(-6)}`;
    if (state.startMode === "negotiation") {
      const salesTrack = DATA.tracks.find(t => t.id === "sales_logistics") || track;
      const negPool = JSON.parse(
        JSON.stringify((salesTrack.questions || []).filter(q => q.isNegotiationScenario))
      );
      state.questionsPlan = negPool.length > 0 ? negPool : buildRotatedSessionQuestions(track, 3);
      state.currentQIndex = 0;
    } else {
      const baseRotated = buildRotatedSessionQuestions(track, 3);
      if (state.personalizedCvQuestion) {
        const cvQ = JSON.parse(JSON.stringify(state.personalizedCvQuestion));
        const remaining = baseRotated.slice(0, 2);
        const hasCase = remaining.some(q => Boolean(q.case_study_board));
        if (!hasCase) {
          const caseCandidate = baseRotated.find(q => Boolean(q.case_study_board));
          if (caseCandidate && remaining.length > 0) {
            remaining[remaining.length - 1] = caseCandidate;
          }
        }
        state.questionsPlan = [cvQ, ...remaining];
        state.currentQIndex = state.startMode === "case_first"
          ? Math.max(0, state.questionsPlan.findIndex(q => Boolean(q.case_study_board)))
          : 0;
      } else {
        state.questionsPlan = baseRotated;
        const caseIdx = state.questionsPlan.findIndex(q => Boolean(q.case_study_board));
        state.currentQIndex = state.startMode === "case_first" && caseIdx !== -1 ? caseIdx : 0;
      }
    }

    state.hasAskedFollowUpByQ = {};
    state.lastFollowupQuestionByQ = {};
    state.primaryDraftByQ = {};
    state.qaAnswersByQ = {};
    state.proctoringLogs = { tabSwitchCount: 0, fullscreenExitCount: 0, pasteDetected: false };
    state.elapsedSec = 0;
    hideRoomLiveToast();

    if (el.quickStartModal) el.quickStartModal.classList.remove("open");
    applyRoomHeaderMeta();
    if (el.scratchpadTextarea) el.scratchpadTextarea.value = "";
    resetMiniCalculator();

    switchView("interview", "/interview");
    startElapsedTimer(0);
    loadQuestionIntoRoom(state.currentQIndex, true);
    saveActiveSessionSnapshot();
    renderResumeSessionBanners();
  }

  function startElapsedTimer(initialSec = 0) {
    stopElapsedTimer();
    state.elapsedSec = Math.max(0, Math.floor(Number(initialSec) || 0));
    const renderTime = () => {
      if (!el.roomElapsedTimer) return;
      const mm = String(Math.floor(state.elapsedSec / 60)).padStart(2, "0");
      const ss = String(state.elapsedSec % 60).padStart(2, "0");
      el.roomElapsedTimer.textContent = `${mm}:${ss}`;
    };
    renderTime();
    state.elapsedInterval = setInterval(() => {
      state.elapsedSec++;
      renderTime();
    }, 1000);
  }

  function stopElapsedTimer() {
    if (state.elapsedInterval) {
      clearInterval(state.elapsedInterval);
      state.elapsedInterval = null;
    }
  }

  function renderQuestionStepperPills() {
    if (!el.questionStepperPills) return;
    const isEn = state.selectedLang === "en";
    const isZh = state.selectedLang === "zh";
    const totalCount = state.questionsPlan.length || 1;
    const doneCount = state.questionsPlan.filter((_, idx) => Boolean(state.qaAnswersByQ[idx])).length;
    const pct = Math.min(100, Math.round((doneCount / totalCount) * 100));

    if (el.roomProgressText) {
      el.roomProgressText.textContent = isEn
        ? `${doneCount}/${totalCount} questions completed`
        : isZh
        ? `已完成 ${doneCount}/${totalCount} 题`
        : `${doneCount}/${totalCount} câu đã hoàn thành`;
    }
    if (el.roomProgressFill) {
      el.roomProgressFill.style.width = `${pct}%`;
    }

    el.questionStepperPills.innerHTML = state.questionsPlan
      .map((q, idx) => {
        const isDone = Boolean(state.qaAnswersByQ[idx]);
        const isActive = idx === state.currentQIndex;
        const baseQ = isEn ? `Q${idx + 1}` : isZh ? `第 ${idx + 1} 题` : `Câu ${idx + 1}`;
        const label = q.isNegotiationScenario
          ? isEn
            ? `Deal ${idx + 1} · Negotiation`
            : isZh
            ? `议价 ${idx + 1}`
            : `Tình huống ${idx + 1} · Đàm phán`
          : q.isCvPersonalized
          ? isEn
            ? `${baseQ} · From CV`
            : isZh
            ? `${baseQ} · 简历定制`
            : `${baseQ} · Hỏi từ CV`
          : q.case_study_board
          ? `${baseQ} · Case Study`
          : baseQ;
        return `<button type="button" class="q-step-pill ${isActive ? "active" : ""} ${
          isDone && !isActive ? "done" : ""
        }" data-step-q="${idx}">${isDone ? "✓ " : ""}${label}</button>`;
      })
      .join("");

    el.questionStepperPills.querySelectorAll(".q-step-pill").forEach(btn => {
      btn.addEventListener("click", () => {
        if (state.isAnalyzing) return;
        const targetIdx = parseInt(btn.getAttribute("data-step-q"), 10);
        if (!Number.isNaN(targetIdx) && targetIdx !== state.currentQIndex) {
          stopMicRecording();
          state.currentQIndex = targetIdx;
          loadQuestionIntoRoom(targetIdx, false);
        }
      });
    });
  }

  function renderVietlishQuickChips(track) {
    if (!el.vietlishQuickChips) return;
    const terms = track.vietlishTerms || ["FEFO", "WMS", "Bill of Lading", "SLA", "KPI"];
    el.vietlishQuickChips.innerHTML = terms
      .map(
        t =>
          `<button type="button" class="vietlish-chip" data-term="${escapeHtml(t)}">+ ${escapeHtml(
            t
          )}</button>`
      )
      .join("");

    el.vietlishQuickChips.querySelectorAll(".vietlish-chip").forEach(chip => {
      chip.addEventListener("click", () => {
        insertTextAtCursor(el.answerTranscriptInput, chip.getAttribute("data-term") || "");
      });
    });
  }

  function insertTextAtCursor(textarea, textToInsert) {
    if (!textarea || !textToInsert) return;
    const start = textarea.selectionStart ?? textarea.value.length;
    const end = textarea.selectionEnd ?? textarea.value.length;
    const before = textarea.value.slice(0, start);
    const after = textarea.value.slice(end);
    const needSpaceBefore = before.length > 0 && !/\s$/.test(before);
    const needSpaceAfter = after.length > 0 && !/^\s/.test(after);
    const inserted = `${needSpaceBefore ? " " : ""}${textToInsert}${needSpaceAfter ? " " : ""}`;
    textarea.value = before + inserted + after;
    const newPos = start + inserted.length;
    textarea.focus();
    textarea.setSelectionRange(newPos, newPos);
    if (textarea === el.answerTranscriptInput) {
      updateStarBadges(textarea.value);
      saveCurrentQuestionDraft(textarea.value);
    }
  }

  function getDraftStorageKey(qIdx = state.currentQIndex) {
    const q = state.questionsPlan?.[qIdx];
    const qId = q?.question_id || `idx_${qIdx}`;
    return `logimentor_draft_${state.selectedTrackId || "tms"}_${qId}`;
  }

  function saveCurrentQuestionDraft(rawVal) {
    try {
      const key = getDraftStorageKey(state.currentQIndex);
      const trimmed = String(rawVal || "");
      const badge = document.getElementById("draftAutosaveStatus");
      if (trimmed.trim().length > 0) {
        sessionStorage.setItem(key, trimmed);
        if (badge) badge.style.display = "inline-flex";
      } else {
        sessionStorage.removeItem(key);
        if (badge) badge.style.display = "none";
      }
      scheduleActiveSessionSave();
    } catch (_) {}
  }

  function readQuestionDraft(qIdx) {
    try {
      return sessionStorage.getItem(getDraftStorageKey(qIdx)) || "";
    } catch (_) {
      return "";
    }
  }

  function clearQuestionDraft(qIdx) {
    try {
      sessionStorage.removeItem(getDraftStorageKey(qIdx));
      const badge = document.getElementById("draftAutosaveStatus");
      if (badge) badge.style.display = "none";
    } catch (_) {}
  }

  let caseStudyPlaceholderNode = null;

  function toggleCaseStudyLightbox(forceState) {
    if (!el.caseStudyAside) return;
    const nextOpen =
      typeof forceState === "boolean"
        ? forceState
        : !el.caseStudyAside.classList.contains("case-lightbox-open");

    if (nextOpen) {
      if (el.caseStudyAside.parentNode && el.caseStudyAside.parentNode !== document.body) {
        if (!caseStudyPlaceholderNode) {
          caseStudyPlaceholderNode = document.createComment("case-study-aside-placeholder");
        }
        el.caseStudyAside.parentNode.insertBefore(caseStudyPlaceholderNode, el.caseStudyAside);
        document.body.appendChild(el.caseStudyAside);
      }
    } else if (caseStudyPlaceholderNode && caseStudyPlaceholderNode.parentNode) {
      caseStudyPlaceholderNode.parentNode.insertBefore(el.caseStudyAside, caseStudyPlaceholderNode);
      caseStudyPlaceholderNode.parentNode.removeChild(caseStudyPlaceholderNode);
      caseStudyPlaceholderNode = null;
    }

    el.caseStudyAside.classList.toggle("case-lightbox-open", nextOpen);
    document.body.classList.toggle("case-lightbox-active", nextOpen);
    const btn = document.getElementById("btnToggleCaseLightbox");
    if (btn) {
      btn.innerHTML = nextOpen
        ? `${ICONS.minimizeSm} <span>Thu nhỏ</span>`
        : `${ICONS.maximizeSm} <span>Phóng to</span>`;
    }
  }

  function updateStarBadges(text) {
    const clean = text || "";
    const hasS =
      /(tình huống|bối cảnh|khi|lúc đó|hiện tại|tại kho|tại bưu cục|ca điều phối|situation|when|during)/i.test(
        clean
      );
    const hasT =
      /(mục tiêu|nhiệm vụ|yêu cầu|đảm bảo|cần phải|định mức|task|goal|target|ensure)/i.test(clean);
    const hasA =
      /(bước 1|bước 2|trước tiên|đầu tiên|tiếp theo|thực hiện|khóa|điều xe|tính toán|tu chỉnh|action|first|second)/i.test(
        clean
      );
    const hasR =
      /\d+\s*(%|đ|đồng|triệu|usd|\$|thùng|cuộn|máy|đơn|kg|cbm|ngày)/i.test(clean) ||
      /(kết quả|tiết kiệm|giảm|đạt được|result|saved|reduced)/i.test(clean);

    if (el.starBadgeS) el.starBadgeS.classList.toggle("lit", hasS);
    if (el.starBadgeT) el.starBadgeT.classList.toggle("lit", hasT);
    if (el.starBadgeA) el.starBadgeA.classList.toggle("lit", hasA);
    if (el.starBadgeR) el.starBadgeR.classList.toggle("lit", hasR);
  }

  // ==================== INTERACTIVE LOGISTICS TERM GLOSSARY ====================
  const LOGISTICS_TERM_GLOSSARY = [
    { label: "CIF", pattern: /\bCIF\b/i, vi: "Giá hàng + Bảo hiểm + Cước tàu đến cảng đích (người bán chịu rủi ro đến khi hàng qua lan can tàu ở cảng đi).", en: "Cost, Insurance and Freight" },
    { label: "FOB", pattern: /\bFOB\b/i, vi: "Giao hàng lên tàu tại cảng đi (người mua tự thuê tàu và chịu chi phí, rủi ro từ khi hàng lên tàu).", en: "Free On Board" },
    { label: "FCA", pattern: /\bFCA\b/i, vi: "Giao hàng cho người chuyên chở tại địa điểm thỏa thuận (phù hợp hàng container giao bãi CY).", en: "Free Carrier" },
    { label: "Local Charges", pattern: /local\s*charges?/i, vi: "Phụ phí địa phương tại cảng đi/đến (như THC, CIC, phí chứng từ, vệ sinh cont…).", en: "Origin/destination port & handling surcharges" },
    { label: "THC", pattern: /\bTHC\b/i, vi: "Phụ phí xếp dỡ container tại cảng biển.", en: "Terminal Handling Charge" },
    { label: "CIC", pattern: /\bCIC\b/i, vi: "Phụ phí mất cân bằng vỏ container.", en: "Container Imbalance Charge" },
    { label: "O/F", pattern: /\bO\/F\b|ocean\s*freight/i, vi: "Cước vận tải đường biển chính.", en: "Ocean Freight" },
    { label: "B/L", pattern: /\bB\/L\b|bill\s+of\s+lading/i, vi: "Vận đơn đường biển — chứng từ xác nhận nhận hàng và quyền sở hữu lô hàng.", en: "Bill of Lading" },
    { label: "MAWB", pattern: /\bMAWB\b/i, vi: "Vận đơn hàng không chủ do hãng bay phát hành cho đại lý giao nhận.", en: "Master Air Waybill" },
    { label: "HAWB", pattern: /\bHAWB\b/i, vi: "Vận đơn hàng không thứ cấp do Forwarder phát hành cho khách hàng.", en: "House Air Waybill" },
    { label: "C/O Form E", pattern: /c\/o\s*form\s*e|\bform\s*e\b/i, vi: "Giấy chứng nhận xuất xứ ưu đãi thuế cho hàng hóa từ Trung Quốc – ASEAN.", en: "Certificate of Origin (ACFTA)" },
    { label: "Invoice", pattern: /\binvoice\b/i, vi: "Hóa đơn thương mại ghi giá trị, số lượng, điều kiện giao hàng để tính thuế hải quan.", en: "Commercial Invoice" },
    { label: "Packing List", pattern: /packing\s*list|\bP\/L\b/i, vi: "Phiếu đóng gói chi tiết số kiện, trọng lượng tịnh/tổng (N.W./G.W.), số khối (CBM).", en: "Detailed cargo packing list" },
    { label: "HS Code", pattern: /\bHS\s*Code\b|\bHS\b/i, vi: "Mã số phân loại hàng hóa xuất nhập khẩu để xác định thuế suất và chính sách quản lý.", en: "Harmonized System Code" },
    { label: "Booking", pattern: /\bbooking\b/i, vi: "Phiếu đặt chỗ trên tàu/máy bay với hãng vận chuyển, có ghi giờ cắt máng (Cut-off).", en: "Carrier space reservation" },
    { label: "Cut-off", pattern: /cut[-\s]?off/i, vi: "Hạn chót hạ container hoặc nộp chứng từ trước khi tàu/máy bay khởi hành.", en: "Final deadline for cargo/docs" },
    { label: "SCSC", pattern: /\bSCSC\b/i, vi: "Kho hàng không Tân Sơn Nhất (SCSC) — nơi tiếp nhận, cân đo và soi chiếu hàng xuất nhập khẩu.", en: "Saigon Cargo Service Corporation" },
    { label: "TCS", pattern: /\bTCS\b/i, vi: "Công ty Dịch vụ Hàng hóa Tân Sơn Nhất (kho hàng không nội địa & quốc tế).", en: "Tan Son Nhat Cargo Services" },
    { label: "Shipper", pattern: /\bshipper\b/i, vi: "Người gửi hàng / bên xuất khẩu.", en: "Exporter / Sender" },
    { label: "Consignee", pattern: /\bconsignee\b/i, vi: "Người nhận hàng / bên nhập khẩu.", en: "Importer / Receiver" },
    { label: "LCL", pattern: /\bLCL\b/i, vi: "Hàng lẻ đóng ghép chung container với nhiều chủ hàng khác.", en: "Less than Container Load" },
    { label: "FCL", pattern: /\bFCL\b/i, vi: "Hàng nguyên container (thuê trọn 20GP, 40GP, 40HC…).", en: "Full Container Load" },
    { label: "CY", pattern: /\bCY\b/i, vi: "Bãi tập kết và giao nhận container nguyên tại cảng.", en: "Container Yard" },
    { label: "CFS", pattern: /\bCFS\b/i, vi: "Kho gom hàng lẻ (đóng/rút hàng LCL).", en: "Container Freight Station" },
    { label: "DEM/DET", pattern: /\bDEM\b|\bDET\b|demurrage|detention/i, vi: "Phí lưu bãi cảng (DEM) và phí lưu vỏ container ngoài bãi (DET) khi quá hạn miễn phí.", en: "Demurrage & Detention charges" },
    { label: "Time Window", pattern: /time\s*window/i, vi: "Khung giờ khách hàng yêu cầu xe phải có mặt giao/nhận hàng.", en: "Committed delivery time slot" },
    { label: "Empty Miles", pattern: /empty\s*miles/i, vi: "Quãng đường xe tải phải chạy rỗng không chở hàng, gây tốn nhiên liệu.", en: "Deadhead / empty return distance" },
    { label: "Sub-contractors", pattern: /sub[-\s]?contractor/i, vi: "Nhà xe phụ / đơn vị vận tải thuê ngoài hỗ trợ mùa cao điểm.", en: "Outsourced transport partners" },
    { label: "KPI", pattern: /\bKPI\b/i, vi: "Chỉ số đo lường hiệu suất công việc (ví dụ: tỷ lệ đúng giờ, tỷ lệ lỗi).", en: "Key Performance Indicator" },
    { label: "SKU", pattern: /\bSKU\b/i, vi: "Mã định danh duy nhất cho từng sản phẩm/phân loại hàng trong kho.", en: "Stock Keeping Unit" },
    { label: "Picker", pattern: /\bpicker\b/i, vi: "Nhân viên soạn/lấy hàng theo đơn trong kho.", en: "Order picking operator" },
    { label: "WMS", pattern: /\bWMS\b/i, vi: "Hệ thống phần mềm quản lý tồn kho, vị trí kệ và xuất nhập kho.", en: "Warehouse Management System" },
    { label: "TMS", pattern: /\bTMS\b/i, vi: "Hệ thống phần mềm quản lý điều phối đội xe và tuyến giao hàng.", en: "Transportation Management System" },
    { label: "Slotting", pattern: /\bslotting\b/i, vi: "Quy hoạch vị trí đặt hàng trên kệ để giảm quãng đường di chuyển khi lấy hàng.", en: "Warehouse bin/slot optimization" },
    { label: "ABC Analysis", pattern: /phân tích ABC|\bABC\b/i, vi: "Phân loại hàng theo mức độ giá trị/tần suất xuất: A (chủ lực), B (trung bình), C (ít).", en: "Inventory classification by value/velocity" },
    { label: "Cycle Count", pattern: /cycle\s*count/i, vi: "Kiểm kê cuốn chiếu từng nhóm hàng mỗi ngày mà không cần đóng cửa toàn kho.", en: "Continuous partial stock counting" },
    { label: "IRA", pattern: /\bIRA\b/i, vi: "Độ chính xác tồn kho — mức độ khớp giữa số liệu hệ thống và hàng thực tế trên kệ.", en: "Inventory Record Accuracy" },
    { label: "COD", pattern: /\bCOD\b/i, vi: "Dịch vụ giao hàng thu tiền mặt hộ người bán.", en: "Cash On Delivery" },
    { label: "Cost per Drop", pattern: /cost\s*per\s*(?:successful\s*)?drop/i, vi: "Chi phí bình quân để giao thành công 1 đơn hàng.", en: "Average cost per successful delivery" },
    { label: "FADR", pattern: /\bFADR\b/i, vi: "Tỷ lệ giao hàng thành công ngay trong lần giao đầu tiên.", en: "First Attempt Delivery Rate" },
    { label: "OTIF", pattern: /\bOTIF\b/i, vi: "Tỷ lệ đơn hàng giao đúng giờ và đủ số lượng cam kết.", en: "On-Time In-Full" },
    { label: "SLA", pattern: /\bSLA\b/i, vi: "Cam kết mức chất lượng dịch vụ giữa doanh nghiệp và khách hàng.", en: "Service Level Agreement" },
    { label: "Lead Time", pattern: /lead\s*time/i, vi: "Tổng thời gian từ khi đặt hàng/nhận yêu cầu đến khi hàng sẵn sàng giao.", en: "End-to-end fulfillment duration" },
    { label: "Safety Stock", pattern: /safety\s*stock/i, vi: "Lượng tồn kho an toàn dự phòng để tránh đứt hàng khi nhu cầu tăng đột biến.", en: "Buffer inventory" },
    { label: "Incoterms", pattern: /\bincoterms?\b/i, vi: "Bộ quy tắc thương mại quốc tế quy định phân chia chi phí & rủi ro giữa người mua – bán.", en: "International Commercial Terms" },
    { label: "Chargeable Weight", pattern: /chargeable\s*weight|\bCW\b/i, vi: "Trọng lượng tính cước hàng không (lấy số lớn hơn giữa trọng lượng thực và quy đổi thể tích).", en: "Billable weight (max of Gross vs Vol.)" },
    { label: "Volumetric Weight", pattern: /volumetric|DIM\s*factor/i, vi: "Trọng lượng quy đổi từ thể tích kiện hàng (hàng không thường chia 6,000).", en: "Dimensional weight" },
    { label: "ETD / ETA", pattern: /\bETD\b|\bETA\b/i, vi: "Giờ tàu/máy bay dự kiến khởi hành (ETD) và dự kiến đến nơi (ETA).", en: "Estimated Time of Departure / Arrival" },
    { label: "STAR", pattern: /\bSTAR\b/i, vi: "Cấu trúc trả lời phỏng vấn: Tình huống (S) – Nhiệm vụ (T) – Hành động (A) – Kết quả (R).", en: "Situation, Task, Action, Result" }
  ];

  let activeGlossaryQuestion = null;
  let activeGlossaryTermLabel = "";
  let isTermGlossHidden = false;

  function extractLogisticsTermsFromQuestion(q) {
    if (!q) return [];
    const parts = [
      q.question_text || "",
      q.question_text_en || "",
      q.title || ""
    ];
    const board = q.case_study_board;
    if (board) {
      parts.push(board.title || "", board.subtitle || "");
      if (Array.isArray(board.columns)) parts.push(board.columns.join(" "));
      if (Array.isArray(board.rows)) {
        board.rows.forEach(r => { if (Array.isArray(r)) parts.push(r.join(" ")); });
      }
      if (Array.isArray(board.documents)) {
        board.documents.forEach(d => {
          parts.push(d.title || "", d.tabLabel || "", d.subtitle || "");
          if (Array.isArray(d.fields)) {
            d.fields.forEach(f => parts.push(`${f.label || ""} ${f.value || ""}`));
          }
        });
      }
    }
    const haystack = parts.join(" ");
    const matched = [];
    for (const entry of LOGISTICS_TERM_GLOSSARY) {
      if (entry.pattern.test(haystack)) {
        matched.push(entry);
        if (matched.length >= 10) break;
      }
    }
    return matched;
  }

  function renderTermGlossaryBar(q) {
    const bar = document.getElementById("termGlossaryBar");
    const titleEl = document.getElementById("termGlossaryTitle");
    const badgeEl = document.getElementById("termGlossaryBadge");
    const toggleBtn = document.getElementById("btnToggleTermGloss");
    const chipsRow = document.getElementById("termGlossaryChips");
    const defBox = document.getElementById("termGlossaryDef");
    if (!bar || !chipsRow || !defBox) return;

    activeGlossaryQuestion = q || activeGlossaryQuestion;
    const targetQ = q || activeGlossaryQuestion;
    const isEn = state.selectedLang === "en";
    const isZh = state.selectedLang === "zh";
    const terms = extractLogisticsTermsFromQuestion(targetQ);

    if (!terms.length) {
      bar.style.display = "none";
      return;
    }
    bar.style.display = "flex";

    if (titleEl) {
      titleEl.textContent = isEn
        ? "Key Logistics Terms"
        : isZh
        ? "核心物流专业术语"
        : "Thuật ngữ chuyên ngành trong câu hỏi";
    }
    if (badgeEl) {
      if (isTermGlossHidden) {
        badgeEl.textContent = isEn
          ? "Hidden — test your recall"
          : isZh
          ? "已隐藏释义"
          : "Đang ẩn nghĩa VN — tự luyện phản xạ";
        badgeEl.classList.add("is-hidden-mode");
      } else {
        badgeEl.textContent = isEn
          ? "Tap to view meaning"
          : isZh
          ? "点击查看释义"
          : "Chạm từ để xem nghĩa";
        badgeEl.classList.remove("is-hidden-mode");
      }
    }
    if (toggleBtn) {
      toggleBtn.classList.toggle("is-hidden", isTermGlossHidden);
      toggleBtn.setAttribute("aria-pressed", isTermGlossHidden ? "true" : "false");
      toggleBtn.textContent = isTermGlossHidden
        ? isEn
          ? "Show VN hints"
          : isZh
          ? "显示释义"
          : "Hiện nghĩa VN"
        : isEn
        ? "Hide VN hints"
        : isZh
        ? "隐藏释义"
        : "Ẩn nghĩa VN";
      if (!toggleBtn.dataset.bound) {
        toggleBtn.dataset.bound = "1";
        toggleBtn.addEventListener("click", () => {
          isTermGlossHidden = !isTermGlossHidden;
          if (isTermGlossHidden) activeGlossaryTermLabel = "";
          renderTermGlossaryBar(activeGlossaryQuestion);
        });
      }
    }

    chipsRow.innerHTML = "";
    let activeEntry = null;
    terms.forEach(entry => {
      const btn = document.createElement("button");
      btn.type = "button";
      const isActive = !isTermGlossHidden && activeGlossaryTermLabel === entry.label;
      if (isActive) activeEntry = entry;
      btn.className = `term-chip-btn${isActive ? " active" : ""}${isTermGlossHidden ? " is-locked" : ""}`;
      btn.textContent = isTermGlossHidden ? `${entry.label}` : entry.label;
      btn.title = isTermGlossHidden
        ? "Đang ẩn nghĩa tiếng Việt — bấm để mở gợi ý"
        : `Xem giải nghĩa của ${entry.label}`;
      btn.addEventListener("click", () => {
        if (isTermGlossHidden) {
          isTermGlossHidden = false;
          activeGlossaryTermLabel = entry.label;
        } else {
          activeGlossaryTermLabel = activeGlossaryTermLabel === entry.label ? "" : entry.label;
        }
        renderTermGlossaryBar(activeGlossaryQuestion);
      });
      chipsRow.appendChild(btn);
    });

    if (activeEntry && !isTermGlossHidden) {
      defBox.style.display = "block";
      defBox.innerHTML = `<strong>${escapeHtml(activeEntry.label)}:</strong> ${escapeHtml(activeEntry.vi)}<span class="term-def-sub">${escapeHtml(activeEntry.en)}</span>`;
    } else {
      defBox.style.display = "none";
      defBox.innerHTML = "";
    }
  }

  window.__syncTermGlossaryMode = function (mode) {
    isTermGlossHidden = mode === "exam";
    activeGlossaryTermLabel = "";
    if (activeGlossaryQuestion) {
      renderTermGlossaryBar(activeGlossaryQuestion);
    }
  };

  function loadQuestionIntoRoom(qIdx, isInitialGreeting, leadInDisplay = "", leadInSpoken = "", options = {}) {
    const q = state.questionsPlan[qIdx];
    if (!q) return;

    renderQuestionStepperPills();
    updateCaseStudyPanelForQuestion(q);
    if (typeof window.__syncLiveQuestionContext === "function") {
      window.__syncLiveQuestionContext();
    }

    if (el.keywordHintPanel) el.keywordHintPanel.style.display = "none";
    activeGlossaryTermLabel = "";
    renderTermGlossaryBar(q);
    if (el.answerTranscriptInput) {
      const prevSaved =
        typeof options.restoredDraftInput === "string" && options.restoredDraftInput.trim()
          ? options.restoredDraftInput
          : state.qaAnswersByQ[qIdx]?.userAnswer || readQuestionDraft(qIdx) || "";
      el.answerTranscriptInput.value = prevSaved;
      updateStarBadges(prevSaved);
      const badge = document.getElementById("draftAutosaveStatus");
      if (badge) badge.style.display = prevSaved.trim() ? "inline-flex" : "none";
    }
    state.committedSpeechPrefix = "";
    state.firstTypedOrSpokenAt = 0;

    if (isInitialGreeting && el.chatStream) {
      el.chatStream.innerHTML = "";
    }

    const isEn = state.selectedLang === "en";
    const isZh = state.selectedLang === "zh";
    const track = getActiveTrack();
    const mentor = getActiveMentor();
    const isNegQ = Boolean(q.isNegotiationScenario);
    const negMeta = q.negotiationMeta || null;

    if (el.mentorNameLabel) {
      el.mentorNameLabel.textContent = isNegQ && negMeta?.buyerName
        ? negMeta.buyerName
        : isEn
        ? mentor.nameEn || mentor.name
        : isZh
        ? mentor.nameZh || mentor.name
        : mentor.name;
    }
    if (el.mentorRoleChip) {
      el.mentorRoleChip.textContent = isNegQ && negMeta?.buyerRole
        ? negMeta.buyerRole
        : isEn
        ? mentor.badgeEn || mentor.badge
        : isZh
        ? mentor.badgeZh || mentor.badge
        : mentor.badge;
    }

    let negBanner = document.getElementById("negotiationLiveBanner");
    if (isNegQ && negMeta) {
      if (!negBanner && el.chatStream && el.chatStream.parentElement) {
        negBanner = document.createElement("div");
        negBanner.id = "negotiationLiveBanner";
        negBanner.className = "negotiation-live-banner";
        el.chatStream.parentElement.insertBefore(negBanner, el.chatStream);
      }
      if (negBanner) {
        negBanner.style.display = "flex";
        negBanner.innerHTML = `
          <span class="inline-icon-label">${ICONS.handshakeSm} <span><strong>ĐÀM PHÁN GIÁ CƯỚC TRỰC TIẾP:</strong> Giá chào <strong>${escapeHtml(negMeta.quotedRate)}</strong> · Đối thủ ép <strong>${escapeHtml((negMeta.competitorRate || "").split("(")[0].trim())}</strong></span></span>
          <span class="inline-icon-label">${ICONS.shieldSm} <span><strong>Sàn bảo vệ Margin:</strong> ${escapeHtml(negMeta.floorRate)}</span></span>
        `;
      }
    } else if (negBanner) {
      negBanner.style.display = "none";
    }
    const qTitle = isEn
      ? q.title_en || q.title
      : isZh
      ? q.title_zh || q.title_en || q.title
      : q.title;
    const qPrompt = isEn
      ? q.question_text_en
      : isZh
      ? q.question_text_zh || q.question_text_en
      : q.question_text;

    let displayMsg = "";
    let spokenMsg = "";

    const stripRedundantTransition = txt =>
      String(txt || "")
        .replace(
          /\s*(?:chúng ta|bây giờ|mình|hãy)?\s*(?:chuyển|bước|đi|qua|sang)\s+(?:sang\s+)?(?:câu(?:\s+hỏi)?|tình huống|phần)\s+(?:tiếp theo|kế tiếp|số\s*\d+)[^.!?]*[.!?]?\s*$/i,
          ""
        )
        .replace(/\s*(?:now\s+)?let'?s\s+move\s+on\s+to\s+(?:the\s+next\s+question|question\s+\d+)[^.!?]*[.!?]?\s*$/i, "")
        .replace(/\s*(?:接下来|下面)(?:我们)?(?:进入|看)第?\s*\d*\s*题[^。！？]*[。！？]?\s*$/i, "")
        .trim();

    if (isNegQ) {
      const cleanLeadDisp = stripRedundantTransition(leadInDisplay);
      const cleanLeadSpoken = stripRedundantTransition(leadInSpoken);
      displayMsg = cleanLeadDisp ? `${cleanLeadDisp}\n\n${qTitle}:\n${qPrompt}` : `${qTitle}:\n${qPrompt}`;
      spokenMsg = cleanLeadSpoken
        ? `${cleanLeadSpoken} ${isEn ? qPrompt : isZh ? qPrompt : q.spoken_vi || qPrompt}`
        : isEn || isZh
        ? qPrompt
        : q.spoken_vi || qPrompt;
    } else if (isInitialGreeting) {
      if (isEn) {
        displayMsg = `Hello! I am ${mentor.nameEn || mentor.name}. Welcome to your ${track.nameEn} (${state.selectedLevel}) interview practice.\n\nQuestion ${qIdx + 1} — ${qTitle}:\n${qPrompt}`;
        spokenMsg = `Hello! I am ${mentor.spokenNameEn || mentor.nameEn}. Welcome to your ${track.nameEn} interview practice. Let's begin with Question ${qIdx + 1}. ${qPrompt}`;
      } else if (isZh) {
        displayMsg = `您好！我是${mentor.nameZh || mentor.name}。欢迎参加您的${track.nameZh || track.name}（${state.selectedLevel}）实战模拟面试。\n\n第 ${qIdx + 1} 题 — ${qTitle}：\n${qPrompt}`;
        spokenMsg = `您好！我是${mentor.spokenNameZh || mentor.nameZh}。欢迎来到您的${track.nameZh}面试实战练习。我们从第 ${qIdx + 1} 题开始：${qPrompt}`;
      } else {
        displayMsg = `Chào bạn! Mình là ${mentor.name}. Chúng ta bắt đầu buổi phỏng vấn chuyên ngành ${track.name} nhé.\n\nCâu hỏi ${qIdx + 1} — ${qTitle}:\n${qPrompt}`;
        spokenMsg = `Chào bạn! Mình là ${mentor.spokenNameVi || mentor.name}. Chúng ta bắt đầu buổi phỏng vấn chuyên ngành ${track.spokenNameVi || track.name} nhé. Câu hỏi số ${qIdx + 1} dành cho bạn: ${q.spoken_vi || qPrompt}`;
      }
    } else {
      const cleanLeadDisp = stripRedundantTransition(leadInDisplay);
      const cleanLeadSpoken = stripRedundantTransition(leadInSpoken);
      if (isEn) {
        displayMsg = cleanLeadDisp
          ? `${cleanLeadDisp}\n\nQuestion ${qIdx + 1} — ${qTitle}:\n${qPrompt}`
          : `Question ${qIdx + 1} — ${qTitle}:\n${qPrompt}`;
        spokenMsg = cleanLeadSpoken
          ? `${cleanLeadSpoken} Now let's move on to Question ${qIdx + 1}. ${qPrompt}`
          : `Let's move on to Question ${qIdx + 1}. ${qPrompt}`;
      } else if (isZh) {
        displayMsg = cleanLeadDisp
          ? `${cleanLeadDisp}\n\n第 ${qIdx + 1} 题 — ${qTitle}：\n${qPrompt}`
          : `第 ${qIdx + 1} 题 — ${qTitle}：\n${qPrompt}`;
        spokenMsg = cleanLeadSpoken
          ? `${cleanLeadSpoken} 接下来我们进入第 ${qIdx + 1} 题：${qPrompt}`
          : `接下来进入第 ${qIdx + 1} 题：${qPrompt}`;
      } else {
        displayMsg = cleanLeadDisp
          ? `${cleanLeadDisp}\n\nCâu hỏi ${qIdx + 1} — ${qTitle}:\n${qPrompt}`
          : `Câu hỏi ${qIdx + 1} — ${qTitle}:\n${qPrompt}`;
        spokenMsg = cleanLeadSpoken
          ? `${cleanLeadSpoken} Bây giờ chúng ta sang câu hỏi số ${qIdx + 1} nhé: ${q.spoken_vi || qPrompt}`
          : `Tiếp theo là câu hỏi số ${qIdx + 1}: ${q.spoken_vi || qPrompt}`;
      }
    }

    const adaptedDisplay = adaptMentorToneByRegion(displayMsg);
    appendChatBubble(
      "ai",
      adaptedDisplay,
      isEn ? `Question ${qIdx + 1}` : isZh ? `第 ${qIdx + 1} 题` : `Câu ${qIdx + 1}`,
      false
    );

    let effectiveSpokenForTurn = "";
    const cleanLeadSpoken = !isInitialGreeting ? stripRedundantTransition(leadInSpoken) : "";
    if (cleanLeadSpoken && !isNegQ) {
      const baseNextSpoken = isEn
        ? `Let's move on to Question ${qIdx + 1}. ${qPrompt}`
        : isZh
        ? `接下来进入第 ${qIdx + 1} 题：${qPrompt}`
        : `Tiếp theo là câu hỏi số ${qIdx + 1}: ${q.spoken_vi || qPrompt}`;
      effectiveSpokenForTurn = adaptMentorToneByRegion(`${cleanLeadSpoken} ${baseNextSpoken}`);
    } else {
      effectiveSpokenForTurn = adaptMentorToneByRegion(spokenMsg);
    }

    // Nếu khôi phục phiên đang ở giữa Câu hỏi phụ tầng 2 -> dựng lại bong bóng trả lời Tầng 1 + câu hỏi phụ AI
    if (options.restoredSession && state.hasAskedFollowUpByQ[qIdx] && state.primaryDraftByQ[qIdx]?.text) {
      const turn1Text = state.primaryDraftByQ[qIdx].text;
      const turn1Words = isZh ? turn1Text.replace(/\s+/g, "").length : turn1Text.split(/\s+/).filter(Boolean).length;
      appendChatBubble(
        "user",
        turn1Text,
        isEn ? `${turn1Words} words · Saved` : isZh ? `${turn1Words} 字 · 已保存` : `${turn1Words} từ · Đã lưu`,
        false,
        ""
      );
      const savedProbe = state.lastFollowupQuestionByQ?.[qIdx] || "";
      if (savedProbe) {
        appendChatBubble(
          "ai",
          savedProbe,
          isEn ? "Follow-up Question" : isZh ? "深入追问" : "Câu hỏi gợi mở tầng 2",
          true
        );
        effectiveSpokenForTurn = savedProbe;
      }
    }

    if (options.silentSpeech) {
      state.lastAiSpokenText = effectiveSpokenForTurn;
      setMentorStageVisual(
        "ai_asking",
        isEn
          ? "Session restored — Click 'Replay' to listen or continue answering below."
          : isZh
          ? "面试已恢复 — 点击“重播”收听题目，或直接在下方继续作答。"
          : "Đã khôi phục câu hỏi — Bấm 'Nghe lại' để nghe giọng AI hoặc trả lời tiếp ngay bên dưới.",
        false
      );
    } else {
      speakMentorText(effectiveSpokenForTurn);
    }
    prefetchNextQuestionStudioAudio(qIdx + 1);
    saveActiveSessionSnapshot();
  }

  function updateCaseStudyPanelForQuestion(q) {
    const isEn = state.selectedLang === "en";
    const isZh = state.selectedLang === "zh";
    const activeBoard = isEn
      ? q?.case_study_board_en || q?.case_study_board
      : isZh
      ? q?.case_study_board_zh || q?.case_study_board_en || q?.case_study_board
      : q?.case_study_board;
    const hasBoard = Boolean(activeBoard);
    if (el.interviewLayoutGrid) {
      el.interviewLayoutGrid.classList.toggle("has-case-study", hasBoard);
    }
    if (el.caseStudyAside) {
      el.caseStudyAside.classList.remove("sheet-open");
    }
    if (!hasBoard) {
      toggleCaseStudyLightbox(false);
      if (el.caseBoardTableMount) el.caseBoardTableMount.innerHTML = "";
      if (el.caseNotesList) el.caseNotesList.innerHTML = "";
      return;
    }

    const board = activeBoard;
    if (el.caseDomainBadge) {
      el.caseDomainBadge.textContent = `CASE STUDY · ${q.domain} · ${q.question_id.toUpperCase()}`;
    }
    if (el.caseBoardTitle) {
      el.caseBoardTitle.textContent = isEn
        ? q.title_en || q.title
        : isZh
        ? q.title_zh || q.title_en || q.title
        : q.title;
    }

    const headersHtml = (board.table_headers || [])
      .map(h => `<th>${escapeHtml(h)}</th>`)
      .join("");

    const rowClickHint = isEn
      ? "Click row to copy data into Scratchpad"
      : isZh
      ? "点击行将数据复制到草稿本"
      : "Nhấp vào dòng để trích xuất số liệu xuống Ghi chú nháp";

    const rowsHtml = (board.table_rows || [])
      .map((row, rIdx) => {
        const tds = row
          .map((cell, cIdx) => {
            const str = String(cell ?? "");
            if (
              /-\d+/.test(str) ||
              /lệch phân nhóm|quá hạn|đã lố|cấm|mismatch|past free|banned/i.test(str)
            ) {
              return `<td class="td-neg">${escapeHtml(str)}</td>`;
            }
            if (
              /còn 5 ngày|5 days left|24\.0%|20\.0%|phạt|late fine|penalty|11 ngày|11 days/i.test(str)
            ) {
              return `<td class="td-warn">${escapeHtml(str)}</td>`;
            }
            return `<td style="${cIdx === 0 ? "font-weight:700; white-space:nowrap;" : ""}">${escapeHtml(
              str
            )}</td>`;
          })
          .join("");
        return `<tr data-ridx="${rIdx}" title="${escapeHtml(rowClickHint)}">${tds}</tr>`;
      })
      .join("");

    const docs =
      Array.isArray(board.documents) && board.documents.length > 0
        ? board.documents
        : Array.isArray(q?.case_study_board?.documents)
        ? q.case_study_board.documents
        : [];
    const cleanDocUrl = String(board.docUrl || q?.case_study_board?.docUrl || "").trim();
    const hasDocs = docs.length > 0 || Boolean(cleanDocUrl);
    const docsMount = document.getElementById("caseDocsMount");
    const tabBtnDocs = document.getElementById("csTabBtnDocs");

    if (tabBtnDocs) {
      tabBtnDocs.style.display = hasDocs ? "inline-flex" : "none";
      const docBaseLabel = isEn ? "Documents" : isZh ? "业务单证" : "Chứng từ";
      const fullDocLabel = docs.length > 0 ? `${docBaseLabel} (${docs.length})` : docBaseLabel;
      tabBtnDocs.innerHTML = `${ICONS.fileTextSm} <span>${escapeHtml(fullDocLabel)}</span>`;
    }

    if (docsMount) {
      const viewerHeadTitle = isEn
        ? `${ICONS.searchSm} <span>LIVE TRADE DOCUMENTS — SWITCH TABS TO INSPECT DISCREPANCIES</span>`
        : isZh
        ? `${ICONS.searchSm} <span>真实业务单证 — 点击标签页核对单证差异</span>`
        : `${ICONS.searchSm} <span>BỘ CHỨNG TỪ THỰC TẾ — BẤM TỪNG TAB ĐỂ SOI LỆCH</span>`;
      const viewerCountLabel = isEn
        ? `${docs.length} docs`
        : isZh
        ? `${docs.length} 份单证`
        : `${docs.length} chứng từ`;
      const docsHtml =
        docs.length > 0
          ? `
          <div class="doc-viewer-box">
            <div class="doc-viewer-head">
              <span>${viewerHeadTitle}</span>
              <span>${viewerCountLabel}</span>
            </div>
            <div class="doc-tabs-bar">
              ${docs
                .map(
                  (d, dIdx) =>
                    `<button type="button" class="doc-tab-btn inline-icon-label ${
                      dIdx === 0 ? "active" : ""
                    }" data-doc-tab="${dIdx}">${ICONS.fileTextSm} <span>${escapeHtml(
                      String(d.tab_label || d.doc_code || `Chứng từ ${dIdx + 1}`).replace(/^[\u{1F300}-\u{1FAFF}\s]+/gu, "")
                    )}</span></button>`
                )
                .join("")}
            </div>
            ${docs
              .map(
                (d, dIdx) => `
              <div class="doc-sheet-pane ${dIdx === 0 ? "active" : ""}" data-doc-pane="${dIdx}">
                <div class="doc-sheet-top">
                  <div>
                    <div class="doc-sheet-title">${escapeHtml(d.doc_title || "")}</div>
                    <div class="doc-sheet-sub">${escapeHtml(d.doc_no || "")} · ${escapeHtml(d.issuer || "")}</div>
                  </div>
                  ${d.stamp ? `<span class="doc-stamp-badge">${escapeHtml(d.stamp)}</span>` : ""}
                </div>
                <div class="doc-fields-list">
                  ${(d.fields || [])
                    .map(
                      f => `
                    <div class="doc-field-row ${f.alert ? "has-alert" : ""}">
                      <span class="doc-field-label">${escapeHtml(f.label)}</span>
                      <span class="doc-field-val">${escapeHtml(f.value)}</span>
                      ${
                        f.alert
                          ? `<span class="doc-field-alert inline-icon-label">${ICONS.alertSm} <span>${escapeHtml(
                              String(f.alert).replace(/^[\u{1F300}-\u{1FAFF}\u{26A0}\u{FE0F}\s]+/gu, "")
                            )}</span></span>`
                          : ""
                      }
                    </div>
                  `
                    )
                    .join("")}
                </div>
              </div>
            `
              )
              .join("")}
          </div>
        `
          : "";

      const isImageDoc =
        /^data:image\//i.test(cleanDocUrl) ||
        /\.(png|jpe?g|webp|gif|svg)(\?.*)?$/i.test(cleanDocUrl);
      const imgHeadText = isEn
        ? `${ICONS.imageSm} <span>Attached Document Preview — Click image to zoom in</span>`
        : isZh
        ? `${ICONS.imageSm} <span>附加单证预览 — 点击图片放大查看细节</span>`
        : `${ICONS.imageSm} <span>Ảnh Chứng từ Đính kèm — Nhấp vào ảnh để phóng to soi chi tiết</span>`;
      const extLinkText = isEn
        ? `${ICONS.paperclipSm} <span>Open Original Lecturer Document Attachment ↗</span>`
        : isZh
        ? `${ICONS.paperclipSm} <span>打开教师原始单证附件 ↗</span>`
        : `${ICONS.paperclipSm} <span>Mở tệp Chứng từ gốc đính kèm của Giảng viên ↗</span>`;
      const inlineImageHtml =
        cleanDocUrl && isImageDoc
          ? `
          <div class="doc-image-preview-card">
            <div class="doc-image-preview-head">
              <span>${imgHeadText}</span>
            </div>
            <img src="${escapeHtml(cleanDocUrl)}" alt="Chứng từ Case Study" class="doc-image-preview-img" data-zoom-doc="1" loading="lazy" />
          </div>
        `
          : "";
      const externalDocHtml = cleanDocUrl
        ? `<a class="doc-external-link" href="${escapeHtml(cleanDocUrl)}" target="_blank" rel="noopener noreferrer">${extLinkText}</a>`
        : "";

      docsMount.innerHTML = `${docsHtml}${inlineImageHtml}${externalDocHtml}`;
      const zoomImg = docsMount.querySelector("[data-zoom-doc]");
      if (zoomImg) {
        zoomImg.addEventListener("click", () => {
          let overlay = document.getElementById("docZoomLightboxOverlay");
          if (!overlay) {
            overlay = document.createElement("div");
            overlay.id = "docZoomLightboxOverlay";
            overlay.className = "doc-zoom-overlay";
            overlay.innerHTML = `
              <div class="doc-zoom-inner">
                <button type="button" class="doc-zoom-close" aria-label="Đóng">✕ Đóng chứng từ</button>
                <img class="doc-zoom-full-img" alt="Phóng to chứng từ" />
              </div>
            `;
            overlay.addEventListener("click", ev => {
              if (ev.target === overlay || ev.target.closest(".doc-zoom-close")) {
                overlay.classList.remove("open");
              }
            });
            document.body.appendChild(overlay);
          }
          const fullImg = overlay.querySelector(".doc-zoom-full-img");
          if (fullImg) fullImg.src = cleanDocUrl;
          overlay.classList.add("open");
        });
      }
      docsMount.querySelectorAll("[data-doc-tab]").forEach(btn => {
        btn.addEventListener("click", () => {
          const targetIdx = btn.getAttribute("data-doc-tab");
          docsMount.querySelectorAll("[data-doc-tab]").forEach(b => b.classList.remove("active"));
          docsMount.querySelectorAll("[data-doc-pane]").forEach(p => p.classList.remove("active"));
          btn.classList.add("active");
          const pane = docsMount.querySelector(`[data-doc-pane="${targetIdx}"]`);
          if (pane) pane.classList.add("active");
        });
      });
    }

    if (el.caseBoardTableMount) {
      el.caseBoardTableMount.innerHTML = `
        <div class="case-board-box">
          <div class="case-context-banner">${escapeHtml(board.context || "")}</div>
          ${board.unit_hint ? `<div class="case-unit-hint">${escapeHtml(board.unit_hint)}</div>` : ""}
          ${
            (board.table_rows || []).length > 0
              ? `
            <div class="case-table-scroll">
              <table class="case-data-table tabular-nums">
                <thead><tr>${headersHtml}</tr></thead>
                <tbody>${rowsHtml}</tbody>
              </table>
            </div>
          `
              : ""
          }
        </div>
      `;

      el.caseBoardTableMount.querySelectorAll("tbody tr").forEach(tr => {
        tr.addEventListener("click", () => {
          tr.classList.toggle("case-row-highlighted");
          const rIdx = parseInt(tr.getAttribute("data-ridx"), 10);
          const rData = (board.table_rows || [])[rIdx];
          if (!rData || !el.scratchpadTextarea) return;
          const line = `• ${rData.join(" | ")}`;
          if (!el.scratchpadTextarea.value.includes(rData[0])) {
            el.scratchpadTextarea.value =
              (el.scratchpadTextarea.value.trim() ? el.scratchpadTextarea.value.trim() + "\n" : "") +
              line;
          }
          switchUtilityTab("scratchpad");
        });
      });
    }

    if (el.caseNotesList) {
      el.caseNotesList.innerHTML = (board.notes || []).map(n => `<li>${escapeHtml(n)}</li>`).join("");
    }

    // Mặc định mở tab Bảng số liệu khi vào Case Study mới
    switchCsWorkspaceTab("board");
  }

  function switchCsWorkspaceTab(tabKey) {
    const map = {
      board: { btn: "csTabBtnBoard", pane: "csPaneBoard" },
      docs: { btn: "csTabBtnDocs", pane: "csPaneDocs" },
      tools: { btn: "csTabBtnTools", pane: "csPaneTools" }
    };
    Object.keys(map).forEach(k => {
      const b = document.getElementById(map[k].btn);
      const p = document.getElementById(map[k].pane);
      if (b) b.classList.toggle("active", k === tabKey);
      if (p) p.classList.toggle("active", k === tabKey);
    });
  }

  function toggleKeywordHintsDrawer() {
    if (!el.keywordHintPanel) return;
    const isOpen = el.keywordHintPanel.style.display === "block";
    if (isOpen) {
      el.keywordHintPanel.style.display = "none";
      return;
    }

    const q = state.questionsPlan[state.currentQIndex];
    if (!q) return;
    const isEn = state.selectedLang === "en";
    const isZh = state.selectedLang === "zh";

    if (el.hintKeywordsTags) {
      el.hintKeywordsTags.innerHTML = (q.expected_keywords || [])
        .map(
          kw =>
            `<button type="button" class="hint-kw-chip" data-kw="${escapeHtml(kw)}">+ ${escapeHtml(
              kw
            )}</button>`
        )
        .join("");
      el.hintKeywordsTags.querySelectorAll(".hint-kw-chip").forEach(btn => {
        btn.addEventListener("click", () => {
          insertTextAtCursor(el.answerTranscriptInput, btn.getAttribute("data-kw") || "");
        });
      });
    }

    if (el.hintGuideBullets) {
      const bullets = isEn
        ? q.keyword_hints_en || q.keyword_hints_vi || []
        : isZh
        ? q.keyword_hints_zh || q.keyword_hints_en || q.keyword_hints_vi || []
        : q.keyword_hints_vi || [];
      el.hintGuideBullets.innerHTML = bullets.map(b => `<li>${escapeHtml(b)}</li>`).join("");
    }

    el.keywordHintPanel.style.display = "block";
  }

  function appendChatBubble(role, text, metaLabel, isProbe = false, audioUrl = "") {
    if (!el.chatStream) return;
    const isEn = state.selectedLang === "en";
    const isZh = state.selectedLang === "zh";
    const mentor = getActiveMentor();
    const mentorDisplayName = isEn
      ? mentor.nameEn || mentor.name
      : isZh
      ? mentor.nameZh || mentor.name
      : mentor.name;

    const div = document.createElement("div");
    div.className = `chat-msg ${role === "ai" ? "chat-msg-ai" : "chat-msg-user"} ${
      isProbe ? "is-probe" : ""
    }`;

    const who =
      role === "ai"
        ? `<span class="msg-role-badge">${ICONS.bot} <span>${escapeHtml(mentorDisplayName)}</span></span>`
        : `<span class="msg-role-badge"><span>${
            isEn ? "Your Answer" : isZh ? "您的回答" : "Câu trả lời của bạn"
          }</span></span>`;

    const audioHtml =
      role === "user" && audioUrl
        ? `<div class="audio-playback-bar">
             <span style="font-size:0.72rem; font-weight:700;">${
               isEn ? "Voice Recording:" : isZh ? "语音录音：" : "Bản thu giọng nói:"
             }</span>
             <audio controls preload="metadata" src="${escapeHtml(audioUrl)}"></audio>
           </div>`
        : "";

    div.innerHTML = `
      <div class="chat-msg-meta">
        ${who}
        <span>${escapeHtml(metaLabel || "")}</span>
      </div>
      <div style="white-space:pre-line;">${escapeHtml(text)}</div>
      ${audioHtml}
    `;
    el.chatStream.appendChild(div);
    if (role === "ai") {
      state.lastAiBubbleEl = div;
    }
    el.chatStream.scrollTop = el.chatStream.scrollHeight;
  }

  // ==================== MINI CALCULATOR (+, -, ×, ÷, %, C) ====================
  function switchUtilityTab(tabName) {
    const isCalc = tabName === "calculator";
    if (el.tabBtnCalculator) el.tabBtnCalculator.classList.toggle("active", isCalc);
    if (el.tabBtnScratchpad) el.tabBtnScratchpad.classList.toggle("active", !isCalc);
    if (el.utilPaneCalculator) el.utilPaneCalculator.classList.toggle("active", isCalc);
    if (el.utilPaneScratchpad) el.utilPaneScratchpad.classList.toggle("active", !isCalc);
  }

  function formatNumberReadable(num) {
    if (!Number.isFinite(num)) return "Lỗi phép tính";
    const rounded = Math.round(num * 10000) / 10000;
    return rounded.toLocaleString("en-US", { maximumFractionDigits: 4 });
  }

  function safeEvaluateMathExpression(exprStr) {
    if (!exprStr || !exprStr.trim()) return 0;
    let sanitized = exprStr
      .replace(/×/g, "*")
      .replace(/÷/g, "/")
      .replace(/−/g, "-")
      .replace(/,/g, "")
      .replace(/(\d+(?:\.\d+)?)%/g, "($1/100)");

    if (!/^[0-9+\-*/().\s]+$/.test(sanitized)) return NaN;
    const tokens = sanitized.match(/\d+(?:\.\d+)?|[+\-*/()]/g);
    if (!tokens) return 0;

    const output = [];
    const ops = [];
    const prec = { "+": 1, "-": 1, "*": 2, "/": 2 };

    for (let i = 0; i < tokens.length; i++) {
      const t = tokens[i];
      if (/^\d/.test(t)) {
        output.push(parseFloat(t));
      } else if (
        t === "-" &&
        (i === 0 || ["+", "-", "*", "/", "("].includes(tokens[i - 1])) &&
        i + 1 < tokens.length &&
        /^\d/.test(tokens[i + 1])
      ) {
        output.push(-parseFloat(tokens[++i]));
      } else if (t === "(") {
        ops.push(t);
      } else if (t === ")") {
        while (ops.length && ops[ops.length - 1] !== "(") output.push(ops.pop());
        ops.pop();
      } else if (prec[t]) {
        while (ops.length && prec[ops[ops.length - 1]] >= prec[t]) {
          output.push(ops.pop());
        }
        ops.push(t);
      }
    }
    while (ops.length) output.push(ops.pop());

    const stack = [];
    for (const item of output) {
      if (typeof item === "number") {
        stack.push(item);
      } else {
        const b = stack.pop() ?? 0;
        const a = stack.pop() ?? 0;
        if (item === "+") stack.push(a + b);
        else if (item === "-") stack.push(a - b);
        else if (item === "*") stack.push(a * b);
        else if (item === "/") stack.push(b === 0 ? NaN : a / b);
      }
    }
    return stack.length ? stack[stack.length - 1] : 0;
  }

  function resetMiniCalculator() {
    state.calcExpr = "";
    state.calcCurrentResult = "0";
    state.calcJustEvaluated = false;
    updateCalculatorScreen();
  }

  function updateCalculatorScreen() {
    const prettyExpr = (state.calcExpr || "0")
      .replace(/\*/g, " × ")
      .replace(/\//g, " ÷ ")
      .replace(/\+/g, " + ")
      .replace(/-/g, " − ");
    if (el.calcExpressionDisplay) el.calcExpressionDisplay.textContent = prettyExpr;
    if (el.calcResultDisplay) el.calcResultDisplay.textContent = state.calcCurrentResult;
  }

  function handleCalculatorInput(key) {
    state.lastManualCalcOrTypeAt = Date.now();
    if (key === "C") {
      resetMiniCalculator();
      return;
    }
    if (key === "BACK") {
      if (state.calcJustEvaluated) {
        resetMiniCalculator();
        return;
      }
      state.calcExpr = state.calcExpr.slice(0, -1);
      const preview = safeEvaluateMathExpression(state.calcExpr);
      state.calcCurrentResult = Number.isFinite(preview) ? formatNumberReadable(preview) : "0";
      updateCalculatorScreen();
      return;
    }
    if (key === "=") {
      if (!state.calcExpr) return;
      const val = safeEvaluateMathExpression(state.calcExpr);
      const formatted = formatNumberReadable(val);
      if (el.calcLastHistory && Number.isFinite(val)) {
        el.calcLastHistory.textContent = `${state.calcExpr
          .replace(/\*/g, "×")
          .replace(/\//g, "÷")} = ${formatted}`;
      }
      state.calcCurrentResult = formatted;
      state.calcExpr = Number.isFinite(val) ? String(Math.round(val * 10000) / 10000) : "";
      state.calcJustEvaluated = true;
      updateCalculatorScreen();
      return;
    }

    const isOperator = ["+", "-", "*", "/"].includes(key);
    if (state.calcJustEvaluated) {
      if (!isOperator && key !== "%") state.calcExpr = "";
      state.calcJustEvaluated = false;
    }

    if (isOperator && /[+\-*/]$/.test(state.calcExpr)) {
      state.calcExpr = state.calcExpr.slice(0, -1) + key;
    } else {
      state.calcExpr += key;
    }

    if (!/[+\-*/]$/.test(state.calcExpr)) {
      const liveVal = safeEvaluateMathExpression(state.calcExpr);
      if (Number.isFinite(liveVal)) state.calcCurrentResult = formatNumberReadable(liveVal);
    }
    updateCalculatorScreen();
  }

  // ==================== SUBMIT ANSWER ====================
  async function handleRoomSubmitAnswer() {
    if (state.isAnalyzing || state.isSubmittingTurn) return;
    state.isSubmittingTurn = true;
    stopAllAiSpeech();

    let recorded = { audioUrl: "", audioDataUrl: "" };
    try {
      const wasMicRecording = state.isMicRecording;
      recorded = await stopAndCollectRecordedAudio();
      if (wasMicRecording) {
        stopMicRecording();
      }
    } catch (_) {
      if (state.isMicRecording) stopMicRecording();
    }
    state.isSubmittingTurn = false;

    const qIdx = state.currentQIndex;
    const qObj = state.questionsPlan[qIdx];
    const isEnSession = state.selectedLang === "en";
    const isZhSession = state.selectedLang === "zh";
    let rawInput = el.answerTranscriptInput ? el.answerTranscriptInput.value.trim() : "";

    // Nếu cả chữ lẫn file âm thanh đều rỗng thì bỏ qua
    if (!rawInput && !recorded.audioDataUrl) {
      if (el.answerTranscriptInput) el.answerTranscriptInput.focus();
      return;
    }

    // Lưu snapshot an toàn trước khi gọi mạng để dù rớt Wi-Fi / tải lại trang cũng không bao giờ mất bài
    saveActiveSessionSnapshot();

    state.isAnalyzing = true;
    if (el.btnSubmitAnswer) el.btnSubmitAnswer.disabled = true;

    let geminiTurnResult = null;
    const useGeminiTurn =
      hasGeminiCapability() &&
      (state.aiProvider === "gemini" || (state.sttEngine === "gemini_audio" && recorded.audioDataUrl));

    if (useGeminiTurn) {
      setMentorStageVisual(
        "ai_analyzing",
        isEnSession
          ? "AI Mentor is listening & thinking..."
          : isZhSession
          ? "AI 面试官正在聆听并思考回复..."
          : "AI Mentor đang lắng nghe và suy nghĩ phản hồi trực tiếp...",
        false
      );
      const slowTurnTimer = setTimeout(() => {
        if (state.isAnalyzing && state.currentView === "interview") {
          showRoomLiveToast(
            isEnSession
              ? "Connection is slower than usual — your answer is safely saved. Please wait a moment..."
              : isZhSession
              ? "当前网络响应较慢 — 您的回答已安全保存，请稍候..."
              : "Mạng đang phản hồi chậm — câu trả lời của bạn đã được lưu an toàn, vui lòng đợi thêm giây lát...",
            "warn",
            12000
          );
        }
      }, 8500);
      try {
        geminiTurnResult = await runGeminiVoiceTurn(recorded.audioDataUrl, rawInput, qObj, qIdx);
      } finally {
        clearTimeout(slowTurnTimer);
      }
      if (geminiTurnResult && geminiTurnResult.transcript && geminiTurnResult.transcript.trim()) {
        rawInput = geminiTurnResult.transcript.trim();
      }
    }

    state.isAnalyzing = false;
    if (el.btnSubmitAnswer) el.btnSubmitAnswer.disabled = false;

    if (!rawInput) {
      showRoomLiveToast(
        isEnSession
          ? "⚠️ Audio could not be transcribed over a slow connection. Please tap the Mic again or type key points below."
          : isZhSession
          ? "⚠️ 网络较慢未能及时识别语音，请重新点击麦克风作答或在下方输入要点。"
          : "⚠️ Mạng chậm nên chưa nhận diện kịp giọng nói vừa thu. Bạn hãy bấm Mic nói lại hoặc gõ nhanh ý chính vào ô bên dưới nhé.",
        "warn",
        7500
      );
      if (el.answerTranscriptInput) el.answerTranscriptInput.focus();
      return;
    }

    clearQuestionDraft(qIdx);

    const cleanAnswer = state.selectedLang === "vi" ? applyPhoneticVietlishFix(rawInput) : rawInput;
    detectVietnameseDialect(cleanAnswer);

    const wordCount = isZhSession
      ? cleanAnswer.replace(/\s+/g, "").length
      : cleanAnswer.split(/\s+/).filter(Boolean).length;
    const latencySec =
      state.questionAskedAt && state.firstTypedOrSpokenAt
        ? Number(
            Math.max(1.0, Math.min(30, (state.firstTypedOrSpokenAt - state.questionAskedAt) / 1000)).toFixed(
              1
            )
          )
        : 3.5;

    const hasValidRecordedAudio = Boolean(
      recorded &&
        recorded.audioDataUrl &&
        recorded.audioDataUrl.length > 3200
    );
    const safeAudioUrl = hasValidRecordedAudio ? recorded.audioUrl : "";
    const safeAudioDataUrl = hasValidRecordedAudio ? recorded.audioDataUrl : "";

    appendChatBubble(
      "user",
      cleanAnswer,
      isEnSession
        ? `${wordCount} words · Response in ${latencySec}s`
        : isZhSession
        ? `${wordCount} 字 · 反应 ${latencySec}s`
        : `${wordCount} từ · Phản xạ ${latencySec}s`,
      false,
      safeAudioUrl
    );

    if (el.answerTranscriptInput) el.answerTranscriptInput.value = "";
    state.committedSpeechPrefix = "";
    state.firstTypedOrSpokenAt = 0;
    updateStarBadges("");

    const missedCaseConstraint =
      qObj.followup_rule_regex && !new RegExp(qObj.followup_rule_regex, "i").test(cleanAnswer);
    const tooBrief = isZhSession ? wordCount < 35 : wordCount < 20;
    const shouldAskFollowup =
      !state.hasAskedFollowUpByQ[qIdx] &&
      (geminiTurnResult ? Boolean(geminiTurnResult.needs_followup) : missedCaseConstraint || tooBrief);

    if (shouldAskFollowup) {
      state.hasAskedFollowUpByQ[qIdx] = true;
      state.primaryDraftByQ[qIdx] = {
        text: cleanAnswer,
        audioUrl: safeAudioUrl,
        audioDataUrl: safeAudioDataUrl,
        latencySec
      };

      const isEn = state.selectedLang === "en";
      const isZh = state.selectedLang === "zh";
      let displayProbe = geminiTurnResult?.display_reply || "";
      let spokenProbe = geminiTurnResult?.spoken_reply || displayProbe;

      if (!displayProbe && state.aiProvider === "coze" && state.cozeBotId && state.cozeApiToken) {
        abortPendingBrainRequests();
        state.activeBrainAbortController = new AbortController();
        state.isAnalyzing = true;
        setMentorStageVisual(
          "ai_analyzing",
          isEn
            ? "AI Mentor is preparing a follow-up question..."
            : isZh
            ? "AI 面试官正在准备深入追问..."
            : "Coze Bot Brain đang suy nghĩ câu hỏi phản biện...",
          false
        );
        const cozeReply = await askCozeBotBrain(
          cleanAnswer,
          qObj,
          state.activeBrainAbortController.signal
        );
        state.isAnalyzing = false;
        if (cozeReply) {
          displayProbe = cozeReply;
          spokenProbe = cozeReply;
        }
      }

      if (!displayProbe) {
        const probeBody = isEn
          ? qObj.followup_probe_en
          : isZh
          ? qObj.followup_probe_zh || qObj.followup_probe_en
          : qObj.followup_probe_vi;
        const spokenProbeBody = isEn
          ? qObj.followup_probe_en
          : isZh
          ? qObj.followup_probe_zh || qObj.followup_probe_en
          : qObj.spoken_probe_vi || qObj.followup_probe_vi;
        const probePrefix = isEn
          ? "Good point! Let me ask one follow-up detail:\n"
          : isZh
          ? "切入点不错！我想进一步追问一个实际细节：\n"
          : "Hướng tiếp cận tốt đấy! Mình hỏi sâu thêm một chi tiết thực tế này nhé:\n";
        displayProbe = adaptMentorToneByRegion(probePrefix + probeBody);
        spokenProbe = adaptMentorToneByRegion(probePrefix + spokenProbeBody);
      }

      if (!state.lastFollowupQuestionByQ) state.lastFollowupQuestionByQ = {};
      state.lastFollowupQuestionByQ[qIdx] = displayProbe;
      saveActiveSessionSnapshot();

      appendChatBubble(
        "ai",
        displayProbe,
        isEn ? "Follow-up Question" : isZh ? "深入追问" : "Câu hỏi gợi mở tầng 2",
        true
      );
      speakMentorText(spokenProbe);
      return;
    }

    const prevDraft = state.primaryDraftByQ[qIdx];
    const finalCombinedText = prevDraft
      ? `${prevDraft.text}\n[Bổ sung]: ${cleanAnswer}`
      : cleanAnswer;

    state.qaAnswersByQ[qIdx] = {
      userAnswer: finalCombinedText,
      audioUrl: safeAudioUrl || prevDraft?.audioUrl || "",
      audioDataUrl: safeAudioDataUrl || prevDraft?.audioDataUrl || "",
      latencySec: prevDraft?.latencySec || latencySec,
      wordCount: finalCombinedText.split(/\s+/).filter(Boolean).length
    };
    saveActiveSessionSnapshot();

    renderQuestionStepperPills();

    const nextUnansweredIdx = state.questionsPlan.findIndex((_, i) => i > qIdx && !state.qaAnswersByQ[i]);
    const anyRemainingIdx = state.questionsPlan.findIndex((_, i) => !state.qaAnswersByQ[i]);
    const targetNextIdx = nextUnansweredIdx !== -1 ? nextUnansweredIdx : anyRemainingIdx;

    if (targetNextIdx !== -1) {
      if (!geminiTurnResult) {
        state.isAnalyzing = true;
        if (el.btnSubmitAnswer) el.btnSubmitAnswer.disabled = true;
        setMentorStageVisual(
          "ai_analyzing",
          isEnSession
            ? "AI Mentor is preparing the next scenario..."
            : isZhSession
            ? "AI 面试官正在准备下一个场景..."
            : "AI Mentor đang chuẩn bị tình huống tiếp theo...",
          false
        );
        await new Promise(r => setTimeout(r, 380));
        state.isAnalyzing = false;
        if (el.btnSubmitAnswer) el.btnSubmitAnswer.disabled = false;
      }

      state.currentQIndex = targetNextIdx;
      loadQuestionIntoRoom(
        targetNextIdx,
        false,
        geminiTurnResult?.display_reply || "",
        geminiTurnResult?.spoken_reply || ""
      );
    } else {
      await finalizeSessionAndOpenReport();
    }
  }

  // ==================== GEMINI API & DETERMINISTIC SCORING ====================
  const SEMANTIC_CONCEPT_SYNONYMS = {
    fefo: /(fefo|phe phô|hết hạn trước xuất trước|ưu tiên hạn dùng)/i,
    fifo: /(fifo|phi phô|nhập trước xuất trước)/i,
    quarantine: /(quarantine|cách ly|khu cách ly|biệt trữ|khóa lô|khóa mã)/i,
    "audit trail": /(audit trail|lịch sử giao dịch|truy vết|nhật ký hệ thống|log wms)/i,
    "cycle count": /(cycle count|kiểm kê định kỳ|đếm chéo|kiểm đếm lại)/i,
    "root cause analysis": /(root cause|nguyên nhân gốc|điều tra nguyên nhân|nhân viên thời vụ|ca đêm)/i,
    "inventory adjustment": /(inventory adjustment|điều chỉnh tồn kho|bút toán điều chỉnh|biên bản điều chỉnh)/i,
    "giờ cấm tải": /(cấm tải|khung giờ cấm|06:00|6h|nội đô)/i,
    "load factor": /(load factor|fill rate|lấp đầy|tải trọng|quá tải|2,?100)/i,
    "time window": /(time window|khung giờ nhận|trước 08|đúng giờ)/i,
    "split delivery": /(split|tách đơn|tách xe|2 xe 1\.9|hai xe 1\.9)/i,
    "route optimization": /(route|tối ưu tuyến|lộ trình|ghép tuyến|milk-run)/i,
    backhaul: /(backhaul|chiều về|quay đầu|hàng về)/i,
    "empty miles": /(empty miles|chạy rỗng|xe rỗng)/i,
    "cost per drop": /(cost per drop|chi phí.*đơn|11,?000|15,?000|16,?000)/i,
    fadr: /(fadr|giao thành công lần đầu|83\.2|83\.3|92%|93%)/i,
    ndr: /(ndr|giao thất bại|hoàn hàng|giao lại)/i,
    "dynamic routing": /(dynamic routing|đảo lộ trình|đảo thứ tự|trước 17:00|trước 18:00|ưu tiên văn phòng)/i,
    "c/o form e": /(form e|mẫu e|c\/o)/i,
    "hs code": /(hs code|mã hs|8481)/i,
    manifest: /(manifest|tu chỉnh|sửa vận đơn|36,?400)/i,
    "dem/det": /(dem|det|lưu bãi|lưu cont|\$270|\$750)/i,
    "nợ c/o": /(nợ c\/o|bổ sung.*30 ngày|hoàn thuế|tạm nộp)/i,
    "vnaccs/vcis": /(vnaccs|ecus|tờ khai|thông quan)/i,
    "days of supply": /(days of supply|dos|7\.47|7\.5 ngày|số ngày tồn)/i,
    "safety stock": /(safety stock|tồn kho an toàn|9,?750)/i,
    rop: /(rop|reorder point|điểm đặt hàng lại|18,?150)/i,
    "dual sourcing": /(dual sourcing|nội địa|việt á|mua bù|nhà cung cấp phụ)/i,
    atp: /(atp|available to promise|tồn khả dụng)/i,
    "buffer stock": /(buffer|tồn đệm|tỷ lệ kênh|allocation)/i,
    "webhook / real-time sync": /(webhook|real-time|thời gian thực|event-driven|kafka|redis)/i,
    "soft allocation": /(soft allocation|giữ chỗ|khóa tồn tạm|reservation)/i
  };

  function evaluateSingleQuestionLocally(qObj, userAnswerText) {
    const clean = (userAnswerText || "").trim();
    if (!clean) {
      return {
        question_id: qObj.question_id,
        score: 0,
        matched_keywords: [],
        missing_keywords: [...(qObj.expected_keywords || [])],
        feedback:
          "Bạn chưa nhập câu trả lời cho câu hỏi này. Hãy bấm 'Thử trả lời lại câu này' bên dưới để luyện tập nhé.",
        ideal_answer: qObj.ideal_answer,
        subscores: { domain: 0, caseSolving: 0, kpiData: 0, commStar: 0 }
      };
    }

    const lower = clean.toLowerCase();
    const words = clean.split(/\s+/).filter(Boolean);
    const wordCount = words.length;
    const expected = qObj.expected_keywords || [];

    const matched = [];
    const missing = [];

    expected.forEach(kw => {
      const kwNorm = kw.toLowerCase().trim();
      const syn = SEMANTIC_CONCEPT_SYNONYMS[kwNorm];
      const baseToken = kwNorm.split(/[\/(\s]/)[0];
      const isHit =
        lower.includes(kwNorm) ||
        (syn && syn.test(clean)) ||
        (baseToken.length >= 4 && lower.includes(baseToken));
      if (isHit) matched.push(kw);
      else missing.push(kw);
    });

    const kwRatio = expected.length ? matched.length / expected.length : 0.65;
    const hasNumbers = /\d+\s*(%|đ|đồng|triệu|usd|\$|thùng|cuộn|máy|đơn|kg|cbm|ngày)/i.test(clean);
    const hasSteps =
      /(bước 1|bước 2|đầu tiên|thứ nhất|tiếp theo|kết quả|\(s\)|\(a\)|first|second|step 1)/i.test(
        clean
      );

    const domainScore = Math.min(98, Math.round(45 + kwRatio * 44 + Math.min(wordCount * 0.12, 9)));
    const caseScore = Math.min(
      98,
      Math.round(46 + kwRatio * 34 + (hasSteps ? 12 : 0) + (hasNumbers ? 6 : 0))
    );
    const kpiScore = Math.min(98, Math.round(42 + (hasNumbers ? 28 : 4) + kwRatio * 24));
    const starScore = Math.min(
      98,
      Math.round(48 + (hasSteps ? 22 : 5) + (wordCount >= 35 ? 18 : wordCount * 0.4) + (hasNumbers ? 8 : 0))
    );

    const qScore =
      wordCount < 10
        ? Math.min(42, Math.round((domainScore + caseScore) / 3))
        : Math.round(domainScore * 0.3 + caseScore * 0.3 + kpiScore * 0.2 + starScore * 0.2);

    let feedback = "";
    if (missing.length === 0 && hasNumbers) {
      feedback =
        "Rất xuất sắc! Bạn nắm chắc toàn bộ từ khóa chuyên ngành, tính toán số liệu chuẩn xác và trình bày giải pháp mạch lạc.";
    } else if (matched.length > 0) {
      feedback = `Đi đúng trọng tâm khi nêu được ${matched.slice(0, 3).join(", ")}${
        hasNumbers ? " kèm dẫn chứng số liệu" : ""
      }. Cần bổ sung thêm ${missing.slice(0, 3).join(", ")}${
        !hasNumbers ? " và trích dẫn con số tính toán cụ thể" : ""
      } để bài trả lời hoàn chỉnh 100%.`;
    } else {
      feedback = `Câu trả lời còn khái quát, chưa chạm tới các chốt chặn nghiệp vụ quan trọng (${missing
        .slice(0, 3)
        .join(", ")}). Hãy tham khảo gợi ý chuyên gia bên phải và thử trả lời lại nhé!`;
    }

    return {
      question_id: qObj.question_id,
      score: qScore,
      matched_keywords: matched,
      missing_keywords: missing,
      feedback,
      ideal_answer: qObj.ideal_answer,
      subscores: {
        domain: domainScore,
        caseSolving: caseScore,
        kpiData: kpiScore,
        commStar: starScore
      }
    };
  }

  function recomputeAggregateFromQuestionEvals(qEvals) {
    const src = Array.isArray(qEvals) && qEvals.length ? qEvals : [];
    const avg = fn =>
      src.length ? Math.round(src.reduce((s, item) => s + fn(item), 0) / src.length) : 0;

    const domainKnowledge = avg(e => (e.score > 0 ? e.subscores?.domain ?? e.score : 0));
    const caseStudySolving = avg(e => (e.score > 0 ? e.subscores?.caseSolving ?? e.score : 0));
    const kpiDataThinking = avg(e => (e.score > 0 ? e.subscores?.kpiData ?? e.score : 0));
    const communicationStar = avg(e => (e.score > 0 ? e.subscores?.commStar ?? e.score : 0));

    const totalScore = src.length
      ? Math.round(src.reduce((s, item) => s + (Number(item.score) || 0), 0) / src.length)
      : 0;

    let recommendation = "Consider / Hold";
    if (totalScore >= 85) recommendation = "Strong Hire";
    else if (totalScore >= 72) recommendation = "Proceed to Next Round";
    else if (totalScore < 55) recommendation = "No Hire";

    const allMatched = [];
    const allMissing = [];
    qEvals.forEach(ev => {
      (ev.matched_keywords || []).forEach(k => {
        if (!allMatched.includes(k)) allMatched.push(k);
      });
      (ev.missing_keywords || []).forEach(k => {
        if (!allMissing.includes(k)) allMissing.push(k);
      });
    });

    const strengths = [];
    const weaknesses = [];

    if (allMatched.length > 0) {
      strengths.push(`Vận dụng đúng bản chất các thuật ngữ cốt lõi: ${allMatched.slice(0, 6).join(", ")}.`);
    }
    if (kpiDataThinking >= 75) {
      strengths.push("Phân tích tốt dữ liệu bảng tình huống để đưa ra quyết định điều phối/kho vận định lượng.");
    }
    if (communicationStar >= 75) {
      strengths.push("Cấu trúc trả lời rõ ràng, có trình tự hành động hợp lý theo mô hình STAR.");
    }
    if (!strengths.length) {
      strengths.push("Đã hoàn thành phiên luyện tập và tiếp cận được bài toán thực tế của ngành.");
    }

    if (allMissing.length > 0) {
      weaknesses.push(`Cần bổ sung các thuật ngữ & bước kiểm soát còn thiếu: ${allMissing.slice(0, 6).join(", ")}.`);
    }
    if (kpiDataThinking < 70) {
      weaknesses.push("Nên bấm máy tính và nêu rõ con số cụ thể (%, chi phí, chênh lệch tồn, SLA) trong lời nói.");
    }
    if (!weaknesses.length) {
      weaknesses.push("Phong độ rất tốt — có thể nâng lên cấp độ Senior hoặc thử sức bằng Tiếng Anh.");
    }

    return {
      total_score: totalScore,
      recommendation,
      cheating_risk_level: "Low",
      radar_scores: {
        domain_knowledge: domainKnowledge,
        case_study_solving: caseStudySolving,
        kpi_data_thinking: kpiDataThinking,
        communication_star: communicationStar
      },
      executive_summary: {
        strengths: strengths.slice(0, 3),
        weaknesses: weaknesses.slice(0, 3)
      },
      question_evaluations: qEvals.map(ev => ({
        question_id: ev.question_id,
        score: ev.score,
        matched_keywords: ev.matched_keywords,
        missing_keywords: ev.missing_keywords,
        feedback: ev.feedback,
        ideal_answer: ev.ideal_answer
      }))
    };
  }

  const GEMINI_SCORING_PROMPT = `Bạn là một AI Logistics Mentor & Chuyên gia cấp cao ngành Logistics và Chuỗi cung ứng với 15 năm kinh nghiệm.
Nhiệm vụ của bạn là chấm điểm và sửa bài phỏng vấn cho sinh viên một cách khách quan, sắc bén, bám sát thực tế vận hành tại Việt Nam và quốc tế.
QUY TẮC:
1. Tính total_score (0-100) và 4 trục radar_scores (domain_knowledge, case_study_solving, kpi_data_thinking, communication_star).
2. Phân loại chính xác expected_keywords thành matched_keywords và missing_keywords.
3. Đặt cheating_risk_level = "Low".
4. BẮT BUỘC trả về đúng JSON Schema quy định.`;

  const GEMINI_RESPONSE_SCHEMA = {
    type: "OBJECT",
    required: [
      "total_score",
      "recommendation",
      "cheating_risk_level",
      "radar_scores",
      "executive_summary",
      "question_evaluations"
    ],
    properties: {
      total_score: { type: "INTEGER" },
      recommendation: {
        type: "STRING",
        enum: ["Strong Hire", "Proceed to Next Round", "Consider / Hold", "No Hire"]
      },
      cheating_risk_level: { type: "STRING", enum: ["Low", "Medium", "High"] },
      radar_scores: {
        type: "OBJECT",
        required: ["domain_knowledge", "case_study_solving", "kpi_data_thinking", "communication_star"],
        properties: {
          domain_knowledge: { type: "INTEGER" },
          case_study_solving: { type: "INTEGER" },
          kpi_data_thinking: { type: "INTEGER" },
          communication_star: { type: "INTEGER" }
        }
      },
      executive_summary: {
        type: "OBJECT",
        required: ["strengths", "weaknesses"],
        properties: {
          strengths: { type: "ARRAY", items: { type: "STRING" } },
          weaknesses: { type: "ARRAY", items: { type: "STRING" } }
        }
      },
      question_evaluations: {
        type: "ARRAY",
        items: {
          type: "OBJECT",
          required: ["question_id", "score", "matched_keywords", "missing_keywords", "feedback", "ideal_answer"],
          properties: {
            question_id: { type: "STRING" },
            score: { type: "INTEGER" },
            matched_keywords: { type: "ARRAY", items: { type: "STRING" } },
            missing_keywords: { type: "ARRAY", items: { type: "STRING" } },
            feedback: { type: "STRING" },
            ideal_answer: { type: "STRING" }
          }
        }
      }
    }
  };

  function computeClientCheatingRiskLevel(proctoring) {
    if (state.practiceMode !== "exam") return "Low";
    const tabSwitches = Number(proctoring?.tab_switch_count) || 0;
    const fsExits = Number(proctoring?.fullscreen_exit_count) || 0;
    const pasteDetected = Boolean(proctoring?.paste_detected);
    if (tabSwitches >= 4 || fsExits >= 3 || (pasteDetected && tabSwitches >= 2)) return "High";
    if (tabSwitches >= 2 || fsExits >= 1 || pasteDetected) return "Medium";
    return "Low";
  }

  async function scoreSessionWithGeminiOrFallback(track, level, questions, answersMap) {
    const localQEvals = questions.map((q, idx) =>
      evaluateSingleQuestionLocally(q, answersMap[idx]?.userAnswer || "")
    );
    const localFallbackReport = recomputeAggregateFromQuestionEvals(localQEvals);
    const isExamMode = state.practiceMode === "exam";
    const proctoringPayload = isExamMode
      ? {
          tab_switch_count: Number(state.proctoringLogs?.tabSwitchCount) || 0,
          fullscreen_exit_count: Number(state.proctoringLogs?.fullscreenExitCount) || 0,
          paste_detected: Boolean(state.proctoringLogs?.pasteDetected)
        }
      : { tab_switch_count: 0, fullscreen_exit_count: 0, paste_detected: false };
    const computedRisk = computeClientCheatingRiskLevel(proctoringPayload);
    localFallbackReport.cheating_risk_level = computedRisk;

    const payload = {
      job_title: track.name,
      level,
      scoring_weights: { domain: 35, case_study: 35, communication: 30 },
      proctoring_logs: proctoringPayload,
      questions_and_answers: questions.map((q, idx) => ({
        question_id: q.question_id,
        title: q.title,
        question_text: q.question_text,
        case_study_board: q.case_study_board || undefined,
        expected_keywords: q.expected_keywords,
        candidate_answer: answersMap[idx]?.userAnswer || "(Chưa trả lời)",
        ideal_answer_reference: q.ideal_answer
      }))
    };

    if (window.location.protocol.startsWith("http") && state.aiProvider === "gemini") {
      try {
        const headers = { "Content-Type": "application/json" };
        if (state.geminiApiKey) headers["x-gemini-api-key"] = state.geminiApiKey;
        const r = await fetch("/api/ai/score-session", {
          method: "POST",
          headers,
          body: JSON.stringify(payload)
        });
        if (r.ok) {
          const json = await r.json();
          json.cheating_risk_level = isExamMode
            ? json.cheating_risk_level || computedRisk
            : "Low";
          return json;
        }
      } catch (_) {}
    }

    if (state.aiProvider === "gemini" && state.geminiApiKey) {
      try {
        const resp = await fetch(
          "https://generativelanguage.googleapis.com/v1beta/models/gemini-3.8-flash:generateContent",
          {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
              "x-goog-api-key": state.geminiApiKey
            },
            body: JSON.stringify({
              system_instruction: { parts: [{ text: GEMINI_SCORING_PROMPT }] },
              contents: [
                {
                  role: "user",
                  parts: [{ text: `Chấm điểm phiên luyện tập:\n${JSON.stringify(payload, null, 2)}` }]
                }
              ],
              generationConfig: {
                maxOutputTokens: 8192,
                thinkingConfig: { thinkingLevel: "LOW" },
                responseMimeType: "application/json",
                responseSchema: GEMINI_RESPONSE_SCHEMA
              }
            })
          }
        );
        if (resp.ok) {
          const data = await resp.json();
          const rawText = (data?.candidates?.[0]?.content?.parts || [])
            .filter(p => !p.thought)
            .map(p => p.text || "")
            .join("")
            .trim();
          if (rawText) {
            const parsed = JSON.parse(rawText);
            parsed.cheating_risk_level = computedRisk;
            return parsed;
          }
        }
      } catch (_) {}
    }

    return localFallbackReport;
  }

  async function rescoreSingleQuestionImmediately(qObj, newAnswerText) {
    const localEv = evaluateSingleQuestionLocally(qObj, newAnswerText);
    const trimmed = String(newAnswerText || "").trim();
    if (!trimmed) return localEv;

    // 1. Ưu tiên gọi cổng chấm điểm máy chủ Vercel (/api/ai/score-session) để mọi sinh viên đều dùng được Gemini 3.8 + Kiểm toán số liệu
    if (window.location.protocol.startsWith("http") && state.aiProvider === "gemini") {
      try {
        const track = getActiveTrack();
        const headers = { "Content-Type": "application/json" };
        if (state.geminiApiKey) headers["x-gemini-api-key"] = state.geminiApiKey;
        const resp = await fetch("/api/ai/score-session", {
          method: "POST",
          headers,
          body: JSON.stringify({
            job_title: track?.name || "Logistics Specialist",
            level: state.selectedLevel || "Junior",
            scoring_weights: { domain: 35, case_study: 35, communication: 30 },
            proctoring_logs: { tab_switch_count: 0, fullscreen_exit_count: 0, paste_detected: false },
            questions_and_answers: [
              {
                question_id: qObj.question_id,
                title: qObj.title,
                question_text: qObj.question_text,
                case_study_board: qObj.case_study_board || undefined,
                expected_keywords: qObj.expected_keywords,
                candidate_answer: trimmed,
                ideal_answer_reference: qObj.ideal_answer
              }
            ]
          })
        });
        if (resp.ok) {
          const reportJson = await resp.json();
          const qEv = reportJson?.question_evaluations?.[0];
          if (qEv) {
            const finalScore = Number.isFinite(Number(qEv.score)) ? Number(qEv.score) : localEv.score;
            const rScores = reportJson?.radar_scores || {};
            const pickSub = (val, fallback) =>
              Number.isFinite(Number(val)) && Number(val) >= 0 ? Math.round(Number(val)) : fallback;
            return {
              ...localEv,
              score: finalScore,
              matched_keywords: Array.isArray(qEv.matched_keywords) ? qEv.matched_keywords : localEv.matched_keywords,
              missing_keywords: Array.isArray(qEv.missing_keywords) ? qEv.missing_keywords : localEv.missing_keywords,
              feedback: qEv.feedback || localEv.feedback,
              ideal_answer: qEv.ideal_answer || localEv.ideal_answer,
              subscores: {
                domain: pickSub(rScores.domain_knowledge, finalScore),
                caseSolving: pickSub(rScores.case_study_solving, finalScore),
                kpiData: pickSub(rScores.kpi_data_thinking, finalScore),
                commStar: pickSub(rScores.communication_star, finalScore)
              }
            };
          }
        }
      } catch (_) {}
    }

    // 2. Fallback chạy file:// cục bộ có nhập khóa cá nhân (Gemini 3.8 Flash, không truyền temperature)
    if (state.aiProvider === "gemini" && state.geminiApiKey) {
      try {
        const singleSchema = {
          type: "OBJECT",
          required: ["score", "matched_keywords", "missing_keywords", "feedback"],
          properties: {
            score: { type: "INTEGER" },
            matched_keywords: { type: "ARRAY", items: { type: "STRING" } },
            missing_keywords: { type: "ARRAY", items: { type: "STRING" } },
            feedback: { type: "STRING" }
          }
        };
        const resp = await fetch(
          "https://generativelanguage.googleapis.com/v1beta/models/gemini-3.8-flash:generateContent",
          {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
              "x-goog-api-key": state.geminiApiKey
            },
            body: JSON.stringify({
              system_instruction: {
                parts: [
                  {
                    text: "Bạn là AI Logistics Mentor 15 năm kinh nghiệm. Hãy chấm lại câu trả lời mới của sinh viên theo expected_keywords, số liệu tính toán và cấu trúc STAR. Trả về JSON."
                  }
                ]
              },
              contents: [
                {
                  role: "user",
                  parts: [
                    {
                      text: JSON.stringify({
                        question_id: qObj.question_id,
                        question_text: qObj.question_text,
                        case_study_board: qObj.case_study_board,
                        expected_keywords: qObj.expected_keywords,
                        ideal_answer: qObj.ideal_answer,
                        student_retry_answer: trimmed
                      })
                    }
                  ]
                }
              ],
              generationConfig: {
                maxOutputTokens: 2048,
                thinkingConfig: { thinkingLevel: "LOW" },
                responseMimeType: "application/json",
                responseSchema: singleSchema
              }
            })
          }
        );
        if (resp.ok) {
          const data = await resp.json();
          const txt = (data?.candidates?.[0]?.content?.parts || [])
            .filter(p => !p.thought)
            .map(p => p.text || "")
            .join("")
            .trim();
          if (txt) {
            const parsed = JSON.parse(txt);
            return {
              ...localEv,
              score: Number(parsed.score) || localEv.score,
              matched_keywords: parsed.matched_keywords || localEv.matched_keywords,
              missing_keywords: parsed.missing_keywords || localEv.missing_keywords,
              feedback: parsed.feedback || localEv.feedback
            };
          }
        }
      } catch (_) {}
    }
    return localEv;
  }

  async function finalizeSessionAndOpenReport() {
    stopAllAiSpeech();
    stopMicRecording();
    stopElapsedTimer();

    const pendingInput = el.answerTranscriptInput ? el.answerTranscriptInput.value.trim() : "";

    // Bảo toàn toàn bộ câu trả lời Tầng 1 (primaryDraftByQ) nếu sinh viên bấm Chấm điểm sớm trước khi trả lời Tầng 2
    (state.questionsPlan || []).forEach((_, idx) => {
      if (state.qaAnswersByQ[idx]) return;
      const draft = state.primaryDraftByQ[idx];
      const extraText =
        idx === state.currentQIndex && pendingInput
          ? state.selectedLang === "vi"
            ? applyPhoneticVietlishFix(pendingInput)
            : pendingInput
          : "";

      if (draft && draft.text) {
        const merged = extraText ? `${draft.text}\n[Bổ sung]: ${extraText}` : draft.text;
        state.qaAnswersByQ[idx] = {
          userAnswer: merged,
          audioUrl: draft.audioUrl || "",
          audioDataUrl: draft.audioDataUrl || "",
          latencySec: draft.latencySec || 3.0,
          wordCount: merged.split(/\s+/).filter(Boolean).length
        };
      } else if (extraText) {
        state.qaAnswersByQ[idx] = {
          userAnswer: extraText,
          audioUrl: "",
          audioDataUrl: "",
          latencySec: 3.0,
          wordCount: extraText.split(/\s+/).filter(Boolean).length
        };
      }
    });

    state.isAnalyzing = true;
    saveActiveSessionSnapshot();
    setMentorStageVisual("ai_analyzing", "AI Mentor đang chấm điểm 4 trục và tổng hợp sửa bài...", false);
    const slowScoreTimer = setTimeout(() => {
      if (state.isAnalyzing) {
        showRoomLiveToast(
          "Đang tổng hợp báo cáo chấm điểm chi tiết — bài làm của bạn đã được lưu an toàn, vui lòng giữ trang thêm giây lát...",
          "warn",
          15000
        );
      }
    }, 8500);

    const track = getActiveTrack();
    let reportJson;
    try {
      reportJson = await scoreSessionWithGeminiOrFallback(
        track,
        state.selectedLevel,
        state.questionsPlan,
        state.qaAnswersByQ
      );
    } finally {
      clearTimeout(slowScoreTimer);
    }

    const sessionRecord = {
      sessionId: state.activeSessionId || `sess-${track.id}-${Date.now().toString().slice(-6)}`,
      createdAt: new Date().toLocaleString("vi-VN"),
      createdIso: new Date().toISOString(),
      createdDateIso: getTodayIsoDate(),
      trackId: track.id,
      trackName: track.name,
      trackShort: track.shortTitle,
      level: state.selectedLevel,
      lang: state.selectedLang,
      practiceMode: state.practiceMode || "practice",
      proctoringLogs: state.proctoringLogs || { tabSwitchCount: 0, fullscreenExitCount: 0, pasteDetected: false },
      questions: JSON.parse(JSON.stringify(state.questionsPlan)),
      answers: state.questionsPlan.map((_, idx) => ({
        userAnswer: state.qaAnswersByQ[idx]?.userAnswer || "",
        audioUrl: state.qaAnswersByQ[idx]?.audioUrl || "",
        audioDataUrl: state.qaAnswersByQ[idx]?.audioDataUrl || "",
        latencySec: state.qaAnswersByQ[idx]?.latencySec || 0
      })),
      reportJson
    };

    state.isAnalyzing = false;
    hideRoomLiveToast();
    saveSessionRecord(sessionRecord);
    clearActiveSessionSnapshot();
    state.questionsPlan = [];
    renderResumeSessionBanners();
    renderReportView(sessionRecord);
    switchView("report", `/report/${sessionRecord.sessionId}`);
  }

  // ==================== REPORT VIEW (/report/[sessionId]) ====================
  function renderCircularProgress(score) {
    const safeScore = Math.max(0, Math.min(100, Math.round(Number(score) || 0)));
    if (el.reportTotalScoreNum) el.reportTotalScoreNum.textContent = String(safeScore);
    if (el.reportScoreCircleArc) {
      const radius = 62;
      const circumference = 2 * Math.PI * radius; // ~389.56
      const offset = circumference - (safeScore / 100) * circumference;
      el.reportScoreCircleArc.style.strokeDasharray = `${circumference.toFixed(2)}`;
      requestAnimationFrame(() => {
        el.reportScoreCircleArc.style.strokeDashoffset = `${offset.toFixed(2)}`;
      });
    }
  }

  function buildFourAxisRadarData(radarScores) {
    return [
      { label: "Kiến thức nghiệp vụ", val: Number(radarScores?.domain_knowledge) || 0 },
      { label: "Xử lý tình huống", val: Number(radarScores?.case_study_solving) || 0 },
      { label: "Tư duy KPI/Số liệu", val: Number(radarScores?.kpi_data_thinking) || 0 },
      { label: "Giao tiếp STAR", val: Number(radarScores?.communication_star) || 0 }
    ];
  }

  function buildFourAxisRadarSvg(radarScores) {
    const size = 248;
    const cx = size / 2;
    const cy = size / 2;
    const maxR = 82;
    const axes = buildFourAxisRadarData(radarScores);

    const step = (Math.PI * 2) / 4;
    const start = -Math.PI / 2;
    const pt = (i, pct) => {
      const a = start + i * step;
      const r = (Math.max(0, Math.min(100, pct)) / 100) * maxR;
      return [cx + r * Math.cos(a), cy + r * Math.sin(a)];
    };

    const rings = [25, 50, 75, 100]
      .map(lv => {
        const poly = axes.map((_, i) => pt(i, lv).join(",")).join(" ");
        return `<polygon class="radar-grid-ring" points="${poly}" fill="none" stroke="#E2E8F0" stroke-width="1" />`;
      })
      .join("");

    const lines = axes
      .map((_, i) => {
        const [x, y] = pt(i, 100);
        return `<line class="radar-axis-line" x1="${cx}" y1="${cy}" x2="${x}" y2="${y}" stroke="#CBD5E1" stroke-width="1" />`;
      })
      .join("");

    const labels = axes
      .map((ax, i) => {
        const padX = maxR + 20;
        const padTop = maxR + 24;
        const padBottom = maxR + 26;
        let lx = cx;
        let ly = cy;
        let anchor = "middle";
        if (i === 0) {
          ly = cy - padTop;
          anchor = "middle";
        } else if (i === 1) {
          lx = cx + padX;
          anchor = "start";
        } else if (i === 2) {
          ly = cy + padBottom;
          anchor = "middle";
        } else {
          lx = cx - padX;
          anchor = "end";
        }
        return `<text class="radar-axis-label" x="${lx}" y="${ly}" fill="#142B4A" font-size="12" font-weight="700" text-anchor="${anchor}" dominant-baseline="middle">${ax.label} (${ax.val})</text>`;
      })
      .join("");

    const dataPoly = axes.map((ax, i) => pt(i, ax.val).join(",")).join(" ");
    const dots = axes
      .map((ax, i) => {
        const [px, py] = pt(i, ax.val);
        return `<circle cx="${px}" cy="${py}" r="4.8" fill="#2877C7" stroke="#FFFFFF" stroke-width="1.8" />`;
      })
      .join("");

    return `
      <svg width="${size + 316}" height="${size + 76}" viewBox="-158 -38 ${size + 316} ${
      size + 76
    }" style="max-width:100%; height:auto; overflow:visible;">
        ${rings}
        ${lines}
        <polygon points="${dataPoly}" fill="rgba(40, 119, 199, 0.16)" stroke="#2877C7" stroke-width="2.4" />
        ${dots}
        ${labels}
      </svg>
    `;
  }

  function buildRadarBarsHtml(radarScores) {
    return buildFourAxisRadarData(radarScores)
      .map(
        ax => `
        <div class="r-bar-item">
          <div class="r-bar-top">
            <span>${ax.label}</span>
            <span style="color:#2877C7;">${ax.val}/100</span>
          </div>
          <div class="r-bar-track">
            <div class="r-bar-fill" style="width:${Math.max(0, Math.min(100, ax.val))}%;"></div>
          </div>
        </div>
      `
      )
      .join("");
  }

  function renderFourAxisRadarChart(radarScores) {
    if (el.reportRadarMount) {
      el.reportRadarMount.innerHTML = buildFourAxisRadarSvg(radarScores);
    }
    if (el.reportRadarBarsMount) {
      el.reportRadarBarsMount.innerHTML = buildRadarBarsHtml(radarScores);
    }
  }

  function renderReportOverviewSummary(sessionObj) {
    const r = sessionObj.reportJson;
    if (el.reportSessionIdBadge) el.reportSessionIdBadge.textContent = `/report/${sessionObj.sessionId}`;
    if (el.reportTrackBadge) el.reportTrackBadge.textContent = sessionObj.trackShort || sessionObj.trackName;
    if (el.reportLevelBadge) el.reportLevelBadge.textContent = sessionObj.level;
    if (el.reportTimestampSub) {
      el.reportTimestampSub.textContent = `Hoàn thành lúc ${sessionObj.createdAt} · Chuyên ngành: ${sessionObj.trackName}`;
    }

    const recMap = {
      "Strong Hire": "Xuất sắc! Phản xạ thực chiến tiệm cận chuẩn Chuyên gia",
      "Proceed to Next Round": "Rất tốt! Đủ năng lực vượt qua vòng phỏng vấn chuyên môn",
      "Consider / Hold": "Khá tiềm năng — Hãy thử trả lời lại để bổ sung các từ khóa còn thiếu",
      "No Hire": "Khởi đầu tốt — Tham khảo gợi ý chuyên gia bên dưới và thử trả lời lại nhé"
    };
    if (el.reportRecommendationTitle) {
      el.reportRecommendationTitle.textContent =
        recMap[r.recommendation] || recMap["Proceed to Next Round"];
    }

    renderCircularProgress(r.total_score);
    renderFourAxisRadarChart(r.radar_scores || {});

    const strengths = r.executive_summary?.strengths || [];
    const weaknesses = r.executive_summary?.weaknesses || [];
    if (el.reportExecSummaryBox) {
      el.reportExecSummaryBox.innerHTML = `
        <div class="exec-box exec-strengths">
          <h4>Điểm mạnh đã thể hiện</h4>
          <ul>${strengths.map(s => `<li>${escapeHtml(s)}</li>`).join("")}</ul>
        </div>
        <div class="exec-box exec-weaknesses">
          <h4>Điểm cần trau dồi thêm</h4>
          <ul>${weaknesses.map(w => `<li>${escapeHtml(w)}</li>`).join("")}</ul>
        </div>
      `;
    }

    if (el.rawJsonPre) {
      el.rawJsonPre.textContent = JSON.stringify(r, null, 2);
    }
  }

  function computeVoiceDeliveryMetrics(sessionObj) {
    const answers = sessionObj.answers || [];
    const answered = answers.filter(a => (a?.userAnswer || "").trim().length > 0);
    const combinedText = answered.map(a => a.userAnswer).join(" ").trim();
    const totalWords = combinedText ? combinedText.split(/\s+/).filter(Boolean).length : 0;

    let totalLatencySec = answered.reduce((acc, a) => acc + (Number(a?.latencySec) || 0), 0);
    if (!totalLatencySec && sessionObj.durationSec) {
      totalLatencySec = Math.max(15, Number(sessionObj.durationSec) * 0.55);
    }
    const effectiveMinutes = Math.max(0.25, totalLatencySec / 60);
    const wpm = totalWords > 0 ? Math.min(260, Math.max(35, Math.round(totalWords / effectiveMinutes))) : 0;

    const fillerRegex =
      /\b(ờ+|à+|ừm+|kiểu như|nói chung là|thực ra thì|cái gì nhỉ|uh+|um+|like|you know)\b|那个|就是|然后/gi;
    const fillerMatches = combinedText.match(fillerRegex) || [];
    const fillerCount = fillerMatches.length;

    let paceLabel = "Chưa có dữ liệu";
    let paceClass = "warn";
    if (wpm > 0) {
      if (wpm < 90) {
        paceLabel = "Hơi chậm";
        paceClass = "warn";
      } else if (wpm <= 155) {
        paceLabel = "Chuẩn tự nhiên";
        paceClass = "good";
      } else {
        paceLabel = "Hơi nhanh";
        paceClass = "warn";
      }
    }

    const fillerLabel = fillerCount <= 2 ? "Trôi chảy" : fillerCount <= 6 ? "Khá ổn" : "Cần giảm từ đệm";
    const fillerClass = fillerCount <= 2 ? "good" : "warn";
    const avgWordsPerQ = answered.length > 0 ? Math.round(totalWords / answered.length) : 0;

    let coachingTip =
      "Hãy giữ nhịp nói ổn định 110–145 từ/phút, nhấn mạnh con số KPI và hạn chế ngắt quãng giữa các ý S-T-A-R.";
    if (wpm > 155) {
      coachingTip =
        "Tốc độ nói của bạn hơi nhanh (" + wpm + " WPM). Hãy ngắt nhịp 0,5 giây sau mỗi con số hoặc kết quả để người nghe dễ nắm bắt.";
    } else if (wpm > 0 && wpm < 90) {
      coachingTip =
        "Nhịp nói hơi chậm (" + wpm + " WPM). Bạn có thể chuẩn bị sẵn dàn ý S-T-A-R ngắn gọn để trả lời dứt khoát hơn.";
    } else if (fillerCount >= 5) {
      coachingTip =
        "Phát hiện " + fillerCount + " lần dùng từ đệm (ờ, à, kiểu như...). Hãy thay khoảng ngập ngừng bằng im lặng 0,5 giây sẽ chuyên nghiệp hơn rất nhiều.";
    }

    return { wpm, paceLabel, paceClass, fillerCount, fillerLabel, fillerClass, totalWords, avgWordsPerQ, coachingTip };
  }

  function buildScoreJourneySvg(questions, qEvals) {
    if (!questions.length) {
      return `<p style="font-size:0.82rem; color:#64748B;">Chưa có dữ liệu câu hỏi.</p>`;
    }
    const points = questions.map((qObj, idx) => {
      const ev = qEvals.find(item => item.question_id === qObj.question_id) || qEvals[idx] || {};
      return {
        label: `Câu ${idx + 1}`,
        score: Math.max(0, Math.min(100, Number(ev.score) || 0))
      };
    });

    const w = 440;
    const h = 175;
    const padL = 44;
    const padR = 24;
    const padT = 24;
    const padB = 34;
    const plotW = w - padL - padR;
    const plotH = h - padT - padB;

    const coords = points.map((pt, i) => {
      const x =
        points.length === 1
          ? padL + plotW / 2
          : padL + (i / (points.length - 1)) * plotW;
      const y = padT + ((100 - pt.score) / 100) * plotH;
      return { ...pt, x, y };
    });

    const polylinePts = coords.map(c => `${c.x.toFixed(1)},${c.y.toFixed(1)}`).join(" ");
    const gridLines = [0, 50, 80, 100]
      .map(val => {
        const y = padT + ((100 - val) / 100) * plotH;
        return `
          <line class="journey-grid-line" x1="${padL}" y1="${y.toFixed(1)}" x2="${w - padR}" y2="${y.toFixed(1)}" stroke="#E2E8F0" stroke-dasharray="${val === 80 ? "4 3" : "none"}" stroke-width="1"/>
          <text class="journey-y-label" x="${padL - 8}" y="${(y + 3).toFixed(1)}" text-anchor="end" font-size="10" fill="#64748B">${val}</text>
        `;
      })
      .join("");

    const dots = coords
      .map(c => {
        const color = c.score >= 80 ? "#059669" : c.score >= 60 ? "#2877C7" : "#DC2626";
        return `
          <circle cx="${c.x.toFixed(1)}" cy="${c.y.toFixed(1)}" r="6" fill="${color}" stroke="#FFFFFF" stroke-width="2"/>
          <text class="journey-score-label" x="${c.x.toFixed(1)}" y="${(c.y - 10).toFixed(1)}" text-anchor="middle" font-size="11" font-weight="800" fill="#142B4A">${c.score}</text>
          <text class="journey-x-label" x="${c.x.toFixed(1)}" y="${h - 10}" text-anchor="middle" font-size="11" font-weight="700" fill="#475569">${c.label}</text>
        `;
      })
      .join("");

    return `
      <div class="score-journey-svg-wrap">
        <svg viewBox="0 0 ${w} ${h}" width="100%" height="175" role="img" aria-label="Biểu đồ Score Journey qua từng câu">
          ${gridLines}
          ${points.length > 1 ? `<polyline fill="none" stroke="#2877C7" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" points="${polylinePts}"/>` : ""}
          ${dots}
        </svg>
      </div>
    `;
  }

  function renderReportView(sessionObj) {
    state.currentReportSession = sessionObj;
    renderReportOverviewSummary(sessionObj);

    const questions = sessionObj.questions || [];
    const qEvals = sessionObj.reportJson?.question_evaluations || [];

    const voiceMount = document.getElementById("reportVoiceDeliveryMount");
    if (voiceMount) {
      const vm = computeVoiceDeliveryMetrics(sessionObj);
      voiceMount.innerHTML = `
        <div class="voice-metrics-grid tabular-nums">
          <div class="voice-metric-box">
            <span class="voice-metric-label">Tốc độ nói</span>
            <strong class="voice-metric-val">${vm.wpm > 0 ? `${vm.wpm} WPM` : "—"}</strong>
            <span class="voice-metric-badge ${vm.paceClass}">${vm.paceLabel}</span>
          </div>
          <div class="voice-metric-box">
            <span class="voice-metric-label">Từ đệm / ngập ngừng</span>
            <strong class="voice-metric-val">${vm.fillerCount} lần</strong>
            <span class="voice-metric-badge ${vm.fillerClass}">${vm.fillerLabel}</span>
          </div>
          <div class="voice-metric-box">
            <span class="voice-metric-label">Độ dài trung bình</span>
            <strong class="voice-metric-val">${vm.avgWordsPerQ} từ/câu</strong>
            <span class="voice-metric-badge ${vm.avgWordsPerQ >= 35 ? "good" : "warn"}">${vm.avgWordsPerQ >= 35 ? "Đủ ý" : "Hơi ngắn"}</span>
          </div>
        </div>
        <div class="voice-delivery-tip">${escapeHtml(vm.coachingTip)}</div>
      `;
    }

    const printStudentEl = document.getElementById("printLmsStudentMeta");
    const printSessEl = document.getElementById("printLmsSessionMeta");
    const prof = state.studentProfile || {};
    if (printStudentEl) {
      printStudentEl.textContent = `Sinh viên: ${prof.name || "Chưa nhập"} • MSSV: ${prof.mssv || "--"} • Lớp: ${prof.classCode || "LOGI-K22A"}`;
    }
    if (printSessEl) {
      printSessEl.textContent = `Ngành: ${sessionObj.trackShort || sessionObj.trackId} (${sessionObj.level || "Junior"}) • Mã phiên: ${sessionObj.sessionId} • ${sessionObj.createdAt || getTodayIsoDate()}`;
    }

    const journeyMount = document.getElementById("reportScoreJourneyMount");
    if (journeyMount) {
      journeyMount.innerHTML = buildScoreJourneySvg(questions, qEvals);
    }

    if (el.reportAiAdviceMount) {
      el.reportAiAdviceMount.innerHTML = questions
        .map((qObj, idx) => {
          const ev =
            qEvals.find(item => item.question_id === qObj.question_id) ||
            qEvals[idx] || {};
          const qScore = Number(ev.score) || 0;
          const fb = ev.feedback || "Chưa có nhận xét chi tiết cho câu hỏi này.";
          const ideal = ev.ideal_answer || qObj.ideal_answer || "";
          const idealSnippet = ideal.length > 190 ? `${ideal.slice(0, 190)}...` : ideal;

          return `
            <div class="ai-advice-item-card">
              <div class="ai-advice-q-badge">
                <span>Câu ${idx + 1} · ${escapeHtml(qObj.title || "Tình huống thực tế")}</span>
                <span class="tabular-nums">${qScore}/100</span>
              </div>
              <div class="ai-advice-text">${escapeHtml(fb)}</div>
              ${
                idealSnippet
                  ? `<div class="ai-advice-tip"><strong>Hướng trả lời tối ưu:</strong> ${escapeHtml(idealSnippet)}</div>`
                  : ""
              }
            </div>
          `;
        })
        .join("");
    }

    if (!el.reportQuestionsMount) return;

    el.reportQuestionsMount.innerHTML = questions
      .map((qObj, idx) => {
        const ans = sessionObj.answers?.[idx] || { userAnswer: "" };
        const ev =
          qEvals.find(item => item.question_id === qObj.question_id) ||
          qEvals[idx] || {
            question_id: qObj.question_id,
            score: 0,
            matched_keywords: [],
            missing_keywords: qObj.expected_keywords || [],
            feedback: "",
            ideal_answer: qObj.ideal_answer
          };

        const qScore = Number(ev.score) || 0;
        const scoreStyle =
          qScore >= 80
            ? "background:#ECFDF5; color:#047857; border:1px solid #6EE7B7;"
            : qScore >= 60
            ? "background:#EEF2FF; color:#4F46E5; border:1px solid #C7D2FE;"
            : "background:#FFF1F2; color:#BE123C; border:1px solid #FECDD3;";

        const matchedTags = (ev.matched_keywords || [])
          .map(k => `<span class="kw-tag kw-matched">${ICONS.check} <span>${escapeHtml(k)}</span></span>`)
          .join("");
        const missingTags = (ev.missing_keywords || [])
          .map(k => `<span class="kw-tag kw-missing">${ICONS.cross} <span>${escapeHtml(k)}</span></span>`)
          .join("");

        const audioSrc = ans.audioUrl || ans.audioDataUrl || "";
        const audioBlock = audioSrc
          ? `<div class="audio-playback-bar" style="margin-top:0.55rem;">
               <span class="audio-rec-label" style="font-size:0.72rem; font-weight:700;">Bản thu âm:</span>
               <audio controls preload="metadata" src="${escapeHtml(audioSrc)}"></audio>
             </div>`
          : "";

        return `
          <article class="q-eval-card" data-q-card="${idx}">
            <div class="q-eval-top">
              <div class="q-eval-title-wrap">
                <span class="room-domain-pill">Câu ${idx + 1} · ${escapeHtml(qObj.question_id)}</span>
                <strong style="font-size:0.96rem;">${escapeHtml(qObj.title)}</strong>
              </div>
              <span class="q-score-pill" id="qScoreBadge_${idx}" style="${scoreStyle}">${qScore} / 100</span>
            </div>

            <div class="q-prompt-box">
              Đề bài: "${escapeHtml(qObj.question_text)}"
            </div>

            <div class="q-feedback-banner" id="qFeedbackBox_${idx}">
              <strong>Nhận xét của AI Mentor:</strong> ${escapeHtml(ev.feedback)}
            </div>

            <div class="keywords-audit-row" id="qKeywordsRow_${idx}">
              <span style="font-size:0.75rem; font-weight:700; color:var(--text-muted);">Từ khóa chuyên ngành:</span>
              ${matchedTags || `<span class="kw-tag kw-missing">Chưa khớp từ khóa mục tiêu</span>`}
              ${missingTags}
            </div>

            <div class="side-by-side-answers">
              <div class="ans-pane ans-student">
                <div class="ans-pane-head">Câu trả lời của bạn</div>
                <div id="qStudentAnsText_${idx}" style="white-space:pre-line;">${
                  ans.userAnswer
                    ? escapeHtml(ans.userAnswer)
                    : `<em style="color:var(--text-muted);">(Chưa trả lời câu hỏi này)</em>`
                }</div>
                ${audioBlock}
              </div>

              <div class="ans-pane ans-expert">
                <div class="ans-pane-head">Gợi ý trả lời chuẩn chuyên gia</div>
                <div style="white-space:pre-line;">${escapeHtml(ev.ideal_answer || qObj.ideal_answer)}</div>
              </div>
            </div>

            <div class="q-eval-footer no-print">
              <span style="font-size:0.77rem; color:var(--text-muted);">
                ${
                  (ev.missing_keywords || []).length > 0
                    ? "Bổ sung các thẻ từ khóa còn thiếu hoặc quay lại Phòng Live để luyện nói lại câu này."
                    : "Bạn đã đạt đủ từ khóa trọng tâm! Có thể luyện nói lại để cải thiện nhịp nói &amp; sự trôi chảy."
                }
              </span>
              <div class="q-eval-footer-actions">
                <button type="button" class="btn-retry-room-live" data-jump-room-retry="${idx}">
                  ${ICONS.micSm}
                  <span>Luyện nói lại trong Phòng Live</span>
                </button>
                <button type="button" class="btn-retry-inline" data-open-retry="${idx}">
                  ${ICONS.refresh}
                  <span>Thử trả lời lại câu này</span>
                </button>
              </div>
            </div>

            <div class="inline-retry-studio no-print" id="retryStudio_${idx}">
              <div class="inline-retry-toolbar">
                <strong class="inline-retry-heading" style="font-size:0.84rem;">Luyện trả lời lại Câu ${idx + 1}</strong>
                <button type="button" class="btn-mic" data-retry-mic="${idx}">
                  Ghi âm giọng nói
                </button>
              </div>
              <textarea
                class="inline-retry-textarea"
                id="retryInput_${idx}"
                placeholder="Bấm 'Ghi âm giọng nói' hoặc viết lại câu trả lời hoàn chỉnh hơn tại đây..."
              >${escapeHtml(ans.userAnswer || "")}</textarea>
              <div style="display:flex; justify-content:flex-end; gap:0.5rem;">
                <button type="button" class="btn-ghost-sm" data-cancel-retry="${idx}">Đóng</button>
                <button type="button" class="btn-primary-cta" data-submit-retry="${idx}">
                  Chấm điểm lại ngay
                </button>
              </div>
            </div>
          </article>
        `;
      })
      .join("");

    el.reportQuestionsMount.querySelectorAll("[data-jump-room-retry]").forEach(btn => {
      btn.addEventListener("click", () => {
        const idx = parseInt(btn.getAttribute("data-jump-room-retry"), 10);
        const sourceQuestions = Array.isArray(sessionObj?.questions) ? sessionObj.questions : [];
        if (Number.isNaN(idx) || !sourceQuestions[idx]) return;

        unlockAudioPlayback();
        if (sessionObj.trackId && DATA.tracks.some(t => t.id === sessionObj.trackId)) {
          state.selectedTrackId = sessionObj.trackId;
        }
        state.selectedLevel = sessionObj.level || state.selectedLevel || "Junior";
        state.selectedLang = sessionObj.lang || state.selectedLang || "vi";
        state.practiceMode = sessionObj.practiceMode === "exam" ? "exam" : "practice";
        if (typeof window.__applyPracticeModeUI === "function") {
          window.__applyPracticeModeUI(state.practiceMode);
        }

        const track = getActiveTrack();
        state.activeSessionId = `sess-${track.id}-${Date.now().toString().slice(-6)}`;
        state.questionsPlan = JSON.parse(JSON.stringify(sourceQuestions));
        state.currentQIndex = idx;
        state.hasAskedFollowUpByQ = {};
        state.lastFollowupQuestionByQ = {};
        state.primaryDraftByQ = {};
        state.qaAnswersByQ = {};
        (sessionObj.answers || []).forEach((a, i) => {
          if (i !== idx && a && a.userAnswer) {
            state.qaAnswersByQ[i] = {
              userAnswer: a.userAnswer,
              audioUrl: "",
              audioDataUrl: a.audioDataUrl || "",
              latencySec: a.latencySec || 3.0,
              wordCount: String(a.userAnswer).split(/\s+/).filter(Boolean).length
            };
          }
        });
        state.proctoringLogs = { tabSwitchCount: 0, fullscreenExitCount: 0, pasteDetected: false };

        applyRoomHeaderMeta();
        switchView("interview", "/interview");
        startElapsedTimer(0);
        loadQuestionIntoRoom(idx, true, "", "", {
          restoredDraftInput: sessionObj.answers?.[idx]?.userAnswer || ""
        });
      });
    });

    el.reportQuestionsMount.querySelectorAll("[data-open-retry]").forEach(btn => {
      btn.addEventListener("click", () => {
        const idx = parseInt(btn.getAttribute("data-open-retry"), 10);
        const studio = document.getElementById(`retryStudio_${idx}`);
        if (studio) {
          studio.classList.toggle("open");
          const inp = document.getElementById(`retryInput_${idx}`);
          if (studio.classList.contains("open") && inp) inp.focus();
        }
      });
    });

    el.reportQuestionsMount.querySelectorAll("[data-cancel-retry]").forEach(btn => {
      btn.addEventListener("click", () => {
        const idx = parseInt(btn.getAttribute("data-cancel-retry"), 10);
        stopMicRecording();
        document.getElementById(`retryStudio_${idx}`)?.classList.remove("open");
      });
    });

    el.reportQuestionsMount.querySelectorAll("[data-retry-mic]").forEach(btn => {
      btn.addEventListener("click", () => {
        const idx = parseInt(btn.getAttribute("data-retry-mic"), 10);
        const inp = document.getElementById(`retryInput_${idx}`);
        toggleMicForTextarea(inp, btn);
      });
    });

    el.reportQuestionsMount.querySelectorAll("[data-submit-retry]").forEach(btn => {
      btn.addEventListener("click", async () => {
        const idx = parseInt(btn.getAttribute("data-submit-retry"), 10);
        const inp = document.getElementById(`retryInput_${idx}`);
        if (!inp) return;

        const isRecordingThisRetry =
          state.isMicRecording && state.activeMicTargetTextarea === inp;
        const recAudio = isRecordingThisRetry
          ? await stopAndCollectRecordedAudio()
          : { audioUrl: "", audioDataUrl: "" };
        stopMicRecording();

        let rawRetryVal = inp.value.trim();
        const qObj = sessionObj.questions[idx];
        btn.disabled = true;
        btn.textContent = "Đang chấm lại...";

        if (!rawRetryVal && recAudio.audioDataUrl) {
          try {
            const turnRes = await runGeminiVoiceTurn(recAudio.audioDataUrl, "", qObj, idx);
            if (turnRes && turnRes.transcript && turnRes.transcript.trim()) {
              rawRetryVal = turnRes.transcript.trim();
              inp.value = rawRetryVal;
            }
          } catch (_) {}
        }

        if (!rawRetryVal) {
          btn.disabled = false;
          btn.textContent = "Chấm điểm lại ngay";
          inp.focus();
          return;
        }

        const fixedRetryText =
          sessionObj.lang === "vi" ? applyPhoneticVietlishFix(rawRetryVal) : rawRetryVal;
        inp.value = fixedRetryText;

        const updatedSingleEval = await rescoreSingleQuestionImmediately(qObj, fixedRetryText);

        sessionObj.answers[idx] = {
          userAnswer: fixedRetryText,
          audioUrl: recAudio.audioUrl || "",
          audioDataUrl: recAudio.audioDataUrl || "",
          latencySec: 2.5
        };

        const mergedEvals = sessionObj.questions.map((q, i) => {
          if (i === idx) return updatedSingleEval;
          const existingSchemaEv =
            sessionObj.reportJson.question_evaluations.find(e => e.question_id === q.question_id) ||
            sessionObj.reportJson.question_evaluations[i];
          const fallbackLocal = evaluateSingleQuestionLocally(q, sessionObj.answers[i]?.userAnswer || "");
          return existingSchemaEv ? { ...fallbackLocal, ...existingSchemaEv } : fallbackLocal;
        });

        sessionObj.reportJson = recomputeAggregateFromQuestionEvals(mergedEvals);
        saveSessionRecord(sessionObj);
        renderReportView(sessionObj);
      });
    });
  }

  // ==================== HISTORY MODAL ====================
  function renderHistoryModalList() {
    if (!el.historySessionsList) return;
    const list = getSavedSessions();
    if (!list.length) {
      el.historySessionsList.innerHTML = `
        <div style="text-align:center; padding:2.2rem 1rem; color:var(--text-muted); font-size:0.88rem;">
          Chưa có buổi luyện tập nào được lưu. Hãy chọn một chuyên ngành ở Trang chủ để bắt đầu buổi tập đầu tiên.
        </div>
      `;
      return;
    }

    el.historySessionsList.innerHTML = list
      .map(s => {
        const sc = Number((s.reportJson || s.evaluation)?.total_score) || 0;
        const color = sc >= 80 ? "#059669" : sc >= 65 ? "#2877C7" : "#E11D48";
        const scoreCls = sc >= 80 ? "history-score-high" : sc >= 65 ? "history-score-mid" : "history-score-low";
        return `
          <div class="history-item-card" data-open-sess="${escapeHtml(s.sessionId)}">
            <div>
              <div style="display:flex; gap:0.4rem; align-items:center; flex-wrap:wrap; margin-bottom:0.2rem;">
                <span class="room-domain-pill">${escapeHtml(s.trackShort || s.trackName)}</span>
                <span class="room-level-pill">${escapeHtml(s.level)}</span>
                <span style="font-size:0.74rem; color:var(--text-muted);">${escapeHtml(s.createdAt)}</span>
              </div>
              <div style="font-size:0.83rem; font-weight:700; color:var(--text-primary);">
                Phiên: <code>/report/${escapeHtml(s.sessionId)}</code>
              </div>
            </div>
            <div style="text-align:right;">
              <div class="tabular-nums ${scoreCls}" style="font-size:1.35rem; font-weight:800; color:${color};">${sc}/100</div>
              <span class="history-open-link" style="font-size:0.73rem; font-weight:700; color:var(--indigo-600);">Mở báo cáo →</span>
            </div>
          </div>
        `;
      })
      .join("");

    el.historySessionsList.querySelectorAll("[data-open-sess]").forEach(card => {
      card.addEventListener("click", () => {
        const id = card.getAttribute("data-open-sess");
        const found = list.find(x => x.sessionId === id);
        if (found) {
          el.historyModal?.classList.remove("open");
          renderReportView(found);
          switchView("report", `/report/${found.sessionId}`);
        }
      });
    });
  }

  // ==================== TEACHER PORTAL (/teacher) ====================
  const KNOWLEDGE_GAP_HINTS = {
    "Quarantine": "Nhắc SV quy tắc khóa mã SKU & tách khu cách ly hàng cận date trước khi kiểm đếm.",
    "Audit Trail": "Hướng dẫn SV truy xuất lịch sử giao dịch WMS để tìm nguyên nhân gốc rễ.",
    "Cycle Count": "Ôn tập phương pháp kiểm kê vòng quay định kỳ không cần dừng kho.",
    "Cost per Drop": "Cho SV thực hành lại công thức chia tổng chi phí tuyến cho số điểm giao thành công.",
    "Giờ cấm tải": "Cập nhật lại khung giờ cấm tải xe >2.5 tấn tại TP.HCM & Hà Nội.",
    "Load Factor": "Nhắc cách tính hệ số lấp đầy trọng tải (kg) và thể tích (CBM).",
    "Safety Buffer": "Giải thích công thức tồn kho đệm (ATP) khi chạy Flash Sale đa sàn.",
    "Safety Stock": "Ôn lại công thức tồn kho an toàn và điểm đặt hàng lại (ROP) khi Lead Time biến động.",
    "Overselling": "Giải thích cơ chế khóa tồn kho khả dụng (ATP) thời gian thực để chống bán vượt tồn đa sàn.",
    "DEM/DET": "Phân biệt rõ phí lưu bãi (DEM) và lưu vỏ container (DET) khi chậm thông quan.",
    "C/O Form E": "Hướng dẫn nghiệp vụ đăng ký nợ C/O trên VNACCS để giải phóng hàng trước và hoàn thuế trong 30 ngày.",
    "Local Charges": "Phân biệt nghĩa vụ trả Ocean Freight (Consignee) và Local Charges đầu xuất (Shipper) theo FOB.",
    "THC": "Nhắc rõ THC là phụ phí xếp dỡ container tại cảng thuộc nhóm Local Charges.",
    "CIC": "Giải thích phụ phí mất cân đối vỏ container (CIC) thường tăng cao vào mùa cao điểm xuất khẩu.",
    "MAWB / HAWB": "Phân biệt vận đơn chủ MAWB (hãng bay cấp cho Forwarder) và vận đơn thứ cấp HAWB (Forwarder cấp cho Shipper).",
    "CW 200 kg": "Ôn lại quy đổi IATA hàng Air: VW = (Dài × Rộng × Cao cm) / 6000 và lấy CW = max(GW, VW).",
    "SCSC": "Nhắc SV nhớ 2 kho hàng không tại Tân Sơn Nhất: SCSC (kho tư nhân) và TCS (kho nhà nước).",
    "VGM": "Nhấn mạnh hạn nộp phiếu xác nhận khối lượng toàn phần trước giờ Cut-off.",
    "Root Cause Analysis": "Rèn tư duy 5-Why tìm nguyên nhân gốc thay vì chỉ xử lý bề mặt."
  };

  const TEACHER_GRADE_OVERRIDES_KEY = "logimentor_grade_overrides_v1";
  const TEACHER_ASSIGNMENTS_KEY = "logimentor_assignments_v1";

  function getSavedTeacherAssignments() {
    try {
      const raw = localStorage.getItem(TEACHER_ASSIGNMENTS_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) return parsed;
      }
    } catch (_) {}
    return [];
  }

  function saveTeacherAssignments(list) {
    try {
      localStorage.setItem(TEACHER_ASSIGNMENTS_KEY, JSON.stringify(list || []));
    } catch (_) {}
  }

  function renderTeacherAssignmentsList() {
    const listEl = document.getElementById("teacherAssignmentsList");
    const badgeEl = document.getElementById("teacherAssignmentCountBadge");
    if (!listEl) return;
    const list = getSavedTeacherAssignments();
    if (badgeEl) badgeEl.textContent = `${list.length} mã bài tập`;

    if (!list.length) {
      listEl.innerHTML = `<div class="teacher-saved-empty">Chưa có mã bài tập nào. Tạo mã (VD: TUAN4-TMS) để giao bài nhanh cho cả lớp và đồng bộ lên Cloud.</div>`;
      return;
    }

    listEl.innerHTML = list
      .map(item => {
        const track = getTrackById(item.trackId);
        const modeLabel = item.practiceMode === "exam" ? "Thực chiến" : "Luyện tập";
        const entryLabel = item.startMode === "case_first" ? "Vào thẳng Case Study" : "Trọn bộ 3 câu";
        return `
          <div class="teacher-saved-item">
            <div class="teacher-saved-item-top">
              <div>
                <div class="teacher-saved-title">
                  <span class="ts-pill-tag tabular-nums">${escapeHtml(item.code)}</span>
                  ${escapeHtml(item.title)}
                </div>
                <div class="teacher-saved-meta">
                  <span>${escapeHtml(track?.shortTitle || item.trackId)}</span>
                  <span>· ${escapeHtml(item.level || "Junior")}</span>
                  <span class="inline-icon-label">· ${getLangFlagSvg(item.lang || "vi")}</span>
                  <span>· ${modeLabel}</span>
                  <span>· ${entryLabel}</span>
                </div>
              </div>
              <div class="teacher-saved-item-actions">
                <button type="button" class="btn-ts-mini" data-copy-asgn="${escapeHtml(item.code)}">Copy mã</button>
                <button type="button" class="btn-ts-mini danger" data-del-asgn="${escapeHtml(item.id)}">Xóa</button>
              </div>
            </div>
          </div>
        `;
      })
      .join("");

    listEl.querySelectorAll("[data-copy-asgn]").forEach(btn => {
      btn.addEventListener("click", () => {
        const code = btn.getAttribute("data-copy-asgn") || "";
        if (navigator.clipboard && code) {
          navigator.clipboard.writeText(code);
          btn.textContent = "Đã Copy ✓";
          setTimeout(() => {
            btn.textContent = "Copy mã";
          }, 1500);
        }
      });
    });

    listEl.querySelectorAll("[data-del-asgn]").forEach(btn => {
      btn.addEventListener("click", async () => {
        const id = btn.getAttribute("data-del-asgn");
        const updated = getSavedTeacherAssignments().filter(x => x.id !== id);
        saveTeacherAssignments(updated);
        renderTeacherAssignmentsList();
        await pushTeacherContentToCloud("delete", { targetId: id });
      });
    });
  }

  function applyAssignmentCodeInQuickStart(rawCode) {
    const code = String(rawCode || "").trim().toUpperCase();
    const statusEl = document.getElementById("qsAssignmentStatus");
    if (!code) {
      if (statusEl) {
        statusEl.textContent = "Vui lòng nhập mã bài tập do Giảng viên cung cấp.";
        statusEl.className = "qs-assignment-status err";
      }
      return false;
    }

    const found = getSavedTeacherAssignments().find(
      a => String(a.code || "").trim().toUpperCase() === code
    );
    if (!found) {
      if (statusEl) {
        statusEl.textContent = `Không tìm thấy mã "${code}". Hãy kiểm tra lại hoặc bấm Đồng bộ mới nhất.`;
        statusEl.className = "qs-assignment-status err";
      }
      return false;
    }

    // Chuyển đúng chuyên ngành, cấp độ, ngôn ngữ, chế độ & lộ trình
    if (found.trackId && getTrackById(found.trackId)) {
      openQuickStartModal(found.trackId);
      const inputEl = document.getElementById("qsAssignmentCodeInput");
      if (inputEl) inputEl.value = code;
    }
    state.selectedLevel = found.level || "Junior";
    state.selectedLang = found.lang || "vi";
    state.startMode =
      found.startMode === "case_first" || found.startMode === "case_direct" ? "case_first" : "full";
    state.practiceMode = found.practiceMode === "exam" ? "exam" : "practice";

    const viewInterview = document.getElementById("view-interview");
    const btnModePractice = document.getElementById("btnModePractice");
    const btnModeExam = document.getElementById("btnModeExam");
    if (viewInterview) viewInterview.classList.toggle("exam-mode-active", state.practiceMode === "exam");
    if (btnModePractice) btnModePractice.classList.toggle("active", state.practiceMode === "practice");
    if (btnModeExam) btnModeExam.classList.toggle("active", state.practiceMode === "exam");

    if (el.qsLevelGroup) {
      el.qsLevelGroup.querySelectorAll("[data-level]").forEach(b => {
        b.classList.toggle("active", b.getAttribute("data-level") === state.selectedLevel);
      });
    }
    if (el.qsLangGroup) {
      syncLanguageSelectionUI(state.selectedLang);
    }
    if (el.qsStartModeGroup) {
      el.qsStartModeGroup.querySelectorAll("[data-start-mode]").forEach(b => {
        b.classList.toggle("active", b.getAttribute("data-start-mode") === state.startMode);
      });
    }

    if (statusEl) {
      const modeLabel = state.practiceMode === "exam" ? "Thực chiến" : "Luyện tập";
      statusEl.textContent = `✓ Đã nạp bài "${found.title}" (${found.level} · ${found.lang.toUpperCase()} · ${modeLabel}). Bấm "Bắt đầu luyện ngay"!`;
      statusEl.className = "qs-assignment-status ok";
    }
    return true;
  }

  function makeTeacherOverrideId(mssv, trackId) {
    const cleanMssv = String(mssv || "SV").trim().toUpperCase().replace(/[^A-Z0-9_-]/g, "");
    const cleanTrack = String(trackId || "ALL").trim().toUpperCase().replace(/[^A-Z0-9_-]/g, "");
    return `govr_${cleanMssv}_${cleanTrack}`;
  }

  function getSavedTeacherGradeOverrides() {
    try {
      const raw = localStorage.getItem(TEACHER_GRADE_OVERRIDES_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && typeof parsed === "object") return parsed;
      }
    } catch (_) {}
    return {};
  }

  function saveTeacherGradeOverrides(mapObj) {
    try {
      localStorage.setItem(TEACHER_GRADE_OVERRIDES_KEY, JSON.stringify(mapObj || {}));
    } catch (_) {}
  }

  function applyTeacherOverridesToRoster(list) {
    const overrides = getSavedTeacherGradeOverrides();
    return (list || []).map(st => {
      const ovrId = makeTeacherOverrideId(st.mssv, st.trackId);
      const ovr = overrides[ovrId];
      const aiScore = Number(st.totalScore) || 0;
      if (ovr && Number.isFinite(Number(ovr.overrideScore))) {
        const finalScore = Math.max(0, Math.min(100, Math.round(Number(ovr.overrideScore))));
        const hasBaseline = (Number(st.sessionsCount) || 1) >= 2 && Number.isFinite(Number(st.baselineScore));
        return {
          ...st,
          aiOriginalScore: aiScore,
          totalScore: finalScore,
          scoreDelta: hasBaseline ? finalScore - Number(st.baselineScore) : null,
          hasTeacherOverride: true,
          teacherNote: String(ovr.teacherNote || "").trim(),
          overrideUpdatedAt: ovr.updatedAt || ""
        };
      }
      const hasBaseline = (Number(st.sessionsCount) || 1) >= 2 && Number.isFinite(Number(st.baselineScore));
      return {
        ...st,
        aiOriginalScore: aiScore,
        scoreDelta: hasBaseline ? aiScore - Number(st.baselineScore) : null,
        hasTeacherOverride: false,
        teacherNote: ""
      };
    });
  }

  function getMergedTeacherRoster() {
    const normalizeTrackCode = raw => String(raw || "WMS").trim().toUpperCase();

    // 1. Nếu đã kết nối Supabase Cloud và có bài làm thật từ các máy sinh viên -> nhóm theo MSSV
    if (state.isCloudConnected && Array.isArray(state.cloudTeacherSessions) && state.cloudTeacherSessions.length > 0) {
      const grouped = new Map();
      state.cloudTeacherSessions.forEach(row => {
        const key = (row.mssv || row.student_email || row.session_id || "").toUpperCase();
        const existing = grouped.get(key);
        const matched = Array.isArray(row.matched_keywords) ? row.matched_keywords : [];
        const missing = Array.isArray(row.missing_keywords) ? row.missing_keywords : [];
        const rowScore = Number(row.total_score) || 0;
        if (!existing) {
          grouped.set(key, {
            mssv: row.mssv || "SV-CLOUD",
            name: row.student_name || "Sinh viên",
            email: row.student_email || "sinhvien@edu.vn",
            trackId: normalizeTrackCode(row.track_id),
            level: row.level || "Junior",
            sessionsCount: 1,
            totalScore: rowScore,
            baselineScore: rowScore,
            scoreDelta: null,
            radarScores: row.radar_scores || {
              domain_knowledge: 0,
              case_study_solving: 0,
              kpi_data_thinking: 0,
              communication_star: 0
            },
            matchedKeywords: [...matched],
            missingKeywords: [...missing],
            lastDate: (row.created_at || new Date().toISOString()).slice(0, 10),
            feedback: row.feedback || "Đã đồng bộ từ Supabase Cloud.",
            isLiveSession: true
          });
        } else {
          existing.sessionsCount += 1;
          // cloudTeacherSessions sắp xếp created_at.desc nên bản ghi cũ nhất gặp sau cùng là điểm đầu vào (Baseline)
          existing.baselineScore = rowScore;
          existing.scoreDelta = existing.totalScore - existing.baselineScore;
          matched.forEach(k => {
            if (!existing.matchedKeywords.includes(k)) existing.matchedKeywords.push(k);
          });
          missing.forEach(k => {
            if (!existing.missingKeywords.includes(k)) existing.missingKeywords.push(k);
          });
        }
      });
      return applyTeacherOverridesToRoster(Array.from(grouped.values()));
    }

    // 2. Fallback khi chạy Local / Demo (chưa kết nối Cloud): gộp phiên vừa luyện cục bộ theo MSSV/Email + danh sách mẫu
    const baseRoster = (Array.isArray(DATA.teacherDemoClassRoster) ? DATA.teacherDemoClassRoster : []).map(r => ({
      ...r,
      trackId: normalizeTrackCode(r.trackId)
    }));
    const localSessions = [...getSavedSessions()].sort(
      (a, b) => extractSessionTimestampMs(b) - extractSessionTimestampMs(a)
    );

    const localGrouped = new Map();
    localSessions.forEach((sess, idx) => {
      const ev = sess.reportJson || sess.evaluation || {};
      const radar = ev.radar_scores || {
        domain_knowledge: 0,
        case_study_solving: 0,
        kpi_data_thinking: 0,
        communication_star: 0
      };
      const qEvals = Array.isArray(ev.question_evaluations) ? ev.question_evaluations : [];
      const matchedSet = new Set();
      const missingSet = new Set();
      qEvals.forEach(q => {
        (q.matched_keywords || []).forEach(k => matchedSet.add(k));
        (q.missing_keywords || []).forEach(k => missingSet.add(k));
      });
      const prof = sess.studentProfile || {};
      const mssvVal = prof.mssv || `SV-LIVE-${String(idx + 1).padStart(2, "0")}`;
      const key = (prof.mssv || prof.email || sess.sessionId || mssvVal).toUpperCase();
      const sessScore = Number.isFinite(Number(ev.total_score)) ? Math.round(Number(ev.total_score)) : 0;
      const firstFeedback =
        qEvals[0]?.feedback || ev.executive_summary?.weaknesses?.[0] || "Phiên luyện tập trực tiếp từ trình duyệt.";
      const existing = localGrouped.get(key);
      if (!existing) {
        localGrouped.set(key, {
          mssv: mssvVal,
          name: prof.name || `Sinh viên Thực hành #${idx + 1} (Vừa luyện)`,
          email: prof.email || "sinhvien.demo@edu.vn",
          trackId: normalizeTrackCode(sess.trackId),
          level: sess.level || "Junior",
          sessionsCount: 1,
          totalScore: sessScore,
          baselineScore: sessScore,
          scoreDelta: null,
          radarScores: radar,
          matchedKeywords: Array.from(matchedSet),
          missingKeywords: Array.from(missingSet),
          lastDate: extractSessionDateIso(sess),
          feedback: firstFeedback,
          isLiveSession: true
        });
      } else {
        existing.sessionsCount += 1;
        existing.baselineScore = sessScore;
        existing.scoreDelta = existing.totalScore - existing.baselineScore;
        matchedSet.forEach(k => {
          if (!existing.matchedKeywords.includes(k)) existing.matchedKeywords.push(k);
        });
        missingSet.forEach(k => {
          if (!existing.missingKeywords.includes(k)) existing.missingKeywords.push(k);
        });
      }
    });

    return applyTeacherOverridesToRoster([...Array.from(localGrouped.values()), ...baseRoster]);
  }

  function getFilteredTeacherRoster() {
    const all = getMergedTeacherRoster();
    const domainFilter = el.teacherDomainFilter ? el.teacherDomainFilter.value.trim().toUpperCase() : "ALL";
    const search = el.teacherSearchInput ? el.teacherSearchInput.value.trim().toLowerCase() : "";

    return all.filter(st => {
      const matchDomain = domainFilter === "ALL" || String(st.trackId || "").trim().toUpperCase() === domainFilter;
      const matchQuery =
        !search ||
        st.name.toLowerCase().includes(search) ||
        st.mssv.toLowerCase().includes(search) ||
        st.email.toLowerCase().includes(search);
      return matchDomain && matchQuery;
    });
  }

  function renderTeacherPortal() {
    const filtered = getFilteredTeacherRoster();
    const totalClassSize = Math.max(40, filtered.length);
    const totalSessions = filtered.reduce((acc, s) => acc + (Number(s.sessionsCount) || 1), 0);
    const avgScore =
      filtered.length > 0
        ? (filtered.reduce((acc, s) => acc + (Number(s.totalScore) || 0), 0) / filtered.length).toFixed(1)
        : "0.0";
    const passCount = filtered.filter(s => (Number(s.totalScore) || 0) >= 70).length;
    const passPct = filtered.length > 0 ? Math.round((passCount / filtered.length) * 100) : 0;

    // Tính trung bình 4 trục Radar toàn lớp
    const axisKeys = [
      { key: "domain_knowledge", label: "Kiến thức nghiệp vụ" },
      { key: "case_study_solving", label: "Xử lý tình huống" },
      { key: "kpi_data_thinking", label: "Tư duy KPI/Số liệu" },
      { key: "communication_star", label: "Giao tiếp STAR" }
    ];
    const axisAvgs = axisKeys.map(ax => {
      const avg =
        filtered.length > 0
          ? Math.round(
              filtered.reduce((sum, st) => sum + (Number(st.radarScores?.[ax.key]) || 0), 0) / filtered.length
            )
          : 0;
      return { ...ax, avg };
    });
    const sortedAxes = [...axisAvgs].sort((a, b) => b.avg - a.avg);
    const strongest = sortedAxes[0] || { label: "--", avg: 0 };
    const weakest = sortedAxes[sortedAxes.length - 1] || { label: "--", avg: 0 };

    if (el.tkActiveStudents) el.tkActiveStudents.textContent = `${filtered.length} / ${totalClassSize}`;
    if (el.tkTotalSessionsSub) el.tkTotalSessionsSub.textContent = `${totalSessions} lượt phỏng vấn hoàn thành`;
    if (el.tkClassAvgScore) el.tkClassAvgScore.textContent = `${avgScore}`;
    if (el.tkPassRateSub) el.tkPassRateSub.textContent = `${passPct}% đạt chuẩn Junior (≥70đ)`;
    if (el.tkStrongestAxis) el.tkStrongestAxis.textContent = strongest.label;
    if (el.tkStrongestAxisScore) el.tkStrongestAxisScore.textContent = `Trung bình ${strongest.avg}/100`;
    if (el.tkWeakestAxis) el.tkWeakestAxis.textContent = weakest.label;
    if (el.tkWeakestAxisScore) el.tkWeakestAxisScore.textContent = `Trung bình ${weakest.avg}/100`;
    if (el.teacherVisibleCountBadge) el.teacherVisibleCountBadge.textContent = `${filtered.length} sinh viên`;

    // Render bảng danh sách sinh viên
    if (el.teacherStudentsTbody) {
      if (filtered.length === 0) {
        el.teacherStudentsTbody.innerHTML = `
          <tr>
            <td colspan="6" style="text-align:center; padding:1.5rem; color:#64748B;">
              Không tìm thấy sinh viên phù hợp với bộ lọc hiện tại.
            </td>
          </tr>
        `;
      } else {
        el.teacherStudentsTbody.innerHTML = filtered
          .map((st, idx) => {
            const score = Number(st.totalScore) || 0;
            const scoreCls = score >= 80 ? "high" : score >= 70 ? "mid" : "low";
            const r = st.radarScores || {};
            const liveBadge = st.isLiveSession
              ? `<span style="font-size:0.68rem; background:#DCFCE7; color:#15803D; padding:1px 5px; border-radius:4px; margin-left:4px;">Mới</span>`
              : "";
            const gvBadge = st.hasTeacherOverride
              ? `<span class="t-gv-badge" title="Điểm gốc AI: ${st.aiOriginalScore}/100 — Đã hiệu chỉnh bởi Giảng viên">GV</span>`
              : "";
            const hasDelta = (Number(st.sessionsCount) || 1) >= 2 && Number.isFinite(st.scoreDelta);
            const deltaVal = hasDelta ? Math.round(st.scoreDelta) : 0;
            const deltaCls = deltaVal > 0 ? "pos" : deltaVal < 0 ? "neg" : "flat";
            const deltaSign = deltaVal > 0 ? `▲ +${deltaVal}đ` : deltaVal < 0 ? `▼ ${deltaVal}đ` : "= 0đ";
            const deltaChip = hasDelta
              ? `<span class="t-delta-chip ${deltaCls} tabular-nums" title="Tiến bộ so với lần đầu (${st.baselineScore}đ → ${score}đ qua ${st.sessionsCount} lượt luyện)">${deltaSign}</span>`
              : "";
            return `
              <tr>
                <td>
                  <div class="t-student-name">${escapeHtml(st.name)}${liveBadge}</div>
                  <div class="t-student-sub tabular-nums">${escapeHtml(st.mssv)} • ${escapeHtml(st.email)}</div>
                </td>
                <td>
                  <span class="room-domain-pill" style="font-size:0.72rem;">${escapeHtml(st.trackId)}</span>
                  <div class="t-student-sub">${escapeHtml(st.level)}</div>
                </td>
                <td style="text-align:center;" class="tabular-nums">${Number(st.sessionsCount) || 1}</td>
                <td style="text-align:center;">
                  <span class="t-score-pill ${scoreCls} tabular-nums">${score}</span>${gvBadge}${deltaChip}
                </td>
                <td class="t-radar-mini tabular-nums">
                  ${r.domain_knowledge || 0} · ${r.case_study_solving || 0} · ${r.kpi_data_thinking || 0} · ${r.communication_star || 0}
                </td>
                <td style="text-align:right;">
                  <button type="button" class="btn-view-radar" data-student-idx="${idx}">Xem Radar</button>
                </td>
              </tr>
            `;
          })
          .join("");

        el.teacherStudentsTbody.querySelectorAll(".btn-view-radar").forEach(btn => {
          btn.addEventListener("click", () => {
            const i = Number(btn.getAttribute("data-student-idx"));
            if (!Number.isNaN(i) && filtered[i]) {
              openTeacherStudentModal(filtered[i]);
            }
          });
        });
      }
    }

    // Tổng hợp thống kê kiến thức cả lớp hay sai / bỏ sót nhất
    const gapCounts = {};
    filtered.forEach(st => {
      (st.missingKeywords || []).forEach(kw => {
        gapCounts[kw] = (gapCounts[kw] || 0) + 1;
      });
    });
    const sortedGaps = Object.entries(gapCounts)
      .sort((a, b) => b[1] - a[1])
      .slice(0, 5);

    if (el.teacherKnowledgeGapsList) {
      if (sortedGaps.length === 0) {
        el.teacherKnowledgeGapsList.innerHTML = `<p style="font-size:0.84rem; color:#64748B;">Chưa ghi nhận lỗ hổng từ khóa nào ở nhóm này.</p>`;
      } else {
        el.teacherKnowledgeGapsList.innerHTML = sortedGaps
          .map(([kw, count]) => {
            const pct = filtered.length > 0 ? Math.round((count / filtered.length) * 100) : 0;
            const hint =
              KNOWLEDGE_GAP_HINTS[kw] ||
              `Gợi ý: Nhấn mạnh lại khái niệm & tình huống thực tế liên quan đến "${kw}" trên lớp.`;
            return `
              <div class="gap-item-card">
                <div class="gap-item-top">
                  <span>${escapeHtml(kw)}</span>
                  <span class="tabular-nums">${pct}% lớp bỏ sót (${count}/${filtered.length} SV)</span>
                </div>
                <div class="gap-bar-track">
                  <div class="gap-bar-fill" style="width:${pct}%;"></div>
                </div>
                <div class="gap-item-hint">${escapeHtml(hint)}</div>
              </div>
            `;
          })
          .join("");
      }
    }

    if (el.teacherActionInsightBox) {
      const topGapName = sortedGaps[0]?.[0] || "các chỉ số KPI";
      const multiTried = filtered.filter(s => (Number(s.sessionsCount) || 1) >= 2 && Number.isFinite(s.scoreDelta));
      const avgDeltaText =
        multiTried.length > 0
          ? (() => {
              const avgD = (
                multiTried.reduce((acc, s) => acc + Number(s.scoreDelta || 0), 0) / multiTried.length
              ).toFixed(1);
              const prefix = Number(avgD) >= 0 ? `+${avgD}` : `${avgD}`;
              return `<br/><span class="inline-icon-label">${ICONS.trendUpSm} <strong>Đo lường tiến bộ Trước – Sau:</strong></span> Có <strong>${multiTried.length} sinh viên</strong> luyện tập ≥2 lần, mức cải thiện điểm trung bình đạt <strong>${prefix} điểm</strong> so với lần đầu.`;
            })()
          : "";
      el.teacherActionInsightBox.innerHTML = `
        <strong class="inline-icon-label">${ICONS.infoSm} <span>Gợi ý giảng dạy cho Thầy/Cô buổi tới:</span></strong><br/>
        Trục năng lực thấp nhất của lớp hiện là <strong>${escapeHtml(weakest.label)} (${weakest.avg}/100)</strong> và kiến thức bị thiếu nhiều nhất là <strong>${escapeHtml(topGapName)}</strong>. Thầy/Cô có thể dành 15 phút đầu giờ chữa mẫu 1 Case Study về chủ đề này.${avgDeltaText}
      `;
    }
  }

  let activeModalStudentRef = null;

  function openTeacherStudentModal(student) {
    if (!student || !el.teacherStudentModal) return;
    activeModalStudentRef = student;
    if (el.tsModalMssvBadge) el.tsModalMssvBadge.textContent = student.mssv;
    if (el.tsModalTrackBadge) el.tsModalTrackBadge.textContent = `${student.trackId} • ${student.level}`;
    if (el.tsModalStudentName) el.tsModalStudentName.textContent = student.name;
    if (el.tsModalMetaSub) {
      el.tsModalMetaSub.textContent = `${student.email} • ${student.sessionsCount} buổi đã luyện • Gần nhất: ${student.lastDate}`;
    }
    if (el.tsModalTotalScore) {
      el.tsModalTotalScore.textContent = student.hasTeacherOverride
        ? `${student.totalScore}/100 (AI: ${student.aiOriginalScore})`
        : `${student.totalScore}/100`;
    }
    if (el.tsModalRadarMount) el.tsModalRadarMount.innerHTML = buildFourAxisRadarSvg(student.radarScores);
    if (el.tsModalRadarBarsMount) el.tsModalRadarBarsMount.innerHTML = buildRadarBarsHtml(student.radarScores);

    if (el.tsModalMatchedKws) {
      const matched = student.matchedKeywords || [];
      el.tsModalMatchedKws.innerHTML =
        matched.length > 0
          ? matched.map(k => `<span class="kw-chip-matched">${ICONS.check} ${escapeHtml(k)}</span>`).join("")
          : `<span style="font-size:0.78rem; color:#64748B;">Chưa ghi nhận</span>`;
    }
    if (el.tsModalMissingKws) {
      const missing = student.missingKeywords || [];
      el.tsModalMissingKws.innerHTML =
        missing.length > 0
          ? missing.map(k => `<span class="kw-chip-missing">${ICONS.cross} ${escapeHtml(k)}</span>`).join("")
          : `<span style="font-size:0.78rem; color:#059669;">Không thiếu từ khóa trọng tâm</span>`;
    }
    if (el.tsModalFeedbackBox) {
      const gvNoteHtml = student.teacherNote
        ? `<div class="ts-gv-note-line"><strong>Nhận xét Giảng viên:</strong> ${escapeHtml(student.teacherNote)}</div>`
        : "";
      el.tsModalFeedbackBox.innerHTML = `<strong>Nhận xét AI Mentor:</strong> ${escapeHtml(student.feedback || "")}${gvNoteHtml}`;
    }

    const scoreInput = document.getElementById("tsTeacherOverrideScore");
    const noteInput = document.getElementById("tsTeacherOverrideNote");
    const savedBadge = document.getElementById("tsOverrideSavedBadge");
    const msgEl = document.getElementById("tsOverrideFeedbackMsg");
    if (scoreInput) scoreInput.value = student.hasTeacherOverride ? String(student.totalScore) : String(student.aiOriginalScore ?? student.totalScore ?? "");
    if (noteInput) noteInput.value = student.teacherNote || "";
    if (savedBadge) savedBadge.style.display = student.hasTeacherOverride ? "inline-flex" : "none";
    if (msgEl) msgEl.textContent = "";

    el.teacherStudentModal.classList.add("open");
  }

  function exportTeacherExcelCsv() {
    const rows = getFilteredTeacherRoster();
    const headers = [
      "STT",
      "MSSV",
      "Ho va ten",
      "Email",
      "Mang nganh",
      "Cap do",
      "So buoi da tap",
      "Diem AI goc (0-100)",
      "Diem chot Hoc phan (0-100)",
      "Tien bo Truoc-Sau (Delta)",
      "Nhan xet Giang vien",
      "Kien thuc nghiep vu",
      "Xu ly tinh huong",
      "Tu duy KPI/So lieu",
      "Giao tiep STAR",
      "Tu khoa con thieu",
      "Ngay luyen gan nhat"
    ];

    const csvEscape = val => {
      let str = String(val === null || val === undefined ? "" : val);
      // Chống OWASP CSV Formula Injection khi mở trên Microsoft Excel (giữ nguyên số âm hợp lệ như -5)
      if (/^[=+\-@]/.test(str) && !/^[+-]?\d+(?:\.\d+)?$/.test(str)) {
        str = `'${str}`;
      }
      return `"${str.replace(/"/g, '""')}"`;
    };

    const lines = [headers.map(csvEscape).join(",")];
    rows.forEach((st, idx) => {
      const r = st.radarScores || {};
      const hasDelta = (Number(st.sessionsCount) || 1) >= 2 && Number.isFinite(st.scoreDelta);
      const deltaStr = hasDelta
        ? `${Math.round(st.scoreDelta) >= 0 ? "+" : ""}${Math.round(st.scoreDelta)}d (${st.baselineScore} -> ${st.totalScore})`
        : "";
      const line = [
        idx + 1,
        st.mssv,
        st.name,
        st.email,
        st.trackId,
        st.level,
        st.sessionsCount || 1,
        st.aiOriginalScore ?? st.totalScore ?? 0,
        st.totalScore || 0,
        deltaStr,
        st.teacherNote || "",
        r.domain_knowledge || 0,
        r.case_study_solving || 0,
        r.kpi_data_thinking || 0,
        r.communication_star || 0,
        (st.missingKeywords || []).join("; "),
        st.lastDate || getTodayIsoDate()
      ];
      lines.push(line.map(csvEscape).join(","));
    });

    // UTF-8 BOM để mở trực tiếp trên Microsoft Excel không bị lỗi font tiếng Việt
    const csvContent = "\uFEFF" + lines.join("\r\n");
    const blob = new Blob([csvContent], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    const activeClassCode =
      (el.teacherClassCodeInput && el.teacherClassCodeInput.value.trim()) ||
      state.studentProfile?.classCode ||
      "LOGI-K22A";
    link.setAttribute("download", `Bang_Diem_LogiMentor_Lop_${activeClassCode}_${getTodayIsoDate()}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  }

  // ==================== BIND EVENTS ====================
  function bindEvents() {
    window.addEventListener("hashchange", handleHashChange);

    if (el.btnBrandHome) {
      el.btnBrandHome.addEventListener("click", e => {
        e.preventDefault();
        switchView("home", "/");
      });
    }

    if (el.btnQuickLaunchRecommended) {
      el.btnQuickLaunchRecommended.addEventListener("click", () => {
        const doneTracks = new Set(getSavedSessions().map(s => s.trackId));
        const nextTrack = DATA.tracks.find(t => !doneTracks.has(t.id)) || DATA.tracks[1] || DATA.tracks[0];
        openQuickStartModal(nextTrack.id);
      });
    }

    const bindSegGroup = (container, attr, onSelect) => {
      if (!container) return;
      container.querySelectorAll(".seg-pill").forEach(btn => {
        btn.addEventListener("click", () => {
          container.querySelectorAll(".seg-pill").forEach(b => b.classList.remove("active"));
          btn.classList.add("active");
          onSelect(btn.getAttribute(attr));
        });
      });
    };

    bindSegGroup(el.qsLevelGroup, "data-level", val => {
      if (val) {
        state.selectedLevel = val;
        prefetchInitialQuestionFromModal();
      }
    });
    bindSegGroup(el.qsLangGroup, "data-lang", val => {
      if (val) {
        syncLanguageSelectionUI(val);
        prefetchInitialQuestionFromModal();
      }
    });
    if (el.homeQuickLangGroup) {
      el.homeQuickLangGroup.querySelectorAll("[data-lang]").forEach(btn => {
        btn.addEventListener("click", () => {
          const val = btn.getAttribute("data-lang");
          if (val) syncLanguageSelectionUI(val);
        });
      });
    }
    bindSegGroup(el.qsStartModeGroup, "data-start-mode", val => {
      if (val) {
        state.startMode = val;
        if (val === "negotiation" && state.selectedTrackId !== "sales_logistics") {
          state.selectedTrackId = "sales_logistics";
          const qsTrackSelEl = document.getElementById("qsTrackSelect");
          if (qsTrackSelEl) qsTrackSelEl.value = "sales_logistics";
          const salesTr = DATA.tracks.find(t => t.id === "sales_logistics");
          if (salesTr) {
            if (el.qsDomainTitle) el.qsDomainTitle.textContent = salesTr.name;
            if (el.qsDomainCodeBadge) el.qsDomainCodeBadge.textContent = salesTr.shortTitle || "SALES";
            if (el.qsCasePreviewText) {
              el.qsCasePreviewText.textContent =
                "Nhập vai Sales Logistics thương lượng báo giá FCL Cát Lái → Los Angeles & Air Cargo SGN → Frankfurt trực tiếp với Chủ hàng ép giá!";
            }
          }
        }
        prefetchInitialQuestionFromModal();
      }
    });

    // ==================== CV UPLOAD & AI PERSONALIZED QUESTION ====================
    const qsCvFileInput = document.getElementById("qsCvFileInput");
    const qsCvTextInput = document.getElementById("qsCvTextInput");
    const qsCvFileTag = document.getElementById("qsCvFileTag");
    const qsCvStatus = document.getElementById("qsCvAnalyzeStatus");
    const btnFillSampleCv = document.getElementById("btnFillSampleCv");
    const btnClearCvData = document.getElementById("btnClearCvData");
    const btnAnalyzeCvNow = document.getElementById("btnAnalyzeCvNow");

    const extractDocxPlainText = async arrayBuffer => {
      if (typeof DecompressionStream === "undefined") return "";
      const bytes = new Uint8Array(arrayBuffer);
      const view = new DataView(arrayBuffer);
      const decoder = new TextDecoder("utf-8");
      let offset = 0;
      while (offset + 30 < bytes.length) {
        if (view.getUint32(offset, true) !== 0x04034b50) break;
        const compMethod = view.getUint16(offset + 8, true);
        const compSize = view.getUint32(offset + 18, true);
        const nameLen = view.getUint16(offset + 26, true);
        const extraLen = view.getUint16(offset + 28, true);
        const entryName = decoder.decode(bytes.subarray(offset + 30, offset + 30 + nameLen));
        const dataStart = offset + 30 + nameLen + extraLen;
        const dataSlice = bytes.subarray(dataStart, dataStart + compSize);
        if (entryName === "word/document.xml") {
          let xmlStr = "";
          if (compMethod === 0) {
            xmlStr = decoder.decode(dataSlice);
          } else if (compMethod === 8) {
            const ds = new DecompressionStream("deflate-raw");
            const writer = ds.writable.getWriter();
            writer.write(dataSlice);
            writer.close();
            const decompressed = await new Response(ds.readable).arrayBuffer();
            xmlStr = decoder.decode(decompressed);
          }
          return xmlStr
            .replace(/<\/w:p>/g, "\n")
            .replace(/<[^>]+>/g, " ")
            .replace(/\s+/g, " ")
            .trim();
        }
        offset = dataStart + compSize;
      }
      return "";
    };

    const buildLocalFallbackCvQuestion = (cvRaw, trackObj, levelStr) => {
      const snippet = String(cvRaw || "").slice(0, 260).replace(/\s+/g, " ").trim();
      const hasEcus = /ecus|vnaccs|hải quan|c\/o|chứng từ|xnk/i.test(cvRaw);
      const hasWms = /wms|sap|erp|kho|tồn kho|fefo|fifo/i.test(cvRaw);
      const focusTopic = hasEcus
        ? "khai báo ECUS5/VNACCS và xử lý bộ chứng từ Invoice, Packing List, B/L, C/O Form E"
        : hasWms
        ? "kiểm soát tồn kho trên hệ thống WMS/ERP và đối soát chênh lệch thực tế"
        : `triển khai nghiệp vụ ${trackObj.name}`;
      return {
        candidate_summary: `Đã ghi nhận hồ sơ CV (${snippet.slice(0, 95)}...). AI sẽ kiểm chứng chiều sâu thực chiến về ${focusTopic} ở cấp độ ${levelStr}.`,
        detected_highlights: ["Kinh nghiệm thực tế từ CV", trackObj.shortTitle || "Logistics", "Mô hình STAR"],
        customQ: {
          question_id: `cv_personal_${Date.now().toString(36).slice(-5)}`,
          isCvPersonalized: true,
          domain: (trackObj.id || "LOGISTICS").toUpperCase(),
          level: levelStr,
          type: "behavioral_star",
          time_limit_sec: 150,
          title: `[Hỏi xoáy từ CV] Kiểm chứng trải nghiệm thực tế về ${focusTopic}`,
          title_en: `[CV Deep-Dive] Validating hands-on experience in ${trackObj.nameEn || trackObj.name}`,
          title_zh: `[简历追问] 核实 ${trackObj.nameZh || trackObj.name} 实操经验`,
          question_text: `Mình rất ấn tượng khi đọc CV thấy bạn có đề cập kinh nghiệm liên quan đến ${focusTopic}. Hãy kể lại 1 tình huống khó khăn hoặc sai lệch số liệu thực tế nhất mà bạn từng trực tiếp xử lý theo cấu trúc STAR: lúc đó rủi ro chi phí/tiến độ là gì và kết quả định lượng bạn đạt được ra sao?`,
          spoken_vi: `Mình rất ấn tượng khi đọc hồ sơ thấy bạn có kinh nghiệm liên quan đến ${focusTopic}. Bạn hãy kể lại một tình huống khó khăn hoặc sai lệch số liệu thực tế nhất mà bạn từng trực tiếp xử lý theo mô hình Tình huống, Hành động và Kết quả nhé. Lúc đó rủi ro tiến độ là gì và kết quả cụ thể bạn đạt được ra sao?`,
          question_text_en: `Looking at your CV, I noticed your background related to ${trackObj.nameEn || "Logistics operations"}. Using the STAR method, walk me through the toughest discrepancy or operational bottleneck you personally resolved and the measurable outcome you achieved.`,
          question_text_zh: `看到您的简历中提到了相关物流实践经历，请用 STAR 法则分享一次您亲自处理过的最棘手单证或运营异常案例，以及最终量化的改进结果。`,
          expected_keywords: [...(trackObj.questions?.[0]?.expected_keywords || ["STAR", "KPI", "SLA"]).slice(0, 4)],
          followup_probe_vi: "Nếu được làm lại tình huống trong CV đó ở quy mô sản lượng gấp 3 lần mùa cao điểm, bạn sẽ chuẩn hóa quy trình hoặc công cụ nào để phòng ngừa lỗi từ sớm?",
          spoken_probe_vi: "Nếu gặp lại đúng tình huống trong hồ sơ đó nhưng ở quy mô sản lượng gấp ba lần mùa cao điểm, bạn sẽ chuẩn hóa quy trình kiểm soát nào để ngăn ngừa lỗi ngay từ đầu?",
          followup_probe_en: "If you faced that exact situation from your CV again at 3x peak-season volume, what preventive control would you standardize?",
          followup_probe_zh: "如果旺季货量翻三倍时再次遇到简历中的这一场景，您会建立什么前置防错机制？",
          ideal_answer: "Trình bày rõ theo 4 bước STAR gắn với trải nghiệm thật trong CV: (S) Bối cảnh kỳ thực tập/dự án & quy mô lô hàng; (T) Áp lực thời gian Cut-off/SLA cần bảo vệ; (A) Các bước đối chiếu chứng từ/hệ thống cụ thể bạn trực tiếp thực hiện; (R) Con số kết quả đo lường được (0 lỗi chứng từ, tiết kiệm chi phí DEM/DET hoặc rút ngắn thời gian xử lý)."
        }
      };
    };

    if (btnFillSampleCv && qsCvTextInput) {
      btnFillSampleCv.addEventListener("click", () => {
        const tr = getActiveTrack();
        const samplesByTrack = {
          customs:
            "Thực tập sinh Chứng từ Xuất nhập khẩu 3 tháng tại Công ty Forwarder Quận 4: Trực tiếp kiểm tra bộ chứng từ Invoice, Packing List, Bill of Lading cho 25 lô hàng FCL/LCL/tháng tại cảng Cát Lái; hỗ trợ truyền tờ khai nháp trên ECUS5/VNACCS và xin C/O Form E hàng nhập từ Trung Quốc.",
          sales_logistics:
            "Thực tập sinh Sales Logistics (Sea & Air) 4 tháng tại Forwarder Tân Bình: Tìm kiếm chủ hàng xuất khẩu gỗ & dệt may, lập hơn 40 bảng Quotation tuyến Mỹ/Châu Âu và hàng Air qua kho SCSC/TCS; phối hợp bộ phận Pricing & Cus chăm sóc 6 khách hàng FCL thường xuyên.",
          wms:
            "Thực tập sinh Vận hành Kho phân phối FMCG Bình Dương (3,500 SKU): Tham gia kiểm kê Cycle Count hàng tuần trên phần mềm WMS, giám sát xuất hàng theo nguyên tắc FEFO cho nhóm hàng cận date và xử lý chênh lệch tồn kho khu vực Staging.",
          tms:
            "Thực tập sinh Điều phối Vận tải nội địa (Đội xe 25 chiếc 1.9T - 8T tại TP.HCM): Lên kế hoạch ghép tuyến giao siêu thị tránh khung giờ cấm tải nội đô, theo dõi định vị GPS và đối soát chứng từ POD/chi phí nhiên liệu cuối ca."
        };
        qsCvTextInput.value =
          samplesByTrack[tr?.id] ||
          `Sinh viên năm cuối ngành Quản lý Chuỗi cung ứng & Logistics (GPA 3.4/4.0): Từng thực tập 3 tháng mảng ${tr?.name || "vận hành Logistics"}, sử dụng thành thạo Excel PivotTable, hỗ trợ theo dõi KPI OTIF/SLA và làm đồ án tối ưu quy trình vận hành thực tế.`;
        state.personalizedCvPdfDataUrl = "";
        state.personalizedCvFileName = "CV_Mau_Sinh_Vien_Logistics.txt";
        if (qsCvFileTag) qsCvFileTag.innerHTML = `${ICONS.fileTextSm} <span>Đã nạp CV mẫu</span>`;
        if (btnClearCvData) btnClearCvData.style.display = "inline-flex";
      });
    }

    if (btnClearCvData) {
      btnClearCvData.addEventListener("click", () => {
        state.personalizedCvSummary = "";
        state.personalizedCvQuestion = null;
        state.personalizedCvPdfDataUrl = "";
        state.personalizedCvFileName = "";
        if (qsCvTextInput) qsCvTextInput.value = "";
        if (qsCvFileInput) qsCvFileInput.value = "";
        if (qsCvFileTag) qsCvFileTag.textContent = "";
        if (qsCvStatus) {
          qsCvStatus.style.display = "none";
          qsCvStatus.innerHTML = "";
        }
        btnClearCvData.style.display = "none";
      });
    }

    if (qsCvFileInput) {
      qsCvFileInput.addEventListener("change", async () => {
        const file = qsCvFileInput.files?.[0];
        if (!file) return;
        if (file.size > 3.2 * 1024 * 1024) {
          if (qsCvStatus) {
            qsCvStatus.className = "qs-cv-status-box is-error";
            qsCvStatus.style.display = "block";
            qsCvStatus.textContent = "File CV quá lớn (> 3.2 MB). Vui lòng chọn bản PDF gọn hơn hoặc dán tóm tắt văn bản.";
          }
          return;
        }
        state.personalizedCvFileName = file.name;
        state.personalizedCvPdfDataUrl = "";
        const lowerName = file.name.toLowerCase();
        if (lowerName.endsWith(".pdf") || file.type === "application/pdf") {
          const dataUrl = await new Promise(res => {
            const reader = new FileReader();
            reader.onload = () => res(String(reader.result || ""));
            reader.onerror = () => res("");
            reader.readAsDataURL(file);
          });
          state.personalizedCvPdfDataUrl = dataUrl;
          if (qsCvFileTag) qsCvFileTag.innerHTML = `${ICONS.paperclipSm} <span>${escapeHtml(file.name)} (PDF sẵn sàng phân tích)</span>`;
        } else if (lowerName.endsWith(".docx")) {
          const ab = await file.arrayBuffer();
          const extracted = await extractDocxPlainText(ab);
          if (qsCvTextInput && extracted) qsCvTextInput.value = extracted.slice(0, 5000);
          if (qsCvFileTag) qsCvFileTag.innerHTML = `${ICONS.paperclipSm} <span>${escapeHtml(file.name)}</span>`;
        } else {
          const txt = await file.text();
          if (qsCvTextInput) qsCvTextInput.value = txt.slice(0, 5000);
          if (qsCvFileTag) qsCvFileTag.innerHTML = `${ICONS.paperclipSm} <span>${escapeHtml(file.name)}</span>`;
        }
        if (btnClearCvData) btnClearCvData.style.display = "inline-flex";
      });
    }

    if (btnAnalyzeCvNow) {
      btnAnalyzeCvNow.addEventListener("click", async () => {
        const rawCv = (qsCvTextInput?.value || "").trim();
        const pdfUrl = state.personalizedCvPdfDataUrl || "";
        if (!rawCv && !pdfUrl) {
          if (qsCvStatus) {
            qsCvStatus.className = "qs-cv-status-box is-error";
            qsCvStatus.style.display = "block";
            qsCvStatus.textContent = "Bạn hãy tải file CV (PDF/DOCX), dán vài dòng kinh nghiệm hoặc bấm 'Thử CV mẫu' trước nhé!";
          }
          return;
        }
        const tr = getActiveTrack();
        const origHtml = btnAnalyzeCvNow.innerHTML;
        btnAnalyzeCvNow.disabled = true;
        btnAnalyzeCvNow.innerHTML = `${ICONS.clockSm} <span>AI đang đọc CV &amp; soạn câu hỏi riêng...</span>`;
        if (qsCvStatus) {
          qsCvStatus.className = "qs-cv-status-box";
          qsCvStatus.style.display = "block";
          qsCvStatus.textContent = "Đang trích xuất kinh nghiệm thực tập, kỹ năng & thiết kế Câu 1 bám sát hồ sơ của bạn...";
        }

        let built = null;
        try {
          const headers = { "Content-Type": "application/json" };
          if (state.geminiApiKey) headers["x-gemini-api-key"] = state.geminiApiKey;
          const resp = await fetch("/api/ai/analyze-cv", {
            method: "POST",
            headers,
            body: JSON.stringify({
              cvText: rawCv,
              pdfDataUrl: pdfUrl,
              trackId: tr.id,
              trackName: tr.name,
              level: state.selectedLevel,
              lang: state.selectedLang
            })
          });
          if (resp.ok) {
            const json = await resp.json();
            const d = json?.data;
            if (d && d.question_text) {
              built = {
                candidate_summary: d.candidate_summary || "",
                detected_highlights: Array.isArray(d.detected_highlights) ? d.detected_highlights : [],
                customQ: {
                  question_id: `cv_personal_${Date.now().toString(36).slice(-5)}`,
                  isCvPersonalized: true,
                  domain: (tr.id || "LOGISTICS").toUpperCase(),
                  level: state.selectedLevel,
                  type: "behavioral_star",
                  time_limit_sec: 150,
                  title: d.title || "[Hỏi xoáy từ CV] Kiểm chứng kinh nghiệm thực tế trong hồ sơ",
                  title_en: d.title_en || d.title || "[CV Deep-Dive] Resume Experience Verification",
                  title_zh: d.title_zh || d.title || "[简历定制追问] 实操经历核实",
                  question_text: d.question_text,
                  spoken_vi: d.spoken_vi || d.question_text,
                  question_text_en: d.question_text_en || d.question_text,
                  question_text_zh: d.question_text_zh || d.question_text,
                  expected_keywords:
                    Array.isArray(d.expected_keywords) && d.expected_keywords.length > 0
                      ? d.expected_keywords
                      : ["STAR", "KPI", "Quy trình thực tế"],
                  followup_probe_vi: d.followup_probe_vi || "Kết quả định lượng cụ thể bạn rút ra từ trải nghiệm đó là gì?",
                  spoken_probe_vi: d.spoken_probe_vi || d.followup_probe_vi || "Kết quả cụ thể bạn rút ra từ trải nghiệm đó là gì?",
                  followup_probe_en: d.followup_probe_en || d.followup_probe_vi || "",
                  followup_probe_zh: d.followup_probe_zh || d.followup_probe_vi || "",
                  ideal_answer: d.ideal_answer || "Trình bày mạch lạc theo cấu trúc STAR kèm số liệu kết quả thực tế từ kỳ thực tập/dự án trong CV."
                }
              };
            }
          }
        } catch (_) {}

        if (!built) {
          built = buildLocalFallbackCvQuestion(rawCv || state.personalizedCvFileName, tr, state.selectedLevel);
        }

        state.personalizedCvSummary = built.candidate_summary;
        state.personalizedCvQuestion = built.customQ;
        if (btnClearCvData) btnClearCvData.style.display = "inline-flex";
        if (qsCvStatus) {
          const tagsHtml = (built.detected_highlights || [])
            .slice(0, 5)
            .map(h => `<strong style="display:inline-block; margin-right:6px;">#${escapeHtml(h)}</strong>`)
            .join("");
          qsCvStatus.className = "qs-cv-status-box";
          qsCvStatus.style.display = "block";
          qsCvStatus.innerHTML = `
            <div class="inline-icon-label">${ICONS.checkCircleSm} <span><strong>Đã tạo Câu 1 từ CV của bạn!</strong> ${escapeHtml(built.candidate_summary)}</span></div>
            ${tagsHtml ? `<div style="margin-top:4px; font-size:0.73rem; opacity:0.92;">Điểm nhấn CV: ${tagsHtml}</div>` : ""}
          `;
        }
        btnAnalyzeCvNow.disabled = false;
        btnAnalyzeCvNow.innerHTML = origHtml;
      });
    }

    const stopPreviewSpeechIfOutsideRoom = () => {
      if (state.currentView !== "interview") {
        stopAllAiSpeech();
      }
    };

    const playVoicePreviewWithFallback = async (rawSampleText, voicePref) => {
      const lang = state.selectedLang || "vi";
      const prepared = prepareCleanSpokenScript(rawSampleText, lang);
      const audioUrl = isStudioTtsEngine()
        ? await fetchGeminiStudioAudioUrl(prepared, lang, state.selectedLevel, voicePref)
        : null;
      if (audioUrl) {
        stopAllAiSpeech();
        persistentTtsAudio.pause();
        persistentTtsAudio.muted = false;
        persistentTtsAudio.src = audioUrl;
        activeAudioEl = persistentTtsAudio;
        await persistentTtsAudio.play();
        audioElementUnlocked = true;
        return true;
      }
      // Dự phòng mượt qua Web Speech Neural hoặc /api/tts khi chọn chế độ Trình duyệt hoặc mạng chập chờn
      stopAllAiSpeech();
      const myToken = ++speechTokenCounter;
      state.isAiSpeaking = true;
      const voices = await ensureVoicesLoaded();
      const resolvedVoice = resolveStudioVoiceName(state.selectedLevel, voicePref);
      const preferMale = ["Charon", "Orus", "Puck", "Fenrir"].includes(resolvedVoice);
      const { multilingualViVoice, viVoice, enVoice, zhVoice } = pickBestVoices(voices, preferMale);
      const chosenBrowserVoice =
        lang === "en" ? enVoice : lang === "zh" ? zhVoice : multilingualViVoice || viVoice;
      if (synth && chosenBrowserVoice) {
        const u = new SpeechSynthesisUtterance(prepared);
        u.voice = chosenBrowserVoice;
        u.lang = chosenBrowserVoice.lang;
        u.rate = 1.0;
        u.onend = () => {
          if (myToken === speechTokenCounter) state.isAiSpeaking = false;
        };
        u.onerror = () => {
          if (myToken === speechTokenCounter) {
            playSeamlessAudioStream(prepared, lang, 1.0, myToken, () => {
              state.isAiSpeaking = false;
            });
          }
        };
        synth.speak(u);
        return true;
      }
      playSeamlessAudioStream(prepared, lang, 1.0, myToken, () => {
        state.isAiSpeaking = false;
      });
      return true;
    };

    [el.btnCloseQuickStart, el.btnCancelQuickStart].forEach(b => {
      if (b) {
        b.addEventListener("click", () => {
          stopPreviewSpeechIfOutsideRoom();
          el.quickStartModal?.classList.remove("open");
        });
      }
    });

    const qsTrackSel = document.getElementById("qsTrackSelect");
    if (qsTrackSel) {
      qsTrackSel.addEventListener("change", () => {
        const chosenTrackId = qsTrackSel.value;
        if (chosenTrackId && chosenTrackId !== state.selectedTrackId) {
          openQuickStartModal(chosenTrackId);
        }
      });
    }

    const qsVoiceSel = document.getElementById("qsStudioVoiceSelect");
    if (qsVoiceSel) {
      qsVoiceSel.addEventListener("change", () => {
        const chosenVoice = qsVoiceSel.value || "auto";
        state.studioVoice = chosenVoice;
        if (el.studioVoiceSelect) el.studioVoiceSelect.value = chosenVoice;
        try {
          sessionStorage.setItem("logimentor_studio_voice", chosenVoice);
          localStorage.setItem("logimentor_studio_voice", chosenVoice);
        } catch (_) {}
      });
    }

    const btnQsTestVoice = document.getElementById("btnQsTestVoice");
    if (btnQsTestVoice) {
      btnQsTestVoice.addEventListener("click", async () => {
        unlockAudioPlayback();
        const chosenVoice = qsVoiceSel ? qsVoiceSel.value : state.studioVoice;
        state.studioVoice = chosenVoice || "auto";
        if (el.studioVoiceSelect) el.studioVoiceSelect.value = state.studioVoice;
        try {
          sessionStorage.setItem("logimentor_studio_voice", state.studioVoice);
          localStorage.setItem("logimentor_studio_voice", state.studioVoice);
        } catch (_) {}
        const origHtml = btnQsTestVoice.innerHTML;
        btnQsTestVoice.innerHTML = `${ICONS.clockSm} <span>Đang phát...</span>`;
        btnQsTestVoice.disabled = true;
        try {
          const isEn = state.selectedLang === "en";
          const isZh = state.selectedLang === "zh";
          const mentor = getActiveMentor();
          const sampleText = isEn
            ? `Hello! I am ${mentor.spokenNameEn || mentor.nameEn}. Let's practice together.`
            : isZh
            ? `您好！我是${mentor.spokenNameZh || mentor.nameZh}，我们开始练习吧！`
            : `Chào bạn! Mình là ${mentor.spokenNameVi || mentor.name}. Mình cùng bắt đầu luyện phỏng vấn nhé!`;
          await playVoicePreviewWithFallback(sampleText, state.studioVoice);
        } catch (_) {
        } finally {
          btnQsTestVoice.innerHTML = origHtml;
          btnQsTestVoice.disabled = false;
        }
      });
    }

    const qsConsentChk = document.getElementById("qsPrivacyConsentChk");
    const qsConsentCard = document.getElementById("qsConsentCard");
    const qsConsentErr = document.getElementById("qsConsentErrorMsg");
    if (qsConsentChk) {
      qsConsentChk.addEventListener("change", () => {
        try {
          if (qsConsentChk.checked) {
            localStorage.setItem("logimentor_privacy_consent_v1", "1");
          } else {
            localStorage.removeItem("logimentor_privacy_consent_v1");
          }
        } catch (_) {}
        if (qsConsentChk.checked) {
          if (qsConsentCard) qsConsentCard.classList.remove("has-error");
          if (qsConsentErr) qsConsentErr.style.display = "none";
        }
      });
    }

    const privacyModal = document.getElementById("privacyPolicyModal");
    const openPrivacyModal = () => privacyModal?.classList.add("open");
    const closePrivacyModal = () => privacyModal?.classList.remove("open");
    ["btnOpenPrivacyModalFooter", "btnOpenPrivacyModalQs"].forEach(id => {
      const btn = document.getElementById(id);
      if (btn) btn.addEventListener("click", ev => {
        ev.preventDefault();
        openPrivacyModal();
      });
    });
    ["btnClosePrivacyModal", "btnAcceptPrivacyModal"].forEach(id => {
      const btn = document.getElementById(id);
      if (btn) btn.addEventListener("click", closePrivacyModal);
    });

    if (el.btnStartPracticeNow) {
      el.btnStartPracticeNow.addEventListener("click", () => {
        if (qsConsentChk && !qsConsentChk.checked) {
          if (qsConsentCard) {
            qsConsentCard.classList.add("has-error");
            qsConsentCard.scrollIntoView({ behavior: "smooth", block: "nearest" });
          }
          if (qsConsentErr) qsConsentErr.style.display = "block";
          return;
        }
        try {
          localStorage.setItem("logimentor_privacy_consent_v1", "1");
        } catch (_) {}
        unlockAudioPlayback();
        saveStudentProfileFromModal();
        startNewPracticeSession();
      });
    }

    if (el.btnOpenHistoryDrawer) {
      el.btnOpenHistoryDrawer.addEventListener("click", () => {
        renderHistoryModalList();
        el.historyModal?.classList.add("open");
      });
    }
    if (el.btnCloseHistoryModal) {
      el.btnCloseHistoryModal.addEventListener("click", () => el.historyModal?.classList.remove("open"));
    }
    if (el.btnClearAllHistory) {
      el.btnClearAllHistory.addEventListener("click", () => {
        if (!window.confirm("Xóa toàn bộ lịch sử luyện tập trên trình duyệt này?")) return;
        localStorage.removeItem(SESSIONS_STORAGE_KEY);
        refreshNavbarGamificationPills();
        renderHistoryModalList();
      });
    }

    const syncApiModalFieldsVisibility = () => {
      const ttsVal = el.ttsEngineSelect ? el.ttsEngineSelect.value : state.ttsEngine;
      const providerVal = el.aiProviderSelect ? el.aiProviderSelect.value : state.aiProvider;
      const sttVal = el.sttEngineSelect ? el.sttEngineSelect.value : state.sttEngine;
      const needGemini =
        ttsVal === "gemini_studio" || providerVal === "gemini" || sttVal === "gemini_audio";
      if (el.studioVoicePickerRow) {
        const showVoiceRow =
          ttsVal === "gemini_studio" ||
          ttsVal === "vieneu_v4" ||
          ttsVal === "elevenlabs_pro" ||
          ttsVal === "fpt_ai_vn";
        el.studioVoicePickerRow.style.display = showVoiceRow ? "flex" : "none";
      }
      if (el.studioVoiceSelect) {
        el.studioVoiceSelect.style.display =
          ttsVal === "gemini_studio" || ttsVal === "vieneu_v4" || ttsVal === "elevenlabs_pro"
            ? "block"
            : "none";
      }
      const vieneuFieldWrap = document.getElementById("vieneuKeyFieldWrap");
      if (vieneuFieldWrap) {
        vieneuFieldWrap.style.display =
          ttsVal === "vieneu_v4" || ttsVal === "gemini_studio" ? "block" : "none";
      }
      if (el.geminiKeyFieldWrap) {
        el.geminiKeyFieldWrap.style.display = needGemini ? "block" : "none";
      }
      if (el.elevenLabsKeyFieldWrap) {
        el.elevenLabsKeyFieldWrap.style.display =
          ttsVal === "elevenlabs_pro" || ttsVal === "gemini_studio" ? "block" : "none";
      }
      if (el.cozeConfigFieldWrap) {
        el.cozeConfigFieldWrap.style.display = providerVal === "coze" ? "block" : "none";
      }
    };

    const openStudioConfigModal = () => {
      if (el.ttsEngineSelect) el.ttsEngineSelect.value = state.ttsEngine;
      if (el.studioVoiceSelect) el.studioVoiceSelect.value = state.studioVoice;
      if (el.sttEngineSelect) el.sttEngineSelect.value = state.sttEngine;
      if (el.aiProviderSelect) el.aiProviderSelect.value = state.aiProvider;
      if (el.geminiApiKeyInput) el.geminiApiKeyInput.value = state.geminiApiKey;
      const vnInputEl = document.getElementById("vieneuApiKeyInput");
      if (vnInputEl) vnInputEl.value = state.vieneuApiKey || "";
      if (el.elevenLabsApiKeyInput) el.elevenLabsApiKeyInput.value = state.elevenLabsApiKey || "";
      const fptInputEl = document.getElementById("fptApiKeyInput");
      if (fptInputEl) fptInputEl.value = state.fptApiKey || "";
      const dgInputEl = document.getElementById("deepgramApiKeyInput");
      if (dgInputEl) dgInputEl.value = state.deepgramApiKey || "";
      if (el.cozeBotIdInput) el.cozeBotIdInput.value = state.cozeBotId;
      if (el.cozeApiTokenInput) el.cozeApiTokenInput.value = state.cozeApiToken;
      if (el.supabaseUrlInput) el.supabaseUrlInput.value = state.supabaseUrl;
      if (el.supabaseAnonKeyInput) el.supabaseAnonKeyInput.value = state.supabaseAnonKey;
      updateGeminiBannerUI();
      syncApiModalFieldsVisibility();
      el.apiConfigModal?.classList.add("open");
    };

    if (el.btnOpenApiModal) {
      el.btnOpenApiModal.addEventListener("click", openStudioConfigModal);
    }
    if (el.btnOpenVoiceStudioFromRoom) {
      el.btnOpenVoiceStudioFromRoom.addEventListener("click", openStudioConfigModal);
    }
    if (el.ttsEngineSelect) {
      el.ttsEngineSelect.addEventListener("change", syncApiModalFieldsVisibility);
    }
    if (el.aiProviderSelect) {
      el.aiProviderSelect.addEventListener("change", syncApiModalFieldsVisibility);
    }
    if (el.sttEngineSelect) {
      el.sttEngineSelect.addEventListener("change", syncApiModalFieldsVisibility);
    }
    if (el.btnTestStudioVoice) {
      el.btnTestStudioVoice.addEventListener("click", async () => {
        unlockAudioPlayback();
        const prevEngine = state.ttsEngine;
        const prevProvider = state.ttsProvider;
        const prevGeminiKey = state.geminiApiKey;
        const prevVieNeuKey = state.vieneuApiKey;
        const prevElevenKey = state.elevenLabsApiKey;
        const prevFptKey = state.fptApiKey;

        const chosenEngine = el.ttsEngineSelect ? el.ttsEngineSelect.value : state.ttsEngine;
        const tempGeminiKey = el.geminiApiKeyInput
          ? sanitizeClientGeminiKey(el.geminiApiKeyInput.value)
          : state.geminiApiKey;
        const vnInputEl = document.getElementById("vieneuApiKeyInput");
        const tempVieNeuKey = vnInputEl ? vnInputEl.value.trim() : state.vieneuApiKey;
        const tempElevenKey = el.elevenLabsApiKeyInput ? el.elevenLabsApiKeyInput.value.trim() : state.elevenLabsApiKey;
        const fptInputEl = document.getElementById("fptApiKeyInput");
        const tempFptKey = fptInputEl ? fptInputEl.value.trim() : state.fptApiKey;

        state.ttsEngine = chosenEngine;
        state.ttsProvider = mapEngineToTtsProvider(chosenEngine);
        if (tempGeminiKey) state.geminiApiKey = tempGeminiKey;
        if (tempVieNeuKey) state.vieneuApiKey = tempVieNeuKey;
        if (tempElevenKey) state.elevenLabsApiKey = tempElevenKey;
        if (tempFptKey) state.fptApiKey = tempFptKey;
        const chosenVoice = el.studioVoiceSelect ? el.studioVoiceSelect.value : state.studioVoice;

        if (isStudioTtsEngine(chosenEngine) && !hasStudioTtsCapability()) {
          state.ttsEngine = prevEngine;
          state.ttsProvider = prevProvider;
          state.geminiApiKey = prevGeminiKey;
          state.elevenLabsApiKey = prevElevenKey;
          state.fptApiKey = prevFptKey;
          alert("Hệ thống giọng đọc máy chủ hiện đang tạm bảo trì hoặc chưa được kích hoạt. Vui lòng thử lại sau hoặc chọn Giọng Trình Duyệt.");
          return;
        }

        const origHtml = el.btnTestStudioVoice.innerHTML;
        el.btnTestStudioVoice.innerHTML = `${ICONS.clockSm} <span>Đang tạo giọng...</span>`;
        el.btnTestStudioVoice.disabled = true;

        const prevVoice = state.studioVoice;
        state.studioVoice = chosenVoice || "auto";
        const mentor = getActiveMentor();
        state.studioVoice = prevVoice;

        const sampleText =
          state.selectedLang === "en"
            ? `Hello! I am ${mentor.spokenNameEn || mentor.nameEn}. Welcome to your Logistics interview session.`
            : state.selectedLang === "zh"
            ? `您好！我是${mentor.spokenNameZh || mentor.nameZh}。欢迎来到物流与供应链模拟面试。`
            : `Chào bạn! Mình là ${mentor.spokenNameVi || mentor.name}. Rất vui được đồng hành cùng bạn trong buổi phỏng vấn hôm nay!`;

        try {
          await playVoicePreviewWithFallback(sampleText, chosenVoice);
        } catch (_) {
        } finally {
          // Khôi phục state cũ nếu người dùng chỉ nghe thử mà chưa bấm "Lưu cài đặt"
          state.ttsEngine = prevEngine;
          state.ttsProvider = prevProvider;
          state.geminiApiKey = prevGeminiKey;
          state.vieneuApiKey = prevVieNeuKey;
          state.elevenLabsApiKey = prevElevenKey;
          state.fptApiKey = prevFptKey;
        }
        el.btnTestStudioVoice.innerHTML = origHtml;
        el.btnTestStudioVoice.disabled = false;
      });
    }

    [el.btnCloseApiModal, el.btnCancelApiModal].forEach(b => {
      if (b) {
        b.addEventListener("click", () => {
          stopPreviewSpeechIfOutsideRoom();
          el.apiConfigModal?.classList.remove("open");
        });
      }
    });
    // Đóng nhanh mọi modal đang mở bằng phím Escape (chuẩn Accessibility WCAG)
    document.addEventListener("keydown", e => {
      if (e.key !== "Escape") return;
      const openModals = document.querySelectorAll(".modal-overlay.open");
      if (!openModals.length) return;
      const topModal = openModals[openModals.length - 1];
      topModal.classList.remove("open");
      if (typeof stopPreviewSpeechIfOutsideRoom === "function") {
        stopPreviewSpeechIfOutsideRoom();
      }
    });

    if (el.btnSaveApiModal) {
      el.btnSaveApiModal.addEventListener("click", () => {
        state.ttsEngine = el.ttsEngineSelect ? el.ttsEngineSelect.value : "gemini_studio";
        state.ttsProvider = mapEngineToTtsProvider(state.ttsEngine);
        state.studioVoice = el.studioVoiceSelect ? el.studioVoiceSelect.value : "auto";
        if (qsVoiceSel) qsVoiceSel.value = state.studioVoice;
        state.sttEngine = el.sttEngineSelect ? el.sttEngineSelect.value : "gemini_audio";
        state.aiProvider = el.aiProviderSelect ? el.aiProviderSelect.value : "gemini";
        const remember = el.chkRememberGeminiKey ? el.chkRememberGeminiKey.checked : true;

        sessionStorage.setItem("logimentor_tts_engine", state.ttsEngine);
        sessionStorage.setItem("logimentor_studio_voice", state.studioVoice);
        sessionStorage.setItem("logimentor_stt_engine", state.sttEngine);
        sessionStorage.setItem("logimentor_provider", state.aiProvider);

        if (remember) {
          localStorage.setItem("logimentor_tts_engine", state.ttsEngine);
          localStorage.setItem("logimentor_studio_voice", state.studioVoice);
          localStorage.setItem("logimentor_stt_engine", state.sttEngine);
          localStorage.setItem("logimentor_provider", state.aiProvider);
        }
        refreshNavbarGamificationPills();
        el.apiConfigModal?.classList.remove("open");

        // Nếu đang ở trong phòng phỏng vấn, cập nhật tên Mentor & đọc lại câu hiện tại bằng giọng mới!
        if (state.currentView === "interview") {
          const updatedMentor = getActiveMentor();
          if (el.mentorNameLabel) {
            el.mentorNameLabel.textContent =
              state.selectedLang === "en"
                ? updatedMentor.nameEn || updatedMentor.name
                : state.selectedLang === "zh"
                ? updatedMentor.nameZh || updatedMentor.name
                : updatedMentor.name;
          }
          if (state.lastAiSpokenText) {
            unlockAudioPlayback();
            speakMentorText(state.lastAiSpokenText);
          }
        }
      });
    }

    // Interview Room Controls
    if (el.btnBackHomeFromRoom) {
      el.btnBackHomeFromRoom.addEventListener("click", () => switchView("home", "/"));
    }
    if (el.btnFinishSessionEarly) {
      el.btnFinishSessionEarly.addEventListener("click", finalizeSessionAndOpenReport);
    }
    if (el.voiceRateSelect) {
      el.voiceRateSelect.addEventListener("change", () => {
        state.voiceRate = parseFloat(el.voiceRateSelect.value) || 1.0;
        if (activeAudioEl) {
          activeAudioEl.playbackRate = state.voiceRate;
        } else if (state.isAiSpeaking && state.lastAiSpokenText) {
          speakMentorText(state.lastAiSpokenText);
        }
      });
    }
    if (el.btnReplayQuestionAudio) {
      el.btnReplayQuestionAudio.addEventListener("click", () => {
        unlockAudioPlayback();
        if (state.lastAiSpokenText) speakMentorText(state.lastAiSpokenText);
      });
    }
    if (el.chkHandsFreeMode) {
      el.chkHandsFreeMode.addEventListener("change", () => {
        state.handsFreeMode = el.chkHandsFreeMode.checked;
      });
    }
    if (el.chkEnableAiVoice) {
      el.chkEnableAiVoice.addEventListener("change", () => {
        state.enableAiVoice = el.chkEnableAiVoice.checked;
        if (!state.enableAiVoice) stopAllAiSpeech();
      });
    }
    if (el.chkEnableBargeIn) {
      el.chkEnableBargeIn.addEventListener("change", () => {
        state.enableBargeIn = el.chkEnableBargeIn.checked;
        if (!state.enableBargeIn) stopBargeInMonitor();
        else if (state.isAiSpeaking) startBargeInMonitor();
      });
    }

    if (el.btnMicRecord) {
      el.btnMicRecord.addEventListener("click", () => toggleMicForTextarea(el.answerTranscriptInput));
    }
    if (el.btnDoneAnsweringQuick) {
      el.btnDoneAnsweringQuick.addEventListener("click", handleRoomSubmitAnswer);
    }
    if (el.btnToggleKeywordHints) {
      el.btnToggleKeywordHints.addEventListener("click", toggleKeywordHintsDrawer);
    }
    if (el.answerTranscriptInput) {
      el.answerTranscriptInput.addEventListener("input", () => {
        state.lastManualCalcOrTypeAt = Date.now();
        if (!state.firstTypedOrSpokenAt && el.answerTranscriptInput.value.trim()) {
          state.firstTypedOrSpokenAt = Date.now();
        }
        updateStarBadges(el.answerTranscriptInput.value);
        saveCurrentQuestionDraft(el.answerTranscriptInput.value);
      });
      el.answerTranscriptInput.addEventListener("paste", e => {
        if (state.currentView !== "interview" || state.practiceMode !== "exam") return;
        const pasted = (e.clipboardData || window.clipboardData)?.getData("text") || "";
        if (pasted.trim().length >= 120) {
          if (!state.proctoringLogs) {
            state.proctoringLogs = { tabSwitchCount: 0, fullscreenExitCount: 0, pasteDetected: false };
          }
          state.proctoringLogs.pasteDetected = true;
          scheduleActiveSessionSave();
        }
      });
    }
    if (el.scratchpadTextarea) {
      el.scratchpadTextarea.addEventListener("input", () => {
        state.lastManualCalcOrTypeAt = Date.now();
      });
    }
    if (el.btnClearTranscript) {
      el.btnClearTranscript.addEventListener("click", () => {
        if (el.answerTranscriptInput) {
          el.answerTranscriptInput.value = "";
          state.committedSpeechPrefix = "";
          updateStarBadges("");
          clearQuestionDraft(state.currentQIndex);
          el.answerTranscriptInput.focus();
        }
      });
    }
    if (el.btnSubmitAnswer) {
      el.btnSubmitAnswer.addEventListener("click", handleRoomSubmitAnswer);
    }

    if (el.tabBtnCalculator) {
      el.tabBtnCalculator.addEventListener("click", () => switchUtilityTab("calculator"));
    }
    document.querySelectorAll("[data-cs-tab]").forEach(btn => {
      btn.addEventListener("click", () => {
        const key = btn.getAttribute("data-cs-tab");
        if (key) switchCsWorkspaceTab(key);
      });
    });
    if (el.tabBtnScratchpad) {
      el.tabBtnScratchpad.addEventListener("click", () => switchUtilityTab("scratchpad"));
    }
    document.querySelectorAll(".calc-key").forEach(keyBtn => {
      keyBtn.addEventListener("click", () => {
        const k = keyBtn.getAttribute("data-calc");
        if (k) handleCalculatorInput(k);
      });
    });
    if (el.btnInsertCalcToAnswer) {
      el.btnInsertCalcToAnswer.addEventListener("click", () => {
        const val = state.calcCurrentResult || "0";
        insertTextAtCursor(el.answerTranscriptInput, val);
        if (el.scratchpadTextarea) {
          const hist = el.calcLastHistory?.textContent || val;
          el.scratchpadTextarea.value =
            (el.scratchpadTextarea.value.trim() ? el.scratchpadTextarea.value.trim() + "\n" : "") +
            `• Tính toán: ${hist}`;
        }
      });
    }

    if (el.btnToggleMobileSheet && el.caseStudyAside) {
      el.btnToggleMobileSheet.addEventListener("click", () => {
        const open = el.caseStudyAside.classList.toggle("sheet-open");
        if (el.mobileSheetToggleLabel) {
          el.mobileSheetToggleLabel.textContent = open ? "Thu gọn" : "Mở rộng";
        }
      });
    }

    const btnZoomCase = document.getElementById("btnToggleCaseLightbox");
    if (btnZoomCase) {
      btnZoomCase.addEventListener("click", () => toggleCaseStudyLightbox());
    }
    if (el.caseStudyAside) {
      el.caseStudyAside.addEventListener("click", e => {
        if (e.target === el.caseStudyAside && el.caseStudyAside.classList.contains("case-lightbox-open")) {
          toggleCaseStudyLightbox(false);
        }
      });
    }

    document.addEventListener("keydown", e => {
      if (e.key === "Escape" && el.caseStudyAside?.classList.contains("case-lightbox-open")) {
        toggleCaseStudyLightbox(false);
        return;
      }
      if (state.currentView === "interview" && e.altKey && (e.key === "m" || e.key === "M")) {
        e.preventDefault();
        toggleMicForTextarea(el.answerTranscriptInput);
      }
    });

    if (el.btnBackHomeFromReport) {
      el.btnBackHomeFromReport.addEventListener("click", () => switchView("home", "/"));
    }
    if (el.btnToggleScoreJson && el.rawJsonPanel) {
      el.btnToggleScoreJson.addEventListener("click", () => {
        const open = el.rawJsonPanel.style.display === "block";
        el.rawJsonPanel.style.display = open ? "none" : "block";
      });
    }
    if (el.btnCopyRawJson && el.rawJsonPre) {
      el.btnCopyRawJson.addEventListener("click", () => {
        if (navigator.clipboard && el.rawJsonPre.textContent) {
          navigator.clipboard.writeText(el.rawJsonPre.textContent);
          el.btnCopyRawJson.textContent = "Đã Copy";
          setTimeout(() => {
            el.btnCopyRawJson.textContent = "Copy JSON";
          }, 1500);
        }
      });
    }
    if (el.btnPrintReport) {
      el.btnPrintReport.addEventListener("click", () => window.print());
    }
    if (el.btnRetrySessionReport) {
      el.btnRetrySessionReport.addEventListener("click", () => {
        const trackId = state.currentReportSession?.trackId || state.selectedTrackId || DATA.tracks[0].id;
        openQuickStartModal(trackId);
      });
    }
    if (el.btnScrollToDetailReport) {
      el.btnScrollToDetailReport.addEventListener("click", () => {
        el.reportQuestionsSection?.scrollIntoView({ behavior: "smooth", block: "start" });
      });
    }

    // Teacher Portal Events (Bảo vệ bởi Teacher Auth Gate)
    if (el.btnOpenTeacherPortal) {
      el.btnOpenTeacherPortal.addEventListener("click", requestOpenTeacherPortal);
    }
    if (el.btnSubmitTeacherAuth) {
      el.btnSubmitTeacherAuth.addEventListener("click", submitTeacherAuthLogin);
    }
    if (el.teacherPasscodeInput) {
      el.teacherPasscodeInput.addEventListener("keydown", e => {
        if (e.key === "Enter") {
          e.preventDefault();
          submitTeacherAuthLogin();
        }
      });
    }
    [el.btnCloseTeacherAuthModal, el.btnCancelTeacherAuthModal].forEach(b => {
      if (b) b.addEventListener("click", () => el.teacherAuthModal?.classList.remove("open"));
    });
    if (el.btnLogoutTeacher) {
      el.btnLogoutTeacher.addEventListener("click", () => logoutTeacherPortal(false));
    }
    if (el.btnSyncTeacherCloud) {
      el.btnSyncTeacherCloud.addEventListener("click", fetchTeacherSessionsFromCloud);
    }
    if (el.teacherClassCodeInput) {
      el.teacherClassCodeInput.addEventListener("change", fetchTeacherSessionsFromCloud);
    }
    if (el.btnBackHomeFromTeacher) {
      el.btnBackHomeFromTeacher.addEventListener("click", () => switchView("home", "/"));
    }
    if (el.teacherDomainFilter) {
      el.teacherDomainFilter.addEventListener("change", renderTeacherPortal);
    }
    if (el.teacherSearchInput) {
      el.teacherSearchInput.addEventListener("input", renderTeacherPortal);
    }
    if (el.btnExportTeacherExcel) {
      el.btnExportTeacherExcel.addEventListener("click", exportTeacherExcelCsv);
    }
    [el.btnCloseTeacherStudentModal, el.btnOkTeacherStudentModal].forEach(b => {
      if (b) b.addEventListener("click", () => el.teacherStudentModal?.classList.remove("open"));
    });

    // Modern Homepage Quick CTAs & Navigation
    const triggerQuickLaunch = () => {
      const doneTracks = new Set(getSavedSessions().map(s => s.trackId));
      const nextTrack = DATA.tracks.find(t => !doneTracks.has(t.id)) || DATA.tracks[0];
      openQuickStartModal(nextTrack.id);
    };

    [el.btnNavStartPractice, el.btnHeroStartPractice, el.btnCtaStartPractice].forEach(btn => {
      if (btn) btn.addEventListener("click", triggerQuickLaunch);
    });

    if (el.btnNavLogin) {
      el.btnNavLogin.addEventListener("click", () => {
        el.authChoiceModal?.classList.add("open");
      });
    }

    const navLinkMobileLogin = document.getElementById("navLinkMobileLogin");
    if (navLinkMobileLogin) {
      navLinkMobileLogin.addEventListener("click", e => {
        e.preventDefault();
        el.navCenterMenu?.classList.remove("mobile-open");
        el.authChoiceModal?.classList.add("open");
      });
    }

    [el.btnCloseAuthChoiceModal, el.btnCancelAuthChoiceModal].forEach(b => {
      if (b) b.addEventListener("click", () => el.authChoiceModal?.classList.remove("open"));
    });

    if (el.btnChooseStudentLogin) {
      el.btnChooseStudentLogin.addEventListener("click", () => {
        el.authChoiceModal?.classList.remove("open");
        triggerQuickLaunch();
      });
    }

    if (el.btnChooseTeacherLogin) {
      el.btnChooseTeacherLogin.addEventListener("click", () => {
        el.authChoiceModal?.classList.remove("open");
        requestOpenTeacherPortal();
      });
    }

    if (el.btnMobileNavToggle && el.navCenterMenu) {
      el.btnMobileNavToggle.addEventListener("click", () => {
        el.navCenterMenu.classList.toggle("mobile-open");
      });
    }

    // Smooth scroll for nav anchor links
    document.querySelectorAll(".nav-menu-link").forEach(link => {
      link.addEventListener("click", e => {
        const href = link.getAttribute("href");
        if (href && href.startsWith("#") && href.length > 2 && !href.startsWith("#/")) {
          const targetEl = document.querySelector(href);
          if (targetEl) {
            e.preventDefault();
            targetEl.scrollIntoView({ behavior: "smooth", block: "start" });
            el.navCenterMenu?.classList.remove("mobile-open");
          }
        }
      });
    });

    [el.quickStartModal, el.historyModal, el.apiConfigModal, el.teacherStudentModal, el.teacherAuthModal, el.authChoiceModal].forEach(overlay => {
      if (!overlay) return;
      overlay.addEventListener("click", e => {
        if (e.target === overlay) {
          if (overlay === el.quickStartModal || overlay === el.apiConfigModal) {
            stopPreviewSpeechIfOutsideRoom();
          }
          overlay.classList.remove("open");
        }
      });
    });
  }

  // ==================== TEACHER CONTENT STUDIO: GIÁO ÁN & CASE STUDY MỚI ====================
  const TEACHER_LESSONS_KEY = "logimentor_teacher_lessons_v1";
  const TEACHER_CUSTOM_CASES_KEY = "logimentor_custom_cases_v1";

  function getSavedTeacherLessons() {
    try {
      const raw = localStorage.getItem(TEACHER_LESSONS_KEY);
      if (raw) return JSON.parse(raw);
    } catch (_) {}
    return [];
  }

  function saveTeacherLessons(list) {
    try {
      localStorage.setItem(TEACHER_LESSONS_KEY, JSON.stringify(list));
    } catch (_) {
      alert("Dung lượng lưu trữ trình duyệt đã đầy. Vui lòng xóa bớt tệp cũ hoặc chọn tệp nhỏ hơn 1.5MB.");
    }
  }

  function getSavedCustomCases() {
    try {
      const raw = localStorage.getItem(TEACHER_CUSTOM_CASES_KEY);
      if (raw) return JSON.parse(raw);
    } catch (_) {}
    return [];
  }

  function saveCustomCases(list) {
    try {
      localStorage.setItem(TEACHER_CUSTOM_CASES_KEY, JSON.stringify(list));
    } catch (_) {}
  }

  function parseCaseTableRows(rawText, docUrl = "") {
    const lines = String(rawText || "")
      .split(/\r?\n/)
      .map(l => l.trim())
      .filter(Boolean);
    const cleanUrl = String(docUrl || "").trim();
    if (!lines.length && !cleanUrl) return null;
    const rows = lines.map(line => {
      const parts = line.split("|").map(p => p.trim());
      while (parts.length < 3) parts.push("—");
      return parts.slice(0, 3);
    });
    return {
      context: "Case Study thực chiến do Giảng viên cập nhật cho lớp học phần",
      unit_hint: "Đối chiếu chứng từ / bảng số liệu và sử dụng máy tính mini trước khi trả lời theo cấu trúc STAR",
      docUrl: cleanUrl,
      table_headers: ["Thông số / Hạng mục", "Số liệu / Giá trị", "Ghi chú nghiệp vụ"],
      table_rows: rows,
      notes: ["Đây là tình huống thực tế Giảng viên bổ sung riêng cho chuyên ngành này."]
    };
  }

  async function pushTeacherContentToCloud(action, payloadObj) {
    const isHttp = window.location.protocol === "http:" || window.location.protocol === "https:";
    if (!isHttp || !state.teacherAuthToken) return false;
    try {
      const bodyPayload = { action };
      if (action === "delete") {
        bodyPayload.targetId = payloadObj.targetId;
      } else {
        const clone = { ...payloadObj };
        if (clone.fileDataUrl && clone.fileDataUrl.length > 220000) {
          clone.fileDataUrl = "";
        }
        bodyPayload.item = clone;
      }
      const resp = await fetch("/api/teacher-content", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-teacher-token": state.teacherAuthToken
        },
        body: JSON.stringify(bodyPayload)
      });
      return resp.ok;
    } catch (_) {
      return false;
    }
  }

  async function syncTeacherContentFromCloud() {
    const isHttp = window.location.protocol === "http:" || window.location.protocol === "https:";
    if (!isHttp) return;
    try {
      const resp = await fetch("/api/teacher-content");
      if (!resp.ok) return;
      const data = await resp.json();
      if (!data || !data.ok) return;

      if (Array.isArray(data.lessons)) {
        const localLessons = getSavedTeacherLessons();
        const byId = new Map();
        data.lessons.forEach(item => {
          if (item && item.id) byId.set(item.id, item);
        });
        localLessons.forEach(localItem => {
          if (localItem && localItem.id && byId.has(localItem.id) && localItem.fileDataUrl) {
            byId.get(localItem.id).fileDataUrl = localItem.fileDataUrl;
          }
        });
        saveTeacherLessons(Array.from(byId.values()));
      }

      if (Array.isArray(data.cases)) {
        saveCustomCases(data.cases);
      }

      if (Array.isArray(data.gradeOverrides)) {
        const localMap = getSavedTeacherGradeOverrides();
        data.gradeOverrides.forEach(ovr => {
          if (ovr && ovr.id && Number.isFinite(Number(ovr.overrideScore))) {
            localMap[ovr.id] = ovr;
          }
        });
        saveTeacherGradeOverrides(localMap);
        if (state.currentView === "teacher") {
          renderTeacherPortal();
        }
      }

      if (Array.isArray(data.assignments)) {
        saveTeacherAssignments(data.assignments);
        renderTeacherAssignmentsList();
      }

      hydrateCustomTeacherCases();
      renderDomainsGrid();
      renderTeacherLessonsList();
      renderTeacherCustomCasesList();
    } catch (_) {}
  }

  function hydrateCustomTeacherCases() {
    if (!DATA || !Array.isArray(DATA.tracks)) return;
    const customCases = getSavedCustomCases();
    DATA.tracks.forEach(track => {
      if (!Array.isArray(track.questions)) return;
      track.questions = track.questions.filter(q => !q.isCustomTeacherCase);
      const trackCases = customCases.filter(
        c => String(c.trackId || "").trim().toLowerCase() === String(track.id || "").trim().toLowerCase()
      );
      trackCases.forEach(c => {
        const board = parseCaseTableRows(c.tableRaw, c.docUrl);
        const kws = Array.isArray(c.keywords) ? c.keywords : [];
        const kwPreview = kws.slice(0, 4).join(", ");
        const defaultHints =
          kws.length > 0
            ? [
                `Từ khóa trọng tâm Giảng viên yêu cầu: ${kws.join(", ")}`,
                "Trình bày rõ 4 bước Situation – Task – Action – Result kèm con số tính toán cụ thể."
              ]
            : ["Trình bày mạch lạc theo 4 bước STAR kèm số liệu định lượng và biện pháp kiểm soát rủi ro."];
        const qObj = {
          question_id: c.id,
          domain: track.code,
          level: c.level || "Junior",
          type: board ? "case_study" : "scenario",
          time_limit_sec: 180,
          title: c.title,
          title_en: c.title,
          title_zh: c.title,
          question_text: c.prompt,
          spoken_vi: c.prompt,
          question_text_en: c.prompt,
          question_text_zh: c.prompt,
          expected_keywords: kws,
          keyword_hints_vi: defaultHints,
          keyword_hints_en: defaultHints,
          keyword_hints_zh: defaultHints,
          followup_probe_vi: kwPreview
            ? `Bạn hãy làm rõ thêm số liệu tính toán và phương án kiểm soát rủi ro liên quan đến (${kwPreview}) trong tình huống này nhé!`
            : "Bạn hãy nêu cụ thể hơn các con số định lượng và phương án dự phòng rủi ro khi triển khai thực tế nhé!",
          spoken_probe_vi:
            "Bạn hãy làm rõ thêm các con số tính toán định lượng và phương án kiểm soát rủi ro thực tế trong tình huống của giảng viên nhé!",
          followup_probe_en:
            "Could you clarify the quantitative figures and your operational risk mitigation plan for this lecturer scenario?",
          followup_probe_zh: "请进一步说明您在该教师实务案例中的定量计算结果与风险管控预案！",
          ideal_answer:
            c.idealAnswer ||
            "Trình bày đầy đủ 4 bước Situation, Task, Action, Result kèm số liệu định lượng và thuật ngữ chuyên môn.",
          isCustomTeacherCase: true
        };
        if (board) {
          qObj.case_study_board = board;
          qObj.case_study_board_en = board;
          qObj.case_study_board_zh = board;
        }
        track.questions.push(qObj);
      });
    });
  }

  function renderTeacherLessonsList() {
    const listEl = document.getElementById("teacherLessonsList");
    const badgeEl = document.getElementById("teacherLessonCountBadge");
    if (!listEl) return;
    const lessons = getSavedTeacherLessons();
    if (badgeEl) badgeEl.textContent = `${lessons.length} giáo án`;

    if (!lessons.length) {
      listEl.innerHTML = `<div class="teacher-saved-empty">Chưa có giáo án nào được đăng tải. Hãy sử dụng biểu mẫu phía trên để tải giáo án cho lớp học phần.</div>`;
      return;
    }

    listEl.innerHTML = lessons
      .map(item => {
        const track = getTrackById(item.trackId);
        return `
          <div class="teacher-saved-item">
            <div class="teacher-saved-item-top">
              <div>
                <div class="teacher-saved-title">${escapeHtml(item.title)}</div>
                <div class="teacher-saved-meta">
                  <span class="ts-pill-tag">${escapeHtml(track?.shortTitle || item.trackId)}</span>
                  ${item.fileName ? `<span class="inline-icon-label">${ICONS.paperclipSm} <span>${escapeHtml(item.fileName)} (${escapeHtml(item.fileSizeLabel || "")})</span></span>` : ""}
                  <span>· ${escapeHtml(item.uploadedAt)}</span>
                </div>
              </div>
              <div class="teacher-saved-item-actions">
                ${item.fileDataUrl ? `<a class="btn-ts-mini" href="${item.fileDataUrl}" download="${escapeHtml(item.fileName || "giao-an")}">Tải xuống</a>` : ""}
                <button type="button" class="btn-ts-mini danger" data-del-lesson="${escapeHtml(item.id)}">Xóa</button>
              </div>
            </div>
            ${item.summary ? `<div class="teacher-saved-desc">${escapeHtml(item.summary)}</div>` : ""}
          </div>
        `;
      })
      .join("");

    listEl.querySelectorAll("[data-del-lesson]").forEach(btn => {
      btn.addEventListener("click", async () => {
        const id = btn.getAttribute("data-del-lesson");
        const updated = getSavedTeacherLessons().filter(x => x.id !== id);
        saveTeacherLessons(updated);
        renderTeacherLessonsList();
        await pushTeacherContentToCloud("delete", { targetId: id });
      });
    });
  }

  function renderTeacherCustomCasesList() {
    const listEl = document.getElementById("teacherCustomCasesList");
    const badgeEl = document.getElementById("teacherCustomCaseCountBadge");
    if (!listEl) return;
    const cases = getSavedCustomCases();
    if (badgeEl) badgeEl.textContent = `${cases.length} case mới`;

    if (!cases.length) {
      listEl.innerHTML = `<div class="teacher-saved-empty">Chưa có Case Study bổ sung nào. Case mới tạo sẽ đồng bộ lên Supabase Cloud và xuất hiện ngay trên mọi thiết bị sinh viên.</div>`;
      return;
    }

    listEl.innerHTML = cases
      .map(item => {
        const track = getTrackById(item.trackId);
        const kwHtml = (item.keywords || []).slice(0, 5).map(k => `<span class="ts-pill-tag">${escapeHtml(k)}</span>`).join("");
        return `
          <div class="teacher-saved-item">
            <div class="teacher-saved-item-top">
              <div>
                <div class="teacher-saved-title">${escapeHtml(item.title)}</div>
                <div class="teacher-saved-meta">
                  <span class="ts-pill-tag">${escapeHtml(track?.shortTitle || item.trackId)}</span>
                  <span>Cấp độ: ${escapeHtml(item.level || "Junior")}</span>
                  ${item.docUrl ? `<span class="inline-icon-label">· ${ICONS.paperclipSm} <span>Có chứng từ đính kèm</span></span>` : ""}
                  <span>· ${escapeHtml(item.createdAt)}</span>
                </div>
              </div>
              <div class="teacher-saved-item-actions">
                <button type="button" class="btn-ts-mini danger" data-del-case="${escapeHtml(item.id)}">Xóa</button>
              </div>
            </div>
            <div class="teacher-saved-desc">${escapeHtml(item.prompt)}</div>
            ${kwHtml ? `<div class="teacher-saved-meta" style="margin-top:0.2rem;">${kwHtml}</div>` : ""}
          </div>
        `;
      })
      .join("");

    listEl.querySelectorAll("[data-del-case]").forEach(btn => {
      btn.addEventListener("click", async () => {
        const id = btn.getAttribute("data-del-case");
        const updated = getSavedCustomCases().filter(x => x.id !== id);
        saveCustomCases(updated);
        hydrateCustomTeacherCases();
        renderTeacherCustomCasesList();
        await pushTeacherContentToCloud("delete", { targetId: id });
      });
    });
  }

  function initTeacherContentStudio() {
    const lessonForm = document.getElementById("teacherLessonForm");
    if (lessonForm) {
      lessonForm.addEventListener("submit", e => {
        e.preventDefault();
        const trackId = document.getElementById("lessonTrackSelect")?.value || "tms";
        const title = (document.getElementById("lessonTitleInput")?.value || "").trim();
        const summary = (document.getElementById("lessonSummaryInput")?.value || "").trim();
        const fileInput = document.getElementById("lessonFileInput");
        const fb = document.getElementById("lessonFormFeedback");
        if (!title) return;

        const file = fileInput?.files?.[0] || null;
        const finishSave = async (fileDataUrl = "") => {
          const sizeKb = file ? Math.max(1, Math.round(file.size / 1024)) : 0;
          const fileSizeLabel = sizeKb >= 1024 ? `${(sizeKb / 1024).toFixed(1)} MB` : `${sizeKb} KB`;
          const newLesson = {
            id: `lesson_${Date.now()}`,
            trackId,
            title,
            summary,
            fileName: file ? file.name : "",
            fileSizeLabel: file ? fileSizeLabel : "",
            fileDataUrl,
            uploadedAt: new Date().toLocaleString("vi-VN")
          };
          const list = [newLesson, ...getSavedTeacherLessons()];
          saveTeacherLessons(list);
          lessonForm.reset();
          renderTeacherLessonsList();
          const synced = await pushTeacherContentToCloud("save_lesson", newLesson);
          if (fb) {
            fb.textContent = synced
              ? "✓ Đã đăng tải & đồng bộ Supabase Cloud cho cả lớp!"
              : "✓ Đã đăng tải giáo án thành công!";
            setTimeout(() => { fb.textContent = ""; }, 4000);
          }
        };

        if (file && file.size <= 1.5 * 1024 * 1024) {
          const reader = new FileReader();
          reader.onload = () => finishSave(String(reader.result || ""));
          reader.onerror = () => finishSave("");
          reader.readAsDataURL(file);
        } else {
          finishSave("");
        }
      });
    }

    const caseForm = document.getElementById("teacherCaseForm");
    if (caseForm) {
      caseForm.addEventListener("submit", async e => {
        e.preventDefault();
        const trackId = document.getElementById("caseTrackSelect")?.value || "tms";
        const level = document.getElementById("caseLevelSelect")?.value || "Junior";
        const title = (document.getElementById("caseTitleInput")?.value || "").trim();
        const prompt = (document.getElementById("casePromptInput")?.value || "").trim();
        const tableRaw = (document.getElementById("caseTableRowsInput")?.value || "").trim();
        const docUrl = (document.getElementById("caseDocUrlInput")?.value || "").trim();
        const kwRaw = (document.getElementById("caseKeywordsInput")?.value || "").trim();
        const idealAnswer = (document.getElementById("caseIdealAnswerInput")?.value || "").trim();
        const fb = document.getElementById("caseFormFeedback");
        if (!title || !prompt) return;

        const keywords = kwRaw
          .split(",")
          .map(s => s.trim())
          .filter(Boolean);

        const newCase = {
          id: `custom_case_${Date.now()}`,
          trackId,
          level,
          title,
          prompt,
          tableRaw,
          docUrl,
          keywords,
          idealAnswer,
          createdAt: new Date().toLocaleString("vi-VN")
        };

        const list = [newCase, ...getSavedCustomCases()];
        saveCustomCases(list);
        hydrateCustomTeacherCases();
        caseForm.reset();
        renderTeacherCustomCasesList();
        const synced = await pushTeacherContentToCloud("save_case", newCase);
        if (fb) {
          fb.textContent = synced
            ? "✓ Đã thêm Case Study & đồng bộ Cloud cho toàn bộ sinh viên!"
            : "✓ Đã thêm Case Study vào chuyên ngành!";
          setTimeout(() => { fb.textContent = ""; }, 4000);
        }
      });
    }

    const asgnForm = document.getElementById("teacherAssignmentForm");
    if (asgnForm) {
      asgnForm.addEventListener("submit", async e => {
        e.preventDefault();
        const rawCode = (document.getElementById("asgnCodeInput")?.value || "")
          .trim()
          .toUpperCase()
          .replace(/[^A-Z0-9_-]/g, "");
        const title = (document.getElementById("asgnTitleInput")?.value || "").trim();
        const trackId = document.getElementById("asgnTrackSelect")?.value || "tms";
        const level = document.getElementById("asgnLevelSelect")?.value || "Junior";
        const lang = document.getElementById("asgnLangSelect")?.value || "vi";
        const practiceMode = document.getElementById("asgnModeSelect")?.value || "practice";
        const startMode = document.getElementById("asgnEntrySelect")?.value || "full";
        const fb = document.getElementById("asgnFormFeedback");
        if (!rawCode || !title) {
          if (fb) fb.textContent = "⚠ Vui lòng nhập Mã bài tập (chữ/số không dấu) và Tên bài tập.";
          return;
        }

        const newAsgn = {
          id: `asgn_${rawCode}`,
          code: rawCode,
          title,
          trackId,
          level,
          lang,
          practiceMode,
          startMode,
          createdAt: new Date().toLocaleString("vi-VN")
        };

        const filtered = getSavedTeacherAssignments().filter(
          a => String(a.code || "").toUpperCase() !== rawCode
        );
        saveTeacherAssignments([newAsgn, ...filtered]);
        asgnForm.reset();
        renderTeacherAssignmentsList();

        const synced = await pushTeacherContentToCloud("save_assignment", newAsgn);
        if (fb) {
          fb.textContent = synced
            ? `✓ Đã phát hành mã ${rawCode} & đồng bộ Cloud cho cả lớp!`
            : `✓ Đã tạo mã bài tập ${rawCode}!`;
          setTimeout(() => {
            fb.textContent = "";
          }, 4500);
        }
      });
    }

    const btnApplyAsgn = document.getElementById("btnApplyAssignmentCode");
    const asgnInput = document.getElementById("qsAssignmentCodeInput");
    if (btnApplyAsgn && asgnInput) {
      btnApplyAsgn.addEventListener("click", () => applyAssignmentCodeInQuickStart(asgnInput.value));
      asgnInput.addEventListener("keydown", e => {
        if (e.key === "Enter") {
          e.preventDefault();
          applyAssignmentCodeInQuickStart(asgnInput.value);
        }
      });
    }

    const btnSaveOvr = document.getElementById("btnSaveTeacherOverride");
    const btnClearOvr = document.getElementById("btnClearTeacherOverride");
    if (btnSaveOvr) {
      btnSaveOvr.addEventListener("click", async () => {
        if (!activeModalStudentRef) return;
        const scoreInput = document.getElementById("tsTeacherOverrideScore");
        const noteInput = document.getElementById("tsTeacherOverrideNote");
        const msgEl = document.getElementById("tsOverrideFeedbackMsg");
        const savedBadge = document.getElementById("tsOverrideSavedBadge");

        const parsedScore = Number(scoreInput?.value);
        if (!Number.isFinite(parsedScore) || parsedScore < 0 || parsedScore > 100) {
          if (msgEl) msgEl.textContent = "⚠ Vui lòng nhập điểm từ 0 đến 100.";
          return;
        }
        const finalScore = Math.round(parsedScore);
        const note = String(noteInput?.value || "").trim().slice(0, 320);
        const ovrId = makeTeacherOverrideId(activeModalStudentRef.mssv, activeModalStudentRef.trackId);

        const ovrItem = {
          id: ovrId,
          mssv: activeModalStudentRef.mssv,
          studentName: activeModalStudentRef.name,
          trackId: activeModalStudentRef.trackId,
          level: activeModalStudentRef.level,
          overrideScore: finalScore,
          teacherNote: note,
          updatedAt: new Date().toLocaleString("vi-VN")
        };

        const mapObj = getSavedTeacherGradeOverrides();
        mapObj[ovrId] = ovrItem;
        saveTeacherGradeOverrides(mapObj);

        activeModalStudentRef.hasTeacherOverride = true;
        activeModalStudentRef.totalScore = finalScore;
        activeModalStudentRef.teacherNote = note;

        if (el.tsModalTotalScore) {
          el.tsModalTotalScore.textContent = `${finalScore}/100 (AI: ${activeModalStudentRef.aiOriginalScore})`;
        }
        if (el.tsModalFeedbackBox) {
          const gvNoteHtml = note
            ? `<div class="ts-gv-note-line"><strong>Nhận xét Giảng viên:</strong> ${escapeHtml(note)}</div>`
            : "";
          el.tsModalFeedbackBox.innerHTML = `<strong>Nhận xét AI Mentor:</strong> ${escapeHtml(activeModalStudentRef.feedback || "")}${gvNoteHtml}`;
        }
        if (savedBadge) savedBadge.style.display = "inline-flex";
        renderTeacherPortal();

        const synced = await pushTeacherContentToCloud("save_grade_override", ovrItem);
        if (msgEl) {
          msgEl.textContent = synced
            ? "✓ Đã lưu & đồng bộ điểm GV lên Cloud!"
            : "✓ Đã lưu điểm hiệu chỉnh!";
        }
      });
    }

    if (btnClearOvr) {
      btnClearOvr.addEventListener("click", async () => {
        if (!activeModalStudentRef) return;
        const ovrId = makeTeacherOverrideId(activeModalStudentRef.mssv, activeModalStudentRef.trackId);
        const mapObj = getSavedTeacherGradeOverrides();
        delete mapObj[ovrId];
        saveTeacherGradeOverrides(mapObj);

        const restoredScore = activeModalStudentRef.aiOriginalScore ?? activeModalStudentRef.totalScore ?? 0;
        activeModalStudentRef.hasTeacherOverride = false;
        activeModalStudentRef.totalScore = restoredScore;
        activeModalStudentRef.teacherNote = "";

        const scoreInput = document.getElementById("tsTeacherOverrideScore");
        const noteInput = document.getElementById("tsTeacherOverrideNote");
        const savedBadge = document.getElementById("tsOverrideSavedBadge");
        const msgEl = document.getElementById("tsOverrideFeedbackMsg");
        if (scoreInput) scoreInput.value = String(restoredScore);
        if (noteInput) noteInput.value = "";
        if (savedBadge) savedBadge.style.display = "none";
        if (el.tsModalTotalScore) el.tsModalTotalScore.textContent = `${restoredScore}/100`;
        if (el.tsModalFeedbackBox) {
          el.tsModalFeedbackBox.innerHTML = `<strong>Nhận xét AI Mentor:</strong> ${escapeHtml(activeModalStudentRef.feedback || "")}`;
        }
        renderTeacherPortal();

        await pushTeacherContentToCloud("delete", { targetId: ovrId });
        if (msgEl) msgEl.textContent = "↺ Đã khôi phục điểm gốc của AI.";
      });
    }
  }

  function initContactSectionForm() {
    const teacherCardBtn = document.getElementById("btnContactOpenTeacher");
    if (teacherCardBtn) {
      teacherCardBtn.addEventListener("click", requestOpenTeacherPortal);
      teacherCardBtn.addEventListener("keydown", e => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          requestOpenTeacherPortal();
        }
      });
    }

    const contactForm = document.getElementById("contactSupportForm");
    if (!contactForm) return;
    contactForm.addEventListener("submit", async e => {
      e.preventDefault();
      const name = (document.getElementById("contactNameInput")?.value || "").trim();
      const contact = (document.getElementById("contactEmailInput")?.value || "").trim();
      const role = document.getElementById("contactRoleSelect")?.value || "Sinh viên";
      const message = (document.getElementById("contactMessageInput")?.value || "").trim();
      const fb = document.getElementById("contactFormFeedback");
      const submitBtn = document.getElementById("btnSubmitContact");
      if (!name || !contact || !message) return;

      if (submitBtn) submitBtn.disabled = true;
      if (fb) fb.textContent = "Đang gửi tin nhắn...";

      const entry = {
        id: `contact_${Date.now()}`,
        name,
        contact,
        role,
        message,
        createdAt: new Date().toISOString()
      };

      try {
        const prev = JSON.parse(localStorage.getItem("logimentor_contact_logs_v1") || "[]");
        localStorage.setItem("logimentor_contact_logs_v1", JSON.stringify([entry, ...prev].slice(0, 30)));
      } catch (_) {}

      const isHttp = window.location.protocol === "http:" || window.location.protocol === "https:";
      if (isHttp) {
        try {
          await fetch("/api/sessions", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              session_id: entry.id,
              class_code: "__CONTACT__",
              mssv: role.slice(0, 30),
              student_name: name.slice(0, 120),
              student_email: contact.slice(0, 120),
              track_id: "CONTACT",
              level: "Support",
              language: "vi",
              total_score: 100,
              feedback: message.slice(0, 950)
            })
          });
        } catch (_) {}
      }

      contactForm.reset();
      if (submitBtn) submitBtn.disabled = false;
      if (fb) {
        fb.textContent = "✓ Đã gửi liên hệ thành công! Đội ngũ LogiMentor AI sẽ phản hồi sớm nhất.";
        setTimeout(() => {
          fb.textContent = "";
        }, 5000);
      }
    });
  }

  function initWeek2VoiceLiveAndUx() {
    state.practiceMode = state.practiceMode || "practice";
    let liveEngine = null;
    let testMicStream = null;
    let testMicCtx = null;
    let testMicRaf = null;
    let testMicTimer = null;

    const viewInterview = document.getElementById("view-interview");
    const btnModePractice = document.getElementById("btnModePractice");
    const btnModeExam = document.getElementById("btnModeExam");
    const btnToggleLive = document.getElementById("btnToggleLiveVoice");
    const liveVoiceBtnLabel = document.getElementById("liveVoiceBtnLabel");

    const btnOpenDeviceCheck = document.getElementById("btnOpenDeviceCheck");
    const deviceCheckModal = document.getElementById("deviceCheckModal");
    const btnCloseDeviceCheck = document.getElementById("btnCloseDeviceCheckModal");
    const btnSkipDeviceCheck = document.getElementById("btnSkipDeviceCheck");
    const btnConfirmDeviceCheck = document.getElementById("btnConfirmDeviceCheck");
    const btnRunMicTest = document.getElementById("btnRunMicTest");
    const btnRunSpeakerTest = document.getElementById("btnRunSpeakerTest");
    const micFillEl = document.getElementById("deviceCheckMicFill");
    const micStatusEl = document.getElementById("deviceCheckMicStatus");
    const speakerStatusEl = document.getElementById("deviceCheckSpeakerStatus");

    function setPracticeMode(mode) {
      const normalized = mode === "exam" ? "exam" : "practice";
      state.practiceMode = normalized;
      if (viewInterview) {
        viewInterview.classList.toggle("exam-mode-active", normalized === "exam");
      }
      if (btnModePractice) btnModePractice.classList.toggle("active", normalized === "practice");
      if (btnModeExam) btnModeExam.classList.toggle("active", normalized === "exam");
      if (el.keywordHintPanel && normalized === "exam") {
        el.keywordHintPanel.style.display = "none";
      }
      if (typeof window.__syncTermGlossaryMode === "function") {
        window.__syncTermGlossaryMode(normalized);
      }
      if (state.currentView === "interview" && state.questionsPlan.length > 0) {
        scheduleActiveSessionSave();
      }
    }

    window.__applyPracticeModeUI = setPracticeMode;

    if (btnModePractice) btnModePractice.addEventListener("click", () => setPracticeMode("practice"));
    if (btnModeExam) btnModeExam.addEventListener("click", () => setPracticeMode("exam"));

    function stopDeviceMicTest() {
      if (testMicRaf) cancelAnimationFrame(testMicRaf);
      if (testMicTimer) clearTimeout(testMicTimer);
      testMicRaf = null;
      testMicTimer = null;
      if (testMicStream) {
        testMicStream.getTracks().forEach(t => t.stop());
        testMicStream = null;
      }
      if (testMicCtx && testMicCtx.state !== "closed") {
        testMicCtx.close().catch(() => {});
      }
      testMicCtx = null;
      if (micFillEl) micFillEl.style.width = "0%";
      if (btnRunMicTest) btnRunMicTest.innerHTML = `${ICONS.micSm} <span>Thử Micro</span>`;
    }

    function openDeviceCheck() {
      if (!deviceCheckModal) return;
      stopDeviceMicTest();
      deviceCheckModal.classList.add("open");
    }

    function closeDeviceCheck() {
      stopDeviceMicTest();
      if (deviceCheckModal) deviceCheckModal.classList.remove("open");
    }

    if (btnOpenDeviceCheck) btnOpenDeviceCheck.addEventListener("click", openDeviceCheck);
    if (btnCloseDeviceCheck) btnCloseDeviceCheck.addEventListener("click", closeDeviceCheck);
    if (btnSkipDeviceCheck) btnSkipDeviceCheck.addEventListener("click", closeDeviceCheck);
    if (btnConfirmDeviceCheck) btnConfirmDeviceCheck.addEventListener("click", closeDeviceCheck);
    if (deviceCheckModal) {
      deviceCheckModal.addEventListener("click", e => {
        if (e.target === deviceCheckModal) closeDeviceCheck();
      });
    }

    if (btnRunMicTest) {
      btnRunMicTest.addEventListener("click", async () => {
        if (testMicStream) {
          stopDeviceMicTest();
          if (micStatusEl) micStatusEl.textContent = "Đã dừng kiểm tra Micro.";
          return;
        }
        try {
          if (micStatusEl) micStatusEl.textContent = "Đang lắng nghe 5 giây... Hãy nói thử một câu!";
          btnRunMicTest.innerHTML = `${ICONS.stopSm} <span>Dừng thử</span>`;
          const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
          testMicStream = stream;
          const AudioCtx = window.AudioContext || window.webkitAudioContext;
          testMicCtx = new AudioCtx();
          const src = testMicCtx.createMediaStreamSource(stream);
          const analyser = testMicCtx.createAnalyser();
          analyser.fftSize = 256;
          src.connect(analyser);
          const dataArr = new Uint8Array(analyser.frequencyBinCount);
          let peakDetected = false;

          const tick = () => {
            if (!testMicStream) return;
            analyser.getByteTimeDomainData(dataArr);
            let sum = 0;
            for (let i = 0; i < dataArr.length; i++) {
              const v = (dataArr[i] - 128) / 128;
              sum += v * v;
            }
            const rms = Math.sqrt(sum / dataArr.length);
            const pct = Math.min(100, Math.round(rms * 420));
            if (micFillEl) micFillEl.style.width = `${pct}%`;
            if (pct > 14 && !peakDetected) {
              peakDetected = true;
              if (micStatusEl) {
                micStatusEl.textContent = "✓ Micro hoạt động rất tốt! Tín hiệu giọng nói rõ ràng.";
              }
            }
            testMicRaf = requestAnimationFrame(tick);
          };
          tick();

          testMicTimer = setTimeout(() => {
            stopDeviceMicTest();
            if (micStatusEl && !peakDetected) {
              micStatusEl.textContent =
                "Chưa nghe thấy tín hiệu lớn. Hãy kiểm tra lại quyền Micro hoặc đưa mic gần hơn.";
            }
          }, 5500);
        } catch (err) {
          stopDeviceMicTest();
          if (micStatusEl) {
            micStatusEl.textContent = "Không mở được Micro. Vui lòng cho phép quyền Micro trên trình duyệt.";
          }
        }
      });
    }

    if (btnRunSpeakerTest) {
      btnRunSpeakerTest.addEventListener("click", async () => {
        if (speakerStatusEl) speakerStatusEl.textContent = "Đang phát giọng mẫu AI Mentor...";
        const sampleText =
          state.selectedLang === "en"
            ? "Hello! I am your Logistics AI Mentor. Your audio is crystal clear."
            : state.selectedLang === "zh"
            ? "你好！我是物流 AI 面试官，语音测试正常。"
            : "Xin chào! Tôi là AI Mentor LogiMentor. Âm thanh đã sẵn sàng cho buổi phỏng vấn.";
        try {
          const url = await fetchGeminiStudioAudioUrl(
            prepareCleanSpokenScript(sampleText, state.selectedLang),
            state.selectedLang,
            state.selectedLevel,
            state.studioVoice
          );
          if (url) {
            const audio = new Audio(url);
            audio.onended = () => {
              if (speakerStatusEl) speakerStatusEl.textContent = "✓ Loa & giọng đọc AI Mentor hoạt động mượt mà!";
            };
            await audio.play();
            return;
          }
        } catch (_) {}
        try {
          const AudioCtx = window.AudioContext || window.webkitAudioContext;
          const ctx = new AudioCtx();
          const osc = ctx.createOscillator();
          const gain = ctx.createGain();
          osc.frequency.value = 523.25;
          gain.gain.value = 0.08;
          osc.connect(gain);
          gain.connect(ctx.destination);
          osc.start();
          osc.stop(ctx.currentTime + 0.35);
          if (speakerStatusEl) speakerStatusEl.textContent = "✓ Đã phát âm báo thử loa thành công!";
        } catch (_) {
          if (speakerStatusEl) speakerStatusEl.textContent = "Vui lòng kiểm tra âm lượng thiết bị của bạn.";
        }
      });
    }

    let liveAccumulatedTurnsText = "";

    function buildLiveQuestionContext() {
      const q = (state.questionsPlan || [])[state.currentQIndex] || {};
      const track = getActiveTrack();
      const isEn = state.selectedLang === "en";
      const isZh = state.selectedLang === "zh";
      const qTitle = isEn
        ? q.title_en || q.title || q.category || ""
        : isZh
        ? q.title_zh || q.title_en || q.title || q.category || ""
        : q.title || q.category || "";
      const qPrompt = isEn
        ? q.question_text_en || q.question_text || ""
        : isZh
        ? q.question_text_zh || q.question_text_en || q.question_text || ""
        : q.spoken_vi || q.question_text || "";

      const activeBoard = isEn
        ? q.case_study_board_en || q.case_study_board
        : isZh
        ? q.case_study_board_zh || q.case_study_board_en || q.case_study_board
        : q.case_study_board;

      const ctxParts = [];
      if (activeBoard) {
        ctxParts.push(`CASE STUDY BOARD DATA:\n${JSON.stringify(activeBoard).slice(0, 2800)}`);
      }
      if (Array.isArray(q.expected_keywords) && q.expected_keywords.length > 0) {
        ctxParts.push(`KEY LOGISTICS TERMS EXPECTED: ${q.expected_keywords.join(", ")}`);
      }
      const caseContext = ctxParts.join("\n");

      const roleTitle = track
        ? isEn
          ? track.nameEn || track.name
          : isZh
          ? track.nameZh || track.nameEn || track.name
          : track.name
        : "Logistics & Supply Chain";

      return {
        lang: state.selectedLang || "vi",
        level: state.selectedLevel || "Junior",
        voice: resolveStudioVoiceName(state.selectedLevel, state.studioVoice),
        roleTitle,
        mentorName: el.mentorNameLabel ? el.mentorNameLabel.textContent.trim() : "AI Mentor LogiMentor",
        questionTitle: qTitle,
        questionPrompt: qPrompt,
        caseContext,
        practiceMode: state.practiceMode || "practice",
        apiKey: state.geminiApiKey || ""
      };
    }

    function buildClientLiveSystemUpdate(ctx) {
      const isEn = ctx.lang === "en";
      const isZh = ctx.lang === "zh";
      const header = isEn
        ? `You are ${ctx.mentorName}, interviewing a ${ctx.level} candidate for "${ctx.roleTitle}". Keep spoken replies concise (2-4 sentences).`
        : isZh
        ? `你是 ${ctx.mentorName}，正在面试 "${ctx.roleTitle}"（${ctx.level}）候选人。每次回复保持简练自然（2-4句）。`
        : `Bạn là ${ctx.mentorName}, đang phỏng vấn trực tiếp Voice-to-Voice vị trí "${ctx.roleTitle}" (cấp độ ${ctx.level}). Mỗi lượt chỉ đối đáp tự nhiên 2-4 câu ngắn gọn.`;
      return [
        header,
        `CURRENT INTERVIEW QUESTION:\nTitle: ${ctx.questionTitle}\nPrompt: ${ctx.questionPrompt}`,
        ctx.caseContext || ""
      ]
        .filter(Boolean)
        .join("\n\n");
    }

    window.__setLiveEngineMutedForTts = muted => {
      if (liveEngine && liveEngine.isConnected) {
        liveEngine.setMuted(Boolean(muted));
      }
    };

    window.__syncLiveQuestionContext = () => {
      // Khởi tạo bộ tích lũy văn bản của câu hỏi hiện tại từ ô nhập (nếu có nháp trước đó)
      liveAccumulatedTurnsText = el.answerTranscriptInput ? el.answerTranscriptInput.value.trim() : "";
      if (!liveEngine || !liveEngine.isConnected) return;
      try {
        const ctx = buildLiveQuestionContext();
        liveEngine.sendContextUpdate(buildClientLiveSystemUpdate(ctx));
      } catch (_) {}
    };

    if (el.btnClearTranscript) {
      el.btnClearTranscript.addEventListener("click", () => {
        liveAccumulatedTurnsText = "";
      });
    }

    if (el.btnToggleScoreJson && window.location.search.includes("debug=1")) {
      el.btnToggleScoreJson.style.display = "inline-flex";
    }

    function setLiveButtonUI(active, labelText) {
      if (!btnToggleLive) return;
      btnToggleLive.classList.toggle("live-active", Boolean(active));
      if (liveVoiceBtnLabel) {
        liveVoiceBtnLabel.textContent = labelText || (active ? "Đang Live (< 1s)" : "Live (< 1s)");
      }
    }

    function stopLiveVoice(silent = false) {
      if (liveEngine) {
        liveEngine.disconnect(silent);
        liveEngine = null;
      }
      setLiveButtonUI(false);
    }

    if (btnToggleLive) {
      btnToggleLive.addEventListener("click", async () => {
        if (liveEngine && liveEngine.isConnected) {
          stopLiveVoice(false);
          setMentorStageVisual("ai_asking", "Đã chuyển về chế độ Theo lượt (Gemini 3.8 TTS + EchoGate).", false);
          return;
        }

        if (typeof window.LogiMentorLiveEngine !== "function") {
          setMentorStageVisual("ai_asking", "Trình duyệt chưa tải được module Live Voice.", false);
          return;
        }

        stopAllAiSpeech();
        if (state.isMicRecording) stopMicRecording();
        setLiveButtonUI(false, "Đang nối Live...");

        liveAccumulatedTurnsText = el.answerTranscriptInput ? el.answerTranscriptInput.value.trim() : "";
        const ctx = buildLiveQuestionContext();
        liveEngine = new window.LogiMentorLiveEngine({
          onStateChange: (st, detail) => {
            if (st === "listening") {
              setLiveButtonUI(true, "Đang Live (< 1s)");
              setMentorStageVisual("user_speaking", detail || "Gemini 4 Live đang lắng nghe bạn...", true);
            } else if (st === "speaking") {
              setLiveButtonUI(true, "AI đang đối đáp...");
              setMentorStageVisual("ai_asking", detail || "AI Mentor đang phản hồi trực tiếp...", true);
            } else if (st === "interrupted") {
              setMentorStageVisual("user_speaking", detail || "Bạn vừa ngắt lời — cứ nói tiếp nhé!", true);
            } else if (st === "disconnected") {
              setLiveButtonUI(false);
            }
          },
          onMicLevel: rms => {
            if (!el.waveformVisualizer) return;
            const bars = el.waveformVisualizer.querySelectorAll(".wf-bar");
            const level = Math.min(1, rms * 10);
            bars.forEach((b, idx) => {
              const factor = 0.4 + 0.6 * Math.abs(Math.sin(Date.now() / 120 + idx * 0.7));
              const h = Math.max(6, Math.round(6 + level * 26 * factor));
              b.style.height = `${h}px`;
            });
          },
          onUserTranscript: fullText => {
            if (el.answerTranscriptInput && fullText) {
              if (!state.firstTypedOrSpokenAt) state.firstTypedOrSpokenAt = Date.now();
              const fixedTurn =
                state.selectedLang === "vi" ? applyPhoneticVietlishFix(fullText) : fullText;
              const combined = [liveAccumulatedTurnsText, fixedTurn].filter(Boolean).join(" ").trim();
              el.answerTranscriptInput.value = combined;
              updateStarBadges(combined);
              saveCurrentQuestionDraft(combined);
            }
          },
          onTurnComplete: ({ userText, aiText }) => {
            if (userText) {
              const fixedUser =
                state.selectedLang === "vi" ? applyPhoneticVietlishFix(userText) : userText;
              liveAccumulatedTurnsText = [liveAccumulatedTurnsText, fixedUser]
                .filter(Boolean)
                .join(" ")
                .trim();
              if (el.answerTranscriptInput) {
                el.answerTranscriptInput.value = liveAccumulatedTurnsText;
                updateStarBadges(liveAccumulatedTurnsText);
                saveCurrentQuestionDraft(liveAccumulatedTurnsText);
              }
            }
            if (aiText) {
              state.lastAiSpokenText = aiText;
            }
            if (aiText && el.chatStream) {
              const bubble = document.createElement("div");
              bubble.className = "chat-msg chat-msg-ai";
              const liveWho = escapeHtml(
                el.mentorNameLabel ? el.mentorNameLabel.textContent.trim() : "AI Mentor"
              );
              bubble.innerHTML = `<div class="chat-msg-meta"><span class="msg-role-badge">${ICONS.zapSm} <span>${liveWho} (Live)</span></span></div><div class="chat-msg-body" style="white-space:pre-line;"></div>`;
              bubble.querySelector(".chat-msg-body").textContent = aiText;
              el.chatStream.appendChild(bubble);
              el.chatStream.scrollTop = el.chatStream.scrollHeight;
            }
          },
          onFallback: () => {
            stopLiveVoice(true);
            setMentorStageVisual(
              "ai_asking",
              "Chế độ Live tạm ngắt — đã tự động chuyển về chế độ Theo lượt ổn định (Gemini 3.8 TTS).",
              false
            );
          }
        });

        const ok = await liveEngine.connect(ctx);
        if (!ok) {
          stopLiveVoice(true);
        }
      });
    }

    window.addEventListener("hashchange", () => {
      if (state.currentView !== "interview") stopLiveVoice(true);
    });
    const btnBackHome = document.getElementById("btnBackHomeFromRoom");
    const btnFinishEarly = document.getElementById("btnFinishSessionEarly");
    if (btnBackHome) btnBackHome.addEventListener("click", () => stopLiveVoice(true));
    if (btnFinishEarly) btnFinishEarly.addEventListener("click", () => stopLiveVoice(true));
  }

  function initThemeToggle() {
    const htmlEl = document.documentElement;
    const btn = document.getElementById("btnThemeToggle");
    const savedTheme = localStorage.getItem("logimentor_theme") || "light";

    function applyTheme(theme) {
      const isDark = theme === "dark";
      htmlEl.setAttribute("data-theme", isDark ? "dark" : "light");
      if (btn) btn.setAttribute("aria-checked", isDark ? "true" : "false");
    }

    applyTheme(savedTheme);
    if (btn) {
      btn.addEventListener("click", () => {
        const next = htmlEl.getAttribute("data-theme") === "dark" ? "light" : "dark";
        localStorage.setItem("logimentor_theme", next);
        applyTheme(next);
      });
    }
  }

  document.addEventListener("DOMContentLoaded", () => {
    initThemeToggle();
    initDOM();
    hydrateCustomTeacherCases();
    ensureVoicesLoaded();
    initSpeechRecognition();
    renderDomainsGrid();
    refreshNavbarGamificationPills();
    bindEvents();
    initTeacherContentStudio();
    initContactSectionForm();
    initWeek2VoiceLiveAndUx();
    renderTeacherLessonsList();
    renderTeacherCustomCasesList();
    renderTeacherAssignmentsList();
    renderResumeSessionBanners();

    let tabHiddenAtMs = 0;
    document.addEventListener("visibilitychange", () => {
      if (state.currentView !== "interview" || state.questionsPlan.length === 0) return;
      if (document.hidden) {
        tabHiddenAtMs = Date.now();
        saveActiveSessionSnapshot();
      } else if (tabHiddenAtMs > 0) {
        const awayMs = Date.now() - tabHiddenAtMs;
        tabHiddenAtMs = 0;
        if (state.practiceMode === "exam" && awayMs >= 1200) {
          if (!state.proctoringLogs) {
            state.proctoringLogs = { tabSwitchCount: 0, fullscreenExitCount: 0, pasteDetected: false };
          }
          state.proctoringLogs.tabSwitchCount = (Number(state.proctoringLogs.tabSwitchCount) || 0) + 1;
          saveActiveSessionSnapshot();
          const count = state.proctoringLogs.tabSwitchCount;
          showRoomLiveToast(
            state.selectedLang === "en"
              ? `⚠️ Exam Mode: Tab switch recorded (#${count}). Please stay on this interview tab.`
              : state.selectedLang === "zh"
              ? `⚠️ 实战考核模式：已记录切出页面（第 ${count} 次），请保持在面试页面。`
              : `⚠️ Chế độ Thực chiến: Đã ghi nhận rời khỏi tab phỏng vấn (${count} lần). Hãy giữ màn hình để đảm bảo minh bạch.`,
            "warn",
            6800
          );
        }
      }
    });

    window.addEventListener("beforeunload", () => {
      if (state.currentView === "interview" && state.questionsPlan.length > 0) {
        saveActiveSessionSnapshot();
      }
    });

    handleHashChange();
    detectServerGeminiStatus();
    syncTeacherContentFromCloud();
  });
})();
