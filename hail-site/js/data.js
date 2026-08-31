/* ============================================================
   HAIL DATA LAYER — Firestore edition
   Single source of truth for both the public site and the admin
   control center, now synced live across every device via
   Firestore. Reads (getApps/getAppById/peekNextMarkId/getFeedback)
   stay synchronous by reading from an in-memory cache that a
   real-time listener keeps fresh — so main.js/admin.js barely
   had to change. Writes (addApp/updateApp/deleteApp/addFeedback/
   etc.) are async and return Promises.
   ============================================================ */

import { db, auth, storage } from "./firebase-config.js";
import {
  collection,
  doc,
  setDoc,
  updateDoc,
  deleteDoc,
  addDoc,
  query,
  where,
  onSnapshot,
  runTransaction,
  serverTimestamp
} from "https://www.gstatic.com/firebasejs/10.13.0/firebase-firestore.js";
import {
  onAuthStateChanged,
  signInWithEmailAndPassword,
  signOut
} from "https://www.gstatic.com/firebasejs/10.13.0/firebase-auth.js";
import {
  ref as storageRef,
  uploadBytes,
  getDownloadURL
} from "https://www.gstatic.com/firebasejs/10.13.0/firebase-storage.js";

(function (global) {
  // ---------------- Live caches, kept fresh by Firestore listeners ----------------
  let appsCache = [];
  let appsLoaded = false;
  let appsError = null;
  const appsListeners = [];

  let feedbackCache = [];
  let feedbackLoaded = false;
  const feedbackListeners = [];

  let nextMarkCache = 1;

  function formatMarkId(n) {
    return "MARK-" + String(n).padStart(3, "0");
  }

  function notifyApps() {
    appsListeners.forEach((cb) => cb(appsCache, appsError));
  }

  function notifyFeedback() {
    feedbackListeners.forEach((cb) => cb(feedbackCache));
  }

  // apps collection — live. Query shape depends on auth: signed-out visitors can only
  // ever query published apps (matching Firestore rules); the signed-in admin gets
  // every app, drafts included. Re-established whenever sign-in state changes.
  let unsubscribeAppsSnapshot = null;

  function startAppsListener(authenticated) {
    if (unsubscribeAppsSnapshot) unsubscribeAppsSnapshot();
    appsLoaded = false;
    const col = collection(db, "apps");
    const q = authenticated ? query(col) : query(col, where("status", "==", "published"));
    unsubscribeAppsSnapshot = onSnapshot(
      q,
      (snap) => {
        appsCache = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
        appsLoaded = true;
        appsError = null;
        notifyApps();
      },
      (err) => {
        console.error("HAIL: apps listener error", err);
        appsError = err;
        notifyApps();
      }
    );
  }

  startAppsListener(false); // safe default for the public site

  // feedback collection — only the admin reads this (public users may only create an
  // entry), so the listener is started lazily, the first time subscribeFeedback() is
  // called from an authenticated admin session.
  let feedbackListenerStarted = false;
  let unsubscribeFeedbackSnapshot = null;

  function stopFeedbackListener() {
    if (unsubscribeFeedbackSnapshot) {
      unsubscribeFeedbackSnapshot();
      unsubscribeFeedbackSnapshot = null;
    }
    feedbackListenerStarted = false;
    feedbackLoaded = false;
    feedbackCache = [];
    notifyFeedback();
  }

  onAuthStateChanged(auth, (user) => {
    startAppsListener(!!user); // admin gets the full catalog once signed in
    if (!user) {
      stopFeedbackListener();
    }
  });

  // MARK-ID counter — live (so "Next MARK-ID" previews stay accurate across devices)
  onSnapshot(doc(db, "meta", "counter"), (snap) => {
    nextMarkCache = snap.exists() && snap.data().nextMark ? snap.data().nextMark : 1;
  });

  function ensureFeedbackListener() {
    if (feedbackListenerStarted || !auth.currentUser) return;
    feedbackListenerStarted = true;
    unsubscribeFeedbackSnapshot = onSnapshot(
      collection(db, "feedback"),
      (snap) => {
        feedbackCache = snap.docs
          .map((d) => ({ id: d.id, ...d.data() }))
          .sort((a, b) => (a.date < b.date ? 1 : -1));
        feedbackLoaded = true;
        notifyFeedback();
      },
      (err) => console.error("HAIL: feedback listener error", err)
    );
  }

  function subscribeApps(callback) {
    appsListeners.push(callback);
    if (appsLoaded || appsError) callback(appsCache, appsError);
    return () => {
      const i = appsListeners.indexOf(callback);
      if (i > -1) appsListeners.splice(i, 1);
    };
  }

  function subscribeFeedback(callback) {
    ensureFeedbackListener();
    feedbackListeners.push(callback);
    if (feedbackLoaded) callback(feedbackCache);
    return () => {
      const i = feedbackListeners.indexOf(callback);
      if (i > -1) feedbackListeners.splice(i, 1);
    };
  }

  function isReady() {
    return appsLoaded;
  }

  function getError() {
    return appsError;
  }

  // ---------------- Reads (synchronous, from cache) ----------------
  function getApps({ includeDrafts = false } = {}) {
    const list = appsCache.slice().sort((a, b) => (a.id || "").localeCompare(b.id || ""));
    return includeDrafts ? list : list.filter((a) => a.status === "published");
  }

  function getAppById(id) {
    return appsCache.find((a) => a.id === id) || null;
  }

  function peekNextMarkId() {
    return formatMarkId(nextMarkCache);
  }

  function getFeedback() {
    return feedbackCache.slice();
  }

  // ---------------- Writes (async — return Promises) ----------------
  async function takeNextMarkId() {
    const counterRef = doc(db, "meta", "counter");
    return runTransaction(db, async (tx) => {
      const snap = await tx.get(counterRef);
      const current = snap.exists() && snap.data().nextMark ? snap.data().nextMark : 1;
      tx.set(counterRef, { nextMark: current + 1 }, { merge: true });
      return formatMarkId(current);
    });
  }

  async function addApp(appData) {
    const id = await takeNextMarkId();
    const app = Object.assign({}, appData, {
      status: appData.status || "draft",
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp()
    });
    await setDoc(doc(db, "apps", id), app);
    return Object.assign({ id }, app);
  }

  async function updateApp(id, patch) {
    await updateDoc(doc(db, "apps", id), Object.assign({}, patch, { updatedAt: serverTimestamp() }));
    return getAppById(id);
  }

  async function deleteApp(id) {
    await deleteDoc(doc(db, "apps", id));
    // The MARK-ID counter is never rewound — the ID is retired for good.
  }

  async function setStatus(id, status) {
    return updateApp(id, { status });
  }

  async function addFeedback({ name, type, message }) {
    const entry = { name, type, message, date: new Date().toISOString(), read: false };
    const ref = await addDoc(collection(db, "feedback"), entry);
    return Object.assign({ id: ref.id }, entry);
  }

  async function markFeedbackRead(id) {
    await updateDoc(doc(db, "feedback", id), { read: true });
  }

  async function deleteFeedback(id) {
    await deleteDoc(doc(db, "feedback", id));
  }

  // Screenshots go to Firebase Storage (Firestore documents cap out around 1MB,
  // so images are uploaded as files and only their URLs are stored on the app doc).
  async function uploadScreenshot(blob, filename) {
    const path = "screenshots/" + Date.now() + "-" + Math.random().toString(36).slice(2) + "-" + filename;
    const ref = storageRef(storage, path);
    await uploadBytes(ref, blob, { contentType: blob.type || "image/jpeg" });
    return getDownloadURL(ref);
  }

  function formatBytes(bytes) {
    if (!bytes || isNaN(bytes)) return "";
    const units = ["B", "KB", "MB", "GB"];
    let n = Number(bytes);
    let i = 0;
    while (n >= 1024 && i < units.length - 1) {
      n /= 1024;
      i++;
    }
    return (i === 0 ? n : n.toFixed(1)) + " " + units[i];
  }

  // ---------------- Auth ----------------
  function onAuthChange(callback) {
    return onAuthStateChanged(auth, callback);
  }

  function login(email, password) {
    return signInWithEmailAndPassword(auth, email, password);
  }

  function logout() {
    return signOut(auth);
  }

  global.HAIL = {
    // reads
    getApps,
    getAppById,
    peekNextMarkId,
    getFeedback,
    isReady,
    getError,
    // live subscriptions
    subscribeApps,
    subscribeFeedback,
    // writes
    addApp,
    updateApp,
    deleteApp,
    setStatus,
    addFeedback,
    markFeedbackRead,
    deleteFeedback,
    uploadScreenshot,
    formatBytes,
    // auth
    onAuthChange,
    login,
    logout
  };
})(window);
