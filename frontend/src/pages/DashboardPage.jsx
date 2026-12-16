// src/pages/DashboardPage.jsx  Dashboard รายโครงการ
// ตัวชี้วัดคำนวณที่ backend (นับเฉพาะ event ที่ applied) หน้านี้แค่แสดงผล
// นิยามตามเอกสารของอาจารย์: https://plearnjai.com/pm269/08-kanban.html
import { useEffect, useState } from "react";
import { columnNamer } from "../columns";
import { getMetrics } from "../api";
import { exportPdf, printedOn } from "../exportPdf";
import { dueInfo } from "../projectInfo";

const fmt = (d) => new Date(`${d}T00:00:00+07:00`).toLocaleDateString("th-TH", { day: "numeric", month: "short" });
const num = (v, unit) => (v === null || v === undefined ? "-" : v);

function Kpi({ label, value, unit, note }) {
  return (
    <div className="panel">
      <div className="kpi-label">{label}</div>
      <div className="kpi-value">
        {value ?? "-"}
        {unit && value !== null && value !== undefined && <span className="kpi-unit">{unit}</span>}
      </div>
      {note && <div className="kpi-note">{note}</div>}
    </div>
  );
}

// cumulative flow: ซ้อนแถบ คอลัมน์แรกอยู่บนสุด คอลัมน์สุดท้าย (เสร็จ) อยู่ล่างสุด
function FlowChart({ cfd, colName }) {
  const W = 600, H = 240, L = 30, R = 8, T = 10, B = 24;
  const n = cfd.days.length;
  const totals = cfd.days.map((_, i) => cfd.columns.reduce((s, c) => s + c.counts[i], 0));
  const maxV = Math.max(...totals, 1);
  const x = (i) => L + (n === 1 ? 0 : (i * (W - L - R)) / (n - 1));
  const y = (v) => T + (H - T - B) * (1 - v / maxV);
  // ผลรวมสะสมจากล่าง (คอลัมน์สุดท้าย) ขึ้นบน
  const order = [...cfd.columns].map((c, idx) => ({ ...c, idx })).reverse();
  const cum = [];
  let run = cfd.days.map(() => 0);
  for (const c of order) {
    const top = run.map((v, i) => v + c.counts[i]);
    cum.push({ ...c, bottom: run, top });
    run = top;
  }
  const poly = (l) =>
    [...l.top.map((v, i) => `${x(i)},${y(v)}`), ...l.bottom.map((v, i) => `${x(i)},${y(v)}`).reverse()].join(" ");

  return (
    <svg className="chart" viewBox={`0 0 ${W} ${H}`} role="img"
      aria-label="กราฟ cumulative flow จำนวน card สะสมในแต่ละคอลัมน์ตามวัน (ตารางข้อมูลอยู่ด้านล่าง)">
      {[0, maxV].map((v) => (
        <g key={v}>
          <line x1={L} x2={W - R} y1={y(v)} y2={y(v)} stroke="#dad7d0" strokeWidth="1" />
          <text x={L - 6} y={y(v) + 4} textAnchor="end" fontSize="11" fill="#5b6168">{v}</text>
        </g>
      ))}
      {cum.map((l) => (
        <polygon key={l.column_id} points={poly(l)} style={{ fill: `var(--series-${(l.idx % 5) + 1})` }} stroke="#fff" strokeWidth="1.5" />
      ))}
      <text x={L} y={H - 6} fontSize="11" fill="#5b6168">{fmt(cfd.days[0])}</text>
      <text x={W - R} y={H - 6} fontSize="11" fill="#5b6168" textAnchor="end">{fmt(cfd.days[n - 1])}</text>
      {cfd.days.map((d, i) => (
        <rect key={d} x={x(i) - (W - L - R) / (n - 1) / 2} y={T} width={(W - L - R) / (n - 1)} height={H - T - B} fill="transparent">
          <title>{`${fmt(d)}: ` + cfd.columns.map((c) => `${colName(c.column_id)} ${c.counts[i]}`).join(" · ")}</title>
        </rect>
      ))}
    </svg>
  );
}

