// src/metrics.js
// คำนวณตัวชี้วัดการไหลของงานจาก event log ตามนิยามในเอกสารของอาจารย์
// (https://plearnjai.com/pm269/08-kanban.html)
//
// ใช้ในโหมดทดลอง (USE_MOCK = true) เท่านั้น ของจริงให้ backend คำนวณแล้วส่งรูปแบบเดียวกันนี้มา
// ไฟล์นี้จึงเป็นสูตรอ้างอิงให้เพื่อน backend ด้วย
//
// นิยาม (ความละเอียดของเวลา = 1 วัน นับวันที่ถ่ายภาพ ไม่ใช่วันที่ย้ายจริง)
// - แต่ละคอลัมน์มี role: waiting = รอทำ (Backlog, To Do), active = กำลังทำ (Doing, Review), done = เสร็จ (Done)
//   ถ้าไม่มี role ให้ถือว่าคอลัมน์แรก = waiting, คอลัมน์สุดท้าย = done, ที่เหลือ = active
// - เริ่มทำ  = วันที่ card เข้าคอลัมน์ที่ไม่ใช่ waiting ครั้งแรก
// - เสร็จ    = วันที่ card เข้าคอลัมน์ done (ถ้าถูกย้ายออกภายหลัง ถือว่ายังไม่เสร็จ)
// - WIP      = จำนวน card ที่เริ่มแล้วแต่ยังไม่เสร็จ (นับทุกคอลัมน์ที่เป็น active)
// - Throughput = จำนวน card ที่เสร็จในช่วง 7 วันล่าสุด
// - Cycle time = วันเสร็จ - วันเริ่มทำ (เฉพาะ card ที่เริ่มหลังภาพแรกของโครงการ จึงรู้วันเริ่มจริง)
// - SLE      = cycle time ที่ 85% ของงานเสร็จภายใน (นับตำแหน่ง nearest-rank)
// - อายุงาน (aging) = วันที่ตรวจ - วันเริ่มทำ ของ card ที่ยังไม่เสร็จ
// - ค้างนาน  = อายุงาน >= เกณฑ์ (SLE ถ้ามีข้อมูลพอ ไม่งั้นใช้ค่าเริ่มต้น และไม่ต่ำกว่า MIN_STUCK_DAYS)
// - คอขวด    = คอลัมน์กำลังทำที่มี card มากสุด (>= 3) และไม่ลดลงจาก 7 วันก่อน เป็นสัญญาณให้ตรวจ ไม่ใช่ข้อพิสูจน์
// - นับเฉพาะ event ที่ status = applied หลังตัดบรรทัดที่ถูก supersedes

const DAY_MS = 86400000;
export const DEFAULT_STUCK_DAYS = 5;
export const MIN_STUCK_DAYS = 3;
const MIN_SAMPLES_FOR_SLE = 5;

const dateOf = (iso) => iso.slice(0, 10);
const utc = (d) => Date.parse(`${d}T00:00:00Z`);
export const diffDays = (from, to) => Math.round((utc(to) - utc(from)) / DAY_MS);
export const addDays = (d, n) => new Date(utc(d) + n * DAY_MS).toISOString().slice(0, 10);

export function effectiveApplied(events) {
  const superseded = new Set(events.filter((e) => e.supersedes).map((e) => e.supersedes));
  // เวลาถ่ายเท่ากัน เรียงตามลำดับใน log โดยบรรทัดคำตัดสินใช้ตำแหน่งของ event เดิมที่มันมาแทน
  const byId = new Map(events.map((e, i) => [e.event_id, { e, i }]));
  const position = (e) => {
    let x = byId.get(e.event_id);
    while (x.e.supersedes && byId.has(x.e.supersedes)) x = byId.get(x.e.supersedes);
    return x.i;
  };
  return events
    .filter((e) => !superseded.has(e.event_id) && e.status === "applied")
    .sort((a, b) => a.occurred_at.localeCompare(b.occurred_at) || position(a) - position(b));
}

// role ของคอลัมน์ (ดูนิยามด้านบน)
const roleOf = (columns, i) =>
  columns[i].role ?? (i === 0 ? "waiting" : i === columns.length - 1 ? "done" : "active");
const idsByRole = (columns, role) => columns.filter((_, i) => roleOf(columns, i) === role).map((c) => c.column_id);

// เล่นซ้ำ event ทีละบรรทัด เก็บประวัติรายวันของแต่ละ card
function replay(events, columns, asOf) {
  const waiting = new Set(idsByRole(columns, "waiting"));
  const finished = new Set(idsByRole(columns, "done"));
  const applied = effectiveApplied(events).filter((e) => dateOf(e.occurred_at) <= asOf);
  const firstDay = applied.length ? dateOf(applied[0].occurred_at) : null;
  const cards = new Map();

  for (const e of applied) {
    const d = dateOf(e.occurred_at);
    let c = cards.get(e.card_id);
    if (e.type === "NEW") {
      c = { id: e.card_id, text: e.text_after ?? "", col: e.to_column_id, state: "active", start: null, done: null, startKnown: true, log: [] };
      // card ที่โผล่มาในคอลัมน์ที่ไม่ใช่ waiting ตั้งแต่ภาพแรก ไม่รู้วันเริ่มจริง
      if (!waiting.has(e.to_column_id) && d === firstDay) c.startKnown = false;
      cards.set(e.card_id, c);
    }
    if (!c) continue;
    if (e.type === "MOVED") c.col = e.to_column_id;
    if (e.type === "RESTORED") { c.col = e.to_column_id; c.state = "active"; }
    if (e.type === "EDITED") c.text = e.text_after ?? c.text;
    if (e.type === "REMOVED") c.state = "removed";
    if (!waiting.has(c.col) && !c.start) c.start = d;
    c.done = finished.has(c.col) && c.state === "active" ? c.done ?? d : null;
    c.log.push({ d, col: c.col, state: c.state });
  }
  return { cards: [...cards.values()] };
}

