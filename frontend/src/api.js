// src/api.js
// ชั้นเรียกข้อมูลของหน้าเว็บ ทุกหน้าเรียกผ่านไฟล์นี้เท่านั้น
// ตอนนี้ USE_MOCK = true ใช้ข้อมูลจาก data/mockData.json (หลายโครงการ)
// พอ backend (FastAPI) พร้อม ให้ตั้ง USE_MOCK = false แล้วตรวจ path ให้ตรงกับ backend
// หมายเหตุ: path และรูปแบบข้อมูลเป็นข้อเสนอ ต้องตรงกับที่ตกลงกับ backend

import { projects as mockProjects, REFERENCE_DATE } from "./data/mockData";
import { computeMetrics } from "./metrics";

export const USE_MOCK = true;
const BASE_URL = "http://localhost:8000/api"; // ปรับตามที่ backend รัน

// บัญชีตัวอย่างของโหมดทดลองเท่านั้น (ของจริงตรวจที่ backend ห้ามใช้รหัสนี้จริง)
const MOCK_ACCOUNT = { email: "admin@example.com", password: "admin1234" };
export const MOCK_HINT = MOCK_ACCOUNT;
const SESSION_KEY = "mock_session";

const delay = (v) => new Promise((r) => setTimeout(() => r(v), 150));

// ทุกคำขอส่ง cookie ของ session ไปด้วย (backend ต้องเปิด CORS แบบ allow credentials)
// ถ้า backend ตอบ 401 แจ้งทั้งแอปให้กลับไปหน้าเข้าสู่ระบบ
async function http(path, options) {
  const res = await fetch(BASE_URL + path, {
    headers: { "Content-Type": "application/json" },
    credentials: "include",
    ...options,
  });
  if (res.status === 401) window.dispatchEvent(new Event("auth:expired"));
  if (!res.ok) throw new Error(`${res.status} ${res.statusText}`);
  return res.json();
}

// ---------- ข้อมูลจำลองแยกตามโครงการ (อยู่ในหน่วยความจำ รีเฟรชหน้าแล้วกลับเป็นค่าเริ่มต้น) ----------

const stores = {};
function storeOf(projectId) {
  if (!stores[projectId]) {
    const p = mockProjects.find((x) => x.project_id === projectId);
    if (!p) return null;
    stores[projectId] = { project: p, board: structuredClone(p.board_state), events: structuredClone(p.events) };
  }
  return stores[projectId];
}
function storeOfEvent(eventId) {
  for (const p of mockProjects) {
    const s = storeOf(p.project_id);
    if (s.events.some((e) => e.event_id === eventId)) return s;
  }
  return null;
}
const columnsOf = (project) => project.boards[0].columns;

// ---------- เข้าสู่ระบบ ----------

export async function login(email, password) {
  if (!USE_MOCK) return http("/auth/login", { method: "POST", body: JSON.stringify({ email, password }) });
  await delay();
  if (email.trim().toLowerCase() === MOCK_ACCOUNT.email && password === MOCK_ACCOUNT.password) {
    const user = { email: MOCK_ACCOUNT.email };
    sessionStorage.setItem(SESSION_KEY, JSON.stringify(user));
    return user;
  }
  throw new Error("invalid_credentials");
}

export async function logout() {
  if (!USE_MOCK) return http("/auth/logout", { method: "POST" });
  sessionStorage.removeItem(SESSION_KEY);
  return delay({ ok: true });
}

// ผู้ใช้ที่เข้าสู่ระบบอยู่ หรือ null ถ้ายังไม่ได้เข้า
export async function getMe() {
  if (!USE_MOCK) {
    const res = await fetch(BASE_URL + "/auth/me", { credentials: "include" });
    if (res.status === 401) return null;
    if (!res.ok) throw new Error(`${res.status} ${res.statusText}`);
    return res.json();
  }
  const raw = sessionStorage.getItem(SESSION_KEY);
  return delay(raw ? JSON.parse(raw) : null);
}

// ---------- โครงการ ----------

