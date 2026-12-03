import { defineConfig } from "vitest/config";
import path from "path";

export default defineConfig({
  resolve: {
    alias: {
      "@": path.resolve(__dirname, "./src"),
    },
  },
  test: {
    environment: "node",
    // Test-only configuration. The application reads these environment variables at runtime and has no fallback.
    env: {
      // Run tests in UTC like the production server to catch local date boundary errors in Vietnam.
      TZ: "UTC",
      NEXTAUTH_SECRET: "test-secret",
      DATABASE_URL: "postgresql://test:test@localhost:5432/test",
    },
    coverage: {
      provider: "v8",
      reporter: ["text", "json", "html"],
      include: [
        "src/features/**/*.ts",
        "src/shared/**/*.ts",
      ],
      // Fails `npm run test:coverage` if coverage drops below today's level (about 48% of statements), so new code
      // cannot quietly arrive untested. Raise these numbers as coverage improves. The React screens are not counted
      // because they are not .ts files.
      thresholds: {
        statements: 45,
        branches: 55,
        functions: 42,
        lines: 45,
      },
      exclude: [
        "**/*.test.ts",
        "**/*.d.ts",
        "src/shared/infrastructure/db.ts",
        "src/features/notifications/infrastructure/backgroundWorker.ts",
      ],
    },
  },
});
