import react from "@vitejs/plugin-react";
import { defineConfig } from "vitest/config";

export default defineConfig({
  plugins: [react()],
  clearScreen: false,
  server: {
    port: 1420,
    strictPort: true,
    watch: { ignored: ["**/src-tauri/**"] },
  },
  // O aplicativo só roda no WebView2, que acompanha o Chromium atual.
  build: { target: "chrome130", cssTarget: "chrome130" },
  test: {
    environment: "jsdom",
    // O aplicativo usa o fuso do computador; os testes, sempre o mesmo.
    env: { TZ: "America/Sao_Paulo" },
    include: ["src/**/*.test.{ts,tsx}"],
    setupFiles: ["src/test.setup.ts"],
  },
});
