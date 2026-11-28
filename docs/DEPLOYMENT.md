# Panduan Deployment PrePush (Vercel)

## 1. Prasyarat
- Akun **Vercel** (paket Hobby sudah cukup untuk MVP stateless).
- Kunci **Google Gemini API** (`GEMINI_API_KEY`).
- Opsional: **GitHub Personal Access Token** (`GITHUB_TOKEN`, scope read-only public) untuk menaikkan kuota API GitHub dari 60 ke 5.000 permintaan/jam.

## 2. Environment Variables di Vercel
Setel variabel berikut di **Project Settings -> Environment Variables** (Production & Preview):

| Variabel | Wajib | Nilai Default / Contoh | Keterangan |
| --- | --- | --- | --- |
| `GEMINI_API_KEY` | Disarankan | *(dari Google AI Studio)* | Tanpa ini, PrePush tetap berjalan di mode fallback aturan lokal. |
| `GEMINI_MODEL` | Tidak | `gemini-flash-lite-latest` | Model Flash yang dipakai untuk pengayaan penjelasan & patch. |
| `GEMINI_TIMEOUT_MS` | Tidak | `8000` | Batas waktu panggilan AI (ms). |
| `GITHUB_TOKEN` | Tidak | *(read-only PAT)* | Menghindari batas 60 req/jam GitHub tanpa login. |
| `SCAN_RATE_LIMIT_MAX` | Tidak | `10` | Batas scan per IP per jendela waktu. |
| `GITHUB_SCAN_RATE_LIMIT_MAX` | Tidak | `4` | Batas scan repo GitHub per IP per jendela waktu. |
| `SCAN_RATE_LIMIT_WINDOW_SEC` | Tidak | `60` | Durasi jendela rate limit (detik). |

> Catatan: Jangan pernah menaruh `.env.local` ke Git. File tersebut sudah masuk `.gitignore`.

## 3. Deploy via CLI (`pnpm dlx vercel`)
1. Masuk ke folder proyek `D:\Project\Project Coding\PrePush`.
2. Login ke Vercel: `pnpm dlx vercel login`
3. Tautkan & deploy preview: `pnpm dlx vercel`
4. Tambahkan env var produksi: `pnpm dlx vercel env add GEMINI_API_KEY production`
5. Deploy ke produksi: `pnpm dlx vercel --prod`

## 4. Verifikasi Pasca-Deploy
1. Cek healthcheck: `GET https://<domain-vercel>/api/health` -> pastikan `status: "ok"` dan `aiConfigured: true`.
2. Cek header keamanan HTTP (`Content-Security-Policy`, `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`).
3. Uji scan teks dan URL repo GitHub publik di antarmuka web.
