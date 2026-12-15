// src/data/mockData.js
// ข้อมูลจริงอยู่ใน mockData.json (ส่งไฟล์นั้นให้ backend ใช้ seed ได้)
// ไฟล์นี้แค่ดึงมาเปิดให้โค้ดเดิมใช้ ชื่อที่ export ยังเหมือนเดิมทุกตัว
// หมายเหตุ: ฟิลด์อ้างอิงเอกสารข้อเสนองาน 2 v0.7 ต้องเทียบกับ schemas/*.json จริงอีกครั้ง

import data from "./mockData.json";

export const COLUMNS = data.columns;

export const NOTE_COLORS = {
  yellow: "#FBE38B",
  pink: "#F9BFD0",
  blue: "#B9D8F7",
};

// วันที่อ้างอิงของข้อมูลชุดนี้ (ใช้คำนวณ "ไม่ขยับมากี่วัน")
export const REFERENCE_DATE = data.generated_for_date;

// ทุกโครงการ (สำหรับหน้าภาพรวม): project_id, name, boards, board_state, snapshots, events, summary
export const projects = data.projects;

// โครงการแรก (prj01) ใช้เป็นค่าเริ่มต้นของหน้าที่ยังรองรับโครงการเดียว
// เป็นชื่อเดิมที่ api.js เรียกใช้อยู่ จึงไม่ต้องแก้ไฟล์อื่น
export const boardState = data.projects[0].board_state;
export const events = data.projects[0].events;
