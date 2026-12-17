// src/App.jsx
// โครงหลักของเว็บ: ตรวจการเข้าสู่ระบบ + เมนู + เลือกโครงการ + route
//   /portfolio            ภาพรวมทุกโครงการ
//   /p/:projectId         กระดานของโครงการ
//   /p/:projectId/history | upload | review | dashboard
import { Fragment, useCallback, useEffect, useState } from "react";
import { BrowserRouter, Navigate, NavLink, Route, Routes, useLocation, useMatch, useNavigate, useParams } from "react-router-dom";
import { effectiveEvents, getEvents, getMe, getProjects, logout } from "./api";
import BoardPage from "./pages/BoardPage";
import DashboardPage from "./pages/DashboardPage";
import HistoryPage from "./pages/HistoryPage";
import LoginPage from "./pages/LoginPage";
import PortfolioPage from "./pages/PortfolioPage";
import ReviewPage from "./pages/ReviewPage";
import UploadPage from "./pages/UploadPage";
import { can, projectHome, roleLabel } from "./roles";

const LAST_KEY = "last_project";
const SECTIONS = ["history", "upload", "review", "dashboard"];

const readLast = () => {
  try { return localStorage.getItem(LAST_KEY); } catch { return null; }
};
const saveLast = (id) => {
  try { localStorage.setItem(LAST_KEY, id); } catch { /* ไม่เป็นไร */ }
};

function TopBar({ projects, user, onLogout }) {
  const location = useLocation();
  const navigate = useNavigate();
  const match = useMatch("/p/:projectId/*");
  const routeId = match?.params.projectId;
  const [pending, setPending] = useState(0);
  const seeReview = can(user, "review");

  const known = (id) => projects.some((p) => p.project_id === id);
  const current = [routeId, readLast()].find((id) => id && known(id)) ?? projects[0]?.project_id;

  useEffect(() => {
    if (routeId && known(routeId)) saveLast(routeId);
  }, [routeId, projects]);

  // จำนวน event รอยืนยันของโครงการที่เลือกอยู่ (นับใหม่ทุกครั้งที่เปลี่ยนหน้า)
  useEffect(() => {
    if (!current || !seeReview) return;
    getEvents(current)
      .then((all) => setPending(effectiveEvents(all).filter((e) => e.status === "proposed").length))
      .catch(() => setPending(0)); // ถ้าเซสชันหมดอายุ App จะพากลับหน้าเข้าสู่ระบบเอง
  }, [current, location.pathname, seeReview]);

  function changeProject(id) {
    const section = routeId ? location.pathname.split("/")[3] : "";
    if (SECTIONS.includes(section)) navigate(`/p/${id}/${section}`);
    else navigate(routeId ? `/p/${id}` : projectHome(user, id)); // อยู่หน้ากระดาน = อยู่หน้ากระดานต่อ
  }

  const cls = ({ isActive }) => (isActive ? "active" : "");
  const base = `/p/${current}`;

  return (
    <header className="topbar">
      <div className="brand">
        <span>Wall-to-Digital Kanban</span>
        {current && (
          <select className="project-select" aria-label="เลือกโครงการ" title={projects.find((p) => p.project_id === current)?.name} value={current} onChange={(e) => changeProject(e.target.value)}>
            {projects.map((p) => (
              <option key={p.project_id} value={p.project_id}>{p.name}</option>
            ))}
          </select>
        )}
      </div>
      <div className="topbar-actions">
        {current && can(user, "upload") && <NavLink to={`${base}/upload`} className="btn btn-primary btn-small">ส่งภาพวันนี้</NavLink>}
      </div>
      <nav className="nav" aria-label="เมนูหลัก">
        <NavLink to="/portfolio" className={cls}>ภาพรวม</NavLink>
        {current && <>
        {can(user, "board") && <NavLink to={base} end className={cls}>กระดาน</NavLink>}
        {can(user, "history") && <NavLink to={`${base}/history`} className={cls}>ประวัติ</NavLink>}
        {can(user, "upload") && <NavLink to={`${base}/upload`} className={cls}>ส่งภาพ</NavLink>}
        {seeReview && (
          <NavLink to={`${base}/review`} className={cls}>
            ยืนยันผล
            {pending > 0 && <span className="count">{pending}</span>}
          </NavLink>
        )}
        {can(user, "dashboard") && <NavLink to={`${base}/dashboard`} className={cls}>Dashboard</NavLink>}
        </>}
        {roleLabel(user) && <span className="role-label" title={user.email}>{roleLabel(user)}</span>}
        <button className="btn btn-soft btn-small" onClick={onLogout}>ออกจากระบบ</button>
      </nav>
    </header>
  );
}

