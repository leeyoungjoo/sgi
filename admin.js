/* setting.html · sgi_youth.html 공통: 관리자 로그인과 서버(Supabase) 호출 */
const SB_URL = "https://thzyogofhlsyygvrphja.supabase.co";
const SB_KEY = "sb_publishable_KgTzqu0nD5VGyaXZ3f5NXg_4OdNi39C";
const ADMIN_KEY = "adminAuth";

let admin = (() => {
  try { return JSON.parse(sessionStorage.getItem(ADMIN_KEY) || "null"); } catch (e) { return null; }
})();

function esc(v) {
  return String(v ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
}

async function rpc(name, body) {
  const res = await fetch(`${SB_URL}/rest/v1/rpc/${name}`, {
    method: "POST",
    headers: { apikey: SB_KEY, "Content-Type": "application/json" },
    body: JSON.stringify(body || {})
  });
  const text = await res.text();
  let json = null;
  try { json = text ? JSON.parse(text) : null; } catch (e) {}
  if (!res.ok) {
    const m = (json && (json.message || json.hint)) || text || `서버 오류 (${res.status})`;
    if (/invalid_login/.test(m)) {
      logoutAdmin(true);
      throw new Error("관리자 아이디 또는 비밀번호가 올바르지 않습니다. 다시 로그인하세요.");
    }
    throw new Error(m);
  }
  return json;
}

// 관리자 계정이 필요한 호출 (아이디·비밀번호를 함께 보냄)
function adminRpc(name, body) {
  return rpc(name, { p_user: admin.user, p_pw: admin.pw, ...(body || {}) });
}

async function loginAdmin(user, pw) {
  const ok = await rpc("check_admin", { p_user: user, p_pw: pw });
  if (!ok) throw new Error("관리자 아이디 또는 비밀번호가 올바르지 않습니다.");
  admin = { user, pw };
  sessionStorage.setItem(ADMIN_KEY, JSON.stringify(admin));
}

function logoutAdmin(silent) {
  admin = null;
  sessionStorage.removeItem(ADMIN_KEY);
  if (!silent) location.reload();
}

function showToast(msg) {
  const t = document.getElementById("toast");
  t.textContent = msg;
  t.classList.add("show");
  clearTimeout(showToast._t);
  showToast._t = setTimeout(() => t.classList.remove("show"), 2200);
}

function showMsg(kind, text) {
  const m = document.getElementById("msg");
  m.className = "msg " + (kind || "");
  m.textContent = text || "";
}

// 로그인 화면 ↔ 본 화면 전환. onReady: 로그인된 뒤 불러올 함수
function initAdminPage(onReady) {
  const loginBox = document.getElementById("loginBox");
  const main = document.getElementById("main");
  const go = async () => {
    loginBox.classList.add("hidden");
    main.classList.remove("hidden");
    document.getElementById("who").textContent = `관리자 ${admin.user} 로그인됨`;
    try { await onReady(); } catch (e) { showMsg("err", e.message); if (!admin) location.reload(); }
  };
  document.getElementById("btnLogin").addEventListener("click", async () => {
    const u = document.getElementById("aUser").value.trim();
    const p = document.getElementById("aPw").value;
    const err = document.getElementById("loginErr");
    if (!u || !p) { err.textContent = "아이디와 비밀번호를 입력하세요."; return; }
    const btn = document.getElementById("btnLogin");
    btn.disabled = true;
    err.textContent = "";
    try { await loginAdmin(u, p); go(); }
    catch (e) { err.textContent = e.message; }
    finally { btn.disabled = false; }
  });
  document.getElementById("aPw").addEventListener("keydown", e => { if (e.key === "Enter") document.getElementById("btnLogin").click(); });
  document.getElementById("aUser").addEventListener("keydown", e => { if (e.key === "Enter") document.getElementById("aPw").focus(); });
  if (admin) go();
  else { loginBox.classList.remove("hidden"); main.classList.add("hidden"); setTimeout(() => document.getElementById("aUser").focus(), 50); }
}

const CODE_RE = /^[a-z0-9_-]+$/;
