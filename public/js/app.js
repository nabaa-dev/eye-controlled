import { GestureDetector, SequenceMatcher, GESTURES, DEFAULTS } from './gestures.js';
import { trainGaze, predictGaze, OneEuro } from './gaze.js';
import { startTracker } from './tracker.js';
import { el, btn, photos, slides, browser, settings, help } from './apps.js';

const $ = id => document.getElementById(id);
const ACTIONS = {
  none: 'بدون أمر', click: 'نقر', close: 'إغلاق النافذة', home: 'الرئيسية', switch: 'التنقل بين التطبيقات',
  next: 'التالي', prev: 'السابق', scrollUp: 'تمرير للأعلى', scrollDown: 'تمرير للأسفل',
  zoomIn: 'تكبير', zoomOut: 'تصغير', pause: 'إيقاف / استئناف',
};
const DEFAULT_MAP = {
  blink: 'click', long_close: 'close', very_long_close: 'pause', wide: 'zoomIn', squint: 'zoomOut',
  look_right: 'next', look_left: 'prev', look_up: 'scrollUp', look_down: 'scrollDown',
  wink_left: 'switch', wink_right: 'none', double_blink: 'none',
};
const APPS = {
  photos: ['🖼️', 'الصور', photos], browser: ['🌐', 'المتصفح', browser], slides: ['📊', 'العروض', slides],
  settings: ['⚙️', 'الإعدادات', settings], help: ['❓', 'المساعدة', help],
};

const store = {
  get(k) { try { return JSON.parse(localStorage.getItem(k)); } catch { return null; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* التخزين غير متاح */ } },
};
const fresh = () => ({ dwell: 1000, map: { ...DEFAULT_MAP }, custom: [], config: {}, model: null, openEar: null });

let userKey = 'eye:المستخدم', profile = fresh();
let detector = new GestureDetector(), matcher = new SequenceMatcher();
let paused = false, mode = null, stopCamera = null;
let current = null, appApi = {}, opened = [];
const draft = { recording: false, seq: [], action: 'none' };

function applyProfile() {
  detector = new GestureDetector({ ...DEFAULTS, ...profile.config });
  matcher = new SequenceMatcher(profile.custom);
}
function save() { store.set(userKey, profile); matcher = new SequenceMatcher(profile.custom); }

let toastTimer;
function toast(text) {
  $('toast').textContent = text;
  $('toast').classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => $('toast').classList.remove('show'), 1600);
}

// ───────── سطح المكتب ─────────
const ctx = {
  get profile() { return profile; }, GESTURES, ACTIONS, draft, save, toast,
  resetProfile() { Object.assign(profile, { dwell: 1000, map: { ...DEFAULT_MAP }, custom: [] }); save(); },
};

function open(id) {
  current = id;
  draft.recording = false;
  const stage = $('stage');
  stage.replaceChildren();
  if (!id) {
    appApi = {};
    stage.append(el('div', { className: 'grid' }, ...Object.entries(APPS).map(([key, [emoji, name]]) =>
      el('button', { className: 'target icon', onclick: () => open(key) }, el('b', { textContent: emoji }), name))));
    return;
  }
  if (!opened.includes(id)) opened.push(id);
  appApi = APPS[id][2](stage, ctx);
}

function closeWindow() {
  if (appApi.close?.()) return;
  opened = opened.filter(a => a !== current);
  open(null);
}

function switchApp() {
  if (!opened.length) return toast('لا توجد تطبيقات مفتوحة');
  open(opened[(opened.indexOf(current) + 1) % opened.length]);
}

function setPaused(value) {
  paused = value;
  $('pauseBtn').textContent = paused ? 'استئناف' : 'إيقاف مؤقت';
  toast(paused ? 'التحكم متوقف' : 'التحكم يعمل');
}

function run(action) {
  if (action === 'pause') return setPaused(!paused);
  if (paused) return;
  if (action === 'click') return activate(dwell.target);
  if (action === 'close') return closeWindow();
  if (action === 'home') return open(null);
  if (action === 'switch') return switchApp();
  appApi[action]?.();
}

function handle(events) {
  for (const e of events) {
    if (e.custom) { toast(`حركة مخصصة: ${ACTIONS[e.custom.action]}`); run(e.custom.action); continue; }
    const action = profile.map[e.gesture] || 'none';
    if (action !== 'none') toast(`${GESTURES[e.gesture]}: ${ACTIONS[action]}`);
    run(action);
  }
}

function gesture(name, t) {
  if (draft.recording) {
    // رمشة متعمدة على زر "حفظ" يجب أن تضغطه لا أن تُسجَّل
    if (name === 'blink' && dwell.target) return activate(dwell.target);
    draft.seq.push(name);
    appApi.refresh?.();
    return;
  }
  if (paused && profile.map[name] !== 'pause') return;
  handle(matcher.push(name, t));
}

