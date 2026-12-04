import jwt from 'jsonwebtoken';
import type { FastifyRequest } from 'fastify';
import { unauthorized } from './errors.js';

export interface ParentClaims { parentId: string; familyId: string }

export function signParentToken(secret: string, expiresIn: string, c: ParentClaims): string {
  return jwt.sign({ fam: c.familyId }, secret, { subject: c.parentId, expiresIn: expiresIn as jwt.SignOptions['expiresIn'], algorithm: 'HS256', audience: 'kinguard-parent' });
}

export function verifyParentToken(secret: string, token: string | undefined): ParentClaims | null {
  if (!token) return null;
  try {
    const p = jwt.verify(token, secret, { algorithms: ['HS256'], audience: 'kinguard-parent' }) as jwt.JwtPayload;
    if (typeof p.sub !== 'string' || typeof p.fam !== 'string') return null;
    return { parentId: p.sub, familyId: p.fam };
  } catch {
    return null;
  }
}

export function bearer(req: FastifyRequest): string | undefined {
  const h = req.headers.authorization;
  if (!h) return undefined;
  const m = /^Bearer\s+(.+)$/i.exec(h);
  return m?.[1];
}

export function requireParent(secret: string, req: FastifyRequest): ParentClaims {
  const c = verifyParentToken(secret, bearer(req));
  if (!c) throw unauthorized('valid parent token required');
  return c;
}
