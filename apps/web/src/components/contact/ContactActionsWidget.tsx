'use client';

import { useEffect, useId, useRef, useState } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import { usePathname } from '@/i18n/routing';
import { sendEvent } from '@/lib/analytics/beacon';
import {
  contactActionsVisible,
  contactAnalyticsProps,
  contactBookingHref,
  contactLocale,
  contactPageTypeFor,
  contactProductFor,
  contactTelHref,
  contactWhatsAppCallHref,
  contactWhatsAppHref,
  type ContactPageType,
  type ContactPlacement,
  type ContactProduct,
} from '@/lib/contact-actions';
import { ContactActionsPanel } from './ContactActionsPanel';
import './contact-actions.css';

type Props = {
  placement: Extract<ContactPlacement, 'float' | 'inline'>;
  pageType?: ContactPageType;
  product?: ContactProduct;
  waDigits: string | null;
  phoneDigits: string | null;
  waCallEnabled: boolean;
};

function LauncherIcon({ open }: { open: boolean }) {
  if (open) {
    return (
      <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">
        <path d="M6 6l12 12M18 6L6 18" fill="none" stroke="currentColor" strokeWidth="2" />
      </svg>
    );
  }
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">
      <path
        fill="currentColor"
        d="M5 6.2A2.2 2.2 0 0 1 7.2 4h9.6A2.2 2.2 0 0 1 19 6.2v7.1a2.2 2.2 0 0 1-2.2 2.2H10l-3.6 2.7a.7.7 0 0 1-1.1-.6V6.2Z"
      />
    </svg>
  );
}

export function ContactActionsWidget({
  placement,
  pageType,
  product,
  waDigits,
  phoneDigits,
  waCallEnabled,
}: Props) {
  const t = useTranslations('contact');
  const locale = contactLocale(useLocale());
  const pathname = usePathname() || '/';
  const panelId = useId();
  const dockRef = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const openRef = useRef(false);
  const [open, setOpen] = useState(false);
  const [host, setHost] = useState('');

  useEffect(() => {
    setHost(window.location.hostname);
  }, []);

  useEffect(() => {
    const dock = dockRef.current;
    if (!dock || placement !== 'float') return;
    const banner = document.querySelector<HTMLElement>('[data-cookie-banner]');
    if (!banner) return;
    const apply = () => {
      const rect = banner.getBoundingClientRect();
      const overlap = Math.max(0, window.innerHeight - rect.top);
      dock.style.setProperty('--ca-banner-lift', overlap > 0 ? `${overlap + 12}px` : '0px');
    };
    apply();
    const observer = new ResizeObserver(apply);
    observer.observe(banner);
    window.addEventListener('resize', apply);
    return () => {
      observer.disconnect();
      window.removeEventListener('resize', apply);
    };
  }, [placement]);

  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      openRef.current = false;
      setOpen(false);
      buttonRef.current?.focus();
    };
    const onPointer = (event: PointerEvent) => {
      const node = event.target;
      if (node instanceof Node && dockRef.current?.contains(node)) return;
      openRef.current = false;
      setOpen(false);
    };
    document.addEventListener('keydown', onKey);
    document.addEventListener('pointerdown', onPointer);
    return () => {
      document.removeEventListener('keydown', onKey);
      document.removeEventListener('pointerdown', onPointer);
    };
  }, [open]);

  if (!contactActionsVisible(pathname)) return null;

  const resolvedProduct = product ?? contactProductFor(pathname, host);
  const resolvedPage = pageType ?? contactPageTypeFor(pathname, host);
  const prefill =
    resolvedProduct === 'easy_legenda' ? t('prefill.easy_legenda') : t('prefill.easy_casa');
  const whatsappHref = waDigits ? contactWhatsAppHref(waDigits, prefill) : null;
  const waCallHref = waCallEnabled && waDigits ? contactWhatsAppCallHref(waDigits) : null;
  const telHref = phoneDigits ? contactTelHref(phoneDigits) : null;
  const bookingHref = contactBookingHref(locale, resolvedProduct);
  const labels = {
    call: t('call'),
    whatsapp: t('whatsapp'),
    waCall: t('wa_call'),
    phone: t('phone'),
    hours: t('hours'),
    waHours: t('wa_hours'),
    waNote: t('wa_note'),
    noDocs: t('no_docs'),
  };

  const track = (
    name: 'contact_whatsapp_click' | 'contact_call_click',
    target?: 'booking' | 'tel' | 'whatsapp_call',
  ) => {
    sendEvent(
      name,
      contactAnalyticsProps({
        product: resolvedProduct,
        locale,
        pageType: resolvedPage,
        placement,
        target,
      }),
    );
  };

  const panel = (
    <ContactActionsPanel
      product={resolvedProduct}
      labels={labels}
      bookingHref={bookingHref}
      whatsappHref={whatsappHref}
      waCallHref={waCallHref}
      telHref={telHref}
      onCall={() => track('contact_call_click', 'booking')}
      onWhatsapp={() => track('contact_whatsapp_click')}
      onWaCall={() => track('contact_call_click', 'whatsapp_call')}
      onPhone={() => track('contact_call_click', 'tel')}
    />
  );

  if (placement === 'inline') {
    return (
      <section className="ca ca--inline" data-testid="contact-actions-inline" aria-label={t('launcher.label')}>
        <div className="ca-panel">{panel}</div>
      </section>
    );
  }

  const toggle = () => {
    const next = !openRef.current;
    openRef.current = next;
    setOpen(next);
    if (next) {
      sendEvent(
        'contact_open',
        contactAnalyticsProps({
          product: resolvedProduct,
          locale,
          pageType: resolvedPage,
        }),
      );
    }
  };

  return (
    <div className="ca ca--float" ref={dockRef} data-testid="contact-actions-float">
      {open ? (
        <div className="ca-panel" id={panelId}>
          {panel}
        </div>
      ) : null}
      <button
        ref={buttonRef}
        type="button"
        className="ca-launcher"
        aria-expanded={open}
        aria-controls={panelId}
        aria-label={t('launcher.label')}
        onClick={toggle}
      >
        <LauncherIcon open={open} />
      </button>
    </div>
  );
}
