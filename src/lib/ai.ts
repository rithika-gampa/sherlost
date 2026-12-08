import "server-only";
import { spawn } from "node:child_process";
import { existsSync } from "node:fs";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { extname, join } from "node:path";
import { GoogleGenAI, ThinkingLevel, type ThinkingConfig } from "@google/genai";
import { z } from "zod";
import { shrinkBuffer, shrinkPhoto } from "./supabase";

/**
 * One entry point for every agent's model call: askJson(prompt, zodSchema, images).
 *
 * Providers:
 *   1. Gemini      when GEMINI_API_KEY is set. Tries GEMINI_MODEL, then GEMINI_FALLBACK_MODELS,
 *                  each with a short timeout and low "thinking" so a flash model answers in a few seconds.
 *   2. Claude CLI  the locally installed Claude Code (`claude -p`), using its existing login,
 *                  so no API key is needed. Meant for local testing, not deployment.
 *   3. none        askJson returns null and every agent uses its rule-based fallback.
 * Set AI_PROVIDER=gemini | claude-cli | rules to use only that one.
 *
 * Fail fast:
 *   - A provider/model that is overloaded (429/503), times out or can't be reached is skipped for a
 *     cool-down (AI_COOLDOWN_MS, default 60 s), so an outage costs one timeout, not one per call.
 *   - Hedging: when both providers exist, the Claude CLI starts as soon as Gemini has failed or after
 *     AI_HEDGE_MS (default 4 s) without an answer, whichever is first. The first valid answer wins and
 *     the other call is cancelled. Worst case is now ~hedge + CLI time instead of 2 × Gemini timeout + CLI.
 *   - Every call has an overall deadline (opts.deadlineMs, default 30 s) after which the caller gets
 *     null and uses its rules fallback.
 */

export type ImagePart = { mimeType: string; data: string }; // base64
export type Provider = "gemini" | "claude-cli" | "rules";
export type AskOptions = {
  /** Give up (return null) after this long. Default AI_DEADLINE_MS or 30 s. */
  deadlineMs?: number;
  /** Label for logs, e.g. "intake". */
  label?: string;
};

// ---------- configuration ----------

const num = (v: string | undefined, d: number) => (v && Number.isFinite(Number(v)) ? Number(v) : d);

const geminiKey = process.env.GEMINI_API_KEY;
const GEMINI_MODELS = [
  process.env.GEMINI_MODEL || "gemini-3.8-flash",
  ...(process.env.GEMINI_FALLBACK_MODELS ?? "gemini-3.5-flash").split(",").map((m) => m.trim()).filter(Boolean),
].filter((m, i, all) => all.indexOf(m) === i);
/** Per-model timeout. A healthy flash call with low thinking takes 1–5 s, with a photo too. */
const GEMINI_TIMEOUT_MS = num(process.env.GEMINI_TIMEOUT_MS, 9_000);
/** minimal | low | medium | high | off (thinkingBudget 0, 2.5 models) | default (send nothing). */
const GEMINI_THINKING = (process.env.GEMINI_THINKING || "low").toLowerCase();
const COOLDOWN_MS = num(process.env.AI_COOLDOWN_MS, 60_000);
const HEDGE_MS = num(process.env.AI_HEDGE_MS, 4_000);
const DEADLINE_MS = num(process.env.AI_DEADLINE_MS, 30_000);

const CLAUDE_MODEL = process.env.CLAUDE_MODEL || "haiku";
const CLAUDE_TIMEOUT_MS = num(process.env.CLAUDE_TIMEOUT_MS, 45_000);
const CLAUDE_MAX_PARALLEL = num(process.env.CLAUDE_MAX_PARALLEL, 3);

const g = globalThis as unknown as { __lfGemini?: GoogleGenAI };
const gemini = geminiKey ? (g.__lfGemini ??= new GoogleGenAI({ apiKey: geminiKey })) : null;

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
    (gemini ? ` | gemini models: ${GEMINI_MODELS.join(", ")} (timeout ${GEMINI_TIMEOUT_MS} ms)` : "") +
    (claudeCli ? ` | claude model: ${CLAUDE_MODEL}` : "") +
    (providers.length > 1 ? ` | hedge after ${HEDGE_MS} ms` : "")
);

