// src/pages/PortfolioPage.jsx  ภาพรวมทุกโครงการ
// ตัวเลขทั้งหมด (วันที่ไม่ขยับ, สถานะ, done, WIP) ให้ backend คำนวณ หน้านี้แค่แสดงผล กรอง และเรียง
import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { getPortfolio } from "../api";

const HEALTH = {
  red: { label: "แดง", cls: "status status-red", order: 0 },
  no_data: { label: "ไม่มีข้อมูล", cls: "status status-none", order: 1 },
  yellow: { label: "เหลือง", cls: "status status-yellow", order: 2 },
  green: { label: "เขียว", cls: "status status-green", order: 3 },
};

const days = (n) => (n === null || n === undefined ? "-" : n === 0 ? "วันนี้" : `${n} วัน`);
const worst = (p) => Math.max(p.days_since_movement ?? 0, p.days_since_snapshot ?? 0);
const desc = (key) => (a, b) => (b[key] ?? -1) - (a[key] ?? -1);
const inDoing = (p) => p.wip_by_column?.find((c) => c.name.trim().toLowerCase() === "doing")?.count ?? 0;

const SORTS = {
  risk: { label: "ความเสี่ยงสูงสุดก่อน", fn: (a, b) => HEALTH[a.health].order - HEALTH[b.health].order || worst(b) - worst(a) },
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

export default function PortfolioPage() {
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);
  const [filter, setFilter] = useState("all");
  const [sort, setSort] = useState("risk");
  const [limit, setLimit] = useState("all");

  useEffect(() => {
    getPortfolio().then(setData).catch((e) => setError(e.message));
  }, []);

  const rows = useMemo(() => {
    if (!data) return [];
    const list = filter === "all" ? data.projects : data.projects.filter((p) => p.health === filter);
    const sorted = [...list].sort(SORTS[sort].fn);
    return limit === "all" ? sorted : sorted.slice(0, Number(limit));
  }, [data, filter, sort, limit]);

  if (error) return <div className="page"><div className="banner banner-danger">โหลดภาพรวมไม่สำเร็จ: {error}</div></div>;
  if (!data) return <div className="page muted">กำลังโหลด...</div>;

  const attention = [...data.projects].sort(SORTS.risk.fn).map(sentence).filter(Boolean);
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
    <div className="page">
      <div>
        <h1>ภาพรวมทุกโครงการ</h1>
        <div className="page-sub">
          ข้อมูล ณ {asOf.toLocaleDateString("th-TH", { dateStyle: "long" })} · นับเฉพาะ event ที่ applied · {data.projects.length} โครงการ
        </div>
      </div>

      <div className="row">
        <label className="field">กรองตามสถานะ
          <select value={filter} onChange={(e) => setFilter(e.target.value)}>
            <option value="all">ทุกสถานะ</option>
            <option value="red">แดง</option>
            <option value="yellow">เหลือง</option>
            <option value="green">เขียว</option>
            <option value="no_data">ไม่มีข้อมูล</option>
          </select>
        </label>
        <label className="field">เรียงตาม
          <select value={sort} onChange={(e) => setSort(e.target.value)}>
            {Object.entries(SORTS).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}
          </select>
        </label>
        <label className="field">แสดง
          <select value={limit} onChange={(e) => setLimit(e.target.value)}>
            <option value="all">ทุกโครงการ</option>
            <option value="3">3 อันดับแรก</option>
            <option value="5">5 อันดับแรก</option>
          </select>
        </label>
      </div>

      <div className="panel flush-mobile" style={{ padding: "12px 20px" }}>
        <table className="table responsive">
          <thead>
            <tr>
              <th>โครงการ</th><th>สถานะ</th>
              <th className="num">กำลังทำ (WIP)</th><th className="num">เสร็จรวม</th><th className="num">เสร็จ 7 วัน</th>
              <th>ส่งภาพล่าสุด</th><th>ไม่ขยับมา</th><th className="num">รอยืนยัน</th><th />
            </tr>
          </thead>
          <tbody>
            {rows.map((p) => (
              <tr key={p.project_id}>
                <td className="title"><Link to={`/p/${p.project_id}`}><b>{p.name}</b></Link></td>
                <td data-label="สถานะ"><span className={HEALTH[p.health].cls}>{HEALTH[p.health].label}</span></td>
                <td data-label="กำลังทำ (WIP)" className="num">
                  {p.wip}
                  {p.wip > 0 && p.wip_by_column && <div className="muted">{p.wip_by_column.map((c) => `${c.name} ${c.count}`).join(" · ")}</div>}
                </td>
                <td data-label="เสร็จรวม" className="num">{p.done_total}</td>
                <td data-label="เสร็จ 7 วัน" className="num">{p.done_last_7d}</td>
                <td data-label="ส่งภาพล่าสุด">{days(p.days_since_snapshot)}</td>
                <td data-label="ไม่ขยับมา">{days(p.days_since_movement)}</td>
                <td data-label="รอยืนยัน" className="num">{p.pending_review_count}</td>
                <td className="actions">
                  <span className="links">
                    <Link className="btn btn-soft btn-small" to={`/p/${p.project_id}`}>กระดาน</Link>
                    <Link className="btn btn-soft btn-small" to={`/p/${p.project_id}/dashboard`}>Dashboard</Link>
                    <Link className="btn btn-soft btn-small" to={`/p/${p.project_id}/upload`}>ส่งภาพ</Link>
                  </span>
                </td>
              </tr>
            ))}
            {rows.length === 0 && (
              <tr><td colSpan={9} className="muted">ไม่มีโครงการในสถานะนี้</td></tr>
            )}
          </tbody>
        </table>
      </div>

      <div className="split">
        {attention.length > 0 && (
          <div className="banner grow" style={{ display: "block" }}>
            <b>ควรดูเป็นอันดับแรก</b>
            <ul style={{ margin: "8px 0 0", paddingLeft: 20 }}>
              {attention.slice(0, 6).map((t) => <li key={t}>{t}</li>)}
            </ul>
            {attention.length > 6 && <div style={{ marginTop: 6 }}>และอีก {attention.length - 6} โครงการ</div>}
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
