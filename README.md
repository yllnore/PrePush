<p align="center">
  <img src="public/og-image.svg" alt="PrePush — Repo & Config Security Guard" width="720" />
</p>

<h1 align="center">PrePush</h1>

<p align="center">
  <strong>Check secrets &amp; misconfigurations before <code>git push</code> — stateless, privacy-first, no login required.</strong>
</p>

<p align="center">
  <a href="https://prepush.vercel.app/"><img src="https://img.shields.io/badge/Live%20Demo-prepush.vercel.app-1D4ED8?style=flat-square" alt="Live Demo" /></a>
  <a href="https://github.com/yllnore/PrePush/actions/workflows/ci.yml"><img src="https://github.com/yllnore/PrePush/actions/workflows/ci.yml/badge.svg" alt="CI Status" /></a>
  <img src="https://img.shields.io/badge/Rules-15%20Core%20Checks-10B981?style=flat-square" alt="15 Core Rules" />
  <img src="https://img.shields.io/badge/Next.js-15%20App%20Router-0F172A?style=flat-square" alt="Next.js 15" />
</p>

---

## Why PrePush?

Accidental leaks of `.env` keys, hardcoded database passwords, `USER root` in Dockerfiles, or overly permissive GitHub Actions happen in seconds—usually right before a deadline push.

**PrePush** gives developers a fast, zero-friction **Pre-Push Security Gate** without creating an account or storing your code:

1. **Privacy-First Masking:** Your raw secrets never leave the local Rule Engine intact. Matched credentials are masked to `***REDACTED***` *before* any snippet is sent to Google Gemini for plain-language explanations and copy-ready fixes.
2. **Stateless by Design:** No login, no database, no scan history stored on disk.
3. **Actionable Output:** Clear **Siap Push?** verdict (`Aman untuk Push`, `Perlu Cek`, `Tahan Dulu`), a 2×2 readiness checklist, prioritized findings, and **1-click Copy as PR Note (Markdown)**.

---

## Features

- **3 Scan Modes:**
  - **Tempel Teks (Paste Config):** Scan `.env`, `Dockerfile`, `.gitignore`, `docker-compose.yml`, GitHub Actions workflows, Terraform, or CORS configs (up to 100 KB / 2,000 lines).
  - **Upload / Seret File (Multi-File Drag & Drop):** Scan 1–10 config files at once with per-file status badges (`KRITIS`, `CEK`, `LOLOS`).
  - **URL GitHub Publik:** Scan a public GitHub repository (root + common subfolders like `apps/`, `packages/`, `frontend/`, `backend/`, `infra/`, `k8s/`, up to 10 config files).
- **1-Click Safe Generators:**
  - **Buat `.env.example`:** Converts your `.env` into a safe template (`YOUR_<KEY>`) while redacting any secrets—even in commented lines.
  - **Saran `.gitignore`:** Suggests missing security entries (`.env.*`, `!.env.example`, `*.pem`, `*.key`) without duplicating existing rules.
- **GitHub Actions PR Bot:** Automated stateless PR comment check via reusable `action.yml` (`uses: yllnore/PrePush@main`) or `.github/workflows/prepush-pr-bot.yml`.

---

## Use as a Reusable GitHub Action (PR Bot)

Add `.github/workflows/prepush.yml` to any repository to scan changed `.env`, `Dockerfile`, `docker-compose`, `package.json`, and workflow files on every pull request (100% stateless, no external AI call):

```yaml
name: PrePush PR Bot

on:
  pull_request:
    types: [opened, synchronize, reopened]

permissions:
  contents: read
  pull-requests: write

jobs:
  prepush-scan:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
        with:
          persist-credentials: false

      - uses: yllnore/PrePush@main
        with:
          github-token: ${{ secrets.GITHUB_TOKEN }}
          fail-on-critical: "false"
```

---

## 15 Core Security & Config Rules

| ID | Category | What It Catches |
|---|---|---|
| `SEC-01` | Secrets | AI API keys (OpenAI, Anthropic, Gemini) |
| `SEC-02` | Secrets | AWS Access Key ID & Secret Access Key |
| `SEC-03` | Secrets | Supabase `service_role` & PEM private keys |
| `SEC-04` | Secrets | GitHub PAT & Stripe Live keys |
| `SEC-05` | Secrets | Hardcoded database connection passwords |
| `CFG-01` | Hygiene | `.env` file not ignored in `.gitignore` |
| `CFG-02` | Container | Dockerfile running as `USER root` |
| `CFG-03` | Container | Unpinned `:latest` Docker base image |
| `CFG-04` | Web Security | Overly permissive `CORS` wildcard (`*`) |
| `CFG-05` | Config | `DEBUG` mode enabled or DB port exposed to `0.0.0.0` |
| `CFG-06` | CI/CD | GitHub Actions `permissions: write-all` or unsafe `pull_request_target` |
| `CFG-07` | CI/CD | Script injection in GitHub Actions `run:` blocks |
| `CFG-08` | Container | Privileged container or host network/PID/IPC exposure |
| `CFG-09` | IaC | Terraform / firewall ingress open to `0.0.0.0/0` on sensitive ports |
| `CFG-10` | Web Security | `CORS` wildcard (`*`) combined with `credentials: true` |

---

## Quick Start (Local Development)

### Prerequisites
- Node.js 22+
- `pnpm` 10+

### Setup

```bash
git clone https://github.com/yllnore/PrePush.git
cd PrePush
pnpm install
```

Create `.env.local` (never commit this file):

```env
GEMINI_API_KEY=your_gemini_api_key
# Optional: override default model (gemini-flash-lite-latest)
GEMINI_MODEL=gemini-flash-lite-latest
# Optional: read-only GitHub PAT to increase public repo scan rate limit
GITHUB_TOKEN=your_readonly_github_token
```

Run the development server:

```bash
pnpm run dev
```

Open [http://localhost:3000](http://localhost:3000).

### Verification Scripts

```bash
pnpm run typecheck     # TypeScript check
pnpm run lint          # ESLint check
pnpm run test          # Unit & integration tests
pnpm run eval:corpus   # Rule Engine corpus evaluation (recall, FP rate, zero-leak)
pnpm run build         # Production build
```

---

## Tech Stack

- **Framework:** Next.js 15 (App Router), React 19, TypeScript
- **Styling:** Tailwind CSS v4
- **Validation:** Zod
- **AI Enrichment:** Google Gemini Flash API with Structured Output & graceful fallback
- **Deployment:** Vercel (stateless serverless)
