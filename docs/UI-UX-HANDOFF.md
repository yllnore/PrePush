# PrePush — UI/UX Design Handoff (MVP)

- **Sumber Desain Figma:** [PrePush — UI/UX Design (MVP)](https://www.figma.com/design/RJqE8lgafWFSi9LKtaAsdD)
- **Arah Visual:** *Light Technical Workbench* (latar terang bersih untuk alur kerja cepat, blok kode gelap `#0F172A` agar kontras saat membaca konfigurasi & *patch*).
- **Stack Target:** Next.js (App Router) + TypeScript + Tailwind CSS + Zod.

---

## 1. Aset Siap Pakai (Sudah Diekspor)

| Aset | Path | Kegunaan |
|---|---|---|
| Logo Utama (**#01 Push Gate**) | `public/logo.svg` | *Navbar*, *header*, dan dokumentasi |
| Favicon | `public/icon.svg` | Salin ke `src/app/icon.svg` (otomatis dibaca Next.js App Router) |
| Open Graph Image | `public/og-image.svg` | Pratinjau saat link dibagikan (atau konversi ke `.png` 1200×630) |

---

## 2. Design Tokens → Tailwind Mapping

### Warna (*Color System* — WCAG AA Checked)

| Token Figma | Hex | Class Tailwind | Penggunaan |
|---|---|---|---|
| `bg/canvas` | `#F8FAFC` | `bg-slate-50` | Latar halaman utama |
| `bg/surface` | `#FFFFFF` | `bg-white` | Kartu, panel input, modal, *navbar* |
| `bg/subtle` | `#F1F5F9` | `bg-slate-100` | Tab bar tidak aktif, *tag* ID aturan |
| `bg/code` | `#0F172A` | `bg-slate-900` | Editor kode, *snippet* baris tersensor, *toast* |
| `border/default` | `#E2E8F0` | `border-slate-200` | Garis tepi kartu & pemisah |
| `border/input` | `#94A3B8` | `border-slate-400` | Garis tepi *input* & tombol sekunder (≥ 3:1) |
| `text/primary` | `#0F172A` | `text-slate-900` | Judul, teks utama |
| `text/secondary` | `#475569` | `text-slate-600` | Subjudul, deskripsi (7.58:1 AA) |
| `brand/primary` | `#1D4ED8` | `bg-blue-700` / `text-blue-700` | CTA utama (*Pindai Sekarang*), *focus ring* |
| `brand/primaryHover` | `#1E40AF` | `hover:bg-blue-800` | Hover CTA utama |
| `status/critical*` | `#DC2626` / `#FEF2F2` / `#991B1B` | `bg-red-50 border-red-200 text-red-800` | Status **Tahan Dulu** & temuan **Kritis** |
| `status/warning*` | `#D97706` / `#FFFBEB` / `#92400E` | `bg-amber-50 border-amber-200 text-amber-800` | Status **Perlu Cek** & temuan **Peringatan** |
| `status/safe*` | `#059669` / `#ECFDF5` / `#065F46` | `bg-emerald-50 border-emerald-200 text-emerald-800` | Status **Aman untuk Push** & **Privacy-First Masking** |

### Tipografi (`next/font/google`)
- **UI & Heading:** `Plus_Jakarta_Sans` (`400`, `500`, `600`, `700`)
- **Kode, Rule ID, Payload Tersensor:** `JetBrains_Mono` (`400`, `500`, `700`)

---

## 3. Daftar Layar di Figma

### `00 — Logo Exploration (12 Opsi)`
- 12 opsi vektor; **Opsi #01 (`Push Gate`)** resmi dikunci.

### `01 — Design System & Tokens`
- Palette warna, skala tipografi, 15 komponen (*Button*, *Preset*, *Badge*, *DecisionBanner*, *Brand/Logo*), **Section 4 (Micro-States & Accessibility)**, dan **OG Image (1200×630)**.

### `02 — Desktop Screens (1440px)`
1. **`01 Desktop — Workspace Awal & Preset 1-Klik`**: Tab *Tempel Teks* / *URL Repo GitHub*, 3 tombol preset 1-klik (`US-01`), editor gelap, alur hibrida 2 tahap, dan ringkasan 10 aturan (`SEC-01`–`CFG-05`).
2. **`02 Desktop — Hasil Kritis (Tahan Dulu) & Privacy Proof`**: Sorotan baris rawan di editor, banner **Tahan Dulu** + tombol *Salin Catatan PR*, blok bukti **Privacy-First Masking** (`US-04`), *checklist* 2×2, filter temuan, dan kartu temuan terprioritas (`US-06`).
3. **`03 Desktop — Mode Repo GitHub Publik & Hasil Aman`**: Input URL repo (*root* + 1 level subfolder maks 10 file, `US-03`), daftar file diperiksa, status **Aman untuk Push**, pengenalan *placeholder* aman, serta referensi banner **Mode Fallback (`US-08`)**.
4. **`04 Desktop — Modal Catatan PR (Markdown), Loading & Error States`**: Pratinjau Markdown PR (`US-07`), *loading* 2 tahap, dan 4 pesan galat spesifik.
5. **`05 Desktop — Hasil Perlu Cek (Dockerfile Rawan)`**: Status **Perlu Cek** (0 Kritis, 2 Peringatan `CFG-02` & `CFG-03`) lengkap dengan saran *patch*.

### `03 — Mobile Responsive (390px)`
1. **`01 Mobile — Input & Preset 1-Klik`**: Preset bertumpuk dengan tinggi target sentuh ≥ 44px.
2. **`02 Mobile — Hasil Tahan Dulu & Temuan`**: Banner keputusan, bukti sensor, filter, dan tombol *Salin Patch* selebar layar.

---

## 4. Aturan Interaksi & Aksesibilitas untuk Cecep (Frontend)
- **Focus Visible:** Wajib `focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-700 focus-visible:ring-offset-2` pada semua tombol, tab, dan input.
- **Feedback Tanpa Warna Saja:** Setiap status (`KRITIS`, `PERINGATAN`, `LOLOS`, `INFO`) wajib menampilkan teks label + titik/ikon indikator.
- **Toast Clipboard:** Saat tombol *Salin Patch* atau *Salin Catatan PR* diklik, tampilkan toast gelap (`bg-slate-900 text-white`) selama ~2,5 detik dan ubah label tombol sementara menjadi `✓ Tersalin`.
- **XSS Guard:** Render seluruh penjelasan AI dan *patch* sebagai plain text / React JSX node (dilarang menggunakan `dangerouslySetInnerHTML`).
