import mongoose, { type Model, type Types } from 'mongoose';

const { Schema } = mongoose;

export interface SessionDocument {
  _id: Types.ObjectId;
  tokenHash: string;
  ownerId: string;
  createdAt: Date;
  expiresAt: Date;
}

const sessionSchema = new Schema<SessionDocument>(
  {
    tokenHash: {
      type: String,
      required: true,
      unique: true,
      minlength: 64,
      maxlength: 64,
    },
    ownerId: {
      type: String,
      required: true,
      default: 'owner',
      index: true,
    },
    createdAt: { type: Date, required: true, default: Date.now },
    expiresAt: { type: Date, required: true },
  },
  {
    versionKey: false,
    collection: 'sessions',
  }
);

// MongoDB TTL monitor removes expired sessions automatically.
sessionSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

export const SessionModel: Model<SessionDocument> =
  (mongoose.models.Session as Model<SessionDocument> | undefined) ??
  mongoose.model<SessionDocument>('Session', sessionSchema);
