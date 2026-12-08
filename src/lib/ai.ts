import "server-only";
import { spawn } from "node:child_process";
import { existsSync } from "node:fs";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { extname, join } from "node:path";
import { GoogleGenAI } from "@google/genai";
import { z } from "zod";

/**
 * One entry point for every agent's model call: askJson(prompt, zodSchema, images).
 *
 * Providers are tried in order until one returns valid JSON:
 *   1. Gemini      when GEMINI_API_KEY is set. Tries GEMINI_MODEL, then GEMINI_FALLBACK_MODELS,
 *                  each with a hard timeout. After a failure Gemini is skipped for a cool-down
 *                  so a Gemini outage doesn't add a timeout to every call.
 *   2. Claude CLI  the locally installed Claude Code (`claude -p`), using its existing login,
 *                  so no API key is needed. Meant for local testing, not deployment.
 *   3. none        askJson returns null and every agent uses its rule-based fallback.
 * Set AI_PROVIDER=gemini | claude-cli | rules to use only that one.
 */

export type ImagePart = { mimeType: string; data: string }; // base64
export type Provider = "gemini" | "claude-cli" | "rules";

// ---------- provider selection ----------

const geminiKey = process.env.GEMINI_API_KEY;
const GEMINI_MODELS = [
  process.env.GEMINI_MODEL || "gemini-3.8-flash",
  ...(process.env.GEMINI_FALLBACK_MODELS ?? "gemini-3.5-flash").split(",").map((m) => m.trim()).filter(Boolean),
].filter((m, i, all) => all.indexOf(m) === i);
const GEMINI_TIMEOUT_MS = Number(process.env.GEMINI_TIMEOUT_MS || 15_000);
const GEMINI_COOLDOWN_MS = 60_000;
const gemini = geminiKey ? new GoogleGenAI({ apiKey: geminiKey }) : null;
let geminiDownUntil = 0;

const CLAUDE_MODEL = process.env.CLAUDE_MODEL || "haiku";
const CLAUDE_TIMEOUT_MS = Number(process.env.CLAUDE_TIMEOUT_MS || 90_000);

function findClaudeCli(): string | null {
  const explicit = process.env.CLAUDE_CLI_PATH;
  if (explicit) return existsSync(explicit) ? explicit : null;
  const candidates =
    process.platform === "win32"
      ? [join(process.env.APPDATA ?? "", "npm", "node_modules", "@anthropic-ai", "claude-code", "bin", "claude.exe")]
      : [
          join(process.env.HOME ?? "", ".local", "bin", "claude"),
          "/usr/local/bin/claude",
          "/opt/homebrew/bin/claude",
        ];
  return candidates.find((p) => existsSync(p)) ?? null;
}
const claudeCli = findClaudeCli();

function pickProviders(): Exclude<Provider, "rules">[] {
  const forced = process.env.AI_PROVIDER as Provider | undefined;
  if (forced === "rules") return [];
  if (forced === "gemini") return gemini ? ["gemini"] : [];
  if (forced === "claude-cli") return claudeCli ? ["claude-cli"] : [];
  return [...(gemini ? (["gemini"] as const) : []), ...(claudeCli ? (["claude-cli"] as const) : [])];
}
export const providers = pickProviders();
export const aiEnabled = () => providers.length > 0;

console.log(
  `[ai] providers: ${providers.length ? providers.join(" → ") : "none"} → rules` +
    (gemini ? ` | gemini models: ${GEMINI_MODELS.join(", ")}` : "") +
    (claudeCli ? ` | claude model: ${CLAUDE_MODEL}` : "")
);

// ---------- images ----------

export async function imageFromFile(file: File): Promise<ImagePart> {
  return { mimeType: file.type || "image/jpeg", data: Buffer.from(await file.arrayBuffer()).toString("base64") };
}

const MIME_BY_EXT: Record<string, string> = { ".png": "image/png", ".webp": "image/webp", ".gif": "image/gif" };

export async function imageFromUrl(url: string): Promise<ImagePart | null> {
  try {
    // Local DB stores photos under public/ and hands out root-relative URLs like /uploads/x.jpg.
    if (url.startsWith("/")) {
      const buf = await readFile(join(process.cwd(), "public", url.split("?")[0]));
      return { mimeType: MIME_BY_EXT[extname(url).toLowerCase()] ?? "image/jpeg", data: buf.toString("base64") };
    }
    const res = await fetch(url);
    if (!res.ok) return null;
    return {
      mimeType: res.headers.get("content-type") || "image/jpeg",
      data: Buffer.from(await res.arrayBuffer()).toString("base64"),
    };
  } catch {
    return null;
  }
}

// ---------- askJson ----------

/**
 * Ask the model for JSON and validate it with zod. Returns null on any failure so every
 * caller has a deterministic fallback; the demo never depends on a model being up.
 */
