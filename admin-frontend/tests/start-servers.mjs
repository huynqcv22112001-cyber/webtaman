import { fileURLToPath } from 'node:url';
import { createServer } from 'vite';

// Manage Vite directly so Windows doesn't leave child processes listening after the tests.
export default async function startServers() {
  const servers = [];
  const close = () => Promise.all(servers.map((server) => server.close()));
  try {
    for (const [path, port] of [['../', 14574], ['../../frontend/', 14573]]) {
      const server = await createServer({
        root: fileURLToPath(new URL(path, import.meta.url)),
        server: { host: '127.0.0.1', port, strictPort: true, hmr: false },
        define: {
          'import.meta.env.VITE_STOREFRONT_URL': JSON.stringify('http://127.0.0.1:14573'),
          'import.meta.env.VITE_API_BASE_URL': '""',
          'import.meta.env.VITE_META_PIXEL_ID': '""',
        },
      });
      servers.push(server);
      await server.listen();
    }
  } catch (error) {
    await close();
    throw error;
  }
  return close;
}
