// src/components/Pager.jsx  ปุ่มเลื่อนหน้า ใช้ร่วมกันในหน้าประวัติและหน้าภาพรวม
// first / last = ข้อความบนปุ่มหน้าแรกและหน้าสุดท้าย
export default function Pager({ page, pages, total, size, unit, first = "ล่าสุด", last = "เก่าสุด", label, onChange }) {
  const from = (page - 1) * size + 1;
  return (
    <nav className="pager no-print" aria-label={label}>
      <span className="muted" aria-live="polite">{unit} {from}–{Math.min(page * size, total)} จาก {total}</span>
      <div className="pager-buttons">
        <button type="button" className="btn btn-soft btn-small" disabled={page === 1} onClick={() => onChange(1)}>« {first}</button>
        <button type="button" className="btn btn-soft btn-small" disabled={page === 1} onClick={() => onChange(page - 1)} aria-label="หน้าก่อน" title="หน้าก่อน">‹</button>
        <span className="pager-page">{page} / {pages}</span>
        <button type="button" className="btn btn-soft btn-small" disabled={page === pages} onClick={() => onChange(page + 1)} aria-label="หน้าถัดไป" title="หน้าถัดไป">›</button>
        <button type="button" className="btn btn-soft btn-small" disabled={page === pages} onClick={() => onChange(pages)}>{last} »</button>
      </div>
    </nav>
  );
}
