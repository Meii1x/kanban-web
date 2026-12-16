// src/components/CompletedBanner.jsx  แถบบอกว่าโครงการเสร็จแล้ว พร้อมปุ่มเปิดอีกครั้ง
import { useState } from "react";
import { reopenProject } from "../api";
import { isCompleted } from "../projectInfo";

export default function CompletedBanner({ project, onProjectsChanged }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  if (!isCompleted(project)) return null;

  async function reopen() {
    setBusy(true);
    setError(null);
    try {
      await reopenProject(project.project_id);
      await onProjectsChanged();
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="banner banner-good">
      <span>
        <b>โครงการนี้เสร็จแล้ว</b> ดูข้อมูลได้ แต่ส่งภาพและแก้ card ไม่ได้จนกว่าจะเปิดอีกครั้ง
        {error && <span role="alert"> · เปิดไม่สำเร็จ: {error}</span>}
      </span>
      <button type="button" className="btn btn-soft btn-small" disabled={busy} onClick={reopen}>เปิดโครงการอีกครั้ง</button>
    </div>
  );
}
