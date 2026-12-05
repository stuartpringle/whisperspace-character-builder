import { defineConfig, loadEnv } from "vite";
import react from "@vitejs/plugin-react";

// `npm run dev` talks to the character API through this server (same origin), so login
// cookies and CSRF work on http://localhost. .env.development points the app at
// /character-api; the target defaults to the live API (real data: use a test account).
// Override with WS_DEV_CHARACTER_API_TARGET (e.g. a local PHP server).
export default defineConfig(({ mode }) => {
  const env = { ...loadEnv(mode, process.cwd(), ""), ...process.env };
  const target = env.WS_DEV_CHARACTER_API_TARGET || "https://rules-api.whisperspace.com";
  return {
    plugins: [react()],
    server: {
      host: true,
      port: 5174,
      proxy: {
        "/character-api": {
          target,
          changeOrigin: true,
          // The API only answers allow-listed origins, and its cookies are for .whisperspace.com.
          headers: { origin: "https://builder.whisperspace.com" },
          cookieDomainRewrite: "",
        },
      },
    },
  };
});
