import fs from 'node:fs';
import path from 'node:path';
import { createClient } from '@libsql/client';
import { config, ROOT_DIR } from './config.js';

let client;

export function getDb() {
  if (!client) {
    const dbUrl =
      config.tursoUrl || `file:${path.join(ROOT_DIR, 'server', 'local.db')}`;
    const opts = { url: dbUrl };
    if (config.tursoUrl && config.tursoAuthToken) {
      opts.authToken = config.tursoAuthToken;
    }
    if (dbUrl.startsWith('file:')) {
      const dir = path.dirname(dbUrl.slice(5));
      fs.mkdirSync(dir, { recursive: true });
    }
    client = createClient(opts);
  }
  return client;
}

export const SEED_SERIES = [
  {
    slug: 'the-secret-heir-of-obsidian-tower',
    title: 'The Secret Heir of Obsidian Tower',
    description:
      'Fired and humiliated on her wedding eve, Maya takes a midnight temp job at Obsidian Corp—unaware the ruthless CEO is searching for the missing heiress whose locket she wears.',
    cover_url: '/assets/posters/obsidian-tower.svg',
    genre: 'Billionaire',
    tags: ['Billionaire', 'Secret Identity', 'Revenge', 'Romance'],
    is_featured: 1,
    views: 482900,
    episodes: [
      {
        episode_number: 1,
        title: 'The Midnight NDA',
        video_url:
          'https://commondatastorage.googleapis.com/gtv-videos-bucket/sample/ForBiggerBlazes.mp4',
        thumbnail_url: '/assets/posters/obsidian-tower.svg',
        duration_seconds: 15,
        views: 184200,
      },
      {
        episode_number: 2,
        title: 'Penthouse Floor 88',
        video_url:
          'https://commondatastorage.googleapis.com/gtv-videos-bucket/sample/ForBiggerEscapes.mp4',
        thumbnail_url: '/assets/posters/obsidian-tower.svg',
        duration_seconds: 15,
        views: 132100,
      },
      {
        episode_number: 3,
        title: 'The Locket on the Boardroom Table',
        video_url:
          'https://commondatastorage.googleapis.com/gtv-videos-bucket/sample/ForBiggerFun.mp4',
        thumbnail_url: '/assets/posters/obsidian-tower.svg',
        duration_seconds: 60,
        views: 98400,
      },
      {
        episode_number: 4,
        title: 'Hostile Takeover at Dawn',
        video_url:
          'https://commondatastorage.googleapis.com/gtv-videos-bucket/sample/ForBiggerJoyrides.mp4',
        thumbnail_url: '/assets/posters/obsidian-tower.svg',
        duration_seconds: 15,
        views: 68200,
      },
    ],
  },
  {
    slug: 'echoes-of-2099',
    title: 'Echoes of 2099',
    description:
      'When a courier in Neo-Seoul intercepts a neural message from her future self warning of a 60-second blackout, she has four minutes to rewrite who survives the syndicate purge.',
    cover_url: '/assets/posters/echoes-2099.svg',
    genre: 'Sci-Fi',
    tags: ['Sci-Fi', 'Time Loop', 'Cyberpunk', 'Thriller'],
    is_featured: 1,
    views: 367400,
    episodes: [
      {
        episode_number: 1,
        title: 'Signal From Sector Zero',
        video_url:
          'https://commondatastorage.googleapis.com/gtv-videos-bucket/sample/ForBiggerMeltdowns.mp4',
        thumbnail_url: '/assets/posters/echoes-2099.svg',
        duration_seconds: 15,
        views: 141000,
      },
      {
        episode_number: 2,
        title: 'Sixty Seconds Before Dark',
        video_url:
          'https://commondatastorage.googleapis.com/gtv-videos-bucket/sample/ForBiggerEscapes.mp4',
        thumbnail_url: '/assets/posters/echoes-2099.svg',
        duration_seconds: 15,
        views: 109300,
      },
      {
        episode_number: 3,
        title: 'Memory Broker',
        video_url:
          'https://commondatastorage.googleapis.com/gtv-videos-bucket/sample/WeAreGoingOnBullrun.mp4',
        thumbnail_url: '/assets/posters/echoes-2099.svg',
        duration_seconds: 47,
        views: 67800,
      },
      {
        episode_number: 4,
        title: 'Override Protocol',
        video_url:
          'https://commondatastorage.googleapis.com/gtv-videos-bucket/sample/ForBiggerBlazes.mp4',
        thumbnail_url: '/assets/posters/echoes-2099.svg',
        duration_seconds: 15,
        views: 49300,
      },
    ],
  },
  {
    slug: 'crimson-checkmate',
    title: 'Crimson Checkmate',
    description:
      'Framed for embezzlement by her own family, chess prodigy Elena returns under an alias to dismantle their empire—one ruthless gala bet at a time.',
    cover_url: '/assets/posters/crimson-checkmate.svg',
    genre: 'Revenge',
    tags: ['Revenge', 'High Society', 'Mind Games', 'Drama'],
    is_featured: 1,
    views: 529100,
    episodes: [
      {
        episode_number: 1,
        title: 'The Gala Invitation',
        video_url:
          'https://commondatastorage.googleapis.com/gtv-videos-bucket/sample/ForBiggerJoyrides.mp4',
        thumbnail_url: '/assets/posters/crimson-checkmate.svg',
        duration_seconds: 15,
        views: 210500,
      },
      {
        episode_number: 2,
        title: 'Poison in the Champagne',
        video_url:
          'https://commondatastorage.googleapis.com/gtv-videos-bucket/sample/ForBiggerBlazes.mp4',
        thumbnail_url: '/assets/posters/crimson-checkmate.svg',
        duration_seconds: 15,
        views: 145600,
      },
      {
        episode_number: 3,
        title: 'Queen Sacrifice',
        video_url:
          'https://commondatastorage.googleapis.com/gtv-videos-bucket/sample/ForBiggerMeltdowns.mp4',
        thumbnail_url: '/assets/posters/crimson-checkmate.svg',
        duration_seconds: 15,
        views: 102000,
      },
      {
        episode_number: 4,
        title: 'Checkmate in Three',
        video_url:
          'https://commondatastorage.googleapis.com/gtv-videos-bucket/sample/ForBiggerFun.mp4',
        thumbnail_url: '/assets/posters/crimson-checkmate.svg',
        duration_seconds: 60,
        views: 71000,
      },
    ],
  },
  {
    slug: 'last-train-to-blackwater',
    title: 'Last Train to Blackwater',
    description:
      'Seven strangers board the 11:59 PM sleeper express. When the conductor vanishes between tunnels, every passenger receives a text revealing someone else’s secret.',
    cover_url: '/assets/posters/blackwater-train.svg',
    genre: 'Thriller',
    tags: ['Thriller', 'Mystery', 'Locked Room', 'Suspense'],
    is_featured: 0,
    views: 294800,
    episodes: [
      {
        episode_number: 1,
        title: 'Carriage Four',
        video_url:
          'https://commondatastorage.googleapis.com/gtv-videos-bucket/sample/SubaruOutbackOnStreetAndDirt.mp4',
        thumbnail_url: '/assets/posters/blackwater-train.svg',
        duration_seconds: 60,
        views: 118200,
      },
      {
        episode_number: 2,
        title: 'Dead Signal',
        video_url:
          'https://commondatastorage.googleapis.com/gtv-videos-bucket/sample/ForBiggerEscapes.mp4',
        thumbnail_url: '/assets/posters/blackwater-train.svg',
        duration_seconds: 15,
        views: 84400,
      },
      {
        episode_number: 3,
        title: 'The Emergency Brake',
        video_url:
          'https://commondatastorage.googleapis.com/gtv-videos-bucket/sample/ForBiggerMeltdowns.mp4',
        thumbnail_url: '/assets/posters/blackwater-train.svg',
        duration_seconds: 15,
        views: 56200,
      },
      {
        episode_number: 4,
        title: 'No One Gets Off Alive',
        video_url:
          'https://commondatastorage.googleapis.com/gtv-videos-bucket/sample/ForBiggerJoyrides.mp4',
        thumbnail_url: '/assets/posters/blackwater-train.svg',
        duration_seconds: 15,
        views: 36000,
      },
    ],
  },
];

