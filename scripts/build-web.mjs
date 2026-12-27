import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const root = path.resolve(__dirname, '..');
const webDir = path.join(root, 'web');
const publicDir = path.join(root, 'server', 'public');

fs.rmSync(publicDir, { recursive: true, force: true });
fs.cpSync(webDir, publicDir, { recursive: true });

console.log(`[build] Synced web frontend -> ${path.relative(root, publicDir)}`);
