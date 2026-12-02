# Alnas Stand — Media Sharing Platform

A cross-platform media sharing platform built with React, Vite, Tailwind CSS, and Firebase (Firestore & Authentication), featuring YouTube / Shorts / Cloud Video / Device-Linked media, sponsored ad card sliders, collapsible Interact & Response dialogs with printable certificates, ranked opinions and channels, user profiles with avatars, and monthly platform fee billing via Alirada Pay (`GPW-ND0D-6126` & `GPW-E9TP-5834`).

## Publishing Directly from GitHub (GitHub Pages)

1. **Create a public GitHub repository** (for example `Alnas-Stand`) and push this codebase to the `main` branch (`firebase-applet-config.json` and `.env*` are automatically excluded by `.gitignore`).
2. **Add GitHub Repository Secrets** under **Settings → Secrets and variables → Actions → New repository secret**:
   - `VITE_FIREBASE_API_KEY`
   - `VITE_FIREBASE_AUTH_DOMAIN`
   - `VITE_FIREBASE_PROJECT_ID`
   - `VITE_FIREBASE_STORAGE_BUCKET`
   - `VITE_FIREBASE_MESSAGING_SENDER_ID`
   - `VITE_FIREBASE_APP_ID`
   - `VITE_FIREBASE_DATABASE_ID`
   - `VITE_ADMIN_EMAIL` *(optional)*
3. **Enable GitHub Pages** under **Settings → Pages → Build and deployment → Source** and select **GitHub Actions**.
4. **Authorize your domain in Firebase Console**: go to **Authentication → Settings → Authorized domains** and add `amrelyon.github.io` (and your custom domain such as `alnas.org` if applicable).
   - If you connect a custom root domain (`alnas.org`), add a GitHub **Repository Variable** (`Settings → Secrets and variables → Actions → Variables`) named `VITE_BASE_PATH` with value `/`.

## Local Development

```bash
npm install
cp .env.example .env
npm run dev
```