export async function initDatabase() {
  const db = getDb();

  await db.batch([
    `CREATE TABLE IF NOT EXISTS users (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      username TEXT NOT NULL UNIQUE,
      email TEXT NOT NULL UNIQUE,
      password_hash TEXT NOT NULL,
      role TEXT NOT NULL DEFAULT 'user',
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    )`,
    `CREATE TABLE IF NOT EXISTS series (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      slug TEXT NOT NULL UNIQUE,
      title TEXT NOT NULL,
      description TEXT NOT NULL,
      cover_url TEXT NOT NULL,
      genre TEXT NOT NULL,
      tags_json TEXT NOT NULL DEFAULT '[]',
      is_featured INTEGER NOT NULL DEFAULT 0,
      views INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    )`,
    `CREATE TABLE IF NOT EXISTS episodes (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      series_id INTEGER NOT NULL,
      episode_number INTEGER NOT NULL,
      title TEXT NOT NULL,
      video_url TEXT NOT NULL,
      thumbnail_url TEXT,
      duration_seconds INTEGER NOT NULL DEFAULT 60,
      views INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      UNIQUE(series_id, episode_number),
      FOREIGN KEY (series_id) REFERENCES series(id) ON DELETE CASCADE
    )`,
    `CREATE TABLE IF NOT EXISTS watch_progress (
      user_or_device_id TEXT NOT NULL,
      series_id INTEGER NOT NULL,
      episode_id INTEGER NOT NULL,
      position_seconds REAL NOT NULL DEFAULT 0,
      updated_at TEXT NOT NULL DEFAULT (datetime('now')),
      PRIMARY KEY (user_or_device_id, series_id),
      FOREIGN KEY (series_id) REFERENCES series(id) ON DELETE CASCADE,
      FOREIGN KEY (episode_id) REFERENCES episodes(id) ON DELETE CASCADE
    )`,
    `CREATE TABLE IF NOT EXISTS bookmarks (
      user_or_device_id TEXT NOT NULL,
      series_id INTEGER NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      PRIMARY KEY (user_or_device_id, series_id),
      FOREIGN KEY (series_id) REFERENCES series(id) ON DELETE CASCADE
    )`,
    `CREATE TABLE IF NOT EXISTS likes (
      user_or_device_id TEXT NOT NULL,
      episode_id INTEGER NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      PRIMARY KEY (user_or_device_id, episode_id),
      FOREIGN KEY (episode_id) REFERENCES episodes(id) ON DELETE CASCADE
    )`,
    `CREATE TABLE IF NOT EXISTS app_stats (
      key TEXT PRIMARY KEY,
      value INTEGER NOT NULL DEFAULT 0
    )`,
    `CREATE TABLE IF NOT EXISTS access_codes (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      code TEXT NOT NULL UNIQUE,
      label TEXT NOT NULL DEFAULT '',
      status TEXT NOT NULL DEFAULT 'unused',
      created_by INTEGER,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      used_by_user_id INTEGER,
      used_by_email TEXT,
      used_at TEXT,
      FOREIGN KEY (created_by) REFERENCES users(id) ON DELETE SET NULL,
      FOREIGN KEY (used_by_user_id) REFERENCES users(id) ON DELETE SET NULL
    )`,
    `INSERT OR IGNORE INTO app_stats (key, value) VALUES ('apk_downloads', 0)`,
  ]);

  await seedIfEmpty(db);
}

