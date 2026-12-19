import type {
  FrontDeskFlag,
  FrontDeskLostReason,
  FrontDeskStage,
  FrontDeskWonType,
} from '@easycasa/shared';

export const DESK_LEADS_STORE = Symbol('DESK_LEADS_STORE');

export type DeskLeadRecord = {
  id: string;
  fullName: string;
  phone: string | null;
  locale: string;
  source: string;
  deskE164: string | null;
  deskStage: string | null;
  deskStageChangedAt: Date | null;
  deskOwnerId: string | null;
  deskOwnerName: string | null;
  deskNextAction: string | null;
  deskNextActionDueAt: Date | null;
  deskNotes: string | null;
  deskLabels: string[];
  deskFlags: string[];
  deskLostReason: string | null;
  deskWonType: string | null;
  deskLanguage: string | null;
  deskTopic: string | null;
  createdAt: Date;
  updatedAt: Date;
};

export type DeskConversation = {
  kind: 'whatsapp_call' | 'voice_call' | 'whatsapp_chat';
  at: string;
  language: string;
  topic: string;
  summary: string;
  durationSeconds: number;
};

export type DeskLeadCard = {
  id: string;
  e164: string;
  waId: string;
  name: string;
  phoneMasked: string;
  language: string;
  source: string;
  topic: string;
  stage: FrontDeskStage | null;
  stageSource: 'stored' | 'suggested' | 'none';
  suggestedStage: FrontDeskStage | null;
  ownerId: string | null;
  ownerName: string | null;
  nextAction: string | null;
  nextActionDueAt: string | null;
  flags: FrontDeskFlag[];
  labels: string[];
  notes: string;
  lostReason: FrontDeskLostReason | null;
  wonType: FrontDeskWonType | null;
  transferredToSilvi: boolean;
  silviNote: string | null;
  lastConversationAt: string | null;
  callbackStatus: string | null;
  duplicateCount: number;
  hidden: boolean;
  createdAt: string;
  updatedAt: string;
  conversations?: DeskConversation[];
};

export type DeskLeadPatch = {
  fullName?: string;
  deskStage?: FrontDeskStage | null;
  deskStageChangedAt?: Date | null;
  deskOwnerId?: string | null;
  deskOwnerName?: string | null;
  deskNextAction?: string | null;
  deskNextActionDueAt?: Date | null;
  deskNotes?: string | null;
  deskLabels?: string[];
  deskFlags?: string[];
  deskLostReason?: string | null;
  deskWonType?: string | null;
  deskLanguage?: string | null;
  deskTopic?: string | null;
  deskE164?: string | null;
  phone?: string | null;
};

export type MigrationDryRun = {
  applied: false;
  lostUnreachableAuto: false;
  duplicateGroups: number;
  extraDuplicateRows: number;
  callbackBooked: number;
  humanSpoke: number;
  newFromRecentConversation: number;
  hiddenOlder: number;
  alreadyStored: number;
};

export interface DeskLeadsStore {
  listActive(): Promise<DeskLeadRecord[]>;
  findById(id: string): Promise<DeskLeadRecord | null>;
  findByDigits(digits: string): Promise<DeskLeadRecord[]>;
  create(input: {
    fullName: string;
    phone: string;
    locale: string;
    source: string;
    deskE164: string;
    deskLanguage: string | null;
    deskTopic: string | null;
    deskStage: FrontDeskStage;
  }): Promise<DeskLeadRecord>;
  update(id: string, patch: DeskLeadPatch): Promise<DeskLeadRecord | null>;
  latestCallbackStatus(contactId: string): Promise<string | null>;
  lastConversationAt(contactId: string, waId: string | null): Promise<Date | null>;
  conversations(contactId: string, waId: string | null): Promise<DeskConversation[]>;
  hasB4aReferral(contactId: string): Promise<boolean>;
  audit(input: { actor: string; action: string; entityId: string; detail: Record<string, unknown> }): Promise<void>;
}
