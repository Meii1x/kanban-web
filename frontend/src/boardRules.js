// src/boardRules.js
// กฎอัปเดตสถานะกระดานเมื่อคนตัดสินหรือแก้ผล ตามข้อเสนอรอยต่องาน 2-งาน 3 v0.7 (ข้อ 3, ข้อ 6 และข้อ 8)
// ใช้ในโหมดทดลองเท่านั้น ของจริงอยู่ที่ backend (ไฟล์นี้เป็นตัวอย่างอ้างอิงให้เพื่อน backend ได้)
//
// - event log เพิ่มบรรทัดอย่างเดียว ไม่แก้ของเก่า
// - ยืนยัน   = บรรทัดใหม่ supersedes + applied  + human_confirmed (สถานะกระดานไม่เปลี่ยน เพราะ proposed ใช้ผลไปแล้ว)
// - ปฏิเสธ   = บรรทัดใหม่ supersedes + rejected + human_confirmed แล้วย้อนผลของ event เดิม
// - แก้เป็นอย่างอื่น = บรรทัด rejected ของ event เดิม + event ใหม่ human_corrected
// - card ที่คนเพิ่มเอง card_id ขึ้นต้นด้วย card-manual-

let seq = 0;
const uid = () => `${Date.now()}-${++seq}`;

// store = { project, board, events }
const findCard = (store, cardId) => store.board.cards.find((c) => c.card_id === cardId);

// เวลาถ่ายของภาพล่าสุด (occurred_at ต้องเป็นเวลาถ่ายภาพ ไม่ใช่เวลาที่คนกด)
export function latestTakenAt(store) {
  const snap = store.project.snapshots.find((s) => s.snapshot_id === store.board.as_of_snapshot_id);
  return snap?.taken_at ?? null;
}

export function openEvent(store, eventId) {
  const ev = store.events.find((e) => e.event_id === eventId);
  if (!ev) throw new Error("unknown_event");
  if (ev.status !== "proposed" || store.events.some((e) => e.supersedes === eventId)) throw new Error("event_already_reviewed");
  return ev;
}

// บรรทัดคำตัดสินที่มาแทน event เดิม
function writeDecision(store, ev, status, source, reviewer) {
  const now = new Date().toISOString();
  store.events.push({
    ...ev,
    event_id: `${ev.event_id}-r`,
    supersedes: ev.event_id,
    recorded_at: now,
    status,
    decision: { source, reviewer, reviewed_at: now },
  });
}

// ย้อนผลของ event ที่ถูกปฏิเสธ
// เอกสารระบุไว้แค่ MOVED และ REMOVED ส่วน EDITED และ RESTORED ใช้หลักเดียวกัน
function undo(card, ev) {
  if (!card) return;
  if (ev.type === "MOVED") card.column_id = ev.from_column_id;
  if (ev.type === "REMOVED") card.state = "active";
  if (ev.type === "EDITED") card.text = ev.text_before;
  if (ev.type === "RESTORED") card.state = "removed";
}

// เขียน event ที่คนแก้ (applied ทันที) แล้วอัปเดต card
function writeHuman(store, card, type, { columnId = card.column_id, text = card.text, at, reviewer }) {
  const now = new Date().toISOString();
  store.events.push({
    schema_version: "1.0",
    event_id: `evt-human-${uid()}`,
    supersedes: null,
    project_id: store.project.project_id,
    board_id: store.board.board_id,
    snapshot_id: at.snapshot_id,
    occurred_at: at.occurred_at,
    recorded_at: now,
    type,
    card_id: card.card_id,
    note_id: at.note_id ?? null,
    from_column_id: type === "NEW" ? null : card.column_id,
    to_column_id: columnId,
    text_before: type === "NEW" ? null : card.text,
    text_after: text,
    color: card.color,
    match: type === "NEW" ? null : { score: 1, method: "human" },
    confidence: 1,
    status: "applied",
    decision: { source: "human_corrected", reviewer, reviewed_at: now },
  });
  card.column_id = columnId;
  card.text = text;
  card.state = "active";
}

// ย้ายและแก้ข้อความพร้อมกัน = 2 event ตามคู่มือ
function writeChanges(store, card, { columnId, text, at, reviewer }) {
  let n = 0;
  if (columnId !== card.column_id) { writeHuman(store, card, "MOVED", { columnId, at, reviewer }); n++; }
  if (text !== card.text) { writeHuman(store, card, "EDITED", { text, at, reviewer }); n++; }
  return n;
}

