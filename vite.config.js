import { defineConfig } from 'vite';
import { copyFileSync, mkdirSync } from 'node:fs';
import { resolve } from 'node:path';

const root = process.cwd();
const modelFiles = ['chiikawa_and_friends.glb', 'fih_hachiware.glb'];

export default defineConfig({
  plugins: [{
    name: 'copy-character-models',
    closeBundle() {
      const output = resolve(root, 'dist');
      mkdirSync(output, { recursive: true });
      for (const file of modelFiles) {
        copyFileSync(resolve(root, file), resolve(output, file));
      }
    },
  }],
  server: {
    host: true,
    port: 5173,
    strictPort: true,
    allowedHosts: true,
  },
});
