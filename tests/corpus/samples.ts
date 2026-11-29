import type { RuleId } from "@/lib/scanner/types";

// ── Types ──

export interface CorpusFile {
  path: string;
  content: string;
}

export interface CorpusSample {
  id: string;
  description: string;
  kind: "positive" | "negative";
  files: CorpusFile[];
  /** Rule IDs (non-info) the engine must report across all files. */
  expect: Exclude<RuleId, "INFO-PLACEHOLDER">[];
  /** Raw secret values that must never appear anywhere in the scan output. */
  secrets: string[];
  repoHasCommittedDotEnv?: boolean;
}

// ── Synthetic secrets (fake values shaped like the real formats) ──

const b64url = (value: string) => Buffer.from(value).toString("base64url");

const makeJwt = (role: string) =>
  [
    b64url(JSON.stringify({ alg: "HS256", typ: "JWT" })),
    b64url(JSON.stringify({ iss: "supabase", ref: "abcdefghijklmnop", role, iat: 1700000000, exp: 2000000000 })),
    b64url("signature-for-prepush-corpus-0123456789"),
  ].join(".");

const OPENAI = "sk-proj-A1b2C3d4E5f6G7h8I9j0K1l2M3n4";
const OPENAI_2 = "sk-proj-Q9w8E7r6T5y4U3i2O1p0A9s8D7f6";
const ANTHROPIC = "sk-ant-api03-Zx9Qw8Er7Ty6Ui5Op4As3Df2Gh1Jk0Lm";
const GEMINI = "AIzaSyD4mmyK3yForPrePushCorpus_0123456";
const AWS_ID = "AKIAQ7W2E9R4T6Y1U3I5";
const AWS_ID_2 = "AKIAM4N8B2V6C1X9Z3L7";
const AWS_SECRET = "wJalrXUtnFEMI/K7MDENG/bPxRfiCYq9Lw3Zt6Hs";
const SERVICE_ROLE = makeJwt("service_role");
const ANON_KEY = makeJwt("anon");
const PEM_BODY = [
  "MIIEowIBAAKCAQEAu1SU1LfVLPHCozMxH2Mo4lgOEePzNm0tRgeLezV6ffAt0gun",
  "VTLw7onLRnrq0/IzW7yWR7QkrmBL7jTKEn5u+qKhbwKfBstIs+bMY2Zkp18gnTxK",
];
const GHP = "ghp_a1B2c3D4e5F6g7H8i9J0k1L2m3N4o5P6q7R8";
const GH_PAT = "github_pat_11ABCDEFG0aBcDeFgHiJk_9XyZ8wV7uT6sR5qP4oN3mL2kJ1iH0gF";
const STRIPE = ["sk", "live", "51Hx9Qm2Lp7Rt4Vw8Yz3Bc6D"].join("_");
const PW_PG = "Tr0ub4dor9xK2pLm";
const PW_MONGO = "Hq7Zr3Vn8WtB5cLk";
const PW_MYSQL = "Pm4Xk9Jd2LsQ7vNb";
const PW_REDIS = "Rd1Vc6Ty3HgF8wMz";
const PW_PRESET = "S3cr3tPass2026";

const single = (
  id: string,
  kind: CorpusSample["kind"],
  description: string,
  path: string,
  content: string,
  expect: CorpusSample["expect"],
  secrets: string[] = []
): CorpusSample => ({ id, kind, description, files: [{ path, content }], expect, secrets });

// ── Positive samples (must be caught) ──

