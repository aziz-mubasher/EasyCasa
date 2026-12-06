import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { z } from 'zod';

import {
  CONSULTANT_VOICE_ADMIN,
  CONSULTANT_VOICE_NOTE_MAX_SECONDS,
  consultantSpoken,
  estimateConsultantSeconds,
} from '@easycasa/shared';
import type { WaReplyDockLocale } from '@easycasa/shared';

import { useApi } from '../api';
import { Badge } from '../components/ui';
import {
  formatClock,
  formatRemaining,
  formatThreadWhen,
  threadPhone,
} from './whatsapp-inbound-format';
import { apiErrorText } from './WhatsAppLiveInbox';
import { WhatsAppOperatorDock } from './WhatsAppOperatorDock';

const ThreadSchema = z.object({
  waIdMasked: z.string(),
  waHandle: z.string(),
  contactName: z.string().nullable().optional(),
  messageCount: z.number(),
  lastReceivedAt: z.string(),
  windowExpiresAt: z.string(),
  windowState: z.enum(['open', 'closing_soon', 'closed']),
  windowRemainingMs: z.number(),
  autoRepliedLast24h: z.boolean(),
  latestMessageType: z.string(),
  preview: z.string(),
});

const ListSchema = z.object({
  items: z.array(ThreadSchema),
  nextCursor: z.string().nullable(),
});

const SummarySchema = z.object({
  threadCount: z.number(),
  messageCount: z.number(),
  openThreadCount: z.number(),
  openMessageCount: z.number(),
  lastReceivedAt: z.string().nullable(),
});

const AiStatusSchema = z.object({
  configured: z.boolean(),
  model: z.string(),
  autoSend: z.boolean().optional(),
});

const AiComposeSchema = z.object({
  refused: z.boolean(),
  draft: z.string().nullable(),
  reason: z.string().nullable(),
  locale: z.string(),
  model: z.string(),
});

const AiTranslateSchema = z.object({
  isEnglish: z.boolean(),
  detectedLanguage: z.string(),
  translation: z.string(),
  model: z.string(),
});

type InboundTranslation = z.infer<typeof AiTranslateSchema>;

const TimelineItemSchema = z.object({
  direction: z.enum(['inbound', 'outbound']),
  id: z.string(),
  at: z.string(),
  messageType: z.string(),
  body: z.string().nullable(),
  modality: z.string().nullable().optional(),
  transcript: z.string().nullable().optional(),
  durationS: z.number().nullable().optional(),
  providerMessageId: z.string().nullable(),
  phoneNumberId: z.string().nullable(),
  contactName: z.string().nullable(),
  windowExpiresAt: z.string().nullable(),
  autoRepliedAt: z.string().nullable(),
  forwardedAt: z.string().nullable(),
  forwardError: z.string().nullable(),
  createdAt: z.string().nullable(),
  source: z.enum(['auto_ack', 'operator', 'journey', 'intake']).nullable(),
  actorUserId: z.string().nullable(),
  deliveryStatus: z.enum(['sent', 'delivered', 'read', 'failed']).nullable().optional(),
  voiceStatus: z.enum(['rendering', 'sent', 'text']).nullable().optional(),
  voiceFallbackReason: z.string().nullable().optional(),
  audioDurationS: z.number().nullable().optional(),
});

const DetailSchema = z.object({
  waHandle: z.string(),
  waId: z.string(),
  waIdMasked: z.string(),
  waIdE164: z.string().optional(),
  contactName: z.string().nullable().optional(),
  canReply: z.boolean().optional(),
  language: z.string().nullable().optional(),
  contactType: z.string().optional(),
  journeyStep: z.string().optional(),
  blocked: z.boolean().optional(),
  crmContactId: z.string().nullable().optional(),
  crmFullName: z.string().nullable().optional(),
  windowState: z.enum(['open', 'closing_soon', 'closed']),
  windowExpiresAt: z.string().nullable(),
  windowRemainingMs: z.number(),
  auditId: z.string(),
  messagesRevealed: z.number(),
  intake: z
    .object({
      id: z.string(),
      route: z.string(),
      locale: z.string(),
      status: z.string(),
      product: z.string(),
      contactPref: z.string().nullable(),
      bookingStatus: z.string().nullable(),
      answers: z.unknown(),
      media: z.unknown(),
      summary: z.unknown().nullable(),
      summaryStatus: z.string().nullable(),
      disclosureSentAt: z.string().nullable(),
      createdAt: z.string(),
      updatedAt: z.string(),
    })
    .nullable()
    .optional(),
  items: z.array(TimelineItemSchema),
  nextCursor: z.string().nullable(),
  consultantVoice: z.object({
    enabled: z.boolean(),
    eligible: z.boolean(),
    reason: z.string().nullable(),
    maxChars: z.number(),
    charsThisMonth: z.number(),
    charCap: z.number(),
    linkSentence: z.string(),
    locale: z.string().nullable(),
    voiceLocales: z.array(z.string()).optional(),
    voices: z.array(z.object({ locale: z.string(), name: z.string() })).optional(),
  }).optional(),
});

