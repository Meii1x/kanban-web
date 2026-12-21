// src/api.js
// ชั้นเรียกข้อมูลของหน้าเว็บ ทุกหน้าเรียกผ่านไฟล์นี้เท่านั้น
// ตอนนี้ USE_MOCK = true ใช้ข้อมูลจาก data/mockData.json (หลายโครงการ)
// พอ backend (FastAPI) พร้อม ให้ตั้ง VITE_USE_MOCK=false ใน .env.local (ดู .env.example) ไม่ต้องแก้โค้ด
// หมายเหตุ: path และรูปแบบข้อมูลเป็นข้อเสนอ ต้องตรงกับที่ตกลงกับ backend

import { COLUMNS, projects as seedProjects, REFERENCE_DATE } from "./data/mockData";
import * as rules from "./boardRules";
import { columnNamer, columnsOf } from "./columns";
import { computeMetrics } from "./metrics";

export const USE_MOCK = import.meta.env.VITE_USE_MOCK !== "false";
// เรียกผ่านที่อยู่เดียวกับหน้าเว็บ แล้ว vite ส่งต่อไป backend (ดู vite.config.js)
// cookie ของ session จึงส่งได้เสมอ ไม่ว่าเปิดด้วย localhost, 127.0.0.1 หรือมือถือ
const BASE_URL = import.meta.env.VITE_API_BASE_URL || "/api";

// รหัสข้อผิดพลาดตามข้อเสนอ v0.7 (ข้อ 5) และที่ backend ใช้
const ERROR_TEXT = {
  invalid_request: "ข้อมูลที่ส่งไม่ถูกต้อง",
  stale_base: "ภาพนี้เก่ากว่าหรือเท่ากับภาพล่าสุดของกระดาน หรือกระดานเพิ่งเปลี่ยน ให้ตรวจเวลาถ่ายแล้วลองใหม่",
  conflicting_result: "ภาพนี้เคยส่งแล้วแต่เนื้อหาไม่ตรงกับครั้งก่อน",
  unknown_card: "ไม่พบ card นี้",
  unknown_event: "ไม่พบรายการนี้",
  unknown_snapshot: "ไม่พบภาพนี้",
  unknown_note: "ไม่พบ note นี้ในภาพ",
  event_already_reviewed: "รายการนี้ถูกตัดสินไปแล้ว",
  project_not_found: "ไม่พบโครงการนี้",
  board_not_found: "ไม่พบกระดานนี้",
  snapshot_not_found: "ไม่พบภาพนี้",
  target_card_not_found: "ไม่พบ card ที่เลือก",
  only_new_can_be_merged: "รวมได้เฉพาะ card ใหม่ (NEW)",
  only_jpeg_or_png: "รับเฉพาะไฟล์ JPG หรือ PNG",
  file_too_large: "ไฟล์ใหญ่เกินไป",
  bad_taken_at: "เวลาถ่ายไม่ถูกต้อง",
  "Not Found": "backend ยังไม่รองรับคำสั่งนี้",
  "Method Not Allowed": "backend ยังไม่รองรับคำสั่งนี้",
  project_completed: "โครงการนี้เสร็จแล้ว ต้องเปิดโครงการอีกครั้งก่อน",
  duplicate_name: "มีโครงการชื่อนี้แล้ว",
  forbidden: "บัญชีนี้ไม่มีสิทธิ์ทำรายการนี้",
  no_snapshot: "ต้องส่งภาพแรกก่อน จึงจะแก้กระดานได้",
};
export class ApiError extends Error {
  constructor(code, status = null) {
    super(ERROR_TEXT[code] ?? code);
    this.code = code;
    this.status = status; // HTTP status ถ้ามาจาก backend
  }
}
// backend ส่งรหัสมาใน { detail: "..." }
async function toError(res) {
  const body = await res.json().catch(() => null);
  return new ApiError(typeof body?.detail === "string" ? body.detail : `${res.status} ${res.statusText}`, res.status);
}

// บัญชีตัวอย่างของโหมดทดลองเท่านั้น (ของจริงตรวจที่ backend ห้ามใช้รหัสนี้จริง)
// บัญชีทดลอง 1 บัญชีต่อ role (role ดูที่ roles.js)
export const MOCK_ACCOUNTS = [
  { email: "admin@example.com", password: "admin1234", role: "board_manager" },
  { email: "executive@example.com", password: "executive1234", role: "executive" },
];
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
  if (!res.ok) throw await toError(res);
  return res.status === 204 ? null : res.json();
}

// ---------- ข้อมูลจำลองแยกตามโครงการ (อยู่ในหน่วยความจำ รีเฟรชหน้าแล้วกลับเป็นค่าเริ่มต้น) ----------

// รายการโครงการแก้ได้ (สร้าง แก้ชื่อ ลบ ยืนยันเสร็จ) จึงใช้สำเนา
let mockProjects = seedProjects.map((p) => ({ ...p }));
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

// ---------- เข้าสู่ระบบ ----------

