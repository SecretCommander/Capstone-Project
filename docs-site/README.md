# Situs dokumentasi KriyaTrack API

Situs statis (tanpa framework) yang menampilkan `docs/API.md`, `docs/FRONTEND_INTEGRATION.md`, dan `docs/DEPLOY_RAILWAY.md`.

## Deploy di Vercel
1. **Add New Project** → pilih repo ini.
2. **Root Directory**: `docs-site`. Framework Preset: *Other*. Build/Output sudah diatur oleh `vercel.json`.
3. Setiap push ke `main` memperbarui situs.

## Sumber dokumen
Sumber utama tetap `docs/*.md`. Saat build, `sync.mjs` menyalinnya ke `content/`. Salinan di `content/` ikut di-commit sebagai cadangan; perbarui manual dengan:
```
node docs-site/sync.mjs
```
## Lokal
```
npx serve docs-site      # atau: python -m http.server -d docs-site 8080
```
