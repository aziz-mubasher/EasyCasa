import { readFileSync, readdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { sanitizeEventProps } from '@easycasa/shared';
import { ContactActionsPanel } from '@/components/contact/ContactActionsPanel';
import {
  CONTACT_NUMBER_DENYLIST,
  bookingMotivoFromProduct,
  contactActionsEnabled,
  contactActionsVisible,
  contactAnalyticsProps,
  contactBookingHref,
  contactPageTypeFor,
  contactProductFor,
  contactTelHref,
  contactWaCallEnabled,
  contactWhatsAppCallHref,
  contactWhatsAppHref,
  parseContactDigits,
} from './contact-actions';

const here = dirname(fileURLToPath(import.meta.url));
const beaconSource = readFileSync(join(here, 'analytics/beacon.ts'), 'utf8');
const messagesDir = join(here, '../../messages');
const contactDir = join(here, '../components/contact');

const BANNED_NUMBERS = ['393792749294'] as const;
const EASY_CASA_LINE = '393793306605';

const BANNED_COPY = [
  /agente/i,
  /agenzia/i,
  /mediatore/i,
  /consulente creditizio/i,
  /mutuo/i,
  /finanziamento/i,
  /valutazione/i,
  /in your language/i,
  /banks4all/i,
  /\bNIB\b/,
];

const COPY = {
  it: {
    launcher: 'Contatti',
    call: 'Prenota chiamata',
    whatsapp: 'Ci scriva su WhatsApp',
    waCall: 'Chiama su WhatsApp',
    phone: 'Chiama',
    hours: 'Prenota chiamata: Lun–Ven 9:00–21:00 · chiamate di 15 minuti in italiano, inglese o spagnolo',
    wa_hours: 'Chat e chiamata su WhatsApp: 24 ore su 24.',
    wa_note: 'Le risponde prima un assistente automatico. Ogni richiesta è letta da una persona.',
    no_docs: 'Non invii documenti su WhatsApp.',
    easy_casa: 'Buongiorno, scrivo dal sito Easy Casa Italia.',
    easy_legenda: 'Buongiorno, scrivo dal sito Easy Legenda.',
    callPrefill: 'Buongiorno, vorrei prenotare una chiamata.',
  },
  en: {
    launcher: 'Contact us',
    call: 'Book a call',
    whatsapp: 'Chat on WhatsApp',
    waCall: 'Call on WhatsApp',
    phone: 'Call us',
    hours: 'Book a call: Mon–Fri 9:00–21:00 (Italian time) · 15-minute calls in Italian, English or Spanish',
    wa_hours: 'WhatsApp chat and calls: 24 hours a day.',
    wa_note: 'An automated assistant replies first. A person reads every request.',
    no_docs: "Please don't send documents on WhatsApp.",
    easy_casa: "Hello, I'm writing from the Easy Casa Italia website.",
    easy_legenda: "Hello, I'm writing from the Easy Legenda website.",
    callPrefill: "Hello, I'd like to book a call.",
  },
  es: {
    launcher: 'Contacto',
    call: 'Reservar llamada',
    whatsapp: 'Escríbanos por WhatsApp',
    waCall: 'Llamar por WhatsApp',
    phone: 'Llamar',
    hours: 'Reservar llamada: Lun–Vie 9:00–21:00 (hora italiana) · llamadas de 15 minutos en italiano, inglés o español',
    wa_hours: 'Chat y llamada por WhatsApp: las 24 horas.',
    wa_note: 'Primero responde un asistente automático. Una persona lee cada solicitud.',
    no_docs: 'No envíe documentos por WhatsApp.',
    easy_casa: 'Hola, le escribo desde la web de Easy Casa Italia.',
    easy_legenda: 'Hola, le escribo desde la web de Easy Legenda.',
    callPrefill: 'Hola, quisiera reservar una llamada.',
  },
} as const;

describe('EC-CONTACT-1 numbers', () => {
  it('hides the button when the number is missing or invalid', () => {
    expect(parseContactDigits(undefined)).toBeNull();
    expect(parseContactDigits('')).toBeNull();
    expect(parseContactDigits('   ')).toBeNull();
    expect(parseContactDigits('not-a-number')).toBeNull();
    expect(parseContactDigits('123')).toBeNull();
    expect(parseContactDigits('+')).toBeNull();
  });

  it('accepts the Easy Casa line and refuses the Banks4All line', () => {
    expect(parseContactDigits(EASY_CASA_LINE)).toBe(EASY_CASA_LINE);
    expect(parseContactDigits(`+${EASY_CASA_LINE}`)).toBe(EASY_CASA_LINE);
    expect(contactWhatsAppHref(EASY_CASA_LINE, 'Buongiorno')).toBe(
      `https://wa.me/${EASY_CASA_LINE}?text=Buongiorno`,
    );
    expect(contactWhatsAppCallHref(EASY_CASA_LINE)).toBe(`https://wa.me/call/${EASY_CASA_LINE}`);
    expect(contactWhatsAppCallHref('393792749294')).toBeNull();
    expect(contactWaCallEnabled(undefined)).toBe(false);
    expect(contactWaCallEnabled('true')).toBe(true);
  });

  it('refuses the Banks4All and NIB line, including a 00 prefix', () => {
    for (const banned of BANNED_NUMBERS) {
      expect(parseContactDigits(banned)).toBeNull();
      expect(parseContactDigits(`+${banned}`)).toBeNull();
      expect(parseContactDigits(`00${banned}`)).toBeNull();
      expect(contactWhatsAppHref(banned, 'Buongiorno')).toBeNull();
      expect(contactTelHref(banned)).toBeNull();
    }
    expect(CONTACT_NUMBER_DENYLIST).toEqual(BANNED_NUMBERS);
  });

  it('accepts a configured EasyCasa line and keeps digits only', () => {
    expect(parseContactDigits('+39 333 111 2233')).toBe('393331112233');
    const href = contactWhatsAppHref('393331112233', 'Buongiorno, scrivo dal sito Easy Casa Italia.');
    expect(href).toBe(
      'https://wa.me/393331112233?text=Buongiorno%2C%20scrivo%20dal%20sito%20Easy%20Casa%20Italia.',
    );
    expect(contactTelHref('393331112233')).toBe('tel:+393331112233');
  });

  it('does not publish the banned numbers outside the denylist constant', () => {
    const lib = readFileSync(join(here, 'contact-actions.ts'), 'utf8').replace(
      /export const CONTACT_NUMBER_DENYLIST = \[[\s\S]*?\] as const;/,
      '',
    );
    const componentFiles = readdirSync(contactDir).filter((name) => name.endsWith('.tsx') || name.endsWith('.css'));
    const blobs = [lib, ...componentFiles.map((name) => readFileSync(join(contactDir, name), 'utf8'))];
    for (const blob of blobs) {
      for (const banned of BANNED_NUMBERS) expect(blob).not.toContain(banned);
      expect(blob).not.toContain(EASY_CASA_LINE);
    }
    const example = readFileSync(join(here, '../../../../.env.example'), 'utf8');
    const block = example.split('# EC-CONTACT-1')[1]?.split('# EC-S')[0] ?? '';
    expect(block.length).toBeGreaterThan(20);
    for (const banned of BANNED_NUMBERS) expect(block).not.toContain(banned);
  });
});

describe('EC-CONTACT-1 copy', () => {
  it('ships the brief strings in it, en and es', () => {
    for (const locale of ['it', 'en', 'es'] as const) {
      const data = JSON.parse(readFileSync(join(messagesDir, `${locale}.json`), 'utf8')) as {
        contact: {
          launcher: { label: string };
          call: string;
          whatsapp: string;
          wa_call: string;
          phone: string;
          hours: string;
          wa_hours: string;
          wa_note: string;
          no_docs: string;
          prefill: { easy_casa: string; easy_legenda: string; call: string };
        };
      };
      const expected = COPY[locale];
      expect(data.contact.launcher.label).toBe(expected.launcher);
      expect(data.contact.call).toBe(expected.call);
      expect(data.contact.whatsapp).toBe(expected.whatsapp);
      expect(data.contact.wa_call).toBe(expected.waCall);
      expect(data.contact.phone).toBe(expected.phone);
      expect(data.contact.hours).toBe(expected.hours);
      expect(data.contact.wa_hours).toBe(expected.wa_hours);
      expect(data.contact.wa_note).toBe(expected.wa_note);
      expect(data.contact.no_docs).toBe(expected.no_docs);
      expect(data.contact.prefill.easy_casa).toBe(expected.easy_casa);
      expect(data.contact.prefill.easy_legenda).toBe(expected.easy_legenda);
      expect(data.contact.prefill.call).toBe(expected.callPrefill);
      const flat = JSON.stringify(data.contact);
      for (const banned of BANNED_NUMBERS) expect(flat).not.toContain(banned);
      for (const pattern of BANNED_COPY) expect(flat).not.toMatch(pattern);
      expect(flat.toLowerCase()).not.toContain('banks4all');
    }
  });
});

describe('EC-CONTACT-1 placement', () => {
  it('stays off unless the flag is exactly true', () => {
    expect(contactActionsEnabled(undefined)).toBe(false);
    expect(contactActionsEnabled('')).toBe(false);
    expect(contactActionsEnabled('false')).toBe(false);
    expect(contactActionsEnabled('1')).toBe(false);
    expect(contactActionsEnabled('true')).toBe(true);
  });

  it('hides the report, fascicolo, admin, dashboards, checkout and auth', () => {
    for (const path of [
      '/it/aste/analisi/abc/report',
      '/aste/analisi',
      '/en/aste/lab',
      '/owner/properties/1/fascicolo',
      '/it/admin/legal-basis',
      '/seller/listings',
      '/pagamento/checkout',
      '/account',
      '/auth/callback',
    ]) {
      expect(contactActionsVisible(path), path).toBe(false);
    }
    expect(contactActionsVisible('/it')).toBe(true);
    expect(contactActionsVisible('/en/for-buyers')).toBe(true);
    expect(contactActionsVisible('/es/aste')).toBe(true);
    expect(contactActionsVisible('/listings/via-roma')).toBe(true);
  });

  it('names page types without using the URL', () => {
    expect(contactPageTypeFor('/it')).toBe('home');
    expect(contactPageTypeFor('/en/for-buyers')).toBe('buyers');
    expect(contactPageTypeFor('/sell-privately')).toBe('sellers');
    expect(contactPageTypeFor('/es/vender-entre-particulares')).toBe('sellers');
    expect(contactPageTypeFor('/acquisto-assistito')).toBe('assisted');
    expect(contactPageTypeFor('/pricing')).toBe('pricing');
    expect(contactPageTypeFor('/agenzie')).toBe('agencies');
    expect(contactPageTypeFor('/about')).toBe('about');
    expect(contactPageTypeFor('/listings/via-roma-12')).toBe('listing');
    expect(contactPageTypeFor('/aste')).toBe('legenda_home');
    expect(contactPageTypeFor('/it/aste/guida')).toBe('legenda_faq');
    expect(contactPageTypeFor('/search')).toBe('other');
    expect(contactPageTypeFor('/', 'legenda.easycasaita.com')).toBe('legenda_home');
    expect(contactProductFor('/pricing')).toBe('easy_casa');
    expect(contactProductFor('/aste/guida')).toBe('easy_legenda');
    expect(contactProductFor('/', 'legenda.easycasaita.com:443')).toBe('easy_legenda');
  });

  it('links Book a call to the public form and passes product', () => {
    expect(contactBookingHref('it', 'easy_casa')).toBe('/it/prenota-chiamata?product=easy_casa&lang=it');
    expect(contactBookingHref('en', 'easy_legenda')).toBe(
      '/en/prenota-chiamata?product=easy_legenda&lang=en&motivo=easy-legenda',
    );
    expect(contactBookingHref('it', 'easy_casa')).not.toMatch(/banks4all|nib|wa\.me/i);
    expect(bookingMotivoFromProduct('easy_legenda', null)).toBe('easy-legenda');
    expect(bookingMotivoFromProduct('easy_casa', null)).toBeNull();
    expect(bookingMotivoFromProduct('easy_legenda', 'vendere')).toBe('vendere');
  });
});

describe('EC-CONTACT-1 analytics', () => {
  it('keeps props to the closed enum and drops urls and listing ids', () => {
    const props = contactAnalyticsProps({
      product: 'easy_casa',
      locale: 'it',
      pageType: 'listing',
      placement: 'float',
      target: 'booking',
    });
    expect(props).toEqual({
      product: 'easy_casa',
      locale: 'it',
      page_type: 'listing',
      placement: 'float',
      target: 'booking',
    });
    expect(JSON.stringify(props)).not.toMatch(/https?:|via-roma|listingId/i);
    const clean = sanitizeEventProps({
      ...props,
      url: 'https://easycasaita.com/it/listings/via-roma',
      listingId: '11111111-1111-4111-8111-111111111111',
      page_type: '/listings/via-roma',
    });
    expect(clean?.page_type).toBeUndefined();
    expect(clean).not.toHaveProperty('url');
    expect(clean).not.toHaveProperty('listingId');
    expect(JSON.stringify(clean)).not.toMatch(/via-roma|11111111/);
    expect(beaconSource).toContain('dataset.ecContact');
  });
});

describe('EC-CONTACT-1 panel', () => {
  const labels = {
    call: 'Prenota chiamata',
    whatsapp: 'Ci scriva su WhatsApp',
    waCall: 'Chiama su WhatsApp',
    phone: 'Chiama',
    hours: 'Prenota chiamata: Lun–Ven 9:00–21:00',
    waHours: 'Chat e chiamata su WhatsApp: 24 ore su 24.',
    waNote: 'Le risponde prima un assistente automatico.',
    noDocs: 'Non invii documenti su WhatsApp.',
  };

  it('renders real links and omits WhatsApp when there is no number', () => {
    const html = renderToStaticMarkup(
      <ContactActionsPanel
        product="easy_casa"
        labels={labels}
        bookingHref="/it/prenota-chiamata?product=easy_casa&lang=it"
        whatsappHref={null}
        waCallHref={null}
        telHref={null}
        onCall={() => undefined}
        onWhatsapp={() => undefined}
        onWaCall={() => undefined}
        onPhone={() => undefined}
      />,
    );
    expect(html).toContain('Prenota chiamata');
    expect(html).toContain('Prenota chiamata: Lun–Ven 9:00–21:00');
    expect(html).toContain('href="/it/prenota-chiamata?product=easy_casa&amp;lang=it"');
    expect(html).not.toContain('WhatsApp');
    expect(html).not.toContain('24 ore');
    expect(html).not.toContain('wa.me');
    expect(html).not.toContain('Non invii');
  });

  it('shows the document warning only on Easy Legenda', () => {
    const wa = 'https://wa.me/393331112233?text=Buongiorno';
    const legenda = renderToStaticMarkup(
      <ContactActionsPanel
        product="easy_legenda"
        labels={labels}
        bookingHref="/it/prenota-chiamata?product=easy_legenda&lang=it"
        whatsappHref={wa}
        waCallHref="https://wa.me/call/393331112233"
        telHref="tel:+390000000000"
        onCall={() => undefined}
        onWhatsapp={() => undefined}
        onWaCall={() => undefined}
        onPhone={() => undefined}
      />,
    );
    expect(legenda).toContain('Ci scriva su WhatsApp');
    expect(legenda).toContain('24 ore su 24');
    expect(legenda).toContain('Chiama su WhatsApp');
    expect(legenda).toContain('https://wa.me/call/393331112233');
    expect(legenda).toContain('target="_blank"');
    expect(legenda).toContain('rel="noopener noreferrer"');
    expect(legenda).toContain('data-ec-contact="1"');
    expect(legenda).toContain('Non invii documenti su WhatsApp.');
    expect(legenda).toContain('Chiama');
    const casa = renderToStaticMarkup(
      <ContactActionsPanel
        product="easy_casa"
        labels={labels}
        bookingHref="/it/prenota-chiamata?product=easy_casa&lang=it"
        whatsappHref={wa}
        waCallHref={null}
        telHref={null}
        onCall={() => undefined}
        onWhatsapp={() => undefined}
        onWaCall={() => undefined}
        onPhone={() => undefined}
      />,
    );
    expect(casa).not.toContain('Non invii documenti');
    for (const banned of BANNED_NUMBERS) {
      expect(legenda).not.toContain(banned);
      expect(casa).not.toContain(banned);
    }
  });
});
