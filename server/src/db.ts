import mongoose from 'mongoose';
import { OwnerModel } from './models/Owner.js';
import { SessionModel } from './models/Session.js';
import { WorkspaceModel } from './models/Workspace.js';

export async function connectDatabase(uri: string, dbName?: string): Promise<typeof mongoose.connection> {
  if (mongoose.connection.readyState === 0) {
    await mongoose.connect(uri, {
      ...(dbName ? { dbName } : {}),
      serverSelectionTimeoutMS: 10_000,
      autoIndex: true,
    });
  }
  // Ensure the singleton owner, session TTL, and workspace ownership indexes exist before serving requests.
  await Promise.all([OwnerModel.init(), SessionModel.init(), WorkspaceModel.init()]);
  return mongoose.connection;
}

export async function disconnectDatabase(): Promise<void> {
  if (mongoose.connection.readyState !== 0) {
    await mongoose.disconnect();
  }
}
