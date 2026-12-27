import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import express from 'express';
import multer from 'multer';
import { getDb } from '../db.js';
import { config } from '../config.js';
import { requireOwner } from '../middleware/auth.js';

const router = express.Router();
// Strictly owner-only: valid JWT + role === 'owner' && email === OWNER_EMAIL
router.use(requireOwner);

fs.mkdirSync(config.uploadsDir, { recursive: true });
fs.mkdirSync(config.releasesDir, { recursive: true });

const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

function generateAccessCode() {
  const part = (len) => {
    let out = '';
    for (let i = 0; i < len; i += 1) {
      out += CODE_ALPHABET[crypto.randomInt(0, CODE_ALPHABET.length)];
    }
    return out;
  };
  return `RD-${part(4)}-${part(4)}`;
}

const videoStorage = multer.diskStorage({
  destination: (_req, _file, cb) => cb(null, config.uploadsDir),
  filename: (_req, file, cb) => {
    const ext = path.extname(file.originalname || '.mp4').toLowerCase() || '.mp4';
    const base = path
      .basename(file.originalname || 'episode', ext)
      .replace(/[^a-zA-Z0-9_-]/g, '-')
      .slice(0, 40);
    cb(null, `${Date.now()}-${base}${ext}`);
  },
});

const uploadVideo = multer({
  storage: videoStorage,
  limits: { fileSize: 250 * 1024 * 1024 },
});

const apkStorage = multer.diskStorage({
  destination: (_req, _file, cb) => cb(null, config.releasesDir),
  filename: (_req, _file, cb) => cb(null, 'app-release.apk'),
});

const uploadApk = multer({
  storage: apkStorage,
  limits: { fileSize: 200 * 1024 * 1024 },
});

function slugify(text) {
  return String(text || '')
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 80);
}

// ============================================================================
// Owner Access Code Management
// ============================================================================

router.get('/codes', async (req, res, next) => {
  try {
    const db = getDb();
    const statusFilter = String(req.query?.status || 'all').toLowerCase();
    const validStatuses = new Set(['unused', 'used', 'revoked']);

    const where = validStatuses.has(statusFilter) ? 'WHERE status = ?' : '';
    const args = validStatuses.has(statusFilter) ? [statusFilter] : [];

    const [listRes, summaryRes, usersRes] = await Promise.all([
      db.execute({
        sql: `SELECT id, code, label, status, created_by, created_at, used_by_user_id, used_by_email, used_at
              FROM access_codes
              ${where}
              ORDER BY id DESC`,
        args,
      }),
      db.execute(`
        SELECT
          COUNT(*) AS total,
          SUM(CASE WHEN status = 'unused' THEN 1 ELSE 0 END) AS unused,
          SUM(CASE WHEN status = 'used' THEN 1 ELSE 0 END) AS used,
          SUM(CASE WHEN status = 'revoked' THEN 1 ELSE 0 END) AS revoked
        FROM access_codes
      `),
      db.execute('SELECT COUNT(*) AS count FROM users'),
    ]);

    const s = summaryRes.rows[0] || {};
    res.json({
      codes: listRes.rows.map((r) => ({
        id: Number(r.id),
        code: r.code,
        label: r.label || '',
        status: r.status,
        created_by: r.created_by ? Number(r.created_by) : null,
        created_at: r.created_at,
        used_by_user_id: r.used_by_user_id ? Number(r.used_by_user_id) : null,
        used_by_email: r.used_by_email || null,
        used_at: r.used_at || null,
      })),
      summary: {
        total: Number(s.total || 0),
        unused: Number(s.unused || 0),
        used: Number(s.used || 0),
        revoked: Number(s.revoked || 0),
        usersCount: Number(usersRes.rows[0]?.count || 0),
      },
    });
  } catch (err) {
    next(err);
  }
});

