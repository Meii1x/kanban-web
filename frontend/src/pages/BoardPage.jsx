// src/pages/BoardPage.jsx  หน้ากระดานดิจิทัล
import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { COLUMNS } from "../data/mockData";
import { effectiveEvents, getBoardState, getEvents } from "../api";

const columnName = (id) => COLUMNS.find((c) => c.column_id === id)?.name ?? id;

// ป้าย "ไม่พบในภาพล่าสุด": card ที่ active แต่ last_seen ไม่ทันภาพล่าสุด
// นับจำนวนภาพที่ไม่พบจากตำแหน่งใน recent_snapshots (ใหม่สุดอยู่ก่อน)
function missingLabel(card, board) {
  if (card.state !== "active") return null;
  if (card.last_seen_snapshot_id === board.as_of_snapshot_id) return null;
  const n = board.recent_snapshots.indexOf(card.last_seen_snapshot_id);
  return n === -1 ? "ไม่พบในภาพล่าสุด · มากกว่า 5 ภาพ" : `ไม่พบในภาพล่าสุด · ${n} ภาพ`;
}

// ป้ายของ card ที่มี event รอคนยืนยัน
function pendingLabel(ev) {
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

function Note({ card, tags }) {
  const missing = tags.missing;
  return (
    <div className={`note note--${card.color}${missing ? " note--missing" : ""}`}>
      {card.text}
      {tags.pending && <div className="note-tag">{tags.pending}</div>}
      {missing && <div className="note-tag">{missing}</div>}
    </div>
  );
}

export default function BoardPage({ projectId, boardId }) {
  const [board, setBoard] = useState(null);
  const [events, setEvents] = useState([]);
  const [error, setError] = useState(null);

  useEffect(() => {
    Promise.all([getBoardState(projectId, boardId), getEvents(projectId)])
      .then(([b, e]) => {
        setBoard(b);
        setEvents(effectiveEvents(e));
      })
      .catch((err) => setError(err.message));
  }, [projectId, boardId]);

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
      <div>
        <h1>กระดานดิจิทัล</h1>
        <div className="page-sub">
          {isEmpty
            ? "ยังไม่มีภาพของกระดานนี้"
            : `อัปเดตจากภาพล่าสุด ${new Date(lastSeen).toLocaleString("th-TH", { dateStyle: "medium", timeStyle: "short" })} · ${cards.length} card`}
        </div>
      </div>

      {pendingEvents.length > 0 && (
        <Link to={`/p/${projectId}/review`} className="banner">
          <span>มี {pendingEvents.length} รายการที่ระบบไม่แน่ใจ รอคุณยืนยัน</span>
          <b>ไปหน้ายืนยัน →</b>
        </Link>
      )}

      <div className="board">
        {COLUMNS.map((col) => {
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
                  tags={{
                    pending: pendingByCard[card.card_id] && pendingLabel(pendingByCard[card.card_id]),
                    missing: missingLabel(card, board),
                  }}
                />
              ))}
            </section>
          );
        })}
      </div>

      {isEmpty && (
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
