import { configDefaults, defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    exclude: [...configDefaults.exclude, 'e2e/**', '.worktrees/**', 'node_modules.bak/**', '.npm-cache/**'],
  },
});
