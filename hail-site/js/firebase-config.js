/* ============================================================
   HAIL — Firebase configuration
   Fill in the values below from your own Firebase project:
   Firebase console → Project settings → General → "Your apps" →
   Web app → SDK setup and configuration → Config.

   This file is loaded by the browser, so these values are public
   by design (this is how every Firebase web app works) — access
   control is enforced by Firestore/Storage Security Rules, not by
   hiding this config. See README.md for the rules to set up.
   ============================================================ */

import { initializeApp } from "https://www.gstatic.com/firebasejs/10.13.0/firebase-app.js";
import { getFirestore } from "https://www.gstatic.com/firebasejs/10.13.0/firebase-firestore.js";
import { getAuth, setPersistence, browserLocalPersistence } from "https://www.gstatic.com/firebasejs/10.13.0/firebase-auth.js";
import { getStorage } from "https://www.gstatic.com/firebasejs/10.13.0/firebase-storage.js";

const firebaseConfig = {
  apiKey: "AIzaSyCu-lAO_q58-wJKpE7vA9nfGAnQMWPBLOk",
  authDomain: "hail-4cd6a.firebaseapp.com",
  projectId: "hail-4cd6a",
  storageBucket: "hail-4cd6a.firebasestorage.app",
  messagingSenderId: "673917960229",
  appId: "1:673917960229:web:1263677ac8cd5d7cd37fcc"
};

export const app = initializeApp(firebaseConfig);
export const db = getFirestore(app);
export const auth = getAuth(app);
export const storage = getStorage(app);

// Explicit local persistence: signing in on admin.html survives a page refresh
// or browser restart (until the admin explicitly signs out).
setPersistence(auth, browserLocalPersistence).catch((err) =>
  console.error("HAIL: could not set auth persistence", err)
);