const stateAt = (card, day) => {
  let r = null;
  for (const x of card.log) {
    if (x.d <= day) r = x;
    else break;
  }
  return r;
};

const percentile85 = (values) => {
  if (!values.length) return null;
  const s = [...values].sort((a, b) => a - b);
  return s[Math.ceil(0.85 * s.length) - 1];
};
const round1 = (n) => Math.round(n * 10) / 10;

export function computeMetrics({ events, columns, asOf, boardState = null, cfdDays = 14, weeks = 3 }) {
  const { cards } = replay(events, columns, asOf);
  const wipCols = idsByRole(columns, "active");
  const active = cards.filter((c) => c.state === "active");

  // จำนวน card ในแต่ละคอลัมน์ ณ วันที่ตรวจ
  const countIn = (col, day) =>
    cards.filter((c) => {
      const r = stateAt(c, day);
      return r && r.state === "active" && r.col === col;
    }).length;
  const cards_by_column = Object.fromEntries(columns.map((c) => [c.column_id, countIn(c.column_id, asOf)]));
  const wip_by_column = wipCols.map((id) => ({ column_id: id, count: cards_by_column[id] }));
  const wip_total = wip_by_column.reduce((s, x) => s + x.count, 0);

  // throughput รายสัปดาห์ (7 วันล้วน นับย้อนจากวันที่ตรวจ) เรียงเก่า -> ใหม่
  const doneCards = active.filter((c) => c.done);
  const throughput_weekly = [];
  for (let k = weeks - 1; k >= 0; k--) {
    const end = addDays(asOf, -7 * k);
    const start = addDays(end, -6);
    throughput_weekly.push({ start, end, count: doneCards.filter((c) => c.done >= start && c.done <= end).length });
  }

  // cycle time และ SLE
  const samples = doneCards.filter((c) => c.start && c.startKnown).map((c) => diffDays(c.start, c.done));
  const avg = samples.length ? round1(samples.reduce((a, b) => a + b, 0) / samples.length) : null;
  const sle = percentile85(samples);
  const useSle = samples.length >= MIN_SAMPLES_FOR_SLE && sle !== null;
  const stuck_threshold_days = Math.max(useSle ? sle : DEFAULT_STUCK_DAYS, MIN_STUCK_DAYS);

  // card ค้างนาน: ยังไม่เสร็จและอายุงานถึงเกณฑ์
  const notSeen = new Map();
  if (boardState) {
    for (const c of boardState.cards) {
      if (c.state === "active" && c.last_seen_snapshot_id !== boardState.as_of_snapshot_id) notSeen.set(c.card_id, true);
    }
  }
  const colName = (id) => columns.find((c) => c.column_id === id)?.name ?? id;
  const stuck = active
    .filter((c) => c.start && !c.done && wipCols.includes(c.col))
    .map((c) => ({ card: c, age: diffDays(c.start, asOf) }))
    .filter((x) => x.age >= stuck_threshold_days)
    .sort((a, b) => b.age - a.age)
    .map(({ card: c, age }) => ({
      card_id: c.id,
      text: c.text,
      column_id: c.col,
      age_days: age,
      age_is_lower_bound: !c.startKnown,
      not_seen_in_latest: notSeen.has(c.id),
      reason: `อยู่ใน ${colName(c.col)} ${c.startKnown ? "" : "อย่างน้อย "}${age} วัน (เกณฑ์ ${stuck_threshold_days} วัน)${notSeen.has(c.id) ? " · ไม่พบในภาพล่าสุด" : ""}`,
    }));

  // คอขวด: คอลัมน์กำลังทำที่มี card มากสุด และไม่ลดลงจาก 7 วันก่อน
  let bottleneck_column_id = null;
  let bottleneck_basis = null;
  const top = [...wip_by_column].sort((a, b) => b.count - a.count)[0];
  if (top && top.count >= 3) {
    const before = countIn(top.column_id, addDays(asOf, -7));
    if (top.count >= before) {
      bottleneck_column_id = top.column_id;
      bottleneck_basis = { count: top.count, count_7d_ago: before };
    }
  }

  // cumulative flow: จำนวน card ในแต่ละคอลัมน์ต่อวัน (แต่ละแถบ = 1 คอลัมน์)
  const days = Array.from({ length: cfdDays }, (_, i) => addDays(asOf, i - (cfdDays - 1)));
  const cfd = {
    days,
    columns: columns.map((col) => ({ column_id: col.column_id, counts: days.map((d) => countIn(col.column_id, d)) })),
  };

  return {
    as_of_date: asOf,
    wip_total,
    wip_by_column,
    cards_by_column,
    throughput_per_week: throughput_weekly[throughput_weekly.length - 1].count,
    throughput_weekly,
    done_total: doneCards.length,
    cycle_time_days_avg: avg,
    cycle_time_sle_days: sle,
    cycle_time_samples: samples.length,
    stuck_threshold_days,
    stuck_threshold_source: useSle ? "sle" : "default",
    stuck,
    bottleneck_column_id,
    bottleneck_basis,
    cfd,
  };
}
