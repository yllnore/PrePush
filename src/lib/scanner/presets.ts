import type { FileTypeOption } from "./types";

// ── 3 One-Click Demo Presets (US-01) ──

export interface DemoPreset {
  id: "api-key-bocor" | "dockerfile-rawan" | "config-aman";
  label: string;
  mobileLabel: string;
  tone: "critical" | "warning" | "safe";
  fileName: string;
  fileType: Exclude<FileTypeOption, "auto">;
  content: string;
}

export const DEMO_PRESETS: DemoPreset[] = [
  {
    id: "api-key-bocor",
    label: "API Key Bocor",
    mobileLabel: "1. API Key Bocor (Skenario Kritis)",
    tone: "critical",
    fileName: ".env",
    fileType: ".env",
    content: [
      "APP_NAME=PrePushDemo",
      "OPENAI_API_KEY=sk-proj-9xK2mN8pQ4vL7wR1tY5zB3cF6hJ0kM2nP4qS8uV",
      "NEXT_PUBLIC_APP_URL=https://app.contoh.id",
      "",
      "DATABASE_URL=postgres://admin:S3cr3tPass2026@db.prod.internal:5432/app",
      "REDIS_HOST=127.0.0.1",
      "",
      "DEBUG=true",
      "NODE_ENV=production",
    ].join("\n"),
  },
  {
    id: "dockerfile-rawan",
    label: "Dockerfile Rawan",
    mobileLabel: "2. Dockerfile Rawan (Container)",
    tone: "warning",
    fileName: "Dockerfile",
    fileType: "Dockerfile",
    content: [
      "FROM node:latest",
      "WORKDIR /app",
      "COPY package*.json ./",
      "RUN npm ci --only=production",
      "COPY . .",
      "EXPOSE 3000",
      "# Tidak ada instruksi USER non-root",
      'CMD ["npm", "start"]',
    ].join("\n"),
  },
  {
    id: "config-aman",
    label: "Config Aman",
    mobileLabel: "3. Config Aman (Lolos Push)",
    tone: "safe",
    fileName: ".env.example",
    fileType: ".env",
    content: [
      "# Template konfigurasi aman untuk dibagikan ke repositori",
      "APP_NAME=PrePushDemo",
      "OPENAI_API_KEY=your_api_key_here",
      "DATABASE_URL=postgres://user:CHANGE_ME@localhost:5432/app_dev",
      "CORS_ORIGIN=https://app.contoh.id",
      "DEBUG=false",
      "NODE_ENV=production",
    ].join("\n"),
  },
];
