import { fileURLToPath, URL } from 'node:url';
import react from '@vitejs/plugin-react';
import { defineConfig, loadEnv } from 'vite';

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '');
  const apiProxyTarget =
    process.env.VITE_API_PROXY_TARGET ||
    env.VITE_API_PROXY_TARGET ||
    'http://localhost:8787';
  const publicSiteUrl = (
    process.env.VITE_PUBLIC_SITE_URL ||
    env.VITE_PUBLIC_SITE_URL ||
    ''
  ).trim();
  const storeOrigin = publicSiteUrl ? new URL(publicSiteUrl).origin : '';

  return {
    plugins: [react(), {
      name: 'storefront-share-url',
      transformIndexHtml: html => html.replace('__STORE_ORIGIN__', storeOrigin),
    }],
    resolve: {
      alias: {
        '@': fileURLToPath(new URL('./src', import.meta.url)),
        '@taman/core/contracts': fileURLToPath(
          new URL('../packages/core/src/contracts/index.ts', import.meta.url),
        ),
      },
    },
    build: {
      target: 'es2022',
      rollupOptions: {
        output: {
          manualChunks: {
            'react-vendor': ['react', 'react-dom', 'react-router-dom'],
          },
        },
      },
    },
    server: {
      port: 5173,
      strictPort: true,
      proxy: {
        '/api': {
          target: apiProxyTarget,
          changeOrigin: true,
        },
        '/uploads': {
          target: apiProxyTarget,
          changeOrigin: true,
        },
      },
    },
    preview: {
      port: 5173,
      strictPort: true,
      proxy: {
        '/api': {
          target: apiProxyTarget,
          changeOrigin: true,
        },
        '/uploads': {
          target: apiProxyTarget,
          changeOrigin: true,
        },
      },
    },
  };
});
