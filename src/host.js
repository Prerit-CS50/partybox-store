// Clan HQ host: login screen, calls to this site's /api, sign out, password change and app install.
(() => {
  const API = "/api/";
  const LOGO = `/*@@LOGO@@*/`;
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

  async function call(path, opts = {}) {
    const r = await fetch(API + path, {
      credentials: "same-origin",
      ...opts,
      headers: { "content-type": "application/json", ...(opts.headers || {}) },
    });
    let body = null;
    try { body = await r.json(); } catch {}
    if (r.status === 401 && path !== "login") { signedOut(); }
    if (!r.ok) { const e = new Error((body && body.error) || "Request failed"); e.status = r.status; throw e; }
    return body;
  }

  // ---------- Login gate ----------
  let me = null, resolveMe;
  const meReady = new Promise((r) => (resolveMe = r));
  let mode = "login", cfg = { signupCode: false };

  function loginHTML(err = "", busy = false) {
    const signup = mode === "signup";
    return `<div class="auth-card" role="dialog" aria-modal="true" aria-label="${signup ? "Sign up" : "Log in"}">
      <div class="auth-logo">${LOGO}</div>
      <h1>Clan HQ</h1>
      <div class="seg auth-tabs" role="tablist">
        <button type="button" role="tab" data-auth="login" aria-pressed="${!signup}">Log in</button>
        <button type="button" role="tab" data-auth="signup" aria-pressed="${signup}">Sign up</button>
      </div>
      <form id="authform" autocomplete="on">
        <label>Username<input id="au" name="username" autocomplete="username" autocapitalize="none" spellcheck="false" required minlength="3" maxlength="24"></label>
        <label>Password<input id="ap" name="password" type="password" autocomplete="${signup ? "new-password" : "current-password"}" required ${signup ? 'minlength="8"' : ""}></label>
        ${signup && cfg.signupCode ? `<label>Invite code<input id="ac" autocomplete="off" autocapitalize="none" required></label>` : ""}
                <p class="auth-err" role="alert">${esc(err)}</p>
        <button class="primary" type="submit" ${busy ? "disabled" : ""}>${busy ? "One moment…" : signup ? "Create account" : "Log in"}</button>
      </form>
    </div>`;
  }
  function showLogin(err = "", busy = false) {
    let el = document.getElementById("auth");
    const keep = el ? { u: (el.querySelector("#au") || {}).value || "", c: (el.querySelector("#ac") || {}).value || "" } : { u: "", c: "" };
    if (!el) { el = document.createElement("div"); el.id = "auth"; document.body.appendChild(el); }
    el.innerHTML = loginHTML(err, busy);
    el.querySelector("#au").value = keep.u;
    const c = el.querySelector("#ac"); if (c) c.value = keep.c;
    document.documentElement.classList.add("auth-on");
    if (!busy) setTimeout(() => { const f = el.querySelector(keep.u ? "#ap" : "#au"); if (f) f.focus(); }, 0);
  }
  function hideLogin() {
    const el = document.getElementById("auth"); if (el) el.remove();
    document.documentElement.classList.remove("auth-on");
  }
  function clearLocal() {
    try { ["clan-hq", "clan-hq-prefs"].forEach((k) => localStorage.removeItem(k)); } catch {}
  }
  function signedOut() {
    if (!me) return;
    clearLocal(); location.reload();
  }
  document.addEventListener("click", (e) => {
    const t = e.target.closest("[data-auth]"); if (!t) return;
    mode = t.dataset.auth; showLogin();
  });
  document.addEventListener("submit", async (e) => {
    if (e.target.id !== "authform") return;
    e.preventDefault();
    const username = document.getElementById("au").value.trim(), password = document.getElementById("ap").value;
    const codeEl = document.getElementById("ac");
    showLogin("", true);
    try {
      const r = await call(mode === "signup" ? "signup" : "login", {
        method: "POST", body: JSON.stringify({ username, password, code: codeEl ? codeEl.value.trim() : undefined }),
      });
      me = r; hideLogin(); resolveMe(me);
    } catch (err) { showLogin(err.message || "Couldn't sign in. Check your connection."); }
  });

  (async () => {
    try { cfg = await call("config"); } catch {}
    try { me = await call("me"); hideLogin(); resolveMe(me); }
    catch { if (!me) showLogin(); }
  })();

  // ---------- Install (PWA) ----------
  let installEvt = null;
  window.addEventListener("beforeinstallprompt", (e) => { e.preventDefault(); installEvt = e; });
  const standalone = () => matchMedia("(display-mode: standalone)").matches || navigator.standalone === true;
  const isIOS = () => /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
  if ("serviceWorker" in navigator) window.addEventListener("load", () => navigator.serviceWorker.register("/sw.js").catch(() => {}));

  // ---------- Hooks the app uses ----------
  window.CLASH_HOST = {
    me: () => meReady,
    api: (path, opts) => call(path, opts),
    signOut: async () => { try { await call("logout", { method: "POST" }); } catch {} clearLocal(); location.reload(); },
    changePassword: async (old, password) => {
      try { await call("password", { method: "POST", body: JSON.stringify({ old, password }) }); return { ok: true }; }
      catch (e) { return { ok: false, error: e.message }; }
    },
    installState: () => (standalone() ? "" : installEvt ? "ready" : isIOS() ? "ios" : ""),
    install: async () => { if (!installEvt) return; installEvt.prompt(); try { await installEvt.userChoice; } catch {} installEvt = null; },
  };
})();
