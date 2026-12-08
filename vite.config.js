import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

const MIME_TYPES = {
  '.mp4': 'video/mp4',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.svg': 'image/svg+xml',
  '.webp': 'image/webp',
};

/**
 * Serves requests under `/assets/*` from `public/assests/*` when `public/assets`
 * does not exist, preserving original workspace directories untouched and
 * supporting HTTP Range requests required for smooth HTML5 video playback.
 */
function createAssetsFallbackMiddleware() {
  const publicDir = path.resolve(__dirname, 'public');
  const canonicalAssetsDir = path.join(publicDir, 'assets');
  const existingAssetsDir = path.join(publicDir, 'assests');

  return (req, res, next) => {
    const reqUrl = req.url?.split('?')[0] ?? '';
    if (!reqUrl.startsWith('/assets/')) {
      next();
      return;
    }

    const relativeAssetPath = reqUrl.slice('/assets/'.length);
    const canonicalFile = path.resolve(canonicalAssetsDir, relativeAssetPath);
    if (canonicalFile.startsWith(canonicalAssetsDir) && fs.existsSync(canonicalFile)) {
      next();
      return;
    }

    const fallbackFile = path.resolve(existingAssetsDir, relativeAssetPath);
    if (!fallbackFile.startsWith(existingAssetsDir) || !fs.existsSync(fallbackFile)) {
      next();
      return;
    }

    const stat = fs.statSync(fallbackFile);
    if (!stat.isFile()) {
      next();
      return;
    }

    const ext = path.extname(fallbackFile).toLowerCase();
    const contentType = MIME_TYPES[ext] || 'application/octet-stream';
    const fileSize = stat.size;
    const range = req.headers.range;

    res.setHeader('Accept-Ranges', 'bytes');
    res.setHeader('Content-Type', contentType);
    res.setHeader('Cache-Control', 'public, max-age=3600');

    if (range) {
      const match = /bytes=(\d+)-(\d*)/.exec(range);
      if (!match) {
        res.statusCode = 416;
        res.setHeader('Content-Range', `bytes */${fileSize}`);
        res.end();
        return;
      }

      const start = Number.parseInt(match[1], 10);
      const end = match[2] ? Math.min(Number.parseInt(match[2], 10), fileSize - 1) : fileSize - 1;

      if (start >= fileSize || start > end) {
        res.statusCode = 416;
        res.setHeader('Content-Range', `bytes */${fileSize}`);
        res.end();
        return;
      }

      res.statusCode = 206;
      res.setHeader('Content-Range', `bytes ${start}-${end}/${fileSize}`);
      res.setHeader('Content-Length', String(end - start + 1));
      fs.createReadStream(fallbackFile, { start, end }).pipe(res);
      return;
    }

    res.statusCode = 200;
    res.setHeader('Content-Length', String(fileSize));
    fs.createReadStream(fallbackFile).pipe(res);
  };
}

function assetsAliasPlugin() {
  const middleware = createAssetsFallbackMiddleware();
  return {
    name: 'aurelia-assets-alias',
    configureServer(server) {
      server.middlewares.use(middleware);
    },
    configurePreviewServer(server) {
      server.middlewares.use(middleware);
    },
  };
}

export default defineConfig(() => {
  const publicDir = path.resolve(__dirname, 'public');
  const hasUnitFloorMasks =
    fs.existsSync(path.join(publicDir, 'assets', 'masks', 'unit-floor-masks.svg')) ||
    fs.existsSync(path.join(publicDir, 'assests', 'masks', 'unit-floor-masks.svg'));

  const unitPlanFiles = ['2bhk', '3bhk', '4bhk', '2bhk-study'];
  const availableUnitPlans = unitPlanFiles.filter(
    (key) =>
      fs.existsSync(path.join(publicDir, 'assets', 'images', 'unit-plans', `${key}.png`)) ||
      fs.existsSync(path.join(publicDir, 'assests', 'images', 'unit-plans', `${key}.png`))
  );

  return {
    plugins: [react(), assetsAliasPlugin()],
    define: {
      __HAS_UNIT_FLOOR_MASKS__: JSON.stringify(hasUnitFloorMasks),
      __AVAILABLE_UNIT_PLANS__: JSON.stringify(availableUnitPlans),
    },
  };
});
