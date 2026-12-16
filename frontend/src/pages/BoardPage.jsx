// src/pages/BoardPage.jsx  หน้ากระดานดิจิทัล
import { useCallback, useEffect, useRef, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { addCard, editCard, effectiveEvents, getBoardState, getEvents } from "../api";
import { columnNamer, columnsOf } from "../columns";
import CardForm from "../components/CardForm";
import CompletedBanner from "../components/CompletedBanner";
import ProjectDialog from "../components/ProjectDialog";
import { dueInfo, isCompleted } from "../projectInfo";

// ป้าย "ไม่พบในภาพล่าสุด": card ที่ active แต่ last_seen ไม่ทันภาพล่าสุด
// นับจำนวนภาพที่ไม่พบจากตำแหน่งใน recent_snapshots (ใหม่สุดอยู่ก่อน)
function missingLabel(card, board) {
  if (card.state !== "active") return null;
  if (card.last_seen_snapshot_id === board.as_of_snapshot_id) return null;
  const n = board.recent_snapshots.indexOf(card.last_seen_snapshot_id);
  return n === -1 ? "ไม่พบในภาพล่าสุด · มากกว่า 5 ภาพ" : `ไม่พบในภาพล่าสุด · ${n} ภาพ`;
}

// ป้ายของ card ที่มี event รอคนยืนยัน
function pendingLabel(ev, columnName) {
  const pct = Math.round((ev.confidence ?? 0) * 100);
  switch (ev.type) {
    case "NEW": return `ใหม่ · รอยืนยัน ${pct}%`;
    case "MOVED": return `ย้ายจาก ${columnName(ev.from_column_id)} · รอยืนยัน ${pct}%`;
    case "EDITED": return `แก้ข้อความ · รอยืนยัน ${pct}%`;
    case "REMOVED": return `อาจถูกเอาออก · รอยืนยัน ${pct}%`;
    case "RESTORED": return `กลับมา · รอยืนยัน ${pct}%`;
    default: return `รอยืนยัน ${pct}%`;
  }
}

function Note({ card, tags, onClick, disabled }) {
  const missing = tags.missing;
  return (
    <button type="button" disabled={disabled} title={disabled ? undefined : tags.pending ? "ไปหน้ายืนยัน" : "แก้ card"} onClick={onClick} className={`note note--${card.color}${missing ? " note--missing" : ""}`}>
      {card.text}
      {tags.pending && <div className="note-tag">{tags.pending}</div>}
      {missing && <div className="note-tag">{missing}</div>}
    </button>
  );
}

export default function BoardPage({ projectId, boardId, project, projects, onProjectsChanged }) {
  const [board, setBoard] = useState(null);
  const [events, setEvents] = useState([]);
  const [error, setError] = useState(null);

  const [editing, setEditing] = useState(null); // null | { card } แก้ใบเดิม | { card: null } เพิ่มใหม่
  const [busy, setBusy] = useState(false);
  const [saveError, setSaveError] = useState(null);
  const [confirming, setConfirming] = useState(false); // หน้าต่างยืนยันโครงการเสร็จ
  const dialog = useRef(null);
  const locked = isCompleted(project);
  const due = dueInfo(project);
  const navigate = useNavigate();
  const columns = columnsOf(project);
  const columnName = columnNamer(project);

  const load = useCallback(
    () => Promise.all([getBoardState(projectId, boardId), getEvents(projectId)]).then(([b, e]) => {
      setBoard(b);
      setEvents(effectiveEvents(e));
    }),
    [projectId, boardId],
  );

  useEffect(() => {
    load().catch((err) => setError(err.message));
  }, [load]);

  useEffect(() => {
    if (editing) dialog.current?.showModal();
  }, [editing]);

  function open(card) {
    setSaveError(null);
    setEditing({ card });
  }

  // แก้ข้อความ ย้ายคอลัมน์ หรือเพิ่ม card เอง -> event ที่ decision.source = human_corrected
  async function save(values) {
    setBusy(true);
    setSaveError(null);
    try {
      if (editing.card) await editCard(projectId, boardId, editing.card.card_id, values);
      else await addCard(projectId, boardId, values);
      setEditing(null);
      await load();
    } catch (err) {
      setSaveError(err.message);
    } finally {
      setBusy(false);
    }
  }

  if (error) return <div className="page"><div className="banner banner-danger">โหลดกระดานไม่สำเร็จ: {error}</div></div>;
  if (!board) return <div className="page muted">กำลังโหลด...</div>;

  const cards = board.cards.filter((c) => c.state === "active");
  const pendingEvents = events.filter((e) => e.status === "proposed");
  const pendingByCard = Object.fromEntries(pendingEvents.map((e) => [e.card_id, e]));

  // วันแรก: ยังไม่เคยมีภาพ (as_of_snapshot_id เป็น null)
  const isEmpty = board.as_of_snapshot_id === null;
  const lastSeen = cards.map((c) => c.last_seen_at).sort().at(-1);

  return (
    <div className="page">
      <div className="page-head">
        <div>
        <h1>กระดานดิจิทัล</h1>
        <div className="page-sub">
          {isEmpty
            ? "ยังไม่มีภาพของกระดานนี้"
            : `อัปเดตจากภาพล่าสุด ${new Date(lastSeen).toLocaleString("th-TH", { dateStyle: "medium", timeStyle: "short" })} · ${cards.length} card`}
        </div>
        <div className="page-sub">กำหนดเสร็จ {due.date}{due.left && <> · <b className={due.cls}>{due.left}</b></>}</div>
        </div>
        {!locked && (
          <div className="btn-row">
            {!isEmpty && <button type="button" className="btn btn-soft" onClick={() => open(null)}>+ เพิ่ม card</button>}
            <button type="button" className="btn btn-good" onClick={() => setConfirming(true)}>ยืนยันว่าโครงการเสร็จ</button>
          </div>
        )}
      </div>

      <CompletedBanner project={project} onProjectsChanged={onProjectsChanged} />
      {confirming && (
        <ProjectDialog mode="complete" project={project} projects={projects}
          onClose={() => setConfirming(false)}
          onDone={() => { setConfirming(false); onProjectsChanged().catch((e) => setError(e.message)); }} />
      )}

      {!locked && pendingEvents.length > 0 && (
        <Link to={`/p/${projectId}/review`} className="banner">
          <span>มี {pendingEvents.length} รายการที่ระบบไม่แน่ใจ รอคุณยืนยัน</span>
          <b>ไปหน้ายืนยัน →</b>
        </Link>
      )}

      <div className="board">
        {columns.map((col) => {
          const inCol = cards.filter((c) => c.column_id === col.column_id);
          return (
            <section key={col.column_id} className="column" aria-label={col.name}>
              <div className="column-head">
                <span>{col.name}</span>
                <span className="muted">{inCol.length}</span>
              </div>
              {inCol.map((card) => (
                <Note
                  key={card.card_id}
                  card={card}
                  disabled={locked}
                  onClick={() => (pendingByCard[card.card_id] ? navigate(`/p/${projectId}/review`) : open(card))}
                  tags={{
                    pending: pendingByCard[card.card_id] && pendingLabel(pendingByCard[card.card_id], columnName),
                    missing: missingLabel(card, board),
                  }}
                />
              ))}
            </section>
          );
        })}
      </div>

      {editing && (
        <dialog ref={dialog} className="dialog" aria-labelledby="card-dialog-title" onClose={() => setEditing(null)}>
          <h2 id="card-dialog-title">{editing.card ? "แก้ card" : "เพิ่ม card"}</h2>
          <p className="muted">บันทึกในประวัติว่าคนแก้ · อย่าลืมแก้บนกระดานจริงให้ตรงกัน</p>
          {saveError && <div className="banner banner-danger" role="alert">บันทึกไม่สำเร็จ: {saveError}</div>}
          <CardForm
            columns={columns}
            initial={editing.card ? { text: editing.card.text, columnId: editing.card.column_id } : { text: "", columnId: columns[0]?.column_id }}
            askColor={!editing.card}
            busy={busy}
            submitLabel={editing.card ? "บันทึก" : "เพิ่ม card"}
            onSubmit={save}
            onCancel={() => setEditing(null)}
          />
        </dialog>
      )}

      {isEmpty && !locked && (
        <div className="panel" style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 12, flexWrap: "wrap" }}>
          <div>
            <b>เริ่มจากส่งภาพแรก</b>
            <div className="page-sub">card ทั้งหมดจะถูกสร้างเป็นรายการใหม่ (NEW) จากภาพแรก</div>
          </div>
          <Link to={`/p/${projectId}/upload`} className="btn btn-primary">ส่งภาพแรก</Link>
        </div>
      )}
    </div>
  );
}
