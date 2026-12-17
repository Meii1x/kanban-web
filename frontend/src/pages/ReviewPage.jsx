// src/pages/ReviewPage.jsx  หน้าให้คนยืนยัน event ที่ระบบไม่แน่ใจ (status = proposed)
import { useCallback, useEffect, useState } from "react";
import CardForm from "../components/CardForm";
import CompletedBanner from "../components/CompletedBanner";
import { isCompleted } from "../projectInfo";
import { columnNamer, columnsOf } from "../columns";
import { correctEvent, effectiveEvents, getBoardState, getEvents, mergeNewIntoCard, reviewEvent } from "../api";

const CUES = [
  ["text", "ข้อความ"],
  ["visual", "ลายมือ"],
  ["color", "สี"],
  ["position", "ตำแหน่ง"],
];
const NEW_CARD = "__new__";
// ต่ำกว่านี้แสดงสีแดง (ข้อ 8.2 ให้ใช้สีส้ม/แดงแต่ไม่ได้กำหนดเกณฑ์ ค่านี้ตั้งเอง)
const LOW_CONFIDENCE = 0.6;
const confClass = (v) => `conf${(v ?? 0) < LOW_CONFIDENCE ? " conf-low" : ""}`;

function summary(ev, colName) {
  switch (ev.type) {
    case "MOVED": return `ย้าย ${colName(ev.from_column_id)} → ${colName(ev.to_column_id)}`;
    case "NEW": return `card ใหม่ใน ${colName(ev.to_column_id)}`;
    case "EDITED": return `แก้ข้อความ “${ev.text_before}” → “${ev.text_after}”`;
    case "REMOVED": return "ถูกเอาออกจากกระดาน";
    case "RESTORED": return `กลับมาที่ ${colName(ev.to_column_id)}`;
    default: return ev.type;
  }
}
// งาน 2 ไม่แนบข้อความมากับ event ย้าย จึงใช้ข้อความจากการ์ดบนกระดานแทน
const titleOf = (ev, board) =>
  ev.text_after ?? ev.text_before ?? board.cards.find((c) => c.card_id === ev.card_id)?.text ?? ev.card_id;
const pct = (v) => `${Math.round((v ?? 0) * 100)}%`;

function Cue({ label, value }) {
  return (
    <div className="cue">
      <span className="cue-label">{label}</span>
      <div className="cue-track" role="img" aria-label={`${label} ${value.toFixed(2)}`}>
        <div className="cue-fill" style={{ width: `${Math.round(value * 100)}%` }} />
      </div>
      <span className="cue-value">{value.toFixed(2)}</span>
    </div>
  );
}

