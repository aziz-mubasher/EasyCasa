import React from 'react';
import { CONSULTANT_VOICE_ADMIN } from '@easycasa/shared';
import {
  WA_OPERATOR_TEMPLATES,
  WA_REPLY_DOCK_LABEL,
  WA_REPLY_DOCK_LOCALES,
  isWaAiLocale,
  isWaOperatorLocale,
  parseWaReplyDockLocale,
  resolveCallInviteName,
  waOperatorTemplateBody,
  waReplyDockTextDirection,
  type WaAiLocale,
  type WaReplyDockLocale,
} from '@easycasa/shared';

type CustomCanned = {
  id: string;
  title: string;
  body: string;
  locale: string;
};

export function WhatsAppOperatorDock({
  replyText,
  replyError,
  canReply,
  sending,
  contactLanguage,
  formName,
  whatsappName,
  customCanned,
  aiEnabled,
  aiBusy,
  aiError,
  voiceEnabled,
  voiceEligible,
  voiceReason,
  voiceOn,
  spokenChars,
  maxChars,
  capReached,
  previewBusy,
  onVoiceOn,
  onPreview,
  onReplyText,
  onSend,
  onCompose,
  onTranslateLatest,
}: {
  replyText: string;
  replyError: string | null;
  canReply: boolean;
  sending: boolean;
  contactLanguage?: string | null;
  formName?: string | null;
  whatsappName?: string | null;
  customCanned: CustomCanned[];
  aiEnabled: boolean;
  aiBusy: boolean;
  aiError: string | null;
  voiceEnabled: boolean;
  voiceEligible: boolean;
  voiceReason: string | null;
  voiceOn: boolean;
  spokenChars: number;
  maxChars: number;
  capReached: boolean;
  previewBusy: boolean;
  onVoiceOn: (next: boolean) => void;
  onPreview: () => void;
  onReplyText: (next: string) => void;
  onSend: (body?: string) => void;
  onCompose: (prompt: string, locale: WaAiLocale) => void;
  onTranslateLatest: () => void;
}) {
  const clientName = resolveCallInviteName({ formName, whatsappName });
  const [locale, setLocale] = React.useState<WaReplyDockLocale>(() =>
    parseWaReplyDockLocale(contactLanguage),
  );
  const [prompt, setPrompt] = React.useState('');
  const [aiOpen, setAiOpen] = React.useState(false);

  React.useEffect(() => {
    setLocale(parseWaReplyDockLocale(contactLanguage));
  }, [contactLanguage]);

  const dir = waReplyDockTextDirection(locale);
  const operatorLocale = isWaOperatorLocale(locale) ? locale : null;
  const saved = customCanned.filter((c) => c.locale === locale);
  const languageName = WA_REPLY_DOCK_LABEL[locale];
  const claudeCanDraft = isWaAiLocale(locale);

  function insert(body: string) {
    onReplyText(body);
  }

  function sendTemplate(body: string) {
    if (!canReply || sending) return;
    onReplyText(body);
    onSend(body);
  }

  function draft() {
    const next = prompt.trim();
    if (!next || !aiEnabled || aiBusy || !isWaAiLocale(locale)) return;
    onCompose(next, locale);
  }

  return (
    <div className="ecwa__dock">
      <div className="ecwa__dock-bar">
        <label className="ecwa__lang-select">
          <span className="ec-sr-only">Reply language</span>
          <select
            value={locale}
            onChange={(e) => setLocale(parseWaReplyDockLocale(e.target.value))}
            aria-label="Reply language"
          >
            {WA_REPLY_DOCK_LOCALES.map((code) => (
              <option key={code} value={code}>{WA_REPLY_DOCK_LABEL[code]}</option>
            ))}
          </select>
        </label>
      <div className="ecwa__dock-templates" aria-label="Quick replies">
        {operatorLocale
          ? WA_OPERATOR_TEMPLATES.map((t) => {
          const body =
            t.id === 'call'
              ? waOperatorTemplateBody('call', operatorLocale, { name: clientName })
              : t.body[operatorLocale];
          return (
            <TemplateChip
              key={t.id}
              title={t.title[operatorLocale]}
              body={body}
              canReply={canReply}
              sending={sending}
              onInsert={insert}
              onSend={sendTemplate}
            />
          );
        })
          : null}
        {saved.map((c) => (
          <TemplateChip
            key={c.id}
            title={c.title}
            body={c.body}
            canReply={canReply}
            sending={sending}
            onInsert={insert}
            onSend={sendTemplate}
          />
        ))}
      </div>
        <button type="button" className="btn btn--sm" onClick={() => setAiOpen((open) => !open)}>
          {aiOpen ? 'Hide AI' : 'Write with AI'}
        </button>
      </div>
      {aiOpen ? (
      <form
        className="ecwa__ai"
        onSubmit={(e) => {
          e.preventDefault();
          draft();
        }}
      >
        <label className="ec-sr-only" htmlFor="ecwa-ai-prompt">
          Claude prompt
        </label>
        <textarea
          id="ecwa-ai-prompt"
          className="ecwa__composer-input ecwa__ai-input"
          rows={2}
          maxLength={2000}
          placeholder={
            aiEnabled
              ? `Describe the reply in English — Claude writes it in ${languageName}`
              : 'Claude unavailable — set ANTHROPIC_API_KEY on the API'
          }
          value={prompt}
          disabled={!aiEnabled || aiBusy}
          onChange={(e) => setPrompt(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !e.shiftKey) {
              e.preventDefault();
              draft();
            }
          }}
        />
        <div className="ecwa__ai-actions">
          <button
            type="submit"
            className="btn btn--sm"
            disabled={!claudeCanDraft || !aiEnabled || aiBusy || !prompt.trim()}
          >
            {aiBusy ? 'Drafting…' : claudeCanDraft ? `Draft in ${languageName}` : 'Draft unavailable'}
          </button>
          <button
            type="button"
            className="btn btn--sm"
            disabled={!aiEnabled || aiBusy}
            onClick={onTranslateLatest}
          >
            Latest → EN
          </button>
        </div>
        {aiError ? <p className="error ecwa__composer-error">{aiError}</p> : null}
        <p className="muted ecwa__ai-hint">
          Review the draft, then Send. Claude never sends on its own. No offers, caparra, or price
          advice.
        </p>
      </form>
      ) : null}
      <form
        className="ecwa__composer"
        onSubmit={(e) => {
          e.preventDefault();
          onSend();
        }}
      >
        <p className="muted ecwa__composer-note">
          No price opinion, no lot analysis, nothing about credit or Banks4All.
        </p>
        {capReached ? <p className="ecwa__voice-banner">{CONSULTANT_VOICE_ADMIN['reason.cap_reached']}</p> : null}
        <label className="ec-sr-only" htmlFor="ecwa-reply">
          Reply
        </label>
        <div className="ecwa__composer-row">
          <textarea
            id="ecwa-reply"
            className="ecwa__composer-input"
            rows={2}
            maxLength={4096}
            dir={dir}
            placeholder={canReply ? 'Type a message' : 'Window closed — reply unavailable'}
            value={replyText}
            disabled={!canReply || sending}
            onChange={(e) => onReplyText(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault();
                onSend();
              }
            }}
          />
          <div className="ecwa__send-stack">
            {voiceEnabled ? (
              <label className="ecwa__voice-toggle">
                <input
                  type="checkbox"
                  checked={voiceEligible && voiceOn}
                  disabled={!voiceEligible || sending}
                  onChange={(e) => onVoiceOn(e.target.checked)}
                />
                <span>🎤 Voice + text</span>
              </label>
            ) : null}
            {voiceEnabled ? (
              <button
                type="button"
                className="btn btn--sm"
                disabled={!voiceEligible || sending || previewBusy || !replyText.trim()}
                onClick={onPreview}
              >
                {previewBusy ? '…' : '▶ Preview'}
              </button>
            ) : null}
            <button
              type="submit"
              className="btn ecwa__send"
              disabled={!canReply || sending || !replyText.trim()}
            >
              {sending ? '…' : 'Send'}
            </button>
          </div>
        </div>
        {voiceEnabled && voiceEligible && voiceOn ? (
          <p className="muted ecwa__voice-count">{`${spokenChars} / ${maxChars}`}</p>
        ) : null}
        {voiceEnabled && voiceEligible && voiceOn ? (
          <p className="muted">{CONSULTANT_VOICE_ADMIN['toggle.on_hint']}</p>
        ) : null}
        {voiceEnabled && !voiceEligible && voiceReasonText(voiceReason) ? (
          <p className="muted">{voiceReasonText(voiceReason)}</p>
        ) : null}
        {replyError ? <p className="error ecwa__composer-error">{replyError}</p> : null}
      </form>
    </div>
  );
}

function voiceReasonText(reason: string | null): string | null {
  if (!reason) return null;
  const key = `reason.${reason}` as keyof typeof CONSULTANT_VOICE_ADMIN;
  return key in CONSULTANT_VOICE_ADMIN ? CONSULTANT_VOICE_ADMIN[key] : null;
}

function TemplateChip({
  title,
  body,
  canReply,
  sending,
  onInsert,
  onSend,
}: {
  title: string;
  body: string;
  canReply: boolean;
  sending: boolean;
  onInsert: (body: string) => void;
  onSend: (body: string) => void;
}) {
  return (
    <span className="ecwa__tpl">
      <button
        type="button"
        className="ecwa__tpl-insert"
        title={body}
        disabled={!canReply || sending}
        onClick={() => onInsert(body)}
      >
        {title}
      </button>
      <button
        type="button"
        className="ecwa__tpl-send"
        aria-label={`Send ${title}`}
        disabled={!canReply || sending}
        onClick={() => onSend(body)}
      >
        ↵
      </button>
    </span>
  );
}
