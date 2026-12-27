import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
export const ROOT_DIR = path.resolve(__dirname, '..', '..');

dotenv.config({ path: path.join(ROOT_DIR, '.env') });

export const config = {
  appName: process.env.APP_NAME?.trim() || 'ReDrama',
  appTagline:
    process.env.APP_TAGLINE?.trim() ||
    'Binge-worthy 9:16 microdramas, one minute at a time.',
  ownerEmail: (
    process.env.OWNER_EMAIL?.trim() || 'meganlayow440@gmail.com'
  ).toLowerCase(),
  port: Number(process.env.PORT) || 3000,
  nodeEnv: process.env.NODE_ENV || 'development',
  tursoUrl: process.env.TURSO_DATABASE_URL?.trim() || '',
  tursoAuthToken: process.env.TURSO_AUTH_TOKEN?.trim() || '',
  jwtSecret:
    process.env.JWT_SECRET?.trim() || 'redrama-dev-jwt-secret-change-in-prod',
  adminApiKey: process.env.ADMIN_API_KEY?.trim() || 'redrama-admin-dev-key',
  apkDownloadUrl: process.env.APK_DOWNLOAD_URL?.trim() || '',
  releasesDir: path.join(ROOT_DIR, 'releases'),
  uploadsDir: path.join(ROOT_DIR, 'server', 'uploads'),
  webDir: path.join(ROOT_DIR, 'web'),
  publicDir: path.join(ROOT_DIR, 'server', 'public'),
};
