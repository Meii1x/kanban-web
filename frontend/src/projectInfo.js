// src/projectInfo.js  กำหนดเสร็จและสถานะเสร็จของโครงการ (ใช้หลายหน้า)

// วันนี้ตามเวลาของเครื่อง รูปแบบ YYYY-MM-DD
export function today() {
  const d = new Date();
  return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
}

export const isCompleted = (project) => Boolean(project?.completed_at);

// จำนวนวันถึงกำหนด (ติดลบ = เลยกำหนด, null = ยังไม่กำหนด)
export const daysLeft = (project) =>
  project?.due_date ? Math.round((Date.parse(project.due_date) - Date.parse(today())) / 86400000) : null;

export function dueInfo(project) {
  const n = daysLeft(project);
  const date = n === null
    ? "ยังไม่กำหนด"
    : new Date(`${project.due_date}T00:00:00`).toLocaleDateString("th-TH", { day: "numeric", month: "short", year: "numeric" });
  if (isCompleted(project)) return { date, left: "เสร็จแล้ว", cls: "due-done" };
  if (n === null) return { date, left: "", cls: "" };
  if (n < 0) return { date, left: `เลยกำหนด ${-n} วัน`, cls: "due-late" };
  if (n === 0) return { date, left: "ครบกำหนดวันนี้", cls: "due-soon" };
  return { date, left: `เหลือ ${n} วัน`, cls: n <= 3 ? "due-soon" : "" };
}
