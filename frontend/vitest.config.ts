import { defineConfig } from "vitest/config";
import react from "@vitejs/plugin-react";

export default defineConfig({
  plugins: [react()],
  test: {
    environment: "jsdom",
    setupFiles: ["./tests/setup.ts"],
    testTimeout: 15000,
    include: ["tests/**/*.test.tsx", "tests/**/*.test.ts"]
  },
  resolve: {
    alias: { "@": "/src" }
  }
});
