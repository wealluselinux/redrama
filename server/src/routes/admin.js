import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import express from 'express';
import multer from 'multer';
import { getDb } from '../db.js';
import { config } from '../config.js';
import { requireOwner, requireOwnerOrAdminKey } from '../middleware/auth.js';

const router = express.Router();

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

function isValidHttpUrl(url) {
  if (!url || typeof url !== 'string') return false;
  try {
    const parsed = new URL(url.trim());
    return parsed.protocol === 'http:' || parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

function isValidAssetOrHttpUrl(url) {
  if (!url || typeof url !== 'string') return false;
  const trimmed = url.trim();
  if (trimmed.startsWith('/assets/')) return true;
  return isValidHttpUrl(trimmed);
}

function parseTags(raw) {
  if (Array.isArray(raw)) {
    return raw.map((t) => String(t).trim()).filter(Boolean);
  }
  return String(raw || '')
    .split(',')
    .map((t) => t.trim())
    .filter(Boolean);
}

function parseTagsJson(raw) {
  try {
    const parsed = JSON.parse(raw || '[]');
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function serializeSeriesRow(row) {
  return {
    id: Number(row.id),
    slug: row.slug,
    title: row.title,
    description: row.description,
    cover_url: row.cover_url,
    genre: row.genre,
    tags: parseTagsJson(row.tags_json),
    is_featured: Boolean(Number(row.is_featured)),
    views: Number(row.views || 0),
    episode_count: Number(row.episode_count || 0),
    created_at: row.created_at,
  };
}

function serializeEpisodeRow(row) {
  return {
    id: Number(row.id),
    series_id: Number(row.series_id),
    episode_number: Number(row.episode_number),
    title: row.title,
    video_url: row.video_url,
    thumbnail_url: row.thumbnail_url || '',
    duration_seconds: Number(row.duration_seconds || 60),
    views: Number(row.views || 0),
    created_at: row.created_at,
  };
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
// Owner Access Code Management (Strictly Owner JWT only)
// ============================================================================

router.get('/codes', requireOwner, async (req, res, next) => {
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

router.post('/codes', requireOwner, async (req, res, next) => {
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

router.post('/codes/:id/revoke', requireOwner, async (req, res, next) => {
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

router.delete('/codes/:id', requireOwner, async (req, res, next) => {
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
// Drama & Episode Manager + Studio (Owner JWT OR x-admin-api-key)
// ============================================================================

router.get('/stats', requireOwnerOrAdminKey, async (_req, res, next) => {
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

router.get('/series', requireOwnerOrAdminKey, async (_req, res, next) => {
  try {
    const db = getDb();
    const result = await db.execute(`
      SELECT
        s.*,
        (SELECT COUNT(*) FROM episodes e WHERE e.series_id = s.id) AS episode_count
      FROM series s
      ORDER BY s.is_featured DESC, s.created_at DESC, s.id DESC
    `);
    res.json({ series: result.rows.map(serializeSeriesRow) });
  } catch (err) {
    next(err);
  }
});

router.get('/series/:id/episodes', requireOwnerOrAdminKey, async (req, res, next) => {
  try {
    const seriesId = Number(req.params.id);
    if (!Number.isInteger(seriesId) || seriesId <= 0) {
      return res.status(400).json({ error: 'Invalid series ID' });
    }
    const db = getDb();
    const sRes = await db.execute({
      sql: `SELECT s.*, (SELECT COUNT(*) FROM episodes e WHERE e.series_id = s.id) AS episode_count
            FROM series s WHERE s.id = ?`,
      args: [seriesId],
    });
    if (sRes.rows.length === 0) {
      return res.status(404).json({ error: 'Series not found' });
    }

    const eRes = await db.execute({
      sql: 'SELECT * FROM episodes WHERE series_id = ? ORDER BY episode_number ASC, id ASC',
      args: [seriesId],
    });

    res.json({
      series: serializeSeriesRow(sRes.rows[0]),
      episodes: eRes.rows.map(serializeEpisodeRow),
    });
  } catch (err) {
    next(err);
  }
});

router.post('/series', requireOwnerOrAdminKey, async (req, res, next) => {
  try {
    const title = String(req.body?.title || '').trim();
    const description = String(req.body?.description || '').trim();
    const genre = String(req.body?.genre || 'Drama').trim();
    const rawCoverUrl = String(req.body?.cover_url || '').trim();
    const isFeatured = req.body?.is_featured ? 1 : 0;
    const tags = parseTags(req.body?.tags);

    if (!title || !description) {
      return res
        .status(400)
        .json({ error: 'title and description are required.' });
    }

    let coverUrl = '/assets/posters/obsidian-tower.svg';
    if (rawCoverUrl) {
      if (!isValidAssetOrHttpUrl(rawCoverUrl)) {
        return res.status(400).json({
          error: 'cover_url must start with http:// or https://',
        });
      }
      coverUrl = rawCoverUrl;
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

    const createdId = Number(result.lastInsertRowid);
    res.status(201).json({
      series: {
        id: createdId,
        slug,
        title,
        description,
        cover_url: coverUrl,
        genre,
        tags,
        is_featured: Boolean(isFeatured),
        views: 0,
        episode_count: 0,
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

router.put('/series/:id', requireOwnerOrAdminKey, async (req, res, next) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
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
    const slug = req.body?.slug ? slugify(req.body.slug) : current.slug;
    const description = String(
      req.body?.description ?? current.description
    ).trim();
    const genre = String(req.body?.genre ?? current.genre).trim();
    const coverUrl = String(req.body?.cover_url ?? current.cover_url).trim();

    if (!title || !description) {
      return res.status(400).json({ error: 'title and description are required.' });
    }
    if (!slug) {
      return res.status(400).json({ error: 'slug cannot be empty.' });
    }
    if (!isValidAssetOrHttpUrl(coverUrl)) {
      return res
        .status(400)
        .json({ error: 'cover_url must start with http:// or https://' });
    }

    const isFeatured =
      req.body?.is_featured !== undefined
        ? req.body.is_featured
          ? 1
          : 0
        : Number(current.is_featured);
    const tags =
      req.body?.tags !== undefined
        ? parseTags(req.body.tags)
        : parseTagsJson(current.tags_json);

    await db.execute({
      sql: `UPDATE series
            SET slug = ?, title = ?, description = ?, genre = ?, cover_url = ?, tags_json = ?, is_featured = ?
            WHERE id = ?`,
      args: [
        slug,
        title,
        description,
        genre,
        coverUrl,
        JSON.stringify(tags),
        isFeatured,
        id,
      ],
    });

    const updatedRes = await db.execute({
      sql: `SELECT s.*, (SELECT COUNT(*) FROM episodes e WHERE e.series_id = s.id) AS episode_count
            FROM series s WHERE s.id = ?`,
      args: [id],
    });

    res.json({ ok: true, series: serializeSeriesRow(updatedRes.rows[0]) });
  } catch (err) {
    if (String(err.message).includes('UNIQUE')) {
      return res
        .status(409)
        .json({ error: 'Another series already uses that slug.' });
    }
    next(err);
  }
});

router.delete('/series/:id', requireOwnerOrAdminKey, async (req, res, next) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      return res.status(400).json({ error: 'Invalid series ID' });
    }
    const db = getDb();
    const existing = await db.execute({
      sql: 'SELECT id FROM series WHERE id = ?',
      args: [id],
    });
    if (existing.rows.length === 0) {
      return res.status(404).json({ error: 'Series not found' });
    }

    // Explicitly cascade-delete likes, watch_progress, bookmarks, episodes, and series
    await db.batch([
      {
        sql: 'DELETE FROM likes WHERE episode_id IN (SELECT id FROM episodes WHERE series_id = ?)',
        args: [id],
      },
      { sql: 'DELETE FROM watch_progress WHERE series_id = ?', args: [id] },
      { sql: 'DELETE FROM bookmarks WHERE series_id = ?', args: [id] },
      { sql: 'DELETE FROM episodes WHERE series_id = ?', args: [id] },
      { sql: 'DELETE FROM series WHERE id = ?', args: [id] },
    ]);

    res.json({ ok: true, deleted_id: id });
  } catch (err) {
    next(err);
  }
});

// Add single episode OR batch-add multiple episodes to a series
router.post(
  '/series/:id/episodes',
  requireOwnerOrAdminKey,
  async (req, res, next) => {
    try {
      const seriesId = Number(req.params.id);
      if (!Number.isInteger(seriesId) || seriesId <= 0) {
        return res.status(400).json({ error: 'Invalid series ID' });
      }

      const db = getDb();
      const seriesRes = await db.execute({
        sql: 'SELECT id, cover_url FROM series WHERE id = ?',
        args: [seriesId],
      });
      if (seriesRes.rows.length === 0) {
        return res.status(404).json({ error: 'Series not found' });
      }
      const fallbackThumb = seriesRes.rows[0].cover_url || '';

      const maxRes = await db.execute({
        sql: 'SELECT COALESCE(MAX(episode_number), 0) AS max_num FROM episodes WHERE series_id = ?',
        args: [seriesId],
      });
      let nextEpNum = Number(maxRes.rows[0]?.max_num || 0) + 1;

      // Batch mode: { episodes: [...] } OR { bulk_text: "Title | URL\nURL" }
      let batchItems = null;
      if (Array.isArray(req.body?.episodes)) {
        batchItems = req.body.episodes;
      } else if (
        typeof req.body?.bulk_text === 'string' &&
        req.body.bulk_text.trim()
      ) {
        batchItems = req.body.bulk_text
          .split(/\r?\n/)
          .map((line) => line.trim())
          .filter(Boolean)
          .map((line) => {
            if (line.includes('|')) {
              const idx = line.indexOf('|');
              const title = line.slice(0, idx).trim();
              const videoUrl = line.slice(idx + 1).trim();
              return { title, video_url: videoUrl };
            }
            return { title: '', video_url: line };
          });
      }

      if (batchItems) {
        if (batchItems.length === 0) {
          return res
            .status(400)
            .json({ error: 'Provide at least one episode in batch mode.' });
        }

        const prepared = [];
        for (let i = 0; i < batchItems.length; i += 1) {
          const item = batchItems[i];
          const videoUrl = String(item?.video_url || '').trim();
          if (!isValidHttpUrl(videoUrl)) {
            return res.status(400).json({
              error: `Line ${i + 1}: video_url must start with http:// or https://`,
            });
          }
          const rawThumb = String(item?.thumbnail_url || '').trim();
          if (rawThumb && !isValidAssetOrHttpUrl(rawThumb)) {
            return res.status(400).json({
              error: `Line ${i + 1}: thumbnail_url must start with http:// or https://`,
            });
          }
          const epNum =
            Number.isInteger(Number(item?.episode_number)) &&
            Number(item.episode_number) > 0
              ? Number(item.episode_number)
              : nextEpNum++;
          const title =
            String(item?.title || '').trim() || `Episode ${epNum}`;
          const durationSeconds = Math.max(
            1,
            Number(item?.duration_seconds) || 60
          );
          prepared.push({
            episode_number: epNum,
            title,
            video_url: videoUrl,
            thumbnail_url: rawThumb || fallbackThumb,
            duration_seconds: durationSeconds,
          });
        }

        const tx = await db.transaction('write');
        const created = [];
        try {
          for (const ep of prepared) {
            const ins = await tx.execute({
              sql: `INSERT INTO episodes (series_id, episode_number, title, video_url, thumbnail_url, duration_seconds)
                    VALUES (?, ?, ?, ?, ?, ?)`,
              args: [
                seriesId,
                ep.episode_number,
                ep.title,
                ep.video_url,
                ep.thumbnail_url,
                ep.duration_seconds,
              ],
            });
            created.push({
              id: Number(ins.lastInsertRowid),
              series_id: seriesId,
              ...ep,
              views: 0,
            });
          }
          await tx.commit();
        } catch (txErr) {
          try {
            await tx.rollback();
          } catch {
            // Already rolled back
          }
          if (String(txErr.message).includes('UNIQUE')) {
            return res.status(409).json({
              error: 'Duplicate episode number detected in batch.',
            });
          }
          throw txErr;
        }

        return res.status(201).json({ episodes: created, count: created.length });
      }

      // Single Episode mode
      const videoUrl = String(req.body?.video_url || '').trim();
      if (!isValidHttpUrl(videoUrl)) {
        return res.status(400).json({
          error: 'video_url is required and must start with http:// or https://',
        });
      }

      const rawThumb = String(req.body?.thumbnail_url || '').trim();
      if (rawThumb && !isValidAssetOrHttpUrl(rawThumb)) {
        return res.status(400).json({
          error: 'thumbnail_url must start with http:// or https://',
        });
      }

      const epNumInput = Number(req.body?.episode_number);
      const episodeNumber =
        Number.isInteger(epNumInput) && epNumInput > 0 ? epNumInput : nextEpNum;
      const title =
        String(req.body?.title || '').trim() || `Episode ${episodeNumber}`;
      const durationSeconds = Math.max(
        1,
        Number(req.body?.duration_seconds) || 60
      );
      const thumbnailUrl = rawThumb || fallbackThumb;

      const ins = await db.execute({
        sql: `INSERT INTO episodes (series_id, episode_number, title, video_url, thumbnail_url, duration_seconds)
              VALUES (?, ?, ?, ?, ?, ?)`,
        args: [
          seriesId,
          episodeNumber,
          title,
          videoUrl,
          thumbnailUrl,
          durationSeconds,
        ],
      });

      res.status(201).json({
        episode: {
          id: Number(ins.lastInsertRowid),
          series_id: seriesId,
          episode_number: episodeNumber,
          title,
          video_url: videoUrl,
          thumbnail_url: thumbnailUrl,
          duration_seconds: durationSeconds,
          views: 0,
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
  }
);

// Reorder episodes within a series (assigns sequential 1..N numbers atomically)
router.post(
  '/series/:id/episodes/reorder',
  requireOwnerOrAdminKey,
  async (req, res, next) => {
    try {
      const seriesId = Number(req.params.id);
      const orderedIds = Array.isArray(req.body?.ordered_episode_ids)
        ? req.body.ordered_episode_ids.map(Number).filter((n) => Number.isInteger(n) && n > 0)
        : [];

      if (!Number.isInteger(seriesId) || orderedIds.length === 0) {
        return res.status(400).json({
          error: 'ordered_episode_ids must be a non-empty array of episode IDs.',
        });
      }

      const db = getDb();
      const tx = await db.transaction('write');
      try {
        // First move episode numbers out of collision range (negative offsets)
        for (let i = 0; i < orderedIds.length; i += 1) {
          await tx.execute({
            sql: 'UPDATE episodes SET episode_number = ? WHERE id = ? AND series_id = ?',
            args: [-(i + 1), orderedIds[i], seriesId],
          });
        }
        // Then assign final 1..N order
        for (let i = 0; i < orderedIds.length; i += 1) {
          await tx.execute({
            sql: 'UPDATE episodes SET episode_number = ? WHERE id = ? AND series_id = ?',
            args: [i + 1, orderedIds[i], seriesId],
          });
        }
        await tx.commit();
      } catch (txErr) {
        try {
          await tx.rollback();
        } catch {
          // ignore
        }
        throw txErr;
      }

      const refreshed = await db.execute({
        sql: 'SELECT * FROM episodes WHERE series_id = ? ORDER BY episode_number ASC',
        args: [seriesId],
      });
      res.json({ ok: true, episodes: refreshed.rows.map(serializeEpisodeRow) });
    } catch (err) {
      next(err);
    }
  }
);

// Edit an existing episode
router.put(
  '/episodes/:episodeId',
  requireOwnerOrAdminKey,
  async (req, res, next) => {
    try {
      const episodeId = Number(req.params.episodeId);
      if (!Number.isInteger(episodeId) || episodeId <= 0) {
        return res.status(400).json({ error: 'Invalid episode ID' });
      }

      const db = getDb();
      const existing = await db.execute({
        sql: 'SELECT * FROM episodes WHERE id = ?',
        args: [episodeId],
      });
      if (existing.rows.length === 0) {
        return res.status(404).json({ error: 'Episode not found' });
      }

      const cur = existing.rows[0];
      const title = String(req.body?.title ?? cur.title).trim();
      const episodeNumber =
        req.body?.episode_number !== undefined &&
        req.body?.episode_number !== ''
          ? Number(req.body.episode_number)
          : Number(cur.episode_number);
      const videoUrl = String(req.body?.video_url ?? cur.video_url).trim();
      const thumbnailUrl = String(
        req.body?.thumbnail_url ?? cur.thumbnail_url ?? ''
      ).trim();
      const durationSeconds =
        req.body?.duration_seconds !== undefined &&
        req.body?.duration_seconds !== ''
          ? Math.max(1, Number(req.body.duration_seconds))
          : Number(cur.duration_seconds || 60);

      if (!title) {
        return res.status(400).json({ error: 'title cannot be empty.' });
      }
      if (!Number.isInteger(episodeNumber) || episodeNumber <= 0) {
        return res
          .status(400)
          .json({ error: 'episode_number must be a positive integer.' });
      }
      if (!isValidHttpUrl(videoUrl) && !videoUrl.startsWith('/api/stream/')) {
        return res
          .status(400)
          .json({ error: 'video_url must start with http:// or https://' });
      }
      if (thumbnailUrl && !isValidAssetOrHttpUrl(thumbnailUrl)) {
        return res
          .status(400)
          .json({ error: 'thumbnail_url must start with http:// or https://' });
      }

      await db.execute({
        sql: `UPDATE episodes
              SET episode_number = ?, title = ?, video_url = ?, thumbnail_url = ?, duration_seconds = ?
              WHERE id = ?`,
        args: [
          episodeNumber,
          title,
          videoUrl,
          thumbnailUrl || null,
          durationSeconds,
          episodeId,
        ],
      });

      const updated = await db.execute({
        sql: 'SELECT * FROM episodes WHERE id = ?',
        args: [episodeId],
      });

      res.json({ ok: true, episode: serializeEpisodeRow(updated.rows[0]) });
    } catch (err) {
      if (String(err.message).includes('UNIQUE')) {
        return res
          .status(409)
          .json({ error: 'Another episode in this series already has that number.' });
      }
      next(err);
    }
  }
);

// Legacy single episode endpoint (supports multipart local upload fallback too)
router.post(
  '/episodes',
  requireOwnerOrAdminKey,
  uploadVideo.single('video'),
  async (req, res, next) => {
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
      } else if (videoUrl && !isValidHttpUrl(videoUrl)) {
        return res.status(400).json({
          error: 'video_url must start with http:// or https://',
        });
      }

      if (!Number.isInteger(seriesId) || !title || !videoUrl) {
        return res.status(400).json({
          error: 'series_id, title, and a valid video_url (http/https) are required.',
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
  }
);

router.delete(
  '/episodes/:episodeId',
  requireOwnerOrAdminKey,
  async (req, res, next) => {
    try {
      const id = Number(req.params.episodeId);
      if (!Number.isInteger(id) || id <= 0) {
        return res.status(400).json({ error: 'Invalid episode ID' });
      }
      const db = getDb();
      await db.batch([
        { sql: 'DELETE FROM likes WHERE episode_id = ?', args: [id] },
        { sql: 'DELETE FROM watch_progress WHERE episode_id = ?', args: [id] },
        { sql: 'DELETE FROM episodes WHERE id = ?', args: [id] },
      ]);
      res.json({ ok: true, deleted_id: id });
    } catch (err) {
      next(err);
    }
  }
);

router.post(
  '/release',
  requireOwnerOrAdminKey,
  uploadApk.single('apk'),
  async (req, res, next) => {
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
  }
);

export default router;
