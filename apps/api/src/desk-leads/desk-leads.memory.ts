import type { FrontDeskStage } from '@easycasa/shared';

import type {
  DeskConversation,
  DeskLeadPatch,
  DeskLeadRecord,
  DeskLeadsStore,
} from './desk-leads.types';

export class MemoryDeskLeadsStore implements DeskLeadsStore {
  readonly rows: DeskLeadRecord[] = [];
  readonly callbacks = new Map<string, string>();
  readonly lastConversation = new Map<string, Date>();
  readonly conversationRows = new Map<string, DeskConversation[]>();
  readonly silvi = new Set<string>();
  readonly audits: Array<{ actor: string; action: string; entityId: string }> = [];

  async listActive(): Promise<DeskLeadRecord[]> {
    return this.rows.map((row) => ({ ...row, deskLabels: [...row.deskLabels], deskFlags: [...row.deskFlags] }));
  }

  async findById(id: string): Promise<DeskLeadRecord | null> {
    const row = this.rows.find((item) => item.id === id);
    return row ? { ...row, deskLabels: [...row.deskLabels], deskFlags: [...row.deskFlags] } : null;
  }

  async findByDigits(digits: string): Promise<DeskLeadRecord[]> {
    return this.rows
      .filter((row) => (row.deskE164 || row.phone || '').replace(/\D/g, '') === digits)
      .sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime())
      .map((row) => ({ ...row, deskLabels: [...row.deskLabels], deskFlags: [...row.deskFlags] }));
  }

  async create(input: {
    fullName: string;
    phone: string;
    locale: string;
    source: string;
    deskE164: string;
    deskLanguage: string | null;
    deskTopic: string | null;
    deskStage: FrontDeskStage;
  }): Promise<DeskLeadRecord> {
    const now = new Date();
    const row: DeskLeadRecord = {
      id: `lead-${this.rows.length + 1}`,
      fullName: input.fullName,
      phone: input.phone,
      locale: input.locale,
      source: input.source,
      deskE164: input.deskE164,
      deskStage: input.deskStage,
      deskStageChangedAt: now,
      deskOwnerId: null,
      deskOwnerName: null,
      deskNextAction: null,
      deskNextActionDueAt: null,
      deskNotes: null,
      deskLabels: [],
      deskFlags: [],
      deskLostReason: null,
      deskWonType: null,
      deskLanguage: input.deskLanguage,
      deskTopic: input.deskTopic,
      createdAt: now,
      updatedAt: now,
    };
    this.rows.push(row);
    return { ...row };
  }

  async update(id: string, patch: DeskLeadPatch): Promise<DeskLeadRecord | null> {
    const row = this.rows.find((item) => item.id === id);
    if (!row) return null;
    Object.assign(row, patch, { updatedAt: new Date() });
    return this.findById(id);
  }

  async latestCallbackStatus(contactId: string): Promise<string | null> {
    return this.callbacks.get(contactId) ?? null;
  }

  async lastConversationAt(contactId: string): Promise<Date | null> {
    return this.lastConversation.get(contactId) ?? null;
  }

  async conversations(contactId: string): Promise<DeskConversation[]> {
    return this.conversationRows.get(contactId) ?? [];
  }

  async hasB4aReferral(contactId: string): Promise<boolean> {
    return this.silvi.has(contactId);
  }

  async audit(input: { actor: string; action: string; entityId: string }): Promise<void> {
    this.audits.push({ actor: input.actor, action: input.action, entityId: input.entityId });
  }
}
