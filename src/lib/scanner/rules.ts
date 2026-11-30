import type {
  ChecklistItem,
  CoreRuleMeta,
  DecisionStatus,
  FileTypeOption,
  RedactedEntry,
  ScanFinding,
  ScannedFileSummary,
  ScanResult,
} from "./types";

// ── Core 10 Rules Metadata ──

export const CORE_RULES: CoreRuleMeta[] = [
  {
    id: "SEC-01",
    category: "Secret",
    shortLabel: "AI API Key (OpenAI/Gemini)",
    description: "Mendeteksi API key OpenAI (sk-...), Anthropic (sk-ant-...), dan Google AI (AIza...) yang tertanam langsung.",
    severity: "critical",
    targetFiles: "Semua file / .env",
  },
  {
    id: "SEC-02",
    category: "Secret",
    shortLabel: "AWS Access Key (AKIA...)",
    description: "Mendeteksi AWS Access Key ID (AKIA...) dan pasangan secret access key.",
    severity: "critical",
    targetFiles: "Semua file / .env",
  },
  {
    id: "SEC-03",
    category: "Secret",
    shortLabel: "Supabase service_role / PEM",
    description: "Mendeteksi kunci rahasia Supabase service_role JWT atau blok private key PEM.",
    severity: "critical",
    targetFiles: "Semua file / .env",
  },
  {
    id: "SEC-04",
    category: "Secret",
    shortLabel: "GitHub PAT / Stripe Live",
    description: "Mendeteksi GitHub Personal Access Token (ghp_, github_pat_) dan Stripe Live Key (sk_live_).",
    severity: "critical",
    targetFiles: "Semua file / .env",
  },
  {
    id: "SEC-05",
    category: "Secret",
    shortLabel: "DB Connection Password",
    description: "Mendeteksi connection string PostgreSQL, MongoDB, MySQL, atau Redis dengan password hardcoded.",
    severity: "critical",
    targetFiles: ".env / docker-compose.yml",
  },
  {
    id: "CFG-01",
    category: "Git Hygiene",
    shortLabel: ".env tidak di .gitignore",
    description: "Memeriksa apakah file .env ada di repositori publik atau belum dicantumkan pada .gitignore.",
    severity: "critical",
    targetFiles: ".gitignore / Repo GitHub",
  },
  {
    id: "CFG-02",
    category: "Container",
    shortLabel: "Dockerfile USER root",
    description: "Mendeteksi Dockerfile yang tidak menetapkan instruksi USER non-root sehingga kontainer berjalan sebagai root.",
    severity: "warning",
    targetFiles: "Dockerfile",
  },
  {
    id: "CFG-03",
    category: "Container",
    shortLabel: "Base image tag :latest",
    description: "Mendeteksi penggunaan tag :latest yang tidak terpin pada instruksi FROM di Dockerfile.",
    severity: "warning",
    targetFiles: "Dockerfile",
  },
  {
    id: "CFG-04",
    category: "Web Security",
    shortLabel: "CORS wildcard (*)",
    description: "Mendeteksi konfigurasi CORS wildcard (*) yang terlalu terbuka di konfigurasi produksi.",
    severity: "warning",
    targetFiles: "Config / .env / kode",
  },
  {
    id: "CFG-05",
    category: "App Config",
    shortLabel: "DEBUG=true / Port 0.0.0.0",
    description: "Mendeteksi mode DEBUG=true, NODE_ENV=development di konteks produksi, atau port database terbuka ke 0.0.0.0.",
    severity: "warning",
    targetFiles: ".env / docker-compose.yml",
  },
  {
    id: "CFG-06",
    category: "CI/CD",
    shortLabel: "Workflow write-all / PR target",
    description: "Mendeteksi GitHub Actions dengan permissions: write-all atau pull_request_target yang checkout kode PR.",
    severity: "critical",
    targetFiles: ".github/workflows/*.yml",
  },
  {
    id: "CFG-07",
    category: "CI/CD",
    shortLabel: "Script injection di run:",
    description: "Mendeteksi interpolasi langsung input PR/Issue (${{ github.event... }}) di blok run: GitHub Actions.",
    severity: "critical",
    targetFiles: ".github/workflows/*.yml",
  },
  {
    id: "CFG-08",
    category: "Container",
    shortLabel: "Privileged / hostNetwork / docker.sock",
    description: "Mendeteksi privileged: true, network_mode/hostNetwork host, mount docker.sock, atau runAsUser: 0.",
    severity: "warning",
    targetFiles: "docker-compose.yml / K8s YAML",
  },
  {
    id: "CFG-09",
    category: "Infra / IaC",
    shortLabel: "Firewall 0.0.0.0/0 port sensitif",
    description: "Mendeteksi aturan ingress 0.0.0.0/0 pada port admin/database sensitif atau seluruh port.",
    severity: "warning",
    targetFiles: "*.tf / Infra config",
  },
  {
    id: "CFG-10",
    category: "Web Security",
    shortLabel: "CORS wildcard + credentials",
    description: "Mendeteksi kombinasi CORS wildcard (*) dengan Access-Control-Allow-Credentials / credentials: true.",
    severity: "warning",
    targetFiles: "Config / .env / kode",
  },
];

// ── Placeholder Detection ──

const PLACEHOLDER_RE =
  /(?:your[_-]?|example|sample|dummy|changeme|change[_-]?me|replace[_-]?me|placeholder|insert[_-]?here|xxxx+|test[_-]?key|<[^>]+>|\*{3,}redacted\*{3,})/i;

// Whole-value variable references (${VAR}, $VAR, %VAR%, {{ var }}) carry no secret.
const INTERPOLATION_RE = /^(?:\$\{[^}]*\}|\$[A-Za-z_][A-Za-z0-9_]*|%[A-Za-z_][A-Za-z0-9_]*%|\{\{[^}]*\}\})$/;