// เข้าสู่ระบบ -> { email, role }  role = "executive" | "board_manager"
export async function login(email, password) {
  if (!USE_MOCK) return http("/auth/login", { method: "POST", body: JSON.stringify({ email, password }) });
  await delay();
  const account = MOCK_ACCOUNTS.find((a) => a.email === email.trim().toLowerCase() && a.password === password);
  if (account) {
    const user = { email: account.email, role: account.role };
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

// รายการโครงการ: [{ project_id, name, due_date: "YYYY-MM-DD" | null, completed_at: ISO | null, boards: [{ board_id, name, columns: [{ column_id, name, role }] }] }]
export function getProjects() {
  if (!USE_MOCK) return http("/projects");
  return delay(mockProjects.map((p) => ({
    project_id: p.project_id,
    name: p.name,
    due_date: p.due_date ?? null,
    completed_at: p.completed_at ?? null,
    boards: p.boards,
  })));
}

function changeProject(projectId, values) {
  const p = mockProjects.find((x) => x.project_id === projectId);
  if (!p) return Promise.reject(new ApiError("project_not_found"));
  if (values.name && mockProjects.some((x) => x !== p && x.name === values.name)) return Promise.reject(new ApiError("duplicate_name"));
  Object.assign(p, values);
  return delay({ ok: true });
}

// path ของ 5 คำสั่งนี้เป็นข้อเสนอ backend ยังไม่มี
// สร้างโครงการ -> ตอบ { project_id, ... } กระดานใหม่ใช้ 5 คอลัมน์มาตรฐาน
export function createProject({ name, dueDate }) {
  if (!USE_MOCK) return post("/projects", { name, due_date: dueDate });
  if (mockProjects.some((x) => x.name === name)) return Promise.reject(new ApiError("duplicate_name"));
  const project_id = `prj-${Date.now()}`;
  const board_id = `board-${project_id}`;
  mockProjects.push({
    project_id,
    name,
    due_date: dueDate,
    completed_at: null,
    boards: [{ board_id, name: `กระดาน ${name}`, columns: structuredClone(COLUMNS) }],
    board_state: { project_id, board_id, as_of_snapshot_id: null, recent_snapshots: [], cards: [] },
    snapshots: [],
    events: [],
    summary: { days_since_snapshot: null, days_since_movement: null, health: "no_data" },
  });
  return delay({ project_id, name });
}

export function updateProject(projectId, { name, dueDate }) {
  if (!USE_MOCK) return post(`/projects/${projectId}`, { name, due_date: dueDate }, "PATCH");
  return changeProject(projectId, { name, due_date: dueDate });
}

// หายจากหน้าเว็บ (แนะนำให้ backend ซ่อนไว้แทนการลบจริง เพราะ event log ใช้ในงานวิจัย)
export function deleteProject(projectId) {
  if (!USE_MOCK) return http(`/projects/${projectId}`, { method: "DELETE" });
  if (!mockProjects.some((p) => p.project_id === projectId)) return Promise.reject(new ApiError("project_not_found"));
  mockProjects = mockProjects.filter((p) => p.project_id !== projectId);
  delete stores[projectId];
  return delay({ ok: true });
}

export function completeProject(projectId) {
  if (!USE_MOCK) return post(`/projects/${projectId}/complete`, {});
  return changeProject(projectId, { completed_at: new Date().toISOString() });
}

export function reopenProject(projectId) {
  if (!USE_MOCK) return post(`/projects/${projectId}/reopen`, {});
  return changeProject(projectId, { completed_at: null });
}

// ---------- กระดานและ event ----------

// สถานะกระดานล่าสุด
export function getBoardState(projectId, boardId) {
  if (!USE_MOCK) return http(`/projects/${projectId}/boards/${boardId}/state`);
  const s = storeOf(projectId);
  if (!s) return Promise.reject(new ApiError("project_not_found"));
  return delay(structuredClone(s.board));
}

// event log ทั้งหมด (append-only: รวมบรรทัดที่ supersedes ของเดิม)
export function getEvents(projectId) {
  if (!USE_MOCK) return http(`/projects/${projectId}/events`);
  const s = storeOf(projectId);
  if (!s) return Promise.reject(new ApiError("project_not_found"));
  return delay(structuredClone(s.events));
}

// คำสั่งที่แก้ข้อมูลจำลอง: ทำบนสำเนาก่อน ถ้าผิดพลาดจะไม่บันทึกครึ่งเดียว
function mutate(store, fn) {
  if (!store) return Promise.reject(new ApiError("project_not_found"));
  if (store.project.completed_at) return Promise.reject(new ApiError("project_completed"));
  const draft = { project: store.project, board: structuredClone(store.board), events: [...store.events] };
  try {
    fn(draft);
  } catch (e) {
    return Promise.reject(new ApiError(e.message));
  }
  store.board = draft.board;
  store.events = draft.events;
  return delay({ ok: true });
}
const mutateEvent = (eventId, fn) => {
  const s = storeOfEvent(eventId);
  return s ? mutate(s, fn) : Promise.reject(new ApiError("unknown_event"));
};
const post = (path, body, method = "POST") => http(path, { method, body: JSON.stringify(body) });

// คนยืนยัน/ปฏิเสธ event -> เขียนบรรทัดใหม่ที่ supersedes ของเดิม ไม่แก้ของเก่า
// decision = "confirm" | "reject"
export function reviewEvent(eventId, decision, reviewer = "me") {
  if (!USE_MOCK) return post(`/events/${eventId}/decision`, { decision, reviewer });
  return mutateEvent(eventId, (s) => rules.decide(s, eventId, decision, reviewer));
}

// คนปฏิเสธ NEW แล้วเลือกว่าเป็น card เดิมใบไหน (path เป็นข้อเสนอ backend ยังไม่มี)
export function mergeNewIntoCard(eventId, targetCardId, reviewer = "me") {
  if (!USE_MOCK) return post(`/events/${eventId}/merge`, { target_card_id: targetCardId, reviewer });
  return mutateEvent(eventId, (s) => rules.merge(s, eventId, targetCardId, reviewer));
}

// คนแก้ผลที่ระบบเสนอเป็นอย่างอื่น (path เป็นข้อเสนอ backend ยังไม่มี)
export function correctEvent(eventId, { columnId, text }, reviewer = "me") {
  if (!USE_MOCK) return post(`/events/${eventId}/correct`, { column_id: columnId, text, reviewer });
  return mutateEvent(eventId, (s) => rules.correct(s, eventId, { columnId, text }, reviewer));
}

// คนแก้ card บนกระดานเอง (path เป็นข้อเสนอ backend ยังไม่มี)
// color ไม่ส่งก็ได้ (เช่น ตอนลาก card) = ใช้สีเดิม
export function editCard(projectId, boardId, cardId, { columnId, text, color }, reviewer = "me") {
  if (!USE_MOCK) return post(`/projects/${projectId}/boards/${boardId}/cards/${cardId}`, { column_id: columnId, text, color, reviewer }, "PATCH");
  return mutate(storeOf(projectId), (s) => rules.editCard(s, cardId, { columnId, text, color }, reviewer));
}

// คนเพิ่ม card เอง (path เป็นข้อเสนอ backend ยังไม่มี)
export function addCard(projectId, boardId, { columnId, text, color }, reviewer = "me") {
  if (!USE_MOCK) return post(`/projects/${projectId}/boards/${boardId}/cards`, { column_id: columnId, text, color, reviewer });
  return mutate(storeOf(projectId), (s) => rules.addCard(s, { columnId, text, color }, reviewer));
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
  if (!s) return Promise.reject(new ApiError("project_not_found"));
  const m = computeMetrics({ events: s.events, columns: columnsOf(s.project), asOf: REFERENCE_DATE, boardState: s.board });
  return delay({ ...m, is_mock: true });
}

// จำนวน card ที่ย้ายคอลัมน์ในภาพล่าสุด เทียบกับภาพก่อน (นับเฉพาะ applied)  null = ยังไม่มีภาพก่อนให้เทียบ
function movedInLatest(events, snapshots) {
  const done = snapshots.filter((s) => s.status === "processed").sort((a, b) => Date.parse(a.taken_at) - Date.parse(b.taken_at));
  if (done.length < 2) return null;
  const latest = done.at(-1).snapshot_id;
  return new Set(effectiveEvents(events)
    .filter((e) => e.type === "MOVED" && e.status === "applied" && e.snapshot_id === latest)
    .map((e) => e.card_id)).size;
}

// ภาพรวมทุกโครงการ
// แต่ละโครงการ: project_id, name, health, days_since_snapshot, days_since_movement, pending_review_count,
// wip, wip_by_column: [{ column_id, name, count }], done_total, done_last_7d, throughput_weekly (เก่า -> ใหม่), stuck_count,
// moved_in_latest_snapshot (จำนวน card ที่ย้ายในภาพล่าสุด, null = มีภาพไม่ถึง 2 ภาพ)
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
      wip_by_column: m.wip_by_column.map((c) => ({ ...c, name: columnNamer(p)(c.column_id) })),
      done_total: m.done_total,
      done_last_7d: m.throughput_per_week,
      throughput_weekly: m.throughput_weekly.map((w) => w.count),
      stuck_count: m.stuck.length,
      moved_in_latest_snapshot: movedInLatest(s.events, p.snapshots),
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
    }).then(async (r) => {
      if (r.status === 401) window.dispatchEvent(new Event("auth:expired"));
      if (!r.ok) throw await toError(r);
      return r.json(); // คาดหวัง { snapshot_id }
    });
  }
  // ภาพที่ไม่ใหม่กว่าภาพล่าสุดถูกปฏิเสธ (ข้อ 6 รายการที่ 8)
  const store = storeOf(projectId);
  if (!store) return Promise.reject(new ApiError("project_not_found"));
  if (store.project.completed_at) return Promise.reject(new ApiError("project_completed"));
  const latest = rules.latestTakenAt(store);
  if (latest && Date.parse(takenAtIso) <= Date.parse(latest)) return Promise.reject(new ApiError("stale_base"));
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
