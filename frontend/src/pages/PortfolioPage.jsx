// src/pages/PortfolioPage.jsx  ภาพรวมทุกโครงการ
// ตัวเลขทั้งหมด (วันที่ไม่ขยับ, สถานะ, done, WIP) ให้ backend คำนวณ หน้านี้แค่แสดงผล กรอง และเรียง
import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { getPortfolio, reopenProject } from "../api";
import Pager from "../components/Pager";
import ProjectDialog from "../components/ProjectDialog";
import { exportPdf, printedOn } from "../exportPdf";
import { daysLeft, dueInfo, isCompleted } from "../projectInfo";
import { can, projectHome } from "../roles";
import { matches } from "../search";

const PAGE_SIZE = 10; // จำนวนโครงการต่อหน้า

const HEALTH = {
  red: { label: "แดง", cls: "status status-red", order: 0 },
  no_data: { label: "ไม่มีข้อมูล", cls: "status status-none", order: 1 },
  yellow: { label: "เหลือง", cls: "status status-yellow", order: 2 },
  green: { label: "เขียว", cls: "status status-green", order: 3 },
  completed: { label: "เสร็จแล้ว", cls: "status status-completed", order: 4 },
};

// ตัวกรองพิเศษ: ทีมที่ไม่มี card ย้ายคอลัมน์ในภาพล่าสุด เทียบกับภาพก่อน (ไม่รวมโครงการที่เสร็จแล้ว)
const NO_MOVE = "no_move";
const noMove = (p) => !isCompleted(p) && p.moved_in_latest_snapshot === 0;
const movedText = (n) => (n === 0 ? "ไม่มี card ย้าย" : `ย้าย ${n} ใบ`);
const filterLabel = (f) => (f === NO_MOVE ? "ไม่มี card ย้ายจากภาพก่อน" : `สถานะ${HEALTH[f].label}`);

// สีสถานะที่แสดง: backend คิดจากการส่งภาพและความเคลื่อนไหว
// ถ้ายังเขียวแต่มี card ค้างนาน ให้เป็นเหลือง (ไม่ถึงแดง เพราะทีมยังส่งภาพและขยับงานอยู่)
const shownHealth = (p) => (p.health === "green" && p.stuck_count > 0 ? "yellow" : p.health);

const days = (n) => (n === null || n === undefined ? "-" : n === 0 ? "วันนี้" : `${n} วัน`);
const worst = (p) => Math.max(p.days_since_movement ?? 0, p.days_since_snapshot ?? 0);
const desc = (key) => (a, b) => (b[key] ?? -1) - (a[key] ?? -1);
const inDoing = (p) => p.wip_by_column?.find((c) => c.name.trim().toLowerCase() === "doing")?.count ?? 0;

// ลำดับการสร้าง: รหัสที่ระบบสร้างคือ prj-<เวลาที่สร้าง> ส่วน prj01, prj02 คือชุดแรก
const createdOrder = (p) => Number(p.project_id.replace(/\D/g, ""));

const SORTS = {
  newest: { label: "สร้างล่าสุดก่อน", fn: (a, b) => createdOrder(b) - createdOrder(a) },
  // สีสถานะก่อน -> card ค้างนานมากก่อน -> ไม่ส่งภาพหรือไม่ขยับนานก่อน
  risk: { label: "ความเสี่ยงสูงสุดก่อน", fn: (a, b) => HEALTH[a.health].order - HEALTH[b.health].order || (b.stuck_count ?? 0) - (a.stuck_count ?? 0) || worst(b) - worst(a) },
  due: { label: "กำหนดเสร็จใกล้สุดก่อน", fn: (a, b) => (daysLeft(a) ?? Infinity) - (daysLeft(b) ?? Infinity) || 0 },
  movement: { label: "ไม่ขยับนานสุดก่อน", fn: desc("days_since_movement") },
  snapshot: { label: "ไม่ส่งภาพนานสุดก่อน", fn: desc("days_since_snapshot") },
  doing: { label: "งานค้างใน Doing มากสุด", fn: (a, b) => inDoing(b) - inDoing(a) },
  wip: { label: "งานกำลังทำ (WIP) มากสุด", fn: desc("wip") },
  done: { label: "เสร็จสะสมมากสุด", fn: desc("done_total") },
  done7: { label: "เสร็จใน 7 วันมากสุด", fn: desc("done_last_7d") },
  name: { label: "ชื่อโครงการ", fn: (a, b) => a.name.localeCompare(b.name, "th") },
};