// รายการโครงการ: [{ project_id, name, boards: [{ board_id, name, columns: [{ column_id, name }] }] }]
export function getProjects() {
  if (!USE_MOCK) return http("/projects");
  return delay(mockProjects.map((p) => ({ project_id: p.project_id, name: p.name, boards: p.boards })));
}

// ---------- กระดานและ event ----------

// สถานะกระดานล่าสุด
export function getBoardState(projectId, boardId) {
  if (!USE_MOCK) return http(`/projects/${projectId}/boards/${boardId}/state`);
  const s = storeOf(projectId);
  if (!s) return Promise.reject(new Error("project_not_found"));
  return delay(structuredClone(s.board));
}

// event log ทั้งหมด (append-only: รวมบรรทัดที่ supersedes ของเดิม)
export function getEvents(projectId) {
  if (!USE_MOCK) return http(`/projects/${projectId}/events`);
  const s = storeOf(projectId);
  if (!s) return Promise.reject(new Error("project_not_found"));
  return delay(structuredClone(s.events));
}

// คนยืนยัน/ปฏิเสธ event -> เขียนบรรทัดใหม่ที่ supersedes ของเดิม ไม่แก้ของเก่า
// decision = "confirm" | "reject"
export function reviewEvent(eventId, decision, reviewer = "me") {
  if (!USE_MOCK) {
    return http(`/events/${eventId}/decision`, {
      method: "POST",
      body: JSON.stringify({ decision, reviewer }),
    });
  }
  const s = storeOfEvent(eventId);
  if (!s) return Promise.reject(new Error("unknown_event"));
  const old = s.events.find((e) => e.event_id === eventId);
  if (s.events.some((e) => e.supersedes === eventId)) return Promise.reject(new Error("409 event_already_reviewed"));
  const now = new Date().toISOString();
  s.events.push({
    ...old,
    event_id: `${eventId}-r`,
    status: decision === "confirm" ? "applied" : "rejected",
    supersedes: eventId,
    recorded_at: now,
    decision: { source: decision === "confirm" ? "human_confirmed" : "human_rejected", reviewer, reviewed_at: now },
  });
  // ตัวอย่างการย้อนสถานะเมื่อปฏิเสธ (กฎจริงอยู่ที่ backend)
  if (decision === "reject") {
    const card = s.board.cards.find((c) => c.card_id === old.card_id);
    if (card && old.type === "MOVED") card.column_id = old.from_column_id;
    if (card && old.type === "REMOVED") card.state = "active";
  }
  return delay({ ok: true });
}

// คนปฏิเสธ NEW แล้วเลือกว่าเป็น card เดิมใบไหน
export function mergeNewIntoCard(eventId, targetCardId, reviewer = "me") {
  if (!USE_MOCK) {
    return http(`/events/${eventId}/merge`, {
      method: "POST",
      body: JSON.stringify({ target_card_id: targetCardId, reviewer }),
    });
  }
  const s = storeOfEvent(eventId);
  if (!s) return Promise.reject(new Error("unknown_event"));
  const old = s.events.find((e) => e.event_id === eventId);
  const now = new Date().toISOString();
  s.events.push({
    ...old,
    event_id: `${eventId}-r`,
    status: "rejected",
    supersedes: eventId,
    recorded_at: now,
    decision: { source: "human_confirmed", reviewer, reviewed_at: now },
  });
  // เอา card ที่เกิดจาก NEW ออก และอัปเดต "เห็นล่าสุด" ของ card เดิม
  s.board.cards = s.board.cards.filter((c) => c.card_id !== old.card_id);
  const target = s.board.cards.find((c) => c.card_id === targetCardId);
  if (target) {
    target.last_seen_snapshot_id = old.snapshot_id;
    target.last_seen_at = old.occurred_at;
  }
  return delay({ ok: true });
}

// event log เป็นแบบเพิ่มบรรทัด จึงต้องตัดบรรทัดเก่าที่ถูก supersede ออกก่อนแสดง/นับ
export function effectiveEvents(events) {
  const superseded = new Set(events.filter((e) => e.supersedes).map((e) => e.supersedes));
  return events.filter((e) => !superseded.has(e.event_id));
}

