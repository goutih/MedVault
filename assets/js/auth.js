/* =========================================================
   MedVault – sign in / sign out
   Demo mode (API_BASE = null): accounts live in this browser,
   passwords are stored as SHA-256 hashes only for the demo.
   API mode: the Express backend owns passwords and sessions.

   Expected API (for the backend team):
     POST /auth/login    { email, password, remember }
          200 → { user: { name, email, role }, organization: { id, name, type } | null }
          401 → { code: "invalid" }
          423 → { code: "locked", minutes }
          403 → { code: "pending", status, organizationId }
     POST /auth/logout
   Roles: "admin" | "pharmacy" | "hospital"
   Lock-out rule: 5 failed attempts locks the account for 15 minutes.
   ========================================================= */
(function () {
  const CRED = "mv:credentials",
    ATT = "mv:attempts",
    SES = "mv:session";
  const MAX_ATTEMPTS = 5,
    LOCK_MINUTES = 15;
  const api = () => MV.config.API_BASE;

  const read = (store, key, fallback) => {
    try {
      return JSON.parse(store.getItem(key)) ?? fallback;
    } catch (e) {
      return fallback;
    }
  };
  const write = (store, key, value) => {
    try {
      store.setItem(key, JSON.stringify(value));
    } catch (e) {}
  };

  /* ---------- hashing (demo only) ---------- */
  async function hash(text) {
    if (window.crypto && crypto.subtle) {
      const buf = await crypto.subtle.digest(
        "SHA-256",
        new TextEncoder().encode("medvault:" + text),
      );
      return [...new Uint8Array(buf)]
        .map((b) => b.toString(16).padStart(2, "0"))
        .join("");
    }
    let h = 5381; // very old browsers only
    for (const c of "medvault:" + text)
      h = ((h << 5) + h + c.charCodeAt(0)) >>> 0;
    return "x" + h.toString(16);
  }

  /* ---------- demo accounts ---------- */
  const DEMO_PASSWORD = "Demo1234";
  const DEMO_ACCOUNTS = [
    { email: "admin@medvault.ng", role: "admin", name: "Kemi A.", orgId: null },
    {
      email: "ao@greenfieldpharmacy.ng",
      role: "pharmacy",
      name: "Amaka Obi",
      orgId: "MV-GRN4FD",
    },
    {
      email: "musa@crownpharmacy.ng",
      role: "pharmacy",
      name: "Musa Bello",
      orgId: "MV-CRW2AB",
    },
    {
      email: "bola@lekkimedplus.ng",
      role: "pharmacy",
      name: "Bola Adeyemi",
      orgId: "MV-LKM3PL",
    },
    {
      email: "ibiere@baysidehospital.ng",
      role: "hospital",
      name: "Ibiere West",
      orgId: "MV-BAY7SH",
    },
  ];

  async function seedDemo() {
    if (read(localStorage, "mv:authseed", null) === 2) return;
    const creds = read(localStorage, CRED, {});
    const h = await hash(DEMO_PASSWORD);
    DEMO_ACCOUNTS.forEach((a) => {
      if (!creds[a.email])
        creds[a.email] = {
          hash: h,
          role: a.role,
          name: a.name,
          orgId: a.orgId,
        };
    });
    write(localStorage, CRED, creds);
    write(localStorage, "mv:authseed", 2);
  }

  /* Called by the registration page (demo mode only). */
  async function saveCredentials(email, password, orgId, name, role) {
    if (api()) return;
    await seedDemo();
    const creds = read(localStorage, CRED, {});
    creds[email.trim().toLowerCase()] = {
      hash: await hash(password),
      role,
      name,
      orgId,
    };
    write(localStorage, CRED, creds);
  }

  /* ---------- session ---------- */
  const current = () =>
    read(sessionStorage, SES, null) || read(localStorage, SES, null);
  function start(session, remember) {
    write(remember ? localStorage : sessionStorage, SES, session);
    try {
      (remember ? sessionStorage : localStorage).removeItem(SES);
    } catch (e) {}
  }
  async function logout() {
    if (api()) {
      try {
        await fetch(api() + "/auth/logout", {
          method: "POST",
          credentials: "include",
        });
      } catch (e) {}
    }
    try {
      sessionStorage.removeItem(SES);
      localStorage.removeItem(SES);
    } catch (e) {}
  }

  function home(s) {
    if (!s) return "login.html";
    if (s.role === "admin") return "admin.html";
    if (s.role === "pharmacy") return "stock.html";
    return "status.html?id=" + encodeURIComponent(s.orgId || "");
  }

  /* Pages call this first. Returns the session, or redirects and returns null. */
  function require(roles) {
    const s = current();
    if (!s || (roles && !roles.includes(s.role))) {
      const here = location.pathname.split("/").pop() || "index.html";
      location.replace(
        "login.html" + (s ? "" : "?next=" + encodeURIComponent(here)),
      );
      return null;
    }
    return s;
  }

  /* Only allow a plain page name from ?next= so it can't be used to send people elsewhere. */
  function safeNext(next, session) {
    if (!next || !/^[\w-]+\.html$/.test(next)) return home(session);
    return next === home(session).split("?")[0] ? next : home(session);
  }

  /* ---------- login ---------- */
  async function login(email, password, remember) {
    email = email.trim().toLowerCase();

    if (api()) {
      const res = await fetch(api() + "/auth/login", {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, password, remember }),
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok)
        return {
          error: body.code || "invalid",
          minutes: body.minutes,
          status: body.status,
          orgId: body.organizationId,
        };
      const session = {
        email,
        name: body.user.name,
        role: body.user.role,
        orgId: body.organization?.id || null,
        orgName: body.organization?.name || "MedVault",
      };
      start(session, remember);
      return { session };
    }

    await seedDemo();
    const attempts = read(localStorage, ATT, {});
    const a = attempts[email] || { n: 0, until: 0 };
    if (a.until > Date.now())
      return {
        error: "locked",
        minutes: Math.ceil((a.until - Date.now()) / 60000),
      };

    const cred = read(localStorage, CRED, {})[email];
    if (!cred || cred.hash !== (await hash(password))) {
      a.n += 1;
      if (a.n >= MAX_ATTEMPTS) {
        a.until = Date.now() + LOCK_MINUTES * 60000;
        a.n = 0;
      }
      attempts[email] = a;
      write(localStorage, ATT, attempts);
      return a.until > Date.now()
        ? { error: "locked", minutes: LOCK_MINUTES }
        : { error: "invalid", left: MAX_ATTEMPTS - a.n };
    }
    delete attempts[email];
    write(localStorage, ATT, attempts);

    let org = null;
    if (cred.role !== "admin") {
      org = await MV.store.get(cred.orgId);
      if (!org) return { error: "invalid" };
      // Only said after the password is right, so it doesn't reveal which emails are registered.
      if (org.status !== "approved")
        return { error: "pending", status: org.status, orgId: org.id };
    }
    const session = {
      email,
      name: cred.name,
      role: cred.role,
      orgId: org?.id || null,
      orgName: org?.fields.orgName || "MedVault",
    };
    start(session, remember);
    return { session };
  }

  MV.auth = {
    login,
    logout,
    current,
    require,
    home,
    safeNext,
    saveCredentials,
    DEMO_ACCOUNTS,
    DEMO_PASSWORD,
    MAX_ATTEMPTS,
    LOCK_MINUTES,
  };
})();