export async function askJson<T>(prompt: string, schema: z.ZodType<T>, images: ImagePart[] = []): Promise<T | null> {
  for (const p of providers) {
    if (p === "gemini") {
      if (Date.now() < geminiDownUntil) continue;
      for (const model of GEMINI_MODELS) {
        const out = await attempt(`gemini ${model}`, schema, () => callGemini(model, prompt, images));
        if (out !== null) return out;
      }
      geminiDownUntil = Date.now() + GEMINI_COOLDOWN_MS;
      console.warn(`[ai] gemini unavailable, skipping it for ${GEMINI_COOLDOWN_MS / 1000}s`);
    } else {
      const out = await attempt("claude-cli", schema, () => callClaudeCli(prompt, schema, images));
      if (out !== null) return out;
    }
  }
  return null;
}

async function attempt<T>(label: string, schema: z.ZodType<T>, call: () => Promise<unknown>): Promise<T | null> {
  const started = Date.now();
  try {
    const parsed = schema.safeParse(await call());
    if (!parsed.success) {
      console.warn(`[ai:${label}] schema mismatch`, parsed.error.issues.slice(0, 3));
      return null;
    }
    console.log(`[ai:${label}] ok in ${Date.now() - started} ms`);
    return parsed.data;
  } catch (err) {
    console.warn(`[ai:${label}] failed after ${Date.now() - started} ms:`, (err as Error).message.slice(0, 200));
    return null;
  }
}

async function callGemini(model: string, prompt: string, images: ImagePart[]): Promise<unknown> {
  const abort = new AbortController();
  const timer = setTimeout(() => abort.abort(), GEMINI_TIMEOUT_MS);
  try {
    const res = await Promise.race([
      gemini!.models.generateContent({
        model,
        contents: [{ role: "user", parts: [...images.map((img) => ({ inlineData: img })), { text: prompt }] }],
        config: { responseMimeType: "application/json", temperature: 0.2, abortSignal: abort.signal },
      }),
      new Promise<never>((_, reject) =>
        abort.signal.addEventListener("abort", () => reject(new Error(`timed out after ${GEMINI_TIMEOUT_MS} ms`)))
      ),
    ]);
    return JSON.parse(res.text ?? "");
  } finally {
    clearTimeout(timer);
  }
}

const EXT_BY_MIME: Record<string, string> = { "image/png": "png", "image/webp": "webp", "image/gif": "gif" };

async function callClaudeCli<T>(prompt: string, schema: z.ZodType<T>, images: ImagePart[]): Promise<unknown> {
  // Images go to a private temp dir; the CLI runs there with only the Read tool, so it can see
  // the photos and nothing else.
  const dir = await mkdtemp(join(tmpdir(), "lf-ai-"));
  try {
    const names: string[] = [];
    for (const [i, img] of images.entries()) {
      const name = `image-${i + 1}.${EXT_BY_MIME[img.mimeType] ?? "jpg"}`;
      await writeFile(join(dir, name), Buffer.from(img.data, "base64"));
      names.push(name);
    }
    const imageNote = names.length
      ? `Before answering, use the Read tool to look at these photos in the current directory, in order: ${names
          .map((n, i) => `image ${i + 1} = ./${n}`)
          .join(", ")}.\n\n`
      : "";
    const fullPrompt = `${imageNote}${prompt}\n\nAnswer only through the structured output. Do not ask questions.`;

    const jsonSchema = z.toJSONSchema(schema);
    delete (jsonSchema as Record<string, unknown>).$schema;

    const args = [
      "-p",
      "--output-format", "json",
      "--model", CLAUDE_MODEL,
      "--json-schema", JSON.stringify(jsonSchema),
      "--tools", names.length ? "Read" : "",
      "--strict-mcp-config",
      "--no-session-persistence",
    ];
    if (names.length) args.push("--allowedTools", "Read");

    const stdout = await run(claudeCli!, args, fullPrompt, dir);
    const out = JSON.parse(stdout);
    if (out.is_error) throw new Error(`claude: ${String(out.result).slice(0, 200)}`);
    if (out.structured_output !== undefined && out.structured_output !== null) return out.structured_output;
    return JSON.parse(String(out.result).replace(/^```(?:json)?\s*|\s*```$/g, ""));
  } finally {
    rm(dir, { recursive: true, force: true }).catch(() => {});
  }
}

function run(cmd: string, args: string[], input: string, cwd: string): Promise<string> {
  return new Promise((resolve, reject) => {
    // Drop vars that make the CLI think it is nested inside another Claude Code session.
    const env = { ...process.env };
    for (const k of Object.keys(env)) if (k.startsWith("CLAUDECODE") || k === "CLAUDE_CODE_ENTRYPOINT") delete env[k];

    const child = spawn(cmd, args, { cwd, env, windowsHide: true, stdio: ["pipe", "pipe", "pipe"] });
    let out = "";
    let err = "";
    const timer = setTimeout(() => {
      child.kill();
      reject(new Error(`timed out after ${CLAUDE_TIMEOUT_MS} ms`));
    }, CLAUDE_TIMEOUT_MS);
    child.stdout.on("data", (d) => (out += d));
    child.stderr.on("data", (d) => (err += d));
    child.on("error", (e) => {
      clearTimeout(timer);
      reject(e);
    });
    child.on("close", (code) => {
      clearTimeout(timer);
      if (code === 0) resolve(out);
      else reject(new Error(`exit ${code}: ${(err || out).slice(0, 300)}`));
    });
    child.stdin.end(input);
  });
}
