import "dotenv/config";
import express from "express";
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";
import { GoogleGenAI } from "@google/genai";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.env.PORT) || 3000;
const IS_PROD = process.env.NODE_ENV === "production";

interface HelperTaskContext {
  title: string;
  subject: string;
  dueDate: string;
  priority: "low" | "medium" | "high";
  estimatedMinutes: number;
  completed: boolean;
}

interface HelperHistoryItem {
  role: "user" | "assistant";
  text: string;
}

interface SuggestedTask {
  title: string;
  subject: string;
  estimatedMinutes: number;
}

interface HelperResponseBody {
  reply: string;
  suggestedTasks: SuggestedTask[];
}

function getGeminiClient(): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) {
    return null;
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: { headers: { "User-Agent": "aistudio-build" } },
  });
}

interface PublicSupabaseConfig {
  url: string;
  publishableKey: string;
}

function isLikelySecretKey(key: string): boolean {
  if (key.startsWith("sb_secret_")) {
    return true;
  }
  const parts = key.split(".");
  if (parts.length === 3) {
    try {
      const payload = JSON.parse(Buffer.from(parts[1], "base64url").toString("utf8")) as {
        role?: string;
      };
      if (payload?.role === "service_role") {
        return true;
      }
    } catch {
      // Not a standard JWT payload; allow non-secret opaque publishable keys.
    }
  }
  return false;
}

function getPublicSupabaseConfig(): {
  config: PublicSupabaseConfig | null;
  error?: string;
} {
  const url = (process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL || "").trim();
  const publishableKey = (
    process.env.SUPABASE_PUBLISHABLE_KEY ||
    process.env.SUPABASE_ANON_KEY ||
    process.env.VITE_SUPABASE_PUBLISHABLE_KEY ||
    process.env.VITE_SUPABASE_ANON_KEY ||
    ""
  ).trim();

  if (!url || !publishableKey) {
    return {
      config: null,
      error:
        "Supabase credentials are missing. Add SUPABASE_URL and SUPABASE_PUBLISHABLE_KEY in Settings > Secrets.",
    };
  }

  let parsedUrl: URL;
  try {
    parsedUrl = new URL(url);
  } catch {
    return {
      config: null,
      error: "SUPABASE_URL is not a valid URL. Use your full https://<project-ref>.supabase.co URL.",
    };
  }

  if (parsedUrl.protocol !== "https:" && parsedUrl.protocol !== "http:") {
    return {
      config: null,
      error: "SUPABASE_URL must start with https:// (or http:// for local development).",
    };
  }

  if (isLikelySecretKey(publishableKey)) {
    return {
      config: null,
      error:
        "Refusing to expose a secret/service-role key. Use your Supabase Publishable (or anon) key in SUPABASE_PUBLISHABLE_KEY.",
    };
  }

  return {
    config: {
      url: parsedUrl.origin,
      publishableKey,
    },
  };
}

function getServerSupabaseClient(): { client: SupabaseClient | null; error?: string } {
  const { config, error } = getPublicSupabaseConfig();
  if (!config) {
    return { client: null, error };
  }
  const client = createClient(config.url, config.publishableKey, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
    },
    global: {
      headers: {
        apikey: config.publishableKey,
      },
    },
  });
  return { client };
}

interface SupabaseTaskRow {
  id: string;
  title: string;
  subject: string | null;
  description: string | null;
  due_date: string | null;
  estimated_minutes: number | null;
  priority: string | null;
  status: string | null;
  completed_at: string | null;
  created_at: string | null;
}

interface AppTask {
  id: string;
  title: string;
  subject: string;
  dueDate: string;
  priority: "low" | "medium" | "high";
  estimatedMinutes: number;
  notes: string;
  completed: boolean;
  completedAt: string | null;
  createdAt: string;
}

function getSupabaseHeaders(publishableKey: string, extra?: Record<string, string>): Record<string, string> {
  const headers: Record<string, string> = {
    apikey: publishableKey,
    Accept: "application/json",
    "Accept-Profile": "public",
    ...extra,
  };
  // Legacy anon JWT keys expect Authorization Bearer; opaque sb_publishable_* keys only need apikey.
  if (publishableKey.split(".").length === 3) {
    headers.Authorization = `Bearer ${publishableKey}`;
  }
  return headers;
}