// ───────── المؤشر والتثبيت ─────────
const dwell = { target: null, since: 0, fired: false, lastSeen: 0 };

function activate(target) {
  if (!target?.isConnected) return;
  if (paused && target.dataset.cmd !== 'pause') return;
  dwell.fired = true;
  target.click();
}

// أقرب هدف ضمن مسافة صغيرة: يعوّض عدم دقة كاميرا الويب
function targetAt(px, py) {
  let best = null, bestD = mode === 'camera' ? 70 : 1;
  for (const node of document.querySelectorAll('.target')) {
    const r = node.getBoundingClientRect();
    if (!r.width) continue;
    const d = Math.hypot(Math.max(r.left - px, 0, px - r.right), Math.max(r.top - py, 0, py - r.bottom));
    if (d < bestD && node.contains(document.elementFromPoint(
      Math.min(Math.max(px, r.left + 2), r.right - 2), Math.min(Math.max(py, r.top + 2), r.bottom - 2)))) {
      best = node; bestD = d;
    }
  }
  return best;
}

function point(px, py, t) {
  $('cursor').hidden = false;
  $('cursor').style.left = `${px}px`;
  $('cursor').style.top = `${py}px`;
  const target = targetAt(px, py);
  if (target !== dwell.target) {
    dwell.target?.classList.remove('gazed');
    target?.classList.add('gazed');
    Object.assign(dwell, { target, since: t, fired: false });
  }
}

function tickDwell(t) {
  let progress = 0;
  const allowed = dwell.target && !dwell.fired && profile.dwell && !detector.eyesClosed
    && (!paused || dwell.target.dataset.cmd === 'pause');
  if (allowed) {
    progress = Math.min((t - dwell.since) / profile.dwell, 1);
    if (progress >= 1) { activate(dwell.target); progress = 0; }
  }
  $('ring').style.strokeDashoffset = 119.4 * (1 - progress);
}

// ───────── المعايرة ─────────
let collector = null, calibRun = 0;
const sleep = ms => new Promise(r => setTimeout(r, ms));

async function collect(ms) {
  const frames = [];
  collector = f => f.face && frames.push(f);
  await sleep(ms);
  collector = null;
  return frames;
}
const median = list => [...list].sort((a, b) => a - b)[Math.floor(list.length / 2)];

async function calibrate() {
  if (mode !== 'camera') return toast('المعايرة تحتاج الكاميرا');
  const mine = ++calibRun, alive = () => mine === calibRun;
  const dot = $('dot'), text = $('calibText');
  $('calib').hidden = false;
  $('cursor').hidden = true;
  dot.hidden = true;
  const say = async (msg, wait = 2200) => { text.textContent = msg; await sleep(wait); };
  const fail = async msg => { await say(msg, 3000); if (alive()) $('calib').hidden = true; };

  await say('انظر إلى كل دائرة وثبّت نظرك عليها دون تحريك رأسك', 3000);
  if (!alive()) return;
  text.textContent = '';
  dot.hidden = false;
  const samples = [], neutral = [];
  for (const [x, y] of [[.5, .5], [.04, .06], [.5, .06], [.96, .06], [.96, .5], [.96, .94], [.5, .94], [.04, .94], [.04, .5], [.27, .28], [.73, .28], [.73, .72], [.27, .72]]) {
    dot.style.left = `${x * 100}vw`;
    dot.style.top = `${y * 100}vh`;
    dot.classList.remove('recording');
    await sleep(800);
    if (!alive()) return;
    dot.classList.add('recording');
    const frames = await collect(900);
    if (!alive()) return;
    const good = frames.filter(f => f.left < 0.5 && f.right < 0.5);
    if (good.length < 5) return fail('لم تظهر العين بوضوح. حسّن الإضاءة وأعد المعايرة.');
    good.forEach(f => samples.push({ f: f.vector, x, y }));
    if (x === .5 && y === .5) neutral.push(...good);
  }
  dot.hidden = true;
  const openEar = median(neutral.map(f => f.ear));
  const rest = median(neutral.map(f => (f.left + f.right) / 2));

  await say('الآن أغلق عينيك حتى أقول لك افتحهما (3 ثوانٍ)');
  const closed = await collect(1800);
  if (!alive()) return;
  await say('افتحهما', 1500);
  await say('افتح عينيك بأوسع ما تستطيع وحافظ على ذلك', 1200);
  const wide = await collect(1500);
  if (!alive()) return;

  const shut = closed.length ? median(closed.map(f => (f.left + f.right) / 2)) : 0.8;
  const widest = wide.length ? median(wide.map(f => f.ear)) / openEar : 1.25;
  profile.model = trainGaze(samples);
  profile.openEar = openEar;
  profile.config = {
    closedThreshold: Math.min(Math.max(rest + (shut - rest) * 0.6, 0.3), 0.75),
    wideRatio: Math.min(Math.max(1 + (widest - 1) * 0.55, 1.1), 1.45),
  };
  save();
  applyProfile();
  await say('تمت المعايرة ✓', 1200);
  if (alive()) $('calib').hidden = true;
}

