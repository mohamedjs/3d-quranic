// HUD, minimap, world map, journal, settings, title, reward card, toasts.
import { toMap, HALF, SIZE } from '../terrain/heightfield.js';
import { QuranService, setQuranLang } from '../systems/quran.js';
import { PAINTED, illustrationURL } from './scenes.js';
import { canDownload, verseOnly, downloadAllStories, offlineMissing, offlineKey } from '../../pwa/offline.js';
import { pwa, canInstall, installApp, isStandalone } from '../../pwa/pwa.js';
import { categoryIcon, DIFF_KEYS } from '../systems/progress.js';
import { isMobile } from '../systems/quality.js';
import { supportAvailable, loadProducts, buy } from '../systems/support.js';
import { isTouchDevice } from './joystick.js';
import { reviewAvailable, openReviewPage } from '../systems/review.js';
import { SURAHS_UZ } from '../systems/surahsUz.js';

// ---- UI kit assets (public/ui) -------------------------------------------------------------
// The icon + ornament sprites are injected inline so <use href="#i-…"> works everywhere and
// their gradients render. Paths are relative to the page, so the build runs from any sub-path.
const asset = p => new URL(p, document.baseURI).href;
export const spritesReady = typeof document === 'undefined' ? Promise.resolve() : Promise.all(['ui/icons.svg', 'ui/ornaments.svg'].map(p =>
  fetch(asset(p)).then(r => (r.ok ? r.text() : '')).catch(() => ''))).then(svgs => {
  const host = document.getElementById('sprites') ?? document.body.appendChild(Object.assign(document.createElement('div'), { id: 'sprites' }));
  host.innerHTML = svgs.join('').replace(/style="display:none"/g, '');
});
if (typeof document !== 'undefined') document.documentElement.style.setProperty('--title-img', `url("${asset('illustrations/title.webp')}")`);
export const icon = (name, cls = 'ic') => `<svg class="${cls}" aria-hidden="true"><use href="#i-${name}"/></svg>`;
const si = (name, tone) => `<span class="si ${tone}">${icon(name)}</span>`;   // settings row badge
// Speaker portrait for the dialogue name tag: by character id, else guessed from the look.
const PORTRAITS = ['grandma', 'farmer', 'player'];
// The child's own portrait follows the boy / girl choice (save.settings.hero).
let hero = 'boy';
export const setHeroLook = h => { hero = h === 'girl' ? 'girl' : 'boy'; };
export const heroLook = () => hero;
export function portrait(id, who) {
  const hw = who?.look?.headwear;
  let p = PORTRAITS.includes(id) ? id : hw === 'hijab' ? 'grandma' : hw === 'turban' ? 'farmer' : 'default';
  if (p === 'player' && hero === 'girl') p = 'player-girl';
  return `<svg viewBox="0 0 64 64" aria-hidden="true"><use href="#p-${p}"/></svg>`;
}
// World-map painting (public/ui/world-map.webp) covers this world rectangle (metres):
const MAP_X0 = -235, MAP_X1 = 265, MAP_Z0 = -178, MAP_Z1 = 179;
const mapPct = (x, z) => [(x - MAP_X0) / (MAP_X1 - MAP_X0) * 100, (MAP_Z1 - z) / (MAP_Z1 - MAP_Z0) * 100];
// Region pins as named on the concept board (falls back to the area's own name).
const REGIONS = {
  oasis: { ar: 'الواحة', en: 'Oasis', ru: 'Оазис', de: 'Oase', fr: 'Oasis', uz: 'Voha', g: 'oasis' },
  village: { ar: 'القرية', en: 'Village', ru: 'Деревня', de: 'Dorf', fr: 'Village', uz: 'Qishloq', g: 'village' },
  fields: { ar: 'النهر والمزارع', en: 'River & Farms', ru: 'Река и поля', de: 'Fluss & Felder', fr: 'Rivière et champs', uz: 'Daryo va ekinzorlar', g: 'fields' },
  mountains: { ar: 'الجبال', en: 'Mountains', ru: 'Горы', de: 'Berge', fr: 'Montagnes', uz: 'Tog‘lar', g: 'mountains' },
  ruins: { ar: 'المدينة القديمة', en: 'Ancient Settlement', ru: 'Древнее поселение', de: 'Alte Siedlung', fr: 'Ancien village', uz: 'Qadimiy shaharcha', g: 'ruins' },
  desert: { ar: 'طريق الصحراء', en: 'Desert Path', ru: 'Пустынная тропа', de: 'Wüstenweg', fr: 'Chemin du désert', uz: 'Sahro yo‘li', g: 'desert' },
};

