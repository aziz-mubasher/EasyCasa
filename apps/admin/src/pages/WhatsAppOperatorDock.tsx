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
  voices,
  capReached,
  previewBusy,
  previewUrls,
  onMakeVoice,
  onSendVoice,
  onVoiceLocale,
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
  voices: readonly { locale: string; name: string }[];
  capReached: boolean;
  previewBusy: boolean;
  previewUrls: readonly string[];
  onMakeVoice: (prompt: string, locale: WaReplyDockLocale) => void;
  onSendVoice: (mode: 'voice' | 'both') => void;
  onVoiceLocale: () => void;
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

  const persona = voices.find((row) => row.locale === locale) ?? null;
  const voiceLocaleOk = Boolean(persona);
  const canMakeVoice = Boolean(
    voiceEnabled
    && canReply
    && voiceLocaleOk
    && !capReached
    && !previewBusy
    && !aiBusy
    && !sending
    && (replyText.trim() || (prompt.trim() && claudeCanDraft)),
  );

  function makeVoice() {
    if (!canMakeVoice) return;
    onMakeVoice(prompt.trim(), locale);
  }

  return (
    <div className="ecwa__dock">
      <div className="ecwa__dock-bar">
        <label className="ecwa__lang-select">
          <span className="ec-sr-only">Reply language</span>
          <select
            value={locale}
            onChange={(e) => {
              setLocale(parseWaReplyDockLocale(e.target.value));
              onVoiceLocale();
            }}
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
              ? `What should the ${languageName} message say?`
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
            {aiBusy ? 'Writing…' : claudeCanDraft ? 'Write message' : 'Draft unavailable'}
          </button>
          {voiceEnabled ? (
            <button
              type="button"
              className="btn btn--sm"
              disabled={!canMakeVoice}
              onClick={makeVoice}
            >
              {previewBusy ? 'Making voice note…' : persona ? `Make voice note · ${persona.name}` : 'Make voice note'}
            </button>
          ) : null}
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
        {voiceEnabled && !voiceLocaleOk ? (
          <p className="muted ecwa__ai-hint">{CONSULTANT_VOICE_ADMIN['reason.no_voice_lang']}</p>
        ) : null}
        <p className="muted ecwa__ai-hint">
          Write message fills the reply. Make voice note lets you listen first. Claude never sends
          on its own. No offers, caparra, or price advice.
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
            <button
              type="submit"
              className="btn ecwa__send"
              disabled={!canReply || sending || !replyText.trim()}
            >
              {sending ? '…' : 'Send'}
            </button>
          </div>
        </div>
        {previewUrls.length > 0 ? (
          <div className="ecwa__voice-player">
            {previewUrls.map((url) => (
              <audio key={url} controls src={url} />
            ))}
            <p className="muted">{persona ? `${persona.name}. ${CONSULTANT_VOICE_ADMIN['toggle.on_hint']}` : CONSULTANT_VOICE_ADMIN['toggle.on_hint']}</p>
            <div className="ecwa__voice-send">
              <button
                type="button"
                className="btn btn--sm"
                disabled={!canReply || sending || !replyText.trim()}
                onClick={() => onSendVoice('voice')}
              >
                Send voice note
              </button>
              <button
                type="button"
                className="btn btn--sm"
                disabled={!canReply || sending || !replyText.trim()}
                onClick={() => onSendVoice('both')}
              >
                Send voice + text
              </button>
            </div>
          </div>
        ) : null}
        {replyError ? <p className="error ecwa__composer-error">{replyError}</p> : null}
      </form>
    </div>
  );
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
