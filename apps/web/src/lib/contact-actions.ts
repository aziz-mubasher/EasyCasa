/**
 * EC-CONTACT-1 — public "Book a call" and WhatsApp actions.
 * Numbers come from config. CONTACT_NUMBER_DENYLIST is refused even if set.
 * The only denied line is the Banks4All / NIB number.
 */
export const CONTACT_NUMBER_DENYLIST = ['393792749294'] as const;

export const CONTACT_PRODUCTS = ['easy_casa', 'easy_legenda'] as const;
export type ContactProduct = (typeof CONTACT_PRODUCTS)[number];

export const CONTACT_PAGE_TYPES = [
  'home',
  'buyers',
  'sellers',
  'assisted',
  'pricing',
  'agencies',
  'about',
  'listing',
  'legenda_home',
  'legenda_faq',
  'other',
] as const;
export type ContactPageType = (typeof CONTACT_PAGE_TYPES)[number];

export const CONTACT_PLACEMENTS = ['float', 'inline', 'widget'] as const;
export type ContactPlacement = (typeof CONTACT_PLACEMENTS)[number];

export const CONTACT_CALL_TARGETS = ['booking', 'whatsapp_fallback', 'tel', 'whatsapp_call'] as const;
export type ContactCallTarget = (typeof CONTACT_CALL_TARGETS)[number];

/** Public callback form. A person confirms the request; this is not a live slot. */
export const CONTACT_BOOKING_PATH = '/prenota-chiamata';

const LOCALES = new Set(['it', 'en', 'es']);

export function contactActionsEnabled(raw: string | undefined | null = process.env.CONTACT_ACTIONS_ENABLED): boolean {
  return raw === 'true';
}

/** WhatsApp voice deep link. Default off. Still needs a configured Easy Casa number. */
export function contactWaCallEnabled(raw: string | undefined | null = process.env.CONTACT_WA_CALL_ENABLED): boolean {
  return raw === 'true';
}

export function stripContactLocale(pathname: string): string {
  const bare = (pathname.split('?')[0] ?? '').split('#')[0] ?? '';
  const withSlash = bare.startsWith('/') ? bare : `/${bare}`;
  const match = withSlash.match(/^\/(it|en|es)(?=\/|$)/);
  let rest = match ? withSlash.slice(match[0].length) : withSlash;
  if (!rest) rest = '/';
  if (rest.length > 1 && rest.endsWith('/')) rest = rest.slice(0, -1);
  return rest || '/';
}

function isDeniedNumber(digits: string): boolean {
  return CONTACT_NUMBER_DENYLIST.some((banned) => digits === banned || digits.endsWith(banned));
}

/**
 * Digits only, no plus. Empty, letters, wrong length, or a denied line → null
 * (the button stays hidden). A leading 00 international prefix is stripped
 * before the denylist check.
 */
export function parseContactDigits(raw: string | undefined | null): string | null {
  if (raw == null) return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  if (!/^\+?[\d\s().-]+$/.test(trimmed)) return null;
  let digits = trimmed.replace(/\D/g, '');
  if (digits.startsWith('00')) digits = digits.slice(2);
  if (digits.length < 8 || digits.length > 15) return null;
  if (isDeniedNumber(digits)) return null;
  return digits;
}

export function readContactChannels(input: {
  wa?: string | null;
  phone?: string | null;
}): { waDigits: string | null; phoneDigits: string | null } {
  return {
    waDigits: parseContactDigits(input.wa),
    phoneDigits: parseContactDigits(input.phone),
  };
}

/** Admin, owner/seller dashboards, checkout, auth, and the Legenda report / fascicolo. */
export function contactActionsVisible(pathname: string): boolean {
  const path = stripContactLocale(pathname);
  if (path.startsWith('/aste/analisi') || path.startsWith('/aste/lab')) return false;
  if (/\/report\/?$/.test(path) || /\/fascicolo\/?$/.test(path)) return false;
  if (/^\/(admin|owner|seller|pagamento|auth|account)(\/|$)/.test(path)) return false;
  return true;
}

