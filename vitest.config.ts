import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    // Only tests/: .claude/** (worktrees) and infra/** are never picked up.
    include: ["tests/**/*.test.ts"],
  },
});