// ───────── الإدخال ─────────
const fx = new OneEuro(), fy = new OneEuro();
let gazeNow = null;

function onFrame(f) {
  $('status').textContent = f.face ? (paused ? 'متوقف مؤقتاً' : 'يتتبع عينيك') : 'لا يظهر وجه';
  if (collector) return collector(f);
  if (!$('calib').hidden) return;
  if (!f.face) { detector.reset(); dwell.since = f.t; return; }
  const closed = (f.left + f.right) / 2;
  $('closedMeter').style.width = `${closed * 100}%`;
  if (!profile.model) return;
  const raw = predictGaze(profile.model, f.vector);
  // نجمّد المؤشر أثناء الإغلاق حتى تنقر الرمشة ما كنت تنظر إليه
  const freeze = Math.max(f.left, f.right) > profile.config.closedThreshold * 0.6;
  if (!freeze) {
    gazeNow = { x: fx.filter(raw.x, f.t), y: fy.filter(raw.y, f.t) };
    point(gazeNow.x * innerWidth, gazeNow.y * innerHeight, f.t);
  }
  const events = detector.update({
    t: f.t, left: f.left, right: f.right, openness: f.ear / profile.openEar,
    x: freeze ? null : raw.x, y: freeze ? null : raw.y,
  });
  events.forEach(g => gesture(g, f.t));
  handle(matcher.tick(f.t));
  tickDwell(f.t);
}

function mouseLoop() {
  if (mode !== 'mouse') return;
  const t = performance.now();
  handle(matcher.tick(t));
  tickDwell(t);
  requestAnimationFrame(mouseLoop);
}
addEventListener('pointermove', e => { if (mode === 'mouse') point(e.clientX, e.clientY, performance.now()); });
addEventListener('pointerdown', () => { if (mode === 'mouse') dwell.fired = true; });
addEventListener('keydown', e => {
  if (mode !== 'mouse' || e.target.tagName === 'INPUT') return;
  const key = { Space: 'blink', KeyW: 'wide', KeyS: 'squint', KeyX: 'long_close', KeyP: 'very_long_close', KeyQ: 'wink_left',
    ArrowRight: 'look_right', ArrowLeft: 'look_left', ArrowUp: 'look_up', ArrowDown: 'look_down' }[e.code];
  if (key && !e.repeat) { e.preventDefault(); gesture(key, performance.now()); }
});

function loadUser() {
  userKey = `eye:${$('userName').value.trim() || 'المستخدم'}`;
  const saved = store.get(userKey) || {};
  profile = { ...fresh(), ...saved, map: { ...DEFAULT_MAP, ...saved.map } };
  applyProfile();
}

$('startCam').onclick = async () => {
  loadUser();
  $('error').textContent = '';
  $('startCam').disabled = $('startMouse').disabled = true;
  $('startCam').textContent = 'جارٍ تحميل النموذج…';
  try {
    stopCamera = await startTracker($('video'), onFrame);
    mode = 'camera';
    $('welcome').hidden = true;
    calibrate();
  } catch (err) {
    console.error(err);
    $('error').textContent = err.name === 'NotAllowedError' ? 'يجب السماح باستخدام الكاميرا.'
      : err.name === 'NotFoundError' ? 'لم يتم العثور على كاميرا.' : `تعذّر بدء التتبع: ${err.message}`;
  } finally {
    $('startCam').disabled = $('startMouse').disabled = false;
    $('startCam').textContent = 'تشغيل الكاميرا والمعايرة';
  }
};
$('startMouse').onclick = () => {
  loadUser();
  mode = 'mouse';
  $('welcome').hidden = true;
  $('status').textContent = 'وضع التجربة بالفأرة';
  mouseLoop();
};
$('calibCancel').onclick = () => { calibRun++; collector = null; $('calib').hidden = true; };
addEventListener('pagehide', () => stopCamera?.());

for (const b of document.querySelectorAll('header [data-cmd]'))
  b.onclick = () => ({ home: () => open(null), calibrate, pause: () => setPaused(!paused) })[b.dataset.cmd]();

open(null);