export const STR = {
  ar: {
    title: 'رحلة مع القرآن', alt: 'Quran Journey', tagline: 'استكشف · استمع · تعلّم · انمُ', tagline2: 'Explore · Listen · Learn · Grow', cont: 'متابعة الرحلة', newGame: 'رحلة جديدة', settings: 'الإعدادات',
    talk: 'تحدّث', journal: 'دفتر المعرفة', map: 'خريطة العالم', mapSub: 'اكتشف المزيد من قصص القرآن', newsKicker: 'جديد في الرحلة', newsOk: 'رائع!', newsUpdate: 'حدِّث اللعبة', newsLater: 'لاحقًا', unlocked: 'فتحتَ كنزًا من المعرفة!', unlockedAlt: 'Knowledge Unlocked', lesson: 'ماذا نتعلّم؟', here: 'أنت هنا',
    points: 'نقطة معرفة', continue: 'متابعة', nextStory: 'قصة جديدة متاحة', discovered: 'مكان جديد', explore: 'استكشف العالم',
    exploreSub: 'قصص جديدة قريبًا إن شاء الله', soon: 'قريبًا', empty: 'لم تفتح أي قصة بعد. تجوّل وتحدّث مع أهل القرية!',
    listenAgain: 'استمع مرة أخرى', lang: 'اللغة', reciter: 'القارئ', voice: 'صوت الشخصيات', meaning: 'إظهار المعنى تحت الآية', auto: 'الحوار يتقدّم تلقائيًا',
    volume: 'صوت الطبيعة', music: 'نغمة هادئة (بدون موسيقى افتراضيًا)', reset: 'مسح التقدّم', resetQ: 'هل تريد مسح كل التقدّم؟',
    controls: 'امشِ بالأسهم أو WASD · F يمشي بك إلى القصة · اسحب لتدير الكاميرا · اضغط على الأرض لتمشي إليها · العجلة أو + / − أو إصبعان للتقريب والارتفاع', zoomIn: 'تقريب', zoomOut: 'ابتعاد (منظر من أعلى)', centerMe: 'مكاني', mapZoom: 'اسحب لتحريك الخريطة · العجلة أو إصبعان للتكبير', loading: 'جارٍ تحميل الآيات من Quran.com…',
    offline: 'تعذّر الاتصال بموقع Quran.com. تأكّد من الاتصال بالإنترنت ثم أعد المحاولة.', noAudio: 'لا يتوفّر تسجيل لهذا القارئ لهذه الآيات. جرّب قارئًا آخر من الإعدادات.',
    audioErr: 'تعذّر تشغيل التلاوة.', tapToPlay: 'اضغط «إعادة المحاولة» لتشغيل التلاوة.', retry: 'إعادة المحاولة', skip: 'تخطٍّ', reciting: 'القارئ',
    verse: 'الآية', of: 'من', tafsir: 'التفسير الميسّر', translation: 'Saheeh International', sources: 'المصادر', building: 'نبني العالم…', you: 'أنت',
    voiceUnavailable: 'الصوت مش شغّال دلوقتي، تقدر تكمّل القصة بالقراءة.', quality: 'جودة الرسوم', qLite: 'خفيف جدًا · Lite',
    changingLang: 'بنغيّر اللغة… لحظة واحدة', langStoryHint: 'يمكن تغيير اللغة بعد انتهاء القصة', changingQuality: 'بنغيّر جودة الرسوم… لحظة واحدة', qualityStoryHint: 'يمكن تغيير جودة الرسوم بعد انتهاء القصة',
    guardToast: 'الجودة دي تقيلة على جهازك، رجّعناها لـ {level}.',
    install: 'ثبّت اللعبة', appStoreTitle: '«رحلة مع القرآن» بقت على الآيفون والآيباد!', appStoreText: 'نزّل التطبيق من App Store: أسرع، وتفتحه بلمسة.', appStoreGo: 'حمّلها من App Store', installTitle: 'ثبّت «رحلة مع القرآن» على جهازك', installText: 'تفتحها بلمسة من الشاشة الرئيسية، وتلعبها من غير إنترنت.', installNow: 'ثبّت الآن', installed: 'اللعبة متثبّتة على جهازك ✓', installRow: 'تثبيت اللعبة', iosHint: 'لتثبيت اللعبة: اضغط زر المشاركة ⬆︎ في Safari ثم «إضافة إلى الشاشة الرئيسية».', updateReady: 'تحديث جديد متاح — اضغط للتحديث', offlineReady: 'اللعبة جاهزة للّعب بدون إنترنت',
    dlAll: 'تنزيل كل القصص للّعب بدون إنترنت', dlBusy: 'جارٍ التنزيل…', dlDone: 'تم! كل القصص تعمل الآن بدون إنترنت', dlSome: 'تعذّر تنزيل بعض الملفات — حاول مرة أخرى وأنت متصل', dlNeedNet: 'تحتاج اتصالًا بالإنترنت للتنزيل', dlHintApp: 'الآيات والتلاوات لكل القصص (حوالي 15 ميجابايت)، وتتجدّد كل ٧ أيام. الأصوات والصور موجودة في التطبيق', dlHint: 'أصوات القصص بلغتك وصورها والآيات والتلاوات (حوالي 50 ميجابايت). الآيات والتلاوات تتجدّد كل ٧ أيام',
    offlineVerse: 'هذه الآيات تحتاج اتصالًا بالإنترنت أول مرة. سنكمل القصة الآن، ويمكنك الاستماع إليها لاحقًا من دفتر المعرفة.', close: 'إغلاق', partOf: 'جزء من الآية', simple: 'شرح مبسّط', showPath: 'إظهار الطريق إلى القصة التالية', combo: 'رائع!',
    walk: 'امشِ إلى القصة', stories: 'القصص', storiesSub: 'اختر قصة مفتوحة لتذهب إليها — والمقفولة تُفتح حين تُنهي ما قبلها', stDone: 'أنهيتها', stOpen: 'متاحة', stLocked: 'لم تُفتح بعد', stCurrent: 'وجهتك الآن', headingTo: 'وجهتك', surah: 'سورة', meters: 'م', mapPick: 'اضغط على علامة قصة لتذهب إليها', walkStuck: 'تعذّر إكمال الطريق — امشِ قليلًا ثم جرّب مرة أخرى', controlsTouch: 'استخدم العصا تحت لتمشي · اسحب في أي مكان لتلفّ الكاميرا · 👣 يمشي بك إلى القصة',
    heroTitle: 'اختر بطل رحلتك', heroHint: 'العب بولد أو ببنت، ويمكنك تغييره لاحقًا من الإعدادات.', boy: 'ولد', girl: 'بنت', hero: 'بطل الرحلة',
    diffTitle: 'اختر مستوى الرحلة', diffHint: 'لكل قصة عملات ذهبية على الطريق إليها. يجمع طفلك نسبة منها لتُفتح القصة — اختاروا ما يناسب عمره، ويمكن تغييره لاحقًا من الإعدادات.',
    easy: 'سهل', medium: 'متوسط', hard: 'صعب', easySub: 'اجمع ٢٠٪ من عملات كل قصة', mediumSub: 'اجمع ٥٠٪ من عملات كل قصة', hardSub: 'اجمع ٩٠٪ من عملات كل قصة', back: 'رجوع',
    difficulty: 'مستوى الصعوبة', diffNote: 'يُطبَّق على القصص التي لم تُفتح بعد', gateObj: 'اجمع العملات', gatePrep: 'نجهّز العملات على الطريق…', gateOpen: 'فتحت القصة! 🎉',
    gateLine: n => `اجمع ${n === 1 ? 'عملة واحدة أخرى' : n === 2 ? 'عملتين أخريين' : n <= 10 ? `${arDigits(n)} عملات أخرى` : `${arDigits(n)} عملة أخرى`} على الطريق لتفتح القصة!`,
    stGated: 'اجمع العملات', stChain: 'بعد القصة السابقة', catEmpty: 'قصص هذا القسم قريبًا إن شاء الله', coinsWord: 'عملة',
    stickRow: 'مكان عصا الحركة', stickLeft: 'الشمال', stickRight: 'اليمين', rateRow: 'قيّم اللعبة', rateGo: 'قيّم', supRow: 'ادعم اللعبة', supOpen: 'للأهل', supGate: 'سؤال للأهل', supPick: 'اختر المبلغ',
    supText: 'دفعة اختيارية لمرة واحدة تساعدنا على تطوير اللعبة. كل القصص متاحة بدونها.',
    supPay: 'ادعم بـ {price}', supThanks: 'شكرًا لدعمكم!',
    supPending: 'الدفع قيد الانتظار، وسيكتمل من المتجر.', supError: 'لم يتم الدفع. حاول مرة أخرى.',
  },
  en: {
    title: 'Quran Journey', alt: 'رحلة مع القرآن', tagline: 'Explore · Listen · Learn · Grow', tagline2: 'استكشف · استمع · تعلّم · انمُ', cont: 'Continue', newGame: 'New Journey', settings: 'Settings',
    talk: 'Talk', journal: 'Knowledge Book', map: 'Explore the World', mapSub: 'Discover more Quranic stories', newsKicker: 'New in the journey', newsOk: 'Great!', newsUpdate: 'Update the game', newsLater: 'Later', unlocked: 'Knowledge Unlocked!', unlockedAlt: 'فتحتَ كنزًا من المعرفة', lesson: 'What do we learn?', here: 'You are here',
    points: 'Knowledge Points', continue: 'Continue', nextStory: 'Next story available', discovered: 'Discovered', explore: 'Explore the world',
    exploreSub: 'More stories coming soon, in sha Allah', soon: 'Coming soon', empty: 'No stories unlocked yet. Walk around and talk to the villagers!',
    listenAgain: 'Listen again', lang: 'Language', reciter: 'Reciter', voice: 'Character voices', meaning: 'Show meaning under the verse', auto: 'Auto-advance dialogue',
    volume: 'Nature sounds', music: 'Soft pad (off by default)', reset: 'Reset progress', resetQ: 'Erase all progress?',
    controls: 'Walk with WASD / arrows · F walks you to the story · drag to look · tap the ground to walk there · wheel, + / − or pinch to zoom out and fly up', zoomIn: 'Zoom in', zoomOut: 'Zoom out (bird\'s-eye)', centerMe: 'Center on me', mapZoom: 'Drag to move the map · wheel or pinch to zoom', loading: 'Loading verses from Quran.com…',
    offline: 'Could not reach Quran.com. Check your internet connection and try again.', noAudio: 'This reciter has no recording for these verses. Try another reciter in Settings.',
    audioErr: 'The recitation could not be played.', tapToPlay: 'Press “Try again” to start the recitation.', retry: 'Try again', skip: 'Skip', reciting: 'Reciting',
    verse: 'Verse', of: 'of', tafsir: 'Tafsir al-Muyassar', translation: 'Saheeh International', sources: 'Sources', building: 'Building the world…', you: 'You',
    voiceUnavailable: "Voices aren't playing right now — you can keep reading the story.", quality: 'Graphics quality', qLite: 'Lite · خفيف جدًا',
    changingLang: 'Changing the language… one moment', langStoryHint: 'Finish the story first to change the language', changingQuality: 'Changing the graphics… one moment', qualityStoryHint: 'Finish the story first to change graphics quality',
    guardToast: 'That quality is too heavy for this device — switched back to {level}.',
    install: 'Install the game', appStoreTitle: 'Quran Journey is now on iPhone and iPad!', appStoreText: 'Get the app from the App Store: faster, and one tap to open.', appStoreGo: 'Download on the App Store', installTitle: 'Install Quran Journey on your device', installText: 'Open it with one tap from your home screen and play without internet.', installNow: 'Install now', installed: 'The game is installed on this device ✓', installRow: 'Install the game', iosHint: 'To install: tap the Share button ⬆︎ in Safari, then “Add to Home Screen”.', updateReady: 'A new version is ready — tap to update', offlineReady: 'The game is ready to play offline',
    dlAll: 'Download all stories for offline play', dlBusy: 'Downloading…', dlDone: 'Done! Every story now works offline', dlSome: 'Some files could not be downloaded — try again while online', dlNeedNet: 'You need the internet to download', dlHintApp: 'Verses and recitations for every story (about 15 MB), renewed every 7 days. Voices and pictures are already in the app', dlHint: 'Voices in your language, pictures, verses and recitations (about 45 MB). Verses and recitations renew every 7 days',
    offlineVerse: 'These verses need the internet the first time. The story continues now — you can listen to them later from the Journal.', close: 'Close', partOf: 'Part of verse', simple: 'Simple explanation', showPath: 'Show the path to the next story', combo: 'Great!',
    walk: 'Walk to the story', stories: 'Stories', storiesSub: 'Choose an open story to go to — locked ones open when you finish the stories before them', stDone: 'Done', stOpen: 'Open', stLocked: 'Not yet', stCurrent: 'Heading here', headingTo: 'Heading to', surah: 'Surah', meters: 'm', mapPick: 'Tap a story marker to go there', walkStuck: 'Couldn’t finish the walk — move a little and try again', controlsTouch: 'Use the stick at the bottom to walk · drag anywhere to turn the camera · 👣 walks you to the story',
    heroTitle: 'Choose your explorer', heroHint: 'Play as a boy or a girl. You can change it later in Settings.', boy: 'Boy', girl: 'Girl', hero: 'Explorer',
    diffTitle: 'Choose the journey level', diffHint: 'Every story has gold coins on the way to it. Your child collects a share of them to open the story — pick what suits their age (you can change it later in Settings).',
    easy: 'Easy', medium: 'Medium', hard: 'Hard', easySub: 'Collect 20% of each story’s coins', mediumSub: 'Collect 50% of each story’s coins', hardSub: 'Collect 90% of each story’s coins', back: 'Back',
    difficulty: 'Difficulty', diffNote: 'Applies to the stories that are not open yet', gateObj: 'Collect coins', gatePrep: 'Laying out the coins on the way…', gateOpen: 'Story unlocked! 🎉',
    gateLine: n => `Collect ${n} more coin${n === 1 ? '' : 's'} on the way to open the story!`,
    stGated: 'Collect coins', stChain: 'After the previous story', catEmpty: 'Stories for this section are coming soon, in sha Allah', coinsWord: 'coins',
    stickRow: 'Joystick side', stickLeft: 'Left', stickRight: 'Right', rateRow: 'Rate the game', rateGo: 'Rate', supRow: 'Support the game', supOpen: 'For parents', supGate: 'A question for parents', supPick: 'Choose an amount',
    supText: 'An optional one-time payment that helps us improve the game. Every story is available without it.',
    supPay: 'Support with {price}', supThanks: 'Thank you for your support!',
    supPending: 'The payment is pending. The store will complete it.', supError: 'The payment did not go through. Please try again.',
  },
  ru: {
    title: 'Путешествие с Кораном', alt: 'رحلة مع القرآن', tagline: 'Исследуй · Слушай · Учись · Расти', tagline2: 'استكشف · استمع · تعلّم · انمُ', cont: 'Продолжить путешествие', newGame: 'Новое путешествие', settings: 'Настройки',
    talk: 'Поговорить', journal: 'Книга знаний', map: 'Карта мира', mapSub: 'Открой новые истории из Корана', newsKicker: 'Новое в путешествии', newsOk: 'Отлично!', newsUpdate: 'Обновить игру', newsLater: 'Позже', unlocked: 'Ты открыл сокровище знаний!', unlockedAlt: 'فتحتَ كنزًا من المعرفة', lesson: 'Чему мы учимся?', here: 'Ты здесь',
    points: 'Очки знаний', continue: 'Дальше', nextStory: 'Доступна новая история', discovered: 'Новое место', explore: 'Исследуй мир',
    exploreSub: 'Скоро новые истории, ин ша Аллах', soon: 'Скоро', empty: 'Ты ещё не открыл ни одной истории. Погуляй и поговори с жителями деревни!',
    listenAgain: 'Послушать ещё раз', lang: 'Язык', reciter: 'Чтец', voice: 'Голоса персонажей', meaning: 'Показывать смысл под аятом', auto: 'Диалог идёт автоматически',
    volume: 'Звуки природы', music: 'Спокойный фон (по умолчанию выключен)', reset: 'Сбросить прогресс', resetQ: 'Стереть весь прогресс?',
    controls: 'Иди стрелками или WASD · F ведёт тебя к истории · тяни, чтобы поворачивать камеру · нажми на землю, чтобы пойти туда · колёсико, + / − или два пальца — приблизить или подняться выше', zoomIn: 'Приблизить', zoomOut: 'Отдалить (вид сверху)', centerMe: 'Где я?', mapZoom: 'Тяни, чтобы двигать карту · колёсико или два пальца — масштаб', loading: 'Загружаем аяты с Quran.com…',
    offline: 'Не удалось связаться с Quran.com. Проверь подключение к интернету и попробуй ещё раз.', noAudio: 'У этого чтеца нет записи этих аятов. Выбери другого чтеца в настройках.',
    audioErr: 'Не удалось включить чтение Корана.', tapToPlay: 'Нажми «Попробовать ещё раз», чтобы включить чтение.', retry: 'Попробовать ещё раз', skip: 'Пропустить', reciting: 'Читает',
    verse: 'Аят', of: 'из', tafsir: 'Тафсир «аль-Муяссар»', translation: 'Перевод смыслов', sources: 'Источники', building: 'Строим мир…', you: 'Ты',
    voiceUnavailable: 'Озвучка сейчас не работает — можно читать историю дальше.', quality: 'Качество графики', qLite: 'Облегчённое · Lite',
    changingLang: 'Меняем язык… секунду', langStoryHint: 'Изменить язык можно после окончания истории', changingQuality: 'Меняем качество графики… секунду', qualityStoryHint: 'Изменить качество графики можно после окончания истории',
    guardToast: 'Это качество слишком тяжёлое для устройства — вернули {level}.',
    install: 'Установить игру', appStoreTitle: '«Путешествие с Кораном» теперь на iPhone и iPad!', appStoreText: 'Скачай приложение в App Store: быстрее и открывается одним касанием.', appStoreGo: 'Скачать в App Store', installTitle: 'Установи «Путешествие с Кораном» на своё устройство', installText: 'Открывай её одним касанием с главного экрана и играй без интернета.', installNow: 'Установить сейчас', installed: 'Игра установлена на это устройство ✓', installRow: 'Установить игру', iosHint: 'Чтобы установить: нажми кнопку «Поделиться» ⬆︎ в Safari, затем «На экран „Домой“».', updateReady: 'Доступна новая версия — нажми, чтобы обновить', offlineReady: 'Игра готова к игре без интернета',
    dlAll: 'Скачать все истории для игры без интернета', dlBusy: 'Скачиваем…', dlDone: 'Готово! Все истории теперь работают без интернета', dlSome: 'Некоторые файлы не скачались — попробуй ещё раз, когда будет интернет', dlNeedNet: 'Для скачивания нужен интернет', dlHintApp: 'Аяты и чтение Корана для всех историй (около 15 МБ), обновляются каждые 7 дней. Голоса и картинки уже в приложении', dlHint: 'Голоса на твоём языке, картинки, аяты и чтение Корана (около 45 МБ). Аяты и чтение обновляются каждые 7 дней',
    offlineVerse: 'В первый раз для этих аятов нужен интернет. История продолжается, а послушать их можно позже в Книге знаний.', close: 'Закрыть', partOf: 'Часть аята', simple: 'Простое объяснение', showPath: 'Показать дорогу к следующей истории', combo: 'Здорово!',
    walk: 'Идти к истории', stories: 'Истории', storiesSub: 'Выбери открытую историю — закрытые откроются, когда пройдёшь истории перед ними', stDone: 'Пройдена', stOpen: 'Открыта', stLocked: 'Пока закрыта', stCurrent: 'Идём сюда', headingTo: 'Идём к', surah: 'Сура', meters: 'м', mapPick: 'Нажми на значок истории, чтобы пойти туда', walkStuck: 'Не получилось дойти — отойди немного и попробуй ещё раз', controlsTouch: 'Двигай джойстик внизу, чтобы идти · тяни в любом месте, чтобы повернуть камеру · 👣 ведёт тебя к истории',
    heroTitle: 'Выбери героя', heroHint: 'Играй мальчиком или девочкой. Это можно изменить позже в настройках.', boy: 'Мальчик', girl: 'Девочка', hero: 'Герой',
    diffTitle: 'Выбери уровень путешествия', diffHint: 'На пути к каждой истории лежат золотые монеты. Чтобы открыть историю, ребёнок собирает часть из них — выберите уровень по возрасту (потом его можно изменить в настройках).',
    easy: 'Лёгкий', medium: 'Средний', hard: 'Сложный', easySub: 'Собери 20% монет каждой истории', mediumSub: 'Собери 50% монет каждой истории', hardSub: 'Собери 90% монет каждой истории', back: 'Назад',
    difficulty: 'Уровень сложности', diffNote: 'Действует для историй, которые ещё не открыты', gateObj: 'Собери монеты', gatePrep: 'Раскладываем монеты на пути…', gateOpen: 'История открыта! 🎉',
    gateLine: n => `Собери ещё ${n} ${n % 10 === 1 && n % 100 !== 11 ? 'монету' : n % 10 >= 2 && n % 10 <= 4 && (n % 100 < 12 || n % 100 > 14) ? 'монеты' : 'монет'} на пути, чтобы открыть историю!`,
    stGated: 'Собери монеты', stChain: 'После предыдущей истории', catEmpty: 'Истории этого раздела скоро появятся, ин ша Аллах', coinsWord: 'монет',
    stickRow: 'Сторона джойстика', stickLeft: 'Слева', stickRight: 'Справа', rateRow: 'Оценить игру', rateGo: 'Оценить', supRow: 'Поддержать игру', supOpen: 'Для родителей', supGate: 'Вопрос для родителей', supPick: 'Выберите сумму',
    supText: 'Необязательный разовый платёж, который помогает развивать игру. Все истории доступны и без него.',
    supPay: 'Поддержать: {price}', supThanks: 'Спасибо за поддержку!',
    supPending: 'Платёж ожидает завершения в магазине приложений.', supError: 'Платёж не прошёл. Попробуйте ещё раз.',
  },
  de: {
    title: 'Reise mit dem Koran', alt: 'رحلة مع القرآن', tagline: 'Entdecken · Zuhören · Lernen · Wachsen', tagline2: 'استكشف · استمع · تعلّم · انمُ', cont: 'Reise fortsetzen', newGame: 'Neue Reise', settings: 'Einstellungen',
    talk: 'Sprechen', journal: 'Wissensbuch', map: 'Weltkarte', mapSub: 'Entdecke weitere Geschichten aus dem Koran', newsKicker: 'Neu auf der Reise', newsOk: 'Super!', newsUpdate: 'Spiel aktualisieren', newsLater: 'Später', unlocked: 'Du hast einen Wissensschatz entdeckt!', unlockedAlt: 'فتحتَ كنزًا من المعرفة', lesson: 'Was lernen wir daraus?', here: 'Du bist hier',
    points: 'Wissenspunkte', continue: 'Weiter', nextStory: 'Neue Geschichte verfügbar', discovered: 'Neuer Ort', explore: 'Entdecke die Welt',
    exploreSub: 'Bald gibt es neue Geschichten, in scha Allah', soon: 'Bald', empty: 'Du hast noch keine Geschichte freigeschaltet. Geh herum und sprich mit den Leuten im Dorf!',
    listenAgain: 'Noch einmal anhören', lang: 'Sprache', reciter: 'Rezitator', voice: 'Stimmen der Figuren', meaning: 'Bedeutung unter dem Vers zeigen', auto: 'Dialog läuft automatisch weiter',
    volume: 'Naturgeräusche', music: 'Sanfter Klangteppich (standardmäßig aus)', reset: 'Fortschritt löschen', resetQ: 'Den ganzen Fortschritt löschen?',
    controls: 'Laufen mit WASD oder Pfeiltasten · F bringt dich zur Geschichte · ziehen, um dich umzusehen · tippe auf den Boden, um dorthin zu gehen · Mausrad, + / − oder zwei Finger zum Heraus- und Hineinzoomen', zoomIn: 'Näher heran', zoomOut: 'Weiter weg (Vogelperspektive)', centerMe: 'Wo bin ich?', mapZoom: 'Ziehen, um die Karte zu bewegen · Mausrad oder zwei Finger zum Zoomen', loading: 'Verse werden von Quran.com geladen…',
    offline: 'Quran.com ist nicht erreichbar. Prüfe deine Internetverbindung und versuche es noch einmal.', noAudio: 'Von diesem Rezitator gibt es keine Aufnahme dieser Verse. Wähle in den Einstellungen einen anderen.',
    audioErr: 'Die Rezitation konnte nicht abgespielt werden.', tapToPlay: 'Tippe auf „Noch einmal versuchen“, um die Rezitation zu starten.', retry: 'Noch einmal versuchen', skip: 'Überspringen', reciting: 'Es rezitiert',
    verse: 'Vers', of: 'von', tafsir: 'Tafsir al-Muyassar', translation: 'Bedeutung (Bubenheim & Elyas)', sources: 'Quellen', building: 'Die Welt wird aufgebaut…', you: 'Du',
    voiceUnavailable: 'Die Stimmen spielen gerade nicht – du kannst die Geschichte weiterlesen.', quality: 'Grafikqualität', qLite: 'Sehr leicht · Lite',
    changingLang: 'Sprache wird umgestellt … einen Moment', langStoryHint: 'Die Sprache kann nach der Geschichte geändert werden', changingQuality: 'Grafik wird umgestellt … einen Moment', qualityStoryHint: 'Grafikqualität kann nach der Geschichte geändert werden',
    guardToast: 'Diese Qualität ist zu schwer für dieses Gerät – zurück auf {level}.',
    install: 'Spiel installieren', appStoreTitle: '„Reise mit dem Koran“ gibt es jetzt für iPhone und iPad!', appStoreText: 'Hol dir die App im App Store: schneller und mit einem Tipp geöffnet.', appStoreGo: 'Im App Store laden', installTitle: 'Installiere „Reise mit dem Koran“ auf deinem Gerät', installText: 'Öffne es mit einem Tipp vom Startbildschirm und spiele ohne Internet.', installNow: 'Jetzt installieren', installed: 'Das Spiel ist auf diesem Gerät installiert ✓', installRow: 'Spiel installieren', iosHint: 'Zum Installieren: Tippe in Safari auf „Teilen“ ⬆︎ und dann auf „Zum Home-Bildschirm“.', updateReady: 'Eine neue Version ist da — tippe zum Aktualisieren', offlineReady: 'Das Spiel funktioniert jetzt auch ohne Internet',
    dlAll: 'Alle Geschichten für das Spielen ohne Internet herunterladen', dlBusy: 'Wird heruntergeladen…', dlDone: 'Fertig! Alle Geschichten funktionieren jetzt ohne Internet', dlSome: 'Einige Dateien konnten nicht geladen werden — versuche es mit Internet noch einmal', dlNeedNet: 'Zum Herunterladen brauchst du Internet', dlHintApp: 'Verse und Rezitationen für alle Geschichten (etwa 15 MB), alle 7 Tage erneuert. Stimmen und Bilder sind schon in der App', dlHint: 'Stimmen in deiner Sprache, Bilder, Verse und Rezitationen (etwa 55 MB). Verse und Rezitationen werden alle 7 Tage erneuert',
    offlineVerse: 'Diese Verse brauchen beim ersten Mal Internet. Die Geschichte geht jetzt weiter — anhören kannst du sie später im Wissensbuch.', close: 'Schließen', partOf: 'Teil des Verses', simple: 'Einfach erklärt', showPath: 'Weg zur nächsten Geschichte zeigen', combo: 'Super!',
    walk: 'Zur Geschichte gehen', stories: 'Geschichten', storiesSub: 'Wähle eine offene Geschichte — die gesperrten öffnen sich, wenn du die Geschichten davor beendet hast', stDone: 'Geschafft', stOpen: 'Offen', stLocked: 'Noch gesperrt', stCurrent: 'Dein Ziel', headingTo: 'Unterwegs zu', surah: 'Sure', meters: 'm', mapPick: 'Tippe auf das Zeichen einer Geschichte, um dorthin zu gehen', walkStuck: 'Der Weg konnte nicht beendet werden — geh ein Stück und versuche es noch einmal', controlsTouch: 'Mit dem Joystick unten läufst du · ziehe irgendwo, um die Kamera zu drehen · 👣 bringt dich zur Geschichte',
    heroTitle: 'Wähle deinen Helden', heroHint: 'Spiele als Junge oder als Mädchen. Du kannst es später in den Einstellungen ändern.', boy: 'Junge', girl: 'Mädchen', hero: 'Held',
    diffTitle: 'Wähle die Stufe der Reise', diffHint: 'Auf dem Weg zu jeder Geschichte liegen Goldmünzen. Ihr Kind sammelt einen Teil davon, um die Geschichte zu öffnen — wählen Sie, was zu seinem Alter passt (später in den Einstellungen änderbar).',
    easy: 'Leicht', medium: 'Mittel', hard: 'Schwer', easySub: 'Sammle 20 % der Münzen jeder Geschichte', mediumSub: 'Sammle 50 % der Münzen jeder Geschichte', hardSub: 'Sammle 90 % der Münzen jeder Geschichte', back: 'Zurück',
    difficulty: 'Schwierigkeit', diffNote: 'Gilt für die Geschichten, die noch nicht offen sind', gateObj: 'Sammle Münzen', gatePrep: 'Die Münzen werden auf den Weg gelegt…', gateOpen: 'Geschichte freigeschaltet! 🎉',
    gateLine: n => `Sammle noch ${n === 1 ? 'eine Münze' : `${n} Münzen`} auf dem Weg, um die Geschichte zu öffnen!`,
    stGated: 'Sammle Münzen', stChain: 'Nach der vorigen Geschichte', catEmpty: 'Die Geschichten dieses Bereichs kommen bald, in scha Allah', coinsWord: 'Münzen',
    stickRow: 'Joystick-Seite', stickLeft: 'Links', stickRight: 'Rechts', rateRow: 'Das Spiel bewerten', rateGo: 'Bewerten', supRow: 'Das Spiel unterstützen', supOpen: 'Für Eltern', supGate: 'Eine Frage für Eltern', supPick: 'Wählt einen Betrag',
    supText: 'Eine freiwillige einmalige Zahlung, die uns hilft, das Spiel zu verbessern. Alle Geschichten gibt es auch ohne sie.',
    supPay: 'Mit {price} unterstützen', supThanks: 'Danke für eure Unterstützung!',
    supPending: 'Die Zahlung steht noch aus. Der App-Store schließt sie ab.', supError: 'Die Zahlung hat nicht geklappt. Bitte versuche es erneut.',
  },
  fr: {
    title: 'Voyage avec le Coran', alt: 'رحلة مع القرآن', tagline: 'Explore · Écoute · Apprends · Grandis', tagline2: 'استكشف · استمع · تعلّم · انمُ', cont: 'Continuer le voyage', newGame: 'Nouveau voyage', settings: 'Réglages',
    talk: 'Parler', journal: 'Livre du savoir', map: 'Carte du monde', mapSub: 'Découvre d’autres histoires du Coran', newsKicker: 'Nouveau dans le voyage', newsOk: 'Génial !', newsUpdate: 'Mettre à jour le jeu', newsLater: 'Plus tard', unlocked: 'Tu as trouvé un trésor de savoir !', unlockedAlt: 'فتحتَ كنزًا من المعرفة', lesson: 'Qu’apprenons-nous ?', here: 'Tu es ici',
    points: 'Points de savoir', continue: 'Continuer', nextStory: 'Nouvelle histoire disponible', discovered: 'Nouveau lieu', explore: 'Explore le monde',
    exploreSub: 'De nouvelles histoires bientôt, in cha Allah', soon: 'Bientôt', empty: 'Tu n’as encore ouvert aucune histoire. Promène-toi et parle aux gens du village !',
    listenAgain: 'Écouter encore', lang: 'Langue', reciter: 'Récitateur', voice: 'Voix des personnages', meaning: 'Afficher le sens sous le verset', auto: 'Le dialogue avance tout seul',
    volume: 'Sons de la nature', music: 'Fond sonore doux (désactivé par défaut)', reset: 'Effacer la progression', resetQ: 'Effacer toute la progression ?',
    controls: 'Marche avec WASD ou les flèches · F t’emmène à l’histoire · fais glisser pour regarder · touche le sol pour y aller · molette, + / − ou deux doigts pour zoomer et prendre de la hauteur', zoomIn: 'Zoomer', zoomOut: 'Dézoomer (vue d’en haut)', centerMe: 'Où suis-je ?', mapZoom: 'Fais glisser pour déplacer la carte · molette ou deux doigts pour zoomer', loading: 'Chargement des versets depuis Quran.com…',
    offline: 'Impossible de joindre Quran.com. Vérifie ta connexion Internet et réessaie.', noAudio: 'Ce récitateur n’a pas d’enregistrement de ces versets. Choisis-en un autre dans les réglages.',
    audioErr: 'La récitation n’a pas pu être lue.', tapToPlay: 'Appuie sur « Réessayer » pour lancer la récitation.', retry: 'Réessayer', skip: 'Passer', reciting: 'Récite',
    verse: 'Verset', of: 'sur', tafsir: 'Tafsir al-Muyassar', translation: 'Sens (Hamidullah)', sources: 'Sources', building: 'Construction du monde…', you: 'Toi',
    voiceUnavailable: 'Les voix ne fonctionnent pas pour le moment — tu peux continuer à lire l’histoire.', quality: 'Qualité graphique', qLite: 'Très léger · Lite',
    changingLang: 'On change la langue… un instant', langStoryHint: 'Termine l’histoire avant de changer la langue', changingQuality: 'On change les graphismes… un instant', qualityStoryHint: 'Termine l’histoire avant de changer la qualité graphique',
    guardToast: 'Cette qualité est trop lourde pour cet appareil — retour à {level}.',
    install: 'Installer le jeu', appStoreTitle: '« Voyage avec le Coran » est maintenant sur iPhone et iPad !', appStoreText: 'Télécharge l’app sur l’App Store : plus rapide, et elle s’ouvre d’un geste.', appStoreGo: 'Télécharger sur l’App Store', installTitle: 'Installe « Voyage avec le Coran » sur ton appareil', installText: 'Ouvre-le d’un geste depuis l’écran d’accueil et joue sans Internet.', installNow: 'Installer maintenant', installed: 'Le jeu est installé sur cet appareil ✓', installRow: 'Installer le jeu', iosHint: 'Pour installer : touche le bouton Partager ⬆︎ dans Safari, puis « Sur l’écran d’accueil ».', updateReady: 'Une nouvelle version est prête — touche pour mettre à jour', offlineReady: 'Le jeu fonctionne maintenant sans Internet',
    dlAll: 'Télécharger toutes les histoires pour jouer sans Internet', dlBusy: 'Téléchargement…', dlDone: 'C’est fait ! Toutes les histoires fonctionnent sans Internet', dlSome: 'Certains fichiers n’ont pas pu être téléchargés — réessaie avec Internet', dlNeedNet: 'Il faut Internet pour télécharger', dlHintApp: 'Versets et récitations de toutes les histoires (environ 15 Mo), renouvelés tous les 7 jours. Les voix et les images sont déjà dans l’app', dlHint: 'Les voix dans ta langue, les images, les versets et les récitations (environ 70 Mo). Versets et récitations se renouvellent tous les 7 jours',
    offlineVerse: 'Ces versets ont besoin d’Internet la première fois. L’histoire continue maintenant — tu pourras les écouter plus tard dans le Livre du savoir.', close: 'Fermer', partOf: 'Partie du verset', simple: 'Explication simple', showPath: 'Montrer le chemin vers la prochaine histoire', combo: 'Bravo !',
    walk: 'Aller à l’histoire', stories: 'Histoires', storiesSub: 'Choisis une histoire ouverte — les autres s’ouvrent quand tu as fini celles d’avant', stDone: 'Terminée', stOpen: 'Ouverte', stLocked: 'Pas encore', stCurrent: 'Ta destination', headingTo: 'En route vers', surah: 'Sourate', meters: 'm', mapPick: 'Touche le signe d’une histoire pour y aller', walkStuck: 'Impossible de finir le chemin — bouge un peu et réessaie', controlsTouch: 'Utilise le joystick en bas pour marcher · fais glisser n’importe où pour tourner la caméra · 👣 t’emmène à l’histoire',
    heroTitle: 'Choisis ton héros', heroHint: 'Joue en garçon ou en fille. Tu pourras changer plus tard dans les réglages.', boy: 'Garçon', girl: 'Fille', hero: 'Héros',
    diffTitle: 'Choisis le niveau du voyage', diffHint: 'Sur le chemin de chaque histoire, il y a des pièces d’or. Votre enfant en ramasse une partie pour ouvrir l’histoire — choisissez selon son âge (modifiable plus tard dans les réglages).',
    easy: 'Facile', medium: 'Moyen', hard: 'Difficile', easySub: 'Ramasse 20 % des pièces de chaque histoire', mediumSub: 'Ramasse 50 % des pièces de chaque histoire', hardSub: 'Ramasse 90 % des pièces de chaque histoire', back: 'Retour',
    difficulty: 'Difficulté', diffNote: 'S’applique aux histoires pas encore ouvertes', gateObj: 'Ramasse des pièces', gatePrep: 'On pose les pièces sur le chemin…', gateOpen: 'Histoire ouverte ! 🎉',
    gateLine: n => `Ramasse encore ${n === 1 ? 'une pièce' : `${n} pièces`} sur le chemin pour ouvrir l’histoire !`,
    stGated: 'Ramasse des pièces', stChain: 'Après l’histoire précédente', catEmpty: 'Les histoires de cette partie arrivent bientôt, in cha Allah', coinsWord: 'pièces',
    stickRow: 'Côté du joystick', stickLeft: 'Gauche', stickRight: 'Droite', rateRow: 'Noter le jeu', rateGo: 'Noter', supRow: 'Soutenir le jeu', supOpen: 'Pour les parents', supGate: 'Une question pour les parents', supPick: 'Choisissez un montant',
    supText: 'Un paiement unique et facultatif qui nous aide à améliorer le jeu. Toutes les histoires restent accessibles sans lui.',
    supPay: 'Soutenir : {price}', supThanks: 'Merci pour votre soutien !',
    supPending: 'Le paiement est en attente. La boutique le finalisera.', supError: 'Le paiement n’a pas abouti. Réessayez.',
  },
  uz: {
    title: 'Qur’on bilan sayohat', alt: 'رحلة مع القرآن', tagline: 'Kashf et · Tingla · O‘rgan · Ulg‘ay', tagline2: 'استكشف · استمع · تعلّم · انمُ', cont: 'Davom etish', newGame: 'Yangi sayohat', settings: 'Sozlamalar',
    talk: 'Gaplashish', journal: 'Bilim daftari', map: 'Dunyo xaritasi', mapSub: 'Qur’on qissalarini yana kashf et', newsKicker: 'Sayohatda yangilik', newsOk: 'Ajoyib!', newsUpdate: 'O‘yinni yangilash', newsLater: 'Keyinroq', unlocked: 'Bilim xazinasini ochding!', unlockedAlt: 'فتحتَ كنزًا من المعرفة', lesson: 'Nimani o‘rganamiz?', here: 'Sen shu yerdasan',
    points: 'Bilim ballari', continue: 'Davom etish', nextStory: 'Yangi qissa ochildi', discovered: 'Yangi joy', explore: 'Dunyoni kashf et',
    exploreSub: 'In sha Alloh, tez orada yangi qissalar bo‘ladi', soon: 'Tez orada', empty: 'Hali birorta qissa ochilmadi. Qishloqni aylanib, odamlar bilan gaplash!',
    listenAgain: 'Yana tinglash', lang: 'Til', reciter: 'Qori', voice: 'Qahramonlar ovozi', meaning: 'Oyat ostida ma’nosini ko‘rsatish', auto: 'Suhbat o‘zi davom etsin',
    volume: 'Tabiat tovushlari', music: 'Mayin ohang (odatda o‘chiq)', reset: 'Natijalarni o‘chirish', resetQ: 'Hamma natijalar o‘chirilsinmi?',
    controls: 'WASD yoki strelkalar bilan yur · F seni qissaga olib boradi · qarash uchun sur · borish uchun yerga bos · uzoqlashib yuqoriga ko‘tarilish uchun g‘ildirak, + / − yoki ikki barmoq', zoomIn: 'Yaqinlashtirish', zoomOut: 'Uzoqlashtirish (tepadan ko‘rinish)', centerMe: 'Men qayerdaman', mapZoom: 'Xaritani surish uchun tort · kattalashtirish uchun g‘ildirak yoki ikki barmoq', loading: 'Oyatlar Quran.com saytidan yuklanyapti…',
    offline: 'Quran.com saytiga ulanib bo‘lmadi. Internetni tekshirib, qayta urinib ko‘r.', noAudio: 'Bu qorida shu oyatlarning yozuvi yo‘q. Sozlamalardan boshqa qorini tanlab ko‘r.',
    audioErr: 'Tilovatni eshittirib bo‘lmadi.', tapToPlay: 'Tilovatni boshlash uchun «Qayta urinish»ni bos.', retry: 'Qayta urinish', skip: 'O‘tkazib yuborish', reciting: 'Qori',
    verse: 'Oyat', of: '/', tafsir: 'Tafsir al-Muyassar', translation: 'Ma’nosi (Muhammad Sodiq Muhammad Yusuf)', sources: 'Manbalar', building: 'Dunyo qurilyapti…', you: 'Sen',
    voiceUnavailable: 'Hozir ovozlar ishlamayapti — qissani o‘qib davom ettirishing mumkin.', quality: 'Grafika sifati', qLite: 'Juda yengil · Lite',
    changingLang: 'Til o‘zgartirilyapti… bir lahza', langStoryHint: 'Tilni qissa tugagandan keyin o‘zgartirish mumkin', changingQuality: 'Grafika o‘zgartirilyapti… bir lahza', qualityStoryHint: 'Grafika sifatini qissa tugagandan keyin o‘zgartirish mumkin',
    guardToast: 'Bu sifat qurilmang uchun og‘irlik qildi — {level} darajasiga qaytarildi.',
    install: 'O‘yinni o‘rnatish', appStoreTitle: '«Qur’on bilan sayohat» endi iPhone va iPadda!', appStoreText: 'Ilovani App Store’dan yuklab ol: tezroq ishlaydi va bir bosishda ochiladi.', appStoreGo: 'App Store’dan yuklab olish', installTitle: '«Qur’on bilan sayohat»ni qurilmangga o‘rnat', installText: 'Uni bosh ekrandan bir bosishda ochasan va internetsiz o‘ynaysan.', installNow: 'Hozir o‘rnatish', installed: 'O‘yin qurilmangga o‘rnatilgan ✓', installRow: 'O‘yinni o‘rnatish', iosHint: 'O‘rnatish uchun: Safari’da Ulashish ⬆︎ tugmasini, keyin «Bosh ekranga qo‘shish»ni bos.', updateReady: 'Yangi talqin tayyor — yangilash uchun bos', offlineReady: 'O‘yin internetsiz o‘ynashga tayyor',
    dlAll: 'Internetsiz o‘ynash uchun hamma qissalarni yuklab olish', dlBusy: 'Yuklanyapti…', dlDone: 'Tayyor! Endi hamma qissalar internetsiz ishlaydi', dlSome: 'Ba’zi fayllar yuklanmadi — internet bor paytda qayta urinib ko‘r', dlNeedNet: 'Yuklab olish uchun internet kerak', dlHintApp: 'Hamma qissalarning oyat va tilovatlari (taxminan 15 MB), har 7 kunda yangilanadi. Ovoz va rasmlar ilovaning o‘zida bor', dlHint: 'Sening tilingdagi ovozlar, rasmlar, oyatlar va tilovatlar (taxminan 45 MB). Oyat va tilovatlar har 7 kunda yangilanadi',
    offlineVerse: 'Bu oyatlarga birinchi safar internet kerak. Qissa davom etadi — ularni keyinroq Bilim daftaridan tinglaysan.', close: 'Yopish', partOf: 'Oyatning bir qismi:', simple: 'Sodda tushuntirish', showPath: 'Keyingi qissaga yo‘lni ko‘rsatish', combo: 'Barakalla!',
    walk: 'Qissaga borish', stories: 'Qissalar', storiesSub: 'Borish uchun ochiq qissani tanla — qulflanganlari oldingilarini tugatsang ochiladi', stDone: 'Tugatilgan', stOpen: 'Ochiq', stLocked: 'Hali yopiq', stCurrent: 'Manziling', headingTo: 'Manzil', surah: 'Sura', meters: 'm', mapPick: 'Borish uchun qissa belgisiga bos', walkStuck: 'Yo‘lni oxirigacha bosib bo‘lmadi — biroz yurib, qayta urinib ko‘r', controlsTouch: 'Yurish uchun pastdagi dastakdan foydalan · kamerani burish uchun istalgan joyni sur · 👣 seni qissaga olib boradi',
    heroTitle: 'Sayohat qahramonini tanla', heroHint: 'O‘g‘il bola yoki qiz bola bo‘lib o‘yna. Keyin sozlamalardan o‘zgartirish mumkin.', boy: 'O‘g‘il bola', girl: 'Qiz bola', hero: 'Qahramon',
    diffTitle: 'Sayohat darajasini tanlang', diffHint: 'Har bir qissaga boradigan yo‘lda oltin tangalar bor. Qissa ochilishi uchun farzandingiz ularning bir qismini yig‘adi — yoshiga mosini tanlang (keyin sozlamalardan o‘zgartirish mumkin).',
    easy: 'Oson', medium: 'O‘rtacha', hard: 'Qiyin', easySub: 'Har qissa tangalarining 20% ini yig‘', mediumSub: 'Har qissa tangalarining 50% ini yig‘', hardSub: 'Har qissa tangalarining 90% ini yig‘', back: 'Orqaga',
    difficulty: 'Qiyinlik darajasi', diffNote: 'Hali ochilmagan qissalarga qo‘llanadi', gateObj: 'Tanga yig‘', gatePrep: 'Yo‘lga tangalar qo‘yilyapti…', gateOpen: 'Qissa ochildi! 🎉',
    gateLine: n => `Qissani ochish uchun yo‘ldan yana ${n} ta tanga yig‘!`,
    stGated: 'Tanga yig‘', stChain: 'Oldingi qissadan keyin', catEmpty: 'In sha Alloh, bu bo‘lim qissalari tez orada', coinsWord: 'tanga',
    stickRow: 'Dastak tomoni', stickLeft: 'Chap', stickRight: 'O‘ng', rateRow: 'O‘yinni baholash', rateGo: 'Baholash', supRow: 'O‘yinni qo‘llab-quvvatlash', supOpen: 'Ota-onalar uchun', supGate: 'Ota-onalar uchun savol', supPick: 'Miqdorni tanlang',
    supText: 'Ixtiyoriy bir martalik to‘lov o‘yinni yaxshilashimizga yordam beradi. Hamma qissalar usiz ham ochiq.',
    supPay: '{price} bilan qo‘llab-quvvatlash', supThanks: 'Qo‘llab-quvvatlaganingiz uchun rahmat!',
    supPending: 'To‘lov kutilmoqda. Uni do‘kon yakunlaydi.', supError: 'To‘lov amalga oshmadi. Qayta urinib ko‘ring.',
  },
};

