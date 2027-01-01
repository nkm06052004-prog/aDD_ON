import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import fs from 'fs';
import path from 'path';
import {defineConfig, loadEnv} from 'vite';

function isLikelySecretKey(key: string): boolean {
  if (key.startsWith('sb_secret_')) {
    return true;
  }
  const parts = key.split('.');
  if (parts.length === 3) {
    try {
      const payload = JSON.parse(Buffer.from(parts[1], 'base64url').toString('utf8')) as {
        role?: string;
      };
      if (payload?.role === 'service_role') {
        return true;
      }
    } catch {
      // Allow opaque publishable keys.
    }
  }
  return false;
}

function cleanEnvValue(value: string | undefined): string {
  return (value ?? '').trim().replace(/^["']+|["']+$/g, '').trim();
}

export default defineConfig(({mode}) => {
  const env = loadEnv(mode, process.cwd(), '');

  // Safely expose public Supabase URL and Publishable/Anon key at build time
  // so static deployments (e.g. GitHub Pages) work even if env vars omit the VITE_ prefix.
  // Secret/service-role keys and GEMINI_API_KEY are NEVER exposed to the browser.
  const supabaseUrl = cleanEnvValue(
    env.VITE_SUPABASE_URL ||
      env.SUPABASE_URL ||
      process.env.VITE_SUPABASE_URL ||
      process.env.SUPABASE_URL
  );

  const rawSupabaseKey = cleanEnvValue(
    env.VITE_SUPABASE_PUBLISHABLE_KEY ||
      env.VITE_SUPABASE_ANON_KEY ||
      env.SUPABASE_PUBLISHABLE_KEY ||
      env.SUPABASE_ANON_KEY ||
      process.env.VITE_SUPABASE_PUBLISHABLE_KEY ||
      process.env.VITE_SUPABASE_ANON_KEY ||
      process.env.SUPABASE_PUBLISHABLE_KEY ||
      process.env.SUPABASE_ANON_KEY
  );

  const supabasePublishableKey =
    rawSupabaseKey && !isLikelySecretKey(rawSupabaseKey) ? rawSupabaseKey : '';

  if (rawSupabaseKey && isLikelySecretKey(rawSupabaseKey)) {
    console.warn(
      '[ClearDay] Refusing to bundle a Supabase secret/service-role key into the browser build. Use SUPABASE_PUBLISHABLE_KEY (sb_publishable_...) or your anon key.'
    );
  }

  const basePath = (
    env.VITE_BASE_PATH ||
    process.env.VITE_BASE_PATH ||
    '/'
  ).trim();
  const normalizedBase = basePath.endsWith('/') ? basePath : `${basePath}/`;

  return {
    base: normalizedBase || '/',
    plugins: [
      react(),
      tailwindcss(),
      // Copies src/assets into dist/ so root-relative URLs like
      // "/src/assets/images/..." (e.g. generate_image output) still resolve
      // in production builds. Do not remove.
      {
        name: 'copy-unbundled-src-assets',
        apply: 'build',
        closeBundle(error?: Error): void {
          if (error) {
            return;
          }
          const distDir = path.resolve(__dirname, 'dist');
          const srcAssets = path.resolve(__dirname, 'src/assets');
          const distAssets = path.resolve(distDir, 'src/assets');
          if (fs.existsSync(distDir) && fs.existsSync(srcAssets)) {
            fs.cpSync(srcAssets, distAssets, {recursive: true, force: true});
          }
        },
      },
    ],
    define: {
      ...(supabaseUrl
        ? {'import.meta.env.VITE_SUPABASE_URL': JSON.stringify(supabaseUrl)}
        : {}),
      ...(supabasePublishableKey
        ? {
            'import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY': JSON.stringify(
              supabasePublishableKey
            ),
          }
        : {}),
    },
    // Pre-bundle pre-installed React hook libraries at boot so lazy discovery
    // with HMR disabled cannot split React across mismatched .vite/deps hashes.
    optimizeDeps: {
      include: ['react', 'react-dom', 'react-dom/client', 'lucide-react'],
    },
    resolve: {
      dedupe: ['react', 'react-dom'],
      alias: {
        '@': path.resolve(__dirname, '.'),
      },
    },
    server: {
      // HMR is disabled in AI Studio via DISABLE_HMR env var.
      // Do not modify—file watching is disabled to prevent flickering during agent edits.
      hmr: process.env.DISABLE_HMR !== 'true',
      // Disable file watching when DISABLE_HMR is true to save CPU during agent edits.
      watch: process.env.DISABLE_HMR === 'true' ? null : {},
    },
  };
});
