/**
 * EC-CALL-AI-LINK-1 — operator quick replies that open a WhatsApp voice call
 * to the Easy Casa line (+39 379 330 6605).
 * T04 row 5 (staff reply transport). No offer, proposta, caparra, or price.
 * The Italian front desk has no personal name. Non-Latin scripts keep the
 * link and the brand on their own lines (KB §13).
 */

import {
  WA_AI_LOCALE_LABEL,
  isWaAiLocale,
  parseWaAiLocale,
  waAiTextDirection,
} from './whatsapp-operator-templates';

export const EC_CALL_AI_E164_DIGITS = '393793306605';
export const WA_CALL_AI_BRAND_LINE = 'Easy Casa Italia · Easy Legenda';

export const WA_CANNED_LOCALES = [
  'it',
  'en',
  'es',
  'fr',
  'ur',
  'hi',
  'pa',
  'pnb',
  'ar',
  'bn',
  'ro',
  'ru',
] as const;
export type WaCannedLocale = (typeof WA_CANNED_LOCALES)[number];

/** Names used in `/call-ai — …` titles (EC-CALL-AI-LINK-1 §3). */
export const WA_CANNED_LOCALE_LABEL: Readonly<Record<WaCannedLocale, string>> = {
  it: 'Italiano',
  en: 'English',
  es: 'Español',
  fr: 'Français',
  ur: 'Urdu',
  hi: 'Hindi',
  pa: 'Punjabi (Ind)',
  pnb: 'Punjabi (Pak)',
  ar: 'Arabic',
  bn: 'Bangla',
  ro: 'Romanian',
  ru: 'Russian',
};

/** KB §13 — no Latin words inside a sentence. Link and brand stay on their own lines. */
export const WA_CALL_AI_NON_LATIN_LOCALES = ['ur', 'hi', 'pa', 'pnb', 'ar', 'bn', 'ru'] as const;

const CANNED_SET = new Set<string>(WA_CANNED_LOCALES);

export function isWaCannedLocale(value: string | null | undefined): value is WaCannedLocale {
  return !!value && CANNED_SET.has(value);
}

export function waCannedTextDirection(locale: WaCannedLocale): 'ltr' | 'rtl' {
  return locale === 'ur' || locale === 'ar' || locale === 'pnb' ? 'rtl' : 'ltr';
}

export function waCallAiLink(locale: WaCannedLocale): string {
  return `https://wa.me/call/${EC_CALL_AI_E164_DIGITS}?biz_payload=ec_call_${locale}`;
}

export function waCallAiCannedTitle(locale: WaCannedLocale): string {
  return `/call-ai — ${WA_CANNED_LOCALE_LABEL[locale]}`;
}

/**
 * Reply-dock languages: Claude's ice-breaker set, plus Punjabi (Pak), Romanian,
 * and Russian so the matching /call-ai chip can be selected.
 */
export const WA_REPLY_DOCK_LOCALES = [
  'it',
  'en',
  'es',
  'fr',
  'de',
  'pt',
  'ur',
  'hi',
  'pa',
  'pnb',
  'bn',
  'ar',
  'ro',
  'ru',
] as const;
export type WaReplyDockLocale = (typeof WA_REPLY_DOCK_LOCALES)[number];

export const WA_REPLY_DOCK_LABEL: Readonly<Record<WaReplyDockLocale, string>> = {
  ...WA_AI_LOCALE_LABEL,
  pnb: 'Punjabi (Pak)',
  ro: 'Romanian',
  ru: 'Russian',
};

const DOCK_SET = new Set<string>(WA_REPLY_DOCK_LOCALES);

export function parseWaReplyDockLocale(raw: string | null | undefined): WaReplyDockLocale {
  if (raw && DOCK_SET.has(raw)) return raw as WaReplyDockLocale;
  return parseWaAiLocale(raw);
}

export function waReplyDockTextDirection(locale: WaReplyDockLocale): 'ltr' | 'rtl' {
  if (isWaCannedLocale(locale)) return waCannedTextDirection(locale);
  if (isWaAiLocale(locale)) return waAiTextDirection(locale);
  return 'ltr';
}

type CannedRow = {
  locale: WaCannedLocale;
  title: string;
  body: string;
};

function row(locale: WaCannedLocale, intro: string, note: string): CannedRow {
  return {
    locale,
    title: waCallAiCannedTitle(locale),
    body: `${intro}\n${waCallAiLink(locale)}\n${note}\n${WA_CALL_AI_BRAND_LINE}`,
  };
}

