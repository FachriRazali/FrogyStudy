import { build } from 'esbuild';
import fs from 'fs';
import path from 'path';

const root = process.cwd();

const entrypoints = [
  { in: 'api/_handlers/health.ts', out: 'api/health.mjs' },
  { in: 'api/_handlers/lms.ts', out: 'api/lms/handler.mjs' },
  { in: 'api/_handlers/app.ts', out: 'api/app/handler.mjs' },
  { in: 'api/_handlers/frogy-chat.ts', out: 'api/frogy/chat.mjs' },
  { in: 'api/_handlers/frogy-tip.ts', out: 'api/frogy/tip.mjs' },
  { in: 'api/_handlers/arena-generate.ts', out: 'api/arena/generate.mjs' },
];

for (const entry of entrypoints) {
  const outPath = path.resolve(root, entry.out);
  fs.mkdirSync(path.dirname(outPath), { recursive: true });
  await build({
    entryPoints: [path.resolve(root, entry.in)],
    outfile: outPath,
    bundle: true,
    platform: 'node',
    target: 'node22',
    format: 'esm',
    packages: 'external',
    sourcemap: false,
    minify: false,
    logLevel: 'silent',
  });
}

console.log(`Built ${entrypoints.length} Vercel ESM API functions (.mjs).`);
