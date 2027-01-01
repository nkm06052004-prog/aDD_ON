import { createClient, type SupabaseClient } from "@supabase/supabase-js";

interface PublicSupabaseConfig {
  url: string;
  publishableKey: string;
}

let cachedClient: SupabaseClient | null = null;
let pendingInit: Promise<SupabaseClient | null> | null = null;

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
      // Not a standard JWT payload; allow opaque publishable keys.
    }
  }
  return false;
}

function buildClient(config: PublicSupabaseConfig): SupabaseClient | null {
  const url = config.url.trim();
  const key = config.publishableKey.trim();
  if (!url || !key || isLikelySecretKey(key)) {
    return null;
  }
  return createClient(url, key, {
    global: {
      headers: {
        apikey: key,
      },
    },
  });
}

function readViteConfig(): PublicSupabaseConfig | null {
  const url = (import.meta.env.VITE_SUPABASE_URL as string | undefined)?.trim() || "";
  const publishableKey =
    (import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY as string | undefined)?.trim() ||
    (import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined)?.trim() ||
    "";

  if (!url || !publishableKey) {
    return null;
  }
  return { url, publishableKey };
}

/**
 * Returns a properly initialized Supabase client that includes the `apikey`
 * header on every request. Reads VITE_* build-time variables first, then
 * falls back to `/api/supabase-config` (backed by AI Studio Settings > Secrets).
 * Returns `null` when credentials are not configured yet.
 */
export async function getSupabaseClient(): Promise<SupabaseClient | null> {
  if (cachedClient) {
    return cachedClient;
  }
  if (pendingInit) {
    return pendingInit;
  }

  pendingInit = (async () => {
    const viteConfig = readViteConfig();
    if (viteConfig) {
      cachedClient = buildClient(viteConfig);
      return cachedClient;
    }

    try {
      const response = await fetch("/api/supabase-config");
      if (!response.ok) {
        return null;
      }
      const data = (await response.json()) as {
        configured?: boolean;
        url?: string;
        publishableKey?: string;
      };
      if (!data.configured || !data.url || !data.publishableKey) {
        return null;
      }
      cachedClient = buildClient({
        url: data.url,
        publishableKey: data.publishableKey,
      });
      return cachedClient;
    } catch {
      return null;
    } finally {
      pendingInit = null;
    }
  })();

  return pendingInit;
}