// ---------- cool-downs ----------

/** key → time until which it is skipped. Keys: "gemini:<model>", "claude-cli". */
const downUntil = new Map<string, number>();
const isDown = (key: string) => (downUntil.get(key) ?? 0) > Date.now();
function coolDown(key: string, why: string, ms = COOLDOWN_MS) {
  downUntil.set(key, Date.now() + ms);
  console.warn(`[ai] ${key} ${why}: skipping it for ${Math.round(ms / 1000)} s`);
}

/** Errors that say "this provider is unavailable right now" (vs. a bad answer for this prompt). */
function isOutage(err: unknown): boolean {
  const e = err as { status?: number; code?: string | number; name?: string; message?: string };
  const status = Number(e?.status ?? e?.code);
  if ([408, 429, 500, 502, 503, 504].includes(status)) return true;
  const msg = String(e?.message ?? "");
  return /timed out|timeout|ETIMEDOUT|ECONNRESET|ECONNREFUSED|ENOTFOUND|EAI_AGAIN|fetch failed|overloaded|unavailable|RESOURCE_EXHAUSTED|\b(429|500|502|503|504)\b/i.test(msg);
}

// ---------- images ----------

export async function imageFromFile(file: File): Promise<ImagePart> {
  const photo = await shrinkPhoto(file);
  return { mimeType: photo.mimeType, data: photo.buffer.toString("base64") };
}

const MIME_BY_EXT: Record<string, string> = { ".png": "image/png", ".webp": "image/webp", ".gif": "image/gif" };

/** Matching compares one new photo against up to 3 others, so keep recent photos for a few minutes. */
const imageCache = new Map<string, { at: number; part: Promise<ImagePart | null> }>();
const IMAGE_TTL_MS = 5 * 60_000;
const IMAGE_CACHE_MAX = 24;

export function imageFromUrl(url: string): Promise<ImagePart | null> {
  const hit = imageCache.get(url);
  if (hit && Date.now() - hit.at < IMAGE_TTL_MS) return hit.part;
  const part = loadImage(url);
  imageCache.set(url, { at: Date.now(), part });
  part.then((p) => p === null && imageCache.delete(url));
  if (imageCache.size > IMAGE_CACHE_MAX) imageCache.delete(imageCache.keys().next().value!);
  return part;
}

async function loadImage(url: string): Promise<ImagePart | null> {
  try {
    // Local DB stores photos under public/ and hands out root-relative URLs like /uploads/x.jpg.
    let buf: Buffer;
    let mimeType: string;
    if (url.startsWith("/")) {
      buf = await readFile(join(process.cwd(), "public", url.split("?")[0]));
      mimeType = MIME_BY_EXT[extname(url).toLowerCase()] ?? "image/jpeg";
    } else {
      const res = await fetch(url, { signal: AbortSignal.timeout(6_000) });
      if (!res.ok) return null;
      buf = Buffer.from(await res.arrayBuffer());
      mimeType = res.headers.get("content-type") || "image/jpeg";
    }
    // Photos uploaded before resizing existed can be several MB: shrink before sending to a model.
    const small = await shrinkBuffer(buf, mimeType);
    return { mimeType: small.mimeType, data: small.buffer.toString("base64") };
  } catch {
    return null;
  }
}

// ---------- askJson ----------

/**
 * Ask the model for JSON and validate it with zod. Returns null on any failure so every
 * caller has a deterministic fallback; the demo never depends on a model being up.
 */
