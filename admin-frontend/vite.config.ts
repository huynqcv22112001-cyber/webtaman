import { fileURLToPath, URL } from 'node:url';
import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '');
  const adminApiProxyTarget =
    process.env.VITE_ADMIN_API_PROXY_TARGET ||
    env.VITE_ADMIN_API_PROXY_TARGET ||
    'http://localhost:8788';

  return {
    plugins: [react()],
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
      port: 5174,
      strictPort: true,
      proxy: {
        '/api': {
          target: adminApiProxyTarget,
          changeOrigin: true,
          secure: false,
        },
        '/uploads': {
          target: adminApiProxyTarget,
          changeOrigin: true,
          secure: false,
        },
      },
    },
    preview: {
      port: 5174,
      strictPort: true,
      proxy: {
        '/api': {
          target: adminApiProxyTarget,
          changeOrigin: true,
          secure: false,
        },
        '/uploads': {
          target: adminApiProxyTarget,
          changeOrigin: true,
          secure: false,
        },
      },
    },
  };
});