router.post('/codes', async (req, res, next) => {
  try {
    const label = String(req.body?.label || '').trim().slice(0, 100);
    const db = getDb();

    let created = null;
    for (let attempt = 0; attempt < 5; attempt += 1) {
      const code = generateAccessCode();
      try {
        const ins = await db.execute({
          sql: `INSERT INTO access_codes (code, label, status, created_by) VALUES (?, ?, 'unused', ?)`,
          args: [code, label, req.user.id],
        });
        created = {
          id: Number(ins.lastInsertRowid),
          code,
          label,
          status: 'unused',
          created_by: req.user.id,
          created_at: new Date().toISOString(),
          used_by_user_id: null,
          used_by_email: null,
          used_at: null,
        };
        break;
      } catch (err) {
        if (!String(err.message).includes('UNIQUE')) throw err;
      }
    }

    if (!created) {
      return res
        .status(500)
        .json({ error: 'Could not generate a unique access code.' });
    }

    res.status(201).json({ code: created });
  } catch (err) {
    next(err);
  }
});

router.post('/codes/:id/revoke', async (req, res, next) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      return res.status(400).json({ error: 'Invalid code ID' });
    }
    const db = getDb();
    const existing = await db.execute({
      sql: 'SELECT id, status FROM access_codes WHERE id = ?',
      args: [id],
    });
    if (existing.rows.length === 0) {
      return res.status(404).json({ error: 'Access code not found' });
    }
    if (existing.rows[0].status !== 'unused') {
      return res.status(400).json({
        error: `Only unused access codes can be revoked (current status: ${existing.rows[0].status}).`,
      });
    }

    await db.execute({
      sql: `UPDATE access_codes SET status = 'revoked' WHERE id = ? AND status = 'unused'`,
      args: [id],
    });

    res.json({ ok: true, id, status: 'revoked' });
  } catch (err) {
    next(err);
  }
});

router.delete('/codes/:id', async (req, res, next) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      return res.status(400).json({ error: 'Invalid code ID' });
    }
    const db = getDb();
    await db.execute({ sql: 'DELETE FROM access_codes WHERE id = ?', args: [id] });
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});

// ============================================================================
// Overview Stats & Content / APK Studio
// ============================================================================

router.get('/stats', async (_req, res, next) => {
  try {
    const db = getDb();
    const [seriesRes, epRes, usersRes, viewsRes, dlRes, codesRes] =
      await Promise.all([
        db.execute('SELECT COUNT(*) AS count FROM series'),
        db.execute('SELECT COUNT(*) AS count FROM episodes'),
        db.execute('SELECT COUNT(*) AS count FROM users'),
        db.execute('SELECT COALESCE(SUM(views), 0) AS total FROM series'),
        db.execute(`SELECT value FROM app_stats WHERE key = 'apk_downloads'`),
        db.execute(`
          SELECT
            COUNT(*) AS total,
            SUM(CASE WHEN status = 'unused' THEN 1 ELSE 0 END) AS unused,
            SUM(CASE WHEN status = 'used' THEN 1 ELSE 0 END) AS used,
            SUM(CASE WHEN status = 'revoked' THEN 1 ELSE 0 END) AS revoked
          FROM access_codes
        `),
      ]);

    const c = codesRes.rows[0] || {};
    res.json({
      seriesCount: Number(seriesRes.rows[0]?.count || 0),
      episodesCount: Number(epRes.rows[0]?.count || 0),
      usersCount: Number(usersRes.rows[0]?.count || 0),
      totalViews: Number(viewsRes.rows[0]?.total || 0),
      apkDownloads: Number(dlRes.rows[0]?.value || 0),
      codesTotal: Number(c.total || 0),
      codesUnused: Number(c.unused || 0),
      codesUsed: Number(c.used || 0),
      codesRevoked: Number(c.revoked || 0),
    });
  } catch (err) {
    next(err);
  }
});

