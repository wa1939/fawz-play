// Dev-only Vite config for fixture rendering (`npm run fixtures:dev`).
// It serves fixtures/ as the root and aliases the Supabase client module to a fake, so
// the real app routes render against synthetic data without a backend.
// `vite build` uses vite.config.ts and never touches this entry. See docs/TESTING.md.
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react-swc";
import path from "path";

export default defineConfig({
  root: path.resolve(__dirname, "fixtures"),
  cacheDir: path.resolve(__dirname, "node_modules/.vite-fixtures"),
  publicDir: path.resolve(__dirname, "public"),
  plugins: [react()],
  server: {
    host: "127.0.0.1",
    port: 4711,
    strictPort: true,
  },
  resolve: {
    alias: [
      { find: "@/integrations/supabase/client", replacement: path.resolve(__dirname, "fixtures/supabaseFake.ts") },
      { find: "@", replacement: path.resolve(__dirname, "src") },
    ],
    dedupe: ["react", "react-dom", "react/jsx-runtime", "react/jsx-dev-runtime"],
  },
});