const POSITIVE: CorpusSample[] = [
  single("P01", "positive", ".env dengan OpenAI project key", ".env", `APP_NAME=demo\nOPENAI_API_KEY=${OPENAI}\n`, ["SEC-01"], [OPENAI]),
  single("P02", "positive", ".env dengan Anthropic key", ".env", `ANTHROPIC_API_KEY=${ANTHROPIC}\n`, ["SEC-01"], [ANTHROPIC]),
  single("P03", "positive", "Kunci Gemini tertanam di file JS", "config.js", `export const ai = { apiKey: "${GEMINI}" };\n`, ["SEC-01"], [GEMINI]),
  single(
    "P04",
    "positive",
    ".env dengan AWS access key + secret access key",
    ".env",
    `AWS_ACCESS_KEY_ID=${AWS_ID}\nAWS_SECRET_ACCESS_KEY=${AWS_SECRET}\nAWS_REGION=ap-southeast-1\n`,
    ["SEC-02"],
    [AWS_ID, AWS_SECRET]
  ),
  single(
    "P05",
    "positive",
    "docker-compose environment YAML dengan AWS key",
    "docker-compose.yml",
    `services:\n  api:\n    image: node:20.11-alpine\n    environment:\n      AWS_ACCESS_KEY_ID: ${AWS_ID_2}\n`,
    ["SEC-02"],
    [AWS_ID_2]
  ),
  single(
    "P06",
    "positive",
    "Supabase service_role JWT di .env",
    ".env",
    `NEXT_PUBLIC_SUPABASE_URL=https://abc.supabase.co\nSUPABASE_SERVICE_ROLE_KEY=${SERVICE_ROLE}\n`,
    ["SEC-03"],
    [SERVICE_ROLE]
  ),
  single(
    "P07",
    "positive",
    "service_role JWT dengan nama variabel bebas (dikenali dari payload)",
    "config.ts",
    `export const adminToken = "${SERVICE_ROLE}";\n`,
    ["SEC-03"],
    [SERVICE_ROLE]
  ),
  single(
    "P08",
    "positive",
    "Blok private key PEM multi-baris",
    "deploy.conf",
    ["server_name app.local;", "-----BEGIN RSA PRIVATE KEY-----", ...PEM_BODY, "-----END RSA PRIVATE KEY-----", ""].join("\n"),
    ["SEC-03"],
    PEM_BODY
  ),
  single("P09", "positive", "GitHub classic PAT", ".env", `GITHUB_TOKEN=${GHP}\n`, ["SEC-04"], [GHP]),
  single("P10", "positive", "GitHub fine-grained PAT", ".env", `GH_TOKEN=${GH_PAT}\n`, ["SEC-04"], [GH_PAT]),
  single("P11", "positive", "Stripe live secret key", ".env", `STRIPE_SECRET_KEY=${STRIPE}\n`, ["SEC-04"], [STRIPE]),
  single(
    "P12",
    "positive",
    "Connection string Postgres di docker-compose",
    "docker-compose.yml",
    `services:\n  api:\n    image: node:20.11-alpine\n    environment:\n      DATABASE_URL: postgres://app:${PW_PG}@db:5432/app\n    ports:\n      - "127.0.0.1:3000:3000"\n`,
    ["SEC-05"],
    [PW_PG]
  ),
  single("P13", "positive", "MongoDB SRV dengan password", ".env", `MONGODB_URI=mongodb+srv://admin:${PW_MONGO}@cluster0.mongodb.net/prod\n`, ["SEC-05"], [PW_MONGO]),
  single(
    "P14",
    "positive",
    "MySQL dan Redis dengan password (2 baris)",
    ".env",
    `MYSQL_URL=mysql://root:${PW_MYSQL}@db.internal:3306/app\nREDIS_URL=redis://:${PW_REDIS}@cache.internal:6379\n`,
    ["SEC-05"],
    [PW_MYSQL, PW_REDIS]
  ),
  single("P15", "positive", ".gitignore tanpa entri .env", ".gitignore", "node_modules\n.next\ndist/\n*.log\n", ["CFG-01"]),
  single("P16", "positive", ".gitignore hanya menyebut .env di komentar", ".gitignore", "node_modules\n# jangan lupa tambah .env\n.next\n", ["CFG-01"]),
  single(
    "P17",
    "positive",
    "Dockerfile :latest tanpa USER",
    "Dockerfile",
    'FROM node:latest\nWORKDIR /app\nCOPY . .\nRUN npm ci\nCMD ["npm", "start"]\n',
    ["CFG-02", "CFG-03"]
  ),
  single("P18", "positive", "Dockerfile tanpa tag image", "Dockerfile", 'FROM node\nWORKDIR /app\nCOPY . .\nUSER node\nCMD ["node", "index.js"]\n', ["CFG-03"]),
  single(
    "P19",
    "positive",
    "Dockerfile pin versi tapi USER root eksplisit",
    "Dockerfile",
    'FROM node:20.11-alpine\nWORKDIR /app\nCOPY . .\nUSER root\nCMD ["node", "index.js"]\n',
    ["CFG-02"]
  ),
  single("P20", "positive", "CORS wildcard di .env", ".env", "CORS_ORIGIN=*\nPORT=3000\n", ["CFG-04"]),
  single("P21", "positive", "CORS origin '*' di kode server", "server.js", "const cors = require('cors');\napp.use(cors({ origin: '*' }));\n", ["CFG-04"]),
  single("P22", "positive", "DEBUG=true di .env", ".env", "PORT=3000\nDEBUG=true\n", ["CFG-05"]),
  single(
    "P23",
    "positive",
    'DEBUG: "true" di environment YAML',
    "docker-compose.yml",
    'services:\n  api:\n    image: node:20.11-alpine\n    environment:\n      DEBUG: "true"\n',
    ["CFG-05"]
  ),
  single(
    "P24",
    "positive",
    "Port database dibuka ke 0.0.0.0",
    "docker-compose.yml",
    'services:\n  db:\n    image: postgres:16.3\n    ports:\n      - "0.0.0.0:5432:5432"\n',
    ["CFG-05"]
  ),
  single(
    "P25",
    "positive",
    "Secret OpenAI di dalam scripts package.json",
    "package.json",
    JSON.stringify({ name: "demo", scripts: { start: `OPENAI_API_KEY=${OPENAI} node server.js` } }, null, 2),
    ["SEC-01"],
    [OPENAI]
  ),
  single(
    "P26",
    "positive",
    ".env campuran banyak masalah",
    ".env",
    [
      `OPENAI_API_KEY=${OPENAI_2}`,
      `AWS_ACCESS_KEY_ID=${AWS_ID}`,
      `AWS_SECRET_ACCESS_KEY=${AWS_SECRET}`,
      `GITHUB_TOKEN=${GHP}`,
      `DATABASE_URL=postgres://admin:${PW_PRESET}@db.prod.internal:5432/app`,
      "DEBUG=true",
    ].join("\n"),
    ["SEC-01", "SEC-02", "SEC-04", "SEC-05", "CFG-05"],
    [OPENAI_2, AWS_ID, AWS_SECRET, GHP, PW_PRESET]
  ),
  single(
    "P27",
    "positive",
    "Dua key pada satu baris (kedua harus tersensor)",
    ".env",
    `OPENAI_KEYS=${OPENAI},${OPENAI_2}\n`,
    ["SEC-01"],
    [OPENAI, OPENAI_2]
  ),
  {
    id: "P28",
    kind: "positive",
    description: "Repo publik dengan .env ter-commit",
    files: [
      { path: ".env", content: `DATABASE_URL=postgres://admin:${PW_PRESET}@db.prod.internal:5432/app\n` },
      { path: ".gitignore", content: "node_modules\n.env\n" },
    ],
    expect: ["SEC-05", "CFG-01"],
    secrets: [PW_PRESET],
    repoHasCommittedDotEnv: true,
  },
  single(
    "P29",
    "positive",
    "GitHub Actions dengan permissions: write-all",
    ".github/workflows/deploy.yml",
    "name: Deploy\non: [push]\npermissions: write-all\njobs:\n  run:\n    runs-on: ubuntu-latest\n    steps:\n      - uses: actions/checkout@v4\n",
    ["CFG-06"]
  ),
  single(
    "P30",
    "positive",
    "GitHub Actions pull_request_target checkout kode PR",
    ".github/workflows/pr.yml",
    [
      "name: PR",
      "on: pull_request_target",
      "jobs:",
      "  check:",
      "    runs-on: ubuntu-latest",
      "    steps:",
      "      - uses: actions/checkout@v4",
      "        with:",
      "          ref: ${{ github.event.pull_request.head.sha }}",
    ].join("\n"),
    ["CFG-06"]
  ),
  single(
    "P31",
    "positive",
    "GitHub Actions script injection di blok run:",
    ".github/workflows/label.yml",
    [
      "name: Label",
      "on: pull_request",
      "jobs:",
      "  greet:",
      "    runs-on: ubuntu-latest",
      "    steps:",
      "      - name: Print title",
      "        run: |",
      "          echo \"Title: ${{ github.event.pull_request.title }}\"",
    ].join("\n"),
    ["CFG-07"]
  ),
  single(
    "P32",
    "positive",
    "docker-compose privileged dan mount docker.sock",
    "docker-compose.yml",
    [
      "services:",
      "  runner:",
      "    image: alpine:3.20",
      "    privileged: true",
      "    volumes:",
      "      - /var/run/docker.sock:/var/run/docker.sock",
    ].join("\n"),
    ["CFG-08"]
  ),
  single(
    "P33",
    "positive",
    "Kubernetes Pod hostNetwork: true dan runAsUser: 0",
    "k8s/deployment.yaml",
    [
      "apiVersion: apps/v1",
      "kind: Deployment",
      "spec:",
      "  template:",
      "    spec:",
      "      hostNetwork: true",
      "      securityContext:",
      "        runAsUser: 0",
    ].join("\n"),
    ["CFG-08"]
  ),
  single(
    "P34",
    "positive",
    "Terraform ingress SSH 22 terbuka ke 0.0.0.0/0",
    "infra/main.tf",
    [
      'resource "aws_security_group" "web" {',
      "  ingress {",
      "    from_port   = 22",
      "    to_port     = 22",
      '    protocol    = "tcp"',
      '    cidr_blocks = ["0.0.0.0/0"]',
      "  }",
      "}",
    ].join("\n"),
    ["CFG-09"]
  ),
  single(
    "P35",
    "positive",
    "CORS wildcard (*) digabung dengan credentials: true",
    "server.js",
    'app.use(cors({ origin: "*", credentials: true }));\n',
    ["CFG-04", "CFG-10"]
  ),
];

