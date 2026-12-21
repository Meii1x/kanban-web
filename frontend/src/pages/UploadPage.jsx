// src/pages/UploadPage.jsx  หน้าส่งภาพกระดาน (อัปโหลดไฟล์ ไม่เปิดกล้องในเว็บ)
import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import CompletedBanner from "../components/CompletedBanner";
import { isCompleted } from "../projectInfo";
import { getSnapshotStatus, uploadSnapshot } from "../api";

const STEPS = ["อัปโหลดภาพ", "อ่านกระดาน (งาน 1)", "จับคู่ card (งาน 2)", "อัปเดตกระดาน"];
const STEP_TEXT = { done: "เสร็จ", running: "กำลังทำ", waiting: "รอ", failed: "ล้มเหลว" };
const STEP_COLOR = { done: "#1b7a43", running: "#1f2328", waiting: "#5b6168", failed: "#8a1c14" };

// แปลงเวลา (ms) เป็นค่าสำหรับช่อง datetime-local (เวลาท้องถิ่น)
const toInput = (ms) => new Date(ms - new Date(ms).getTimezoneOffset() * 60000).toISOString().slice(0, 16);

export default function UploadPage({ projectId, boardId, project, projects, onProjectsChanged, user }) {
  const navigate = useNavigate();
  const [file, setFile] = useState(null);
  const [takenAt, setTakenAt] = useState("");
  const [snapshotId, setSnapshotId] = useState(null);
  const [status, setStatus] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const [uploadedTo, setUploadedTo] = useState(null); // โครงการของภาพที่กำลังประมวลผล

  const locked = isCompleted(project);
  const [now, setNow] = useState(Date.now); // อัปเดตตอนเลือกไฟล์และตอนแตะช่องเวลา
  const maxTime = toInput(now); // เลือกเวลาถ่ายได้ถึงตอนนี้เท่านั้น
  const future = takenAt !== "" && takenAt > maxTime;

  function pick(f) {
    if (!f) return;
    setNow(Date.now());
    setFile(f);
    setTakenAt(toInput(Math.min(f.lastModified, Date.now()))); // เวลาถ่ายอ่านจากไฟล์ แก้เองได้
    setSnapshotId(null);
    setStatus(null);
    setError(null);
  }

  async function submit() {
    if (future) return;
    setBusy(true);
    setError(null);
    try {
      const res = await uploadSnapshot(projectId, boardId, file, new Date(takenAt).toISOString());
      setSnapshotId(res.snapshot_id);
      setUploadedTo(projectId);
      setStatus(await getSnapshotStatus(res.snapshot_id));
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }

  // ถามสถานะทุก 1 วินาทีจนกว่าจะเสร็จหรือล้มเหลว
  useEffect(() => {
    if (!snapshotId || status?.state !== "processing") return;
    const t = setInterval(() => {
      getSnapshotStatus(snapshotId).then(setStatus).catch((e) => setError(e.message));
    }, 1000);
    return () => clearInterval(t);
  }, [snapshotId, status?.state]);

  // ประมวลผลเสร็จ -> ไปหน้ากระดานของโครงการนั้นทันที
  useEffect(() => {
    if (status?.state === "done" && uploadedTo) navigate(`/p/${uploadedTo}`);
  }, [status?.state, uploadedTo, navigate]);

  const reset = () => { setFile(null); setTakenAt(""); setSnapshotId(null); setStatus(null); setError(null); };

  return (
    <div className="page">
      <div>
        <h1>ส่งภาพกระดาน</h1>
        <div className="page-sub">เลือกโครงการ แล้วอัปโหลดภาพกระดานทั้งแผ่น ระบบประมวลผลทีละภาพต่อกระดาน</div>
      </div>

      <CompletedBanner project={project} onProjectsChanged={onProjectsChanged} user={user} />
      {status?.state === "failed" && (
        <div className="banner banner-danger" style={{ display: "block" }}>
          <b>ประมวลผลภาพไม่สำเร็จ</b> กระดานยังแสดงสถานะจากภาพก่อนหน้า และไม่มี card ใดถูกนับว่าหายไป
        </div>
      )}
      {error && <div className="banner banner-danger" role="alert">เกิดข้อผิดพลาด: {error}</div>}

      <div className="split">
        <div className="panel stack grow">
          <label className="field">โครงการ
            <select value={projectId} onChange={(e) => navigate(`/p/${e.target.value}/upload`)}>
              {projects.map((p) => <option key={p.project_id} value={p.project_id}>{p.name}</option>)}
            </select>
          </label>

          <div
            onDragOver={(e) => e.preventDefault()}
            onDrop={(e) => { e.preventDefault(); pick(e.dataTransfer.files[0]); }}
            style={{ border: "2px dashed #8a8f96", borderRadius: 12, background: "#faf9f6", padding: 24, textAlign: "center" }}
          >
            <b style={{ overflowWrap: "anywhere" }}>{file ? file.name : "เลือกไฟล์ภาพจากเครื่อง"}</b>
            <div className="muted" style={{ margin: "8px 0 12px" }}>JPG / PNG · ลากมาวางได้บนคอมพิวเตอร์</div>
            <input type="file" accept="image/jpeg,image/png" aria-label="เลือกไฟล์ภาพกระดาน"
              onChange={(e) => pick(e.target.files[0])} />
          </div>

          <label className="field">เวลาถ่าย (แก้ได้ถ้าไม่ตรง)
            <input type="datetime-local" value={takenAt} max={maxTime} onFocus={() => setNow(Date.now())} onChange={(e) => setTakenAt(e.target.value)} aria-invalid={future} />
            {future && <span role="alert" style={{ color: "#8a1c14", fontSize: 13 }}>เลือกเวลาในอนาคตไม่ได้</span>}
          </label>

          <div className="btn-row">
            <button className="btn btn-primary" onClick={submit}
              disabled={locked || !file || !takenAt || future || busy || status?.state === "processing"}>
              {busy ? "กำลังอัปโหลด..." : "อัปโหลดและประมวลผล"}
            </button>
            {status?.state === "failed" && <button className="btn" onClick={reset}>ถ่ายใหม่แล้วส่ง</button>}
          </div>
        </div>

        <div className="panel grow">
          <b>สถานะการประมวลผล</b>
          {!status && <div className="muted" style={{ marginTop: 8 }}>ยังไม่มีภาพที่กำลังประมวลผล</div>}
          {status && (
            <>
              <div className="muted" style={{ margin: "4px 0 8px" }}>ภาพ {snapshotId}</div>
              {STEPS.map((name, i) => (
                <div key={name} style={{ display: "flex", justifyContent: "space-between", borderTop: "1px solid #e6e3dc", padding: "10px 0", fontSize: 14 }}>
                  <span>{name}</span>
                  <b style={{ color: STEP_COLOR[status.steps[i]] }}>{STEP_TEXT[status.steps[i]]}</b>
                </div>
              ))}
              {status.warnings?.length > 0 && (
                <div style={{ marginTop: 12 }}>
                  <b>warnings</b>
                  {status.warnings.map((w) => <div key={w} className="muted" style={{ padding: "6px 0" }}>{w}</div>)}
                </div>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
}
