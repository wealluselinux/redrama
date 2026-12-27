import fs from 'node:fs';
import path from 'node:path';
import express from 'express';
import { getDb } from '../db.js';
import { config } from '../config.js';
import { requireAuth } from '../middleware/auth.js';

const router = express.Router();

function parseTags(raw) {
  try {
    const parsed = JSON.parse(raw || '[]');
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function serializeSeries(row, extra = {}) {
  return {
    id: Number(row.id),
    slug: row.slug,
    title: row.title,
    description: row.description,
    cover_url: row.cover_url,
    genre: row.genre,
    tags: parseTags(row.tags_json),
    is_featured: Boolean(Number(row.is_featured)),
    views: Number(row.views || 0),
    episode_count: Number(row.episode_count ?? extra.episode_count ?? 0),
    created_at: row.created_at,
    bookmarked: Boolean(extra.bookmarked ?? row.bookmarked ?? false),
    progress: extra.progress || null,
  };
}

function serializeEpisode(row, extra = {}) {
  return {
    id: Number(row.id),
    series_id: Number(row.series_id),
    episode_number: Number(row.episode_number),
    title: row.title,
    video_url: row.video_url,
    thumbnail_url: row.thumbnail_url || row.cover_url || '',
    duration_seconds: Number(row.duration_seconds || 60),
    views: Number(row.views || 0),
    like_count: Number(row.like_count ?? extra.like_count ?? 0),
    liked: Boolean(extra.liked ?? row.liked ?? false),
    created_at: row.created_at,
    ...(row.series_slug
      ? {
          series_slug: row.series_slug,
          series_title: row.series_title,
          series_description: row.series_description,
          series_cover_url: row.series_cover_url,
          series_genre: row.series_genre,
          series_tags: parseTags(row.series_tags_json),
          total_episodes: Number(row.total_episodes || 0),
          series_bookmarked: Boolean(extra.series_bookmarked ?? false),
        }
      : {}),
  };
}

router.get('/health', async (_req, res) => {
  try {
    const db = getDb();
    await db.execute('SELECT 1');
    res.json({
      status: 'ok',
      app: config.appName,
      db: 'connected',
      timestamp: new Date().toISOString(),
    });
  } catch (err) {
    res.status(503).json({
      status: 'error',
      app: config.appName,
      db: 'disconnected',
      error: err.message,
    });
  }
});

router.get('/config', async (_req, res, next) => {
  try {
    const db = getDb();
    const ownerRes = await db.execute({
      sql: 'SELECT id FROM users WHERE LOWER(email) = ? LIMIT 1',
      args: [config.ownerEmail],
    });
    res.json({
      appName: config.appName,
      tagline: config.appTagline,
      inviteOnly: true,
      ownerExists: ownerRes.rows.length > 0,
      apkExternalUrlConfigured: Boolean(config.apkDownloadUrl),
    });
  } catch (err) {
    next(err);
  }
});

// Protect all media, series, feed, progress, likes, bookmarks, and local streams behind JWT auth
router.use(requireAuth);

router.get('/genres', async (_req, res, next) => {
  try {
    const db = getDb();
    const result = await db.execute(
      `SELECT genre, COUNT(*) AS count FROM series GROUP BY genre ORDER BY count DESC, genre ASC`
    );
    res.json({
      genres: result.rows.map((r) => ({
        name: r.genre,
        count: Number(r.count),
      })),
    });
  } catch (err) {
    next(err);
  }
});

router.get('/series', async (req, res, next) => {
  try {
    const db = getDb();
    const { genre, q, featured, bookmarked } = req.query;
    const conditions = [];
    const args = [];

    if (genre && genre !== 'All') {
      conditions.push('LOWER(s.genre) = LOWER(?)');
      args.push(String(genre));
    }

    if (featured === 'true' || featured === '1') {
      conditions.push('s.is_featured = 1');
    }

    if (q && String(q).trim()) {
      const pattern = `%${String(q).trim().toLowerCase()}%`;
      conditions.push(
        '(LOWER(s.title) LIKE ? OR LOWER(s.description) LIKE ? OR LOWER(s.genre) LIKE ? OR LOWER(s.tags_json) LIKE ?)'
      );
      args.push(pattern, pattern, pattern, pattern);
    }

    if (bookmarked === 'true' || bookmarked === '1') {
      if (!req.actorId) {
        return res.json({ series: [] });
      }
      conditions.push(
        'EXISTS (SELECT 1 FROM bookmarks b WHERE b.series_id = s.id AND b.user_or_device_id = ?)'
      );
      args.push(req.actorId);
    }

    const whereClause =
      conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';

    const sql = `
      SELECT
        s.*,
        (SELECT COUNT(*) FROM episodes e WHERE e.series_id = s.id) AS episode_count
      FROM series s
      ${whereClause}
      ORDER BY s.is_featured DESC, s.views DESC, s.created_at DESC
    `;

    const result = await db.execute({ sql, args });

    let bookmarkSet = new Set();
    const progressMap = new Map();

    if (req.actorId) {
      const [bmRes, progRes] = await Promise.all([
        db.execute({
          sql: 'SELECT series_id FROM bookmarks WHERE user_or_device_id = ?',
          args: [req.actorId],
        }),
        db.execute({
          sql: `SELECT wp.series_id, wp.episode_id, wp.position_seconds, wp.updated_at, e.episode_number, e.duration_seconds
                FROM watch_progress wp
                JOIN episodes e ON e.id = wp.episode_id
                WHERE wp.user_or_device_id = ?`,
          args: [req.actorId],
        }),
      ]);

      bookmarkSet = new Set(bmRes.rows.map((r) => Number(r.series_id)));
      for (const p of progRes.rows) {
        progressMap.set(Number(p.series_id), {
          episode_id: Number(p.episode_id),
          episode_number: Number(p.episode_number),
          position_seconds: Number(p.position_seconds),
          duration_seconds: Number(p.duration_seconds || 60),
          updated_at: p.updated_at,
        });
      }
    }

    const series = result.rows.map((row) =>
      serializeSeries(row, {
        bookmarked: bookmarkSet.has(Number(row.id)),
        progress: progressMap.get(Number(row.id)) || null,
      })
    );

    res.json({ series });
  } catch (err) {
    next(err);
  }
});

router.get('/series/:slug', async (req, res, next) => {
  try {
    const db = getDb();
    const slug = String(req.params.slug || '').trim();
    const seriesRes = await db.execute({
      sql: 'SELECT * FROM series WHERE slug = ?',
      args: [slug],
    });

    if (seriesRes.rows.length === 0) {
      return res.status(404).json({ error: 'Series not found' });
    }

    const seriesRow = seriesRes.rows[0];
    const seriesId = Number(seriesRow.id);

    const epRes = await db.execute({
      sql: `SELECT e.*, (SELECT COUNT(*) FROM likes l WHERE l.episode_id = e.id) AS like_count
            FROM episodes e
            WHERE e.series_id = ?
            ORDER BY e.episode_number ASC`,
      args: [seriesId],
    });

    let bookmarked = false;
    let progress = null;
    let likedSet = new Set();

    if (req.actorId) {
      const [bmRes, progRes, likesRes] = await Promise.all([
        db.execute({
          sql: 'SELECT 1 FROM bookmarks WHERE user_or_device_id = ? AND series_id = ?',
          args: [req.actorId, seriesId],
        }),
        db.execute({
          sql: `SELECT wp.episode_id, wp.position_seconds, wp.updated_at, e.episode_number
                FROM watch_progress wp
                JOIN episodes e ON e.id = wp.episode_id
                WHERE wp.user_or_device_id = ? AND wp.series_id = ?`,
          args: [req.actorId, seriesId],
        }),
        db.execute({
          sql: `SELECT l.episode_id FROM likes l
                JOIN episodes e ON e.id = l.episode_id
                WHERE l.user_or_device_id = ? AND e.series_id = ?`,
          args: [req.actorId, seriesId],
        }),
      ]);

      bookmarked = bmRes.rows.length > 0;
      if (progRes.rows.length > 0) {
        const p = progRes.rows[0];
        progress = {
          episode_id: Number(p.episode_id),
          episode_number: Number(p.episode_number),
          position_seconds: Number(p.position_seconds),
          updated_at: p.updated_at,
        };
      }
      likedSet = new Set(likesRes.rows.map((r) => Number(r.episode_id)));
    }

    const episodes = epRes.rows.map((row) =>
      serializeEpisode(row, { liked: likedSet.has(Number(row.id)) })
    );

    res.json({
      series: serializeSeries(seriesRow, {
        episode_count: episodes.length,
        bookmarked,
        progress,
      }),
      episodes,
    });
  } catch (err) {
    next(err);
  }
});

router.get('/feed', async (req, res, next) => {
  try {
    const db = getDb();
    const { series: seriesSlug, limit } = req.query;
    const maxLimit = Math.min(Math.max(Number(limit) || 24, 1), 60);

    let sql;
    let args;

    if (seriesSlug) {
      sql = `
        SELECT
          e.*,
          (SELECT COUNT(*) FROM likes l WHERE l.episode_id = e.id) AS like_count,
          s.slug AS series_slug,
          s.title AS series_title,
          s.description AS series_description,
          s.cover_url AS series_cover_url,
          s.genre AS series_genre,
          s.tags_json AS series_tags_json,
          (SELECT COUNT(*) FROM episodes e2 WHERE e2.series_id = s.id) AS total_episodes
        FROM episodes e
        JOIN series s ON s.id = e.series_id
        WHERE s.slug = ?
        ORDER BY e.episode_number ASC
        LIMIT ?
      `;
      args = [String(seriesSlug), maxLimit];
    } else {
      sql = `
        SELECT
          e.*,
          (SELECT COUNT(*) FROM likes l WHERE l.episode_id = e.id) AS like_count,
          s.slug AS series_slug,
          s.title AS series_title,
          s.description AS series_description,
          s.cover_url AS series_cover_url,
          s.genre AS series_genre,
          s.tags_json AS series_tags_json,
          (SELECT COUNT(*) FROM episodes e2 WHERE e2.series_id = s.id) AS total_episodes
        FROM episodes e
        JOIN series s ON s.id = e.series_id
        ORDER BY
          CASE WHEN e.episode_number = 1 THEN 0 ELSE 1 END,
          e.views DESC,
          s.is_featured DESC,
          e.episode_number ASC
        LIMIT ?
      `;
      args = [maxLimit];
    }

    const result = await db.execute({ sql, args });

    let likedSet = new Set();
    let bookmarkSet = new Set();

    if (req.actorId) {
      const [likesRes, bmRes] = await Promise.all([
        db.execute({
          sql: 'SELECT episode_id FROM likes WHERE user_or_device_id = ?',
          args: [req.actorId],
        }),
        db.execute({
          sql: 'SELECT series_id FROM bookmarks WHERE user_or_device_id = ?',
          args: [req.actorId],
        }),
      ]);
      likedSet = new Set(likesRes.rows.map((r) => Number(r.episode_id)));
      bookmarkSet = new Set(bmRes.rows.map((r) => Number(r.series_id)));
    }

    const items = result.rows.map((row) =>
      serializeEpisode(row, {
        liked: likedSet.has(Number(row.id)),
        series_bookmarked: bookmarkSet.has(Number(row.series_id)),
      })
    );

    res.json({ items });
  } catch (err) {
    next(err);
  }
});

router.post('/episodes/:id/view', async (req, res, next) => {
  try {
    const db = getDb();
    const episodeId = Number(req.params.id);
    if (!Number.isInteger(episodeId) || episodeId <= 0) {
      return res.status(400).json({ error: 'Invalid episode ID' });
    }

    const ep = await db.execute({
      sql: 'SELECT series_id FROM episodes WHERE id = ?',
      args: [episodeId],
    });
    if (ep.rows.length === 0) {
      return res.status(404).json({ error: 'Episode not found' });
    }

    const seriesId = Number(ep.rows[0].series_id);
    await db.batch([
      {
        sql: 'UPDATE episodes SET views = views + 1 WHERE id = ?',
        args: [episodeId],
      },
      {
        sql: 'UPDATE series SET views = views + 1 WHERE id = ?',
        args: [seriesId],
      },
    ]);

    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});

router.get('/progress', async (req, res, next) => {
  try {
    if (!req.actorId) {
      return res.json({ progress: [] });
    }
    const db = getDb();
    const result = await db.execute({
      sql: `SELECT
              wp.series_id,
              wp.episode_id,
              wp.position_seconds,
              wp.updated_at,
              s.slug AS series_slug,
              s.title AS series_title,
              s.cover_url AS series_cover_url,
              s.genre AS series_genre,
              e.episode_number,
              e.title AS episode_title,
              e.duration_seconds
            FROM watch_progress wp
            JOIN series s ON s.id = wp.series_id
            JOIN episodes e ON e.id = wp.episode_id
            WHERE wp.user_or_device_id = ?
            ORDER BY wp.updated_at DESC`,
      args: [req.actorId],
    });

    res.json({
      progress: result.rows.map((r) => ({
        series_id: Number(r.series_id),
        series_slug: r.series_slug,
        series_title: r.series_title,
        series_cover_url: r.series_cover_url,
        series_genre: r.series_genre,
        episode_id: Number(r.episode_id),
        episode_number: Number(r.episode_number),
        episode_title: r.episode_title,
        position_seconds: Number(r.position_seconds),
        duration_seconds: Number(r.duration_seconds || 60),
        updated_at: r.updated_at,
      })),
    });
  } catch (err) {
    next(err);
  }
});

router.post('/progress', async (req, res, next) => {
  try {
    const actorId =
      req.actorId ||
      (req.body?.device_id
        ? `device:${String(req.body.device_id).replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 64)}`
        : null);

    if (!actorId) {
      return res.status(400).json({
        error: 'Provide an Authorization token or X-Device-Id header',
      });
    }

    const seriesId = Number(req.body?.series_id);
    const episodeId = Number(req.body?.episode_id);
    const positionSeconds = Math.max(0, Number(req.body?.position_seconds) || 0);

    if (!Number.isInteger(seriesId) || !Number.isInteger(episodeId)) {
      return res
        .status(400)
        .json({ error: 'series_id and episode_id are required integers' });
    }

    const db = getDb();
    await db.execute({
      sql: `INSERT INTO watch_progress (user_or_device_id, series_id, episode_id, position_seconds, updated_at)
            VALUES (?, ?, ?, ?, datetime('now'))
            ON CONFLICT(user_or_device_id, series_id)
            DO UPDATE SET
              episode_id = excluded.episode_id,
              position_seconds = excluded.position_seconds,
              updated_at = datetime('now')`,
      args: [actorId, seriesId, episodeId, positionSeconds],
    });

    res.json({
      ok: true,
      series_id: seriesId,
      episode_id: episodeId,
      position_seconds: positionSeconds,
    });
  } catch (err) {
    next(err);
  }
});

router.post('/likes/:episodeId', async (req, res, next) => {
  try {
    if (!req.actorId) {
      return res.status(400).json({
        error: 'Provide an Authorization token or X-Device-Id header',
      });
    }
    const episodeId = Number(req.params.episodeId);
    if (!Number.isInteger(episodeId) || episodeId <= 0) {
      return res.status(400).json({ error: 'Invalid episode ID' });
    }

    const db = getDb();
    const existing = await db.execute({
      sql: 'SELECT 1 FROM likes WHERE user_or_device_id = ? AND episode_id = ?',
      args: [req.actorId, episodeId],
    });

    let liked;
    if (existing.rows.length > 0) {
      await db.execute({
        sql: 'DELETE FROM likes WHERE user_or_device_id = ? AND episode_id = ?',
        args: [req.actorId, episodeId],
      });
      liked = false;
    } else {
      await db.execute({
        sql: 'INSERT OR IGNORE INTO likes (user_or_device_id, episode_id) VALUES (?, ?)',
        args: [req.actorId, episodeId],
      });
      liked = true;
    }

    const countRes = await db.execute({
      sql: 'SELECT COUNT(*) AS count FROM likes WHERE episode_id = ?',
      args: [episodeId],
    });

    res.json({
      episode_id: episodeId,
      liked,
      like_count: Number(countRes.rows[0]?.count || 0),
    });
  } catch (err) {
    next(err);
  }
});

router.post('/bookmarks/:seriesId', async (req, res, next) => {
  try {
    if (!req.actorId) {
      return res.status(400).json({
        error: 'Provide an Authorization token or X-Device-Id header',
      });
    }
    const seriesId = Number(req.params.seriesId);
    if (!Number.isInteger(seriesId) || seriesId <= 0) {
      return res.status(400).json({ error: 'Invalid series ID' });
    }

    const db = getDb();
    const existing = await db.execute({
      sql: 'SELECT 1 FROM bookmarks WHERE user_or_device_id = ? AND series_id = ?',
      args: [req.actorId, seriesId],
    });

    let bookmarked;
    if (existing.rows.length > 0) {
      await db.execute({
        sql: 'DELETE FROM bookmarks WHERE user_or_device_id = ? AND series_id = ?',
        args: [req.actorId, seriesId],
      });
      bookmarked = false;
    } else {
      await db.execute({
        sql: 'INSERT OR IGNORE INTO bookmarks (user_or_device_id, series_id) VALUES (?, ?)',
        args: [req.actorId, seriesId],
      });
      bookmarked = true;
    }

    res.json({ series_id: seriesId, bookmarked });
  } catch (err) {
    next(err);
  }
});

router.get('/bookmarks', async (req, res, next) => {
  try {
    if (!req.actorId) {
      return res.json({ series: [] });
    }
    const db = getDb();
    const result = await db.execute({
      sql: `SELECT
              s.*,
              (SELECT COUNT(*) FROM episodes e WHERE e.series_id = s.id) AS episode_count
            FROM bookmarks b
            JOIN series s ON s.id = b.series_id
            WHERE b.user_or_device_id = ?
            ORDER BY b.created_at DESC`,
      args: [req.actorId],
    });

    res.json({
      series: result.rows.map((row) =>
        serializeSeries(row, { bookmarked: true })
      ),
    });
  } catch (err) {
    next(err);
  }
});

// HTTP 206 Partial Content Range streaming for local uploaded MP4/WebM files
router.get('/stream/:filename', (req, res) => {
  const safeName = path.basename(String(req.params.filename || ''));
  const filePath = path.join(config.uploadsDir, safeName);

  if (!fs.existsSync(filePath)) {
    return res.status(404).json({ error: 'Video file not found' });
  }

  const stat = fs.statSync(filePath);
  const fileSize = stat.size;
  const ext = path.extname(safeName).toLowerCase();
  const mime =
    ext === '.webm'
      ? 'video/webm'
      : ext === '.m3u8'
        ? 'application/vnd.apple.mpegurl'
        : 'video/mp4';

  const range = req.headers.range;
  if (!range) {
    res.writeHead(200, {
      'Content-Length': fileSize,
      'Content-Type': mime,
      'Accept-Ranges': 'bytes',
      'Cache-Control': 'public, max-age=3600',
    });
    fs.createReadStream(filePath).pipe(res);
    return;
  }

  const match = /^bytes=(\d*)-(\d*)$/.exec(range);
  if (!match) {
    return res.status(416).set('Content-Range', `bytes */${fileSize}`).end();
  }

  const start = match[1] ? Number(match[1]) : 0;
  const end = match[2]
    ? Math.min(Number(match[2]), fileSize - 1)
    : Math.min(start + 1024 * 1024 * 2 - 1, fileSize - 1);

  if (start >= fileSize || start > end) {
    return res.status(416).set('Content-Range', `bytes */${fileSize}`).end();
  }

  const chunkSize = end - start + 1;
  res.writeHead(206, {
    'Content-Range': `bytes ${start}-${end}/${fileSize}`,
    'Accept-Ranges': 'bytes',
    'Content-Length': chunkSize,
    'Content-Type': mime,
    'Cache-Control': 'public, max-age=3600',
  });

  fs.createReadStream(filePath, { start, end }).pipe(res);
});

export default router;