export function isPlaceholderValue(value: string): boolean {
  const trimmed = value.trim().replace(/^["']|["']$/g, "");
  if (!trimmed) return true;
  return PLACEHOLDER_RE.test(trimmed) || INTERPOLATION_RE.test(trimmed);
}

// ── File Type Detection ──

export function detectFileType(
  content: string,
  requested: FileTypeOption,
  fileName?: string
): Exclude<FileTypeOption, "auto"> {
  if (requested !== "auto") return requested;

  const lowerName = (fileName ?? "").toLowerCase();
  if (lowerName.endsWith("dockerfile") || lowerName.includes("dockerfile.")) {
    return "Dockerfile";
  }
  if (lowerName.includes("docker-compose") || lowerName.endsWith("compose.yml") || lowerName.endsWith("compose.yaml")) {
    return "docker-compose.yml";
  }
  if (lowerName.endsWith("package.json")) {
    return "package.json";
  }
  if (lowerName.endsWith(".gitignore")) {
    return ".gitignore";
  }
  if (lowerName.includes(".env")) {
    return ".env";
  }

  const trimmed = content.trim();
  if (/^FROM\s+\S+/im.test(trimmed) && /\b(WORKDIR|RUN|COPY|CMD|ENTRYPOINT|EXPOSE)\b/m.test(trimmed)) {
    return "Dockerfile";
  }
  if (/^services:\s*$/im.test(trimmed) && /\b(image:|ports:|environment:|build:)\b/m.test(trimmed)) {
    return "docker-compose.yml";
  }
  if (trimmed.startsWith("{") && /"dependencies"|"scripts"|"devDependencies"/.test(trimmed)) {
    return "package.json";
  }
  if (/^(node_modules|\.next|dist\/|build\/|\.DS_Store|\*\.log)/m.test(trimmed) && !/=/.test(trimmed)) {
    return ".gitignore";
  }
  if (/^[A-Z0-9_]{2,}\s*=/m.test(trimmed)) {
    return ".env";
  }
  return "config";
}

// ── Secret Patterns & Masking ──

interface SecretRuleMatcher {
  ruleId: "SEC-01" | "SEC-02" | "SEC-03" | "SEC-04" | "SEC-05";
  title: string;
  /** Must be global: every occurrence on a line is checked and masked. */
  regex: RegExp;
  /** Value that decides placeholder filtering. */
  secretOf: (match: string[]) => string;
  /** Replacement for the whole matched span. */
  mask: (match: string[]) => string;
  /** Extra gate beyond the pattern, e.g. decoding a JWT role. */
  accept?: (match: string[], line: string) => boolean;
  impact: string;
  patch: string;
  quickFixStep: string;
}

const REDACTED = "***REDACTED***";

function decodeJwtRole(token: string): string | null {
  try {
    const payload = JSON.parse(Buffer.from(token.split(".")[1], "base64url").toString("utf8")) as { role?: unknown };
    return typeof payload.role === "string" ? payload.role : null;
  } catch {
    return null;
  }
}

const SECRET_MATCHERS: SecretRuleMatcher[] = [
  {
    ruleId: "SEC-01",
    title: "AI API Key Terdeteksi (OpenAI / Anthropic / Gemini)",
    regex: /\b(sk-proj-[A-Za-z0-9_-]{12,}|sk-ant-[A-Za-z0-9_-]{12,}|sk-[A-Za-z0-9]{20,}|AIza[0-9A-Za-z_-]{20,})\b/g,
    secretOf: (m) => m[1],
    mask: (m) => {
      const token = m[1];
      const prefix = token.startsWith("sk-proj-")
        ? "sk-proj-"
        : token.startsWith("sk-ant-")
          ? "sk-ant-"
          : token.startsWith("AIza")
            ? "AIza"
            : "sk-";
      return `${prefix}${REDACTED}`;
    },
    impact:
      "Siapa pun yang melihat repositori dapat memakai kunci API ini, memicu pembengkakan tagihan tak terkendali atau pencabutan akses akun.",
    patch:
      "# 1. Segera cabut (revoke) kunci lama di dashboard penyedia AI\n# 2. Kosongkan nilai di .env.example & simpan kunci asli di Vercel Environment Variables\nOPENAI_API_KEY=",
    quickFixStep: "Cabut & rotasi AI API key yang bocor, lalu pindahkan ke Environment Variables",
  },
  {
    ruleId: "SEC-02",
    title: "AWS Access Key ID / Secret Terdeteksi",
    regex: /\b(AKIA[0-9A-Z]{16})\b/g,
    secretOf: (m) => m[1],
    mask: () => `AKIA${REDACTED}`,
    impact:
      "Kredensial AWS yang bocor ke publik sering dipindai otomatis dalam hitungan menit dan dapat disalahgunakan untuk membuat resource berbayar atau membaca bucket S3.",
    patch:
      "# 1. Nonaktifkan & hapus Access Key di AWS IAM Console\n# 2. Gunakan IAM Role atau simpan kredensial baru di Secret Manager\nAWS_ACCESS_KEY_ID=\nAWS_SECRET_ACCESS_KEY=",
    quickFixStep: "Nonaktifkan AWS Access Key di IAM Console dan buat pasangan kunci baru",
  },
  {
    ruleId: "SEC-02",
    title: "AWS Access Key ID / Secret Terdeteksi",
    regex: /(aws_secret_access_key["']?\s*[=:]\s*["']?)([A-Za-z0-9/+=]{40})(["']?)/gi,
    secretOf: (m) => m[2],
    mask: (m) => `${m[1]}${REDACTED}${m[3]}`,
    impact:
      "Kredensial AWS yang bocor ke publik sering dipindai otomatis dalam hitungan menit dan dapat disalahgunakan untuk membuat resource berbayar atau membaca bucket S3.",
    patch:
      "# 1. Nonaktifkan & hapus Access Key di AWS IAM Console\n# 2. Gunakan IAM Role atau simpan kredensial baru di Secret Manager\nAWS_ACCESS_KEY_ID=\nAWS_SECRET_ACCESS_KEY=",
    quickFixStep: "Nonaktifkan AWS Access Key di IAM Console dan buat pasangan kunci baru",
  },
  {
    ruleId: "SEC-03",
    title: "Supabase service_role / Private Key Terdeteksi",
    regex: /\beyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}/g,
    secretOf: (m) => m[0],
    mask: () => `eyJ${REDACTED}`,
    // Anon keys are public by design; only service_role tokens (by payload or by variable name) are secrets.
    accept: (m, line) => decodeJwtRole(m[0]) === "service_role" || /SERVICE_ROLE/i.test(line),
    impact:
      "Kunci service_role melewati seluruh aturan Row Level Security (RLS) Supabase, sedangkan private key memungkinkan penyamaran identitas server.",
    patch:
      "# 1. Rotasi service_role key atau terbitkan ulang pasangan private key\n# 2. Pastikan kunci hanya dipakai di server-side dan tidak pernah masuk Git\nSUPABASE_SERVICE_ROLE_KEY=",
    quickFixStep: "Rotasi Supabase service_role atau private key dan simpan khusus di server env",
  },
  {
    ruleId: "SEC-04",
    title: "GitHub PAT atau Stripe Live Key Terdeteksi",
    regex: /\b(ghp_[A-Za-z0-9]{20,}|github_pat_[A-Za-z0-9_]{20,}|sk_live_[A-Za-z0-9]{16,}|rk_live_[A-Za-z0-9]{16,})\b/g,
    secretOf: (m) => m[1],
    mask: (m) => {
      const token = m[1];
      const prefix = token.startsWith("github_pat_")
        ? "github_pat_"
        : token.startsWith("ghp_")
          ? "ghp_"
          : token.slice(0, 8);
      return `${prefix}${REDACTED}`;
    },
    impact:
      "Token GitHub memberi akses baca/tulis ke repositori pribadi, sementara Stripe live key membuka akses ke transaksi pembayaran dan data pelanggan nyata.",
    patch:
      "# 1. Segera revoke token di GitHub Settings / Stripe Dashboard\n# 2. Simpan token pengganti di secret manager atau Vercel Env\nGITHUB_TOKEN=\nSTRIPE_SECRET_KEY=",
    quickFixStep: "Revoke GitHub PAT / Stripe Live Key dan ganti lewat secret manager",
  },
  {
    ruleId: "SEC-05",
    title: "Password Database Hardcoded",
    regex: /\b((?:postgres(?:ql)?|mongodb(?:\+srv)?|mysql|redis):\/\/[^:\s/]*:)([^@\s"']+)(@[^\s"']+)/gi,
    secretOf: (m) => m[2],
    mask: (m) => `${m[1]}${REDACTED}${m[3]}`,
    impact:
      "Kredensial database produksi yang tersimpan di file konfigurasi memberi akses langsung ke seluruh data pengguna jika repo dibuka publik.",
    patch:
      "# Ganti password database dan suntikkan lewat secret manager / Vercel Env\nDATABASE_URL=postgres://user:CHANGE_ME@localhost:5432/app_dev",
    quickFixStep: "Hapus password hardcoded pada connection string database dan ganti password DB",
  },
];

// Private key blocks span many lines, so they get their own state machine in the file scanner.
const PEM_BEGIN_RE = /-----BEGIN (?:[A-Z]+ )*PRIVATE KEY-----(.*?-----END (?:[A-Z]+ )*PRIVATE KEY-----)?/;
const PEM_END_RE = /-----END (?:[A-Z]+ )*PRIVATE KEY-----/;

const PEM_FINDING = {
  title: "Supabase service_role / Private Key Terdeteksi",
  impact:
    "Kunci service_role melewati seluruh aturan Row Level Security (RLS) Supabase, sedangkan private key memungkinkan penyamaran identitas server.",
  patch:
    "# 1. Rotasi service_role key atau terbitkan ulang pasangan private key\n# 2. Pastikan kunci hanya dipakai di server-side dan tidak pernah masuk Git\nSUPABASE_SERVICE_ROLE_KEY=",
  quickFixStep: "Rotasi Supabase service_role atau private key dan simpan khusus di server env",
};

// ── Dockerfile parsing ──

interface DockerFrom {
  index: number;
  image: string;
  alias?: string;
}

function parseDockerFroms(lines: string[]): DockerFrom[] {
  const froms: DockerFrom[] = [];
  lines.forEach((line, index) => {
    const m = line.trim().match(/^FROM\s+(?:--\S+\s+)*(\S+)(?:\s+AS\s+(\S+))?/i);
    if (m) froms.push({ index, image: m[1], alias: m[2]?.toLowerCase() });
  });
  return froms;
}

function isUnpinnedImage(image: string, stageAliases: Set<string>): boolean {
  if (image.toLowerCase() === "scratch" || image.includes("$") || stageAliases.has(image.toLowerCase())) return false;
  if (image.includes("@sha256:")) return false;
  const lastSegment = image.split("/").pop() ?? image;
  const tagIndex = lastSegment.indexOf(":");
  return tagIndex === -1 || lastSegment.slice(tagIndex + 1).toLowerCase() === "latest";
}

// ── Config Expansion Helpers ──

const CORS_WILDCARD_LINE_RE =
  /(?:CORS_ORIGIN|CORS_ALLOW_ORIGIN|ALLOWED_ORIGINS)\s*=\s*["']?\*["']?|Access-Control-Allow-Origin['":\s]+\*|origin\s*:\s*["']\*["']/i;

const CORS_CREDENTIALS_LINE_RE =
  /Access-Control-Allow-Credentials['":\s]+true|(?:CORS_ALLOW_CREDENTIALS|CORS_CREDENTIALS)\s*[=:]\s*["']?true["']?|\bcredentials\s*:\s*true\b|\bsupports_credentials\s*[=:]\s*true\b/i;

const UNTRUSTED_GHA_EXPR_RE =
  /\$\{\{\s*github\.(?:event\.(?:pull_request\.(?:title|body|head\.(?:ref|label))|issue\.(?:title|body)|comment\.body|review(?:_comment)?\.body|discussion\.(?:title|body))|head_ref)\s*\}\}/i;

const SENSITIVE_PORT_RE = /\b(?:22|3389|5432|3306|27017|6379|9200|2375)\b/;

function isWorkflowFile(file: ScannedInputFile): boolean {
  if (/(?:^|\/)\.github\/workflows\/[^/]+\.ya?ml$/i.test(file.path)) return true;
  return /^\s*on\s*:/m.test(file.content) && /^\s*jobs\s*:/m.test(file.content) && /^\s*runs-on\s*:/m.test(file.content);
}

function isKubernetesFile(file: ScannedInputFile): boolean {
  return /^\s*apiVersion\s*:/m.test(file.content) && /^\s*kind\s*:/m.test(file.content);
}

function isTerraformOrInfraFile(file: ScannedInputFile): boolean {
  return /\.tf$/i.test(file.path) || /\b(?:cidr_blocks|ipv6_cidr_blocks|source_ranges)\b/.test(file.content);
}

function scanExpandedConfigRules(
  file: ScannedInputFile,
  lines: string[],
  pushFinding: (finding: Omit<ScanFinding, "id">) => void
) {
  // CFG-06 & CFG-07: GitHub Actions workflow checks
  if (isWorkflowFile(file)) {
    let hasPrTarget = false;
    let runBlockIndent: number | null = null;

    lines.forEach((rawLine, idx) => {
      const lineNum = idx + 1;
      const trimmed = rawLine.trim();
      if (!trimmed || trimmed.startsWith("#")) return;

      const indent = rawLine.length - rawLine.trimStart().length;
      if (runBlockIndent !== null && indent <= runBlockIndent) {
        runBlockIndent = null;
      }

      if (/^permissions\s*:\s*write-all\b/i.test(trimmed)) {
        pushFinding({
          ruleId: "CFG-06",
          severity: "critical",
          category: "CI/CD",
          title: "Workflow Memiliki Izin permissions: write-all",
          fileName: file.path,
          line: lineNum,
          maskedSnippet: `${lineNum} | ${trimmed}`,
          impact:
            "Izin write-all memberi GITHUB_TOKEN akses tulis ke seluruh repositori, rilis, dan paket, memperbesar dampak jika ada step yang disusupi.",
          patch: "# Terapkan prinsip least privilege per cakupan\npermissions:\n  contents: read",
          quickFixStep: "Batasi permissions workflow hanya pada scope yang diperlukan (mis. contents: read)",
        });
      }

      if (/^(?:on\s*:\s*(?:\[[^\]]*)?|-\s*)?pull_request_target\b/i.test(trimmed)) {
        hasPrTarget = true;
      }

      if (hasPrTarget && /\bref\s*:\s*\$\{\{\s*github\.event\.pull_request\.head\.(?:sha|ref)\s*\}\}/i.test(trimmed)) {
        pushFinding({
          ruleId: "CFG-06",
          severity: "critical",
          category: "CI/CD",
          title: "pull_request_target Checkout Kode PR Tidak Tepercaya",
          fileName: file.path,
          line: lineNum,
          maskedSnippet: `${lineNum} | ${trimmed}`,
          impact:
            "Menjalankan kode dari fork PR di konteks pull_request_target membuka celah pencurian secrets repositori oleh kontributor luar.",
          patch: "# Gunakan event pull_request biasa jika tidak butuh akses tulis/secrets dari fork\non:\n  pull_request:",
          quickFixStep: "Ganti pull_request_target ke pull_request atau hindari checkout head PR",
        });
      }

      const runMatch = rawLine.match(/^(\s*)(?:-\s*)?run\s*:\s*(.*)$/);
      if (runMatch) {
        const inlineVal = runMatch[2].trim();
        if (UNTRUSTED_GHA_EXPR_RE.test(inlineVal)) {
          pushFinding({
            ruleId: "CFG-07",
            severity: "critical",
            category: "CI/CD",
            title: "Script Injection di Blok run: GitHub Actions",
            fileName: file.path,
            line: lineNum,
            maskedSnippet: `${lineNum} | ${trimmed}`,
            impact:
              "Interpolasi langsung judul/isi PR atau nama branch ke shell run: memungkinkan penyerang mengeksekusi perintah arbitrer di runner CI.",
            patch:
              "# Oper nilai lewat env: lalu baca sebagai \"$PR_TITLE\" di shell\nenv:\n  PR_TITLE: ${{ github.event.pull_request.title }}\nrun: echo \"$PR_TITLE\"",
            quickFixStep: "Pindahkan ekspresi ${{ github.event... }} dari run: ke env: sebelum dipakai di shell",
          });
        }
        if (/^[|>][+-]?$/.test(inlineVal)) {
          runBlockIndent = runMatch[1].length;
        }
      } else if (runBlockIndent !== null && UNTRUSTED_GHA_EXPR_RE.test(trimmed)) {
        pushFinding({
          ruleId: "CFG-07",
          severity: "critical",
          category: "CI/CD",
          title: "Script Injection di Blok run: GitHub Actions",
          fileName: file.path,
          line: lineNum,
          maskedSnippet: `${lineNum} | ${trimmed}`,
          impact:
            "Interpolasi langsung judul/isi PR atau nama branch ke shell run: memungkinkan penyerang mengeksekusi perintah arbitrer di runner CI.",
          patch:
            "# Oper nilai lewat env: lalu baca sebagai \"$PR_TITLE\" di shell\nenv:\n  PR_TITLE: ${{ github.event.pull_request.title }}\nrun: echo \"$PR_TITLE\"",
          quickFixStep: "Pindahkan ekspresi ${{ github.event... }} dari run: ke env: sebelum dipakai di shell",
        });
      }
    });
  }

  // CFG-08: Docker Compose / Kubernetes privileged, hostNetwork, docker.sock, runAsUser: 0
  if (file.fileType === "docker-compose.yml" || isKubernetesFile(file)) {
    lines.forEach((rawLine, idx) => {
      const lineNum = idx + 1;
      const trimmed = rawLine.trim();
      if (!trimmed || trimmed.startsWith("#")) return;

      const isRiskyContainerSetting =
        /^(?:-\s*)?privileged\s*:\s*true\b/i.test(trimmed) ||
        /^(?:-\s*)?(?:network_mode\s*:\s*["']?host["']?|hostNetwork\s*:\s*true|hostPID\s*:\s*true|hostIPC\s*:\s*true)\b/i.test(trimmed) ||
        /\/var\/run\/docker\.sock\b/.test(trimmed) ||
        /^(?:-\s*)?runAsUser\s*:\s*0\b/.test(trimmed);

      if (isRiskyContainerSetting) {
        pushFinding({
          ruleId: "CFG-08",
          severity: "warning",
          category: "Container",
          title: "Konfigurasi Container Privileged / Host Exposure",
          fileName: file.path,
          line: lineNum,
          maskedSnippet: `${lineNum} | ${trimmed}`,
          impact:
            "Mode privileged, host network, docker.sock, atau UID 0 melemahkan isolasi container dan memudahkan eskalasi hak akses ke host.",
          patch: "# Nonaktifkan privileged/hostNetwork dan jalankan sebagai user non-root\nprivileged: false\nrunAsNonRoot: true\nrunAsUser: 1000",
          quickFixStep: "Hapus privileged: true, network_mode/hostNetwork host, mount docker.sock, atau runAsUser: 0",
        });
      }
    });
  }

  // CFG-09: Terraform / IaC 0.0.0.0/0 on sensitive ports or all ports (excluding egress and 80/443)
  if (isTerraformOrInfraFile(file)) {
    let blockKind: "ingress" | "egress" | "other" = "other";
    let blockDepth = 0;
    let blockHasSensitiveOrAllPorts = false;

    lines.forEach((rawLine, idx) => {
      const lineNum = idx + 1;
      const trimmed = rawLine.trim();
      if (!trimmed || trimmed.startsWith("#") || trimmed.startsWith("//")) return;

      if (/^ingress\s*\{/.test(trimmed)) {
        blockKind = "ingress";
        blockDepth = 1;
        blockHasSensitiveOrAllPorts = false;
      } else if (/^egress\s*\{/.test(trimmed)) {
        blockKind = "egress";
        blockDepth = 1;
        blockHasSensitiveOrAllPorts = false;
      } else if (blockDepth > 0) {
        const opens = (trimmed.match(/\{/g) ?? []).length;
        const closes = (trimmed.match(/\}/g) ?? []).length;
        blockDepth += opens - closes;
      }

      const isAllPorts =
        /from_port\s*=\s*0\b/.test(trimmed) ||
        /to_port\s*=\s*0\b/.test(trimmed) ||
        /protocol\s*=\s*["']-1["']/.test(trimmed) ||
        /["']0-65535["']/.test(trimmed);

      const isSensitivePort =
        /(?:from_port|to_port|port|ports)\s*[:=]/.test(trimmed) && SENSITIVE_PORT_RE.test(trimmed);

      if (isAllPorts || isSensitivePort) {
        blockHasSensitiveOrAllPorts = true;
      }

      if (blockKind !== "egress" && /(?:0\.0\.0\.0\/0|::\/0)/.test(trimmed)) {
        const localSensitive = blockHasSensitiveOrAllPorts || isSensitivePort || isAllPorts;
        if (localSensitive) {
          pushFinding({
            ruleId: "CFG-09",
            severity: "warning",
            category: "Infra / IaC",
            title: "Aturan Firewall Terbuka ke 0.0.0.0/0 pada Port Sensitif",
            fileName: file.path,
            line: lineNum,
            maskedSnippet: `${lineNum} | ${trimmed}`,
            impact:
              "Membuka akses ingress dari seluruh internet (0.0.0.0/0) ke port admin/database atau seluruh port memicu serangan brute-force otomatis.",
            patch: '# Batasi CIDR ingress hanya ke IP/subnet VPN atau internal\ncidr_blocks = ["10.0.0.0/8"]',
            quickFixStep: "Batasi cidr_blocks/source_ranges dari 0.0.0.0/0 ke IP kantor atau subnet internal",
          });
        }
      }

      if (blockDepth <= 0) {
        blockKind = "other";
        blockDepth = 0;
        blockHasSensitiveOrAllPorts = false;
      }
    });
  }

  // CFG-10: CORS wildcard (*) combined with credentials: true in the same file
  const hasWildcardCors = lines.some((l) => {
    const t = l.trim();
    return t && !t.startsWith("#") && CORS_WILDCARD_LINE_RE.test(t);
  });
  if (hasWildcardCors) {
    lines.forEach((rawLine, idx) => {
      const lineNum = idx + 1;
      const trimmed = rawLine.trim();
      if (!trimmed || trimmed.startsWith("#")) return;
      if (CORS_CREDENTIALS_LINE_RE.test(trimmed)) {
        pushFinding({
          ruleId: "CFG-10",
          severity: "warning",
          category: "Web Security",
          title: "CORS Wildcard (*) Digabung dengan Credentials Aktif",
          fileName: file.path,
          line: lineNum,
          maskedSnippet: `${lineNum} | ${trimmed}`,
          impact:
            "Mengaktifkan credentials: true bersama origin wildcard (*) melanggar spesifikasi browser dan berisiko membocorkan cookie/sesi jika origin direfleksikan.",
          patch:
            '# Gunakan origin domain spesifik jika credentials aktif\norigin: "https://app.domainanda.com",\ncredentials: true',
          quickFixStep: "Ganti origin wildcard (*) ke domain eksplisit saat credentials diaktifkan",
        });
      }
    });
  }
}

// ── File Scanner ──

export interface ScannedInputFile {
  path: string;
  content: string;
  fileType: Exclude<FileTypeOption, "auto">;
  scope: "Root" | "Subfolder";
}

function scanSingleFile(file: ScannedInputFile): {
  findings: ScanFinding[];
  redacted: RedactedEntry[];
  maskedLines: string[];
  summary: ScannedFileSummary;
} {
  const lines = file.content.split(/\r?\n/);
  const maskedLines = [...lines];
  const findings: ScanFinding[] = [];
  const redacted: RedactedEntry[] = [];
  const seenKeys = new Set<string>();
  let pemOpen = false;

  const pushFinding = (finding: Omit<ScanFinding, "id">) => {
    const dedupeKey = `${finding.ruleId}:${finding.fileName}:${finding.line}`;
    if (seenKeys.has(dedupeKey)) return;
    seenKeys.add(dedupeKey);
    findings.push({
      ...finding,
      id: `${finding.ruleId}-${finding.fileName}-${finding.line}-${findings.length + 1}`,
    });
  };

  lines.forEach((rawLine, idx) => {
    const lineNum = idx + 1;
    const trimmed = rawLine.trim();
    if (!trimmed) return;

    // 1. Secret rules SEC-01 .. SEC-05 (every occurrence is checked and masked)
    let lineMasked = rawLine;

    if (pemOpen) {
      if (PEM_END_RE.test(rawLine)) {
        pemOpen = false;
        const endIdx = rawLine.search(PEM_END_RE);
        if (endIdx > 0) {
          maskedLines[idx] = `${REDACTED}${rawLine.slice(endIdx)}`;
        }
      } else {
        maskedLines[idx] = REDACTED;
      }
      return;
    }

    const pemMatch = PEM_BEGIN_RE.exec(rawLine);
    if (pemMatch) {
      lineMasked = rawLine.replace(PEM_BEGIN_RE, `-----BEGIN PRIVATE KEY ${REDACTED}-----`);
      maskedLines[idx] = lineMasked;
      pemOpen = pemMatch[1] === undefined;
      redacted.push({ fileName: file.path, line: lineNum, maskedLine: lineMasked.trim(), ruleId: "SEC-03" });
      pushFinding({
        ruleId: "SEC-03",
        severity: "critical",
        category: "Secret",
        title: PEM_FINDING.title,
        fileName: file.path,
        line: lineNum,
        maskedSnippet: `${lineNum} | ${lineMasked.trim()}`,
        impact: PEM_FINDING.impact,
        patch: PEM_FINDING.patch,
        quickFixStep: PEM_FINDING.quickFixStep,
      });
      if (pemOpen) return;
    }

    for (const matcher of SECRET_MATCHERS) {
      const hits: string[][] = [];
      const before = lineMasked;
      lineMasked = lineMasked.replace(matcher.regex, (...args: unknown[]) => {
        const hasGroups = typeof args[args.length - 1] === "object";
        const groupEnd = args.length - (hasGroups ? 3 : 2);
        const match = args.slice(0, groupEnd).map((part) => (part === undefined ? "" : String(part)));
        if (isPlaceholderValue(matcher.secretOf(match))) return match[0];
        if (matcher.accept && !matcher.accept(match, before)) return match[0];
        hits.push(match);
        return matcher.mask(match);
      });
      if (hits.length === 0) continue;

      maskedLines[idx] = lineMasked;
      for (let hit = 0; hit < hits.length; hit++) {
        redacted.push({
          fileName: file.path,
          line: lineNum,
          maskedLine: lineMasked.trim(),
          ruleId: matcher.ruleId,
        });
      }

      pushFinding({
        ruleId: matcher.ruleId,
        severity: "critical",
        category: "Secret",
        title: matcher.title,
        fileName: file.path,
        line: lineNum,
        maskedSnippet: `${lineNum} | ${lineMasked.trim()}`,
        impact: matcher.impact,
        patch: matcher.patch,
        quickFixStep: matcher.quickFixStep,
      });
    }

    // From here on every snippet uses the masked line, never the raw one.
    const safeLine = lineMasked.trim();

    // 2. Placeholder recognition (Info) on .env / .env.example style keys
    const envAssignMatch = trimmed.match(/^([A-Z0-9_]*(?:KEY|TOKEN|SECRET|PASSWORD|DATABASE_URL))\s*=\s*(.+)$/);
    if (envAssignMatch && !trimmed.startsWith("#")) {
      const valuePart = envAssignMatch[2].trim();
      const alreadyCriticalOnLine = findings.some(
        (f) => f.fileName === file.path && f.line === lineNum && f.severity === "critical"
      );
      if (!alreadyCriticalOnLine && isPlaceholderValue(valuePart) && valuePart.replace(/^["']|["']$/g, "").length > 0) {
        pushFinding({
          ruleId: "INFO-PLACEHOLDER",
          severity: "info",
          category: "Placeholder",
          title: `Placeholder Aman Dikenali di ${file.path}`,
          fileName: file.path,
          line: lineNum,
          maskedSnippet: `${lineNum} | ${safeLine}`,
          impact:
            "Filter placeholder PrePush mengenali nilai contoh ini sehingga tidak memicu peringatan palsu (False Positive).",
          patch: `# Nilai placeholder aman dipertahankan di template .env.example\n${safeLine}`,
          quickFixStep: `Pastikan nilai asli untuk ${envAssignMatch[1]} hanya disimpan di file lokal yang masuk .gitignore`,
        });
      }
    }

    // 3. CFG-04: CORS wildcard (*)
    if (!trimmed.startsWith("#") && CORS_WILDCARD_LINE_RE.test(trimmed)) {
      pushFinding({
        ruleId: "CFG-04",
        severity: "warning",
        category: "Web Security",
        title: "CORS Wildcard (*) Terlalu Terbuka",
        fileName: file.path,
        line: lineNum,
        maskedSnippet: `${lineNum} | ${safeLine}`,
        impact:
          "Mengizinkan semua origin (*) membuka risiko permintaan lintas situs tidak sah, terutama jika endpoint memakai cookie atau header otorisasi.",
        patch:
          "# Batasi CORS hanya ke domain frontend resmi\nCORS_ORIGIN=https://app.domainanda.com",
        quickFixStep: "Ganti CORS wildcard (*) dengan daftar origin domain resmi",
      });
    }

    // 4. CFG-05: DEBUG=true or exposed 0.0.0.0 DB port
    if (!trimmed.startsWith("#") && /^(?:-\s+)?(?:export\s+)?DEBUG\s*[=:]\s*["']?(?:true|1|yes)["']?$/i.test(trimmed)) {
      pushFinding({
        ruleId: "CFG-05",
        severity: "warning",
        category: "App Config",
        title: "Mode Debug Aktif di Konfigurasi",
        fileName: file.path,
        line: lineNum,
        maskedSnippet: `${lineNum} | ${safeLine}`,
        impact:
          "Mode debug di lingkungan produksi dapat menampilkan stack trace dan variabel internal server saat terjadi galat.",
        patch: "DEBUG=false",
        quickFixStep: "Ubah DEBUG=false sebelum deploy produksi",
      });
    }

    if (
      file.fileType === "docker-compose.yml" &&
      !trimmed.startsWith("#") &&
      /0\.0\.0\.0:(?:5432|3306|27017|6379)/.test(trimmed)
    ) {
      pushFinding({
        ruleId: "CFG-05",
        severity: "warning",
        category: "App Config",
        title: "Port Database Terbuka ke 0.0.0.0",
        fileName: file.path,
        line: lineNum,
        maskedSnippet: `${lineNum} | ${safeLine}`,
        impact:
          "Mengikat port database ke 0.0.0.0 mengekspos layanan database ke seluruh antarmuka jaringan, bukan hanya host lokal.",
        patch: "# Ikat port database hanya ke loopback lokal\nports:\n  - \"127.0.0.1:5432:5432\"",
        quickFixStep: "Ubah binding port database di docker-compose.yml dari 0.0.0.0 ke 127.0.0.1",
      });
    }
  });

  // 5. File-level rules: Dockerfile (CFG-02, CFG-03)
  if (file.fileType === "Dockerfile") {
    const froms = parseDockerFroms(lines);
    const aliases = new Set<string>();
    let unpinned: DockerFrom | undefined;
    for (const from of froms) {
      if (!unpinned && isUnpinnedImage(from.image, aliases)) unpinned = from;
      if (from.alias) aliases.add(from.alias);
    }

    if (unpinned) {
      const fromLine = lines[unpinned.index].trim();
      pushFinding({
        ruleId: "CFG-03",
        severity: "warning",
        category: "Container",
        title: "Base Image Dockerfile Tidak Terpin (:latest)",
        fileName: file.path,
        line: unpinned.index + 1,
        maskedSnippet: `${unpinned.index + 1} | ${fromLine}`,
        impact:
          "Tag :latest membuat hasil build tidak deterministik dan dapat menarik perubahan breaking atau kerentanan baru secara diam-diam.",
        patch: "# Pin versi image secara spesifik (mis. Node 20.11 Alpine)\nFROM node:20.11-alpine",
        quickFixStep: "Pin tag base image Dockerfile ke versi spesifik (hindari :latest)",
      });
    }

    // Only the final stage ships, so only the last USER after the last FROM decides.
    if (froms.length > 0) {
      const lastFromIndex = froms[froms.length - 1].index;
      let lastUser: string | null = null;
      for (let i = lastFromIndex + 1; i < lines.length; i++) {
        const m = lines[i].trim().match(/^USER\s+([^\s#]+)/i);
        if (m) lastUser = m[1].toLowerCase();
      }
      const runsAsNonRoot = lastUser !== null && lastUser !== "root" && lastUser !== "0" && !lastUser.startsWith("0:") && !lastUser.startsWith("root:");

      if (!runsAsNonRoot) {
        const cmdIdx = lines.findIndex((l, i) => i > lastFromIndex && /^\s*(?:CMD|ENTRYPOINT)\b/i.test(l));
        const targetLine = cmdIdx !== -1 ? cmdIdx + 1 : lines.length;
        const snippetLine = lines[targetLine - 1]?.trim() || "CMD [...]";
        pushFinding({
          ruleId: "CFG-02",
          severity: "warning",
          category: "Container",
          title: "Container Berjalan sebagai USER root",
          fileName: file.path,
          line: targetLine,
          maskedSnippet: `${targetLine} | ${snippetLine}`,
          impact:
            "Jika terjadi celah RCE di aplikasi, penyerang langsung memperoleh hak akses root di dalam kontainer.",
          patch: "# Tambahkan user non-root sebelum instruksi CMD\nRUN chown -R node:node /app\nUSER node",
          quickFixStep: "Tambahkan instruksi USER node (non-root) di Dockerfile sebelum CMD",
        });
      }
    }
  }

  // 6. File-level rule: .gitignore (CFG-01)
  if (file.fileType === ".gitignore") {
    const ignoresEnv = lines.some((l) => {
      const t = l.trim();
      if (!t || t.startsWith("#")) return false;
      return /^(?:\*\*\/|\/)?\.env(?:\*|\.local|\.\*)?$/.test(t) || t === "*.env";
    });
    if (!ignoresEnv) {
      pushFinding({
        ruleId: "CFG-01",
        severity: "critical",
        category: "Git Hygiene",
        title: "File .env Belum Diabaikan di .gitignore",
        fileName: file.path,
        line: 1,
        maskedSnippet: `1 | ${lines[0]?.trim() || "(tidak ada entri .env)"}`,
        impact:
          "Tanpa aturan .env di .gitignore, menjalankan git add . berisiko langsung memasukkan seluruh secret lokal ke riwayat Git.",
        patch: "# Tambahkan ke .gitignore\n.env\n.env*.local",
        quickFixStep: "Tambahkan .env dan .env*.local ke dalam .gitignore",
      });
    }
  }

  // 7. Config Expansion Rules (CFG-06 .. CFG-10) — pass maskedLines so snippets never leak secrets
  scanExpandedConfigRules(file, maskedLines, pushFinding);

  const hasCritical = findings.some((f) => f.severity === "critical");
  const hasWarning = findings.some((f) => f.severity === "warning");
  const hasInfo = findings.some((f) => f.severity === "info");

  let note = "Lolos pemeriksaan aturan inti";
  if (hasCritical) {
    note = `${findings.filter((f) => f.severity === "critical").length} temuan kritis terdeteksi`;
  } else if (hasWarning) {
    note = `${findings.filter((f) => f.severity === "warning").length} peringatan konfigurasi`;
  } else if (hasInfo) {
    note = "Nilai placeholder dikenali aman";
  } else if (file.fileType === ".gitignore") {
    note = ".env tercatat aman";
  } else if (file.fileType === "Dockerfile") {
    note = "USER non-root + image terpin";
  } else if (file.fileType === "package.json") {
    note = "Tidak ada secret di scripts";
  }

  return {
    findings,
    redacted,
    maskedLines,
    summary: {
      path: file.path,
      scope: file.scope,
      note,
      status: hasCritical ? "critical" : hasWarning ? "warning" : hasInfo ? "info" : "pass",
    },
  };
}

// ── Multi-File Orchestrator ──

export function runDeterministicScan(params: {
  files: ScannedInputFile[];
  mode: ScanResult["mode"];
  repoUrl?: string;
  presetId?: string;
  repoHasCommittedDotEnv?: boolean;
}): Omit<ScanResult, "durationMs" | "aiStatus" | "aiFallbackReason"> {
  const start = performance.now();
  const allFindings: ScanFinding[] = [];
  const allRedacted: RedactedEntry[] = [];
  const summaries: ScannedFileSummary[] = [];
  const maskedChunks: string[] = [];

  for (const file of params.files) {
    const res = scanSingleFile(file);
    allFindings.push(...res.findings);
    allRedacted.push(...res.redacted);
    summaries.push(res.summary);
    maskedChunks.push(`--- ${file.path} ---\n${res.maskedLines.join("\n")}`);
  }

  // Repo-level CFG-01: real .env file committed in public GitHub repo
  if (params.repoHasCommittedDotEnv) {
    const envFile = params.files.find((f) => /(?:^|\/)\.env$/.test(f.path));
    if (envFile) {
      allFindings.push({
        id: `CFG-01-repo-${envFile.path}`,
        ruleId: "CFG-01",
        severity: "critical",
        category: "Git Hygiene",
        title: `File ${envFile.path} Ter-commit di Repositori Publik`,
        fileName: envFile.path,
        line: 1,
        maskedSnippet: `1 | ${envFile.path} ditemukan di tree repositori publik`,
        impact:
          "File .env seharusnya hanya berada di mesin lokal atau secret manager. Jika sudah masuk repositori publik, seluruh isinya dianggap kompromi.",
        patch:
          "# Hapus dari tracking Git tanpa menghapus file lokal, lalu tambahkan ke .gitignore\ngit rm --cached .env\necho '.env' >> .gitignore",
        quickFixStep: "Hapus file .env dari Git tracking (git rm --cached .env) dan rotasi semua secret di dalamnya",
      });
    }
  }

  // Sort: Critical -> Warning -> Info, then line asc
  const severityOrder = { critical: 0, warning: 1, info: 2 } as const;
  allFindings.sort((a, b) => {
    const diff = severityOrder[a.severity] - severityOrder[b.severity];
    return diff !== 0 ? diff : a.line - b.line;
  });

  const counts = {
    critical: allFindings.filter((f) => f.severity === "critical").length,
    warning: allFindings.filter((f) => f.severity === "warning").length,
    info: allFindings.filter((f) => f.severity === "info").length,
  };

  const status: DecisionStatus =
    counts.critical > 0 ? "hold" : counts.warning > 0 ? "review" : "safe";

  const checklist = buildChecklist(params.files, allFindings);
  const primaryType = params.files[0]?.fileType ?? "config";
  const ruleEngineMs = Math.max(1, Math.round(performance.now() - start));

  return {
    status,
    counts,
    findings: allFindings,
    redactedCount: allRedacted.length,
    redactedPreview: allRedacted,
    maskedPayloadText: maskedChunks.join("\n\n"),
    checklist,
    scannedFiles: summaries,
    detectedFileType: primaryType,
    mode: params.mode,
    repoUrl: params.repoUrl,
    presetId: params.presetId,
    ruleEngineMs,
  };
}

function buildChecklist(files: ScannedInputFile[], findings: ScanFinding[]): ChecklistItem[] {
  const hasSecretIssue = findings.some((f) =>
    ["SEC-01", "SEC-02", "SEC-03", "SEC-04"].includes(f.ruleId)
  );
  const hasDbIssue = findings.some((f) => f.ruleId === "SEC-05");
  const hasDebugIssue = findings.some((f) => f.ruleId === "CFG-05");
  const hasGitIgnoreFile = files.some((f) => f.fileType === ".gitignore");
  const hasGitIgnoreIssue = findings.some((f) => f.ruleId === "CFG-01");
  const hasDockerFile = files.some((f) => f.fileType === "Dockerfile");
  const hasRootIssue = findings.some((f) => f.ruleId === "CFG-02");
  const hasLatestIssue = findings.some((f) => f.ruleId === "CFG-03");

  if (hasDockerFile && files.length === 1) {
    return [
      {
        id: "chk-secret",
        label: "Tidak ada secret hardcoded",
        status: hasSecretIssue || hasDbIssue ? "fail" : "pass",
      },
      {
        id: "chk-nonroot",
        label: "Container berjalan sebagai USER non-root",
        status: hasRootIssue ? "check" : "pass",
      },
      {
        id: "chk-pinned",
        label: "Base image terpin (bukan :latest)",
        status: hasLatestIssue ? "check" : "pass",
      },
      {
        id: "chk-gitignore",
        label: ".env tercatat di .gitignore (khusus .gitignore/repo)",
        status: "na",
      },
    ];
  }

  return [
    {
      id: "chk-secret",
      label: "Tidak ada API key / token hardcoded",
      status: hasSecretIssue ? "fail" : "pass",
    },
    {
      id: "chk-db",
      label: "Kredensial DB tidak hardcoded",
      status: hasDbIssue ? "fail" : "pass",
    },
    {
      id: "chk-debug",
      label: hasGitIgnoreFile
        ? ".env sudah diabaikan di .gitignore"
        : "Mode debug nonaktif (DEBUG=false)",
      status: hasGitIgnoreFile
        ? hasGitIgnoreIssue
          ? "fail"
          : "pass"
        : hasDebugIssue
          ? "check"
          : "pass",
    },
    {
      id: "chk-docker",
      label: hasDockerFile
        ? "Dockerfile berjalan sebagai USER non-root"
        : "Container non-root (khusus Dockerfile)",
      status: hasDockerFile ? (hasRootIssue ? "check" : "pass") : "na",
    },
  ];
}

// ── Leak guard ──

/** Masks any secret-shaped value or PEM header in a single line of text. */
export function redactSecretsInLine(line: string): string {
  if (PEM_BEGIN_RE.test(line)) {
    return line.replace(PEM_BEGIN_RE, "***REDACTED***");
  }
  let masked = line;
  for (const matcher of SECRET_MATCHERS) {
    const before = masked;
    masked = masked.replace(matcher.regex, (...args: unknown[]) => {
      const hasGroups = typeof args[args.length - 1] === "object";
      const groupEnd = args.length - (hasGroups ? 3 : 2);
      const match = args.slice(0, groupEnd).map((part) => (part === undefined ? "" : String(part)));
      if (isPlaceholderValue(matcher.secretOf(match))) return match[0];
      if (matcher.accept && !matcher.accept(match, before)) return match[0];
      return matcher.mask(match);
    });
  }
  return masked;
}

/** True when text still contains a secret-shaped value (not a placeholder and not already masked). */
export function containsUnmaskedSecret(text: string): boolean {
  for (const matcher of SECRET_MATCHERS) {
    for (const found of text.matchAll(matcher.regex)) {
      const match = Array.from(found, (part) => part ?? "");
      if (isPlaceholderValue(matcher.secretOf(match))) continue;
      if (matcher.accept && !matcher.accept(match, text)) continue;
      return true;
    }
  }
  return PEM_BEGIN_RE.test(text);
}