router.post('/series', async (req, res, next) => {
  try {
    const title = String(req.body?.title || '').trim();
    const description = String(req.body?.description || '').trim();
    const genre = String(req.body?.genre || 'Drama').trim();
    const coverUrl =
      String(req.body?.cover_url || '').trim() ||
      '/assets/posters/obsidian-tower.svg';
    const isFeatured = req.body?.is_featured ? 1 : 0;
    const rawTags = req.body?.tags;
    const tags = Array.isArray(rawTags)
      ? rawTags.map((t) => String(t).trim()).filter(Boolean)
      : String(rawTags || '')
          .split(',')
          .map((t) => t.trim())
          .filter(Boolean);

    if (!title || !description) {
      return res
        .status(400)
        .json({ error: 'title and description are required.' });
    }

    const slug = slugify(req.body?.slug || title);
    if (!slug) {
      return res.status(400).json({ error: 'Could not derive a valid slug.' });
    }

    const db = getDb();
    const result = await db.execute({
      sql: `INSERT INTO series (slug, title, description, cover_url, genre, tags_json, is_featured)
            VALUES (?, ?, ?, ?, ?, ?, ?)`,
      args: [
        slug,
        title,
        description,
        coverUrl,
        genre,
        JSON.stringify(tags),
        isFeatured,
      ],
    });

    res.status(201).json({
      series: {
        id: Number(result.lastInsertRowid),
        slug,
        title,
        description,
        cover_url: coverUrl,
        genre,
        tags,
        is_featured: Boolean(isFeatured),
      },
    });
  } catch (err) {
    if (String(err.message).includes('UNIQUE')) {
      return res
        .status(409)
        .json({ error: 'A series with this slug already exists.' });
    }
    next(err);
  }
});

router.put('/series/:id', async (req, res, next) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id)) {
      return res.status(400).json({ error: 'Invalid series ID' });
    }
    const db = getDb();
    const existing = await db.execute({
      sql: 'SELECT * FROM series WHERE id = ?',
      args: [id],
    });
    if (existing.rows.length === 0) {
      return res.status(404).json({ error: 'Series not found' });
    }

    const current = existing.rows[0];
    const title = String(req.body?.title ?? current.title).trim();
    const description = String(
      req.body?.description ?? current.description
    ).trim();
    const genre = String(req.body?.genre ?? current.genre).trim();
    const coverUrl = String(req.body?.cover_url ?? current.cover_url).trim();
    const isFeatured =
      req.body?.is_featured !== undefined
        ? req.body.is_featured
          ? 1
          : 0
        : Number(current.is_featured);
    const tagsJson =
      req.body?.tags !== undefined
        ? JSON.stringify(
            Array.isArray(req.body.tags)
              ? req.body.tags
              : String(req.body.tags)
                  .split(',')
                  .map((s) => s.trim())
                  .filter(Boolean)
          )
        : current.tags_json;

    await db.execute({
      sql: `UPDATE series SET title = ?, description = ?, genre = ?, cover_url = ?, tags_json = ?, is_featured = ? WHERE id = ?`,
      args: [title, description, genre, coverUrl, tagsJson, isFeatured, id],
    });

    res.json({ ok: true, id });
  } catch (err) {
    next(err);
  }
});

router.delete('/series/:id', async (req, res, next) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id)) {
      return res.status(400).json({ error: 'Invalid series ID' });
    }
    const db = getDb();
    await db.execute({ sql: 'DELETE FROM episodes WHERE series_id = ?', args: [id] });
    await db.execute({ sql: 'DELETE FROM series WHERE id = ?', args: [id] });
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});

