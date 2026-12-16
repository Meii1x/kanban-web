// src/pages/HistoryPage.jsx  ประวัติการเปลี่ยนแปลงของ card ในโครงการ (จาก event log)
import { useEffect, useMemo, useState } from "react";
import { columnNamer } from "../columns";
import { effectiveEvents, getEvents } from "../api";


const TYPES = {
  NEW: { label: "ใหม่", cls: "chip-new" },
  MOVED: { label: "ย้าย", cls: "chip-moved" },
  EDITED: { label: "แก้ข้อความ", cls: "chip-edited" },
  REMOVED: { label: "เอาออก", cls: "chip-removed" },
  RESTORED: { label: "กลับมา", cls: "chip-restored" },
};

function detail(e, colName) {
  switch (e.type) {
    case "NEW": return `สร้างใน ${colName(e.to_column_id)}`;
    case "MOVED": return `${colName(e.from_column_id)} → ${colName(e.to_column_id)}`;
    case "EDITED": return `“${e.text_before}” → “${e.text_after}”`;
    case "REMOVED": return "ไม่พบบนกระดานแล้ว";
    case "RESTORED": return `กลับมาที่ ${colName(e.to_column_id)}`;
    default: return "";
  }
}

// ใครเป็นผู้ตัดสิน
function origin(e) {
  if (e.status === "proposed") return { text: "รอยืนยัน", cls: "chip chip-pending" };
  if (e.status === "rejected") return { text: "ปฏิเสธแล้ว", cls: "chip chip-removed" };
  const src = e.decision?.source ?? "auto";
  if (src === "human_corrected") return { text: "คนแก้", cls: "chip chip-edited" };
  if (src.startsWith("human")) return { text: "คนยืนยัน", cls: "chip" };
  return { text: "ระบบ", cls: "chip" };
}

const PAGE_SIZE = 6; // จำนวนรายการต่อหน้า

const dayLabel = (d) =>
  new Date(`${d}T00:00:00+07:00`).toLocaleDateString("th-TH", { weekday: "short", day: "numeric", month: "short", year: "numeric" });
const timeLabel = (iso) => iso.slice(11, 16);

// ปุ่มเลื่อนหน้า: หน้าแรก = ล่าสุด, หน้าสุดท้าย = เก่าสุด
function Pager({ page, pages, total, onChange }) {
  const from = (page - 1) * PAGE_SIZE + 1;
  return (
    <nav className="pager" aria-label="เลื่อนหน้าประวัติ">
      <span className="muted" aria-live="polite">รายการ {from}–{Math.min(page * PAGE_SIZE, total)} จาก {total}</span>
      <div className="pager-buttons">
        <button type="button" className="btn btn-soft btn-small" disabled={page === 1} onClick={() => onChange(1)}>« ล่าสุด</button>
        <button type="button" className="btn btn-soft btn-small" disabled={page === 1} onClick={() => onChange(page - 1)} aria-label="หน้าก่อน (ใหม่กว่า)" title="ใหม่กว่า">‹</button>
        <span className="pager-page">{page} / {pages}</span>
        <button type="button" className="btn btn-soft btn-small" disabled={page === pages} onClick={() => onChange(page + 1)} aria-label="หน้าถัดไป (เก่ากว่า)" title="เก่ากว่า">›</button>
        <button type="button" className="btn btn-soft btn-small" disabled={page === pages} onClick={() => onChange(pages)}>เก่าสุด »</button>
      </div>
    </nav>
  );
}

export default function HistoryPage({ projectId, project }) {
  const [events, setEvents] = useState(null);
  const [error, setError] = useState(null);
  const [cardId, setCardId] = useState("all");
  const [type, setType] = useState("all");
  const [pageNo, setPageNo] = useState(1);
  const colName = columnNamer(project);

  useEffect(() => {
    getEvents(projectId).then(setEvents).catch((e) => setError(e.message));
  }, [projectId]);

  // ข้อความล่าสุดของแต่ละ card (ใช้แสดงชื่อ)
  const names = useMemo(() => {
    const rejected = {};
    const map = {};
    effectiveEvents(events ?? [])
      .sort((a, b) => a.occurred_at.localeCompare(b.occurred_at))
      .forEach((e) => { if (e.text_after) (e.status === "rejected" ? rejected : map)[e.card_id] = e.text_after; });
    return { ...rejected, ...map }; // ข้อความที่ถูกปฏิเสธใช้เฉพาะเมื่อไม่มีชื่ออื่น
  }, [events]);

  const rows = useMemo(() => {
    if (!events) return [];
    return effectiveEvents(events)
      .filter((e) => (cardId === "all" || e.card_id === cardId) && (type === "all" || e.type === type))
      .sort((a, b) => b.occurred_at.localeCompare(a.occurred_at) || b.event_id.localeCompare(a.event_id));
  }, [events, cardId, type]);

  const pages = Math.max(1, Math.ceil(rows.length / PAGE_SIZE));
  const page = Math.min(pageNo, pages);

  const groups = useMemo(() => {
    const g = [];
    for (const e of rows.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE)) {
      const d = e.occurred_at.slice(0, 10);
      if (!g.length || g[g.length - 1].day !== d) g.push({ day: d, items: [] });
      g[g.length - 1].items.push(e);
    }
    return g;
  }, [rows, page]);

  if (error) return <div className="page"><div className="banner banner-danger">โหลดประวัติไม่สำเร็จ: {error}</div></div>;
  if (!events) return <div className="page muted">กำลังโหลด...</div>;

  const cardOptions = Object.entries(names).sort((a, b) => a[1].localeCompare(b[1], "th"));

  return (
    <div className="page">
      <div>
        <h1>ประวัติการเปลี่ยนแปลง</h1>
        <div className="page-sub">
          เวลาคือเวลาที่ถ่ายภาพ ไม่ใช่เวลาที่ย้ายจริง (ความละเอียด 1 วัน) · {rows.length} รายการ
        </div>
      </div>

      <div className="row">
        <label className="field">card
          <select value={cardId} onChange={(e) => { setCardId(e.target.value); setPageNo(1); }}>
            <option value="all">ทุก card</option>
            {cardOptions.map(([id, text]) => <option key={id} value={id}>{text}</option>)}
          </select>
        </label>
        <label className="field">ชนิด
          <select value={type} onChange={(e) => { setType(e.target.value); setPageNo(1); }}>
            <option value="all">ทุกชนิด</option>
            {Object.entries(TYPES).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}
          </select>
        </label>
      </div>

      <div className="panel">
        {rows.length > 0 && <Pager page={page} pages={pages} total={rows.length} onChange={setPageNo} />}
        {groups.length === 0 && <div className="muted">ไม่มีรายการที่ตรงกับตัวกรอง</div>}
        {groups.map((g) => (
          <section key={g.day}>
            <div className="day-head">{dayLabel(g.day)}</div>
            {g.items.map((e) => {
              const o = origin(e);
              return (
                <div className="hist-row" key={e.event_id}>
                  <span className="hist-time">{timeLabel(e.occurred_at)}</span>
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
                      <span className={`chip ${TYPES[e.type]?.cls ?? ""}`}>{TYPES[e.type]?.label ?? e.type}</span>
                      <b style={{ overflowWrap: "anywhere" }}>{names[e.card_id] ?? e.card_id}</b>
                      <span className={o.cls}>{o.text}</span>
                    </div>
                    <div className="muted" style={{ marginTop: 4 }}>{detail(e, colName)}</div>
                  </div>
                </div>
              );
            })}
          </section>
        ))}
      </div>
    </div>
  );
}