type Thread = z.infer<typeof ThreadSchema>;
type WindowState = Thread['windowState'];
type TimelineItem = z.infer<typeof TimelineItemSchema>;

function DeliveryTicks({ status }: { status: 'sent' | 'delivered' | 'read' | 'failed' }) {
  if (status === 'failed') {
    return (
      <span className="wa-ticks wa-ticks--failed" title="Not delivered" aria-label="Not delivered">
        !
      </span>
    );
  }
  const seen = status === 'read';
  const delivered = status === 'delivered' || seen;
  const label = seen ? 'Seen' : delivered ? 'Delivered' : 'Sent';
  return (
    <span className={`wa-ticks${seen ? ' wa-ticks--read' : ''}`} title={label} aria-label={label}>
      <svg viewBox="0 0 18 12" width="16" height="11" aria-hidden="true">
        <path
          d="M1.2 6.2 L4.4 9.3 L9.2 3.2"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.6"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        {delivered ? (
          <path
            d="M6.2 6.2 L9.4 9.3 L16.4 1.8"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.6"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        ) : null}
      </svg>
    </span>
  );
}

function WindowCountdown({
  state,
  remainingMs,
}: {
  state: WindowState;
  remainingMs: number;
}) {
  const ochre = state === 'closing_soon';
  const grey = state === 'closed';
  return (
    <span
      className={`wa-window mono tabular-nums${ochre ? ' wa-window--risk' : ''}${grey ? ' wa-window--closed' : ''}`}
    >
      {state === 'closed' ? 'closed' : formatRemaining(remainingMs)}
    </span>
  );
}