function extractSupabaseError(bodyText: string, fallback: string): string {
  const trimmed = bodyText.trim();
  if (!trimmed) return fallback;
  try {
    const parsed = JSON.parse(trimmed) as {
      message?: string;
      hint?: string;
      details?: string;
    };
    const parts: string[] = [];
    if (typeof parsed.message === "string" && parsed.message.trim()) {
      parts.push(parsed.message.trim());
    }
    if (typeof parsed.hint === "string" && parsed.hint.trim()) {
      parts.push(parsed.hint.trim());
    }
    if (parts.length > 0) {
      return parts.join(" — ");
    }
  } catch {
    // Non-JSON response body
  }
  return trimmed;
}

function mapRowToTask(row: SupabaseTaskRow): AppTask {
  const priority: AppTask["priority"] =
    row.priority === "high" || row.priority === "low" ? row.priority : "medium";
  const mins = Number(row.estimated_minutes);
  const completed = row.status === "completed";
  return {
    id: String(row.id),
    title: typeof row.title === "string" ? row.title : "",
    subject: typeof row.subject === "string" && row.subject.trim() ? row.subject : "General",
    dueDate: typeof row.due_date === "string" ? row.due_date : "",
    priority,
    estimatedMinutes: Number.isFinite(mins) ? Math.min(Math.max(Math.round(mins), 5), 240) : 25,
    notes: typeof row.description === "string" ? row.description : "",
    completed,
    completedAt: row.completed_at ?? null,
    createdAt: row.created_at ?? new Date().toISOString(),
  };
}

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const DATE_REGEX = /^\d{4}-\d{2}-\d{2}$/;

function sanitizeTasks(raw: unknown): HelperTaskContext[] {
  if (!Array.isArray(raw)) {
    return [];
  }
  return raw
    .slice(0, 20)
    .filter((item): item is Record<string, unknown> => typeof item === "object" && item !== null)
    .map((item) => {
      const priority: HelperTaskContext["priority"] =
        item.priority === "high" || item.priority === "low" ? item.priority : "medium";
      const mins = Number(item.estimatedMinutes);
      return {
        title: typeof item.title === "string" ? item.title.trim().slice(0, 140) : "",
        subject: typeof item.subject === "string" ? item.subject.trim().slice(0, 60) : "General",
        dueDate: typeof item.dueDate === "string" ? item.dueDate.trim().slice(0, 20) : "",
        priority,
        estimatedMinutes: Number.isFinite(mins) ? Math.min(Math.max(Math.round(mins), 5), 240) : 30,
        completed: Boolean(item.completed),
      };
    })
    .filter((t) => t.title.length > 0);
}

function sanitizeHistory(raw: unknown): HelperHistoryItem[] {
  if (!Array.isArray(raw)) {
    return [];
  }
  return raw
    .slice(-8)
    .filter((item): item is Record<string, unknown> => typeof item === "object" && item !== null)
    .map((item) => ({
      role: item.role === "assistant" ? ("assistant" as const) : ("user" as const),
      text: typeof item.text === "string" ? item.text.trim().slice(0, 1200) : "",
    }))
    .filter((item) => item.text.length > 0);
}

function formatTaskSummary(tasks: HelperTaskContext[], todayStr: string): string {
  const openTasks = tasks.filter((t) => !t.completed);
  if (openTasks.length === 0) {
    return "The student currently has no open tasks in their planner.";
  }
  const lines = openTasks.map((t) => {
    const dueLabel = t.dueDate ? `due ${t.dueDate}` : "no due date";
    return `- "${t.title}" (${t.subject}, ${t.priority} priority, ${dueLabel}, ~${t.estimatedMinutes} min)`;
  });
  return `Today's date is ${todayStr}. Here are the student's current open tasks:\n${lines.join("\n")}`;
}