export default function ReviewPage({ projectId, boardId, project, onProjectsChanged, user }) {
  const [board, setBoard] = useState(null);
  const [items, setItems] = useState(null);
  const [selectedId, setSelectedId] = useState(null);
  const [mode, setMode] = useState(null); // null | "merge" | "correct"
  const [target, setTarget] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const [actionError, setActionError] = useState(null);
  const colName = columnNamer(project);
  const locked = isCompleted(project);

  const load = useCallback(async () => {
    const [b, all] = await Promise.all([getBoardState(projectId, boardId), getEvents(projectId)]);
    const list = effectiveEvents(all).filter((e) => e.status === "proposed");
    setBoard(b);
    setItems(list);
    setSelectedId((prev) => (list.some((e) => e.event_id === prev) ? prev : list[0]?.event_id ?? null));
  }, [projectId, boardId]);

  useEffect(() => {
    load().catch((e) => setError(e.message));
  }, [load]);

  async function run(fn) {
    setBusy(true);
    setActionError(null);
    try {
      await fn();
      setMode(null);
      setTarget(null);
      await load();
    } catch (e) {
      setActionError(e.message);
      await load().catch((err) => setError(err.message)); // อาจมีคนตัดสินไปก่อนแล้ว
    } finally {
      setBusy(false);
    }
  }

  if (error) return <div className="page"><div className="banner banner-danger">เกิดข้อผิดพลาด: {error}</div></div>;
  if (!items || !board) return <div className="page muted">กำลังโหลด...</div>;

  const ev = items.find((e) => e.event_id === selectedId);
  const card = ev && board.cards.find((c) => c.card_id === ev.card_id);
  const cardText = (id) => board.cards.find((c) => c.card_id === id)?.text ?? id;

  return (
    <div className="page">
      <div>
        <h1>ให้คนยืนยัน</h1>
        <div className="page-sub">เฉพาะรายการที่ระบบไม่แน่ใจ ที่เหลือผ่านอัตโนมัติ</div>
      </div>

      <CompletedBanner project={project} onProjectsChanged={onProjectsChanged} user={user} />
      {actionError && <div className="banner banner-danger" role="alert">บันทึกไม่สำเร็จ: {actionError}</div>}

      {!ev ? (
        <div className="panel">ไม่มีรายการรอยืนยัน 🎉</div>
      ) : (
        <div className="split">
          <div className="stack side-col">
            <b>รอยืนยัน ({items.length})</b>
            {items.map((e) => (
              <button
                key={e.event_id}
                className={`list-item${e.event_id === selectedId ? " selected" : ""}`}
                onClick={() => { setSelectedId(e.event_id); setMode(null); }}
              >
                <span>
                  <b>{titleOf(e, board)}</b>
                  <div className="muted">{e.type} · {summary(e, colName)}</div>
                </span>
                <span className={confClass(e.confidence)}>{pct(e.confidence)}</span>
              </button>
            ))}
          </div>

          <div className="panel stack grow">
            <div>
              <div className="muted">ระบบเสนอ event ประเภท {ev.type}</div>
              <div style={{ fontSize: 24, fontWeight: 700, marginTop: 4 }}>{titleOf(ev, board)}</div>
              <div style={{ marginTop: 4 }}>{summary(ev, colName)} · ภาพ {ev.snapshot_id}</div>
            </div>

            {mode === "correct" ? (
              <div className="stack">
                <b>ผลที่ถูกต้องคืออะไร</b>
                <CardForm
                  key={ev.event_id}
                  columns={columnsOf(project)}
                  initial={{ text: card?.text ?? titleOf(ev, board), columnId: card?.column_id ?? ev.to_column_id }}
                  busy={locked || busy}
                  submitLabel="บันทึกผลที่แก้"
                  onSubmit={(v) => run(() => correctEvent(ev.event_id, v))}
                  onCancel={() => setMode(null)}
                />
              </div>
            ) : mode !== "merge" ? (
              <>
                <b>หลักฐานการจับคู่ (คะแนนรวม {(ev.match?.score ?? ev.confidence).toFixed(2)})</b>
                {ev.match?.cues
                  ? CUES.map(([k, label]) => <Cue key={k} label={label} value={ev.match.cues[k] ?? 0} />)
                  : <div className="muted">ไม่มีรายละเอียดหลักฐาน</div>}
                {ev.match?.runner_up_card_id && (
                  <div className="muted">
                    ตัวเลือกรอง: {cardText(ev.match.runner_up_card_id)} · คะแนน {(ev.match.runner_up_score ?? 0).toFixed(2)}
                  </div>
                )}
                <div className="btn-row">
                  <button className="btn btn-primary" disabled={locked || busy}
                    onClick={() => run(() => reviewEvent(ev.event_id, "confirm"))}>ยืนยัน</button>
                  <button className="btn" disabled={locked || busy} onClick={() => setMode("correct")}>แก้เป็นอย่างอื่น</button>
                  <button className="btn" disabled={locked || busy}
                    onClick={() => {
                      if (ev.type === "NEW") { setMode("merge"); setTarget(ev.match?.runner_up_card_id ?? null); }
                      else run(() => reviewEvent(ev.event_id, "reject"));
                    }}>ปฏิเสธ</button>
                </div>
              </>
            ) : (
              <fieldset className="stack" style={{ border: 0, padding: 0, margin: 0 }}>
                <legend><b>ไม่ใช่ card ใหม่? เลือก card เดิมที่ตรงกัน</b></legend>
                {board.cards
                  .filter((c) => c.state === "active" && c.card_id !== ev.card_id)
                  .map((c) => (
                    <label key={c.card_id} className={`list-item${target === c.card_id ? " selected" : ""}`}>
                      <span><b>{c.text}</b><div className="muted">{colName(c.column_id)}</div></span>
                      <input type="radio" name="target" checked={target === c.card_id} onChange={() => setTarget(c.card_id)} />
                    </label>
                  ))}
                <label className={`list-item${target === NEW_CARD ? " selected" : ""}`}>
                  <span><b>เป็น card ใหม่จริง</b><div className="muted">ยืนยัน NEW ตามที่ระบบเสนอ</div></span>
                  <input type="radio" name="target" checked={target === NEW_CARD} onChange={() => setTarget(NEW_CARD)} />
                </label>
                <div className="btn-row">
                  <button className="btn btn-primary" disabled={locked || busy || !target}
                    onClick={() => run(() => target === NEW_CARD
                      ? reviewEvent(ev.event_id, "confirm")
                      : mergeNewIntoCard(ev.event_id, target))}>
                    {target === NEW_CARD ? "ยืนยันเป็น card ใหม่" : "รวมกับ card เดิม"}
                  </button>
                  <button className="btn" onClick={() => setMode(null)}>ยกเลิก</button>
                </div>
              </fieldset>
            )}

            <div className="muted">คำตัดสินบันทึกเป็นบรรทัด event ใหม่ที่ supersedes ของเดิม ไม่แก้ของเก่า</div>
          </div>
        </div>
      )}
    </div>
  );
}
