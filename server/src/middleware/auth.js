import crypto from 'node:crypto';
import jwt from 'jsonwebtoken';
import { config } from '../config.js';
import { getDb } from '../db.js';

export function isOwnerUser(user) {
  return Boolean(
    user &&
      user.role === 'owner' &&
      String(user.email || '').toLowerCase() === config.ownerEmail
  );
}

export function serializeUser(row) {
  const email = String(row.email || '').toLowerCase();
  const role = row.role || 'user';
  return {
    id: Number(row.id),
    username: row.username,
    email,
    role,
    isOwner: role === 'owner' && email === config.ownerEmail,
  };
}

export function signToken(user) {
  return jwt.sign(
    {
      sub: String(user.id),
      username: user.username,
      email: String(user.email || '').toLowerCase(),
      role: user.role || 'user',
    },
    config.jwtSecret,
    { expiresIn: '30d' }
  );
}

function extractToken(req) {
  const header = req.headers.authorization || '';
  if (header.startsWith('Bearer ')) {
    return header.slice(7).trim();
  }
  if (typeof req.query?.token === 'string' && req.query.token.trim()) {
    return req.query.token.trim();
  }
  return '';
}

async function resolveUserFromRequest(req) {
  const token = extractToken(req);
  if (!token) return null;

  let payload;
  try {
    payload = jwt.verify(token, config.jwtSecret);
  } catch {
    return null;
  }

  const userId = Number(payload.sub);
  if (!Number.isInteger(userId) || userId <= 0) return null;

  const db = getDb();
  const res = await db.execute({
    sql: 'SELECT id, username, email, role FROM users WHERE id = ?',
    args: [userId],
  });
  if (res.rows.length === 0) return null;

  return serializeUser(res.rows[0]);
}

export async function optionalAuth(req, _res, next) {
  try {
    const user = await resolveUserFromRequest(req);
    req.user = user;
    req.actorId = user ? `user:${user.id}` : null;
    next();
  } catch (err) {
    next(err);
  }
}

export async function requireAuth(req, res, next) {
  try {
    const user = await resolveUserFromRequest(req);
    if (!user) {
      return res.status(401).json({
        error: 'Authentication required. Please sign in to access ReDrama.',
      });
    }
    req.user = user;
    req.actorId = `user:${user.id}`;
    next();
  } catch (err) {
    next(err);
  }
}

export async function requireOwner(req, res, next) {
  try {
    const user = await resolveUserFromRequest(req);
    if (!user) {
      return res.status(401).json({
        error: 'Authentication required.',
      });
    }
    if (!isOwnerUser(user)) {
      return res.status(403).json({
        error: 'Forbidden. Owner access is required for the Admin Center.',
      });
    }
    req.user = user;
    req.actorId = `user:${user.id}`;
    req.isOwner = true;
    next();
  } catch (err) {
    next(err);
  }
}

function safeEqual(a, b) {
  const bufA = Buffer.from(String(a || ''));
  const bufB = Buffer.from(String(b || ''));
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

// Allows either an authenticated Owner JWT OR a matching x-admin-api-key header
export async function requireOwnerOrAdminKey(req, res, next) {
  try {
    const providedKey =
      req.headers['x-admin-api-key'] || req.headers['x-admin-key'] || '';
    if (
      providedKey &&
      config.adminApiKey &&
      safeEqual(providedKey, config.adminApiKey)
    ) {
      req.isOwner = true;
      return next();
    }

    const user = await resolveUserFromRequest(req);
    if (!user) {
      return res.status(401).json({
        error: 'Authentication required. Sign in as owner or provide x-admin-api-key.',
      });
    }
    if (!isOwnerUser(user)) {
      return res.status(403).json({
        error: 'Forbidden. Owner access is required.',
      });
    }
    req.user = user;
    req.actorId = `user:${user.id}`;
    req.isOwner = true;
    next();
  } catch (err) {
    next(err);
  }
}
