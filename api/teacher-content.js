/**
 * /api/teacher-content — Đồng bộ Giáo án & Case Study của Giảng viên qua Supabase Cloud
 *
 * - GET  /api/teacher-content : Công khai cho mọi thiết bị Sinh viên & Giảng viên tải Giáo án + Case Study mới nhất
 * - POST /api/teacher-content : Yêu cầu x-teacher-token hợp lệ (chỉ Giảng viên được đăng tải hoặc xóa)
 *
 * Tương thích tức thì 100% với bảng `public.interview_sessions` sẵn có (qua phân vùng `class_code = '__SYS_CONTENT__'`)
 * mà không bắt buộc tạo bảng thủ công trước khi chạy Pilot.
 */

import { verifyTeacherToken } from "./teacher-auth.js";
import { enforceRateLimit } from "./_rate-limit.js";

const SYS_CLASS_CODE = "__SYS_CONTENT__";
const DEFAULT_SUPABASE_URL = "https://gcamnevqiwbdoqkfwexi.supabase.co";
const DEFAULT_SUPABASE_KEY = "sb_publishable_LhfjnyQxP1WSSYOlx2-LPg_Lt32C04n";

function getSupabaseConfig() {
  const url = (process.env.SUPABASE_URL || DEFAULT_SUPABASE_URL).replace(/\/+$/, "");
  const key =
    process.env.SUPABASE_SERVICE_ROLE_KEY ||
    process.env.SUPABASE_ANON_KEY ||
    DEFAULT_SUPABASE_KEY;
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
  const baseEndpoint = `${url}/rest/v1/interview_sessions`;
  const headers = {
    apikey: key,
    Authorization: `Bearer ${key}`,
    "Content-Type": "application/json"
  };

  try {
    if (req.method === "GET") {
      const params = new URLSearchParams({
        select: "session_id,mssv,student_name,track_id,level,feedback,created_at",
        class_code: `eq.${SYS_CLASS_CODE}`,
        order: "created_at.desc",
        limit: "300"
      });

      const resp = await fetch(`${baseEndpoint}?${params.toString()}`, {
        method: "GET",
        headers
      });

      if (!resp.ok) {
        const errText = await resp.text();
        return res.status(resp.status).json({ ok: false, error: errText });
      }

      const rows = await resp.json();
      const seenIds = new Set();
      const lessons = [];
      const cases = [];
      const gradeOverrides = [];
      const assignments = [];

      // Duyệt theo thứ tự created_at.desc (bản ghi mới nhất trước):
      // Nếu gặp bản ghi mới hơn TOMBSTONE thì giữ lại; nếu gặp TOMBSTONE trước thì đánh dấu đã xóa mọi bản cũ hơn.
      rows.forEach(r => {
        if (r.mssv === "TOMBSTONE") {
          const deletedId = String(r.student_name || "").trim();
          if (deletedId) seenIds.add(deletedId);
          return;
        }
        if (
          r.mssv !== "LESSON" &&
          r.mssv !== "CASE" &&
          r.mssv !== "GRADE_OVR" &&
          r.mssv !== "ASSIGNMENT"
        ) {
          return;
        }
        let parsed = null;
        try {
          parsed = JSON.parse(r.feedback || "{}");
        } catch (_) {
          return;
        }
        const itemId = String(parsed.id || r.session_id || "").trim();
        if (!itemId || seenIds.has(itemId)) return;
        seenIds.add(itemId);

        if (r.mssv === "LESSON") {
          lessons.push(parsed);
        } else if (r.mssv === "CASE") {
          cases.push(parsed);
        } else if (r.mssv === "GRADE_OVR") {
          gradeOverrides.push(parsed);
        } else if (r.mssv === "ASSIGNMENT") {
          assignments.push(parsed);
        }
      });

      return res.status(200).json({
        ok: true,
        lessons,
        cases,
        gradeOverrides,
        assignments
      });
    }

    if (req.method === "POST") {
      const allowed = await enforceRateLimit(req, res, {
        namespace: "teacher-content-write",
        maxRequests: 120,
        windowMs: 10 * 60 * 1000,
        scope: "ip"
      });
      if (!allowed) return;

      const teacherToken = String(req.headers["x-teacher-token"] || "");
      if (!verifyTeacherToken(teacherToken)) {
        return res.status(401).json({
          ok: false,
          error: "TEACHER_AUTH_REQUIRED",
          message: "Phiên đăng nhập Giảng viên không hợp lệ hoặc đã hết hạn."
        });
      }

      const body = typeof req.body === "string" ? JSON.parse(req.body) : req.body || {};
      const action = String(body.action || "").trim();

      if (action === "delete") {
        const targetId = String(body.targetId || "").trim();
        if (!targetId) {
          return res.status(400).json({ ok: false, error: "Missing targetId" });
        }

        const tombstoneRow = {
          session_id: `sys_del_${targetId}_${Date.now()}`.slice(0, 95),
          class_code: SYS_CLASS_CODE,
          mssv: "TOMBSTONE",
          student_name: targetId.slice(0, 120),
          student_email: "",
          track_id: "SYS",
          level: "Junior",
          language: "vi",
          total_score: 0,
          feedback: ""
        };

        const resp = await fetch(baseEndpoint, {
          method: "POST",
          headers: { ...headers, Prefer: "return=minimal" },
          body: JSON.stringify(tombstoneRow)
        });

        if (!resp.ok) {
          const errText = await resp.text();
          return res.status(resp.status).json({ ok: false, error: errText });
        }

        return res.status(200).json({ ok: true, deletedId: targetId });
      }

      if (
        action === "save_lesson" ||
        action === "save_case" ||
        action === "save_grade_override" ||
        action === "save_assignment"
      ) {
        const item = body.item || {};
        const isLesson = action === "save_lesson";
        const isGradeOverride = action === "save_grade_override";
        const isAssignment = action === "save_assignment";
        const itemId = String(
          item.id ||
            `${
              isLesson ? "lesson" : isGradeOverride ? "govr" : isAssignment ? "asgn" : "custom_case"
            }_${Date.now()}`
        ).trim();
        item.id = itemId;

        // Luôn gắn hậu tố timestamp cho session_id để cập nhật lại Giáo án / Case Study không bị lỗi 409 trên RLS INSERT-only
        const rowPayload = {
          session_id: `sys_${itemId}_${Date.now()}`.slice(0, 95),
          class_code: SYS_CLASS_CODE,
          mssv: isLesson ? "LESSON" : isGradeOverride ? "GRADE_OVR" : isAssignment ? "ASSIGNMENT" : "CASE",
          student_name: String(item.title || item.code || item.studentName || "Nội dung Giảng viên").slice(0, 120),
          student_email: "",
          track_id: String(item.trackId || "tms").slice(0, 32),
          level: String(item.level || "Junior").slice(0, 32),
          language: "vi",
          total_score: Number.isFinite(Number(item.overrideScore)) ? Number(item.overrideScore) : 100,
          feedback: JSON.stringify(item)
        };

        const resp = await fetch(baseEndpoint, {
          method: "POST",
          headers: { ...headers, Prefer: "return=representation" },
          body: JSON.stringify(rowPayload)
        });

        if (!resp.ok) {
          const errText = await resp.text();
          return res.status(resp.status).json({ ok: false, error: errText });
        }

        return res.status(201).json({ ok: true, saved: item });
      }

      return res.status(400).json({ ok: false, error: "Invalid action" });
    }

    return res.status(405).json({ error: "Method Not Allowed" });
  } catch (err) {
    return res.status(500).json({
      ok: false,
      error: "TEACHER_CONTENT_SYNC_ERROR",
      message: err?.message || String(err)
    });
  }
}
