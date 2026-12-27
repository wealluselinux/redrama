import express from 'express';
import bcrypt from 'bcryptjs';
import { getDb } from '../db.js';
import { config } from '../config.js';
import {
  requireAuth,
  serializeUser,
  signToken,
} from '../middleware/auth.js';

const router = express.Router();

async function ownerAccountExists(db = getDb()) {
  const res = await db.execute({
    sql: `SELECT id FROM users WHERE LOWER(email) = ? LIMIT 1`,
    args: [config.ownerEmail],
  });
  return res.rows.length > 0;
}

// Public helper so Web & Android signup UI know if the entered email qualifies for first-time Owner setup
router.post('/check-email', async (req, res, next) => {
  try {
    const email = String(req.body?.email || '').trim().toLowerCase();
    const ownerExists = await ownerAccountExists();
    const isOwnerSetup = Boolean(
      email && email === config.ownerEmail && !ownerExists
    );
    res.json({
      requiresAccessCode: !isOwnerSetup,
      isOwnerSetup,
      ownerExists,
    });
  } catch (err) {
    next(err);
  }
});

router.get('/setup-status', async (_req, res, next) => {
  try {
    const ownerExists = await ownerAccountExists();
    res.json({
      inviteOnly: true,
      ownerExists,
    });
  } catch (err) {
    next(err);
  }
});

router.post('/register', async (req, res, next) => {
  try {
    const username = String(req.body?.username || '').trim();
    const email = String(req.body?.email || '').trim().toLowerCase();
    const password = String(req.body?.password || '');
    const rawAccessCode = String(
      req.body?.access_code ?? req.body?.accessCode ?? ''
    )
      .trim()
      .toUpperCase();

    if (username.length < 3 || username.length > 32) {
      return res
        .status(400)
        .json({ error: 'Username must be 3–32 characters.' });
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      return res.status(400).json({ error: 'Valid email is required.' });
    }
    if (password.length < 6) {
      return res
        .status(400)
        .json({ error: 'Password must be at least 6 characters.' });
    }

    const db = getDb();

    // 1. Designated Owner Email Rule (first-time bypass, locked thereafter)
    if (email === config.ownerEmail) {
      const existingOwner = await db.execute({
        sql: 'SELECT id FROM users WHERE LOWER(email) = ?',
        args: [config.ownerEmail],
      });
      if (existingOwner.rows.length > 0) {
        return res.status(409).json({
          error: 'Owner account already exists. Please sign in instead.',
        });
      }

      const usernameTaken = await db.execute({
        sql: 'SELECT id FROM users WHERE LOWER(username) = ?',
        args: [username.toLowerCase()],
      });
      if (usernameTaken.rows.length > 0) {
        return res.status(409).json({ error: 'Username is already taken.' });
      }

      const hash = await bcrypt.hash(password, 10);
      const inserted = await db.execute({
        sql: `INSERT INTO users (username, email, password_hash, role) VALUES (?, ?, ?, 'owner')`,
        args: [username, email, hash],
      });

      const user = serializeUser({
        id: Number(inserted.lastInsertRowid),
        username,
        email,
        role: 'owner',
      });

      const token = signToken(user);
      return res.status(201).json({ user, token });
    }

    // 2. Invite-Only Enforcement for Every Other Email Address
    if (!rawAccessCode) {
      return res.status(403).json({
        error: 'Invalid or already used access code.',
      });
    }

    const existingUser = await db.execute({
      sql: 'SELECT id FROM users WHERE LOWER(email) = ? OR LOWER(username) = ?',
      args: [email, username.toLowerCase()],
    });
    if (existingUser.rows.length > 0) {
      return res
        .status(409)
        .json({ error: 'Username or email is already registered.' });
    }

    const hash = await bcrypt.hash(password, 10);

    // Atomic one-time access code validation + user creation + redemption
    const tx = await db.transaction('write');
    try {
      const codeRes = await tx.execute({
        sql: `SELECT id, code, status FROM access_codes WHERE UPPER(code) = ? AND status = 'unused'`,
        args: [rawAccessCode],
      });

      if (codeRes.rows.length === 0) {
        await tx.rollback();
        return res.status(403).json({
          error: 'Invalid or already used access code.',
        });
      }

      const codeId = Number(codeRes.rows[0].id);

      const inserted = await tx.execute({
        sql: `INSERT INTO users (username, email, password_hash, role) VALUES (?, ?, ?, 'user')`,
        args: [username, email, hash],
      });
      const userId = Number(inserted.lastInsertRowid);

      const redeemed = await tx.execute({
        sql: `UPDATE access_codes
              SET status = 'used',
                  used_by_user_id = ?,
                  used_by_email = ?,
                  used_at = datetime('now')
              WHERE id = ? AND status = 'unused'`,
        args: [userId, email, codeId],
      });

      if (Number(redeemed.rowsAffected || 0) !== 1) {
        await tx.rollback();
        return res.status(403).json({
          error: 'Invalid or already used access code.',
        });
      }

      await tx.commit();

      const user = serializeUser({
        id: userId,
        username,
        email,
        role: 'user',
      });
      const token = signToken(user);
      return res.status(201).json({ user, token });
    } catch (txErr) {
      try {
        await tx.rollback();
      } catch {
        // Already rolled back
      }
      if (String(txErr.message).includes('UNIQUE')) {
        return res
          .status(409)
          .json({ error: 'Username or email is already registered.' });
      }
      throw txErr;
    }
  } catch (err) {
    next(err);
  }
});

router.post('/login', async (req, res, next) => {
  try {
    const identifier = String(
      req.body?.email || req.body?.username || req.body?.identifier || ''
    )
      .trim()
      .toLowerCase();
    const password = String(req.body?.password || '');

    if (!identifier || !password) {
      return res
        .status(400)
        .json({ error: 'Email/username and password are required.' });
    }

    const db = getDb();
    const result = await db.execute({
      sql: 'SELECT * FROM users WHERE LOWER(email) = ? OR LOWER(username) = ?',
      args: [identifier, identifier],
    });

    if (result.rows.length === 0) {
      return res.status(401).json({ error: 'Invalid credentials.' });
    }

    const row = result.rows[0];
    const valid = await bcrypt.compare(password, row.password_hash);
    if (!valid) {
      return res.status(401).json({ error: 'Invalid credentials.' });
    }

    const user = serializeUser(row);
    const token = signToken(user);
    res.json({ user, token });
  } catch (err) {
    next(err);
  }
});

router.get('/me', requireAuth, (req, res) => {
  res.json({ user: req.user });
});

router.post('/sync', requireAuth, (_req, res) => {
  res.json({ ok: true, merged: true });
});

export default router;