export function contactProductFor(pathname: string, host = ''): ContactProduct {
  const hostname = host.toLowerCase().split(':')[0] ?? '';
  if (hostname === 'legenda.easycasaita.com' || hostname.startsWith('legenda.')) return 'easy_legenda';
  const path = stripContactLocale(pathname);
  if (path === '/aste' || path.startsWith('/aste/')) return 'easy_legenda';
  return 'easy_casa';
}

export function contactPageTypeFor(pathname: string, host = ''): ContactPageType {
  const path = stripContactLocale(pathname);
  if (path === '/' && contactProductFor(path, host) === 'easy_legenda') return 'legenda_home';
  if (path === '/') return 'home';
  if (path === '/for-buyers') return 'buyers';
  if (
    path === '/vendi-da-privato' ||
    path === '/sell-privately' ||
    path === '/vender-entre-particulares' ||
    path === '/vender-como-particular'
  ) {
    return 'sellers';
  }
  if (path === '/acquisto-assistito') return 'assisted';
  if (path === '/pricing') return 'pricing';
  if (path === '/agenzie') return 'agencies';
  if (path === '/about') return 'about';
  if (/^\/listings\/[^/]+$/.test(path) || /^\/listing\/[^/]+$/.test(path)) return 'listing';
  if (path === '/aste') return 'legenda_home';
  if (path === '/aste/guida') return 'legenda_faq';
  return 'other';
}

export function contactLocale(raw: string | null | undefined): 'it' | 'en' | 'es' {
  return raw && LOCALES.has(raw) ? (raw as 'it' | 'en' | 'es') : 'it';
}

/**
 * Existing public form. `product` and `lang` are passed through.
 * Easy Legenda also sets `motivo=easy-legenda`, which the form already reads.
 * Easy Casa leaves the reason for the visitor to choose.
 */
export function contactBookingHref(locale: string, product: ContactProduct): string {
  const lang = contactLocale(locale);
  const q = new URLSearchParams({ product, lang });
  if (product === 'easy_legenda') q.set('motivo', 'easy-legenda');
  return `/${lang}${CONTACT_BOOKING_PATH}?${q.toString()}`;
}

export function bookingMotivoFromProduct(product: string | null, motivo: string | null): string | null {
  if (motivo && motivo.trim()) return motivo.trim();
  if (product === 'easy_legenda') return 'easy-legenda';
  return null;
}

/** Prefill is a fixed sentence. Callers must not append a listing, address, price or name. */
export function contactWhatsAppHref(digits: string, prefill: string): string | null {
  const clean = parseContactDigits(digits);
  const text = prefill.trim();
  if (!clean || !text) return null;
  return `https://wa.me/${clean}?text=${encodeURIComponent(text)}`;
}

export function contactTelHref(digits: string): string | null {
  const clean = parseContactDigits(digits);
  if (!clean) return null;
  return `tel:+${clean}`;
}

/**
 * Meta calling deep link: https://wa.me/call/<digits>
 * https://developers.facebook.com/docs/whatsapp/cloud-api/calling/call-button-messages-deep-links
 * No biz_payload: that string would name the page. Desktop WhatsApp does not open this link.
 */
export function contactWhatsAppCallHref(digits: string): string | null {
  const clean = parseContactDigits(digits);
  if (!clean) return null;
  return `https://wa.me/call/${clean}`;
}

export function contactAnalyticsProps(input: {
  product: ContactProduct;
  locale: string;
  pageType: ContactPageType;
  placement?: ContactPlacement;
  target?: ContactCallTarget;
}): Record<string, string> {
  const props: Record<string, string> = {
    product: input.product,
    locale: contactLocale(input.locale),
    page_type: input.pageType,
  };
  if (input.placement) props.placement = input.placement;
  if (input.target) props.target = input.target;
  return props;
}