function BarRows({ rows, max }) {
  return rows.map((r) => (
    <div className="bar-row" key={r.key}>
      <span className="bar-label">{r.label}</span>
      <div className="bar-track" role="img" aria-label={`${r.label} ${r.value}`}>
        <div className="bar-fill" style={{ width: `${(r.value / Math.max(max, 1)) * 100}%`, background: r.color }} />
      </div>
      <span className="bar-value">{r.value}</span>
    </div>
  ));
}

// ตารางข้อมูลของกราฟ cumulative flow
function FlowTable({ cfd, colName }) {
  return (
    <table>
      <thead>
        <tr><th>วัน</th>{cfd.columns.map((c) => <th key={c.column_id}>{colName(c.column_id)}</th>)}</tr>
      </thead>
      <tbody>
        {cfd.days.map((d, i) => (
          <tr key={d}><td>{fmt(d)}</td>{cfd.columns.map((c) => <td key={c.column_id}>{c.counts[i]}</td>)}</tr>
        ))}
      </tbody>
    </table>
  );
}

export default function DashboardPage({ projectId, project }) {
  const [m, setM] = useState(null);
  const [error, setError] = useState(null);

  useEffect(() => {
    getMetrics(projectId).then(setM).catch((e) => setError(e.message));
  }, [projectId]);

  if (error) return <div className="page"><div className="banner banner-danger">โหลดตัวชี้วัดไม่สำเร็จ: {error}</div></div>;
  if (!m) return <div className="page muted">กำลังโหลด...</div>;

  const colName = columnNamer(project);
  const columns = m.cfd.columns;
  const wipNames = m.wip_by_column.map((c) => colName(c.column_id));
  const wipIds = new Set(m.wip_by_column.map((c) => c.column_id));
  const colRows = columns.map((c, i) => ({
    key: c.column_id,
    label: colName(c.column_id) + (wipIds.has(c.column_id) ? " (WIP)" : ""),
    value: m.cards_by_column[c.column_id] ?? 0,
    color: `var(--series-${(i % 5) + 1})`,
  }));
  const weekRows = m.throughput_weekly.map((w, i) => ({
    key: w.start,
    label: `${fmt(w.start)}–${fmt(w.end)}`,
    value: w.count,
    color: "var(--series-1)",
  }));
  const bn = m.bottleneck_column_id;
  const shownStuck = m.stuck.slice(0, 8);
  const due = dueInfo(project);

  return (
    <div className="page report">
      <div className="page-head">
        <div>
        <h1 className="wrap-any">Dashboard · {project?.name ?? projectId}</h1>
        <div className="page-sub">
          ข้อมูล ณ {fmt(m.as_of_date)} · นับเฉพาะ event ที่ applied{m.is_mock ? " · ข้อมูลจำลอง" : ""}
        </div>
        <div className="page-sub">
          กำหนดเสร็จ {due.date}{due.left && <> · <b className={due.cls}>{due.left}</b></>}
          <span className="print-only"> · {printedOn()}</span>
        </div>
        </div>
        <button type="button" className="btn btn-soft no-print" onClick={() => exportPdf("Dashboard", project?.name ?? projectId, m.as_of_date)}>Export PDF</button>
      </div>

      <div className="kpis">
        <Kpi label="WIP (กำลังทำ)" value={m.wip_total} unit="card"
          note={m.wip_by_column.map((c) => `${colName(c.column_id)} ${c.count}`).join(" · ")} />
        <Kpi label="Throughput 7 วันล่าสุด" value={m.throughput_per_week} unit="card"
          note={`เสร็จสะสม ${m.done_total} card`} />
        <Kpi label="Cycle time เฉลี่ย" value={num(m.cycle_time_days_avg)} unit="วัน"
          note={m.cycle_time_sle_days !== null ? `SLE 85%: ${m.cycle_time_sle_days} วัน (จาก ${m.cycle_time_samples} card)` : "ยังไม่มี card ที่เสร็จพอจะคำนวณ"} />
        <Kpi label="ค้างนานผิดปกติ" value={m.stuck.length} unit="card"
          note={`เกณฑ์ ${m.stuck_threshold_days} วัน (${m.stuck_threshold_source === "sle" ? "จาก SLE" : "ค่าเริ่มต้น"})`} />
      </div>

      <div className="panel">
        <h2>Cumulative flow ({m.cfd.days.length} วันล่าสุด)</h2>
        <div className="page-sub" style={{ marginBottom: 8 }}>
          ระยะแนวตั้งของแถบ {wipNames.join(" รวมกับ ")} คือ WIP · ความชันของแถบ “เสร็จ” คือ throughput · แถบ {wipNames.join(" หรือ ")} ที่หนาขึ้นเรื่อย ๆ คือสัญญาณงานสะสม
        </div>
        <FlowChart cfd={m.cfd} colName={colName} />
        <div className="legend">
          {columns.map((c, i) => (
            <span key={c.column_id}><i style={{ background: `var(--series-${(i % 5) + 1})` }} />{colName(c.column_id)}</span>
          ))}
        </div>
        <details className="data-table">
          <summary>ดูเป็นตารางข้อมูล</summary>
          <FlowTable cfd={m.cfd} colName={colName} />
        </details>
      </div>

      <div className="split">
        <div className="stack grow">
          <div className="panel stack">
            <h2>card ในแต่ละคอลัมน์ตอนนี้</h2>
            <BarRows rows={colRows} max={Math.max(...colRows.map((r) => r.value))} />
            <div className="muted">WIP คือ card ที่เริ่มแล้วแต่ยังไม่เสร็จ ({wipNames.join(" + ")})</div>
          </div>
          <div className="panel stack">
            <h2>Throughput รายสัปดาห์</h2>
            <BarRows rows={weekRows} max={Math.max(...weekRows.map((r) => r.value))} />
            <div className="muted">นับ card ที่เข้าคอลัมน์ “เสร็จ” ในช่วง 7 วัน นับย้อนจากวันที่ตรวจ</div>
          </div>
        </div>

        <div className="stack grow">
          <div className="panel">
            <h2>คอขวด</h2>
            {bn ? (
              <p style={{ margin: "8px 0 0" }}>
                <b>{colName(bn)}</b> มี {m.bottleneck_basis.count} card (7 วันก่อน {m.bottleneck_basis.count_7d_ago})
                <span className="muted" style={{ display: "block", marginTop: 4 }}>
                  เป็นสัญญาณให้ไปตรวจว่าทำไมงานไม่ไหลต่อ ยังไม่ใช่ข้อสรุปว่าเป็นสาเหตุ
                </span>
              </p>
            ) : (
              <p className="muted" style={{ margin: "8px 0 0" }}>ยังไม่พบสัญญาณคอขวด</p>
            )}
          </div>
          <div className="panel">
            <h2>card ค้างนาน</h2>
            <div className="muted" style={{ margin: "4px 0 8px" }}>อายุงาน = วันที่ตรวจ − วันที่เริ่มทำ</div>
            {m.stuck.length === 0 && <div className="muted">ไม่มี card ค้างนาน</div>}
            {shownStuck.map((s) => (
              <div key={s.card_id} className="stuck-row" style={{ borderTop: "1px solid #e6e3dc", padding: "10px 0" }}>
                <b style={{ overflowWrap: "anywhere" }}>{s.text}</b>
                <div className="muted">{s.reason}</div>
              </div>
            ))}
            {m.stuck.length > shownStuck.length && <div className="muted">และอีก {m.stuck.length - shownStuck.length} card</div>}
          </div>
        </div>
      </div>

      <div className="muted">
        เวลาละเอียดแค่ 1 วัน (นับวันที่ถ่ายภาพ) · cycle time นับเฉพาะ card ที่เริ่มหลังภาพแรกของโครงการ จึงรู้วันเริ่มจริง · ข้อมูลที่ยังรอยืนยันไม่ถูกนับ
      </div>

      {/* หน้า 2 ของ PDF */}
      <section className="panel print-only print-new-page data-print">
        <h2>ข้อมูล cumulative flow รายวัน · {project?.name ?? projectId}</h2>
        <div className="page-sub">จำนวน card ในแต่ละคอลัมน์ นับจากภาพที่ส่งถึงวันนั้น</div>
        <FlowTable cfd={m.cfd} colName={colName} />
      </section>
    </div>
  );
}