function parseHelperJson(rawText: string | undefined): HelperResponseBody {
  const trimmed = rawText?.trim() ?? "";
  if (!trimmed) {
    return {
      reply: "I didn't receive a clear answer that time. Please try asking your question in a slightly different way.",
      suggestedTasks: [],
    };
  }
  try {
    const parsed = JSON.parse(trimmed) as Record<string, unknown>;
    const reply =
      typeof parsed.reply === "string" && parsed.reply.trim().length > 0
        ? parsed.reply.trim()
        : trimmed;
    const rawSuggestions = Array.isArray(parsed.suggestedTasks) ? parsed.suggestedTasks : [];
    const suggestedTasks: SuggestedTask[] = rawSuggestions
      .slice(0, 4)
      .filter((s): s is Record<string, unknown> => typeof s === "object" && s !== null)
      .map((s) => {
        const mins = Number(s.estimatedMinutes);
        return {
          title: typeof s.title === "string" ? s.title.trim().slice(0, 120) : "",
          subject: typeof s.subject === "string" ? s.subject.trim().slice(0, 50) : "General",
          estimatedMinutes: Number.isFinite(mins) ? Math.min(Math.max(Math.round(mins), 10), 180) : 25,
        };
      })
      .filter((s) => s.title.length > 0);
    return { reply, suggestedTasks };
  } catch {
    return { reply: trimmed, suggestedTasks: [] };
  }
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: "64kb" }));

  // Returns ONLY the public Supabase Project URL and Publishable/Anon key.
  // Secret or service-role keys are blocked and never sent to the browser.
  app.get("/api/supabase-config", (_req, res) => {
    const { config, error } = getPublicSupabaseConfig();
    if (!config) {
      res.status(200).json({ configured: false, error });
      return;
    }
    res.status(200).json({
      configured: true,
      url: config.url,
      publishableKey: config.publishableKey,
    });
  });

  app.get("/api/supabase/health", async (_req, res) => {
    const { config, error } = getPublicSupabaseConfig();
    if (!config) {
      res.status(503).json({ ok: false, error });
      return;
    }
    const { client } = getServerSupabaseClient();
    if (!client) {
      res.status(503).json({ ok: false, error: "Could not initialize Supabase client." });
      return;
    }
    try {
      const response = await fetch(`${config.url}/rest/v1/tasks?select=id&limit=1`, {
        method: "GET",
        headers: getSupabaseHeaders(config.publishableKey),
      });
      if (!response.ok) {
        const bodyText = await response.text().catch(() => "");
        res.status(502).json({
          ok: false,
          status: response.status,
          error: extractSupabaseError(bodyText, `Supabase responded with HTTP ${response.status}.`),
        });
        return;
      }
      res.status(200).json({ ok: true, url: config.url, table: "public.tasks" });
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : "Could not reach Supabase.";
      res.status(502).json({ ok: false, error: message });
    }
  });

  app.get("/api/tasks", async (_req, res) => {
    const { config, error } = getPublicSupabaseConfig();
    if (!config) {
      res.status(503).json({
        configured: false,
        source: "supabase",
        error: error || "Supabase environment variables (SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY) are missing.",
      });
      return;
    }
    try {
      const response = await fetch(
        `${config.url}/rest/v1/tasks?select=id,title,subject,description,due_date,estimated_minutes,priority,status,completed_at,created_at&order=created_at.desc&limit=500`,
        {
          method: "GET",
          headers: getSupabaseHeaders(config.publishableKey),
        }
      );
      if (!response.ok) {
        const bodyText = await response.text().catch(() => "");
        console.error("Supabase GET /tasks failed:", response.status, bodyText);
        res.status(502).json({
          configured: true,
          error: extractSupabaseError(bodyText, "Could not load tasks from Supabase."),
        });
        return;
      }
      const rows = (await response.json()) as SupabaseTaskRow[];
      const tasks = Array.isArray(rows) ? rows.map(mapRowToTask) : [];
      res.status(200).json({ configured: true, source: "supabase", tasks });
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : "Could not reach Supabase.";
      res.status(502).json({ configured: true, error: message });
    }
  });

  app.post("/api/tasks", async (req, res) => {
    const { config, error } = getPublicSupabaseConfig();
    if (!config) {
      res.status(503).json({ error });
      return;
    }
    const title = typeof req.body?.title === "string" ? req.body.title.trim().slice(0, 140) : "";
    if (!title) {
      res.status(400).json({ error: "Please provide a task title." });
      return;
    }
    const subject =
      typeof req.body?.subject === "string" && req.body.subject.trim()
        ? req.body.subject.trim().slice(0, 60)
        : "General";
    const description =
      typeof req.body?.notes === "string"
        ? req.body.notes.trim().slice(0, 400)
        : typeof req.body?.description === "string"
          ? req.body.description.trim().slice(0, 400)
          : "";
    const rawDue = typeof req.body?.dueDate === "string" ? req.body.dueDate.trim() : req.body?.due_date;
    const dueDate = typeof rawDue === "string" && DATE_REGEX.test(rawDue) ? rawDue : null;
    const priority: AppTask["priority"] =
      req.body?.priority === "high" || req.body?.priority === "low" ? req.body.priority : "medium";
    const rawMins = Number(req.body?.estimatedMinutes ?? req.body?.estimated_minutes ?? 25);
    const estimatedMinutes = Number.isFinite(rawMins)
      ? Math.min(Math.max(Math.round(rawMins), 5), 240)
      : 25;
    const status = req.body?.completed === true || req.body?.status === "completed" ? "completed" : "pending";

    // Only send the existing task columns. Let Supabase generate `id` and leave `user_id` as NULL.
    const insertPayload = {
      title,
      subject,
      description,
      due_date: dueDate,
      estimated_minutes: estimatedMinutes,
      priority,
      status,
    };

    try {
      const response = await fetch(`${config.url}/rest/v1/tasks`, {
        method: "POST",
        headers: getSupabaseHeaders(config.publishableKey, {
          "Content-Type": "application/json",
          "Content-Profile": "public",
          Prefer: "return=representation",
        }),
        body: JSON.stringify(insertPayload),
      });
      if (!response.ok) {
        const bodyText = await response.text().catch(() => "");
        console.error("Supabase POST /tasks failed:", response.status, bodyText);
        res.status(502).json({
          error: extractSupabaseError(bodyText, "Could not save task to Supabase."),
        });
        return;
      }
      const rows = (await response.json()) as SupabaseTaskRow[];
      const firstRow = Array.isArray(rows) ? rows[0] : null;
      if (!firstRow || !firstRow.id) {
        res.status(502).json({
          error: "Supabase did not confirm the inserted task row. Check your table permissions and RLS policies.",
        });
        return;
      }
      const created = mapRowToTask(firstRow);
      res.status(201).json({ task: created });
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : "Could not reach Supabase.";
      res.status(502).json({ error: message });
    }
  });

  app.patch("/api/tasks/:id", async (req, res) => {
    const { config, error } = getPublicSupabaseConfig();
    if (!config) {
      res.status(503).json({ error });
      return;
    }
    const id = String(req.params.id || "").trim();
    if (!UUID_REGEX.test(id)) {
      res.status(400).json({ error: "Invalid task ID." });
      return;
    }

    const patch: Record<string, unknown> = {};
    if (typeof req.body?.title === "string") {
      const title = req.body.title.trim().slice(0, 140);
      if (!title) {
        res.status(400).json({ error: "Task title cannot be empty." });
        return;
      }
      patch.title = title;
    }
    if (typeof req.body?.subject === "string") {
      patch.subject = req.body.subject.trim().slice(0, 60) || "General";
    }
    if (typeof req.body?.notes === "string") {
      patch.description = req.body.notes.trim().slice(0, 400);
    } else if (typeof req.body?.description === "string") {
      patch.description = req.body.description.trim().slice(0, 400);
    }
    if (req.body?.dueDate !== undefined || req.body?.due_date !== undefined) {
      const rawDue = req.body?.dueDate ?? req.body?.due_date;
      patch.due_date = typeof rawDue === "string" && DATE_REGEX.test(rawDue) ? rawDue : null;
    }
    if (req.body?.priority === "high" || req.body?.priority === "medium" || req.body?.priority === "low") {
      patch.priority = req.body.priority;
    }
    if (req.body?.estimatedMinutes !== undefined || req.body?.estimated_minutes !== undefined) {
      const mins = Number(req.body?.estimatedMinutes ?? req.body?.estimated_minutes);
      if (Number.isFinite(mins)) {
        patch.estimated_minutes = Math.min(Math.max(Math.round(mins), 5), 240);
      }
    }
    if (typeof req.body?.completed === "boolean") {
      patch.status = req.body.completed ? "completed" : "pending";
      patch.completed_at = req.body.completed ? new Date().toISOString() : null;
    } else if (req.body?.status === "completed" || req.body?.status === "pending") {
      patch.status = req.body.status;
      patch.completed_at = req.body.status === "completed" ? new Date().toISOString() : null;
    }

    if (Object.keys(patch).length === 0) {
      res.status(400).json({ error: "No valid task fields to update." });
      return;
    }

    try {
      const response = await fetch(
        `${config.url}/rest/v1/tasks?id=eq.${encodeURIComponent(id)}`,
        {
          method: "PATCH",
          headers: getSupabaseHeaders(config.publishableKey, {
            "Content-Type": "application/json",
            "Content-Profile": "public",
            Prefer: "return=representation",
          }),
          body: JSON.stringify(patch),
        }
      );
      if (!response.ok) {
        const bodyText = await response.text().catch(() => "");
        console.error("Supabase PATCH /tasks failed:", response.status, bodyText);
        res.status(502).json({
          error: extractSupabaseError(bodyText, "Could not update task in Supabase."),
        });
        return;
      }
      const rows = (await response.json()) as SupabaseTaskRow[];
      const updated = Array.isArray(rows) && rows[0] ? mapRowToTask(rows[0]) : null;
      if (!updated) {
        res.status(404).json({ error: "Task not found or permission denied for updating this task." });
        return;
      }
      res.status(200).json({ task: updated });
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : "Could not reach Supabase.";
      res.status(502).json({ error: message });
    }
  });

  app.delete("/api/tasks/:id", async (req, res) => {
    const { config, error } = getPublicSupabaseConfig();
    if (!config) {
      res.status(503).json({ error });
      return;
    }
    const id = String(req.params.id || "").trim();
    if (!UUID_REGEX.test(id)) {
      res.status(400).json({ error: "Invalid task ID." });
      return;
    }
    try {
      const response = await fetch(
        `${config.url}/rest/v1/tasks?id=eq.${encodeURIComponent(id)}`,
        {
          method: "DELETE",
          headers: getSupabaseHeaders(config.publishableKey, {
            "Content-Profile": "public",
            Prefer: "return=representation",
          }),
        }
      );
      if (!response.ok) {
        const bodyText = await response.text().catch(() => "");
        console.error("Supabase DELETE /tasks failed:", response.status, bodyText);
        res.status(502).json({
          error: extractSupabaseError(bodyText, "Could not delete task from Supabase."),
        });
        return;
      }
      res.status(200).json({ ok: true });
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : "Could not reach Supabase.";
      res.status(502).json({ error: message });
    }
  });

  // Safe outbound test proxy to Postman Echo without forwarding any hardcoded session cookies.
  app.get("/api/echo", async (_req, res) => {
    try {
      const response = await fetch("https://postman-echo.com/get", {
        method: "GET",
        headers: { Accept: "application/json" },
      });
      const data = await response.json().catch(() => null);
      if (!response.ok) {
        res.status(502).json({ ok: false, status: response.status, error: "Postman Echo returned an error." });
        return;
      }
      res.status(200).json({ ok: true, echo: data });
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : "Could not reach postman-echo.com.";
      res.status(502).json({ ok: false, error: message });
    }
  });

  app.post("/api/helper", async (req, res) => {
    const message = typeof req.body?.message === "string" ? req.body.message.trim() : "";
    if (!message) {
      res.status(400).json({ error: "Please type a question for the study helper." });
      return;
    }
    if (message.length > 2000) {
      res.status(400).json({ error: "Your question is a little too long. Please keep it under 2,000 characters." });
      return;
    }

    const ai = getGeminiClient();
    if (!ai) {
      res.status(503).json({
        error: "The study helper is not configured yet. Please check your API key in Settings > Secrets.",
      });
      return;
    }

    const includeTasks = req.body?.includeTasks !== false;
    const tasks = includeTasks ? sanitizeTasks(req.body?.tasks) : [];
    const history = sanitizeHistory(req.body?.history);
    const todayStr =
      typeof req.body?.today === "string" && /^\d{4}-\d{2}-\d{2}$/.test(req.body.today)
        ? req.body.today
        : new Date().toISOString().slice(0, 10);

    const historyBlock =
      history.length > 0
        ? `Recent conversation:\n${history
            .map((h) => `${h.role === "user" ? "Student" : "Helper"}: ${h.text}`)
            .join("\n")}\n\n`
        : "";

    const taskBlock = includeTasks
      ? `${formatTaskSummary(tasks, todayStr)}\n\n`
      : `Today's date is ${todayStr}. (The student chose not to share their task list for this question.)\n\n`;

    const prompt = `${taskBlock}${historyBlock}Student's new question: ${message}`;

    const systemInstruction = [
      "You are a calm, encouraging, plain-spoken study helper inside ClearDay, a personal study planner for students.",
      "Keep your answers clear, well-structured, and easy to read (about 2 to 4 short paragraphs or a simple numbered plan—never overwhelming walls of text).",
      "Use warm everyday language without jargon, emojis, or markdown clutter (plain sentences and simple numbered lines like '1. ...' are best).",
      "Never mention group study, chat rooms, payments, subscriptions, or external apps.",
      "When it makes sense to turn your advice into concrete action steps the student can save into their planner, include 1 to 4 concise items in suggestedTasks (each with a short title, a clear subject, and a realistic estimatedMinutes between 10 and 120). If the student is just asking a concept explanation or casual question, suggestedTasks can be an empty array.",
    ].join(" ");

    try {
      const interaction = await ai.interactions.create({
        model: "gemini-helium",
        input: prompt,
        system_instruction: systemInstruction,
        generation_config: {
          thinking_level: "low",
        },
        store: false,
        response_format: {
          type: "text",
          mime_type: "application/json",
          schema: {
            type: "object",
            properties: {
              reply: {
                type: "string",
                description: "The calm, encouraging, easy-to-read study helper response in plain text.",
              },
              suggestedTasks: {
                type: "array",
                description: "Optional 0 to 4 concrete study tasks the student can add to their task list.",
                items: {
                  type: "object",
                  properties: {
                    title: { type: "string", description: "Short clear action title." },
                    subject: { type: "string", description: "Subject name such as Math, Biology, History, or Study Skills." },
                    estimatedMinutes: { type: "integer", description: "Estimated study duration in minutes (10 to 120)." },
                  },
                  required: ["title", "subject", "estimatedMinutes"],
                },
              },
            },
            required: ["reply", "suggestedTasks"],
          },
        },
      });

      const result = parseHelperJson(interaction.output_text);
      res.json(result);
    } catch (error: unknown) {
      const errObj = error as { status?: number; message?: string };
      const status = typeof errObj?.status === "number" ? errObj.status : 500;
      const rawMessage = errObj?.message ?? "";
      console.error("Study helper request failed:", status, rawMessage);

      if (status === 400 && rawMessage.includes("API_KEY_INVALID")) {
        res.status(401).json({
          error: "Your API key looks invalid. Please check it in Settings > Secrets.",
        });
        return;
      }
      if (status === 403) {
        res.status(403).json({
          error: "Access to the study helper was denied. Please check your API key in Settings > Secrets.",
        });
        return;
      }
      if (status === 429) {
        res.status(429).json({
          error: "The study helper is busy right now or has reached its limit. Please try again in a moment.",
        });
        return;
      }
      res.status(502).json({
        error: "Could not reach the study helper right now. Please try again in a moment.",
      });
    }
  });

  if (!IS_PROD) {
    const { createServer: createViteServer } = await import("vite");
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, "dist");
    if (fs.existsSync(distDir)) {
      app.use(express.static(distDir));
      app.get("*", (_req, res) => {
        res.sendFile(path.join(distDir, "index.html"));
      });
    }
  }

  app.listen(PORT, "0.0.0.0", () => {
    console.log(`ClearDay server listening on http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error("Failed to start ClearDay server:", err);
  process.exit(1);
});