// หน้าทั้งหมดที่ผูกกับโครงการหนึ่ง (key ทำให้หน้าเริ่มใหม่ทุกครั้งที่เปลี่ยนโครงการ)
function ProjectArea({ projects, onProjectsChanged, user }) {
  const { projectId } = useParams();
  const project = projects.find((p) => p.project_id === projectId);
  if (!project) return <Navigate to="/portfolio" replace />;
  const props = { projectId, boardId: project.boards[0].board_id, project, projects, onProjectsChanged, user };
  return (
    <Fragment key={projectId}>
      <Routes>
        {/* หน้าที่ไม่มีสิทธิ์ไม่ถูกสร้าง พิมพ์ URL เองจะถูกพาไปหน้าแรกของ role นั้น */}
        {can(user, "board") && <Route index element={<BoardPage {...props} />} />}
        {can(user, "history") && <Route path="history" element={<HistoryPage {...props} />} />}
        {can(user, "upload") && <Route path="upload" element={<UploadPage {...props} />} />}
        {can(user, "review") && <Route path="review" element={<ReviewPage {...props} />} />}
        {can(user, "dashboard") && <Route path="dashboard" element={<DashboardPage {...props} />} />}
        <Route path="*" element={<Navigate to={projectHome(user, projectId)} replace />} />
      </Routes>
    </Fragment>
  );
}

function Shell({ user, onLogout }) {
  const [projects, setProjects] = useState(null);
  const [error, setError] = useState(null);

  // หน้าอื่นเรียกซ้ำหลังสร้าง แก้ไข ลบ หรือยืนยันเสร็จ
  const reload = useCallback(() => getProjects().then(setProjects), []);
  useEffect(() => {
    reload().catch((e) => setError(e.message));
  }, [reload]);

  if (error) return <div className="page"><div className="banner banner-danger">โหลดรายการโครงการไม่สำเร็จ: {error}</div></div>;
  if (!projects) return <div className="page muted">กำลังโหลด...</div>;

  return (
    <>
      <TopBar projects={projects} user={user} onLogout={onLogout} />
      <Routes>
        <Route path="/portfolio" element={<PortfolioPage projects={projects} onProjectsChanged={reload} user={user} />} />
        <Route path="/p/:projectId/*" element={<ProjectArea projects={projects} onProjectsChanged={reload} user={user} />} />
        <Route path="*" element={<Navigate to="/portfolio" replace />} />
      </Routes>
    </>
  );
}

export default function App() {
  // undefined = กำลังตรวจ, null = ยังไม่ได้เข้าสู่ระบบ, object = เข้าสู่ระบบแล้ว
  const [user, setUser] = useState(undefined);

  useEffect(() => {
    getMe().then(setUser).catch(() => setUser(null));
    // api.js แจ้งเมื่อ backend ตอบ 401 (เซสชันหมดอายุ)
    const expired = () => setUser(null);
    window.addEventListener("auth:expired", expired);
    return () => window.removeEventListener("auth:expired", expired);
  }, []);

  async function handleLogout() {
    try { await logout(); } finally { setUser(null); }
  }

  if (user === undefined) return <div className="page muted">กำลังโหลด...</div>;
  if (user === null) return <LoginPage onLogin={setUser} />;

  if (!can(user, "portfolio")) {
    return (
      <div className="page">
        <div className="banner banner-danger">บัญชีนี้ยังไม่ได้กำหนดสิทธิ์ ให้ติดต่อผู้ดูแลระบบ</div>
        <div><button className="btn btn-soft" onClick={handleLogout}>ออกจากระบบ</button></div>
      </div>
    );
  }

  return (
    <BrowserRouter>
      <Shell user={user} onLogout={handleLogout} />
    </BrowserRouter>
  );
}
