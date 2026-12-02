-- EC-CALL-AI-LINK-1 — /call-ai canned replies for the Easy Casa line.
-- T04 row 5 (staff reply transport). Does not update or delete existing rows.

ALTER TABLE wa_canned_replies DROP CONSTRAINT IF EXISTS wa_canned_locale_chk;
ALTER TABLE wa_canned_replies ADD CONSTRAINT wa_canned_locale_chk CHECK (
  locale IN ('it', 'en', 'es', 'fr', 'ur', 'hi', 'pa', 'pnb', 'ar', 'bn', 'ro', 'ru')
);

COMMENT ON CONSTRAINT wa_canned_locale_chk ON wa_canned_replies IS
  'Canned reply languages: it en es fr ur hi pa pnb ar bn ro ru';

INSERT INTO wa_canned_replies (title, body, locale)
SELECT seed.title, seed.body, seed.locale
FROM (VALUES
  ('/call-ai — Italiano', $ec_it$📞 Vuoi parlare a voce? La nostra assistente virtuale AI risponde su WhatsApp 24 ore su 24. Tocca il link qui sotto per chiamare:
https://wa.me/call/393793306605?biz_payload=ec_call_it
Apri il link dal telefono (da WhatsApp Desktop non si può chiamare). È un'intelligenza artificiale; se serve, può prenotarti una richiamata.
Easy Casa Italia · Easy Legenda$ec_it$, 'it'),
  ('/call-ai — English', $ec_en$📞 Want to talk? Blessing, our AI voice assistant, answers on WhatsApp 24/7 and speaks English. Tap the link below to call:
https://wa.me/call/393793306605?biz_payload=ec_call_en
Open the link on your phone (WhatsApp Desktop can't make calls). If the first greeting is in Italian, just say "English" and Blessing will continue in English. She's an AI; if needed, she can book a callback for you.
Easy Casa Italia · Easy Legenda$ec_en$, 'en'),
  ('/call-ai — Español', $ec_es$📞 ¿Quieres hablar ahora? María, nuestra asistente de voz con IA, responde en WhatsApp las 24 horas y habla español. Toca el enlace de abajo para llamar:
https://wa.me/call/393793306605?biz_payload=ec_call_es
Abre el enlace desde el teléfono (WhatsApp Desktop no permite llamar). Si el primer saludo es en italiano, di «español» y María seguirá en español. Es una inteligencia artificial; si lo necesitas, puede reservarte una llamada de vuelta.
Easy Casa Italia · Easy Legenda$ec_es$, 'es'),
  ('/call-ai — Français', $ec_fr$📞 Vous voulez parler maintenant ? Aminata, notre assistante vocale IA, répond sur WhatsApp 24 h/24 et parle français. Touchez le lien ci-dessous pour appeler :
https://wa.me/call/393793306605?biz_payload=ec_call_fr
Ouvrez le lien sur votre téléphone (WhatsApp Desktop ne permet pas d'appeler). Si le premier accueil est en italien, dites « français » et Aminata continuera en français. C'est une intelligence artificielle ; si besoin, elle peut vous réserver un rappel.
Easy Casa Italia · Easy Legenda$ec_fr$, 'fr'),
  ('/call-ai — Urdu', $ec_ur$📞 ابھی آواز پر بات کرنا چاہیں؟ ہماری اے آئی وائس اسسٹنٹ ایما اے آئی واٹس ایپ پر چوبیس گھنٹے جواب دیتی ہے اور اردو بولتی ہے۔ کال کرنے کے لیے نیچے والے لنک پر ٹیپ کریں:
https://wa.me/call/393793306605?biz_payload=ec_call_ur
لنک اپنے فون پر کھولیں (واٹس ایپ ڈیسک ٹاپ سے کال نہیں ہوتی)۔ اگر پہلے اطالوی میں سلام ہو تو بس "اردو" کہیں، ایما اے آئی اردو میں بات کرے گی۔ یہ مصنوعی ذہانت ہے؛ ضرورت ہو تو یہ آپ کے لیے کال بیک بھی بک کر سکتی ہے۔
Easy Casa Italia · Easy Legenda$ec_ur$, 'ur'),
  ('/call-ai — Hindi', $ec_hi$📞 अभी आवाज़ पर बात करना चाहें? हमारी एआई वॉइस असिस्टेंट प्रिया व्हाट्सऐप पर चौबीसों घंटे जवाब देती है और हिन्दी बोलती है। कॉल करने के लिए नीचे दिए लिंक पर टैप करें:
https://wa.me/call/393793306605?biz_payload=ec_call_hi
लिंक अपने फ़ोन पर खोलें (व्हाट्सऐप डेस्कटॉप से कॉल नहीं होती)। अगर पहले इतालवी में अभिवादन हो, तो बस "हिन्दी" कहें, प्रिया हिन्दी में बात करेगी। यह आर्टिफ़िशियल इंटेलिजेंस है; ज़रूरत हो तो यह आपके लिए कॉलबैक भी बुक कर सकती है।
Easy Casa Italia · Easy Legenda$ec_hi$, 'hi'),
  ('/call-ai — Punjabi (Ind)', $ec_pa$📞 ਹੁਣੇ ਆਵਾਜ਼ 'ਤੇ ਗੱਲ ਕਰਨੀ ਹੈ? ਸਾਡੀ ਏਆਈ ਵੌਇਸ ਅਸਿਸਟੈਂਟ ਨੂਰ ਵਟਸਐਪ 'ਤੇ ਚੌਵੀ ਘੰਟੇ ਜਵਾਬ ਦਿੰਦੀ ਹੈ ਅਤੇ ਪੰਜਾਬੀ ਬੋਲਦੀ ਹੈ। ਕਾਲ ਕਰਨ ਲਈ ਹੇਠਾਂ ਵਾਲੇ ਲਿੰਕ 'ਤੇ ਟੈਪ ਕਰੋ:
https://wa.me/call/393793306605?biz_payload=ec_call_pa
ਲਿੰਕ ਆਪਣੇ ਫ਼ੋਨ 'ਤੇ ਖੋਲ੍ਹੋ (ਵਟਸਐਪ ਡੈਸਕਟਾਪ ਤੋਂ ਕਾਲ ਨਹੀਂ ਹੁੰਦੀ)। ਜੇ ਪਹਿਲਾਂ ਇਤਾਲਵੀ ਵਿੱਚ ਸਵਾਗਤ ਹੋਵੇ, ਤਾਂ ਬਸ "ਪੰਜਾਬੀ" ਕਹੋ, ਨੂਰ ਪੰਜਾਬੀ ਵਿੱਚ ਗੱਲ ਕਰੇਗੀ। ਇਹ ਆਰਟੀਫ਼ੀਸ਼ੀਅਲ ਇੰਟੈਲੀਜੈਂਸ ਹੈ; ਲੋੜ ਹੋਵੇ ਤਾਂ ਇਹ ਤੁਹਾਡੇ ਲਈ ਕਾਲਬੈਕ ਵੀ ਬੁੱਕ ਕਰ ਸਕਦੀ ਹੈ।
Easy Casa Italia · Easy Legenda$ec_pa$, 'pa'),
  ('/call-ai — Punjabi (Pak)', $ec_pnb$📞 ہُنے آواز تے گل کرنی اے؟ ساڈی اے آئی وائس اسسٹنٹ نور واٹس ایپ تے چوی گھنٹے جواب دیندی اے تے پنجابی بولدی اے۔ کال کرن لئی تھلے والے لنک تے ٹیپ کرو:
https://wa.me/call/393793306605?biz_payload=ec_call_pnb
لنک اپنے فون تے کھولو (واٹس ایپ ڈیسک ٹاپ توں کال نئیں ہوندی)۔ جے پہلاں اطالوی وچ سلام ہووے تے بس "پنجابی" آکھو، نور پنجابی وچ گل کرے گی۔ ایہہ مصنوعی ذہانت اے؛ لوڑ ہووے تے ایہہ تہاڈے لئی کال بیک وی بک کر سکدی اے۔
Easy Casa Italia · Easy Legenda$ec_pnb$, 'pnb'),
  ('/call-ai — Arabic', $ec_ar$📞 هل تودّون التحدث بالصوت الآن؟ فاطمة، مساعدتنا الصوتية بالذكاء الاصطناعي، تجيب على واتساب على مدار الساعة وتتحدث العربية. اضغطوا على الرابط أدناه للاتصال:
https://wa.me/call/393793306605?biz_payload=ec_call_ar
افتحوا الرابط من الهاتف (لا يمكن الاتصال من واتساب على الكمبيوتر). إذا كانت التحية الأولى بالإيطالية، قولوا «العربية» فتكمل فاطمة بالعربية. إنها ذكاء اصطناعي؛ وعند الحاجة يمكنها أن تحجز لكم اتصالًا لاحقًا.
Easy Casa Italia · Easy Legenda$ec_ar$, 'ar'),
  ('/call-ai — Bangla', $ec_bn$📞 এখনই কথা বলতে চান? আমাদের এআই ভয়েস অ্যাসিস্ট্যান্ট নুসরাত হোয়াটসঅ্যাপে ২৪ ঘণ্টা উত্তর দেন এবং বাংলা বলেন। কল করতে নিচের লিংকে ট্যাপ করুন:
https://wa.me/call/393793306605?biz_payload=ec_call_bn
লিংকটি ফোনে খুলুন (হোয়াটসঅ্যাপ ডেস্কটপ থেকে কল করা যায় না)। প্রথমে ইতালীয় ভাষায় অভিবাদন শুনলে শুধু "বাংলা" বলুন, নুসরাত বাংলায় কথা বলবেন। এটি কৃত্রিম বুদ্ধিমত্তা; দরকার হলে তিনি আপনার জন্য একটি কলব্যাকও বুক করে দিতে পারেন।
Easy Casa Italia · Easy Legenda$ec_bn$, 'bn'),
  ('/call-ai — Romanian', $ec_ro$📞 Vreți să vorbiți acum? Elena, asistenta noastră vocală AI, răspunde pe WhatsApp non-stop și vorbește românește. Atingeți linkul de mai jos pentru a suna:
https://wa.me/call/393793306605?biz_payload=ec_call_ro
Deschideți linkul de pe telefon (WhatsApp Desktop nu permite apeluri). Dacă primul salut este în italiană, spuneți „română” și Elena va continua în română. Este o inteligență artificială; dacă e nevoie, vă poate programa o revenire telefonică.
Easy Casa Italia · Easy Legenda$ec_ro$, 'ro'),
  ('/call-ai — Russian', $ec_ru$📞 Хотите поговорить голосом прямо сейчас? Оксана, наш голосовой ИИ-ассистент, отвечает в Ватсапе круглосуточно и говорит по-русски. Нажмите на ссылку ниже, чтобы позвонить:
https://wa.me/call/393793306605?biz_payload=ec_call_ru
Откройте ссылку на телефоне (с компьютерной версии Ватсапа позвонить нельзя). Если первое приветствие будет на итальянском, просто скажите «русский», и Оксана продолжит по-русски. Это искусственный интеллект; при необходимости она может записать вас на обратный звонок.
Easy Casa Italia · Easy Legenda$ec_ru$, 'ru')
) AS seed(title, body, locale)
WHERE NOT EXISTS (
  SELECT 1
  FROM wa_canned_replies existing
  WHERE existing.title = seed.title
    AND existing.locale = seed.locale
);