export const WA_CALL_AI_CANNED: readonly CannedRow[] = [
  row(
    'it',
    '📞 Vuoi parlare a voce? La nostra assistente virtuale AI risponde su WhatsApp 24 ore su 24. Tocca il link qui sotto per chiamare:',
    "Apri il link dal telefono (da WhatsApp Desktop non si può chiamare). È un'intelligenza artificiale; se serve, può prenotarti una richiamata.",
  ),
  row(
    'en',
    '📞 Want to talk? Blessing, our AI voice assistant, answers on WhatsApp 24/7 and speaks English. Tap the link below to call:',
    'Open the link on your phone (WhatsApp Desktop can\'t make calls). If the first greeting is in Italian, just say "English" and Blessing will continue in English. She\'s an AI; if needed, she can book a callback for you.',
  ),
  row(
    'es',
    '📞 ¿Quieres hablar ahora? María, nuestra asistente de voz con IA, responde en WhatsApp las 24 horas y habla español. Toca el enlace de abajo para llamar:',
    'Abre el enlace desde el teléfono (WhatsApp Desktop no permite llamar). Si el primer saludo es en italiano, di «español» y María seguirá en español. Es una inteligencia artificial; si lo necesitas, puede reservarte una llamada de vuelta.',
  ),
  row(
    'fr',
    '📞 Vous voulez parler maintenant ? Aminata, notre assistante vocale IA, répond sur WhatsApp 24 h/24 et parle français. Touchez le lien ci-dessous pour appeler :',
    "Ouvrez le lien sur votre téléphone (WhatsApp Desktop ne permet pas d'appeler). Si le premier accueil est en italien, dites « français » et Aminata continuera en français. C'est une intelligence artificielle ; si besoin, elle peut vous réserver un rappel.",
  ),
  row(
    'ur',
    '📞 ابھی آواز پر بات کرنا چاہیں؟ ہماری اے آئی وائس اسسٹنٹ ایما اے آئی واٹس ایپ پر چوبیس گھنٹے جواب دیتی ہے اور اردو بولتی ہے۔ کال کرنے کے لیے نیچے والے لنک پر ٹیپ کریں:',
    'لنک اپنے فون پر کھولیں (واٹس ایپ ڈیسک ٹاپ سے کال نہیں ہوتی)۔ اگر پہلے اطالوی میں سلام ہو تو بس "اردو" کہیں، ایما اے آئی اردو میں بات کرے گی۔ یہ مصنوعی ذہانت ہے؛ ضرورت ہو تو یہ آپ کے لیے کال بیک بھی بک کر سکتی ہے۔',
  ),
  row(
    'hi',
    '📞 अभी आवाज़ पर बात करना चाहें? हमारी एआई वॉइस असिस्टेंट प्रिया व्हाट्सऐप पर चौबीसों घंटे जवाब देती है और हिन्दी बोलती है। कॉल करने के लिए नीचे दिए लिंक पर टैप करें:',
    'लिंक अपने फ़ोन पर खोलें (व्हाट्सऐप डेस्कटॉप से कॉल नहीं होती)। अगर पहले इतालवी में अभिवादन हो, तो बस "हिन्दी" कहें, प्रिया हिन्दी में बात करेगी। यह आर्टिफ़िशियल इंटेलिजेंस है; ज़रूरत हो तो यह आपके लिए कॉलबैक भी बुक कर सकती है।',
  ),
  row(
    'pa',
    "📞 ਹੁਣੇ ਆਵਾਜ਼ 'ਤੇ ਗੱਲ ਕਰਨੀ ਹੈ? ਸਾਡੀ ਏਆਈ ਵੌਇਸ ਅਸਿਸਟੈਂਟ ਨੂਰ ਵਟਸਐਪ 'ਤੇ ਚੌਵੀ ਘੰਟੇ ਜਵਾਬ ਦਿੰਦੀ ਹੈ ਅਤੇ ਪੰਜਾਬੀ ਬੋਲਦੀ ਹੈ। ਕਾਲ ਕਰਨ ਲਈ ਹੇਠਾਂ ਵਾਲੇ ਲਿੰਕ 'ਤੇ ਟੈਪ ਕਰੋ:",
    'ਲਿੰਕ ਆਪਣੇ ਫ਼ੋਨ \'ਤੇ ਖੋਲ੍ਹੋ (ਵਟਸਐਪ ਡੈਸਕਟਾਪ ਤੋਂ ਕਾਲ ਨਹੀਂ ਹੁੰਦੀ)। ਜੇ ਪਹਿਲਾਂ ਇਤਾਲਵੀ ਵਿੱਚ ਸਵਾਗਤ ਹੋਵੇ, ਤਾਂ ਬਸ "ਪੰਜਾਬੀ" ਕਹੋ, ਨੂਰ ਪੰਜਾਬੀ ਵਿੱਚ ਗੱਲ ਕਰੇਗੀ। ਇਹ ਆਰਟੀਫ਼ੀਸ਼ੀਅਲ ਇੰਟੈਲੀਜੈਂਸ ਹੈ; ਲੋੜ ਹੋਵੇ ਤਾਂ ਇਹ ਤੁਹਾਡੇ ਲਈ ਕਾਲਬੈਕ ਵੀ ਬੁੱਕ ਕਰ ਸਕਦੀ ਹੈ।',
  ),
  row(
    'pnb',
    '📞 ہُنے آواز تے گل کرنی اے؟ ساڈی اے آئی وائس اسسٹنٹ نور واٹس ایپ تے چوی گھنٹے جواب دیندی اے تے پنجابی بولدی اے۔ کال کرن لئی تھلے والے لنک تے ٹیپ کرو:',
    'لنک اپنے فون تے کھولو (واٹس ایپ ڈیسک ٹاپ توں کال نئیں ہوندی)۔ جے پہلاں اطالوی وچ سلام ہووے تے بس "پنجابی" آکھو، نور پنجابی وچ گل کرے گی۔ ایہہ مصنوعی ذہانت اے؛ لوڑ ہووے تے ایہہ تہاڈے لئی کال بیک وی بک کر سکدی اے۔',
  ),
  row(
    'ar',
    '📞 هل تودّون التحدث بالصوت الآن؟ فاطمة، مساعدتنا الصوتية بالذكاء الاصطناعي، تجيب على واتساب على مدار الساعة وتتحدث العربية. اضغطوا على الرابط أدناه للاتصال:',
    'افتحوا الرابط من الهاتف (لا يمكن الاتصال من واتساب على الكمبيوتر). إذا كانت التحية الأولى بالإيطالية، قولوا «العربية» فتكمل فاطمة بالعربية. إنها ذكاء اصطناعي؛ وعند الحاجة يمكنها أن تحجز لكم اتصالًا لاحقًا.',
  ),
  row(
    'bn',
    '📞 এখনই কথা বলতে চান? আমাদের এআই ভয়েস অ্যাসিস্ট্যান্ট নুসরাত হোয়াটসঅ্যাপে ২৪ ঘণ্টা উত্তর দেন এবং বাংলা বলেন। কল করতে নিচের লিংকে ট্যাপ করুন:',
    'লিংকটি ফোনে খুলুন (হোয়াটসঅ্যাপ ডেস্কটপ থেকে কল করা যায় না)। প্রথমে ইতালীয় ভাষায় অভিবাদন শুনলে শুধু "বাংলা" বলুন, নুসরাত বাংলায় কথা বলবেন। এটি কৃত্রিম বুদ্ধিমত্তা; দরকার হলে তিনি আপনার জন্য একটি কলব্যাকও বুক করে দিতে পারেন।',
  ),
  row(
    'ro',
    '📞 Vreți să vorbiți acum? Elena, asistenta noastră vocală AI, răspunde pe WhatsApp non-stop și vorbește românește. Atingeți linkul de mai jos pentru a suna:',
    'Deschideți linkul de pe telefon (WhatsApp Desktop nu permite apeluri). Dacă primul salut este în italiană, spuneți „română” și Elena va continua în română. Este o inteligență artificială; dacă e nevoie, vă poate programa o revenire telefonică.',
  ),
  row(
    'ru',
    '📞 Хотите поговорить голосом прямо сейчас? Оксана, наш голосовой ИИ-ассистент, отвечает в Ватсапе круглосуточно и говорит по-русски. Нажмите на ссылку ниже, чтобы позвонить:',
    'Откройте ссылку на телефоне (с компьютерной версии Ватсапа позвонить нельзя). Если первое приветствие будет на итальянском, просто скажите «русский», и Оксана продолжит по-русски. Это искусственный интеллект; при необходимости она может записать вас на обратный звонок.',
  ),
];

export function waCallAiCannedByLocale(locale: WaCannedLocale): CannedRow {
  const found = WA_CALL_AI_CANNED.find((item) => item.locale === locale);
  if (!found) throw new Error(`missing call-ai canned row: ${locale}`);
  return found;
}
