# TripLedger India — Offline-First iPhone Trip Expense Tracker

A simple, professional, iPhone-native-style Progressive Web App (PWA) for tracking road trips, family vacations, temple visits, and general travel expenses — localized for India (₹ INR, UPI, FASTag, Indian road-trip categories).

## Stack
- **React 18 + TypeScript + Vite 5**
- **Zero backend, zero password/encryption friction** — instant local device storage (`localStorage`) with JSON Backup/Restore
- **Offline-first PWA** (`manifest.json` + `sw.js`)
- **Automated GitHub Pages Deployment** (`github/workflows/deploy.yml` -> rename to `.github/workflows/deploy.yml` on GitHub)

## Note on Visible Folders (iPhone Friendly)
All folders in this ZIP are normal, visible folders (no hidden dot-folders) so you can see every file in the iPhone Files app:
- `github/workflows/deploy.yml` (rename `github` to `.github` on GitHub so GitHub Actions detects it)
- `gitignore.txt` (optional; rename to `.gitignore` if using local Git)

## Quick GitHub Pages Setup
1. Upload all folders and files to your GitHub repository (`main` branch).
2. On GitHub, open `github/workflows/deploy.yml`, click the **Edit (pencil)** icon, rename the path to `.github/workflows/deploy.yml`, and commit.
3. Go to **Settings -> Pages -> Build and deployment -> Source** and select **GitHub Actions**.
4. Wait ~1 minute for the **Actions** tab to turn green, then open the live URL in **iPhone Safari** and tap **Share -> Add to Home Screen**.
