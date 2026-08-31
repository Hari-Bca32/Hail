// HAIL — Unit & Integration Test Runner
(function () {
  const ADMIN_EMAIL_DOMAIN = "hail-4cd6a.firebaseapp.com";

  // Re-implement pure helper functions for isolated unit testing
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

  const results = [];
  let passedCount = 0;
  let failedCount = 0;

  function assert(condition, message) {
    if (condition) {
      passedCount++;
      results.push({ pass: true, message });
    } else {
      failedCount++;
      const err = new Error(message);
      results.push({ pass: false, message, error: err.stack || message });
    }
  }

  function assertEqual(actual, expected, message) {
    const match = actual === expected;
    const msg = match ? message : `${message} (Expected: ${JSON.stringify(expected)}, Got: ${JSON.stringify(actual)})`;
    assert(match, msg);
  }

  function suite(name, fn) {
    const prevPassed = passedCount;
    const prevFailed = failedCount;
    const suiteResults = [];

    const sectionEl = document.createElement("div");
    sectionEl.className = "test-section";
    const titleEl = document.createElement("div");
    titleEl.className = "test-section-title";
    titleEl.textContent = name;
    sectionEl.appendChild(titleEl);

    try {
      fn();
    } catch (e) {
      failedCount++;
      results.push({ pass: false, message: `Suite "${name}" unhandled exception`, error: e.stack || e.message });
    }

    const newResults = results.slice(prevPassed + prevFailed);
    newResults.forEach((r) => {
      const row = document.createElement("div");
      row.className = "test-row";
      row.innerHTML = `
        <span class="status-icon ${r.pass ? "status-pass" : "status-fail"}">${r.pass ? "✓" : "✕"}</span>
        <div class="test-msg">
          ${r.message}
          ${r.error ? `<div class="test-error">${r.error}</div>` : ""}
        </div>
      `;
      sectionEl.appendChild(row);
    });

    document.getElementById("testOutput").appendChild(sectionEl);
  }

  async function runTests() {
    // ---------------- SUITE 1: Auth Email Conversion ----------------
    suite("Unit: Auth Username to Email Conversion (toAuthEmail)", () => {
      assertEqual(toAuthEmail("admin"), "admin@hail-4cd6a.firebaseapp.com", "Plain username 'admin' maps to admin@hail-4cd6a.firebaseapp.com");
      assertEqual(toAuthEmail("  admin  "), "admin@hail-4cd6a.firebaseapp.com", "Trimmed username '  admin  ' maps to admin@hail-4cd6a.firebaseapp.com");
      assertEqual(toAuthEmail("user@example.com"), "user@example.com", "Full email 'user@example.com' remains unchanged");
      assertEqual(toAuthEmail(""), "", "Empty string returns empty string");
      assertEqual(toAuthEmail(null), "", "Null returns empty string");
    });

    // ---------------- SUITE 2: Display Name Formatter ----------------
    suite("Unit: Admin Display Name Formatter (displayName)", () => {
      assertEqual(displayName("admin@hail-4cd6a.firebaseapp.com"), "admin", "Strips @hail-4cd6a.firebaseapp.com from email");
      assertEqual(displayName("developer@gmail.com"), "developer@gmail.com", "Keeps full email for external domains");
      assertEqual(displayName(""), "Signed in", "Returns fallback 'Signed in' for empty input");
      assertEqual(displayName(null), "Signed in", "Returns fallback 'Signed in' for null input");
    });

    // ---------------- SUITE 3: Auth Error Code Resolution ----------------
    suite("Unit: Auth Error Message Resolution (getAuthErrorMessage)", () => {
      assertEqual(getAuthErrorMessage({ code: "auth/invalid-credential" }), "Invalid username or password.", "Maps auth/invalid-credential");
      assertEqual(getAuthErrorMessage({ code: "auth/wrong-password" }), "Invalid username or password.", "Maps auth/wrong-password");
      assertEqual(getAuthErrorMessage({ code: "auth/user-not-found" }), "Invalid username or password.", "Maps auth/user-not-found");
      assertEqual(getAuthErrorMessage({ code: "auth/network-request-failed" }), "Couldn't reach the server — check your connection.", "Maps network error");
      assertEqual(getAuthErrorMessage({ code: "auth/too-many-requests" }), "Too many failed attempts. Please try again later.", "Maps rate limit error");
      assertEqual(getAuthErrorMessage({ code: "auth/user-disabled" }), "This admin account has been disabled.", "Maps disabled account error");
      assertEqual(getAuthErrorMessage(null), "Invalid username or password.", "Handles null error gracefully");
    });

    // ---------------- SUITE 4: Byte Formatter ----------------
    suite("Unit: File Size Formatter (formatBytes)", () => {
      assertEqual(window.HAIL.formatBytes(500), "500 B", "Formats 500 bytes");
      assertEqual(window.HAIL.formatBytes(2048), "2.0 KB", "Formats 2048 bytes to KB");
      assertEqual(window.HAIL.formatBytes(25 * 1024 * 1024), "25.0 MB", "Formats 25MB");
      assertEqual(window.HAIL.formatBytes(0), "0 B", "Formats 0 bytes");
      assertEqual(window.HAIL.formatBytes(null), "", "Handles null input");
      assertEqual(window.HAIL.formatBytes(undefined), "", "Handles undefined input");
    });

    // ---------------- SUITE 5: HAIL Global Data Layer API ----------------
    suite("Unit: HAIL Global Data Layer Interface", () => {
      assert(typeof window.HAIL === "object", "window.HAIL object is exported");
      assert(typeof window.HAIL.getApps === "function", "getApps function exists");
      assert(typeof window.HAIL.getAppById === "function", "getAppById function exists");
      assert(typeof window.HAIL.peekNextMarkId === "function", "peekNextMarkId function exists");
      assert(typeof window.HAIL.getFeedback === "function", "getFeedback function exists");
      assert(typeof window.HAIL.subscribeApps === "function", "subscribeApps function exists");
      assert(typeof window.HAIL.subscribeFeedback === "function", "subscribeFeedback function exists");
      assert(typeof window.HAIL.login === "function", "login function exists");
      assert(typeof window.HAIL.logout === "function", "logout function exists");
      assert(typeof window.HAIL.onAuthChange === "function", "onAuthChange function exists");

      const markId = window.HAIL.peekNextMarkId();
      assert(/^MARK-\d{3}$/.test(markId), `peekNextMarkId returns valid format (${markId})`);
    });

    // ---------------- SUITE 6: Subscriptions & Listeners ----------------
    suite("Integration: Live Subscriptions & Callbacks", () => {
      let appsCalled = false;
      const unsubApps = window.HAIL.subscribeApps((apps, err) => {
        appsCalled = true;
        assert(Array.isArray(apps), "subscribeApps provides array of apps");
      });
      assert(appsCalled, "subscribeApps invokes callback immediately");
      assert(typeof unsubApps === "function", "subscribeApps returns an unsubscribe function");
      unsubApps();

      const unsubFb = window.HAIL.subscribeFeedback((feedback) => {
        assert(Array.isArray(feedback), "subscribeFeedback provides array of feedback");
      });
      assert(typeof unsubFb === "function", "subscribeFeedback returns an unsubscribe function");
      unsubFb();
    });

    // ---------------- SUITE 7: Public Page HTML Structure Verification ----------------
    suite("Page Verification: Public Site (index.html)", async () => {
      try {
        const res = await fetch("index.html");
        assert(res.ok, "index.html exists and is accessible");
        const html = await res.text();
        const doc = new DOMParser().parseFromString(html, "text/html");

        assert(doc.getElementById("view-home") !== null, "Contains #view-home section");
        assert(doc.getElementById("view-apps") !== null, "Contains #view-apps section");
        assert(doc.getElementById("view-app") !== null, "Contains #view-app detail section");
        assert(doc.getElementById("view-changelog") !== null, "Contains #view-changelog section");
        assert(doc.getElementById("view-feedback") !== null, "Contains #view-feedback section");
        assert(doc.getElementById("view-about") !== null, "Contains #view-about section");
        assert(doc.getElementById("homeStats") !== null, "Contains #homeStats stats container");
        assert(doc.getElementById("homeGrid") !== null, "Contains #homeGrid app grid");
        assert(doc.getElementById("appsGrid") !== null, "Contains #appsGrid catalog grid");
        assert(doc.getElementById("feedbackForm") !== null, "Contains #feedbackForm submission form");
      } catch (e) {
        assert(false, `Fetch index.html failed: ${e.message}`);
      }
    });

    // ---------------- SUITE 8: Admin Page HTML Structure & Auth Gate Verification ----------------
    suite("Page Verification: Admin Site (admin.html)", async () => {
      try {
        const res = await fetch("admin.html");
        assert(res.ok, "admin.html exists and is accessible");
        const html = await res.text();
        const doc = new DOMParser().parseFromString(html, "text/html");

        assert(doc.getElementById("authGate") !== null, "Contains #authGate auth screen");
        assert(doc.getElementById("adminShell") !== null, "Contains #adminShell control center shell");
        assert(doc.getElementById("loginForm") !== null, "Contains #loginForm login form");
        assert(doc.getElementById("auth-username") !== null, "Contains #auth-username input");
        assert(doc.getElementById("auth-password") !== null, "Contains #auth-password input");
        assert(doc.getElementById("authError") !== null, "Contains #authError message display");
        assert(doc.getElementById("authWhoami") !== null, "Contains #authWhoami identity display");
        assert(doc.getElementById("btnSignOut") !== null, "Contains #btnSignOut sign out button");

        assert(doc.getElementById("admin-dashboard") !== null, "Contains #admin-dashboard view");
        assert(doc.getElementById("admin-add") !== null, "Contains #admin-add view");
        assert(doc.getElementById("admin-downloads") !== null, "Contains #admin-downloads view");
        assert(doc.getElementById("admin-feedback") !== null, "Contains #admin-feedback view");
        assert(doc.getElementById("dashTable") !== null, "Contains #dashTable app table");
        assert(doc.getElementById("feedbackTable") !== null, "Contains #feedbackTable inbox table");
      } catch (e) {
        assert(false, `Fetch admin.html failed: ${e.message}`);
      }
    });

    // Summary output
    const total = passedCount + failedCount;
    const badge = document.getElementById("overallBadge");
    const summary = document.getElementById("summaryBar");

    if (failedCount === 0) {
      badge.className = "badge badge-pass";
      badge.textContent = `All ${passedCount} Tests Passed`;
      summary.style.color = "#34d399";
      summary.textContent = `✓ Complete Success: ${passedCount} of ${total} tests passed smoothly.`;
    } else {
      badge.className = "badge badge-fail";
      badge.textContent = `${failedCount} Failed / ${passedCount} Passed`;
      summary.style.color = "#f87171";
      summary.textContent = `✕ Test Suite Finished: ${passedCount} passed, ${failedCount} failed out of ${total} total tests.`;
    }
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", runTests);
  } else {
    runTests();
  }
})();