const $ = id => document.getElementById(id);
// surah names for the verse references on the story cards (fallback: the number)
const SURAHS = {
  1: ['الفاتحة', 'Al-Fatihah'], 2: ['البقرة', 'Al-Baqarah'], 3: ['آل عمران', "Ali 'Imran"], 4: ['النساء', 'An-Nisa'],
  5: ['المائدة', "Al-Ma'idah"], 6: ['الأنعام', "Al-An'am"], 7: ['الأعراف', "Al-A'raf"], 8: ['الأنفال', 'Al-Anfal'],
  9: ['التوبة', 'At-Tawbah'], 10: ['يونس', 'Yunus'], 11: ['هود', 'Hud'], 12: ['يوسف', 'Yusuf'],
  13: ['الرعد', "Ar-Ra'd"], 14: ['إبراهيم', 'Ibrahim'], 15: ['الحجر', 'Al-Hijr'], 16: ['النحل', 'An-Nahl'],
  17: ['الإسراء', 'Al-Isra'], 18: ['الكهف', 'Al-Kahf'], 19: ['مريم', 'Maryam'], 20: ['طه', 'Ta-Ha'],
  21: ['الأنبياء', 'Al-Anbiya'], 22: ['الحج', 'Al-Hajj'], 23: ['المؤمنون', "Al-Mu'minun"], 24: ['النور', 'An-Nur'],
  25: ['الفرقان', 'Al-Furqan'], 26: ['الشعراء', "Ash-Shu'ara"], 27: ['النمل', 'An-Naml'], 28: ['القصص', 'Al-Qasas'],
  29: ['العنكبوت', "Al-'Ankabut"], 30: ['الروم', 'Ar-Rum'], 31: ['لقمان', 'Luqman'], 32: ['السجدة', 'As-Sajdah'],
  33: ['الأحزاب', 'Al-Ahzab'], 34: ['سبأ', 'Saba'], 35: ['فاطر', 'Fatir'], 36: ['يس', 'Ya-Sin'],
  37: ['الصافات', 'As-Saffat'], 38: ['ص', 'Sad'], 39: ['الزمر', 'Az-Zumar'], 40: ['غافر', 'Ghafir'],
  41: ['فصلت', 'Fussilat'], 42: ['الشورى', 'Ash-Shura'], 43: ['الزخرف', 'Az-Zukhruf'], 44: ['الدخان', 'Ad-Dukhan'],
  45: ['الجاثية', 'Al-Jathiyah'], 46: ['الأحقاف', 'Al-Ahqaf'], 47: ['محمد', 'Muhammad'], 48: ['الفتح', 'Al-Fath'],
  49: ['الحجرات', 'Al-Hujurat'], 50: ['ق', 'Qaf'], 51: ['الذاريات', 'Adh-Dhariyat'], 52: ['الطور', 'At-Tur'],
  53: ['النجم', 'An-Najm'], 54: ['القمر', 'Al-Qamar'], 55: ['الرحمن', 'Ar-Rahman'], 56: ['الواقعة', "Al-Waqi'ah"],
  57: ['الحديد', 'Al-Hadid'], 58: ['المجادلة', 'Al-Mujadilah'], 59: ['الحشر', 'Al-Hashr'], 60: ['الممتحنة', 'Al-Mumtahanah'],
  61: ['الصف', 'As-Saff'], 62: ['الجمعة', "Al-Jumu'ah"], 63: ['المنافقون', 'Al-Munafiqun'], 64: ['التغابن', 'At-Taghabun'],
  65: ['الطلاق', 'At-Talaq'], 66: ['التحريم', 'At-Tahrim'], 67: ['الملك', 'Al-Mulk'], 68: ['القلم', 'Al-Qalam'],
  69: ['الحاقة', 'Al-Haqqah'], 70: ['المعارج', "Al-Ma'arij"], 71: ['نوح', 'Nuh'], 72: ['الجن', 'Al-Jinn'],
  73: ['المزمل', 'Al-Muzzammil'], 74: ['المدثر', 'Al-Muddaththir'], 75: ['القيامة', 'Al-Qiyamah'], 76: ['الإنسان', 'Al-Insan'],
  77: ['المرسلات', 'Al-Mursalat'], 78: ['النبأ', 'An-Naba'], 79: ['النازعات', "An-Nazi'at"], 80: ['عبس', "'Abasa"],
  81: ['التكوير', 'At-Takwir'], 82: ['الانفطار', 'Al-Infitar'], 83: ['المطففين', 'Al-Mutaffifin'], 84: ['الانشقاق', 'Al-Inshiqaq'],
  85: ['البروج', 'Al-Buruj'], 86: ['الطارق', 'At-Tariq'], 87: ['الأعلى', "Al-A'la"], 88: ['الغاشية', 'Al-Ghashiyah'],
  89: ['الفجر', 'Al-Fajr'], 90: ['البلد', 'Al-Balad'], 91: ['الشمس', 'Ash-Shams'], 92: ['الليل', 'Al-Layl'],
  93: ['الضحى', 'Ad-Duha'], 94: ['الشرح', 'Ash-Sharh'], 95: ['التين', 'At-Tin'], 96: ['العلق', "Al-'Alaq"],
  97: ['القدر', 'Al-Qadr'], 98: ['البينة', 'Al-Bayyinah'], 99: ['الزلزلة', 'Az-Zalzalah'], 100: ['العاديات', "Al-'Adiyat"],
  101: ['القارعة', "Al-Qari'ah"], 102: ['التكاثر', 'At-Takathur'], 103: ['العصر', "Al-'Asr"], 104: ['الهمزة', 'Al-Humazah'],
  105: ['الفيل', 'Al-Fil'], 106: ['قريش', 'Quraysh'], 107: ['الماعون', "Al-Ma'un"], 108: ['الكوثر', 'Al-Kawthar'],
  109: ['الكافرون', 'Al-Kafirun'], 110: ['النصر', 'An-Nasr'], 111: ['المسد', 'Al-Masad'], 112: ['الإخلاص', 'Al-Ikhlas'],
  113: ['الفلق', 'Al-Falaq'], 114: ['الناس', 'An-Nas'],
};
export const arDigits = n => String(n).replace(/\d/g, d => '٠١٢٣٤٥٦٧٨٩'[d]);
// the painted illustration that stands for a story on its card: its first painted scene, else a stand-in
const THUMBS = { 'people-of-the-elephant': 'elephant', 'the-guest-and-the-lamp': 'guest_meal' };   // a painting that reads better small
const storyThumb = e => THUMBS[e.id] ?? e.steps.map(s => s.scene).find(n => PAINTED.includes(n)) ?? null;
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