router.post('/episodes', uploadVideo.single('video'), async (req, res, next) => {
  try {
    const seriesId = Number(req.body?.series_id);
    const title = String(req.body?.title || '').trim();
    const durationSeconds = Math.max(
      1,
      Number(req.body?.duration_seconds) || 60
    );
    const thumbnailUrl = String(req.body?.thumbnail_url || '').trim();

    let videoUrl = String(req.body?.video_url || '').trim();
    if (req.file) {
      videoUrl = `/api/stream/${encodeURIComponent(req.file.filename)}`;
    }

    if (!Number.isInteger(seriesId) || !title || !videoUrl) {
      return res.status(400).json({
        error: 'series_id, title, and either video_url or uploaded video file are required.',
      });
    }

    const db = getDb();
    let episodeNumber = Number(req.body?.episode_number);
    if (!Number.isInteger(episodeNumber) || episodeNumber <= 0) {
      const maxRes = await db.execute({
        sql: 'SELECT COALESCE(MAX(episode_number), 0) AS max_num FROM episodes WHERE series_id = ?',
        args: [seriesId],
      });
      episodeNumber = Number(maxRes.rows[0]?.max_num || 0) + 1;
    }

    const inserted = await db.execute({
      sql: `INSERT INTO episodes (series_id, episode_number, title, video_url, thumbnail_url, duration_seconds)
            VALUES (?, ?, ?, ?, ?, ?)`,
      args: [
        seriesId,
        episodeNumber,
        title,
        videoUrl,
        thumbnailUrl || null,
        durationSeconds,
      ],
    });

    res.status(201).json({
      episode: {
        id: Number(inserted.lastInsertRowid),
        series_id: seriesId,
        episode_number: episodeNumber,
        title,
        video_url: videoUrl,
        thumbnail_url: thumbnailUrl || null,
        duration_seconds: durationSeconds,
      },
    });
  } catch (err) {
    if (String(err.message).includes('UNIQUE')) {
      return res
        .status(409)
        .json({ error: 'That episode number already exists for this series.' });
    }
    next(err);
  }
});

router.delete('/episodes/:id', async (req, res, next) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id)) {
      return res.status(400).json({ error: 'Invalid episode ID' });
    }
    const db = getDb();
    await db.execute({ sql: 'DELETE FROM episodes WHERE id = ?', args: [id] });
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});

router.post('/release', uploadApk.single('apk'), async (req, res, next) => {
  try {
    const versionPath = path.join(config.releasesDir, 'version.json');
    let current = {};
    if (fs.existsSync(versionPath)) {
      try {
        current = JSON.parse(fs.readFileSync(versionPath, 'utf8'));
      } catch {
        current = {};
      }
    }

    const version = String(req.body?.version || current.version || '1.0.0').trim();
    const versionCode = Number(req.body?.versionCode || current.versionCode || 1);
    const externalUrl = String(
      req.body?.externalUrl ?? current.externalUrl ?? ''
    ).trim();
    const minAndroid = String(
      req.body?.minAndroid || current.minAndroid || 'Android 8.0 (API 26)'
    ).trim();
    const rawChangelog = req.body?.changelog;
    const changelog = Array.isArray(rawChangelog)
      ? rawChangelog
      : typeof rawChangelog === 'string' && rawChangelog.trim()
        ? rawChangelog
            .split('\n')
            .map((l) => l.trim())
            .filter(Boolean)
        : current.changelog || [];

    let sizeBytes = Number(req.body?.sizeBytes || current.sizeBytes || 0);
    let sha256 = String(req.body?.sha256 || current.sha256 || '').trim();

    if (req.file) {
      const apkPath = path.join(config.releasesDir, 'app-release.apk');
      const stat = fs.statSync(apkPath);
      sizeBytes = stat.size;
      const hash = crypto.createHash('sha256');
      hash.update(fs.readFileSync(apkPath));
      sha256 = hash.digest('hex');
    }

    const nextMeta = {
      version,
      versionCode,
      apkFile: 'app-release.apk',
      releaseDate: new Date().toISOString().slice(0, 10),
      minAndroid,
      sizeBytes,
      sha256,
      externalUrl,
      changelog,
    };

    fs.writeFileSync(versionPath, `${JSON.stringify(nextMeta, null, 2)}\n`, 'utf8');
    res.json({ ok: true, release: nextMeta });
  } catch (err) {
    next(err);
  }
});

export default router;
