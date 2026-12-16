// src/exportPdf.js
// เปิดหน้าต่างพิมพ์ของ browser ให้เลือก "บันทึกเป็น PDF" (รูปแบบกระดาษอยู่ใน styles.css ส่วน @media print)
// browser ใช้ชื่อหน้าเว็บเป็นชื่อไฟล์ จึงเปลี่ยนชื่อชั่วคราว
export function exportPdf(...parts) {
  const old = document.title;
  document.title = parts.join("_").replace(/[\\/:*?"<>|\s]+/g, "_");
  window.addEventListener("afterprint", () => { document.title = old; }, { once: true });
  window.print();
}

// วันที่ออกรายงาน แสดงเฉพาะใน PDF
export const printedOn = () => `ออกรายงาน ${new Date().toLocaleDateString("th-TH", { dateStyle: "long" })}`;
