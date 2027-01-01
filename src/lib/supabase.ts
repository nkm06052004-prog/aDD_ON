import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import type { StudyTask, TaskPriority } from "../types";

interface PublicSupabaseConfig {
  url: string;
  publishableKey: string;
  source: "vite-env" | "server-config";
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

export interface TaskMutationInput {
  title: string;
  subject: string;
  notes: string;
  dueDate: string;
  estimatedMinutes: number;
  priority: TaskPriority;
  status?: "pending" | "completed";
}

let cachedClient: SupabaseClient | null = null;
let cachedConfig: PublicSupabaseConfig | null = null;
let pendingInit: Promise<{
  client: SupabaseClient | null;
  config: PublicSupabaseConfig | null;
  error?: string;
}> | null = null;

function isLikelySecretKey(key: string): boolean {
  if (key.startsWith("sb_secret_")) {
    return true;
  }
  const parts = key.split(".");
  if (parts.length === 3) {
    try {
      const normalized = parts[1].replace(/-/g, "+").replace(/_/g, "/");
      const payload = JSON.parse(window.atob(normalized)) as { role?: string };
      if (payload?.role === "service_role") {
        return true;
      }
    } catch {
      // Allow opaque publishable keys.
    }
  }
  return false;
}

function validateUrl(raw: string): string | null {
  try {
    const parsed = new URL(raw);
    if (parsed.protocol !== "https:" && parsed.protocol !== "http:") {
      return null;
    }
    return parsed.origin;
  } catch {
    return null;
  }
}

function buildClient(config: PublicSupabaseConfig): SupabaseClient | null {
  const origin = validateUrl(config.url.trim());
  const key = config.publishableKey.trim();
  if (!origin || !key) {
    console.error("[Supabase] Invalid URL or missing publishable key.", {
      urlProvided: Boolean(config.url.trim()),
      urlValid: Boolean(origin),
      keyProvided: Boolean(key),
    });
    return null;
  }
  if (isLikelySecretKey(key)) {
    console.error(
      "[Supabase] Refusing to use a secret/service-role key in browser code. Use SUPABASE_PUBLISHABLE_KEY (sb_publishable_...) or your anon key."
    );
    return null;
  }
  return createClient(origin, key, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
    },
    global: {
      headers: {
        apikey: key,
      },
    },
  });
}