export async function seedIfEmpty(db = getDb(), { force = false } = {}) {
  const countRes = await db.execute('SELECT COUNT(*) AS count FROM series');
  const existing = Number(countRes.rows[0]?.count || 0);
  if (existing > 0 && !force) {
    return { seeded: false, existing };
  }

  let insertedSeries = 0;
  let insertedEpisodes = 0;

  for (const s of SEED_SERIES) {
    const existingRow = await db.execute({
      sql: 'SELECT id FROM series WHERE slug = ?',
      args: [s.slug],
    });

    let seriesId;
    if (existingRow.rows.length > 0) {
      seriesId = Number(existingRow.rows[0].id);
    } else {
      const insertSeries = await db.execute({
        sql: `INSERT INTO series (slug, title, description, cover_url, genre, tags_json, is_featured, views)
              VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
        args: [
          s.slug,
          s.title,
          s.description,
          s.cover_url,
          s.genre,
          JSON.stringify(s.tags),
          s.is_featured,
          s.views,
        ],
      });
      seriesId = Number(insertSeries.lastInsertRowid);
      insertedSeries += 1;
    }

    for (const ep of s.episodes) {
      const res = await db.execute({
        sql: `INSERT OR IGNORE INTO episodes
              (series_id, episode_number, title, video_url, thumbnail_url, duration_seconds, views)
              VALUES (?, ?, ?, ?, ?, ?, ?)`,
        args: [
          seriesId,
          ep.episode_number,
          ep.title,
          ep.video_url,
          ep.thumbnail_url,
          ep.duration_seconds,
          ep.views,
        ],
      });
      if (res.rowsAffected > 0) {
        insertedEpisodes += 1;
      }
    }
  }

  return { seeded: true, insertedSeries, insertedEpisodes };
}
