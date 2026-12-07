// التطبيقات داخل سطح المكتب: الصور، المتصفح، العروض، الإعدادات
export const el = (tag, props = {}, ...children) => {
  const node = Object.assign(document.createElement(tag), props);
  node.append(...children.filter(c => c != null));
  return node;
};
export const btn = (label, onclick, cls = '') => el('button', { className: `target ${cls}`, onclick, textContent: label });
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

// صور أصلية مرسومة بـ SVG
const art = (sky, ground, sun, name) => 'data:image/svg+xml,' + encodeURIComponent(
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 260"><rect width="400" height="260" fill="${sky}"/><circle cx="${sun}" cy="70" r="34" fill="#fde68a"/><path d="M0 190 L110 110 L200 180 L290 100 L400 185 V260 H0Z" fill="${ground}"/><text x="200" y="240" font-size="22" text-anchor="middle" fill="#fff" font-family="sans-serif">${name}</text></svg>`);
const PHOTOS = [
  art('#38bdf8', '#166534', 80, 'جبال'), art('#fb923c', '#7c2d12', 320, 'غروب'),
  art('#1e1b4b', '#312e81', 300, 'ليل'), art('#7dd3fc', '#b45309', 200, 'صحراء'),
  art('#a5f3fc', '#0e7490', 90, 'بحر'), art('#c4b5fd', '#4c1d95', 250, 'فجر'),
];

export function photos(root) {
  let index = -1, zoom = 1, images = [...PHOTOS];
  const view = el('div', { className: 'view' });
  const picker = el('input', { type: 'file', accept: 'image/*', multiple: true, hidden: true });
  picker.onchange = () => { images.push(...[...picker.files].map(f => URL.createObjectURL(f))); grid(); };
  const show = i => {
    index = (i + images.length) % images.length;
    zoom = 1;
    view.replaceChildren(el('img', { className: 'full', src: images[index], alt: `صورة ${index + 1}` }));
  };
  const grid = () => {
    index = -1;
    view.replaceChildren(el('div', { className: 'photos' }, ...images.map((src, i) =>
      el('button', { className: 'target', onclick: () => show(i) }, el('img', { src, alt: `صورة ${i + 1}` })))));
  };
  const scale = k => {
    if (index < 0) return;
    zoom = clamp(zoom * k, 0.5, 5);
    view.firstChild.style.transform = `scale(${zoom})`;
  };
  const api = {
    next: () => (index < 0 ? view.scrollBy({ top: 300 }) : show(index + 1)),
    prev: () => (index < 0 ? view.scrollBy({ top: -300 }) : show(index - 1)),
    zoomIn: () => scale(1.35),
    zoomOut: () => scale(1 / 1.35),
    close: () => (index >= 0 ? (grid(), true) : false),
  };
  root.append(view, el('div', { className: 'bar' }, btn('السابق', api.prev), btn('تكبير +', api.zoomIn),
    btn('تصغير −', api.zoomOut), btn('كل الصور', grid), btn('التالي', api.next), btn('إضافة صور', () => picker.click())), picker);
  grid();
  return api;
}

const SLIDES = [
  ['عين التحكم', 'وسيلة إدخال بديلة للفأرة ولوحة المفاتيح تعتمد على العين.'],
  ['انظر', 'ثبّت نظرك على أي زر ليُضغط تلقائياً.'],
  ['ارمش', 'رمشة متعمدة تنقر العنصر الذي تنظر إليه، والرمشة الطبيعية تُهمل.'],
  ['تنقّل', 'نظرة سريعة لليمين للشريحة التالية، ولليسار للسابقة.'],
  ['خصّص', 'اربط كل حركة بالأمر الذي تريده، ودرّب حركاتك الخاصة.'],
];

export function slides(root) {
  let i = 0, zoom = 1;
  const view = el('div', { className: 'view' });
  const draw = () => {
    zoom = 1;
    view.replaceChildren(el('div', { className: 'slide' }, el('h2', { textContent: SLIDES[i][0] }),
      el('p', { textContent: SLIDES[i][1] }), el('small', { textContent: `${i + 1} / ${SLIDES.length}` })));
  };
  const go = d => { i = clamp(i + d, 0, SLIDES.length - 1); draw(); };
  const scale = k => { zoom = clamp(zoom * k, 0.6, 2.5); view.firstChild.style.transform = `scale(${zoom})`; };
  const api = { next: () => go(1), prev: () => go(-1), zoomIn: () => scale(1.2), zoomOut: () => scale(1 / 1.2) };
  root.append(view, el('div', { className: 'bar' }, btn('السابقة', api.prev), btn('التالية', api.next)));
  draw();
  return api;
}

const WIKI = 'https://ar.wikipedia.org';
const TOPICS = ['كربلاء', 'العراق', 'ذكاء اصطناعي', 'رؤية حاسوبية', 'عين', 'حاسوب'];

// متصفح قارئ لويكيبيديا: المواقع الأخرى تمنع التضمين ولا يمكن للصفحة النقر داخلها
export function browser(root) {
  let history = [null], pos = 0, font = 1.3, request = 0;
  const view = el('div', { className: 'view' });
  const render = async () => {
    const title = history[pos], mine = ++request;
    view.scrollTop = 0;
    if (!title) {
      view.replaceChildren(el('div', { className: 'photos' }, ...TOPICS.map(t => btn(t, () => open(t)))));
      return;
    }
    view.replaceChildren(el('p', { className: 'article', textContent: 'جارٍ التحميل…' }));
    try {
      const r = await fetch(`${WIKI}/w/api.php?origin=*&format=json&formatversion=2&action=parse&prop=text&redirects=1&page=${encodeURIComponent(title)}`);
      const data = await r.json();
      if (mine !== request) return;
      const doc = new DOMParser().parseFromString(data.parse.text, 'text/html');
      const article = el('div', { className: 'article' }, el('h2', { textContent: data.parse.title }));
      article.style.fontSize = `${font}rem`;
      // نبني العناصر من جديد: نص وروابط داخلية فقط، بلا أي HTML خارجي
      for (const block of doc.querySelectorAll('.mw-parser-output > p, .mw-parser-output h2, .mw-parser-output h3')) {
        const copy = el(/^H/.test(block.tagName) ? 'h3' : 'p');
        const walk = node => {
          if (node.nodeType === 3) return copy.append(node.textContent);
          if (node.nodeType !== 1 || node.matches('sup,style,script,.mw-editsection')) return;
          const href = node.getAttribute('href') || '';
          if (node.tagName === 'A' && href.startsWith('/wiki/') && !href.includes(':')) {
            const target = decodeURIComponent(href.slice(6).split('#')[0]);
            copy.append(el('a', { className: 'target', textContent: node.textContent, onclick: () => open(target) }));
          } else node.childNodes.forEach(walk);
        };
        walk(block);
        if (copy.textContent.trim()) article.append(copy);
      }
      view.replaceChildren(article);
    } catch {
      if (mine === request) view.replaceChildren(el('p', { className: 'article', textContent: 'تعذّر تحميل الصفحة. تحقق من الاتصال.' }));
    }
  };
  const open = title => { history = [...history.slice(0, pos + 1), title]; pos++; render(); };
  const scroll = d => view.scrollBy({ top: d * view.clientHeight * 0.7, behavior: 'smooth' });
  const move = d => { const p = clamp(pos + d, 0, history.length - 1); if (p !== pos) { pos = p; render(); } };
  const resize = d => { font = clamp(font + d, 1, 2.4); const a = view.querySelector('.article'); if (a) a.style.fontSize = `${font}rem`; };
  const api = { next: () => move(1), prev: () => move(-1), scrollUp: () => scroll(-1), scrollDown: () => scroll(1),
    zoomIn: () => resize(0.2), zoomOut: () => resize(-0.2) };
  root.append(view, el('div', { className: 'bar' }, btn('رجوع', api.prev), btn('أعلى ▲', api.scrollUp),
    btn('أسفل ▼', api.scrollDown), btn('تقدّم', api.next), btn('المواضيع', () => open(null))));
  render();
  return api;
}

export function settings(root, ctx) {
  const view = el('div', { className: 'view' });
  const box = el('div', { className: 'settings' });
  view.append(box);
  const draw = () => {
    const { profile, GESTURES, ACTIONS } = ctx;
    // الاختيار بالتدوير حتى يعمل بالعين (القوائم المنسدلة لا تُفتح بالنظر)
    const cycle = (list, value, set) => btn(list[value], () => {
      const keys = Object.keys(list);
      set(keys[(keys.indexOf(String(value)) + 1) % keys.length]);
      ctx.save(); draw();
    });
    const row = (label, control) => el('div', { className: 'item' }, el('span', { textContent: label }), control);
    const dwell = { 0: 'معطّل', 700: '0.7 ثانية', 1000: 'ثانية واحدة', 1500: '1.5 ثانية', 2000: 'ثانيتان' };
    const draft = ctx.draft;
    box.replaceChildren(
      el('h2', { textContent: 'التثبيت بالنظر' }),
      row('مدة التثبيت للنقر', cycle(dwell, profile.dwell, v => (profile.dwell = +v))),
      el('h2', { textContent: 'ربط الحركات بالأوامر' }),
      ...Object.entries(GESTURES).map(([g, label]) => row(label, cycle(ACTIONS, profile.map[g] || 'none', v => (profile.map[g] = v)))),
      el('h2', { textContent: 'حركاتي المخصصة' }),
      ...profile.custom.map((c, i) => row(`${c.seq.map(g => GESTURES[g]).join(' ← ')} = ${ACTIONS[c.action]}`,
        btn('حذف', () => { profile.custom.splice(i, 1); ctx.save(); draw(); }))),
      el('p', { className: 'hint', textContent: draft.recording
        ? `نفّذ الحركات الآن: ${draft.seq.map(g => GESTURES[g]).join(' ← ') || '…'}`
        : 'سجّل تسلسلاً من حركتين أو أكثر ثم اربطه بأمر.' }),
      row('الأمر المطلوب', cycle(ACTIONS, draft.action, v => (draft.action = v))),
      row('التدريب', btn(draft.recording ? 'حفظ التسلسل' : 'ابدأ التسجيل', () => {
        if (draft.recording && draft.seq.length > 1 && draft.action !== 'none') {
          profile.custom.push({ seq: [...draft.seq], action: draft.action });
          ctx.save();
        } else if (draft.recording) ctx.toast('يلزم حركتان على الأقل وأمر محدد');
        draft.recording = !draft.recording;
        draft.seq = [];
        draw();
      })),
      el('h2', { textContent: 'ملف التدريب' }),
      row('إعادة الإعدادات الافتراضية', btn('إعادة ضبط', () => { ctx.resetProfile(); draw(); })),
    );
  };
  root.append(view, el('div', { className: 'bar' }, btn('أعلى ▲', () => view.scrollBy({ top: -300 })), btn('أسفل ▼', () => view.scrollBy({ top: 300 }))));
  draw();
  return { refresh: draw, scrollUp: () => view.scrollBy({ top: -300 }), scrollDown: () => view.scrollBy({ top: 300 }) };
}

export function help(root, { GESTURES, ACTIONS, profile }) {
  root.append(el('div', { className: 'view' }, el('div', { className: 'settings' },
    el('h2', { textContent: 'الحركات الحالية' }),
    ...Object.entries(GESTURES).map(([g, l]) => el('div', { className: 'item' }, el('span', { textContent: l }), el('b', { textContent: ACTIONS[profile.map[g] || 'none'] }))),
    el('h2', { textContent: 'التحكم بحاسوبك كاملاً' }),
    el('p', { textContent: 'المتصفح لا يسمح لأي موقع بتحريك فأرة النظام. للتحكم بويندوز أو ماك أو لينكس شغّل برنامج سطح المكتب الموجود في مجلد desktop بمستودع المشروع.' }),
    el('h2', { textContent: 'وضع الفأرة (للتجربة)' }),
    el('p', { textContent: 'المؤشر يمثل النظر. المفاتيح: مسافة = رمشة، W = فتح واسع، S = تضييق، X = إغلاق طويل، الأسهم = نظرة سريعة.' }),
  )));
  return {};
}
