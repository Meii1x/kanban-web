// src/pages/DashboardPage.jsx  Dashboard รายโครงการ
// ตัวชี้วัดคำนวณที่ backend (นับเฉพาะ event ที่ applied) หน้านี้แค่แสดงผล
import { useEffect, useState } from "react";
import { COLUMNS } from "../data/mockData";
import { getMetrics } from "../api";

const colName = (id) => COLUMNS.find((c) => c.column_id === id)?.name ?? id;
const W = 560;
const H = 220;

function Kpi({ label, value, unit }) {
  return (
    <div className="panel kpi">
      <div className="kpi-label">{label}</div>
      <div className="kpi-value">
        {value}
        {unit && <span className="kpi-unit">{unit}</span>}
      </div>
    </div>
  );
}

// กราฟ cumulative flow: ซ้อน 3 ชั้น Done (ล่าง) -> Doing -> To Do (บน)
function FlowChart({ cfd }) {
  const n = cfd.days.length;
  const totals = cfd.days.map((_, i) => cfd.done[i] + cfd.doing[i] + cfd.todo[i]);
  const maxV = Math.max(...totals, 1);
  const x = (i) => (n === 1 ? 0 : (i * W) / (n - 1));
  const y = (v) => H - (v / maxV) * (H - 10);

  const cumDone = cfd.done;
  const cumDoing = cfd.done.map((v, i) => v + cfd.doing[i]);
  const cumTodo = totals;
  const zero = cfd.days.map(() => 0);

  const layer = (top, bottom) => {
    const up = top.map((v, i) => `${x(i)},${y(v)}`);
    const down = bottom.map((v, i) => `${x(i)},${y(v)}`).reverse();
    return [...up, ...down].join(" ");
  };

  return (
    <>
      <svg viewBox={`0 0 ${W} ${H}`} style={{ width: "100%", height: "auto" }} role="img"
        aria-label="กราฟ cumulative flow จำนวน card สะสมในแต่ละคอลัมน์ตามวัน">
        <polygon points={layer(cumTodo, cumDoing)} fill="#ECC9D4" />
        <polygon points={layer(cumDoing, cumDone)} fill="#F3D96E" />
        <polygon points={layer(cumDone, zero)} fill="#7DB4F0" />
      </svg>
      <div className="muted" style={{ display: "flex", justifyContent: "space-between" }}>
        <span>{cfd.days[0]}</span>
        <span>{cfd.days[n - 1]}</span>
      </div>
      <div className="muted" style={{ display: "flex", gap: 20, marginTop: 8 }}>
        <span>■ <span style={{ color: "#b0788c" }}>To Do</span></span>
        <span>■ <span style={{ color: "#a38600" }}>Doing</span></span>
        <span>■ <span style={{ color: "#2f6fb3" }}>Done</span></span>
      </div>
    </>
  );
}

export default function DashboardPage({ projectId }) {
  const [m, setM] = useState(null);
  const [error, setError] = useState(null);

  useEffect(() => {
    getMetrics(projectId).then(setM).catch((e) => setError(e.message));
  }, [projectId]);

  if (error) return <div className="page"><div className="banner banner-danger">โหลดตัวชี้วัดไม่สำเร็จ: {error}</div></div>;
  if (!m) return <div className="page muted">กำลังโหลด...</div>;

  return (
    <div className="page">
      <div>
        <h1>Dashboard รายโครงการ</h1>
        <div className="page-sub">
          คำนวณจาก event log (นับเฉพาะ event ที่ applied){m.is_mock ? " · ข้อมูลจำลอง" : ""}
        </div>
      </div>

      <div className="kpis">
        <Kpi label="WIP" value={m.wip_total} unit="card" />
        <Kpi label="Throughput" value={m.throughput_per_week} unit="card / สัปดาห์" />
        <Kpi label="Cycle time เฉลี่ย" value={m.cycle_time_days_avg} unit="วัน" />
        <Kpi label="ค้างนานผิดปกติ" value={m.stuck.length} unit="card" />
      </div>

      <div className="split">
        <div className="panel" style={{ flex: 1.6 }}>
          <b>Cumulative flow ({m.cfd.days.length} วันล่าสุด)</b>
          <div style={{ margin: "12px 0" }}>
            <FlowChart cfd={m.cfd} />
          </div>
        </div>

        <div className="panel" style={{ flex: 1 }}>
          <b>card ค้างนาน</b>
          {m.bottleneck_column_id && (
            <div className="muted" style={{ margin: "4px 0 8px" }}>
              คอขวดตอนนี้: {colName(m.bottleneck_column_id)}
            </div>
          )}
          {m.stuck.length === 0 && <div className="muted">ไม่มี card ค้างนาน</div>}
          {m.stuck.map((s) => (
            <div key={s.card_id} style={{ borderTop: "1px solid #e6e3dc", padding: "12px 0" }}>
              <b>{s.text}</b>
              <div className="muted">{colName(s.column_id)} · {s.reason}</div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
