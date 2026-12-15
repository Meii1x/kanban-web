// src/pages/PortfolioPage.jsx  ภาพรวมทุกโครงการ
// ตัวเลขทั้งหมด (วันที่ไม่ขยับ, สถานะ) ให้ backend คำนวณ หน้านี้แค่แสดงผล กรอง และเรียง
import { useEffect, useMemo, useState } from "react";
import { getPortfolio } from "../api";

const HEALTH = {
  red: { label: "แดง", cls: "status status-red", order: 0 },
  no_data: { label: "ไม่มีข้อมูล", cls: "status", order: 1 },
  yellow: { label: "เหลือง", cls: "status status-yellow", order: 2 },
  green: { label: "เขียว", cls: "status status-green", order: 3 },
};
const GRAY = { background: "#e6e3dc", color: "#1f2328" };

const days = (n) => (n === null || n === undefined ? "-" : n === 0 ? "วันนี้" : `${n} วัน`);
const worst = (p) => Math.max(p.days_since_movement ?? 0, p.days_since_snapshot ?? 0);

const SORTS = {
  risk: (a, b) => HEALTH[a.health].order - HEALTH[b.health].order || worst(b) - worst(a),
  movement: (a, b) => (b.days_since_movement ?? 999) - (a.days_since_movement ?? 999),
  name: (a, b) => a.name.localeCompare(b.name, "th"),
};

// สรุปเป็นข้อความด้วยกฎตายตัว (ไม่ใช้ LLM)
function sentence(p) {
  if (p.health === "no_data") return `${p.name} ยังไม่เคยส่งภาพ`;
  if (p.days_since_snapshot >= 3 && p.days_since_snapshot >= (p.days_since_movement ?? 0)) {
    return `${p.name} ไม่ส่งภาพมา ${p.days_since_snapshot} วัน`;
  }
  return `${p.name} ส่งภาพแต่ไม่มี card ขยับมา ${p.days_since_movement} วัน`;
}

export default function PortfolioPage() {
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);
  const [filter, setFilter] = useState("all");
  const [sort, setSort] = useState("risk");

  useEffect(() => {
    getPortfolio().then(setData).catch((e) => setError(e.message));
  }, []);

  const rows = useMemo(() => {
    if (!data) return [];
    const list = filter === "all" ? data.projects : data.projects.filter((p) => p.health === filter);
    return [...list].sort(SORTS[sort]);
  }, [data, filter, sort]);

  if (error) return <div className="page"><div className="banner banner-danger">โหลดภาพรวมไม่สำเร็จ: {error}</div></div>;
  if (!data) return <div className="page muted">กำลังโหลด...</div>;

  const attention = [...data.projects]
    .filter((p) => p.health !== "green")
    .sort(SORTS.risk)
    .map(sentence);

  return (
    <div className="page">
      <div>
        <h1>ภาพรวมทุกโครงการ</h1>
        <div className="page-sub">
          ข้อมูล ณ {new Date(data.as_of_date).toLocaleDateString("th-TH", { dateStyle: "long" })} · นับเฉพาะ event ที่ applied
        </div>
      </div>

      <div className="btn-row" style={{ alignItems: "flex-end" }}>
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
            <option value="risk">ความเสี่ยงสูงสุดก่อน</option>
            <option value="movement">ไม่ขยับนานสุดก่อน</option>
            <option value="name">ชื่อโครงการ</option>
          </select>
        </label>
      </div>

      <div className="panel" style={{ padding: "12px 20px" }}>
        <table className="table">
          <thead>
            <tr>
              <th>โครงการ</th><th>สถานะ</th><th>WIP</th><th>ส่งภาพล่าสุด</th><th>ไม่ขยับมา</th><th>รอยืนยัน</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((p) => (
              <tr key={p.project_id}>
                <td><b>{p.name}</b></td>
                <td>
                  <span className={HEALTH[p.health].cls} style={p.health === "no_data" ? GRAY : undefined}>
                    {HEALTH[p.health].label}
                  </span>
                </td>
                <td>{p.wip}</td>
                <td>{days(p.days_since_snapshot)}</td>
                <td>{days(p.days_since_movement)}</td>
                <td>{p.pending_review_count}</td>
              </tr>
            ))}
            {rows.length === 0 && (
              <tr><td colSpan={6} className="muted">ไม่มีโครงการในสถานะนี้</td></tr>
            )}
          </tbody>
        </table>
      </div>

      {attention.length > 0 && (
        <div className="banner" style={{ display: "block" }}>
          <b>ควรดูเป็นอันดับแรก</b>
          <ul style={{ margin: "8px 0 0", paddingLeft: 20 }}>
            {attention.map((t) => <li key={t}>{t}</li>)}
          </ul>
        </div>
      )}
    </div>
  );
}
