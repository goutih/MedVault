/* =========================================================
   MedVault – log in page
   ========================================================= */
(function () {
  const { $, esc, icons, param, toast } = MV.ui;

  function banner(kind, title, body) {
    const b = $("#banner");
    b.className = "banner " + kind;
    b.innerHTML =
      (kind === "bad" ? icons.info(20) : icons.clock(20)) +
      `<div><strong>${esc(title)}</strong><p>${body}</p></div>`;
    b.hidden = false;
  }
  function fieldError(id, msg) {
    const input = $("#" + id),
      err = $("#" + id + "Error");
    input.setAttribute("aria-invalid", msg ? "true" : "false");
    err.textContent = msg || "";
    err.hidden = !msg;
  }
  const clearErrors = () => {
    $("#banner").hidden = true;
    fieldError("email", "");
    fieldError("password", "");
  };

  async function onSubmit(e) {
    e.preventDefault();
    clearErrors();
    const email = $("#email").value.trim(),
      password = $("#password").value;
    let bad = false;
    if (!email) {
      fieldError("email", "Enter your email");
      bad = true;
    } else if (MV.ui.rules.email(email) !== true) {
      fieldError("email", "Enter a valid email address");
      bad = true;
    }
    if (!password) {
      fieldError("password", "Enter your password");
      bad = true;
    }
    if (bad) {
      ($("#email").getAttribute("aria-invalid") === "true"
        ? $("#email")
        : $("#password")
      ).focus();
      return;
    }

    const btn = $("#submit");
    btn.classList.add("loading");
    btn.textContent = "Logging in…";
    let result;
    try {
      result = await MV.auth.login(email, password, $("#remember").checked);
    } catch (err) {
      result = { error: "network" };
    }
    btn.classList.remove("loading");
    btn.textContent = "Log in";

    if (result.session) {
      location.href = MV.auth.safeNext(param("next"), result.session);
      return;
    }
    if (result.error === "pending") {
      banner(
        "warn",
        "Your registration is still under review",
        `You can log in as soon as it is approved, usually within 1–2 working days. <a href="status.html?id=${encodeURIComponent(result.orgId || "")}">Check my status</a>`,
      );
    } else if (result.error === "locked") {
      banner(
        "bad",
        "Account temporarily locked",
        `Too many failed attempts. Try again in ${result.minutes} minute${result.minutes === 1 ? "" : "s"}.`,
      );
    } else if (result.error === "network") {
      banner(
        "bad",
        "We couldn’t reach MedVault",
        "Check your internet connection and try again.",
      );
    } else {
      banner(
        "bad",
        "Incorrect email or password",
        `Check your details and try again. After ${MV.auth.MAX_ATTEMPTS} failed attempts the account is locked for ${MV.auth.LOCK_MINUTES} minutes.`,
      );
      fieldError("email", "");
      $("#email").setAttribute("aria-invalid", "true");
      $("#password").setAttribute("aria-invalid", "true");
      $("#password").select();
    }
  }

  document.addEventListener("DOMContentLoaded", () => {
    const s = MV.auth.current();
    if (s) {
      location.replace(MV.auth.safeNext(param("next"), s));
      return;
    }

    $("#loginForm").addEventListener("submit", onSubmit);
    ["email", "password"].forEach((id) =>
      $("#" + id).addEventListener("input", () => {
        fieldError(id, "");
      }),
    );
    $("#showPw").addEventListener("click", (e) => {
      const input = $("#password"),
        show = input.type === "password";
      input.type = show ? "text" : "password";
      e.currentTarget.textContent = show ? "Hide" : "Show";
      e.currentTarget.setAttribute("aria-pressed", String(show));
    });
    $("#forgot").addEventListener("click", () =>
      toast(
        "Password reset by email is added once the backend can send emails.",
      ),
    );

    // Demo helper: only shown while everything runs in the browser.
    if (!MV.config.API_BASE) {
      const labels = {
        admin: "MedVault admin",
        pharmacy: "Pharmacy",
        hospital: "Hospital",
      };
      $("#demoList").innerHTML =
        MV.auth.DEMO_ACCOUNTS.map(
          (a, i) =>
            `<li><button type="button" data-i="${i}">${labels[a.role]} · ${esc(a.email)}</button></li>`,
        ).join("") +
        `<li class="muted">Password for all: ${MV.auth.DEMO_PASSWORD}. Some are still awaiting approval, to show the other messages.</li>`;
      $("#demo").hidden = false;
      $("#demoList").addEventListener("click", (e) => {
        const b = e.target.closest("button[data-i]");
        if (!b) return;
        $("#email").value = MV.auth.DEMO_ACCOUNTS[b.dataset.i].email;
        $("#password").value = MV.auth.DEMO_PASSWORD;
        $("#password").focus();
      });
    }
    if (param("out")) toast("You have been logged out.");
  });
})();
