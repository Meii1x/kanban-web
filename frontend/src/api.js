// src/api.js
// ชั้นเรียกข้อมูลของหน้าเว็บ ทุกหน้าเรียกผ่านไฟล์นี้เท่านั้น
// ตอนนี้ USE_MOCK = true ใช้ข้อมูลจาก data/mockData.js
// พอ backend (FastAPI) พร้อม ให้ตั้ง USE_MOCK = false แล้วตรวจ path ให้ตรงกับ backend
// หมายเหตุ: path และรูปแบบข้อมูลด้านล่างเป็นข้อเสนอ ยังไม่ได้ตกลงกับ backend

import {
  boardState as mockBoard,
  events as mockEvents,
  projects as mockProjects,
  REFERENCE_DATE,
} from "./data/mockData";

export const USE_MOCK = true;
const BASE_URL = "http://localhost:8000/api"; // ปรับตามที่ backend รัน

// บัญชีตัวอย่างของโหมดทดลองเท่านั้น (ของจริงตรวจที่ backend ห้ามใช้รหัสนี้จริง)
const MOCK_ACCOUNT = { email: "admin@example.com", password: "admin1234" };
export const MOCK_HINT = MOCK_ACCOUNT;
const SESSION_KEY = "mock_session";

// สำเนาในหน่วยความจำ ให้กดยืนยัน/ปฏิเสธในหน้าเว็บแล้วเห็นผลระหว่างทดลอง
const store = {
  board: structuredClone(mockBoard),
  events: structuredClone(mockEvents),
};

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

// ---------- กระดานและ event ----------

// สถานะกระดานล่าสุด
export function getBoardState(projectId, boardId) {
  if (USE_MOCK) return delay(structuredClone(store.board));
  return http(`/projects/${projectId}/boards/${boardId}/state`);
}

// event log ทั้งหมด (append-only: รวมบรรทัดที่ supersedes ของเดิม)
export function getEvents(projectId) {
  if (USE_MOCK) return delay(structuredClone(store.events));
  return http(`/projects/${projectId}/events`);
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
  const old = store.events.find((e) => e.event_id === eventId);
  if (!old) return Promise.reject(new Error("unknown_event"));
  store.events.push({
    ...old,
    event_id: `${eventId}-r`,
    status: decision === "confirm" ? "applied" : "rejected",
    supersedes: eventId,
    decision: {
      source: "human_confirmed",
      reviewer,
      reviewed_at: new Date().toISOString(),
    },
  });
  // ตัวอย่างการย้อนสถานะเมื่อปฏิเสธ MOVED (กฎจริงอยู่ที่ backend)
  if (decision === "reject" && old.type === "MOVED") {
    const card = store.board.cards.find((c) => c.card_id === old.card_id);
    if (card) card.column_id = old.from_column_id;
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
  const old = store.events.find((e) => e.event_id === eventId);
  if (!old) return Promise.reject(new Error("unknown_event"));
  store.events.push({
    ...old,
    event_id: `${eventId}-r`,
    status: "rejected",
    supersedes: eventId,
    decision: { source: "human_confirmed", reviewer, reviewed_at: new Date().toISOString() },
  });
  // เอา card ที่เกิดจาก NEW ออก และอัปเดต "เห็นล่าสุด" ของ card เดิม
  store.board.cards = store.board.cards.filter((c) => c.card_id !== old.card_id);
  const target = store.board.cards.find((c) => c.card_id === targetCardId);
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

// ตัวชี้วัดรายโครงการ (ของจริงให้ backend คำนวณจาก event log ที่ applied)
export function getMetrics(projectId) {
  if (!USE_MOCK) return http(`/projects/${projectId}/metrics`);
  return delay({
    is_mock: true,
    wip_total: 3,
    throughput_per_week: 3,
    cycle_time_days_avg: 4.2,
    bottleneck_column_id: "col-doing",
    stuck: [
      { card_id: "card-snap-20261208-01-005", text: "ลองใช้ lib X", column_id: "col-doing", reason: "ไม่พบในภาพล่าสุด 1 ภาพ" },
      { card_id: "card-snap-20261208-01-003", text: "เขียน API", column_id: "col-doing", reason: "อยู่ในคอลัมน์นี้ 5 วัน" },
    ],
    cfd: {
      days: ["8 ธ.ค.", "9 ธ.ค.", "10 ธ.ค.", "11 ธ.ค.", "12 ธ.ค.", "13 ธ.ค.", "14 ธ.ค."],
      todo: [5, 5, 4, 4, 3, 2, 1],
      doing: [0, 1, 2, 3, 3, 3, 4],
      done: [0, 0, 1, 1, 2, 3, 3],
    },
  });
}

// ภาพรวมทุกโครงการ (ตัวเลข summary ให้ backend คำนวณจาก event log ที่ applied)
export function getPortfolio() {
  if (!USE_MOCK) return http(`/portfolio`);
  return delay({
    as_of_date: REFERENCE_DATE,
    projects: mockProjects.map((p) => ({ project_id: p.project_id, name: p.name, ...p.summary })),
  });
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
