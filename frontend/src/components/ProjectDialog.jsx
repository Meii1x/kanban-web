// src/components/ProjectDialog.jsx  หน้าต่างสร้าง / แก้ไข / ลบ / ยืนยันเสร็จ ของโครงการ
// mode = "create" | "edit" | "delete" | "complete"
import { useEffect, useRef, useState } from "react";
import { completeProject, createProject, deleteProject, getBoardState, updateProject } from "../api";
import { columnsOf } from "../columns";
import { today } from "../projectInfo";

const TITLE = { create: "สร้างโครงการ", edit: "แก้ไขโครงการ", delete: "ลบโครงการ", complete: "ยืนยันว่าโครงการเสร็จ" };
const SUBMIT = { create: "สร้างโครงการ", edit: "บันทึก", delete: "ลบโครงการ", complete: "ยืนยันว่าเสร็จ" };

// จำนวน card ที่ยังไม่อยู่คอลัมน์เสร็จ
function countOpen(board, project) {
  const columns = columnsOf(project);
  const done = new Set(columns.filter((c) => c.role === "done").map((c) => c.column_id));
  if (!done.size && columns.length) done.add(columns.at(-1).column_id);
  return board.cards.filter((c) => c.state === "active" && !done.has(c.column_id)).length;
}

export default function ProjectDialog({ mode, project, projects, onClose, onDone }) {
  const ref = useRef(null);
  const [name, setName] = useState(mode === "edit" ? project.name : "");
  const [due, setDue] = useState(mode === "edit" ? project.due_date ?? "" : "");
  const [typed, setTyped] = useState("");
  const [open, setOpen] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const isForm = mode === "create" || mode === "edit";

  useEffect(() => { ref.current?.showModal(); }, []);

  useEffect(() => {
    if (mode !== "complete") return;
    getBoardState(project.project_id, project.boards[0].board_id)
      .then((b) => setOpen(countOpen(b, project)))
      .catch(() => {}); // นับไม่ได้ก็ยังยืนยันได้
  }, [mode, project]);

  function check() {
    const n = name.trim();
    if (!n) return "ใส่ชื่อโครงการก่อน";
    if (projects.some((p) => p.name.trim() === n && p.project_id !== project?.project_id)) return "มีโครงการชื่อนี้แล้ว";
    if (!due) return "เลือกกำหนดเสร็จก่อน";
    if (mode === "create" && due < today()) return "กำหนดเสร็จต้องไม่ใช่วันที่ผ่านมาแล้ว";
    return null;
  }

  async function submit(e) {
    e.preventDefault();
    const problem = isForm ? check() : null;
    setError(problem);
    if (problem) return;
    setBusy(true);
    try {
      const values = { name: name.trim(), dueDate: due };
      let result = project;
      if (mode === "create") result = await createProject(values);
      if (mode === "edit") await updateProject(project.project_id, values);
      if (mode === "delete") await deleteProject(project.project_id);
      if (mode === "complete") await completeProject(project.project_id);
      onDone(mode, { ...result, ...(isForm ? { name: values.name } : {}) });
    } catch (err) {
      setError(`บันทึกไม่สำเร็จ: ${err.message}`);
      setBusy(false);
    }
  }

  return (
    <dialog ref={ref} className="dialog" aria-labelledby="project-dialog-title" onClose={onClose}>
      <form className="stack" onSubmit={submit} noValidate>
        <h2 id="project-dialog-title">{TITLE[mode]}</h2>

        {isForm && (
          <>
            <label className="field">ชื่อโครงการ
              <input value={name} onChange={(e) => setName(e.target.value)} maxLength={255} autoFocus />
            </label>
            <label className="field">กำหนดเสร็จ
              <input type="date" value={due} onChange={(e) => setDue(e.target.value)} />
            </label>
          </>
        )}
        {mode === "create" && <div className="muted">กระดานเริ่มด้วย 5 คอลัมน์: Backlog, To Do, Doing, Review, Done</div>}

        {mode === "delete" && (
          <>
            <div className="wrap-any"><b>{project.name}</b> จะหายจากหน้าเว็บพร้อมกระดานและประวัติ และกู้คืนจากหน้าเว็บไม่ได้</div>
            <label className="field">พิมพ์ชื่อโครงการเพื่อยืนยัน
              <input value={typed} onChange={(e) => setTyped(e.target.value)} placeholder={project.name} autoFocus />
            </label>
          </>
        )}

        {mode === "complete" && (
          <>
            <div className="wrap-any">ยืนยันว่า <b>{project.name}</b> เสร็จแล้วใช่ไหม</div>
            {open > 0 && <div className="banner">ยังมี {open} card ที่ไม่อยู่ในคอลัมน์เสร็จ การยืนยันจะไม่ย้าย card เหล่านี้</div>}
            <div className="muted">หลังยืนยันจะส่งภาพและแก้ card ไม่ได้ จนกว่าจะเปิดโครงการอีกครั้ง</div>
          </>
        )}

        {error && <div className="banner banner-danger" role="alert">{error}</div>}
        <div className="btn-row">
          <button className={`btn ${mode === "delete" ? "btn-danger" : mode === "complete" ? "btn-good" : "btn-primary"}`}
            disabled={busy || (mode === "delete" && typed.trim() !== project.name.trim())}>{SUBMIT[mode]}</button>
          <button type="button" className="btn btn-soft" onClick={onClose}>ยกเลิก</button>
        </div>
      </form>
    </dialog>
  );
}