export class UI {
  constructor({ mapCanvas, data, save, persist, onSettings }) {
    Object.assign(this, { mapCanvas, data, save, persist, onSettings });
    this.mini = $('minimap').querySelector('canvas').getContext('2d');
    this.toastTimer = 0; this.voiceNoticeTimer = 0; this.bannerTimer = 0;
  }
  get S() { return STR[this.save.settings.lang]; }
  t(o) { const l = this.save.settings.lang; return o?.[l] ?? (l !== 'ar' ? o?.en : null) ?? o?.ar ?? ''; }

  applyLang() {
    setQuranLang(this.save.settings.lang);
    const ar = this.save.settings.lang === 'ar';
    document.documentElement.lang = this.save.settings.lang; document.documentElement.dir = ar ? 'rtl' : 'ltr';
    const S = this.S;
    $('title').querySelector('h1').textContent = S.title;
    $('title').querySelector('.tagline').textContent = S.tagline;
    const alt = $('title').querySelector('.alt'); if (alt) alt.textContent = S.alt;
    const tg2 = $('title').querySelector('.tagline2'); if (tg2) tg2.textContent = S.tagline2;
    const lesson = document.querySelector('#dialogue .lesson span'); if (lesson) lesson.textContent = S.lesson;
    $('btn-continue').textContent = S.cont; $('btn-new').textContent = S.newGame; $('btn-settings').textContent = S.settings;
    $('talk').querySelector('span').textContent = S.talk;
    for (const b of $('dock').children) b.title = S[b.dataset.open === 'settings' ? 'settings' : b.dataset.open];
    $('walk').title = S.walk; $('walk').setAttribute('aria-label', S.walk);
    for (const b of document.querySelectorAll('#zoom button[data-zoom]')) { b.title = S[b.dataset.zoom === 'in' ? 'zoomIn' : 'zoomOut']; b.setAttribute('aria-label', b.title); }
    for (const b of document.querySelectorAll('.sup-heart')) { b.title = S.supRow; b.setAttribute('aria-label', S.supRow); const l = b.querySelector('span'); if (l) l.textContent = S.supRow; }
    this.setPoints();
    pwa.relabel?.();
  }