function handleFromHash(): string | null {
  if (typeof window === 'undefined') return null;
  const raw = window.location.hash.replace(/^#/, '');
  const m = /^whatsapp\/([0-9a-f]{32})$/i.exec(raw);
  return m?.[1] ?? null;
}

function initialsFromThread(t: Pick<Thread, 'contactName' | 'waIdMasked'>): string {
  const name = t.contactName?.trim();
  if (name) {
    const parts = name.split(/\s+/).filter(Boolean);
    if (parts.length >= 2) return `${parts[0]![0]!}${parts[1]![0]!}`.toUpperCase();
    return name.slice(0, 2).toUpperCase();
  }
  const digits = t.waIdMasked.replace(/\D/g, '');
  if (digits.length >= 2) return digits.slice(-2);
  return 'EC';
}

export function WhatsAppInbound() {
  const api = useApi();
  const qc = useQueryClient();
  const [selectedHandle, setSelectedHandle] = useState<string | null>(() => handleFromHash());
  const [windowFilter, setWindowFilter] = useState<'all' | 'open' | 'closed'>('all');
  const [replyText, setReplyText] = useState('');
  const [replyError, setReplyError] = useState<string | null>(null);
  const [staffName, setStaffName] = useState('');
  const [followSubject, setFollowSubject] = useState('');
  const [followError, setFollowError] = useState<string | null>(null);
  const [followSent, setFollowSent] = useState(false);
  const [callLocale, setCallLocale] = useState('it');
  const [callError, setCallError] = useState<string | null>(null);
  const [callSent, setCallSent] = useState(false);
  const [aiError, setAiError] = useState<string | null>(null);
  const [translations, setTranslations] = useState<Record<string, InboundTranslation>>({});
  const [translatingId, setTranslatingId] = useState<string | null>(null);
  const [noteText, setNoteText] = useState('');
  const [composeTab, setComposeTab] = useState<'reply' | 'template' | 'notes'>('reply');
  const [voicePending, setVoicePending] = useState(false);
  const [previewBusy, setPreviewBusy] = useState(false);
  const [voicePreviewUrls, setVoicePreviewUrls] = useState<string[]>([]);
  const previewBody = useRef('');
  const voiceLocale = useRef('');
  function replaceVoicePreview(next: string[]) {
    setVoicePreviewUrls((current) => {
      for (const url of current) {
        if (!next.includes(url)) URL.revokeObjectURL(url);
      }
      return next;
    });
  }
  const threadScrollRef = useRef<HTMLDivElement>(null);
  const stickToBottom = useRef(true);
  const templateForHandle = useRef<string | null>(null);

  useEffect(() => {
    if (selectedHandle) {
      window.location.hash = `whatsapp/${selectedHandle}`;
    } else {
      window.location.hash = 'whatsapp';
    }
  }, [selectedHandle]);

  useEffect(() => {
    setReplyText('');
    setReplyError(null);
    setAiError(null);
    setTranslations({});
    setNoteText('');
    setComposeTab('reply');
    setVoicePending(false);
    previewBody.current = '';
    replaceVoicePreview([]);
    stickToBottom.current = true;
  }, [selectedHandle]);

  const summary = useQuery({
    queryKey: ['wa-inbound-summary'],
    queryFn: async () => SummarySchema.parse(await api.getWhatsAppInboundSummary()),
    refetchInterval: 30_000,
  });

  const list = useInfiniteQuery({
    queryKey: ['wa-inbound', windowFilter],
    initialPageParam: undefined as string | undefined,
    queryFn: async ({ pageParam }) =>
      ListSchema.parse(
        await api.listWhatsAppInbound({
          window: windowFilter === 'all' ? undefined : windowFilter,
          cursor: pageParam,
          limit: 40,
        }),
      ),
    getNextPageParam: (last) => last.nextCursor ?? undefined,
    refetchInterval: 20_000,
  });

  const detail = useInfiniteQuery({
    queryKey: ['wa-inbound', selectedHandle, 'messages'],
    enabled: Boolean(selectedHandle),
    initialPageParam: undefined as string | undefined,
    queryFn: async ({ pageParam }) => {
      if (!selectedHandle) throw new Error('no handle');
      return DetailSchema.parse(
        await api.getWhatsAppInbound(selectedHandle, { cursor: pageParam, limit: 50 }),
      );
    },
    getNextPageParam: (last) => last.nextCursor ?? undefined,
    refetchInterval: voicePending ? 2_000 : 8_000,
  });

  const canned = useQuery({
    queryKey: ['wa-hub-canned'],
    queryFn: async () =>
      z
        .object({
          items: z.array(
            z.object({
              id: z.string(),
              title: z.string(),
              body: z.string(),
              locale: z.string(),
            }),
          ),
        })
        .parse(await api.listWhatsAppCanned()),
  });

  const notes = useQuery({
    queryKey: ['wa-inbound', selectedHandle, 'notes'],
    enabled: Boolean(selectedHandle),
    queryFn: async () => {
      if (!selectedHandle) throw new Error('no handle');
      return z
        .object({
          items: z.array(
            z.object({
              id: z.string(),
              body: z.string(),
              actorUserId: z.string().nullable(),
              createdAt: z.string(),
            }),
          ),
        })
        .parse(await api.listWhatsAppNotes(selectedHandle));
    },
  });

  const addNote = useMutation({
    mutationFn: async (body: string) => {
      if (!selectedHandle) throw new Error('no handle');
      return api.addWhatsAppNote(selectedHandle, body);
    },
    onSuccess: async () => {
      setNoteText('');
      await qc.invalidateQueries({ queryKey: ['wa-inbound', selectedHandle, 'notes'] });
    },
  });

  const block = useMutation({
    mutationFn: async (blocked: boolean) => {
      if (!selectedHandle) throw new Error('no handle');
      return api.setWhatsAppBlocked(selectedHandle, blocked);
    },
    onSuccess: async () => {
      await qc.invalidateQueries({ queryKey: ['wa-inbound', selectedHandle, 'messages'] });
    },
  });

  const aiStatus = useQuery({
    queryKey: ['wa-ai-status'],
    queryFn: async () => AiStatusSchema.parse(await api.getWhatsAppAiStatus()),
    staleTime: 60_000,
  });

  const composeAi = useMutation({
    mutationFn: async (input: { prompt: string; locale: string }) => {
      if (!selectedHandle) throw new Error('no handle');
      return AiComposeSchema.parse(
        await api.composeWhatsAppAi(selectedHandle, {
          prompt: input.prompt,
          locale: input.locale,
          includeThread: false,
        }),
      );
    },
    onSuccess: (data) => {
      if (data.refused || !data.draft) {
        setAiError(data.reason || 'Claude refused this draft (T04 / reserved activity).');
        return;
      }
      setAiError(null);
      previewBody.current = '';
      replaceVoicePreview([]);
      setReplyText(data.draft);
    },
    onError: (err: unknown) => {
      setAiError(err instanceof Error ? err.message : 'Claude draft failed');
    },
  });

  const translateAi = useMutation({
    mutationFn: async (input: { messageId?: string; text?: string; cacheKey: string }) => {
      if (!selectedHandle) throw new Error('no handle');
      setTranslatingId(input.cacheKey);
      return {
        cacheKey: input.cacheKey,
        result: AiTranslateSchema.parse(
          await api.translateWhatsAppAi(selectedHandle, {
            messageId: input.messageId,
            text: input.text,
          }),
        ),
      };
    },
    onSuccess: ({ cacheKey, result }) => {
      setAiError(null);
      setTranslations((prev) => ({ ...prev, [cacheKey]: result }));
      setTranslatingId(null);
    },
    onError: (err: unknown) => {
      setTranslatingId(null);
      setAiError(err instanceof Error ? err.message : 'Translate failed');
    },
  });

  const reply = useMutation({
    mutationFn: async (input: { body: string; voice?: boolean; voiceOnly?: boolean; locale?: string }) => {
      if (!selectedHandle) throw new Error('no handle');
      return api.replyWhatsAppInbound(selectedHandle, input.body, {
        voice: input.voice,
        voiceOnly: input.voiceOnly,
        locale: input.locale,
      });
    },
    onSuccess: async (_data, input) => {
      setReplyText('');
      setReplyError(null);
      previewBody.current = '';
      replaceVoicePreview([]);
      if (input.voice) setVoicePending(true);
      stickToBottom.current = true;
      await qc.invalidateQueries({ queryKey: ['wa-inbound', selectedHandle, 'messages'] });
      await qc.invalidateQueries({ queryKey: ['wa-inbound'] });
      await qc.invalidateQueries({ queryKey: ['wa-inbound-summary'] });
    },
    onError: (err: unknown) => {
      setReplyError(apiErrorText(err, 'Reply failed'));
    },
  });

  const followUp = useMutation({
    mutationFn: async () => {
      if (!selectedHandle) throw new Error('no handle');
      return api.sendWhatsAppFollowUp(selectedHandle, { staffName, subject: followSubject });
    },
    onSuccess: async () => {
      setFollowError(null);
      setFollowSent(true);
      setFollowSubject('');
      stickToBottom.current = true;
      await qc.invalidateQueries({ queryKey: ['wa-inbound', selectedHandle, 'messages'] });
      await qc.invalidateQueries({ queryKey: ['wa-leads'] });
    },
    onError: (err: unknown) => {
      setFollowSent(false);
      setFollowError(apiErrorText(err, 'Follow-up failed'));
    },
  });

  const askCall = useMutation({
    mutationFn: async () => {
      if (!selectedHandle) throw new Error('no handle');
      return api.sendWhatsAppCallPermission(selectedHandle, callLocale);
    },
    onSuccess: async () => {
      setCallError(null);
      setCallSent(true);
      await qc.invalidateQueries({ queryKey: ['wa-inbound', selectedHandle, 'messages'] });
    },
    onError: (err: unknown) => {
      setCallSent(false);
      setCallError(apiErrorText(err, 'Call permission failed'));
    },
  });

  const threads = useMemo(
    () => list.data?.pages.flatMap((p) => p.items) ?? [],
    [list.data],
  );
  const messages = useMemo(() => {
    const seen = new Set<string>();
    const out: TimelineItem[] = [];
    for (const page of detail.data?.pages ?? []) {
      for (const item of page.items) {
        if (seen.has(item.id)) continue;
        seen.add(item.id);
        out.push(item);
      }
    }
    return out.sort((a, b) => a.at.localeCompare(b.at) || a.id.localeCompare(b.id));
  }, [detail.data]);
  const head = detail.data?.pages[0];
  const empty = !list.isLoading && !list.isError && threads.length === 0;
  const selectedThread = threads.find((t) => t.waHandle === selectedHandle) ?? null;
  const canReply = Boolean(head?.canReply);
  const voicePlan = head?.consultantVoice;
  useEffect(() => {
    if (!selectedHandle || !head || head.canReply !== false) return;
    if (templateForHandle.current === selectedHandle) return;
    templateForHandle.current = selectedHandle;
    setComposeTab('template');
  }, [selectedHandle, head]);
  const contactTitle =
    head?.contactName?.trim() ||
    selectedThread?.contactName?.trim() ||
    threadPhone({
      waIdE164: head?.waIdE164,
      waId: head?.waId,
      waIdMasked: head?.waIdMasked ?? selectedThread?.waIdMasked,
    }) ||
    '…';
  const contactPhone = threadPhone({
    waIdE164: head?.waIdE164,
    waId: head?.waId,
    waIdMasked: head?.waIdMasked ?? selectedThread?.waIdMasked,
  });

  useEffect(() => {
    const el = threadScrollRef.current;
    if (!el || !stickToBottom.current) return;
    el.scrollTop = el.scrollHeight;
  }, [messages, selectedHandle]);

  useEffect(() => {
    if (!voicePending) return;
    if (messages.some((item) => item.voiceStatus === 'rendering')) return;
    setVoicePending(false);
  }, [messages, voicePending]);

  function updateReply(next: string) {
    setReplyText(next);
    if (next.trim() !== previewBody.current) {
      previewBody.current = '';
      replaceVoicePreview([]);
    }
  }

  function clearVoicePreview() {
    previewBody.current = '';
    replaceVoicePreview([]);
  }

  async function makeVoiceNote(prompt: string, locale: WaReplyDockLocale) {
    if (!selectedHandle || previewBusy || !canReply) return;
    setPreviewBusy(true);
    setReplyError(null);
    setAiError(null);
    previewBody.current = '';
    replaceVoicePreview([]);
    try {
      let body = replyText.trim();
      if (!body) {
        const drafted = AiComposeSchema.parse(
          await api.composeWhatsAppAi(selectedHandle, {
            prompt,
            locale,
            includeThread: false,
          }),
        );
        if (drafted.refused || !drafted.draft) {
          setAiError(drafted.reason || 'Claude refused this draft (T04 / reserved activity).');
          return;
        }
        body = drafted.draft.trim();
        previewBody.current = body;
        setReplyText(body);
      }
      const spoken = consultantSpoken(body, voicePlan?.linkSentence ?? '');
      if (estimateConsultantSeconds(spoken) >= CONSULTANT_VOICE_NOTE_MAX_SECONDS) {
        setReplyError(CONSULTANT_VOICE_ADMIN['reason.too_long']);
        return;
      }
      const parsed = z.object({ parts: z.array(z.string()) }).parse(
        await api.previewWhatsAppConsultantVoice(selectedHandle, body, locale),
      );
      const urls = parsed.parts.map((part) => {
        const binary = atob(part);
        const bytes = new Uint8Array(binary.length);
        for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
        return URL.createObjectURL(new Blob([bytes], { type: 'audio/ogg' }));
      });
      previewBody.current = body;
      voiceLocale.current = locale;
      replaceVoicePreview(urls);
    } catch (err) {
      setReplyError(apiErrorText(err, 'Voice note failed'));
    } finally {
      setPreviewBusy(false);
    }
  }

  function sendReply(override?: string) {
    const body = (override ?? replyText).trim();
    if (!body || !canReply || reply.isPending) return;
    reply.mutate({ body, voice: false });
  }

  function sendVoice(mode: 'voice' | 'both') {
    const body = replyText.trim();
    if (!body || !canReply || reply.isPending || voicePreviewUrls.length === 0) return;
    if (body !== previewBody.current) return;
    reply.mutate({
      body,
      voice: true,
      voiceOnly: mode === 'voice',
      locale: voiceLocale.current || undefined,
    });
  }

  return (
    <section className="ecwa">
      <div className={`ecwa__panes${selectedHandle ? ' ecwa__panes--thread' : ''}`}>
        <aside className="ecwa__list" aria-label="Conversations">
          <div className="ecwa__list-head">
            <div className="ecwa__list-title-row">
              <h1 className="ecwa__title">EC WhatsApp</h1>
              <span className="ecwa__stat-value mono tabular-nums">
                {summary.data?.openThreadCount ?? '—'}
              </span>
            </div>
            <button type="button" className="ecwa__chip" onClick={() => { window.location.hash = 'whatsapp/live'; }}>
              Live line
            </button>
            <div className="ecwa__filters" role="group" aria-label="Window filter">
              {(
                [
                  ['all', 'All'],
                  ['open', 'Open'],
                  ['closed', 'Closed'],
                ] as const
              ).map(([key, label]) => (
                <button
                  key={key}
                  type="button"
                  className={`ecwa__chip${windowFilter === key ? ' ecwa__chip--active' : ''}`}
                  onClick={() => setWindowFilter(key)}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>

          <div className="ecwa__list-body">
          {list.isLoading ? <p className="muted ecwa__pad">Loading conversations…</p> : null}
          {list.isError ? (
            <p className="error ecwa__pad">
              Failed to load (needs support / operations / superadmin).
            </p>
          ) : null}

          {empty ? (
            <div className="wa-empty ecwa__pad">
              <p>No inbound messages yet.</p>
              <p className="muted">
                Messages to the EasyCasa WhatsApp number appear here automatically.
              </p>
            </div>
          ) : (
            <ul className="ecwa__threads">
              {threads.map((t) => (
                <li key={t.waHandle}>
                  <button
                    type="button"
                    className={`ecwa__thread${selectedHandle === t.waHandle ? ' ecwa__thread--active' : ''}`}
                    onClick={() => setSelectedHandle(t.waHandle)}
                  >
                    <span className="ecwa__avatar" aria-hidden>
                      {initialsFromThread(t)}
                    </span>
                    <span className="ecwa__thread-main">
                      <span className="ecwa__thread-top">
                        <span className="ecwa__thread-name">
                          {t.contactName?.trim() || t.waIdMasked}
                        </span>
                        <span className="ecwa__thread-time mono tabular-nums">
                          {formatThreadWhen(t.lastReceivedAt)}
                        </span>
                      </span>
                      <span className="ecwa__thread-preview">
                        {t.preview || <span className="muted">({t.latestMessageType})</span>}
                      </span>
                      <span className="ecwa__thread-meta">
                        <WindowCountdown state={t.windowState} remainingMs={t.windowRemainingMs} />
                        {t.autoRepliedLast24h ? <Badge variant="blue">ack</Badge> : null}
                      </span>
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}

          {list.hasNextPage ? (
            <div className="ecwa__pad">
              <button
                type="button"
                className="btn btn--sm"
                disabled={list.isFetchingNextPage}
                onClick={() => void list.fetchNextPage()}
              >
                {list.isFetchingNextPage ? 'Loading…' : 'Load more conversations'}
              </button>
            </div>
          ) : null}
          </div>
        </aside>

        <div className="ecwa__detail" aria-label="Thread">
          {!selectedHandle ? (
            <div className="ecwa__detail-empty">
              <p className="ecwa__detail-empty-title">Select a conversation</p>
              <p className="muted">Chat fills this pane, like WhatsApp Web.</p>
            </div>
          ) : (
            <>
              <div className="ecwa__detail-bar">
                <button
                  type="button"
                  className="btn btn--sm ecwa__back"
                  onClick={() => setSelectedHandle(null)}
                >
                  ← Inbox
                </button>
                <span className="ecwa__avatar" aria-hidden>
                  {initialsFromThread({
                    contactName: head?.contactName ?? selectedThread?.contactName,
                    waIdMasked: head?.waIdMasked ?? selectedThread?.waIdMasked ?? '',
                  })}
                </span>
                <div className="ecwa__detail-identity">
                  <h2 className="ecwa__detail-title">{contactTitle}</h2>
                  {contactPhone && contactPhone !== contactTitle ? (
                    <p className="ecwa__detail-phone">{contactPhone}</p>
                  ) : null}
                </div>
                {head ? (
                  <WindowCountdown state={head.windowState} remainingMs={head.windowRemainingMs} />
                ) : null}
                <button
                  type="button"
                  className="btn btn--sm"
                  disabled={block.isPending}
                  onClick={() => block.mutate(!head?.blocked)}
                >
                  {head?.blocked ? 'Unblock' : 'Block'}
                </button>
                <button
                  type="button"
                  className={`btn btn--sm${composeTab === 'notes' ? ' ecwa__notes-toggle--on' : ''}`}
                  onClick={() => setComposeTab('notes')}
                >
                  Notes{(notes.data?.items.length ?? 0) > 0 ? ` (${notes.data?.items.length})` : ''}
                </button>
              </div>
              {head ? (
                <p className="ecwa__journey-meta muted">
                  {head.language ? `${head.language} · ` : ''}
                  {head.contactType ?? 'lead'}
                  {head.journeyStep && head.journeyStep !== 'none' ? ` · ${head.journeyStep}` : ''}
                  {head.blocked ? ' · blocked' : ''}
                  {head.crmContactId ? ' · CRM linked' : ''}
                </p>
              ) : null}
              {head?.intake ? (
                <section className="ecwa__pad">
                  <p>
                    <strong>{head.intake.route}</strong>
                    {' · '}
                    {head.intake.locale}
                    {' · '}
                    {head.intake.status}
                    {head.intake.contactPref ? ` · ${head.intake.contactPref}` : ''}
                    {head.intake.bookingStatus ? ` · ${head.intake.bookingStatus}` : ''}
                  </p>
                  <pre className="mono">{JSON.stringify(head.intake.answers, null, 2)}</pre>
                  {head.intake.summaryStatus ? <p className="muted">Summary: {head.intake.summaryStatus}</p> : null}
                  {head.intake.summary ? (
                    <pre className="mono">{JSON.stringify(head.intake.summary, null, 2)}</pre>
                  ) : null}
                </section>
              ) : null}

              <div
                className="ecwa__thread-scroll"
                ref={threadScrollRef}
                onScroll={(e) => {
                  const el = e.currentTarget;
                  stickToBottom.current = el.scrollHeight - el.scrollTop - el.clientHeight < 80;
                }}
              >
                {detail.hasNextPage ? (
                  <button
                    type="button"
                    className="btn btn--sm ecwa__earlier"
                    disabled={detail.isFetchingNextPage}
                    onClick={() => {
                      stickToBottom.current = false;
                      void detail.fetchNextPage();
                    }}
                  >
                    {detail.isFetchingNextPage ? 'Loading…' : 'Load earlier messages'}
                  </button>
                ) : null}

                {detail.isLoading ? <p className="muted ecwa__pad">Loading messages…</p> : null}
                {detail.isError ? (
                  <p className="error ecwa__pad">
                    Failed to load thread (needs whatsapp:inbound:read).
                  </p>
                ) : null}

                <ul className="wa-messages ecwa__bubbles">
                  {messages.map((m) => {
                    const translation = translations[m.id];
                    const canTranslate = m.direction === 'inbound' && Boolean(m.body?.trim());
                    return (
                    <li
                      key={m.id}
                      className={`wa-message ecwa__bubble${
                        m.direction === 'outbound' ? ' ecwa__bubble--out' : ' ecwa__bubble--in'
                      }`}
                    >
                      {m.direction === 'outbound' ? <VoiceChip item={m} /> : null}
                      <div className="wa-message__body">
                        {m.body ?? <span className="muted">({m.messageType})</span>}
                      </div>
                      {canTranslate ? (
                        <div className="ecwa__bubble-ai">
                          {translation ? (
                            <p className="ecwa__en-translation">
                              <span className="ecwa__en-label">
                                EN
                                {translation.detectedLanguage !== 'en'
                                  ? ` · ${translation.detectedLanguage}`
                                  : translation.isEnglish
                                    ? ' · already English'
                                    : ''}
                              </span>
                              {translation.translation}
                            </p>
                          ) : (
                            <button
                              type="button"
                              className="ecwa__translate"
                              disabled={!aiStatus.data?.configured || translatingId === m.id}
                              onClick={() =>
                                translateAi.mutate({
                                  messageId: m.id,
                                  text: m.body ?? undefined,
                                  cacheKey: m.id,
                                })
                              }
                            >
                              {translatingId === m.id ? 'Translating…' : 'Simple English'}
                            </button>
                          )}
                        </div>
                      ) : null}
                      <div className="wa-message__meta">
                        <time className="wa-message__time mono tabular-nums" dateTime={m.at}>
                          {formatClock(m.at)}
                        </time>
                        {m.direction === 'outbound' ? (
                          <DeliveryTicks status={m.deliveryStatus ?? 'sent'} />
                        ) : null}
                      </div>
                    </li>
                    );
                  })}
                </ul>
              </div>

              <div className="ecwa__compose">
                {head && !head.canReply ? (
                  <div className="ecwa__window-banner">
                    <span>Window closed — free text is blocked.</span>
                    <button type="button" className="btn btn--sm" onClick={() => setComposeTab('template')}>
                      Use template
                    </button>
                  </div>
                ) : null}
                <div className="ecwa__compose-tabs" role="tablist">
                  {(['reply', 'template', 'notes'] as const).map((key) => (
                    <button
                      key={key}
                      type="button"
                      role="tab"
                      aria-selected={composeTab === key}
                      className={`ecwa__compose-tab${composeTab === key ? ' ecwa__compose-tab--active' : ''}`}
                      onClick={() => setComposeTab(key)}
                    >
                      {key === 'reply' ? 'Reply' : key === 'template' ? 'Template' : 'Notes'}
                    </button>
                  ))}
                </div>
                {composeTab === 'notes' ? (
                  <div className="ecwa__notes">
                    <p className="ecwa__notes-label muted">Staff notes (not sent to WhatsApp)</p>
                    <ul className="ecwa__notes-list">
                      {(notes.data?.items ?? []).map((n) => (
                        <li key={n.id}>
                          <span className="mono muted">{formatClock(n.createdAt)}</span> {n.body}
                        </li>
                      ))}
                    </ul>
                    <form
                      className="ecwa__composer-row"
                      onSubmit={(e) => {
                        e.preventDefault();
                        const body = noteText.trim();
                        if (!body || addNote.isPending) return;
                        addNote.mutate(body);
                      }}
                    >
                      <input
                        className="ecwa__composer-input ecwa__line"
                        placeholder="Add an internal note"
                        value={noteText}
                        maxLength={4096}
                        onChange={(e) => setNoteText(e.target.value)}
                      />
                      <button type="submit" className="btn btn--sm" disabled={!noteText.trim() || addNote.isPending}>
                        Note
                      </button>
                    </form>
                  </div>
                ) : null}
                {composeTab === 'template' ? (
                  <div className="ecwa__template-pane">
                    <form
                      className="ecwa__composer-row"
                      onSubmit={(event) => {
                        event.preventDefault();
                        if (askCall.isPending) return;
                        askCall.mutate();
                      }}
                    >
                      <select className="ecwa__line" value={callLocale} onChange={(e) => setCallLocale(e.target.value)} aria-label="Call permission language">
                        {['it', 'en', 'es', 'fr', 'ro', 'ru', 'uk', 'ur', 'hi', 'pa', 'bn', 'ar'].map((code) => (
                          <option key={code} value={code}>{code}</option>
                        ))}
                      </select>
                      <button type="submit" className="btn btn--sm" disabled={askCall.isPending}>
                        Ask to call on WhatsApp
                      </button>
                    </form>
                    <form
                      className="ecwa__composer-row"
                      onSubmit={(event) => {
                        event.preventDefault();
                        if (!staffName.trim() || !followSubject.trim() || followUp.isPending) return;
                        followUp.mutate();
                      }}
                    >
                      <input className="ecwa__line" placeholder="Your name" value={staffName} maxLength={80} onChange={(e) => setStaffName(e.target.value)} />
                      <input className="ecwa__line" placeholder="What they asked about" value={followSubject} maxLength={200} onChange={(e) => setFollowSubject(e.target.value)} />
                      <button type="submit" className="btn btn--sm" disabled={!staffName.trim() || !followSubject.trim() || followUp.isPending}>
                        Send follow-up
                      </button>
                    </form>
                    {followSent || callSent ? <p className="muted">Template sent.</p> : null}
                    {followError || callError ? <p className="ecwa__error">{followError || callError}</p> : null}
                  </div>
                ) : null}
                {composeTab === 'reply' ? (
              <WhatsAppOperatorDock
                replyText={replyText}
                replyError={replyError}
                canReply={canReply}
                sending={reply.isPending}
                contactLanguage={head?.language}
                formName={head?.crmFullName}
                whatsappName={head?.contactName ?? selectedThread?.contactName}
                customCanned={canned.data?.items ?? []}
                aiEnabled={Boolean(aiStatus.data?.configured)}
                aiBusy={composeAi.isPending || translateAi.isPending}
                aiError={aiError}
                voiceEnabled={Boolean(voicePlan?.enabled)}
                voices={voicePlan?.voices ?? []}
                capReached={Boolean(voicePlan && voicePlan.charsThisMonth >= voicePlan.charCap)}
                previewBusy={previewBusy}
                previewUrls={voicePreviewUrls}
                onMakeVoice={(prompt, locale) => { void makeVoiceNote(prompt, locale); }}
                onSendVoice={sendVoice}
                onVoiceLocale={clearVoicePreview}
                onReplyText={updateReply}
                onSend={sendReply}
                onCompose={(prompt, locale) => composeAi.mutate({ prompt, locale })}
                onTranslateLatest={() => {
                  const latest = [...messages]
                    .reverse()
                    .find((m) => m.direction === 'inbound' && m.body?.trim());
                  if (!latest?.body) {
                    setAiError('No inbound text to translate');
                    return;
                  }
                  translateAi.mutate({
                    messageId: latest.id,
                    text: latest.body,
                    cacheKey: latest.id,
                  });
                }}
              />
                ) : null}
              </div>
            </>
          )}
        </div>
      </div>
    </section>
  );
}

function voiceClock(durationS: number | null | undefined): string {
  if (durationS == null || durationS < 0) return '🎤';
  const total = Math.round(durationS);
  const minutes = Math.floor(total / 60);
  const seconds = total % 60;
  return `🎤 ${minutes}:${String(seconds).padStart(2, '0')}`;
}

function VoiceChip({ item }: { item: TimelineItem }) {
  if (item.voiceStatus === 'rendering') {
    return <p className="ecwa__voice-chip">{CONSULTANT_VOICE_ADMIN['chip.rendering']}</p>;
  }
  if (
    item.voiceFallbackReason === 'tts_failed'
    || item.voiceFallbackReason === 'upload_failed'
    || item.voiceFallbackReason === 'transcode_failed'
    || item.voiceFallbackReason === 'render_lost'
  ) {
    return <p className="ecwa__voice-chip">{CONSULTANT_VOICE_ADMIN['chip.failed']}</p>;
  }
  if (item.voiceStatus === 'sent' && (item.modality === 'voice' || item.modality === 'voice+text')) {
    const label = item.modality === 'voice' ? 'voice note' : 'voice + text';
    return <p className="ecwa__voice-chip">{`${voiceClock(item.audioDurationS)} · ${label}`}</p>;
  }
  return null;
}
