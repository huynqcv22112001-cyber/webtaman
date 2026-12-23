import { defineWorkersConfig } from '@cloudflare/vitest-pool-workers/config';

export default defineWorkersConfig({
  test: {
    include: ['tests/**/*.test.ts'],
    poolOptions: {
      workers: {
        wrangler: { configPath: './wrangler.jsonc' },
        miniflare: {
          d1Databases: ['DB'],
          kvNamespaces: ['MEDIA_KV'],
          bindings: {
            ENVIRONMENT: 'development',
            ADMIN_SESSION_SECRET: 'test-admin-session-secret-at-least-32-bytes-long',
          },
        },
      },
    },
  },
});
