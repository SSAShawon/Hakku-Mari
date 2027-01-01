import mongoose from 'mongoose';
import { OwnerModel } from './models/Owner.js';
import { SessionModel } from './models/Session.js';
import { WorkspaceModel } from './models/Workspace.js';

let connectPromise: Promise<typeof mongoose.connection> | null = null;

async function ensureIndexes(): Promise<void> {
  // Ensure the singleton owner, session TTL, and workspace ownership indexes exist before serving requests.
  await Promise.all([OwnerModel.init(), SessionModel.init(), WorkspaceModel.init()]);
}

export async function connectDatabase(uri: string, dbName?: string): Promise<typeof mongoose.connection> {
  // A dropped/closing connection needs a fresh attempt rather than a stale resolved promise.
  if (mongoose.connection.readyState === 0) {
    connectPromise = null;
  }

  if (mongoose.connection.readyState === 1) {
    await ensureIndexes();
    return mongoose.connection;
  }

  if (!connectPromise) {
    connectPromise = (async () => {
      await mongoose.connect(uri, {
        ...(dbName ? { dbName } : {}),
        serverSelectionTimeoutMS: 10_000,
        autoIndex: true,
      });
      await ensureIndexes();
      return mongoose.connection;
    })().catch((error: unknown) => {
      connectPromise = null;
      throw error;
    });
  }

  return connectPromise;
}

export async function disconnectDatabase(): Promise<void> {
  connectPromise = null;
  if (mongoose.connection.readyState !== 0) {
    await mongoose.disconnect();
  }
}
