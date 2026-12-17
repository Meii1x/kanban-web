// src/components/CardForm.jsx  ฟอร์มข้อความ + คอลัมน์ของ card (ใช้ทั้งหน้ากระดานและหน้ายืนยัน)
import { useState } from "react";

const COLORS = [["yellow", "เหลือง"], ["pink", "ชมพู"], ["blue", "ฟ้า"], ["green", "เขียว"], ["orange", "ส้ม"], ["purple", "ม่วง"], ["white", "ขาว"], ["other", "อื่น ๆ"]];

export default function CardForm({ columns, initial, askColor = false, busy, submitLabel, onSubmit, onCancel }) {
  const [text, setText] = useState(initial.text);
  const [columnId, setColumnId] = useState(initial.columnId);
  const [color, setColor] = useState(initial.color ?? "yellow");
  const same = text.trim() === initial.text && columnId === initial.columnId && (!askColor || color === initial.color);

  return (
    <form className="stack" onSubmit={(e) => { e.preventDefault(); onSubmit({ text, columnId, color }); }}>
      <label className="field">ข้อความบน card
        <textarea rows={2} value={text} onChange={(e) => setText(e.target.value)} required autoFocus />
      </label>
      <label className="field">คอลัมน์
        <select value={columnId} onChange={(e) => setColumnId(e.target.value)}>
          {columns.map((c) => <option key={c.column_id} value={c.column_id}>{c.name}</option>)}
        </select>
      </label>
      {askColor && (
        <label className="field">สี note
          <select value={color} onChange={(e) => setColor(e.target.value)}>
            {COLORS.map(([v, label]) => <option key={v} value={v}>{label}</option>)}
          </select>
        </label>
      )}
      <div className="btn-row">
        <button className="btn btn-primary" disabled={busy || !text.trim() || same}>{submitLabel}</button>
        <button type="button" className="btn" onClick={onCancel}>ยกเลิก</button>
      </div>
    </form>
  );
}