// สรุปเป็นข้อความด้วยกฎตายตัว (ไม่ใช้ LLM)
function sentence(p) {
  if (p.health === "no_data") return `${p.name} ยังไม่เคยส่งภาพ`;
  const parts = [];
  if (p.days_since_snapshot >= 3 && p.days_since_snapshot >= (p.days_since_movement ?? 0)) {
    parts.push(`ไม่ส่งภาพมา ${p.days_since_snapshot} วัน`);
  } else if ((p.days_since_movement ?? 0) >= 3) {
    parts.push(`ส่งภาพแต่ไม่มี card ขยับมา ${p.days_since_movement} วัน`);
  }
  if (p.wip >= 4) parts.push(`มีงานกำลังทำค้าง ${p.wip} card`);
  if (p.stuck_count > 0) parts.push(`มี card ค้างนาน ${p.stuck_count} ใบ`);
  return parts.length ? `${p.name} ${parts.join(" · ")}` : null;
}

function WeeklyBars({ values, labels }) {
  const max = Math.max(...values, 1);
  const W = 360, H = 120, gap = 16;
  const bw = (W - gap * (values.length + 1)) / values.length;
  return (
    <svg className="chart" viewBox={`0 0 ${W} ${H + 24}`} role="img" aria-label="throughput รวมทุกโครงการรายสัปดาห์">
      {values.map((v, i) => {
        const h = (v / max) * (H - 20);
        const x = gap + i * (bw + gap);
        return (
          <g key={labels[i]}>
            <rect x={x} y={H - h} width={bw} height={h} rx="4" style={{ fill: "var(--series-1)" }}>
              <title>{`${labels[i]}: ${v} card`}</title>
            </rect>
            <text x={x + bw / 2} y={H - h - 5} textAnchor="middle" fontSize="12" fontWeight="700" fill="#1f2328">{v}</text>
            <text x={x + bw / 2} y={H + 16} textAnchor="middle" fontSize="11" fill="#5b6168">{labels[i]}</text>
          </g>
        );
      })}
    </svg>
  );
}

const DONE_TEXT = { create: "สร้าง", edit: "บันทึก", delete: "ลบ", complete: "ยืนยันเสร็จ" };

