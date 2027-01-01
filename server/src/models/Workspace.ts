import mongoose, { type Model } from 'mongoose';

const { Schema } = mongoose;

export const WORKSPACE_RECEIPT_LIMIT = 100;

export interface WorkspaceReceiptDocument {
  requestId: string;
  commandType: string;
  revision: number;
  result: unknown;
  toasts: Array<{ message: string; tone?: string }>;
  createdAt: Date;
}

export interface WorkspaceDocument {
  _id: mongoose.Types.ObjectId;
  ownerId: string;
  revision: number;
  state: Record<string, unknown>;
  receipts: WorkspaceReceiptDocument[];
  createdAt: Date;
  updatedAt: Date;
}

const receiptSchema = new Schema<WorkspaceReceiptDocument>(
  {
    requestId: { type: String, required: true },
    commandType: { type: String, required: true },
    revision: { type: Number, required: true },
    result: { type: Schema.Types.Mixed, default: null },
    toasts: { type: Schema.Types.Mixed, default: [] },
    createdAt: { type: Date, required: true },
  },
  { _id: false }
);

const workspaceSchema = new Schema<WorkspaceDocument>(
  {
    ownerId: { type: String, required: true, unique: true, index: true },
    revision: { type: Number, required: true, default: 1, min: 1 },
    state: { type: Schema.Types.Mixed, required: true },
    receipts: { type: [receiptSchema], default: [] },
    createdAt: { type: Date, required: true, default: Date.now },
    updatedAt: { type: Date, required: true, default: Date.now },
  },
  {
    versionKey: false,
    collection: 'workspaces',
    minimize: false,
  }
);

export const WorkspaceModel: Model<WorkspaceDocument> =
  (mongoose.models.Workspace as Model<WorkspaceDocument> | undefined) ??
  mongoose.model<WorkspaceDocument>('Workspace', workspaceSchema);
