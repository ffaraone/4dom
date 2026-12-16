import { type Plugin, defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import path from "node:path";

/**
 * Keep the dev server's live-reload WebSocket busy. Vite sends nothing on an idle socket, and
 * a reverse proxy in front of the dev server (e.g. one with a 30 s idle timeout) closes it.
 * The Vite client then waits for the server and reloads the page, which throws away
 * anything not saved yet, such as the hands being entered on the Setup tab.
 */
const KEEPALIVE_MS = 20_000;
function hmrKeepalive(): Plugin {
  return {
    name: "fourdom-hmr-keepalive",
    apply: "serve",
    configureServer(server) {
      const timer = setInterval(() => server.ws.send("fourdom:keepalive", {}), KEEPALIVE_MS);
      timer.unref();
      server.httpServer?.on("close", () => clearInterval(timer));
    },
  };
}

export default defineConfig({
  plugins: [react(), tailwindcss(), hmrKeepalive()],
  // Untitled UI components import each other as "@/components/..."
  resolve: { alias: { "@": path.resolve(__dirname, "src") } },
  server: {
    port: 5173,
    host: true,
    allowedHosts: ["4dom.velasuci.com"],
    proxy: {
      "/api": {
        target: process.env.VITE_API_PROXY_TARGET ?? "http://localhost:8000",
        changeOrigin: true,
        // X-Forwarded-For: the backend records the client's address at login
        xfwd: true,
      },
    },
  },
  test: {
    environment: "node",
    include: ["src/**/*.test.{ts,tsx}"],
  },
});
