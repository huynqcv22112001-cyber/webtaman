import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const adminRootDir = path.resolve(__dirname, '..');
const sourceImagesDir = path.resolve(adminRootDir, '../frontend/public/images');
const distDir = path.resolve(adminRootDir, 'dist');
const targetImagesDir = path.resolve(distDir, 'images');

if (!fs.existsSync(sourceImagesDir)) {
  console.error(`[sync-shared-images] Source directory not found: ${sourceImagesDir}`);
  process.exit(1);
}

if (!fs.existsSync(distDir)) {
  console.error(
    `[sync-shared-images] Build output directory not found: ${distDir}. Run vite build first.`,
  );
  process.exit(1);
}

fs.mkdirSync(targetImagesDir, { recursive: true });

let copiedCount = 0;
let skippedCount = 0;

function copyMissingImages(currentSourceDir, currentTargetDir) {
  const entries = fs.readdirSync(currentSourceDir, { withFileTypes: true });
  for (const entry of entries) {
    const srcPath = path.join(currentSourceDir, entry.name);
    const destPath = path.join(currentTargetDir, entry.name);

    if (entry.isDirectory()) {
      fs.mkdirSync(destPath, { recursive: true });
      copyMissingImages(srcPath, destPath);
    } else if (entry.isFile()) {
      if (!fs.existsSync(destPath)) {
        fs.copyFileSync(srcPath, destPath);
        copiedCount += 1;
      } else {
        skippedCount += 1;
      }
    }
  }
}

copyMissingImages(sourceImagesDir, targetImagesDir);

console.log(
  `[sync-shared-images] Copied ${copiedCount} missing image(s) into dist/images (${skippedCount} already present).`,
);
