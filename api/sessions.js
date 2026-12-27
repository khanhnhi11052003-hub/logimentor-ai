/**
 * /api/sessions — Vercel Serverless API kết nối Supabase PostgreSQL
 *
 * Biến môi trường cần cài trong Vercel Dashboard (Settings -> Environment Variables):
 *   - SUPABASE_URL: https://xxxx.supabase.co
 *   - SUPABASE_ANON_KEY (hoặc SUPABASE_SERVICE_ROLE_KEY)
 *
 * Hỗ trợ:
 *   - GET  /api/sessions?class_code=LOGI-K22A  -> Trả về danh sách phiên thi cho Cổng Giảng viên
 *   - POST /api/sessions                       -> Lưu kết quả buổi phỏng vấn của sinh viên lên Cloud
 */

import { verifyTeacherToken } from "./teacher-auth.js";
import { enforceRateLimit, sanitizeUntrustedText } from "./_rate-limit.js";

function getSupabaseConfig() {
  const url = (process.env.SUPABASE_URL || "https://gcamnevqiwbdoqkfwexi.supabase.co").replace(/\/+$/, "");
  const key =
    process.env.SUPABASE_SERVICE_ROLE_KEY ||
    process.env.SUPABASE_ANON_KEY ||
    "sb_publishable_LhfjnyQxP1WSSYOlx2-LPg_Lt32C04n";
  return { url, key };
}

export default async function handler(req, res) {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Methods", "GET, POST, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type, Authorization, x-teacher-token");

  if (req.method === "OPTIONS") {
    return res.status(200).end();
  }

  const { url, key } = getSupabaseConfig();
  if (!url || !key) {
    return res.status(503).json({
      configured: false,
      error: "Supabase chưa được cấu hình biến môi trường (SUPABASE_URL / SUPABASE_ANON_KEY) trên Vercel."
    });
  }

  const baseEndpoint = `${url}/rest/v1/interview_sessions`;
  const headers = {
    apikey: key,
    Authorization: `Bearer ${key}`,
    "Content-Type": "application/json"
  };

  try {
    if (req.method === "GET") {
      const teacherToken = String(req.headers["x-teacher-token"] || "");
      if (!verifyTeacherToken(teacherToken)) {
        return res.status(401).json({
          configured: true,
          error: "TEACHER_AUTH_REQUIRED",
          message: "Vui lòng đăng nhập quyền Giảng viên để xem dữ liệu lớp học."
        });
      }
      const classCode = String(req.query?.class_code || "")
        .replace(/[(),'"\\]/g, "")
        .trim()
        .slice(0, 32);
      const params = new URLSearchParams({
        select: "*",
        order: "created_at.desc",
        limit: "500"
      });
      if (classCode && classCode.toUpperCase() !== "ALL") {
        params.append("class_code", `eq.${classCode}`);
      } else {
        params.append("class_code", "not.in.(__SYS_CONTENT__,__CONTACT__,__QA_TEST__)");
      }

      const resp = await fetch(`${baseEndpoint}?${params.toString()}`, {
        method: "GET",
        headers
      });

      if (!resp.ok) {
        const errText = await resp.text();
        return res.status(resp.status).json({ configured: true, error: errText });
      }

      const rows = await resp.json();
      return res.status(200).json({ configured: true, sessions: rows });
    }

    if (req.method === "POST") {
      const allowed = await enforceRateLimit(req, res, {
        namespace: "sessions-write",
        maxRequests: 360,
        windowMs: 10 * 60 * 1000,
        scope: "ip-ua"
      });
      if (!allowed) return;

      const body = typeof req.body === "string" ? JSON.parse(req.body) : req.body || {};
      const cleanClassCode = String(body.class_code || "LOGI-K22A")
        .trim()
        .toUpperCase()
        .slice(0, 32);

      // Chặn tuyệt đối việc ghi trái phép vào phân vùng hệ thống của Giảng viên (__SYS_CONTENT__)
      if (cleanClassCode === "__SYS_CONTENT__" || cleanClassCode.startsWith("__SYS_")) {
        return res.status(403).json({
          configured: true,
          ok: false,
          error: "FORBIDDEN_SYSTEM_PARTITION",
          message: "Không được phép ghi trực tiếp vào phân vùng quản trị Giảng viên."
        });
      }

      const payload = {
        session_id: sanitizeUntrustedText(body.session_id || `sess_${Date.now()}`, 80),
        class_code: cleanClassCode,
        mssv: sanitizeUntrustedText(body.mssv || "SV-DEMO", 32) || "SV-DEMO",
        student_name: sanitizeUntrustedText(body.student_name || "Sinh viên Logistics", 120) || "Sinh viên Logistics",
        student_email: sanitizeUntrustedText(body.student_email || "", 120),
        track_id: sanitizeUntrustedText(body.track_id || "WMS", 32) || "WMS",
        level: sanitizeUntrustedText(body.level || "Junior", 32) || "Junior",
        language: sanitizeUntrustedText(body.language || "vi", 12) || "vi",
        total_score: Math.max(0, Math.min(100, Math.round(Number(body.total_score) || 0))),
        radar_scores: body.radar_scores || {
          domain_knowledge: 0,
          case_study_solving: 0,
          kpi_data_thinking: 0,
          communication_star: 0
        },
        matched_keywords: Array.isArray(body.matched_keywords) ? body.matched_keywords.slice(0, 30) : [],
        missing_keywords: Array.isArray(body.missing_keywords) ? body.missing_keywords.slice(0, 30) : [],
        feedback: sanitizeUntrustedText(body.feedback || "", 1000)
      };

      let resp = await fetch(baseEndpoint, {
        method: "POST",
        headers: {
          ...headers,
          Prefer: "return=representation"
        },
        body: JSON.stringify(payload)
      });

      // Nếu trùng session_id khi sinh viên luyện lại (409 / 23505), tự động cấp mã lượt luyện mới để khớp RLS INSERT-only
      if (resp.status === 409) {
        payload.session_id = `${payload.session_id.slice(0, 68)}_r${Date.now().toString(36).slice(-4)}`;
        resp = await fetch(baseEndpoint, {
          method: "POST",
          headers: {
            ...headers,
            Prefer: "return=representation"
          },
          body: JSON.stringify(payload)
        });
      }

      if (!resp.ok) {
        const errText = await resp.text();
        return res.status(resp.status).json({ configured: true, error: errText });
      }

      const saved = await resp.json();
      return res.status(201).json({ configured: true, saved: saved[0] || payload });
    }

    return res.status(405).json({ error: "Method Not Allowed" });
  } catch (err) {
    return res.status(500).json({
      configured: true,
      error: "Cloud Sync Error",
      message: err?.message || String(err)
    });
  }
}
