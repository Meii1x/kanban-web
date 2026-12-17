// src/pages/LoginPage.jsx  หน้าเข้าสู่ระบบ (อีเมล + รหัสผ่าน)
// ไม่มีหน้าสมัคร บัญชีเพิ่มผ่านคำสั่งใน terminal ฝั่ง backend เท่านั้น
import { useState } from "react";
import { MOCK_ACCOUNTS, USE_MOCK, login } from "../api";
import { roleLabel } from "../roles";

export default function LoginPage({ onLogin }) {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);

  async function submit(e) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      onLogin(await login(email, password));
    } catch (err) {
      const wrong = err.message === "invalid_credentials" || err.status === 401;
      // ไม่บอกว่าผิดที่อีเมลหรือรหัสผ่าน
      setError(wrong ? "อีเมลหรือรหัสผ่านไม่ถูกต้อง" : "เข้าสู่ระบบไม่สำเร็จ ลองใหม่อีกครั้ง");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="page" style={{ maxWidth: 420, margin: "64px auto 0", width: "100%" }}>
      <div>
        <h1>เข้าสู่ระบบ</h1>
        <div className="page-sub">Wall-to-Digital Kanban</div>
      </div>

      {error && <div className="banner banner-danger" role="alert">{error}</div>}

      <form className="panel stack" onSubmit={submit}>
        <label className="field">อีเมล
          <input type="email" autoComplete="username" required value={email}
            onChange={(e) => setEmail(e.target.value)} />
        </label>
        <label className="field">รหัสผ่าน
          <input type="password" autoComplete="current-password" required value={password}
            onChange={(e) => setPassword(e.target.value)} />
        </label>
        <button className="btn btn-primary" type="submit" disabled={busy || !email || !password}>
          {busy ? "กำลังเข้าสู่ระบบ..." : "เข้าสู่ระบบ"}
        </button>
        <div className="muted">ยังไม่มีบัญชี? ให้ผู้ดูแลระบบเพิ่มให้ผ่าน terminal</div>
      </form>

      {USE_MOCK && (
        <div className="muted">
          โหมดทดลอง (ยังไม่ต่อ backend): ใช้บัญชีใดก็ได้
          {MOCK_ACCOUNTS.map((a) => <div key={a.email}>{roleLabel(a)}: {a.email} / {a.password}</div>)}
        </div>
      )}
    </div>
  );
}
