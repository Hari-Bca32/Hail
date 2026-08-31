(function () {
  const views = document.querySelectorAll(".admin-view");
  const navLinks = document.querySelectorAll(".admin-nav a[data-route]");
  let editingId = null;
  let changelogDraft = [];
  let screenshotsDraft = [];
  let detectedSize = "";
  let appInitialized = false;

  function esc(str) {
    const d = document.createElement("div");
    d.textContent = String(str == null ? "" : str);
    return d.innerHTML;
  }

  function toast(msg) {
    let t = document.querySelector(".toast");
    if (!t) {
      t = document.createElement("div");
      t.className = "toast";
      document.body.appendChild(t);
    }
    t.textContent = msg;
    t.classList.add("show");
    clearTimeout(t._timer);
    t._timer = setTimeout(() => t.classList.remove("show"), 2600);
  }

  // ---------------- Auth gate ----------------
  // Firebase Authentication (email/password) requires an email identity, but the
  // login form only asks for a plain "username" per the HAIL UI — a bare username
  // (no "@") is mapped to an email under the project's own auth domain, so typing
  // "admin" signs in as admin@<project>.firebaseapp.com behind the scenes.
  const ADMIN_EMAIL_DOMAIN = "hail-4cd6a.firebaseapp.com";

  function toAuthEmail(username) {
    const clean = (username || "").trim();
    if (!clean) return "";
    return clean.includes("@") ? clean : clean + "@" + ADMIN_EMAIL_DOMAIN;
  }

  function displayName(email) {
    if (!email) return "Signed in";
    const clean = email.trim();
    return clean.endsWith("@" + ADMIN_EMAIL_DOMAIN) ? clean.split("@")[0] : clean;
  }

  function getAuthErrorMessage(err) {
    if (!err || !err.code) return "Invalid username or password.";
    switch (err.code) {
      case "auth/network-request-failed":
        return "Couldn't reach the server — check your connection.";
      case "auth/too-many-requests":
        return "Too many failed attempts. Please try again later.";
      case "auth/user-disabled":
        return "This admin account has been disabled.";
      case "auth/invalid-email":
        return "Please enter a valid username or email address.";
      case "auth/user-not-found":
      case "auth/wrong-password":
      case "auth/invalid-credential":
      default:
        return "Invalid username or password.";
    }
  }

  function initAuth() {
    const gate = document.getElementById("authGate");
    const shell = document.getElementById("adminShell");
    const loginForm = document.getElementById("loginForm");
    const authError = document.getElementById("authError");

    window.HAIL.onAuthChange((user) => {
      if (user) {
        gate.hidden = true;
        shell.hidden = false;
        document.getElementById("authWhoami").textContent = displayName(user.email);
        initAdminApp();
      } else {
        gate.hidden = false;
        shell.hidden = true;
        editingId = null;
        changelogDraft = [];
        screenshotsDraft = [];
        detectedSize = "";
        if (loginForm) loginForm.reset();
        if (authError) authError.textContent = "";
      }
    });

    loginForm.addEventListener("submit", async (e) => {
      e.preventDefault();
      const username = document.getElementById("auth-username").value.trim();
      const password = document.getElementById("auth-password").value;
      if (!username || !password) {
        authError.textContent = "Please fill in both fields.";
        return;
      }
      authError.textContent = "";
      const submitBtn = loginForm.querySelector("button[type=submit]");
      const originalText = submitBtn.textContent;
      submitBtn.disabled = true;
      submitBtn.textContent = "Logging in…";
      try {
        await window.HAIL.login(toAuthEmail(username), password);
      } catch (err) {
        authError.textContent = getAuthErrorMessage(err);
      } finally {
        submitBtn.disabled = false;
        submitBtn.textContent = originalText;
      }
    });

    document.getElementById("btnSignOut").addEventListener("click", async () => {
      try {
        await window.HAIL.logout();
      } catch (err) {
        console.error("HAIL: sign out error", err);
      }
    });
  }

  // ---------------- Dashboard ----------------
  function renderDashboard() {
    if (!window.HAIL.isReady()) {
      document.getElementById("dashStats").innerHTML = "";
      document.querySelector("#dashTable tbody").innerHTML =
        `<tr><td colspan="6" style="color:var(--chalk-dim); text-align:center; padding:32px;">Loading catalog from Firestore…</td></tr>`;
      document.getElementById("newReleases").innerHTML = "";
      return;
    }
    if (window.HAIL.getError()) {
      document.querySelector("#dashTable tbody").innerHTML =
        `<tr><td colspan="6" style="color:var(--danger); text-align:center; padding:32px;">Couldn't reach Firestore. Check your connection and Firestore security rules.</td></tr>`;
      return;
    }

    renderNewReleases();
    const apps = window.HAIL.getApps({ includeDrafts: true });
    const published = apps.filter((a) => a.status === "published").length;
    const drafts = apps.length - published;
    document.getElementById("dashStats").innerHTML = `
      <div class="hero-stat"><span class="num">${apps.length}</span><span class="label">Total MARKs</span></div>
      <div class="hero-stat"><span class="num">${published}</span><span class="label">Published</span></div>
      <div class="hero-stat"><span class="num">${drafts}</span><span class="label">Drafts</span></div>
      <div class="hero-stat"><span class="num">${window.HAIL.peekNextMarkId()}</span><span class="label">Next MARK-ID</span></div>`;

    const tbody = document.querySelector("#dashTable tbody");
    tbody.innerHTML = apps
      .map(
        (a, i) => `
      <tr style="animation: viewIn 0.35s ease both; animation-delay:${i * 45}ms;">
        <td class="mark-id">${esc(a.id)}</td>
        <td>${esc(a.name)}</td>
        <td>v${esc(a.version)}</td>
        <td style="color:var(--chalk-dim);">${esc(a.size) || "—"}</td>
        <td>
          <button class="status-toggle status-dot ${a.status === "published" ? "live" : "draft"}" data-toggle="${esc(a.id)}">
            <span class="pip"></span>${a.status === "published" ? "Live" : "Draft"}
          </button>
        </td>
        <td class="row-actions">
          <button class="btn btn-ghost btn-small" data-edit="${esc(a.id)}">Edit</button>
          <button class="btn btn-danger btn-small" data-delete="${esc(a.id)}">Delete</button>
        </td>
      </tr>`
      )
      .join("") || `<tr><td colspan="6" style="color:var(--chalk-dim); text-align:center; padding:32px;">No apps yet — add your first one.</td></tr>`;

    tbody.querySelectorAll("[data-toggle]").forEach((btn) =>
      btn.addEventListener("click", async () => {
        const app = window.HAIL.getAppById(btn.dataset.toggle);
        const nextStatus = app.status === "published" ? "draft" : "published";
        btn.disabled = true;
        try {
          await window.HAIL.setStatus(app.id, nextStatus);
          toast(`${app.id} is now ${nextStatus === "published" ? "published" : "a draft"}.`);
        } catch (err) {
          toast("Couldn't update status — check your connection.");
        }
      })
    );
    tbody.querySelectorAll("[data-edit]").forEach((btn) =>
      btn.addEventListener("click", () => (location.hash = "#edit/" + btn.dataset.edit))
    );
    tbody.querySelectorAll("[data-delete]").forEach((btn) =>
      btn.addEventListener("click", async () => {
        if (confirm(`Delete ${btn.dataset.delete}? Its MARK-ID will be retired permanently and never reused.`)) {
          btn.disabled = true;
          try {
            await window.HAIL.deleteApp(btn.dataset.delete);
            toast(`${btn.dataset.delete} deleted. That ID is retired for good.`);
          } catch (err) {
            toast("Couldn't delete — check your connection.");
            btn.disabled = false;
          }
        }
      })
    );
  }

  // ---------------- New releases feed ----------------
  function renderNewReleases() {
    const apps = window.HAIL.getApps({ includeDrafts: true });
    const events = apps.map((a) => {
      const sortedLog = (a.changelog || []).slice().sort((x, y) => (x.date < y.date ? 1 : -1));
      const latestLog = sortedLog[0];
      const addedDate = a.dateAdded || "";
      const isUpdate = latestLog && latestLog.date > addedDate;
      return {
        app: a,
        date: isUpdate ? latestLog.date : addedDate,
        label: isUpdate ? `Updated to v${latestLog.version}` : "New MARK added"
      };
    });
    events.sort((x, y) => (x.date < y.date ? 1 : -1));
    const top = events.slice(0, 5);

    const el = document.getElementById("newReleases");
    el.innerHTML =
      top
        .map(
          (e, i) => `
      <div class="release-row" style="animation: viewIn 0.3s ease both; animation-delay:${i * 45}ms;">
        <span class="mark-id">${esc(e.app.id)}</span>
        <span class="release-name">${esc(e.app.name)}</span>
        <span class="release-label">${esc(e.label)}</span>
        <span class="release-date">${esc(e.date)}</span>
        <button class="btn btn-ghost btn-small" data-edit="${esc(e.app.id)}">Edit</button>
      </div>`
        )
        .join("") || `<p style="color:var(--chalk-dim); font-size:0.86rem; padding:8px 0;">Nothing released yet — add your first MARK.</p>`;

    el.querySelectorAll("[data-edit]").forEach((btn) =>
      btn.addEventListener("click", () => (location.hash = "#edit/" + btn.dataset.edit))
    );
  }

  // ---------------- Add / Edit form ----------------

  // Screenshots: imported as files, resized client-side, uploaded to Firebase Storage.
  function compressToBlob(file, maxWidth = 1000, quality = 0.78) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => {
        const img = new Image();
        img.onload = () => {
          const scale = Math.min(1, maxWidth / img.width);
          const canvas = document.createElement("canvas");
          canvas.width = Math.round(img.width * scale);
          canvas.height = Math.round(img.height * scale);
          const ctx = canvas.getContext("2d");
          ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
          canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error("toBlob failed"))), "image/jpeg", quality);
        };
        img.onerror = reject;
        img.src = reader.result;
      };
      reader.onerror = reject;
      reader.readAsDataURL(file);
    });
  }

  function renderScreenshotGrid() {
    const grid = document.getElementById("screenshotGrid");
    grid.innerHTML =
      screenshotsDraft
        .map(
          (src, i) => `
      <div class="shot-thumb" style="animation: viewIn 0.3s ease both; animation-delay:${i * 40}ms;">
        <img src="${src}" alt="Screenshot ${i + 1}" />
        <button type="button" class="shot-remove" data-shot-remove="${i}">✕</button>
      </div>`
        )
        .join("") || `<p style="color:var(--chalk-dim); font-size:0.86rem; grid-column:1/-1;">No screenshots imported yet.</p>`;

    grid.querySelectorAll("[data-shot-remove]").forEach((btn) =>
      btn.addEventListener("click", () => {
        screenshotsDraft.splice(Number(btn.dataset.shotRemove), 1);
        renderScreenshotGrid();
      })
    );
  }

  function bindScreenshotImport() {
    document.getElementById("btnImportShots").addEventListener("click", () => document.getElementById("screenshotFile").click());
    document.getElementById("screenshotFile").addEventListener("change", async (e) => {
      const files = Array.from(e.target.files || []);
      const importBtn = document.getElementById("btnImportShots");
      importBtn.disabled = true;
      for (const file of files) {
        importBtn.textContent = `Uploading ${file.name}…`;
        try {
          const blob = await compressToBlob(file);
          const url = await window.HAIL.uploadScreenshot(blob, file.name.replace(/\.[^.]+$/, "") + ".jpg");
          screenshotsDraft.push(url);
          renderScreenshotGrid();
        } catch (err) {
          console.error("Screenshot upload failed", err);
          toast(`Couldn't upload ${file.name}.`);
        }
      }
      importBtn.textContent = "Import screenshots";
      importBtn.disabled = false;
      e.target.value = "";
    });
  }

  // File size: best-effort auto-detect from the download link; manual fallback if it can't be read.
  function setSizePill(text) {
    document.getElementById("sizePill").textContent = text;
  }

  async function detectSize() {
    const url = document.getElementById("f-download").value.trim();
    const manualWrap = document.getElementById("manualSizeWrap");
    if (!url) {
      setSizePill("Size: enter a download link first");
      return;
    }
    setSizePill("Detecting size…");
    manualWrap.hidden = true;
    try {
      const res = await fetch(url, { method: "HEAD" });
      const len = res.headers.get("content-length");
      if (len) {
        detectedSize = window.HAIL.formatBytes(Number(len));
        setSizePill("Detected size: " + detectedSize);
        return;
      }
      throw new Error("No content-length header");
    } catch (err) {
      detectedSize = "";
      setSizePill("Couldn't auto-detect (common for GitHub links) — enter it manually:");
      manualWrap.hidden = false;
    }
  }

  function currentSizeValue() {
    const manual = document.getElementById("f-size-manual").value.trim();
    return manual || detectedSize;
  }

  function renderChangelogEditor() {
    const wrap = document.getElementById("changelogEditor");
    wrap.innerHTML = changelogDraft
      .map(
        (entry, i) => `
      <div class="changelog-row" data-idx="${i}">
        <input type="text" placeholder="Version" value="${esc(entry.version)}" data-field="version" />
        <input type="date" value="${esc(entry.date)}" data-field="date" />
        <textarea rows="1" placeholder="What changed" data-field="notes">${esc(entry.notes)}</textarea>
        <button type="button" class="btn btn-danger btn-small" data-remove="${i}">✕</button>
      </div>`
      )
      .join("") || `<p style="color:var(--chalk-dim); font-size:0.86rem;">No changelog entries yet.</p>`;

    wrap.querySelectorAll(".changelog-row").forEach((row) => {
      const idx = Number(row.dataset.idx);
      row.querySelectorAll("[data-field]").forEach((input) => {
        input.addEventListener("input", () => {
          changelogDraft[idx][input.dataset.field] = input.value;
        });
      });
    });
    wrap.querySelectorAll("[data-remove]").forEach((btn) =>
      btn.addEventListener("click", () => {
        changelogDraft.splice(Number(btn.dataset.remove), 1);
        renderChangelogEditor();
      })
    );
  }

  function resetForm() {
    editingId = null;
    changelogDraft = [];
    screenshotsDraft = [];
    detectedSize = "";
    document.getElementById("appForm").reset();
    document.getElementById("formTitle").textContent = "Add New App";
    document.getElementById("formEyebrow").textContent = "New release";
    document.getElementById("formMarkPreview").textContent = window.HAIL.peekNextMarkId();
    document.getElementById("manualSizeWrap").hidden = true;
    setSizePill("Size: not detected yet");
    renderChangelogEditor();
    renderScreenshotGrid();
  }

  function loadFormForEdit(id) {
    const app = window.HAIL.getAppById(id);
    if (!app) return resetForm();
    editingId = id;
    changelogDraft = (app.changelog || []).map((c) => Object.assign({}, c));
    screenshotsDraft = (app.screenshots || []).slice();
    detectedSize = app.size || "";
    document.getElementById("formTitle").textContent = "Edit " + app.name;
    document.getElementById("formEyebrow").textContent = "Editing existing release";
    document.getElementById("formMarkPreview").textContent = app.id;
    document.getElementById("f-name").value = app.name;
    document.getElementById("f-tagline").value = app.tagline;
    document.getElementById("f-version").value = app.version;
    document.getElementById("f-repo").value = app.githubRepo || "";
    document.getElementById("f-download").value = app.downloadUrl || "";
    document.getElementById("f-description").value = app.description || "";
    document.getElementById("f-manual").value = app.userManual || "";
    document.getElementById("f-status").checked = app.status === "published";
    document.getElementById("manualSizeWrap").hidden = true;
    setSizePill(app.size ? "Current size: " + app.size : "Size: not detected yet");
    renderChangelogEditor();
    renderScreenshotGrid();
  }

  function bindAppForm() {
    document.getElementById("appForm").addEventListener("submit", async (e) => {
      e.preventDefault();
      const saveBtn = document.getElementById("btnSaveForm");
      const payload = {
        name: document.getElementById("f-name").value.trim(),
        tagline: document.getElementById("f-tagline").value.trim(),
        version: document.getElementById("f-version").value.trim(),
        size: currentSizeValue(),
        githubRepo: document.getElementById("f-repo").value.trim(),
        downloadUrl: document.getElementById("f-download").value.trim(),
        description: document.getElementById("f-description").value.trim(),
        screenshots: screenshotsDraft.slice(),
        userManual: document.getElementById("f-manual").value.trim(),
        status: document.getElementById("f-status").checked ? "published" : "draft",
        changelog: changelogDraft.filter((c) => c.version || c.notes)
      };
      if (!editingId) payload.dateAdded = new Date().toISOString().slice(0, 10);

      saveBtn.disabled = true;
      saveBtn.textContent = "Saving…";
      try {
        if (editingId) {
          await window.HAIL.updateApp(editingId, payload);
          toast(`${editingId} updated.`);
        } else {
          const app = await window.HAIL.addApp(payload);
          toast(`${app.id} created.`);
        }
        location.hash = "#dashboard";
      } catch (err) {
        console.error("HAIL: save failed", err);
        toast("Couldn't save — check your connection and try again.");
      }
      saveBtn.disabled = false;
      saveBtn.textContent = "Save app";
    });

    document.getElementById("btnCancelForm").addEventListener("click", () => (location.hash = "#dashboard"));
    document.getElementById("btnDetectSize").addEventListener("click", detectSize);
    document.getElementById("btnAddChangelog").addEventListener("click", () => {
      changelogDraft.unshift({ version: "", date: new Date().toISOString().slice(0, 10), notes: "" });
      renderChangelogEditor();
    });
    bindScreenshotImport();
  }

  // ---------------- Manage downloads ----------------
  function renderDownloads() {
    if (!window.HAIL.isReady()) {
      document.querySelector("#downloadsTable tbody").innerHTML =
        `<tr><td colspan="5" style="color:var(--chalk-dim); text-align:center; padding:32px;">Loading…</td></tr>`;
      return;
    }
    const apps = window.HAIL.getApps({ includeDrafts: true });
    document.querySelector("#downloadsTable tbody").innerHTML =
      apps
        .map(
          (a) => `
      <tr>
        <td class="mark-id">${esc(a.id)}</td>
        <td>${esc(a.name)}</td>
        <td class="link-cell" title="${esc(a.downloadUrl)}">${esc(a.downloadUrl || "—")}</td>
        <td class="link-cell" title="${esc(a.githubRepo)}">${esc(a.githubRepo || "—")}</td>
        <td class="row-actions"><button class="btn btn-ghost btn-small" data-edit-dl="${esc(a.id)}">Edit</button></td>
      </tr>`
        )
        .join("") || `<tr><td colspan="5" style="color:var(--chalk-dim); text-align:center; padding:32px;">Nothing to show yet.</td></tr>`;

    document.querySelectorAll("[data-edit-dl]").forEach((btn) =>
      btn.addEventListener("click", () => (location.hash = "#edit/" + btn.dataset.editDl))
    );
  }

  // ---------------- Feedback inbox ----------------
  function updateFeedbackBadge() {
    const unread = window.HAIL.getFeedback().filter((f) => !f.read).length;
    const badge = document.getElementById("feedbackBadge");
    badge.textContent = unread;
    badge.hidden = unread === 0;
  }

  function renderFeedback() {
    const items = window.HAIL.getFeedback();
    document.querySelector("#feedbackTable tbody").innerHTML =
      items
        .map(
          (f) => `
      <tr class="${f.read ? "" : "fb-unread"}">
        <td>${esc(f.name)}</td>
        <td><span class="pill" style="${f.type === "idea" ? "border-color:var(--cyan); color:var(--cyan);" : ""}">${f.type === "idea" ? "App idea" : "Feedback"}</span></td>
        <td style="max-width:360px; white-space:normal;">${esc(f.message)}</td>
        <td class="link-cell" style="color:var(--chalk-dim);">${esc(new Date(f.date).toLocaleDateString())}</td>
        <td class="row-actions">
          ${f.read ? "" : `<button class="btn btn-ghost btn-small" data-read="${esc(f.id)}">Mark read</button>`}
          <button class="btn btn-danger btn-small" data-delfb="${esc(f.id)}">Delete</button>
        </td>
      </tr>`
        )
        .join("") || `<tr><td colspan="5" style="color:var(--chalk-dim); text-align:center; padding:32px;">No submissions yet.</td></tr>`;

    document.querySelectorAll("[data-read]").forEach((btn) =>
      btn.addEventListener("click", () => window.HAIL.markFeedbackRead(btn.dataset.read).catch(() => toast("Couldn't update — try again.")))
    );
    document.querySelectorAll("[data-delfb]").forEach((btn) =>
      btn.addEventListener("click", () => window.HAIL.deleteFeedback(btn.dataset.delfb).catch(() => toast("Couldn't delete — try again.")))
    );
  }

  // ---------------- Routing ----------------
  function route() {
    const hash = location.hash.replace("#", "") || "dashboard";
    const [r, param] = hash.split("/");
    const map = { dashboard: "admin-dashboard", add: "admin-add", edit: "admin-add", downloads: "admin-downloads", feedback: "admin-feedback" };
    const targetId = map[r] || "admin-dashboard";

    views.forEach((v) => v.classList.toggle("active", v.id === targetId));
    navLinks.forEach((a) => a.classList.toggle("active", a.dataset.route === (r === "edit" ? "add" : r)));

    if (r === "dashboard") renderDashboard();
    if (r === "add") resetForm();
    if (r === "edit") loadFormForEdit(param);
    if (r === "downloads") renderDownloads();
    if (r === "feedback") renderFeedback();
    updateFeedbackBadge();
  }

  function initAdminApp() {
    if (appInitialized) {
      route(); // re-render current view against fresh auth/cache state
      return;
    }
    appInitialized = true;
    bindAppForm();
    window.addEventListener("hashchange", route);
    window.HAIL.subscribeApps(() => route());
    window.HAIL.subscribeFeedback(() => {
      updateFeedbackBadge();
      if (location.hash.replace("#", "").split("/")[0] === "feedback") renderFeedback();
    });
    route();
  }

  window.addEventListener("DOMContentLoaded", initAuth);
})();
