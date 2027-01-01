import mongoose, { type Model } from 'mongoose';

const { Schema } = mongoose;

export const OWNER_SINGLETON_ID = 'owner' as const;

export interface OwnerDocument {
  _id: string;
  username: string;
  passwordHash: string;
  passwordAlgorithm: 'argon2id';
  createdAt: Date;
  updatedAt: Date;
}

const ownerSchema = new Schema<OwnerDocument>(
  {
    _id: {
      type: String,
      required: true,
      immutable: true,
      enum: [OWNER_SINGLETON_ID],
    },
    username: {
      type: String,
      required: true,
      trim: true,
      lowercase: true,
      minlength: 1,
      maxlength: 64,
    },
    passwordHash: {
      type: String,
      required: true,
      select: false,
    },
    passwordAlgorithm: {
      type: String,
      required: true,
      enum: ['argon2id'],
      default: 'argon2id',
    },
    createdAt: { type: Date, required: true, default: Date.now },
    updatedAt: { type: Date, required: true, default: Date.now },
  },
  {
    versionKey: false,
    collection: 'owners',
  }
);

ownerSchema.set('toJSON', {
  transform(_doc, ret) {
    const output = { ...(ret as unknown as Record<string, unknown>) };
    delete output.passwordHash;
    delete output.passwordAlgorithm;
    delete output.__v;
    return output;
  },
});

export const OwnerModel: Model<OwnerDocument> =
  (mongoose.models.Owner as Model<OwnerDocument> | undefined) ??
  mongoose.model<OwnerDocument>('Owner', ownerSchema);