export default function PortfolioPage({ projects, onProjectsChanged, user }) {
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);
  const [filter, setFilter] = useState("all");
  const [sort, setSort] = useState("newest");
  const [limit, setLimit] = useState("all");
  const [dialog, setDialog] = useState(null); // null | { mode, project }
  const [notice, setNotice] = useState(null); // null | { text, link, bad }
  const [busy, setBusy] = useState(false);
  const [query, setQuery] = useState(""); // คำค้นชื่อโครงการ
  const [pageNo, setPageNo] = useState(1);
  const [showAll, setShowAll] = useState(false); // กล่อง "ควรดูเป็นอันดับแรก" แสดงครบทุกทีม
  const manage = can(user, "manage"); // สร้าง แก้ไข ลบ
  const complete = can(user, "complete"); // ยืนยันเสร็จ และเปิดโครงการอีกครั้ง
  const hasActions = manage || complete;

  // โหลดใหม่ทุกครั้งที่รายการโครงการเปลี่ยน
  useEffect(() => {
    getPortfolio().then(setData).catch((e) => setError(e.message));
  }, [projects]);

  // ชื่อ กำหนดเสร็จ และสถานะเสร็จ ใช้จาก GET /projects ส่วนตัวเลขใช้จาก GET /portfolio
  const items = useMemo(() => {
    const info = new Map(projects.map((p) => [p.project_id, p]));
    return (data?.projects ?? [])
      .filter((p) => info.has(p.project_id))
      .map((p) => {
        const { name, due_date, completed_at } = info.get(p.project_id);
        return { ...p, name, due_date, completed_at, health: isCompleted({ completed_at }) ? "completed" : shownHealth(p) };
      });
  }, [data, projects]);

  const openDialog = (mode, id) => {
    setNotice(null);
    setDialog({ mode, project: projects.find((p) => p.project_id === id) });
  };

  async function finishDialog(mode, project) {
    setDialog(null);
    try {
      await onProjectsChanged();
      setNotice({ text: `${DONE_TEXT[mode]} ${project.name} แล้ว`, link: mode === "create" ? `/p/${project.project_id}` : null });
    } catch (e) {
      setNotice({ text: `โหลดรายการใหม่ไม่สำเร็จ: ${e.message}`, bad: true });
    }
  }

  async function reopen(p) {
    setBusy(true);
    try {
      await reopenProject(p.project_id);
      await onProjectsChanged();
      setNotice({ text: `เปิดโครงการ ${p.name} อีกครั้งแล้ว` });
    } catch (e) {
      setNotice({ text: `เปิดโครงการไม่สำเร็จ: ${e.message}`, bad: true });
    } finally {
      setBusy(false);
    }
  }

  const rows = useMemo(() => {
    const list = items.filter((p) => (filter === "all" || (filter === NO_MOVE ? noMove(p) : p.health === filter)) && matches(p.name, query));
    // โครงการที่เสร็จแล้วอยู่ท้ายเสมอ
    const sorted = [...list].sort((a, b) => isCompleted(a) - isCompleted(b) || SORTS[sort].fn(a, b));
    return limit === "all" ? sorted : sorted.slice(0, Number(limit));
  }, [items, filter, sort, limit, query]);

  const pages = Math.max(1, Math.ceil(rows.length / PAGE_SIZE));
  const page = Math.min(pageNo, pages);
  const onPage = (i) => Math.floor(i / PAGE_SIZE) === page - 1;

  if (error) return <div className="page"><div className="banner banner-danger">โหลดภาพรวมไม่สำเร็จ: {error}</div></div>;
  if (!data) return <div className="page muted">กำลังโหลด...</div>;

  const attention = items.filter((p) => !isCompleted(p)).sort(SORTS.risk.fn).map(sentence).filter(Boolean);
  const total = data.throughput_weekly_total ?? [];
  // ป้ายสัปดาห์: นับย้อนจากวันที่ข้อมูล ณ (สัปดาห์ล่าสุดคือ 7 วันที่จบที่วันนี้)
  const asOf = new Date(`${data.as_of_date}T00:00:00+07:00`);
  const fmt = (d) => d.toLocaleDateString("th-TH", { day: "numeric", month: "short" });
  const weekLabels = total.map((_, i) => {
    const end = new Date(asOf); end.setDate(end.getDate() - 7 * (total.length - 1 - i));
    const start = new Date(end); start.setDate(start.getDate() - 6);
    return `${fmt(start)}–${fmt(end)}`;
  });

  return (
    <div className="page report">
      <div className="page-head">
        <div>
        <h1>ภาพรวมทุกโครงการ</h1>
        <div className="page-sub">
          ข้อมูล ณ {asOf.toLocaleDateString("th-TH", { dateStyle: "long" })} · นับเฉพาะ event ที่ applied · {items.length} โครงการ
        </div>
        <div className="page-sub print-only">
          {query.trim() && `ค้นหา “${query.trim()}” · `}{filter !== "all" && `เฉพาะ${filterLabel(filter)} · `}เรียงตาม{SORTS[sort].label} · แสดง {rows.length} โครงการ · {printedOn()}
        </div>
        </div>
        <div className="btn-row no-print">
          <button type="button" className="btn btn-soft" onClick={() => exportPdf("ภาพรวมโครงการ", data.as_of_date)}>Export PDF</button>
          {manage && <button type="button" className="btn btn-primary" onClick={() => openDialog("create")}>+ สร้างโครงการ</button>}
        </div>
      </div>

      {notice && (
        <div className={`no-print banner ${notice.bad ? "banner-danger" : "banner-good"}`} role="status">
          <span className="wrap-any">{notice.text}</span>
          {notice.link && <Link to={notice.link}><b>ไปหน้ากระดาน →</b></Link>}
        </div>
      )}
      {dialog && <ProjectDialog {...dialog} projects={projects} onClose={() => setDialog(null)} onDone={finishDialog} />}

      <div className="row no-print">
        <label className="field field-search">ค้นหาโครงการ
          <input type="search" value={query} placeholder="พิมพ์ชื่อโครงการ" onChange={(e) => { setQuery(e.target.value); setPageNo(1); }} />
        </label>
        <label className="field">กรอง
          <select value={filter} onChange={(e) => { setFilter(e.target.value); setPageNo(1); }}>
            <option value="all">ทุกสถานะ</option>
            <option value="red">แดง</option>
            <option value="yellow">เหลือง</option>
            <option value="green">เขียว</option>
            <option value="no_data">ไม่มีข้อมูล</option>
            <option value="completed">เสร็จแล้ว</option>
            {/* backend รุ่นที่ยังไม่ส่งค่านี้ = ไม่แสดงตัวเลือก */}
            {items.some((p) => p.moved_in_latest_snapshot !== undefined) && <option value={NO_MOVE}>ไม่มี card ย้ายจากภาพก่อน</option>}
          </select>
        </label>
        <label className="field">เรียงตาม
          <select value={sort} onChange={(e) => { setSort(e.target.value); setPageNo(1); }}>
            {Object.entries(SORTS).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}
          </select>
        </label>
        <label className="field">แสดง
          <select value={limit} onChange={(e) => { setLimit(e.target.value); setPageNo(1); }}>
            <option value="all">ทุกโครงการ</option>
            <option value="3">3 อันดับแรก</option>
            <option value="5">5 อันดับแรก</option>
          </select>
        </label>
      </div>

      <div className="panel flush-mobile" style={{ padding: "12px 20px", overflowX: "auto" }}>
        {rows.length > 0 && (
          <Pager page={page} pages={pages} total={rows.length} size={PAGE_SIZE} unit="โครงการ" label="เลื่อนหน้าโครงการ"
            first={sort === "newest" ? "ล่าสุด" : "หน้าแรก"} last={sort === "newest" ? "เก่าสุด" : "หน้าสุดท้าย"} onChange={setPageNo} />
        )}
        <table className="table responsive">
          <thead>
            <tr>
              <th>โครงการ</th><th>สถานะ</th><th>กำหนดเสร็จ</th>
              <th className="num">กำลังทำ (WIP)</th><th className="num">เสร็จรวม</th><th className="num">เสร็จ 7 วัน</th>
              <th>ส่งภาพล่าสุด</th><th>ไม่ขยับมา</th><th className="num">รอยืนยัน</th>{hasActions && <th className="no-print">จัดการ</th>}
            </tr>
          </thead>
          <tbody>
            {/* แถวของหน้าอื่นซ่อนบนจอ แต่ยังพิมพ์ลง PDF ครบทุกโครงการ */}
            {rows.map((p, i) => (
              <tr key={p.project_id} className={onPage(i) ? undefined : "off-page"}>
                <td className="title"><Link to={projectHome(user, p.project_id)}><b>{p.name}</b></Link></td>
                <td data-label="สถานะ"><span className={HEALTH[p.health].cls}>{HEALTH[p.health].label}</span></td>
                <td data-label="กำหนดเสร็จ"><span>{dueInfo(p).date}</span>{!isCompleted(p) && dueInfo(p).left && <div className={`due-left ${dueInfo(p).cls}`}>{dueInfo(p).left}</div>}</td>
                <td data-label="กำลังทำ (WIP)" className="num">
                  {p.wip}
                  {p.wip > 0 && p.wip_by_column && <div className="muted">{p.wip_by_column.map((c) => `${c.name} ${c.count}`).join(" · ")}</div>}
                </td>
                <td data-label="เสร็จรวม" className="num">{p.done_total}</td>
                <td data-label="เสร็จ 7 วัน" className="num">{p.done_last_7d}</td>
                <td data-label="ส่งภาพล่าสุด">
                  <span>{days(p.days_since_snapshot)}</span>
                  {p.moved_in_latest_snapshot != null && <div className="muted">{movedText(p.moved_in_latest_snapshot)}</div>}
                </td>
                <td data-label="ไม่ขยับมา">{days(p.days_since_movement)}</td>
                <td data-label="รอยืนยัน" className="num">{p.pending_review_count}</td>
                {hasActions && <td className="actions no-print">
                  <span className="links links-manage">
                    {manage && <Link to={`/p/${p.project_id}`} className="btn btn-soft btn-small">กระดาน</Link>}
                    {can(user, "dashboard") && <Link to={`/p/${p.project_id}/dashboard`} className="btn btn-soft btn-small">Dashboard</Link>}
                    {manage && <button type="button" className="btn btn-soft btn-small" onClick={() => openDialog("edit", p.project_id)}>แก้ไข</button>}
                    {manage && <button type="button" className="btn btn-small btn-danger-soft" onClick={() => openDialog("delete", p.project_id)}>ลบ</button>}
                    {complete && (isCompleted(p)
                      ? <button type="button" className="btn btn-soft btn-small" disabled={busy} onClick={() => reopen(p)}>เปิดโครงการอีกครั้ง</button>
                      : <button type="button" className="btn btn-small btn-good-soft" onClick={() => openDialog("complete", p.project_id)}>ยืนยันเสร็จ</button>)}
                  </span>
                </td>}
              </tr>
            ))}
            {rows.length === 0 && (
              <tr><td colSpan={hasActions ? 10 : 9} className="muted">{query.trim() ? `ไม่พบโครงการที่มีคำว่า “${query.trim()}”` : "ไม่มีโครงการที่ตรงกับตัวกรอง"}</td></tr>
            )}
          </tbody>
        </table>
      </div>

      <div className="split">
        {attention.length > 0 && (
          <div className="banner grow" style={{ display: "block" }}>
            <b>ควรดูเป็นอันดับแรก</b>
            <ul style={{ margin: "8px 0 0", paddingLeft: 20 }}>
              {/* เกิน 6 ทีมซ่อนบนจอจนกว่าจะกดดูทั้งหมด แต่ PDF พิมพ์ครบ */}
              {attention.map((t, i) => <li key={t} className={i >= 6 && !showAll ? "more-item" : undefined}>{t}</li>)}
            </ul>
            {attention.length > 6 && (
              <button type="button" className="btn btn-soft btn-small no-print" style={{ marginTop: 8 }}
                aria-expanded={showAll} onClick={() => setShowAll((v) => !v)}>
                {showAll ? "ย่อ" : `ดูทั้งหมด (อีก ${attention.length - 6} โครงการ)`}
              </button>
            )}
          </div>
        )}
        {total.length > 0 && (
          <div className="panel grow">
            <h2>แนวโน้ม throughput รวมทุกโครงการ</h2>
            <div className="page-sub" style={{ marginBottom: 8 }}>card ที่เข้าคอลัมน์เสร็จ ต่อ 7 วัน</div>
            <WeeklyBars values={total} labels={weekLabels} />
          </div>
        )}
      </div>
    </div>
  );
}