export async function askJson<T>(prompt: string, schema: z.ZodType<T>, images: ImagePart[] = [], opts: AskOptions = {}): Promise<T | null> {
  const useGemini = providers.includes("gemini") && GEMINI_MODELS.some((m) => !isDown(`gemini:${m}`));
  const useClaude = providers.includes("claude-cli") && !isDown("claude-cli");
  if (!useGemini && !useClaude) return null;

  const label = opts.label ? `${opts.label} ` : "";
  const started = Date.now();
  const deadline = opts.deadlineMs ?? DEADLINE_MS;
  const stop = new AbortController(); // cancels the losing call(s)

  return new Promise<T | null>((resolve) => {
    let settled = false;
    let running = 0;
    let claudeStarted = false;
    let hedgeTimer: ReturnType<typeof setTimeout> | undefined;

    const finish = (value: T | null, how: string) => {
      if (settled) return;
      settled = true;
      clearTimeout(hedgeTimer);
      clearTimeout(deadlineTimer);
      stop.abort();
      if (value === null) console.warn(`[ai] ${label}no answer (${how}) after ${Date.now() - started} ms: rules fallback`);
      resolve(value);
    };
    const deadlineTimer = setTimeout(() => finish(null, `deadline ${deadline} ms`), deadline);

    const lane = (run: () => Promise<T | null>, onFail?: () => void) => {
      running++;
      run()
        .then((out) => {
          running--;
          if (out !== null) return finish(out, "ok");
          onFail?.();
          if (running === 0) finish(null, "all providers failed");
        })
        .catch(() => {
          running--;
          onFail?.();
          if (running === 0) finish(null, "all providers failed");
        });
    };

    const startClaude = () => {
      if (claudeStarted || settled || !useClaude) return;
      claudeStarted = true;
      clearTimeout(hedgeTimer);
      lane(() => attempt(`${label}claude-cli`, "claude-cli", schema, () => callClaudeCli(prompt, schema, images, stop.signal)));
    };

    if (useGemini) {
      lane(async () => {
        for (const model of GEMINI_MODELS) {
          if (settled) return null;
          if (isDown(`gemini:${model}`)) continue;
          const out = await attempt(`${label}gemini ${model}`, `gemini:${model}`, schema, () => callGemini(model, prompt, images, stop.signal));
          if (out !== null) return out;
        }
        return null;
      }, startClaude);
      if (useClaude) hedgeTimer = setTimeout(startClaude, HEDGE_MS);
    } else {
      startClaude();
    }
  });
}

async function attempt<T>(label: string, key: string, schema: z.ZodType<T>, call: () => Promise<unknown>): Promise<T | null> {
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
    const msg = (err as Error)?.message ?? String(err);
    if (/aborted|cancelled/i.test(msg) && !/timed out/i.test(msg)) return null; // we cancelled it: the other provider won
    console.warn(`[ai:${label}] failed after ${Date.now() - started} ms:`, msg.slice(0, 200));
    if (isOutage(err)) coolDown(key, /429|RESOURCE_EXHAUSTED/i.test(msg) ? "rate-limited" : "unavailable");
    return null;
  }
}

// ---------- Gemini ----------

/** Models that rejected our thinking config (400): call them without it from then on. */
const noThinkingConfig = new Set<string>();

function thinkingFor(model: string): ThinkingConfig | undefined {
  if (noThinkingConfig.has(model) || GEMINI_THINKING === "default") return undefined;
  if (/gemini-(1|2\.0)/.test(model)) return undefined; // no thinking on these
  if (/gemini-2\.5/.test(model)) return { thinkingBudget: GEMINI_THINKING === "off" || GEMINI_THINKING === "minimal" ? (/pro/.test(model) ? 128 : 0) : 512 };
  const level = { minimal: ThinkingLevel.MINIMAL, off: ThinkingLevel.MINIMAL, low: ThinkingLevel.LOW, medium: ThinkingLevel.MEDIUM, high: ThinkingLevel.HIGH }[GEMINI_THINKING];
  return level ? { thinkingLevel: level } : undefined;
}

async function callGemini(model: string, prompt: string, images: ImagePart[], cancel: AbortSignal): Promise<unknown> {
  const abort = new AbortController();
  const onCancel = () => abort.abort(new Error("cancelled"));
  cancel.addEventListener("abort", onCancel);
  const timer = setTimeout(() => abort.abort(new Error(`timed out after ${GEMINI_TIMEOUT_MS} ms`)), GEMINI_TIMEOUT_MS);
  const once = async (thinkingConfig: ThinkingConfig | undefined) =>
    Promise.race([
      gemini!.models.generateContent({
        model,
        contents: [{ role: "user", parts: [...images.map((img) => ({ inlineData: img })), { text: prompt }] }],
        config: { responseMimeType: "application/json", temperature: 0.2, abortSignal: abort.signal, ...(thinkingConfig ? { thinkingConfig } : {}) },
      }),
      new Promise<never>((_, reject) => {
        if (abort.signal.aborted) reject(abort.signal.reason);
        abort.signal.addEventListener("abort", () => reject(abort.signal.reason));
      }),
    ]);
  try {
    const thinking = thinkingFor(model);
    let res;
    try {
      res = await once(thinking);
    } catch (err) {
      const e = err as { status?: number; message?: string };
      if (thinking && (e?.status === 400 || /\b400\b|INVALID_ARGUMENT/.test(String(e?.message))) && /think/i.test(String(e?.message))) {
        console.warn(`[ai] ${model} rejected the thinking config; retrying without it`);
        noThinkingConfig.add(model);
        res = await once(undefined);
      } else throw err;
    }
    return JSON.parse((res.text ?? "").replace(/^```(?:json)?\s*|\s*```$/g, ""));
  } finally {
    clearTimeout(timer);
    cancel.removeEventListener("abort", onCancel);
  }
}

