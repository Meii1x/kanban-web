// src/roles.js  สิทธิ์ของแต่ละ role แก้ที่ไฟล์นี้ที่เดียว
// หน้าเว็บแค่ซ่อนเมนู หน้า และปุ่ม การกันสิทธิ์จริงต้องทำที่ backend (ตอบ 403)
//
// หน้า:  portfolio board history upload review dashboard
// ปุ่ม:  manage = สร้าง แก้ไข ลบโครงการ / edit_card = เพิ่ม แก้ ย้าย card / complete = ยืนยันว่าโครงการเสร็จ และเปิดโครงการอีกครั้ง
const ROLES = {
  // ผู้บริหาร: ดูอย่างเดียว ยกเว้นเป็นคนตัดสินว่าโครงการเสร็จ
  executive: { label: "ผู้บริหาร", home: "/dashboard", can: ["portfolio", "board", "history", "dashboard", "complete"] },
  // ผู้ดูแลกระดาน: ถ่ายและส่งภาพทุกโครงการ ยืนยันผล และจัดการโครงการ
  board_manager: { label: "ผู้ดูแลกระดาน", home: "", can: ["portfolio", "board", "history", "upload", "review", "manage", "edit_card"] },
};

export const roleLabel = (user) => ROLES[user?.role]?.label ?? "";

// backend รุ่นที่ยังไม่ส่ง role มา = ทำได้ทุกอย่างเหมือนเดิม / role ที่ไม่รู้จัก = ไม่เห็นอะไรเลย
export const can = (user, what) => (user?.role == null ? true : Boolean(ROLES[user.role]?.can.includes(what)));

// หน้าแรกเมื่อเปิดโครงการ
export const projectHome = (user, projectId) => `/p/${projectId}${ROLES[user?.role]?.home ?? ""}`;
