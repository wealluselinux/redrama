import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import express from 'express';
import { getDb } from '../db.js';
import { config } from '../config.js';

const router = express.Router();

const DEFAULT_VERSION = {
  version: '1.0.0',
  versionCode: 1,
  apkFile: 'app-release.apk',
  releaseDate: '2026-12-27',
  minAndroid: 'Android 8.0 (API 26)',
  sizeBytes: 0,
  sha256: '',
  changelog: [
    'Initial ReDrama native Android release with Material 3 dark theme',
    'Full-screen VerticalPager Media3 ExoPlayer with next-episode preloading',
    'Offline-friendly watch progress sync and in-app update checker',
  ],
};

export function readVersionMeta() {
  const versionPath = path.join(config.releasesDir, 'version.json');
  let meta = { ...DEFAULT_VERSION };
  if (fs.existsSync(versionPath)) {
    try {
      const parsed = JSON.parse(fs.readFileSync(versionPath, 'utf8'));
      meta = { ...meta, ...parsed };
    } catch {
      // Keep default
    }
  }

  const apkFileName = path.basename(meta.apkFile || 'app-release.apk');
  const apkFullPath = path.join(config.releasesDir, apkFileName);
  const localApkExists = fs.existsSync(apkFullPath);

  if (localApkExists) {
    const stat = fs.statSync(apkFullPath);
    meta.sizeBytes = stat.size;
    if (!meta.sha256) {
      const hash = crypto.createHash('sha256');
      hash.update(fs.readFileSync(apkFullPath));
      meta.sha256 = hash.digest('hex');
    }
  }

  const safeAppName = config.appName.replace(/[^a-zA-Z0-9_-]/g, '') || 'ReDrama';

  return {
    ...meta,
    appName: config.appName,
    downloadFileName: `${safeAppName}-v${meta.version}.apk`,
    localApkExists,
    apkFullPath,
    externalApkUrl: config.apkDownloadUrl || meta.externalUrl || '',
    available: localApkExists || Boolean(config.apkDownloadUrl || meta.externalUrl),
    downloadEndpoint: '/api/download/apk',
  };
}

router.get('/app/version', async (_req, res, next) => {
  try {
    const db = getDb();
    const statRes = await db.execute(
      `SELECT value FROM app_stats WHERE key = 'apk_downloads'`
    );
    const downloads = Number(statRes.rows[0]?.value || 0);
    const meta = readVersionMeta();

    res.json({
      appName: meta.appName,
      version: meta.version,
      versionCode: meta.versionCode,
      releaseDate: meta.releaseDate,
      minAndroid: meta.minAndroid,
      sizeBytes: meta.sizeBytes,
      sha256: meta.sha256,
      changelog: meta.changelog,
      downloadFileName: meta.downloadFileName,
      downloadEndpoint: meta.downloadEndpoint,
      available: meta.available,
      source: meta.localApkExists
        ? 'local'
        : meta.externalApkUrl
          ? 'external'
          : 'pending-build',
      downloads,
    });
  } catch (err) {
    next(err);
  }
});

router.get('/download/apk', async (_req, res, next) => {
  try {
    const meta = readVersionMeta();
    const db = getDb();

    if (meta.localApkExists) {
      await db.execute(
        `UPDATE app_stats SET value = value + 1 WHERE key = 'apk_downloads'`
      );
      res.setHeader('Content-Type', 'application/vnd.android.package-archive');
      res.setHeader(
        'Content-Disposition',
        `attachment; filename="${meta.downloadFileName}"`
      );
      res.setHeader('Content-Length', String(meta.sizeBytes));
      res.setHeader('X-Content-Type-Options', 'nosniff');
      fs.createReadStream(meta.apkFullPath).pipe(res);
      return;
    }

    if (meta.externalApkUrl) {
      await db.execute(
        `UPDATE app_stats SET value = value + 1 WHERE key = 'apk_downloads'`
      );
      return res.redirect(302, meta.externalApkUrl);
    }

    return res.status(404).json({
      error:
        'APK binary has not been uploaded yet. Build it via GitHub Actions (.github/workflows/build-apk.yml), place app-release.apk in /releases, or set APK_DOWNLOAD_URL.',
      downloadPage: '/download',
    });
  } catch (err) {
    next(err);
  }
});

export default router;
