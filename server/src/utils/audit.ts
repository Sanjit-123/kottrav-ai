import { ClientSession, Types } from 'mongoose';
import { AuditLog } from '../models/AuditLog';

export interface AuditEntryInput {
  organizationId?: Types.ObjectId | string | null;
  actorId: Types.ObjectId | string;
  actorName: string;
  actorRole: string;
  action: string;
  entityType: string;
  entityId: Types.ObjectId | string;
  summary: string;
  previousState?: unknown;
  newState?: unknown;
  metadata?: Record<string, unknown>;
  session?: ClientSession | null;
}

export async function recordAuditLog(input: AuditEntryInput): Promise<void> {
  const doc = {
    organizationId: input.organizationId || undefined,
    actorId: input.actorId,
    actorName: input.actorName,
    actorRole: input.actorRole,
    action: input.action,
    entityType: input.entityType,
    entityId: String(input.entityId),
    summary: input.summary,
    previousState: input.previousState,
    newState: input.newState,
    metadata: input.metadata || {},
  };

  if (input.session) {
    await AuditLog.create([doc], { session: input.session });
  } else {
    await AuditLog.create(doc);
  }
}