const cleanText = (text) => {
  const t = text.trim();
  if (!t) throw new Error("invalid_request");
  return t;
};

export function decide(store, eventId, decision, reviewer) {
  const ev = openEvent(store, eventId);
  if (decision === "confirm") return writeDecision(store, ev, "applied", "human_confirmed", reviewer);
  writeDecision(store, ev, "rejected", "human_confirmed", reviewer);
  undo(findCard(store, ev.card_id), ev);
}

// แก้เป็นอย่างอื่น: ผลของระบบผิด และคนบอกคอลัมน์/ข้อความที่ถูก
export function correct(store, eventId, { columnId, text }, reviewer) {
  const ev = openEvent(store, eventId);
  const card = findCard(store, ev.card_id);
  if (!card) throw new Error("unknown_card");
  const value = cleanText(text);
  const at = { snapshot_id: ev.snapshot_id, occurred_at: ev.occurred_at, note_id: ev.note_id };
  writeDecision(store, ev, "rejected", "human_confirmed", reviewer);
  undo(card, ev);
  // NEW/RESTORED: card ยังไม่มี (หรือยังไม่กลับมา) ใน log จึงต้องออกชนิดเดิมด้วยค่าที่ถูก
  if (ev.type === "NEW") writeHuman(store, card, "NEW", { columnId, text: value, at, reviewer });
  else {
    if (ev.type === "RESTORED") writeHuman(store, card, "RESTORED", { columnId, at, reviewer });
    writeChanges(store, card, { columnId, text: value, at, reviewer });
  }
}

// ปฏิเสธ NEW เพราะเป็น card เดิม: รวมเข้ากับ card เดิม
// ไม่คัดลอกข้อความจาก note เพราะ OCR อ่านผิดได้ (ข้อ 3)
export function merge(store, eventId, targetCardId, reviewer) {
  const ev = openEvent(store, eventId);
  const target = findCard(store, targetCardId);
  if (ev.type !== "NEW") throw new Error("invalid_request");
  if (!target || targetCardId === ev.card_id) throw new Error("unknown_card");
  const dup = findCard(store, ev.card_id);
  const columnId = dup?.column_id ?? ev.to_column_id;
  const moved = columnId !== target.column_id;
  // คอลัมน์เท่าเดิมไม่มีชนิด event ให้ออก จึงบันทึก human_corrected ไว้ที่บรรทัดปฏิเสธแทน
  writeDecision(store, ev, "rejected", moved ? "human_confirmed" : "human_corrected", reviewer);
  if (moved) {
    const at = { snapshot_id: ev.snapshot_id, occurred_at: ev.occurred_at, note_id: ev.note_id };
    writeHuman(store, target, "MOVED", { columnId, at, reviewer });
  }
  if (dup) {
    // คงสีของ card เดิม เพราะสีจากภาพอาจอ่านผิด
    for (const k of ["bbox", "embedding", "last_seen_snapshot_id", "last_seen_at"]) target[k] = dup[k];
    store.board.cards = store.board.cards.filter((c) => c !== dup);
  }
}

const currentAt = (store) => {
  const occurred_at = latestTakenAt(store);
  if (!occurred_at) throw new Error("no_snapshot");
  return { snapshot_id: store.board.as_of_snapshot_id, occurred_at };
};

// คนแก้ข้อความหรือย้ายคอลัมน์บนกระดาน
export function editCard(store, cardId, { columnId, text, color }, reviewer) {
  const card = findCard(store, cardId);
  if (!card) throw new Error("unknown_card");
  writeChanges(store, card, { columnId, text: cleanText(text), at: currentAt(store), reviewer });
  if (color) card.color = color; // ไม่มี event ชนิดแก้สี จึงไม่ขึ้นในประวัติ
}

// คนเพิ่ม card เอง
export function addCard(store, { columnId, text, color }, reviewer) {
  const value = cleanText(text);
  const at = currentAt(store);
  const card = {
    card_id: `card-manual-${uid()}`,
    column_id: columnId,
    text: value,
    color,
    bbox: null,
    embedding: null,
    state: "active",
    last_seen_snapshot_id: at.snapshot_id,
    last_seen_at: at.occurred_at,
  };
  writeHuman(store, card, "NEW", { at, reviewer });
  store.board.cards.push(card);
}
