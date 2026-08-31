# HAIL — Hari Advanced Innovation Labs

A static (HTML/CSS/vanilla JS) two-site bundle, now backed by **Firebase**
instead of localStorage — so admin edits show up on every device
instantly, with no manual export/import/git-push step.

- **`index.html`** — the public catalog: Home, Apps, App Details,
  Changelog, Feedback, About.
- **`admin.html`** — "HAIL Control Center": sign in, then Dashboard, Add
  App, Edit App, Manage Downloads, Feedback Inbox.

No backend server, no build step, no React/Vue/Node — plain JS, using the
Firebase Web SDK loaded straight from Google's CDN as ES modules. Deploys
to Vercel as static files.

## How the pieces fit together

```
index.html / admin.html  →  Firestore (apps, feedback, meta/counter)
                          →  Firebase Auth (admin sign-in only)
                          →  Firebase Storage (screenshots)
Download button           →  GitHub Release asset (the actual APK/EXE)
```

Firestore never stores the app binary — only the `downloadUrl`, which
should point at a GitHub Release asset. Firebase Storage holds the
screenshot *images* (Firestore documents cap out around 1MB, so images
live in Storage and only their URLs are saved on the app document).

## One-time Firebase project setup

1. Go to the [Firebase console](https://console.firebase.google.com) →
   **Add project** (Google Analytics is optional, skip it if you like).
2. **Add a Web app** to the project (the `</>` icon on the project
   overview page). Firebase shows you a `firebaseConfig` object — copy
   its values into `js/firebase-config.js` in this project, replacing
   the `YOUR_...` placeholders. This config is meant to be public
   (it's shipped to every visitor's browser); it does not grant access
   by itself — the Security Rules below do that.
3. **Enable Firestore**: Build → Firestore Database → Create database
   → start in production mode → pick a region.
4. **Enable Storage**: Build → Storage → Get started → production mode.
5. **Enable Authentication**: Build → Authentication → Get started →
   enable the **Email/Password** sign-in provider.
6. **Create your admin account**: Authentication → Users → Add user →
   enter the email/password you'll sign in with on `admin.html`. There's
   no self-signup — you create this once, yourself, in the console.
7. **Apply the security rules**:
   - Firestore Database → Rules tab → paste the contents of
     `firestore.rules` (in this project) → Publish.
   - Storage → Rules tab → paste the contents of `storage.rules` →
     Publish.

That's it — no Firestore documents need to be manually created. The
`meta/counter` document is created automatically the first time you add
an app (it starts the count at `MARK-001`).

## Adding a real app

In `admin.html` (sign in first), **Add New App** asks for:

- **GitHub repo link** — shown as "View source" on the app's page.
- **Download link** — point this at a **GitHub Release asset**, e.g.
  `https://github.com/<you>/<repo>/releases/download/v1.0.0/app-release.apk`.
  Upload your APK/EXE/ZIP as a release asset in GitHub first (Releases →
  Draft a new release → attach binary), then paste that asset's link here.
- **File size** — the admin tries to auto-detect it from the download
  link via a HEAD request. Most GitHub release links block this from
  the browser (CORS), so a small manual field appears if detection fails.
- **Screenshots** — pick image files from your computer; they're resized
  client-side and uploaded to Firebase Storage automatically. No separate
  image hosting needed.

Saving writes straight to Firestore — every open tab (yours, your phone,
anyone visiting the site) updates live, no redeploy required. You only
need to push a new commit to Vercel when you change the site's *code*
(HTML/CSS/JS), never for adding/editing/deleting an app.

## Deploying to Vercel

1. Push this folder to a GitHub repository.
2. [vercel.com](https://vercel.com) → **Add New Project** → import the
   repo.
3. Framework preset: **Other** — no build command or output directory
   needed, it's static files.
4. Deploy. `admin.html` isn't linked from the public site, but the URL
   still works for anyone who has it — the Firebase Auth sign-in gate is
   what actually protects it, not obscurity.

## File map

```
index.html            Public site (all sections, hash-routed)
admin.html             Admin control center (auth gate + hash-routed)
css/style.css          Shared design system
css/admin.css          Admin-only layout (sidebar, tables, forms, auth gate)
js/firebase-config.js  Your Firebase project config — fill this in
js/data.js             Data layer: Firestore reads/writes, live caches, auth
js/main.js             Public site rendering + routing
js/admin.js            Admin rendering, forms, screenshot upload, auth
firestore.rules        Paste into Firebase console → Firestore → Rules
storage.rules          Paste into Firebase console → Storage → Rules
```

## Notes & limits

- **MARK-IDs never get reused.** Deleting `MARK-004` retires it forever —
  the next app becomes `MARK-005`, tracked by an atomic Firestore
  transaction so it stays correct even if you're adding apps from two
  devices at once.
- **Feedback privacy**: anyone can submit feedback/an idea, but only the
  signed-in admin can read the inbox — the rules enforce that, not just
  the UI.
- **If Firestore is unreachable** (offline, misconfigured rules, etc.),
  the public site shows a "couldn't reach the server" message in place
  of the catalog instead of a blank or broken page.