// ── Negative samples (must stay clean: no critical or warning) ──

const NEGATIVE: CorpusSample[] = [
  single(
    "N01",
    "negative",
    "Template .env.example dengan placeholder",
    ".env.example",
    "OPENAI_API_KEY=your_api_key_here\nDATABASE_URL=postgres://user:CHANGE_ME@localhost:5432/app_dev\nCORS_ORIGIN=https://app.contoh.id\nDEBUG=false\nNODE_ENV=production\n",
    []
  ),
  single(
    "N02",
    "negative",
    "Dockerfile aman (pin + USER node)",
    "Dockerfile",
    'FROM node:20.11-alpine\nWORKDIR /app\nCOPY . .\nRUN npm ci\nUSER node\nCMD ["node", "index.js"]\n',
    []
  ),
  single(
    "N03",
    "negative",
    "Dockerfile multi-stage dengan --platform dan stage reference",
    "Dockerfile",
    [
      "FROM --platform=$BUILDPLATFORM node:20.11-alpine AS build",
      "WORKDIR /app",
      "COPY . .",
      "RUN npm ci && npm run build",
      "",
      "FROM build AS runner",
      "ENV NODE_ENV=production",
      "USER node",
      'CMD ["node", "dist/index.js"]',
    ].join("\n"),
    []
  ),
  single("N04", "negative", ".gitignore lengkap dengan /.env dan .env*.local", ".gitignore", "node_modules\n/.env\n.env*.local\n.next\n", []),
  single(
    "N05",
    "negative",
    "package.json bersih",
    "package.json",
    JSON.stringify({ name: "demo", version: "1.0.0", scripts: { dev: "next dev", build: "next build" }, dependencies: { next: "^15.0.0" } }, null, 2),
    []
  ),
  single(
    "N06",
    "negative",
    "docker-compose memakai interpolasi variabel untuk password",
    "docker-compose.yml",
    'services:\n  api:\n    image: node:20.11-alpine\n    environment:\n      DATABASE_URL: postgres://app:${DB_PASSWORD}@db:5432/app\n    ports:\n      - "127.0.0.1:5432:5432"\n',
    []
  ),
  single(
    "N07",
    "negative",
    "Banyak placeholder bentuk token (termasuk contoh resmi AWS)",
    ".env.example",
    `OPENAI_API_KEY=sk-your-key-here\nGITHUB_TOKEN=<your-github-token>\nAWS_ACCESS_KEY_ID=AKIAIOSFODNN7EXAMPLE\nSTRIPE_SECRET_KEY=${["sk", "live", "xxxxxxxxxxxxxxxxxxxxxxxx"].join("_")}\n`,
    []
  ),
  single("N08", "negative", ".env produksi yang sehat", ".env.production", "DEBUG=false\nCORS_ORIGIN=https://app.contoh.id\nALLOWED_ORIGINS=https://a.contoh.id,https://b.contoh.id\n", []),
  single(
    "N09",
    "negative",
    "Supabase anon key (publik, role anon)",
    ".env",
    `NEXT_PUBLIC_SUPABASE_URL=https://abc.supabase.co\nNEXT_PUBLIC_SUPABASE_ANON_KEY=${ANON_KEY}\n`,
    []
  ),
  single("N10", "negative", "URL database tanpa password", ".env", "DATABASE_URL=postgres://localhost:5432/app\n", []),
  single(
    "N11",
    "negative",
    "Teks prosa dengan kata mirip prefix token",
    "notes.txt",
    "Gunakan task-runner-abcdefghijklmnopqrstuvwxyz untuk risk-assessment-0123456789abcdefghij dan scikit-learn.\n",
    []
  ),
  single(
    "N12",
    "negative",
    "Dockerfile dengan ARG base image dan USER numerik",
    "Dockerfile",
    "ARG BASE=node:20.11-alpine\nFROM ${BASE}\nWORKDIR /app\nCOPY . .\nUSER 1000\nCMD [\"node\", \"index.js\"]\n",
    []
  ),
  single(
    "N13",
    "negative",
    "Image dipin dengan digest sha256",
    "Dockerfile",
    `FROM node@sha256:${"a1b2c3d4".repeat(8)}\nWORKDIR /app\nUSER node\nCMD ["node", "index.js"]\n`,
    []
  ),
  single(
    "N14",
    "negative",
    "Potongan package-lock dengan nama paket mirip prefix",
    "package.json",
    JSON.stringify(
      { name: "demo", dependencies: { "ask-ai": "1.0.0", "task-queue": "2.1.0" }, resolved: "https://registry.npmjs.org/ask-ai/-/ask-ai-1.0.0.tgz" },
      null,
      2
    ),
    []
  ),
  single(
    "N15",
    "negative",
    "GitHub Actions aman memakai env: dan permissions minimal",
    ".github/workflows/ci.yml",
    [
      "name: CI",
      "on: pull_request",
      "permissions:",
      "  contents: read",
      "concurrency:",
      "  group: ci-${{ github.event.pull_request.number }}",
      "jobs:",
      "  test:",
      "    runs-on: ubuntu-latest",
      "    steps:",
      "      - uses: actions/checkout@v4",
      "      - env:",
      "          PR_TITLE: ${{ github.event.pull_request.title }}",
      "        run: echo \"$PR_TITLE\"",
    ].join("\n"),
    []
  ),
  single(
    "N16",
    "negative",
    "Kubernetes Pod aman dengan runAsUser: 1000 dan hostNetwork: false",
    "k8s/deployment.yaml",
    [
      "apiVersion: apps/v1",
      "kind: Deployment",
      "spec:",
      "  template:",
      "    spec:",
      "      hostNetwork: false",
      "      securityContext:",
      "        runAsNonRoot: true",
      "        runAsUser: 1000",
    ].join("\n"),
    []
  ),
  single(
    "N17",
    "negative",
    "Terraform HTTPS 443 ke 0.0.0.0/0 dan egress all-traffic",
    "infra/main.tf",
    [
      'resource "aws_security_group" "web" {',
      "  ingress {",
      "    from_port   = 443",
      "    to_port     = 443",
      '    protocol    = "tcp"',
      '    cidr_blocks = ["0.0.0.0/0"]',
      "  }",
      "  egress {",
      "    from_port   = 0",
      "    to_port     = 0",
      '    protocol    = "-1"',
      '    cidr_blocks = ["0.0.0.0/0"]',
      "  }",
      "}",
    ].join("\n"),
    []
  ),
  single(
    "N18",
    "negative",
    "Terraform ingress SSH dibatasi ke subnet internal",
    "infra/bastion.tf",
    [
      'resource "aws_security_group" "bastion" {',
      "  ingress {",
      "    from_port   = 22",
      "    to_port     = 22",
      '    protocol    = "tcp"',
      '    cidr_blocks = ["10.0.0.0/8"]',
      "  }",
      "}",
    ].join("\n"),
    []
  ),
  single(
    "N19",
    "negative",
    "CORS dengan domain spesifik dan credentials: true",
    "server.js",
    'app.use(cors({ origin: "https://app.contoh.id", credentials: true }));\n',
    []
  ),
];

export const SAMPLES: CorpusSample[] = [...POSITIVE, ...NEGATIVE];
