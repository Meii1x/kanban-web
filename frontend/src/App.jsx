// src/App.jsx
// โครงหลักของเว็บ: ตรวจการเข้าสู่ระบบ + เมนูด้านบน + route ไปแต่ละหน้า
import { useEffect, useState } from "react";
import { BrowserRouter, Link, NavLink, Route, Routes, useLocation } from "react-router-dom";
import { effectiveEvents, getEvents, getMe, logout } from "./api";
import LoginPage from "./pages/LoginPage";

// ตอนนี้ล็อกโครงการและกระดานไว้ 1 ชุด (ภายหลังเปลี่ยนเป็นเลือกจากรายการได้)
const PROJECT_ID = "prj01";
const BOARD_ID = "board-lab3";
const PROJECT_LABEL = "prj01 · ทีม A";

// โหลดไฟล์หน้าทั้งหมดใน src/pages/ อัตโนมัติ
// หน้าไหนยังไม่ได้สร้างไฟล์ จะแสดงข้อความแจ้งแทนการ error ทั้งแอป
const modules = import.meta.glob("./pages/*.jsx", { eager: true });

function Missing({ name }) {
  return (
    <div className="page">
      <div className="panel">
        ยังไม่มีไฟล์ <code>src/pages/{name}.jsx</code>
      </div>
    </div>
  );
}

function pageElement(name) {
  const mod = modules[`./pages/${name}.jsx`];
  if (!mod) return <Missing name={name} />;
  const Page = mod.default;
  return <Page projectId={PROJECT_ID} boardId={BOARD_ID} />;
}

function TopBar({ onLogout }) {
  const [pending, setPending] = useState(0);
  const location = useLocation(); // เปลี่ยนหน้าแล้วนับใหม่

  useEffect(() => {
    getEvents(PROJECT_ID)
      .then((all) => {
        const waiting = effectiveEvents(all).filter((e) => e.status === "proposed");
        setPending(waiting.length);
      })
      .catch(() => {}); // ถ้าเซสชันหมดอายุ App จะพากลับหน้าเข้าสู่ระบบเอง
  }, [location.pathname]);

  const cls = ({ isActive }) => (isActive ? "active" : "");

  return (
    <header className="topbar">
      <div className="brand">
        <span>Wall-to-Digital Kanban</span>
        <span className="pill">{PROJECT_LABEL}</span>
      </div>
      <nav className="nav">
        <NavLink to="/" end className={cls}>กระดาน</NavLink>
        <NavLink to="/upload" className={cls}>ส่งภาพ</NavLink>
        <NavLink to="/review" className={cls}>
          ยืนยันผล
          {pending > 0 && <span className="count">{pending}</span>}
        </NavLink>
        <NavLink to="/dashboard" className={cls}>Dashboard</NavLink>
        <NavLink to="/portfolio" className={cls}>ภาพรวม</NavLink>
        <Link to="/upload" className="btn btn-primary" style={{ marginLeft: 8 }}>
          ส่งภาพวันนี้
        </Link>
        <button className="btn btn-soft" onClick={onLogout}>ออกจากระบบ</button>
      </nav>
    </header>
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

  return (
    <BrowserRouter>
      <TopBar onLogout={handleLogout} />
      <Routes>
        <Route path="/" element={pageElement("BoardPage")} />
        <Route path="/upload" element={pageElement("UploadPage")} />
        <Route path="/review" element={pageElement("ReviewPage")} />
        <Route path="/dashboard" element={pageElement("DashboardPage")} />
        <Route path="/portfolio" element={pageElement("PortfolioPage")} />
      </Routes>
    </BrowserRouter>
  );
}