// ---------- ตัวชี้วัด ----------
// ของจริงให้ backend คำนวณจาก event log ที่ applied แล้วตอบรูปแบบเดียวกับที่ computeMetrics (src/metrics.js) ให้

// ตัวชี้วัดรายโครงการ
export function getMetrics(projectId) {
  if (!USE_MOCK) return http(`/projects/${projectId}/metrics`);
  const s = storeOf(projectId);
  if (!s) return Promise.reject(new Error("project_not_found"));
  const m = computeMetrics({ events: s.events, columns: columnsOf(s.project), asOf: REFERENCE_DATE, boardState: s.board });
  return delay({ ...m, is_mock: true });
}

// ภาพรวมทุกโครงการ
// แต่ละโครงการ: project_id, name, health, days_since_snapshot, days_since_movement, pending_review_count,
// wip, done_total, done_last_7d, throughput_weekly (เก่า -> ใหม่), stuck_count
export function getPortfolio() {
  if (!USE_MOCK) return http(`/portfolio`);
  const projects = mockProjects.map((p) => {
    const s = storeOf(p.project_id);
    const m = computeMetrics({ events: s.events, columns: columnsOf(p), asOf: REFERENCE_DATE, boardState: s.board });
    const pending = effectiveEvents(s.events).filter((e) => e.status === "proposed").length;
    return {
      project_id: p.project_id,
      name: p.name,
      ...p.summary,
      pending_review_count: pending,
      wip: m.wip_total,
      done_total: m.done_total,
      done_last_7d: m.throughput_per_week,
      throughput_weekly: m.throughput_weekly.map((w) => w.count),
      stuck_count: m.stuck.length,
    };
  });
  const weeks = projects[0]?.throughput_weekly.length ?? 0;
  const total = Array.from({ length: weeks }, (_, i) => projects.reduce((sum, p) => sum + p.throughput_weekly[i], 0));
  return delay({ as_of_date: REFERENCE_DATE, projects, throughput_weekly_total: total });
}

// ---------- ส่งภาพกระดาน ----------

const snapshots = {};

export function uploadSnapshot(projectId, boardId, file, takenAtIso) {
  if (!USE_MOCK) {
    const form = new FormData();
    form.append("file", file);
    form.append("taken_at", takenAtIso);
    // ไม่ใส่ Content-Type เอง ให้ browser ตั้ง boundary ให้
    return fetch(`${BASE_URL}/projects/${projectId}/boards/${boardId}/snapshots`, {
      method: "POST",
      body: form,
      credentials: "include",
    }).then((r) => {
      if (r.status === 401) window.dispatchEvent(new Event("auth:expired"));
      if (!r.ok) throw new Error(`${r.status} ${r.statusText}`);
      return r.json(); // คาดหวัง { snapshot_id }
    });
  }
  const snapshot_id = `snap-${Date.now()}`;
  // ตั้งชื่อไฟล์ให้มีคำว่า fail เพื่อทดลองกรณีประมวลผลไม่สำเร็จ
  snapshots[snapshot_id] = { startedAt: Date.now(), willFail: /fail/i.test(file.name) };
  return delay({ snapshot_id });
}

export function getSnapshotStatus(snapshotId) {
  if (!USE_MOCK) return http(`/snapshots/${snapshotId}/status`);
  const s = snapshots[snapshotId];
  const t = Date.now() - s.startedAt;
  if (s.willFail && t > 1500) {
    return delay({
      state: "failed",
      steps: ["done", "failed", "waiting", "waiting"],
      warnings: ["ภาพเบลอ ตรวจไม่พบขอบกระดาน", "แสงสะท้อนบนคอลัมน์ Doing"],
    });
  }
  const stage = t < 1000 ? 1 : t < 2500 ? 2 : t < 4000 ? 3 : 4; // จำนวนขั้นที่เสร็จแล้ว
  const steps = [0, 1, 2, 3].map((i) => (i < stage ? "done" : i === stage ? "running" : "waiting"));
  return delay({ state: stage === 4 ? "done" : "processing", steps, warnings: [] });
}