function cleanEnvValue(value: string | undefined): string {
  return (value ?? "").trim().replace(/^["']+|["']+$/g, "").trim();
}

function readViteConfig(): PublicSupabaseConfig | null {
  const url = cleanEnvValue(import.meta.env.VITE_SUPABASE_URL as string | undefined);
  const publishableKey = cleanEnvValue(
    (import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY as string | undefined) ||
      (import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined)
  );

  if (!url || !publishableKey) {
    return null;
  }
  return { url, publishableKey, source: "vite-env" };
}

function mapRowToTask(row: SupabaseTaskRow): StudyTask {
  const priority: TaskPriority =
    row.priority === "high" || row.priority === "low" ? row.priority : "medium";
  const mins = Number(row.estimated_minutes);
  return {
    id: String(row.id),
    title: typeof row.title === "string" ? row.title : "",
    subject: typeof row.subject === "string" && row.subject.trim() ? row.subject : "General",
    dueDate: typeof row.due_date === "string" ? row.due_date : "",
    priority,
    estimatedMinutes: Number.isFinite(mins) ? Math.min(Math.max(Math.round(mins), 5), 240) : 25,
    notes: typeof row.description === "string" ? row.description : "",
    completed: row.status === "completed",
    completedAt: row.completed_at ?? null,
    createdAt: row.created_at ?? new Date().toISOString(),
  };
}

function formatSupabaseError(
  error: { message?: string; hint?: string | null; code?: string } | null | undefined,
  fallback: string
): string {
  if (!error) return fallback;
  const parts: string[] = [];
  if (error.message && error.message.trim()) {
    parts.push(error.message.trim());
  }
  if (error.hint && error.hint.trim()) {
    parts.push(error.hint.trim());
  }
  return parts.length > 0 ? parts.join(" — ") : fallback;
}

/**
 * Resolves the Supabase client from build-time Vite env vars first
 * (for GitHub Pages / static deployments), then falls back to `/api/supabase-config`
 * (for full-stack AI Studio preview where Secrets are injected on the server).
 */
export async function getSupabaseClientWithStatus(): Promise<{
  client: SupabaseClient | null;
  config: PublicSupabaseConfig | null;
  error?: string;
}> {
  if (cachedClient && cachedConfig) {
    return { client: cachedClient, config: cachedConfig };
  }
  if (pendingInit) {
    return pendingInit;
  }

  pendingInit = (async () => {
    const viteConfig = readViteConfig();
    if (viteConfig) {
      const client = buildClient(viteConfig);
      if (client) {
        cachedClient = client;
        cachedConfig = viteConfig;
        return { client, config: viteConfig };
      }
      return {
        client: null,
        config: null,
        error:
          "Invalid Supabase build configuration. Check SUPABASE_URL / VITE_SUPABASE_URL and SUPABASE_PUBLISHABLE_KEY / VITE_SUPABASE_PUBLISHABLE_KEY.",
      };
    }

    // No build-time env vars present — try runtime server endpoint (AI Studio preview).
    try {
      const response = await fetch("/api/supabase-config", { cache: "no-store" });
      const contentType = response.headers.get("content-type") || "";

      if (!response.ok || !contentType.includes("application/json")) {
        const message =
          "Supabase environment variables are missing in this deployed build. Set VITE_SUPABASE_URL and VITE_SUPABASE_PUBLISHABLE_KEY (or SUPABASE_URL and SUPABASE_PUBLISHABLE_KEY) at build time and redeploy.";
        console.error("[Supabase] Missing build-time config and /api/supabase-config unavailable:", {
          status: response.status,
          contentType,
          hint: "Static hosts like GitHub Pages do not run Express /api routes. Provide Supabase URL and publishable key during `npm run build`.",
        });
        return { client: null, config: null, error: message };
      }

      const data = (await response.json()) as {
        configured?: boolean;
        url?: string;
        publishableKey?: string;
        error?: string;
      };

      if (!data.configured || !data.url || !data.publishableKey) {
        const message =
          data.error ||
          "Supabase credentials are missing. Add SUPABASE_URL and SUPABASE_PUBLISHABLE_KEY in Settings > Secrets.";
        console.error("[Supabase] Server reported Supabase is not configured:", data);
        return { client: null, config: null, error: message };
      }

      const serverConfig: PublicSupabaseConfig = {
        url: data.url,
        publishableKey: data.publishableKey,
        source: "server-config",
      };
      const client = buildClient(serverConfig);
      if (!client) {
        return {
          client: null,
          config: null,
          error: "Could not initialize Supabase client with the provided URL and publishable key.",
        };
      }
      cachedClient = client;
      cachedConfig = serverConfig;
      return { client, config: serverConfig };
    } catch (err) {
      console.error("[Supabase] Failed to resolve Supabase configuration:", err);
      return {
        client: null,
        config: null,
        error:
          "Supabase credentials are missing in this deployed build. Configure VITE_SUPABASE_URL and VITE_SUPABASE_PUBLISHABLE_KEY and rebuild.",
      };
    } finally {
      pendingInit = null;
    }
  })();

  return pendingInit;
}

export async function getSupabaseClient(): Promise<SupabaseClient | null> {
  const { client } = await getSupabaseClientWithStatus();
  return client;
}

export async function fetchTasksFromSupabase(): Promise<
  { ok: true; tasks: StudyTask[] } | { ok: false; error: string }
> {
  const { client, config, error: initError } = await getSupabaseClientWithStatus();
  if (!client || !config) {
    return { ok: false, error: initError || "Supabase client is not configured." };
  }

  const { data, error } = await client
    .from("tasks")
    .select("*")
    .order("created_at", { ascending: false });

  if (error) {
    console.error("[Supabase] Failed to fetch tasks from public.tasks:", {
      supabaseUrl: config.url,
      configSource: config.source,
      code: error.code,
      message: error.message,
      details: error.details,
      hint: error.hint,
    });
    return { ok: false, error: formatSupabaseError(error, "Could not load tasks from Supabase.") };
  }

  const rows = Array.isArray(data) ? (data as SupabaseTaskRow[]) : [];
  return { ok: true, tasks: rows.map(mapRowToTask) };
}

export async function insertTaskInSupabase(
  input: TaskMutationInput
): Promise<{ ok: true; task: StudyTask } | { ok: false; error: string }> {
  const { client, config, error: initError } = await getSupabaseClientWithStatus();
  if (!client || !config) {
    return { ok: false, error: initError || "Supabase client is not configured." };
  }

  // Only send the existing columns. Let Supabase auto-generate `id` and leave `user_id` as NULL.
  const payload = {
    title: input.title.trim().slice(0, 140),
    subject: input.subject.trim().slice(0, 60) || "General",
    description: input.notes.trim().slice(0, 400),
    due_date: input.dueDate && /^\d{4}-\d{2}-\d{2}$/.test(input.dueDate) ? input.dueDate : null,
    estimated_minutes: Math.min(Math.max(Math.round(input.estimatedMinutes) || 25, 5), 240),
    priority: input.priority,
    status: input.status === "completed" ? "completed" : "pending",
  };

  const { data, error } = await client.from("tasks").insert(payload).select().single();

  if (error) {
    console.error("[Supabase] Failed to insert task into public.tasks:", {
      supabaseUrl: config.url,
      code: error.code,
      message: error.message,
      details: error.details,
      hint: error.hint,
    });
    return { ok: false, error: formatSupabaseError(error, "Could not save task to Supabase.") };
  }

  const row = data as SupabaseTaskRow | null;
  if (!row || !row.id) {
    console.error("[Supabase] Insert returned no task row:", data);
    return {
      ok: false,
      error: "Supabase did not confirm the inserted task row. Check your table permissions and RLS policies.",
    };
  }

  return { ok: true, task: mapRowToTask(row) };
}

export async function updateTaskInSupabase(
  id: string,
  patch: {
    title?: string;
    subject?: string;
    notes?: string;
    dueDate?: string;
    priority?: TaskPriority;
    estimatedMinutes?: number;
    completed?: boolean;
  }
): Promise<{ ok: true; task: StudyTask } | { ok: false; error: string }> {
  const { client, config, error: initError } = await getSupabaseClientWithStatus();
  if (!client || !config) {
    return { ok: false, error: initError || "Supabase client is not configured." };
  }

  const dbPatch: Record<string, unknown> = {};
  if (patch.title !== undefined) dbPatch.title = patch.title.trim().slice(0, 140);
  if (patch.subject !== undefined) dbPatch.subject = patch.subject.trim().slice(0, 60) || "General";
  if (patch.notes !== undefined) dbPatch.description = patch.notes.trim().slice(0, 400);
  if (patch.dueDate !== undefined) {
    dbPatch.due_date =
      patch.dueDate && /^\d{4}-\d{2}-\d{2}$/.test(patch.dueDate) ? patch.dueDate : null;
  }
  if (patch.priority !== undefined) dbPatch.priority = patch.priority;
  if (patch.estimatedMinutes !== undefined) {
    dbPatch.estimated_minutes = Math.min(Math.max(Math.round(patch.estimatedMinutes) || 25, 5), 240);
  }
  if (patch.completed !== undefined) {
    dbPatch.status = patch.completed ? "completed" : "pending";
    dbPatch.completed_at = patch.completed ? new Date().toISOString() : null;
  }

  const { data, error } = await client
    .from("tasks")
    .update(dbPatch)
    .eq("id", id)
    .select()
    .single();

  if (error) {
    console.error("[Supabase] Failed to update task in public.tasks:", {
      supabaseUrl: config.url,
      taskId: id,
      code: error.code,
      message: error.message,
      details: error.details,
      hint: error.hint,
    });
    return { ok: false, error: formatSupabaseError(error, "Could not update task in Supabase.") };
  }

  const row = data as SupabaseTaskRow | null;
  if (!row || !row.id) {
    return {
      ok: false,
      error: "Task not found or permission denied for updating this task.",
    };
  }

  return { ok: true, task: mapRowToTask(row) };
}

export async function deleteTaskInSupabase(
  id: string
): Promise<{ ok: true } | { ok: false; error: string }> {
  const { client, config, error: initError } = await getSupabaseClientWithStatus();
  if (!client || !config) {
    return { ok: false, error: initError || "Supabase client is not configured." };
  }

  const { error } = await client.from("tasks").delete().eq("id", id);

  if (error) {
    console.error("[Supabase] Failed to delete task from public.tasks:", {
      supabaseUrl: config.url,
      taskId: id,
      code: error.code,
      message: error.message,
      details: error.details,
      hint: error.hint,
    });
    return { ok: false, error: formatSupabaseError(error, "Could not delete task from Supabase.") };
  }

  return { ok: true };
}