// ---------- Claude CLI ----------

const EXT_BY_MIME: Record<string, string> = { "image/png": "png", "image/webp": "webp", "image/gif": "gif" };

let cliRunning = 0;
const cliQueue: (() => void)[] = [];
async function cliSlot<T>(fn: () => Promise<T>): Promise<T> {
  if (cliRunning >= CLAUDE_MAX_PARALLEL) await new Promise<void>((r) => cliQueue.push(r));
  cliRunning++;
  try {
    return await fn();
  } finally {
    cliRunning--;
    cliQueue.shift()?.();
  }
}

async function callClaudeCli<T>(prompt: string, schema: z.ZodType<T>, images: ImagePart[], cancel: AbortSignal): Promise<unknown> {
  return cliSlot(async () => {
    if (cancel.aborted) throw new Error("cancelled");
    // Images go to a private temp dir; the CLI runs there with only the Read tool, so it can see
    // the photos and nothing else.
    const dir = await mkdtemp(join(tmpdir(), "lf-ai-"));
    try {
      const names = images.map((img, i) => `image-${i + 1}.${EXT_BY_MIME[img.mimeType] ?? "jpg"}`);
      await Promise.all(images.map((img, i) => writeFile(join(dir, names[i]), Buffer.from(img.data, "base64"))));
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

      const stdout = await run(claudeCli!, args, fullPrompt, dir, cancel);
      const out = JSON.parse(stdout);
      if (out.is_error) throw new Error(`claude: ${String(out.result).slice(0, 200)}`);
      if (out.structured_output !== undefined && out.structured_output !== null) return out.structured_output;
      return JSON.parse(String(out.result).replace(/^```(?:json)?\s*|\s*```$/g, ""));
    } finally {
      rm(dir, { recursive: true, force: true }).catch(() => {});
    }
  });
}

function run(cmd: string, args: string[], input: string, cwd: string, cancel: AbortSignal): Promise<string> {
  return new Promise((resolve, reject) => {
    // Drop vars that make the CLI think it is nested inside another Claude Code session.
    const env = { ...process.env };
    for (const k of Object.keys(env)) if (k.startsWith("CLAUDECODE") || k === "CLAUDE_CODE_ENTRYPOINT") delete env[k];

    const child = spawn(cmd, args, { cwd, env, windowsHide: true, stdio: ["pipe", "pipe", "pipe"] });
    let out = "";
    let err = "";
    const done = () => {
      clearTimeout(timer);
      cancel.removeEventListener("abort", onCancel);
    };
    const timer = setTimeout(() => {
      child.kill();
      reject(new Error(`timed out after ${CLAUDE_TIMEOUT_MS} ms`));
    }, CLAUDE_TIMEOUT_MS);
    const onCancel = () => {
      child.kill();
      done();
      reject(new Error("cancelled"));
    };
    cancel.addEventListener("abort", onCancel);
    child.stdout.on("data", (d) => (out += d));
    child.stderr.on("data", (d) => (err += d));
    child.on("error", (e) => {
      done();
      reject(e);
    });
    child.on("close", (code) => {
      done();
      if (code === 0) resolve(out);
      else reject(new Error(`exit ${code}: ${(err || out).slice(0, 300)}`));
    });
    child.stdin.on("error", () => {}); // child killed before reading stdin
    child.stdin.end(input);
  });
}
