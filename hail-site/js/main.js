(function () {
  const views = document.querySelectorAll(".view");
  const navLinks = document.querySelectorAll(".nav a[data-route]");
  const navToggle = document.getElementById("navToggle");
  const nav = document.getElementById("nav");

  navToggle.addEventListener("click", () => nav.classList.toggle("open"));

  // ---------------- Splash: HAIL → each letter expands into its word → dashboard ----------------
  (function runSplash() {
    const splash = document.getElementById("splash");
    if (!splash) return;
    const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (reduceMotion) {
      splash.remove();
      return;
    }
    document.documentElement.classList.add("no-scroll");
    const done = () => {
      document.documentElement.classList.remove("no-scroll");
      splash.remove();
    };
    setTimeout(() => splash.classList.add("expand"), 3600);
    splash.addEventListener("transitionend", (e) => {
      if (e.target === splash && e.propertyName === "opacity") done();
    });
    setTimeout(done, 4700); // fallback in case transitionend doesn't fire
  })();

  // ---------------- Ripple feedback on buttons ----------------
  document.addEventListener("click", (e) => {
    const btn = e.target.closest(".btn");
    if (!btn) return;
    const ripple = document.createElement("span");
    ripple.className = "btn-ripple";
    const rect = btn.getBoundingClientRect();
    ripple.style.left = e.clientX - rect.left + "px";
    ripple.style.top = e.clientY - rect.top + "px";
    btn.appendChild(ripple);
    ripple.addEventListener("animationend", () => ripple.remove());
  });

  // ---------------- Rotating lab quotes ----------------
  const QUOTES = [
    "Ship the version that exists, not the one you're still imagining.",
    "Every MARK is a rough draft that got brave enough to go public.",
    "One person, a compiler, and no excuses left.",
    "Done and downloadable beats perfect and private.",
    "The best roadmap is a changelog with more than one entry.",
    "Build the thing you wish already existed.",
    "A shipped bug is more useful than an unshipped idea.",
    "Small lab, permanent record — every release counts forever."
  ];

  function startQuoteRotator() {
    const el = document.getElementById("quoteText");
    if (!el || el.dataset.bound) return;
    el.dataset.bound = "true";
    let i = Math.floor(Math.random() * QUOTES.length);
    const show = () => {
      el.classList.remove("in");
      requestAnimationFrame(() => {
        el.textContent = "\u201C" + QUOTES[i] + "\u201D";
        requestAnimationFrame(() => el.classList.add("in"));
      });
      i = (i + 1) % QUOTES.length;
    };
    show();
    setInterval(show, 5000);
  }

  // ---------------- Count-up animation for dashboard stats ----------------
  function animateCounts(container) {
    container.querySelectorAll(".num[data-count]").forEach((el) => {
      const target = parseInt(el.dataset.count, 10);
      if (!Number.isFinite(target)) return;
      const duration = 700;
      const start = performance.now();
      function tick(now) {
        const p = Math.min(1, (now - start) / duration);
        const eased = 1 - Math.pow(1 - p, 3);
        el.textContent = Math.round(eased * target);
        if (p < 1) requestAnimationFrame(tick);
      }
      requestAnimationFrame(tick);
    });
  }

  // ---------------- Scroll-reveal for cards & panels ----------------
  const revealObserver = "IntersectionObserver" in window
    ? new IntersectionObserver(
        (entries) => {
          entries.forEach((entry) => {
            if (entry.isIntersecting) {
              entry.target.classList.add("in-view");
              revealObserver.unobserve(entry.target);
            }
          });
        },
        { threshold: 0.12 }
      )
    : null;

  function observeReveals(root = document) {
    root.querySelectorAll(".reveal:not(.in-view)").forEach((el, i) => {
      el.style.setProperty("--reveal-delay", (i % 8) * 55 + "ms");
      if (revealObserver) revealObserver.observe(el);
      else el.classList.add("in-view");
    });
  }

  function esc(str) {
    const d = document.createElement("div");
    d.textContent = String(str == null ? "" : str);
    return d.innerHTML;
  }

  function statusBadge(status) {
    return status === "published"
      ? '<span class="status-dot live"><span class="pip"></span>Live</span>'
      : '<span class="status-dot draft"><span class="pip"></span>Draft</span>';
  }

  function markCard(app) {
    return `
      <div class="mark-card reveal">
        <div class="mark-stub">
          <span class="mark-id">${esc(app.id)}</span>
          ${statusBadge(app.status)}
        </div>
        <div class="mark-body">
          <span class="app-name">${esc(app.name)}</span>
          <p class="app-tagline">${esc(app.tagline)}</p>
          <div class="mark-meta">
            <span>v${esc(app.version)}</span>
            <span>${esc(app.size) || "—"}</span>
          </div>
          <div class="mark-card-actions">
            <a class="btn btn-ghost btn-small" href="#app/${esc(app.id)}">View details</a>
            <a class="btn btn-primary btn-small" href="${esc(app.downloadUrl)}" target="_blank" rel="noopener">Download</a>
          </div>
        </div>
      </div>`;
  }

  function renderHome() {
    const published = window.HAIL.getApps();
    document.getElementById("homeStats").innerHTML = `
      <div class="hero-stat"><span class="num" data-count="${published.length}">0</span><span class="label">Live apps</span></div>
      <div class="hero-stat"><span class="num" style="font-size:1.2rem;">${window.HAIL.peekNextMarkId()}</span><span class="label">Next MARK-ID</span></div>
      <div class="hero-stat"><span class="num" data-count="1">0</span><span class="label">Person lab</span></div>
      <div class="hero-stat"><span class="num" data-count="${published.reduce((sum, a) => sum + (a.changelog ? a.changelog.length : 0), 0)}">0</span><span class="label">Releases shipped</span></div>`;
    animateCounts(document.getElementById("homeStats"));
    const recent = published.slice(-3).reverse();
    document.getElementById("homeGrid").innerHTML = recent.map(markCard).join("") || emptyState("home");
    observeReveals(document.getElementById("homeGrid"));
    startQuoteRotator();
  }

  function renderApps() {
    const apps = window.HAIL.getApps();
    document.getElementById("appsGrid").innerHTML = apps.map(markCard).join("") || emptyState("apps");
    observeReveals(document.getElementById("appsGrid"));
  }

  // Loading/error/empty copy shared by every list view, so the catalog
  // never flashes "nothing published" while Firestore is still connecting.
  function emptyState(context) {
    if (!window.HAIL.isReady()) {
      return `<div class="empty-state"><span class="eyebrow">Loading</span>Fetching the catalog from Firestore…</div>`;
    }
    if (window.HAIL.getError()) {
      return `<div class="empty-state"><span class="eyebrow">Connection problem</span>Couldn't reach Firestore — check your connection and try again.</div>`;
    }
    return context === "home"
      ? `<div class="empty-state"><span class="eyebrow">Nothing here yet</span>No MARKs have been published.</div>`
      : `<div class="empty-state"><span class="eyebrow">No apps yet</span>Nothing published in the catalog yet.</div>`;
  }

  function renderAppDetail(id) {
    const app = window.HAIL.getAppById(id);
    const el = document.getElementById("appDetailContent");
    if (!app || app.status !== "published") {
      if (!window.HAIL.isReady() && !window.HAIL.getError()) {
        el.innerHTML = `<div class="empty-state"><span class="eyebrow">Loading</span>Fetching this MARK from Firestore…</div>`;
        return;
      }
      el.innerHTML = `<div class="empty-state"><span class="eyebrow">Not found</span>That MARK isn't published (or doesn't exist). <a href="#apps" class="btn btn-ghost btn-small" style="margin-top:16px;">Back to catalog</a></div>`;
      return;
    }
    const sortedLog = (app.changelog || []).slice().sort((a, b) => (a.date < b.date ? 1 : -1));
    const latest = sortedLog[0];
    const changelog =
      sortedLog
        .map(
          (c) => `<div class="changelog-entry"><span class="cv">v${esc(c.version)}</span><span class="cd">${esc(c.date)}</span><p>${esc(c.notes)}</p></div>`
        )
        .join("") || "<p style='color:var(--chalk-dim)'>No version history recorded yet.</p>";

    const shots = app.screenshots || [];
    const screenshotsBlock = shots.length
      ? `<div class="panel reveal" style="margin-top:26px;">
           <h3>Screenshots</h3>
           <div class="screenshot-strip">
             ${shots.map((src) => `<img src="${esc(src)}" alt="${esc(app.name)} screenshot" loading="lazy" />`).join("")}
           </div>
         </div>`
      : "";

    const manualBlock = app.userManual
      ? `<div class="panel reveal" style="margin-top:26px;">
           <h3>User manual</h3>
           <div class="manual-text">${esc(app.userManual).replace(/\n/g, "<br/>")}</div>
         </div>`
      : "";

    const newBanner = latest
      ? `<div class="version-banner reveal">
           <span class="eyebrow" style="color:var(--blueprint);">New in v${esc(latest.version)} · ${esc(latest.date)}</span>
           <p>${esc(latest.notes)}</p>
         </div>`
      : "";

    el.innerHTML = `
      ${newBanner}
      <div class="details-hero reveal">
        <div class="details-tagblock">
          <span class="mark-id">${esc(app.id)}</span><br/>
          ${statusBadge(app.status)}
        </div>
        <div class="details-title">
          <span class="eyebrow">${esc(app.id)} · Release</span>
          <h1>${esc(app.name)}</h1>
          <p class="app-tagline">${esc(app.tagline)}</p>
          <div class="pill-row">
            <span class="pill">v${esc(app.version)}</span>
            <span class="pill">${esc(app.size) || "Size unknown"}</span>
          </div>
        </div>
        <a class="btn btn-primary" href="${esc(app.downloadUrl)}" target="_blank" rel="noopener">Download ${esc(app.name)}</a>
      </div>
      <div class="details-grid">
        <div>
          <div class="panel reveal">
            <h3>About this MARK</h3>
            <p>${esc(app.description)}</p>
            <h3 style="margin-top:28px;">Version history</h3>
            ${changelog}
          </div>
          ${screenshotsBlock}
          ${manualBlock}
        </div>
        <div class="panel reveal">
          <h3>Specifications</h3>
          <div class="spec-row"><span class="k">MARK-ID</span><span class="v">${esc(app.id)}</span></div>
          <div class="spec-row"><span class="k">Version</span><span class="v">${esc(app.version)}</span></div>
          <div class="spec-row"><span class="k">Size</span><span class="v">${esc(app.size) || "—"}</span></div>
          <div class="spec-row"><span class="k">Released</span><span class="v">${esc(app.dateAdded)}</span></div>
          <a class="btn btn-ghost btn-block" style="margin-top:18px;" href="${esc(app.githubRepo)}" target="_blank" rel="noopener">View source on GitHub</a>
        </div>
      </div>`;
    observeReveals(el);
  }

  function renderChangelog() {
    const apps = window.HAIL.getApps().slice();
    const entries = [];
    apps.forEach((app) => {
      (app.changelog || []).forEach((c) => entries.push({ app, c }));
    });
    entries.sort((a, b) => (a.c.date < b.c.date ? 1 : -1));
    document.getElementById("changelogFeed").innerHTML =
      entries
        .map(
          ({ app, c }) => `
        <div class="changelog-entry">
          <a href="#app/${esc(app.id)}" class="mark-id" style="font-size:0.8rem;">${esc(app.id)}</a>
          <span class="cv" style="margin-left:8px;">${esc(app.name)} — v${esc(c.version)}</span>
          <span class="cd">${esc(c.date)}</span>
          <p>${esc(c.notes)}</p>
        </div>`
        )
        .join("") || `<div class="empty-state"><span class="eyebrow">Quiet so far</span>No changelog entries yet.</div>`;
    observeReveals(document.getElementById("changelogFeed"));
  }

  function initFeedbackForm() {
    const form = document.getElementById("feedbackForm");
    if (!form || form.dataset.bound) return;
    form.dataset.bound = "true";
    form.addEventListener("submit", async (e) => {
      e.preventDefault();
      const name = document.getElementById("fb-name").value.trim();
      const type = document.getElementById("fb-type").value;
      const message = document.getElementById("fb-message").value.trim();
      if (!name || !message) return;
      const confirm = document.getElementById("fbConfirm");
      const submitBtn = form.querySelector("button[type=submit]");
      submitBtn.disabled = true;
      try {
        await window.HAIL.addFeedback({ name, type, message });
        form.reset();
        confirm.textContent = "Sent — thanks, it's in the HAIL inbox now.";
      } catch (err) {
        console.error("HAIL: feedback submit failed", err);
        confirm.textContent = "Couldn't send that — check your connection and try again.";
      }
      submitBtn.disabled = false;
      confirm.classList.add("show");
      setTimeout(() => confirm.classList.remove("show"), 3200);
    });
  }

  function renderAbout() {
    document.getElementById("aboutMarkCount").textContent = `${window.HAIL.getApps({ includeDrafts: true }).length} MARKS ISSUED`;
    observeReveals(document.getElementById("view-about"));
  }

  function setActiveNav(route) {
    navLinks.forEach((a) => a.classList.toggle("active", a.dataset.route === route));
  }

  function route() {
    nav.classList.remove("open");
    const hash = location.hash.replace("#", "") || "home";
    const [route, param] = hash.split("/");
    const map = { home: "view-home", apps: "view-apps", app: "view-app", changelog: "view-changelog", feedback: "view-feedback", about: "view-about" };
    const targetId = map[route] || "view-home";

    views.forEach((v) => v.classList.toggle("active", v.id === targetId));
    setActiveNav(route in map ? route : "home");
    window.scrollTo({ top: 0, behavior: "instant" in window ? "instant" : "auto" });

    if (route === "home") renderHome();
    if (route === "apps") renderApps();
    if (route === "app") renderAppDetail(param);
    if (route === "changelog") renderChangelog();
    if (route === "feedback") { initFeedbackForm(); observeReveals(document.getElementById("view-feedback")); }
    if (route === "about") renderAbout();
  }

  window.addEventListener("hashchange", route);
  window.addEventListener("DOMContentLoaded", () => {
    route(); // render immediately with an empty/loading cache so the shell isn't blank
    window.HAIL.subscribeApps(() => route()); // and again whenever Firestore data changes
  });
})();
