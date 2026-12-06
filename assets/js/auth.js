/* =========================================================
   MedVault – sign in / sign out
   Demo mode (API_BASE = null): accounts live in this browser,
   passwords are stored as SHA-256 hashes only for the demo.
   API mode: the Express backend owns passwords and sessions.

   API mode talks to the Express backend through MV.api (api.js):
     POST /auth/login → user { role: platform_admin | org_admin | org_staff }
     GET  /organisation/me → organisation { type, status, name }
   The cookie set by the backend is the real session. The copy kept in
   the browser is only so pages can redirect quickly; the backend decides.
   Front-end roles: "admin" | "pharmacy" | "hospital"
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
        await MV.api.auth.logout();
      } catch (e) {}
    }
    try {
      sessionStorage.removeItem(SES);
      localStorage.removeItem(SES);
    } catch (e) {}
  }

  const isPending = (s) =>
    !!s && s.role !== "admin" && !!s.orgStatus && s.orgStatus !== "approved";

  function home(s) {
    if (!s) return "login.html";
    if (isPending(s)) return "status.html";
    if (s.role === "admin") return "admin.html";
    if (s.role === "pharmacy") return "stock.html";
    return "search.html";
  }

  /* Pages call this first. Returns the session, or redirects and returns null. */
  function require(roles) {
    const s = current();
    const here = location.pathname.split("/").pop() || "index.html";
    if (!s || (roles && !roles.includes(s.role))) {
      location.replace(
        "login.html" + (s ? "" : "?next=" + encodeURIComponent(here)),
      );
      return null;
    }
    // Not verified yet: the only page they can use is the status page.
    if (api() && isPending(s) && here !== "status.html") {
      location.replace("status.html");
      return null;
    }
    // The cookie may have expired (8 hours). Ask the backend quietly and sign out if so.
    if (api())
      MV.api.auth.me().catch((e) => {
        if (e.status === 401) {
          try {
            sessionStorage.removeItem(SES);
            localStorage.removeItem(SES);
          } catch (x) {}
          location.replace("login.html?next=" + encodeURIComponent(here));
        }
      });
    return s;
  }

  /* Only allow a plain page name from ?next= so it can't be used to send people elsewhere. */
  const ALLOWED_NEXT = {
    admin: ["admin.html"],
    pharmacy: ["stock.html", "search.html", "status.html"],
    hospital: ["search.html", "status.html"],
  };
  function safeNext(next, session) {
    if (isPending(session)) return "status.html";
    if (!next || !/^[\w-]+\.html$/.test(next)) return home(session);
    return (ALLOWED_NEXT[session.role] || []).includes(next)
      ? next
      : home(session);
  }

  /* API mode: rebuild the browser copy of the session from the backend cookie.
     Returns the session, or null when not signed in. Also used after registering. */
  async function refresh(remember) {
    if (!api()) return current();
    let user;
    try {
      user = await MV.api.auth.me();
    } catch (e) {
      return null;
    }
    let session;
    if (user.role === "platform_admin") {
      session = {
        email: user.email,
        name: user.name,
        role: "admin",
        orgId: null,
        orgName: "MedVault",
        orgStatus: "approved",
      };
    } else {
      let org;
      try {
        org = await MV.api.organisation.me();
      } catch (e) {
        return null;
      }
      session = {
        email: user.email,
        name: user.name,
        role: org.type,
        orgId: org._id,
        orgName: org.name,
        orgStatus: org.status,
        userRole: user.role,
      };
    }
    const keepLocal =
      remember === undefined ? !!read(localStorage, SES, null) : remember;
    start(session, keepLocal);
    return session;
  }

  /* ---------- login ---------- */
  async function login(email, password, remember) {
    email = email.trim().toLowerCase();

    if (api()) {
      try {
        await MV.api.auth.login(email, password);
      } catch (e) {
        if (e.status === 401) return { error: "invalid" };
        if (e.status === 429) return { error: "locked", minutes: LOCK_MINUTES };
        return { error: "network" };
      }
      const session = await refresh(remember);
      return session ? { session } : { error: "network" };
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
    hash,
    refresh,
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