  // ---- HUD --------------------------------------------------------------
  showHud(on) { $('hud').hidden = !on; }
  objective(lines) {
    const o = $('objective'), key = `${lines[0]}|${lines[1] ?? ''}`;
    if (o.dataset.key === key) return;                        // unchanged: no pulse
    o.dataset.key = key; o.querySelector('b').textContent = lines[0]; o.querySelector('small').textContent = lines[1] ?? '';
    this._objBottom = 0;                                      // invalidate cached objective height
    o.classList.remove('pulse');
    requestAnimationFrame(() => o.classList.add('pulse'));    // re-trigger animation without forced reflow
  }
  setPoints() { $('points').querySelector('b').textContent = this.save.points; $('points').title = this.S.points; }
  talk(show) { $('talk').hidden = !show; }
  // walk-to-the-story button: shown while a guided route exists, gold while walking
  walkButton(show, on) {
    const b = $('walk');
    if (b.hidden === show) b.hidden = !show;
    if (b.classList.contains('on') !== on) { b.classList.toggle('on', on); b.setAttribute('aria-pressed', on); }
  }
  // ---- coin pickups: a coin flies in an arc to the points pill, "+1" floats up ----------------
  fxHost() { return (this._fx ??= document.body.appendChild(Object.assign(document.createElement('div'), { id: 'fx' }))); }
  bumpPoints() { const p = $('points'); p.classList.remove('bump'); requestAnimationFrame(() => p.classList.add('bump')); }
  coinFly(sx, sy, big = false) {
    const host = this.fxHost(), el = (this._pool ??= []).pop() ?? document.createElement('i');
    el.className = big ? 'fly big' : 'fly'; host.append(el);
    const r = $('points').querySelector('.ico').getBoundingClientRect(), tx = r.left + r.width / 2, ty = r.top + r.height / 2;
    const cx = (sx + tx) / 2, cy = Math.min(sy, ty) - 90, frames = [];
    for (let k = 0; k <= 8; k++) {
      const t = k / 8, u = 1 - t, x = u * u * sx + 2 * u * t * cx + t * t * tx, y = u * u * sy + 2 * u * t * cy + t * t * ty;
      frames.push({ transform: `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px) scale(${(1.15 - 0.6 * t).toFixed(2)}) rotateY(${Math.round(t * 720)}deg)`, opacity: t > 0.92 ? 0.6 : 1 });
    }
    const a = el.animate(frames, { duration: big ? 800 : 620, easing: 'cubic-bezier(.4,.1,.8,.7)' });
    a.onfinish = () => { el.remove(); this._pool.push(el); this.setPoints(); this.bumpPoints(); };
  }
  floatText(sx, sy, text, big = false) {
    const el = document.createElement('b'); el.className = big ? 'plus big' : 'plus'; el.textContent = text; el.dir = 'auto';
    this.fxHost().append(el);
    const at = (dy, s) => `translate(${sx.toFixed(1)}px, ${(sy + dy).toFixed(1)}px) translate(-50%, -50%) scale(${s})`;
    el.animate([{ transform: at(0, 0.5), opacity: 0 }, { transform: at(-14, 1.15), opacity: 1, offset: 0.2 }, { transform: at(-56, 1), opacity: 0 }],
      { duration: big ? 1300 : 900, easing: 'ease-out' }).onfinish = () => el.remove();
  }
  guardToast(level) {
    const L = { lite: 'Lite', low: 'Low', medium: 'Medium', high: 'High', ultra: 'Ultra' }[level] ?? level;
    this.toast(STR[this.save.settings.lang ?? 'ar'].guardToast.replace('{level}', L), 6000);
  }
  toast(text, ms = 3200) {
    const t = $('toast'); t.textContent = text; t.classList.add('show');
    clearTimeout(this.toastTimer); this.toastTimer = setTimeout(() => t.classList.remove('show'), ms);
  }
  voiceNotice(text, ms = 5000) {
    const n = $('voice-notice'); if (!n) return;
    n.textContent = text; n.classList.add('show');
    clearTimeout(this.voiceNoticeTimer); this.voiceNoticeTimer = setTimeout(() => n.classList.remove('show'), ms);
  }
  banner(small, big) {
    const b = $('banner'); b.querySelector('small').textContent = small; b.querySelector('b').textContent = big;
    b.classList.remove('show'); requestAnimationFrame(() => b.classList.add('show'));
    clearTimeout(this.bannerTimer); this.bannerTimer = setTimeout(() => b.classList.remove('show'), 3800);
  }
  bubble(text, screen) {
    const b = $('bubble');
    if (!text || !screen) { b.hidden = true; return; }
    const changed = b.hidden || b.textContent !== text;
    if (b.textContent !== text) b.textContent = text;
    b.hidden = false;
    // Measure bubble and objective bounds only when text changes (avoids forced reflow every frame)
    if (changed || !this._bubW) {
      this._bubW = b.offsetWidth; this._bubH = b.offsetHeight;
      this._objBottom = $('objective').getBoundingClientRect().bottom;
    }
    const half = Math.min(this._bubW, innerWidth - 16) / 2 + 8, x = Math.min(Math.max(screen.x, half), innerWidth - half);
    const y = Math.max(screen.y, (this._objBottom || 72) + 10 + this._bubH);
    b.style.setProperty('--ax', `${Math.max(-half + 22, Math.min(half - 22, screen.x - x)).toFixed(0)}px`);
    b.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px) translate(-50%, -100%)`;
  }
  letterbox(on) { document.body.classList.toggle('cinema', on); }
  deep(on) { document.body.classList.toggle('deep', on); }
  showQualityReloadOverlay(lang = this.save.settings.lang, why = 'quality') {
    const useLang = STR[lang] ? lang : 'ar';
    const l = $('loading'); if (!l) return;
    document.documentElement.lang = useLang;
    document.documentElement.dir = useLang === 'ar' ? 'rtl' : 'ltr';
    const spin = l.querySelector('.spin'), p = l.querySelector('p');
    if (spin) spin.hidden = false;
    if (p) { p.textContent = STR[useLang][why === 'lang' ? 'changingLang' : 'changingQuality']; p.style.whiteSpace = ''; }
    l.style.transition = 'none';
    l.classList.remove('gone');
    l.hidden = false;
  }

  // Compass-style minimap: rotates with the camera, north marker on the ring.
  minimap(player, npcs, route = null, from = 0) {
    const ctx = this.mini, size = ctx.canvas.width, c = size / 2, map = this.mapCanvas, n = map.width;
    const k = 2.4 * (size / 180) / (n / 520);      // ~2.4 px per metre
    const [px, py] = toMap(player.pos.x, player.pos.z, n);
    const rot = -Math.PI / 2 - Math.atan2(Math.cos(player.yaw), -Math.sin(player.yaw));
    ctx.clearRect(0, 0, size, size);
    ctx.save(); ctx.beginPath(); ctx.arc(c, c, c - 2, 0, Math.PI * 2); ctx.clip();
    ctx.fillStyle = '#c9a877'; ctx.fillRect(0, 0, size, size);
    ctx.translate(c, c); ctx.rotate(rot); ctx.scale(k, k); ctx.translate(-px, -py);
    ctx.imageSmoothingEnabled = true; ctx.drawImage(map, 0, 0);
    if (route && from < route.n - 2) {                // the guided path: a dashed gold line flowing toward the story
      const m = n / SIZE;
      ctx.beginPath(); ctx.moveTo((route.x[from] + HALF) * m, (HALF - route.z[from]) * m);
      for (let i = from + 3; i < route.n; i += 3) ctx.lineTo((route.x[i] + HALF) * m, (HALF - route.z[i]) * m);
      ctx.lineTo((route.x[route.n - 1] + HALF) * m, (HALF - route.z[route.n - 1]) * m);
      ctx.lineCap = 'round'; ctx.lineJoin = 'round';
      ctx.setLineDash([]); ctx.strokeStyle = 'rgba(43, 26, 16, .8)'; ctx.lineWidth = 7 / k; ctx.stroke();
      ctx.setLineDash([7 / k, 5 / k]); ctx.lineDashOffset = -(performance.now() / 1000) * 14 / k;
      ctx.strokeStyle = '#ffd23f'; ctx.lineWidth = 4 / k; ctx.stroke(); ctx.setLineDash([]);
    }
    for (const npc of npcs) {
      if (npc.state === 'locked') continue;
      const [x, y] = toMap(npc.x, npc.z, n);
      ctx.save(); ctx.translate(x, y); ctx.rotate(-rot); ctx.scale(1 / k, 1 / k);
      if (npc.state === 'gated') {                  // waiting for coins: a dark disc with a gold progress arc
        const f = npc.gate ? Math.min(1, npc.gate.have / Math.max(1, npc.gate.need)) : 0;
        ctx.fillStyle = '#0f2a33'; ctx.strokeStyle = '#3a2a14'; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(0, 0, 7, 0, 7); ctx.fill(); ctx.stroke();
        ctx.strokeStyle = '#ffc94a'; ctx.lineWidth = 3; ctx.beginPath(); ctx.arc(0, 0, 5, -Math.PI / 2, -Math.PI / 2 + f * Math.PI * 2); ctx.stroke();
        ctx.restore(); continue;
      }
      ctx.fillStyle = npc.state === 'open' ? '#ffc94a' : '#e8e2d0'; ctx.strokeStyle = '#3a2a14'; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.arc(0, 0, 7, 0, 7); ctx.fill(); ctx.stroke();
      ctx.fillStyle = '#3a2a14'; ctx.font = 'bold 11px Nunito, sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText(npc.state === 'open' ? '!' : '✓', 0, 0.5); ctx.restore();
    }
    ctx.restore();
    // player arrow always points up the screen relative to its facing
    ctx.save(); ctx.translate(c, c);
    ctx.rotate(rot + Math.atan2(-Math.cos(player.facing), Math.sin(player.facing)) + Math.PI / 2);
    ctx.fillStyle = '#fff'; ctx.strokeStyle = '#1e4f73'; ctx.lineWidth = 2.5;
    ctx.beginPath(); ctx.moveTo(0, -9); ctx.lineTo(7, 7); ctx.lineTo(0, 3); ctx.lineTo(-7, 7); ctx.closePath(); ctx.stroke(); ctx.fill(); ctx.restore();
    const mm = $('minimap'), ring = mm.querySelector('.ring');
    if (ring && !ring.dataset.built) {             // cardinal ticks: every 15°, long + gold on the cardinals
      ring.dataset.built = 1;
      ring.querySelector('.ticks').innerHTML = Array.from({ length: 24 }, (_, i) => {
        const a = i * Math.PI / 12, major = i % 6 === 0, r0 = major ? 40 : 44.5, r1 = 48.5;
        return `<line class="${major ? 'major' : ''}" x1="${50 + Math.sin(a) * r0}" y1="${50 - Math.cos(a) * r0}" x2="${50 + Math.sin(a) * r1}" y2="${50 - Math.cos(a) * r1}" stroke-width="${major ? 2 : 1}"/>`;
      }).join('');
    }
    if (ring) ring.style.transform = `rotate(${rot}rad)`;
    if (ring) for (const t of ring.querySelectorAll('.cards text')) t.setAttribute('transform', `rotate(${(-rot * 180 / Math.PI).toFixed(1)} ${t.getAttribute('x')} ${t.getAttribute('y')})`);
    const half = mm.clientWidth / 2 || c, a = -Math.PI / 2 + rot, r = half - 4;
    mm.querySelector('.n').style.transform = `translate(${half + Math.cos(a) * r}px, ${half + Math.sin(a) * r}px) translate(-50%, -50%)`;
  }

  // ---- panels -----------------------------------------------------------
  openPanel(title, body) {
    const p = $('panel'); p.hidden = false; p.querySelector('h2').textContent = title;
    const b = p.querySelector('.body'); b.innerHTML = ''; b.append(body);
    requestAnimationFrame(() => p.classList.add('show'));
    p.onclick = e => { if (e.target === p) this.closePanel?.(); };                // tap outside the sheet closes it
    return new Promise(res => { this.closePanel = () => { p.classList.remove('show'); setTimeout(() => { p.hidden = true; }, 250); this.closePanel = null; res(); }; p.querySelector('.x').onclick = () => this.closePanel(); });
  }

  // Painted world map (public/ui/world-map.webp) with region pins, story markers and the live
  // player arrow on top. Falls back to the terrain colour map if the painting can't load.
  worldMap(player, npcs, route = null, from = 0, onPick = null) {
    const S = this.S, lang = this.save.settings.lang, wrap = document.createElement('div'); wrap.className = 'worldmap';
    const stage = document.createElement('div'); stage.className = 'stage'; wrap.append(stage);
    const img = new Image(); img.alt = ''; img.decoding = 'async'; img.draggable = false; img.src = asset('ui/world-map.webp');
    img.onerror = () => {                             // fallback: crop the live terrain map to the same rectangle
      const cv = document.createElement('canvas'); cv.width = 1400; cv.height = 1000;
      const n = this.mapCanvas.width, [sx, sy] = toMap(MAP_X0, MAP_Z1, n), [ex, ey] = toMap(MAP_X1, MAP_Z0, n);
      const ctx = cv.getContext('2d'); ctx.fillStyle = '#6f8a3c'; ctx.fillRect(0, 0, 1400, 1000);
      ctx.drawImage(this.mapCanvas, sx, sy, ex - sx, ey - sy, 0, 0, 1400, 1000); img.replaceWith(cv);
    };
    // zoom + pan: the painting and route sit in a scaled layer; markers stay in the unscaled stage
    // (so pins and labels keep their size) and are re-positioned from their map percentages
    const layer = document.createElement('div'); layer.className = 'layer'; layer.append(img); stage.append(layer);
    if (route && from < route.n - 2) {
      const NS = 'http://www.w3.org/2000/svg', svg = document.createElementNS(NS, 'svg');
      svg.setAttribute('class', 'route'); svg.setAttribute('viewBox', '0 0 100 100'); svg.setAttribute('preserveAspectRatio', 'none');
      let d = '';
      for (let i = from; i < route.n; i += 4) { const [l, t] = mapPct(route.x[i], route.z[i]); d += `${d ? 'L' : 'M'}${l.toFixed(2)} ${t.toFixed(2)}`; }
      const [el, et] = mapPct(route.x[route.n - 1], route.z[route.n - 1]); d += `L${el.toFixed(2)} ${et.toFixed(2)}`;
      const routeG = document.createElementNS(NS, 'g');
      routeG.innerHTML = `<path class="ink" d="${d}" vector-effect="non-scaling-stroke"/><path class="dash" d="${d}" vector-effect="non-scaling-stroke"/>`;
      svg.append(routeG); layer.append(svg);          // inside layer so zoom/pan matches the painting 1:1
    }
    const marks = [];
    const place = (el, x, z, clampY = 0) => { const [l, t] = mapPct(x, z); el._p = [Math.min(97, Math.max(3, l)), Math.min(92, Math.max(clampY, t))]; marks.push(el); return el; };
    const here = this.data.areas.find(a => Math.hypot(a.x - player.pos.x, a.z - player.pos.z) < a.r);
    for (const a of this.data.areas) {
      const known = this.save.discovered.includes(a.id), R = REGIONS[a.id], hasStory = this.data.encounters.some(e => e.area === a.id);
      const name = R ? (R[lang] ?? R.ar) : this.t(a), other = R ? R[lang === 'ar' ? 'en' : 'ar'] : '';
      const pin = document.createElement('div'); pin.className = `pin${known ? '' : ' unknown'}${here === a ? ' here' : ''}`;
      pin.innerHTML = `<svg class="p" viewBox="0 0 44 56" aria-hidden="true"><use href="#o-pin"/></svg>
        <svg class="g" aria-hidden="true"><use href="#${known ? `r-${R?.g ?? 'village'}` : 'i-lock'}"/></svg>
        <span class="lbl">${known ? esc(name) + (hasStory ? '' : `<span class="soon"> · ${esc(S.soon)}</span>`) : '؟'}${known && other ? `<small>${esc(other)}</small>` : ''}</span>`;
      const [px] = mapPct(a.x, a.z); if (px < 18) pin.classList.add('edge-l'); if (px > 82) pin.classList.add('edge-r');
      stage.append(place(pin, a.x, a.z, 11));
    }
    for (const npc of npcs) {
      const m = document.createElement(onPick ? 'button' : 'div'); m.className = `npc badge ${npc.state}`;
      m.innerHTML = icon(npc.state === 'open' ? 'alert' : npc.state === 'done' ? 'check' : npc.state === 'gated' ? 'coin' : 'lock');
      if (onPick) {                                   // tap a story marker: go there (like the story picker)
        m.type = 'button'; m.title = this.t(npc.enc.title); m.setAttribute('aria-label', m.title);
        m.addEventListener('pointerdown', e => e.stopPropagation());   // not a map drag
        m.onclick = () => { onPick(npc.enc.id); this.closePanel?.(); };
      }
      stage.append(place(m, npc.x, npc.z));
    }
    const me = document.createElement('div'); me.className = 'me'; me.title = S.here;
    const heading = Math.atan2(-Math.cos(player.facing), Math.sin(player.facing)) + Math.PI / 2;
    me.innerHTML = `<svg viewBox="-20 -20 40 40" style="transform:rotate(${heading}rad)"><circle r="17" fill="#0f2a33" fill-opacity=".55" stroke="#f4c766" stroke-width="2"/><path d="M0-13L10 10 0 5-10 10z" fill="#fff" stroke="#1e4f73" stroke-width="2.5" stroke-linejoin="round"/></svg>`;
    stage.append(place(me, player.pos.x, player.pos.z));

    const view = { s: 1, x: 0, y: 0 }, MAXS = 5;             // scale, offset (in % of the stage)
    const layout = (ease = false) => {
      view.s = Math.min(MAXS, Math.max(1, view.s));
      view.x = Math.min(0, Math.max(100 * (1 - view.s), view.x)); view.y = Math.min(0, Math.max(100 * (1 - view.s), view.y));
      stage.classList.toggle('ease', ease); stage.classList.toggle('zoomed', view.s > 1.01);
      layer.style.transform = `translate(${view.x}%, ${view.y}%) scale(${view.s})`;
      for (const el of marks) { el.style.left = `${view.x + el._p[0] * view.s}%`; el.style.top = `${view.y + el._p[1] * view.s}%`; }
      tools.querySelector('[data-z="out"]').disabled = view.s <= 1.01; tools.querySelector('[data-z="in"]').disabled = view.s >= MAXS - 0.01;
    };
    const zoomAt = (k, cx = 50, cy = 50, ease = false) => {     // keep the map point under (cx, cy) fixed
      const s1 = Math.min(MAXS, Math.max(1, view.s * k)), r = s1 / view.s;
      view.x = cx - (cx - view.x) * r; view.y = cy - (cy - view.y) * r; view.s = s1; layout(ease);
    };
    const centerOnMe = () => { view.s = Math.max(view.s, 2.5); view.x = 50 - me._p[0] * view.s; view.y = 50 - me._p[1] * view.s; layout(true); };
    const pct = (cx, cy) => { const r = stage.getBoundingClientRect(); return [(cx - r.left) / r.width * 100, (cy - r.top) / r.height * 100, r]; };
    const tools = document.createElement('div'); tools.className = 'tools';
    tools.innerHTML = `<button type="button" data-z="in" title="${esc(S.zoomIn)}" aria-label="${esc(S.zoomIn)}">${icon('zoom-in')}</button>
      <button type="button" data-z="out" title="${esc(S.zoomOut)}" aria-label="${esc(S.zoomOut)}">${icon('zoom-out')}</button>
      <button type="button" data-z="me" title="${esc(S.centerMe)}" aria-label="${esc(S.centerMe)}">${icon('locate')}</button>`;
    tools.onclick = e => { const b = e.target.closest('button'); if (!b) return; const z = b.dataset.z;
      if (z === 'me') centerOnMe(); else zoomAt(z === 'in' ? 1.6 : 1 / 1.6, 50, 50, true); };
    tools.addEventListener('pointerdown', e => e.stopPropagation());
    tools.addEventListener('dblclick', e => e.stopPropagation());
    stage.append(tools);
    stage.addEventListener('wheel', e => {
      e.preventDefault();
      const [cx, cy] = pct(e.clientX, e.clientY), d = e.deltaY * (e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? 400 : 1);
      zoomAt(Math.exp(-Math.max(-300, Math.min(300, d)) * (e.ctrlKey ? 0.012 : 0.0022)), cx, cy);
    }, { passive: false });
    stage.addEventListener('dblclick', e => { const [cx, cy] = pct(e.clientX, e.clientY); if (view.s >= MAXS - 0.01) { view.s = 1; layout(true); } else zoomAt(2, cx, cy, true); });
    const pts = new Map(); let pinch = null;
    const mid = () => { const [a, b] = [...pts.values()]; return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, d: Math.hypot(a.x - b.x, a.y - b.y) || 1 }; };
    stage.addEventListener('pointerdown', e => {
      pts.set(e.pointerId, { x: e.clientX, y: e.clientY }); try { stage.setPointerCapture(e.pointerId); } catch { /* ignore */ }
      if (pts.size === 2) pinch = mid();
      stage.classList.add('drag'); stage.classList.remove('ease');
    });
    stage.addEventListener('pointermove', e => {
      const p = pts.get(e.pointerId); if (!p) return;
      const r = stage.getBoundingClientRect();
      if (pts.size >= 2 && pinch) {
        p.x = e.clientX; p.y = e.clientY;
        const m = mid(), [cx, cy] = pct(m.x, m.y);
        view.x += (m.x - pinch.x) / r.width * 100; view.y += (m.y - pinch.y) / r.height * 100;
        zoomAt(m.d / pinch.d, cx, cy); pinch = m; return;
      }
      view.x += (e.clientX - p.x) / r.width * 100; view.y += (e.clientY - p.y) / r.height * 100;
      p.x = e.clientX; p.y = e.clientY; layout();
    });
    const lift = e => { pts.delete(e.pointerId); if (pts.size < 2) pinch = null; if (!pts.size) stage.classList.remove('drag'); };
    stage.addEventListener('pointerup', lift); stage.addEventListener('pointercancel', lift);
    layout();
    const sub = document.createElement('p'); sub.className = 'sub'; sub.innerHTML = `${esc(S.mapSub)}<small>${esc(S.mapZoom)}${onPick ? ` · ${esc(S.mapPick)}` : ''}</small>`; wrap.prepend(sub);
    return this.openPanel(S.map, wrap);
  }

  // Story picker: category tabs (Qur'an · Prophets · Companions — from encounters.json), each
  // listing its stories in order as cards (painting, title, storytellers, place, verses, status,
  // distance). Status: ✓ done · ! open · coin progress (its turn, collecting coins) · 🔒 until
  // the story before it is done. Tapping a card hands its id to onPick and closes the sheet; a
  // tab left open on close is handed to opts.onCategory.
  stories(player, npcs, current, onPick, opts = {}) {
    const S = this.S, lang = this.save.settings.lang, ar = lang === 'ar', wrap = document.createElement('div'); wrap.className = 'stories';
    const prog = opts.prog ?? this.prog;
    const cats = prog?.categories ?? [{ id: 'quran', title: { ar: 'القصص', en: 'Stories', ru: 'Истории', de: 'Geschichten', fr: 'Histoires', uz: 'Qissalar' }, ids: this.data.encounters.map(e => e.id) }];
    const sub = document.createElement('p'); sub.className = 'sub'; sub.textContent = S.storiesSub; wrap.append(sub);
    const num = n => (ar ? arDigits(n) : String(n));
    const tt = o => (typeof o === 'string' ? o : this.t(o));
    let active = cats.find(c => c.id === opts.category)?.id ?? cats[0]?.id;
    const tabs = document.createElement('div'); tabs.className = 'st-tabs'; tabs.setAttribute('role', 'tablist');
    const list = document.createElement('div'); list.className = 'st-list';
    if (cats.length > 1) wrap.append(tabs);
    wrap.append(list);
    for (const c of cats) {
      const done = c.ids.filter(id => this.save.done.includes(id)).length, ic = categoryIcon(c);
      const b = document.createElement('button'); b.type = 'button'; b.className = 'st-tab'; b.dataset.cat = c.id; b.setAttribute('role', 'tab');
      b.innerHTML = `${ic.sprite ? icon(ic.sprite) : `<span class="emo">${esc(ic.text)}</span>`}<span class="nm">${esc(tt(c.title))}</span><small>${num(done)} / ${num(c.ids.length)}</small>`;
      b.onclick = () => { active = c.id; render(); };
      tabs.append(b);
    }
    const card = e => {
      const npc = npcs.find(n => n.enc === e || n.enc.id === e.id); if (!npc) return null;
      const status = this.save.done.includes(e.id) ? 'done' : npc.state === 'locked' ? 'locked' : npc.state === 'gated' ? 'gated' : 'open';
      const v = e.steps?.find(s => s.type === 'verses');
      let ref = '';
      if (v) {
        const [su, a0] = v.from.split(':'), a1 = v.to.split(':')[1], name = lang === 'uz' ? SURAHS_UZ[su - 1] : SURAHS[su]?.[ar ? 0 : 1];
        ref = `${S.surah} ${name ?? num(su)} ${num(a0)}${a1 !== a0 ? `–${num(a1)}` : ''}`;
      }
      const area = this.data.areas.find(a => a.id === e.area), R = REGIONS[e.area];
      const place = R ? (R[lang] ?? R.ar) : this.t(area);
      const d = Math.hypot(npc.x - player.pos.x, npc.z - player.pos.z), dist = d < 15 ? num(Math.max(1, Math.round(d))) : num(Math.round(d / 10) * 10);
      const cast = e.characters ?? [e.character];
      const faces = cast.slice(0, 2).map(c => `<i class="face">${portrait(c.id, c)}</i>`).join('');
      const names = cast.map(c => esc(this.t(c.name))).join(' · ');
      const thumb = storyThumb(e);
      const other = e.title?.[ar ? 'en' : 'ar'];
      const g = npc.gate, pct = g ? Math.min(100, Math.round(g.have / Math.max(1, g.need) * 100)) : 0;
      const frac = g ? `${num(g.have)} / ${num(g.need)}` : '…';
      const label = e.id === current ? S.stCurrent : status === 'gated' ? frac : S[status === 'done' ? 'stDone' : status === 'open' ? 'stOpen' : 'stChain'];
      const b = document.createElement('button'); b.type = 'button';
      b.className = `story ${status}${e.id === current ? ' current' : ''}`;
      b.innerHTML = `<span class="thumb">${thumb ? `<img alt="" loading="lazy" decoding="async" src="${illustrationURL(thumb)}">` : ''}<svg class="orn" viewBox="0 0 200 124" aria-hidden="true"><use href="#o-emblem"/></svg></span>
        <span class="info"><b class="ttl">${esc(this.t(e.title))}</b>${other ? `<small class="alt" lang="${ar ? 'en' : 'ar'}">${esc(other)}</small>` : ''}
          <span class="who"><span class="faces">${faces}</span><span>${names}</span></span>
          <span class="meta"><span>${icon('compass')}${esc(place)}</span>${ref ? `<span>${icon('quran')}${esc(ref)}</span>` : ''}<span class="dist">≈ ${dist} ${esc(S.meters)}</span></span>
          ${status === 'gated' ? `<span class="gate"><i style="width:${pct}%"></i><em>${icon('coin')}${g ? `${frac} · ${esc(S.stGated)}` : '…'}</em></span>` : ''}</span>
        <span class="st">${icon(status === 'done' ? 'check' : status === 'open' ? 'alert' : status === 'gated' ? 'coin' : 'lock')}<em>${esc(label)}</em></span>`;
      const img = b.querySelector('img');
      if (img) { img.onload = () => b.querySelector('.thumb').classList.add('ok'); img.onerror = () => img.remove(); }
      if (status === 'locked') { b.disabled = true; b.setAttribute('aria-disabled', 'true'); }   // can't be picked until the stories before it are done
      else b.onclick = () => { onPick(e.id); this.closePanel?.(); };
      return b;
    };
    const render = () => {
      for (const b of tabs.children) { const on = b.dataset.cat === active; b.classList.toggle('on', on); b.setAttribute('aria-selected', on); }
      list.innerHTML = '';
      const c = cats.find(k => k.id === active);
      const encs = (c?.ids ?? []).map(id => this.data.encounters.find(e => e.id === id)).filter(Boolean);
      for (const e of encs) { const b = card(e); if (b) list.append(b); }
      if (!list.children.length) list.innerHTML = `<p class="empty">${esc(S.catEmpty)}</p>`;
      list.scrollTop = 0;
      requestAnimationFrame(() => (list.querySelector('.current') ?? tabs.querySelector('.on'))?.scrollIntoView({ block: 'nearest', inline: 'nearest' }));
    };
    render();
    const p = this.openPanel(S.stories, wrap);
    return p.then(() => { opts.onCategory?.(active); });
  }

  // New Journey: three big level buttons over the title screen with a line for parents
  difficultyPicker(onPick) {
    const S = this.S, host = $('title');
    let el = $('difficulty');
    if (!el) { el = document.createElement('div'); el.id = 'difficulty'; host.append(el); }
    el.classList.remove('hero');
    const cur = this.save.difficulty ?? 'easy';
    el.innerHTML = `<div class="card" role="dialog" aria-modal="true"><h2>${esc(S.diffTitle)}</h2><p class="hint">${esc(S.diffHint)}</p>
      <div class="opts">${DIFF_KEYS.map((d, i) => `<button type="button" data-d="${d}" class="lv ${d}${d === cur ? ' cur' : ''}"><span class="stars">${'★'.repeat(i + 1)}</span><b>${esc(S[d])}</b><em>${this.save.settings.lang === 'ar' ? arDigits([20, 50, 90][i]) + '٪' : [20, 50, 90][i] + '%'}</em><small>${esc(S[d + 'Sub'])}</small></button>`).join('')}</div>
      <button type="button" class="back">${esc(S.back)}</button></div>`;
    el.hidden = false; requestAnimationFrame(() => el.classList.add('show'));
    const close = () => { el.classList.remove('show'); setTimeout(() => { el.hidden = true; }, 200); };
    el.querySelector('.back').onclick = close;
    el.onclick = e => { if (e.target === el) close(); };
    for (const b of el.querySelectorAll('.opts button')) b.onclick = () => { close(); onPick(b.dataset.d); };
    el.querySelector('.cur')?.focus?.();
  }

  // First start: play as a boy or a girl. Same overlay as the level picker, two big portraits.
  heroPicker(onPick) {
    const S = this.S, host = $('title');
    let el = $('difficulty');
    if (!el) { el = document.createElement('div'); el.id = 'difficulty'; host.append(el); }
    el.classList.add('hero');
    el.innerHTML = `<div class="card" role="dialog" aria-modal="true"><h2>${esc(S.heroTitle)}</h2><p class="hint">${esc(S.heroHint)}</p>
      <div class="opts">${['boy', 'girl'].map(h => `<button type="button" data-h="${h}" class="lv ${h}"><span class="pic"><svg viewBox="0 0 64 64" aria-hidden="true"><use href="#p-${h === 'girl' ? 'player-girl' : 'player'}"/></svg></span><b>${esc(S[h])}</b></button>`).join('')}</div></div>`;
    el.hidden = false; requestAnimationFrame(() => el.classList.add('show'));
    for (const b of el.querySelectorAll('.opts button')) b.onclick = () => {
      el.classList.remove('show');
      setTimeout(() => { el.hidden = true; el.classList.remove('hero'); onPick(b.dataset.h); }, 200);   // after the fade, so a picker that follows can reuse the overlay
    };
    el.querySelector('.opts button')?.focus?.();
  }

  journal(onReplay) {
    const S = this.S, list = document.createElement('div'); list.className = 'journal';
    const done = this.data.encounters.filter(e => this.save.done.includes(e.id));
    if (!done.length) list.innerHTML = `<p class="empty">${esc(S.empty)}</p>`;
    for (const e of done) {
      const v = e.steps.find(s => s.type === 'verses'), card = document.createElement('article');
      card.innerHTML = `<div class="medal sm">${medalSVG()}</div><div><h3>${esc(this.t(e.title))}</h3>
        <p>${esc(this.t(e.character.name))} · ${esc(v.from === v.to ? v.from : `${v.from}–${v.to.split(':')[1]}`)}${v.words ? ` (${esc(S.partOf)})` : ''}</p>
        <small>${esc(S.sources)}: ${e.sources.map(esc).join(' · ')}</small></div><button>${icon('speaker')}${esc(S.listenAgain)}</button>`;
      card.querySelector('button').onclick = () => { this.closePanel?.(); onReplay(v); };
      list.append(card);
    }
    return this.openPanel(S.journal, list);
  }

  settings(onReset, { canChangeQuality = true } = {}) {
    const S = this.S, st = this.save.settings, f = document.createElement('form'); f.className = 'settings';
    f.innerHTML = `
      <label>${si('translate', 'sky')}<span class="lb">${esc(S.lang)}</span><select name="lang"${canChangeQuality ? '' : ' disabled'}><option value="ar">العربية</option><option value="en">English</option><option value="ru">Русский</option><option value="de">Deutsch</option><option value="fr">Français</option><option value="uz">O‘zbekcha</option></select>${canChangeQuality ? '' : `<small class="note">${esc(S.langStoryHint)}</small>`}</label>
      <label>${si('star', 'coral')}<span class="lb">${esc(S.hero)}</span><select name="hero"><option value="boy">${esc(S.boy)}</option><option value="girl">${esc(S.girl)}</option></select></label>
      <label>${si('mic', 'teal')}<span class="lb">${esc(S.reciter)}</span><select name="reciter"><option value="${st.reciter}">…</option></select></label>
      <label>${si('medal', 'gold')}<span class="lb">${esc(S.difficulty)}</span><select name="difficulty">${DIFF_KEYS.map(d => `<option value="${d}">${esc(S[d])} · ${esc(S[d + 'Sub'])}</option>`).join('')}</select><small class="note">${esc(S.diffNote)}</small></label>
      <label>${si('quality', 'violet')}<span class="lb">${esc(S.quality)}</span><select name="quality"${canChangeQuality ? '' : ' disabled'}><option value="lite">${esc(S.qLite)}</option><option value="low">Low</option><option value="medium">Medium</option><option value="high">High</option>${isMobile() ? '' : '<option value="ultra">Ultra</option>'}</select>${canChangeQuality ? '' : `<small class="note">${esc(S.qualityStoryHint)}</small>`}</label>
      <label class="row">${si('voice', 'teal')}<span class="lb">${esc(S.voice)}</span><input type="checkbox" name="voice"></label>
      <label class="row">${si('text', 'green')}<span class="lb">${esc(S.meaning)}</span><input type="checkbox" name="meaning"></label>
      <label class="row">${si('auto', 'sky')}<span class="lb">${esc(S.auto)}</span><input type="checkbox" name="auto"></label>
      <label class="row">${si('route', 'gold')}<span class="lb">${esc(S.showPath)}</span><input type="checkbox" name="path"></label>
      ${isTouchDevice() ? `<label>${si('steps', 'teal')}<span class="lb">${esc(S.stickRow)}</span><select name="stick"><option value="left">${esc(S.stickLeft)}</option><option value="right">${esc(S.stickRight)}</option></select></label>` : ''}
      <label>${si('volume', 'coral')}<span class="lb">${esc(S.volume)}</span><input type="range" name="volume" min="0" max="1" step="0.05"></label>
      <label class="row">${si('music', 'violet')}<span class="lb">${esc(S.music)}</span><input type="checkbox" name="music"></label>
      ${isStandalone() ? `<div class="inst">${si('check', 'green')}<span class="lb">${esc(S.installed)}</span></div>` : canInstall() ? `<div class="inst">${si('download', 'teal')}<span class="lb">${esc(S.installRow)}</span><button type="button" class="inst-go">${esc(S.installNow)}</button></div>` : ''}
      ${canDownload(pwa.supported) ? `<div class="offline-dl"><button type="button" class="dl">${icon('download')}${esc(S.dlAll)}</button><small>${esc(verseOnly(st) ? S.dlHintApp : S.dlHint)}</small><div class="dl-bar" hidden><i></i></div><small class="dl-status" aria-live="polite"></small></div>` : ''}
      <div class="sup-row" hidden>${si('heart', 'coral')}<span class="lb">${esc(S.supRow)}</span><button type="button" class="sup-go">${esc(S.supOpen)}</button></div>
      ${reviewAvailable() ? `<div class="sup-row">${si('star', 'gold')}<span class="lb">${esc(S.rateRow)}</span><button type="button" class="rate-go">${esc(S.rateGo)}</button></div>` : ''}
      <button type="button" class="danger">${icon('refresh')}${esc(S.reset)}</button>`;
    f.difficulty.value = this.save.difficulty ?? 'easy';
    f.lang.value = st.lang; f.hero.value = st.hero === 'girl' ? 'girl' : 'boy'; f.quality.value = st.quality ?? 'lite'; f.voice.checked = st.voice; f.meaning.checked = st.meaning; f.auto.checked = st.auto !== false; f.path.checked = st.path !== false; if (f.stick) f.stick.value = st.stick === 'right' ? 'right' : 'left'; f.volume.value = st.volume; f.music.checked = st.music;
    QuranService.getReciters().then(rs => {
      f.reciter.innerHTML = rs.map(r => `<option value="${r.id}">${esc(r.name)}${r.style ? ' — ' + esc(r.style) : ''}</option>`).join('');
      f.reciter.value = st.reciter;
    }).catch(e => { f.reciter.innerHTML = `<option value="${st.reciter}">${esc(e.message)}</option>`; });
    f.onchange = e => {
      const qualityChanged = e?.target?.name === 'quality';
      const prevQuality = st.quality ?? 'lite';
      if (qualityChanged && !canChangeQuality) { f.quality.value = prevQuality; return; }
      const nextQuality = canChangeQuality ? f.quality.value : prevQuality;
      const langChanged = e?.target?.name === 'lang' && f.lang.value !== st.lang;   // restarts too: only this language's voices are loaded
      const willReload = (qualityChanged && nextQuality !== prevQuality) || langChanged;
      if (st.hero || e?.target?.name === 'hero') st.hero = f.hero.value;   // not chosen yet: the first-start picker still asks
      Object.assign(st, { lang: f.lang.value, reciter: +f.reciter.value || st.reciter, voice: f.voice.checked, meaning: f.meaning.checked, auto: f.auto.checked, path: f.path.checked, stick: f.stick?.value ?? st.stick, volume: +f.volume.value, music: f.music.checked, quality: nextQuality });
      if (qualityChanged) st.qualityPicked = true;
      if (['reciter', 'hero'].includes(e?.target?.name)) { const d = f.querySelector('.dl-status'); if (d) d.textContent = ''; }   // another reciter or hero: not downloaded yet
      this.save.difficulty = f.difficulty.value;
      if (willReload) {
        for (const el of f.elements) el.disabled = true;
      }
      this.persist(); this.onSettings({ qualityChanged: willReload, langChanged });
    };
    const ig = f.querySelector('.inst-go');
    if (ig) ig.onclick = async () => { if (!(await installApp()) && /iphone|ipad|ipod|macintosh/i.test(navigator.userAgent) && navigator.maxTouchPoints > 0) this.toast(S.iosHint, 9000); if (!canInstall()) ig.closest('.inst').remove(); };
    f.querySelector('.danger').onclick = () => { if (confirm(S.resetQ)) onReset(); };
    const dl = f.querySelector('.dl');
    if (dl) dl.onclick = async () => {
      const status = f.querySelector('.dl-status'), bar = f.querySelector('.dl-bar');
      if (!navigator.onLine) { status.textContent = S.dlNeedNet; return; }
      const want = { data: this.data, reciter: st.reciter, lang: st.lang, hero: st.hero }, key = offlineKey(st);
      dl.disabled = f.lang.disabled = f.reciter.disabled = f.hero.disabled = true; bar.hidden = false; status.textContent = S.dlBusy;
      try {
        const r = await downloadAllStories({ ...want, onProgress: (d, t) => {
          bar.firstElementChild.style.width = `${Math.round((d / Math.max(1, t)) * 100)}%`; status.textContent = `${S.dlBusy} ${d} / ${t}`;
        } });
        status.textContent = r.failed ? S.dlSome : S.dlDone;
        st.offlineReady = r.failed ? null : key; this.persist();
      } catch (e) { status.textContent = navigator.onLine ? `${S.dlSome} (${e.message})` : S.dlNeedNet; }
      dl.disabled = f.reciter.disabled = f.hero.disabled = false; f.lang.disabled = !canChangeQuality;
    };
    // «ready offline» belongs to one language + reciter + hero, and is checked on the device each time (copies of
    // the verses and recitations live 7 days)
    if (dl && st.offlineReady === offlineKey(st)) offlineMissing({ data: this.data, reciter: st.reciter, lang: st.lang, hero: st.hero }).then(m => {
      if (m.count) { st.offlineReady = null; this.persist(); return; }
      if (!dl.disabled) f.querySelector('.dl-status').textContent = S.dlDone;
    }).catch(() => {});
    const sup = f.querySelector('.sup-row');
    if (sup && supportAvailable()) {
      loadProducts().then(prods => {
        if (!prods.length || !f.isConnected) return;
        sup.hidden = false;
        sup.querySelector('.sup-go').onclick = () => this.supportCard(prods);
      });
    }
    const rate = f.querySelector('.rate-go');
    if (rate) rate.onclick = openReviewPage;
    return this.openPanel(S.settings, f);
  }

  // Separate overlay card for «Support the game» (for parents, in the phone apps only). Lives outside the settings
  // <form> and preserves Settings' closePanel so Escape / Android back closes this card first and Settings second.
  // Resolves when the card is closed.
  supportCard(prods) {
    const prev = $('support');
    if (prev && !prev.dataset.closing) return Promise.resolve();
    prev?.remove();
    const S = this.S, ar = this.save.settings.lang === 'ar';
    const num = n => (ar ? arDigits(n) : String(n));
    const el = document.createElement('div'); el.id = 'support';
    el.innerHTML = `<div class="card" role="dialog" aria-modal="true" aria-labelledby="sup-title">
      <header>${si('heart', 'coral')}<h3 id="sup-title">${esc(S.supRow)}</h3><button type="button" class="x" aria-label="${esc(S.close)}">${icon('close')}</button></header>
      <div class="sup-body"></div></div>`;
    document.body.append(el);
    const body = el.querySelector('.sup-body');
    let closed = false, busy = false, done;
    const whenClosed = new Promise(res => { done = res; });
    const prevClose = this.closePanel;
    const close = () => {
      if (closed) return;
      closed = true;
      this.closePanel = prevClose;
      el.dataset.closing = '1';
      el.classList.remove('show');
      setTimeout(() => el.remove(), 220);
      done();
    };
    this.closePanel = close;
    el.querySelector('.x').onclick = close;
    el.onclick = e => { if (e.target === el) close(); };

    const shuffle = arr => {
      for (let i = arr.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [arr[i], arr[j]] = [arr[j], arr[i]];
      }
      return arr;
    };
    // several amounts: one button each with only the price; a single one keeps «Support with …»
    const amounts = () => {
      const many = prods.length > 1;
      return `${many ? `<p class="sup-gate">${esc(S.supPick)}</p>` : ''}<div class="sup-amounts${many ? '' : ' one'}">${prods.map(p => {
        const price = `<bdi>${esc(p.price)}</bdi>`;
        return `<button type="button" class="sup-pay" data-id="${esc(p.id)}"${many ? ` aria-label="${esc(S.supPay.replace('{price}', p.price))}"` : ''}>${many ? price : esc(S.supPay).replace('{price}', () => price)}</button>`;
      }).join('')}</div>`;
    };
    const bindAmounts = () => { for (const b of body.querySelectorAll('.sup-pay')) b.onclick = () => runPay(b.dataset.id); };
    const runPay = async id => {
      if (busy || closed) return;
      busy = true;
      for (const b of body.querySelectorAll('.sup-pay')) b.disabled = true;
      const res = await buy(id);
      busy = false;
      if (closed) return;
      if (res === 'paid') showEnd(S.supThanks, 'ok');
      else if (res === 'pending') showEnd(S.supPending, '');
      else if (res === 'error') showError();
      else showPay();
    };
    const showPay = () => {
      body.innerHTML = `<p class="sup-text">${esc(S.supText)}</p>${amounts()}`;
      bindAmounts();
    };
    const showError = () => {
      body.innerHTML = `<p class="sup-msg err">${esc(S.supError)}</p>${amounts()}`;
      bindAmounts();
    };
    const showEnd = (text, cls) => {
      body.innerHTML = `<p class="sup-msg${cls ? ' ' + cls : ''}">${esc(text)}</p>
        <button type="button" class="sup-done">${esc(S.close)}</button>`;
      body.querySelector('.sup-done').onclick = close;
    };
    const showGate = prev => {
      let a, b;
      do { a = 6 + Math.floor(Math.random() * 4); b = 6 + Math.floor(Math.random() * 4); }
      while (prev && a === prev[0] && b === prev[1]);
      const ans = a * b;
      const wrong = shuffle([...new Set([
        (a - 1) * b, (a + 1) * b, a * (b - 1), a * (b + 1),
        ans - 2, ans + 2, ans - 6, ans + 6, ans - 10, ans + 10,
      ].filter(n => n > 0 && n !== ans))]).slice(0, 3);
      const opts = shuffle([ans, ...wrong]);
      body.innerHTML = `<p class="sup-gate">${esc(S.supGate)}</p>
        <p class="sup-eq">${esc(num(a))} × ${esc(num(b))} = ${ar ? '؟' : '?'}</p>
        <div class="sup-opts">${opts.map(v => `<button type="button" class="sup-opt" data-v="${v}">${esc(num(v))}</button>`).join('')}</div>`;
      for (const btn of body.querySelectorAll('.sup-opt')) {
        btn.onclick = () => { if (+btn.dataset.v === ans) showPay(); else showGate([a, b]); };
      }
    };
    showGate(null);
    requestAnimationFrame(() => el.classList.add('show'));
    return whenClosed;
  }

  // The heart on the game screen and the title screen. Hidden until the store returns the amounts, so it is never a
  // dead button; the parents' question comes before any price.
  supportButtons(onOpen) {
    if (!supportAvailable()) return;
    const show = () => loadProducts().then(prods => {
      if (!prods.length) return;
      removeEventListener('online', show);
      for (const b of document.querySelectorAll('.sup-heart')) { b.hidden = false; b.onclick = () => onOpen(prods); }
    });
    addEventListener('online', show);
    show();
  }

  // "New in the journey": the same card as the reward, with the message we posted in news.json.
  // update → the main button opens the store and a second one closes the card.
  news({ item, update, store }) {
    const S = this.S, R = $('reward'), card = R.querySelector('.card'), main = R.querySelector('button'), pts = R.querySelector('.pts');
    R.querySelector('h2').textContent = this.t(item.title);
    const k = R.querySelector('.kicker'); if (k) k.textContent = S.newsKicker;
    R.querySelector('p').textContent = this.t(item.text);
    pts.hidden = true;
    const openStore = update && store;
    main.textContent = openStore ? S.newsUpdate : S.newsOk;
    let later = null;
    if (openStore) { later = document.createElement('button'); later.className = 'later'; later.textContent = S.newsLater; card.append(later); }
    R.classList.add('news'); R.hidden = false; requestAnimationFrame(() => R.classList.add('show'));
    return new Promise(res => {
      const close = () => {
        removeEventListener('keydown', key); R.classList.remove('show');
        setTimeout(() => { R.hidden = true; R.classList.remove('news'); pts.hidden = false; later?.remove(); res(); }, 400);
      };
      const key = e => { if (e.code === 'Escape') { e.preventDefault(); close(); } };
      main.onclick = () => { if (openStore) window.open(store, '_blank'); close(); };
      if (later) later.onclick = close;
      addEventListener('keydown', key);
    });
  }

  reward(enc) {
    const S = this.S, R = $('reward');
    R.querySelector('h2').textContent = S.unlocked;
    const k = R.querySelector('.kicker'); if (k) k.textContent = S.unlockedAlt;
    R.querySelector('p').textContent = this.t(enc.reward);
    R.querySelector('.pts').innerHTML = `${icon('star')}<b dir="ltr">+${esc(enc.reward.points)}</b> ${esc(S.points)}`;
    R.querySelector('button').textContent = S.continue;
    R.hidden = false; requestAnimationFrame(() => R.classList.add('show'));
    return new Promise(res => {
      const go = () => { removeEventListener('keydown', key); R.classList.remove('show'); setTimeout(() => { R.hidden = true; res(); }, 400); };
      const key = e => { if (e.code === 'Enter' || e.code === 'Space') { e.preventDefault(); go(); } };
      R.querySelector('button').onclick = go; addEventListener('keydown', key);
    });
  }
}

// Gold "Knowledge Unlocked" medal: scalloped rim, open book, star. Unique gradient ids per use.
let medalN = 0;
export const medalSVG = () => { const k = `m${++medalN}`; return `<svg viewBox="0 0 160 160" aria-hidden="true"><defs>
  <radialGradient id="${k}a" cx=".38" cy=".3" r=".8"><stop offset="0" stop-color="#fff4c8"/><stop offset=".45" stop-color="#f4c766"/><stop offset="1" stop-color="#b3741f"/></radialGradient>
  <linearGradient id="${k}b" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#ffe7a3"/><stop offset="1" stop-color="#a86a1c"/></linearGradient>
  <radialGradient id="${k}c" cx=".5" cy=".4" r=".7"><stop offset="0" stop-color="#1f5664"/><stop offset="1" stop-color="#0c2530"/></radialGradient>
  <linearGradient id="${k}d" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fffaf0"/><stop offset="1" stop-color="#f1dcae"/></linearGradient></defs>
  <path fill="url(#${k}b)" d="${Array.from({ length: 24 }, (_, i) => { const a = i / 24 * Math.PI * 2, r = i % 2 ? 70 : 76; return `${i ? 'L' : 'M'}${(80 + Math.sin(a) * r).toFixed(1)} ${(80 - Math.cos(a) * r).toFixed(1)}`; }).join('')}Z"/>
  <circle cx="80" cy="80" r="62" fill="url(#${k}a)" stroke="#fff0c0" stroke-opacity=".7" stroke-width="1.5"/>
  <circle cx="80" cy="80" r="51" fill="url(#${k}c)" stroke="#8a5a1c" stroke-width="2"/>
  <circle cx="80" cy="80" r="46" fill="none" stroke="#f4c766" stroke-opacity=".55" stroke-width="1" stroke-dasharray="2 4"/>
  <g stroke="#f4c766" stroke-opacity=".5" stroke-width="1.6" stroke-linecap="round">${Array.from({ length: 9 }, (_, i) => { const a = (-70 + i * 17.5) * Math.PI / 180; return `<path d="M${(80 + Math.sin(a) * 24).toFixed(1)} ${(78 - Math.cos(a) * 24).toFixed(1)}L${(80 + Math.sin(a) * 38).toFixed(1)} ${(78 - Math.cos(a) * 38).toFixed(1)}"/>`; }).join('')}</g>
  <path d="M46 70c11-5 23-4 34 3 11-7 23-8 34-3v36c-11-5-23-4-34 3-11-7-23-8-34-3z" fill="#7a4e17"/>
  <path d="M49 71c10-4 20-3 29 3v32c-9-6-19-7-29-3z M82 74c9-6 19-7 29-3v32c-10-4-20-3-29 3z" fill="url(#${k}d)"/>
  <path d="M54 79c7-2 13-1 19 2M54 86c7-2 13-1 19 2M54 93c7-2 13-1 19 2M87 81c6-3 12-4 19-2M87 88c6-3 12-4 19-2M87 95c6-3 12-4 19-2" stroke="#c9a46a" stroke-width="1.6" stroke-linecap="round"/>
  <path d="M80 44l3.4 7.2 7.8.9-5.8 5.3 1.6 7.7L80 61.2l-7 3.9 1.6-7.7-5.8-5.3 7.8-.9z" fill="url(#${k}a)" stroke="#fff4c8" stroke-width="1"/>
  <path d="M44 52a44 44 0 0 1 26-22" fill="none" stroke="#fff8e0" stroke-opacity=".75" stroke-width="3" stroke-linecap="round"/></svg>`; };
export const MEDAL = medalSVG();
