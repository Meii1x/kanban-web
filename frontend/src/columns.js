// src/columns.js  คอลัมน์ของกระดานแต่ละโครงการ (มาจากการลงทะเบียนกระดาน ไม่ใช่ค่าคงที่ของเว็บ)
export const columnsOf = (project) => project?.boards?.[0]?.columns ?? [];
export const columnNamer = (project) => {
  const names = new Map(columnsOf(project).map((c) => [c.column_id, c.name]));
  return (id) => names.get(id) ?? id;
};
