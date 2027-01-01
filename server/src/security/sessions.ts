import type { Types } from 'mongoose';
import { SessionModel } from '../models/Session.js';
import { generateOpaqueToken, hashToken } from './tokens.js';

export interface CreatedSession {
  token: string;
  sessionId: string;
  expiresAt: Date;
}

export interface ActiveSession {
  sessionId: Types.ObjectId;
  ownerId: string;
  expiresAt: Date;
}

export async function createSession(
  ownerId: string,
  ttlMs: number,
  now: Date = new Date()
): Promise<CreatedSession> {
  const token = generateOpaqueToken();
  const tokenHash = hashToken(token);
  const expiresAt = new Date(now.getTime() + ttlMs);
  const doc = await SessionModel.create({
    tokenHash,
    ownerId,
    createdAt: now,
    expiresAt,
  });
  return {
    token,
    sessionId: doc._id.toString(),
    expiresAt,
  };
}

export async function findActiveSession(
  token: string | undefined,
  now: Date = new Date()
): Promise<ActiveSession | null> {
  if (!token || token.length < 32 || token.length > 256) return null;
  const tokenHash = hashToken(token);
  const session = await SessionModel.findOne({
    tokenHash,
    expiresAt: { $gt: now },
  }).lean();
  if (!session) return null;
  return {
    sessionId: session._id,
    ownerId: session.ownerId,
    expiresAt: session.expiresAt,
  };
}

export async function revokeSessionByToken(token: string | undefined): Promise<void> {
  if (!token) return;
  await SessionModel.deleteOne({ tokenHash: hashToken(token) });
}
