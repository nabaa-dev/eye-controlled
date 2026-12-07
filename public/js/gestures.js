// كشف حركات العين (منطق خالص بدون متصفح حتى يمكن اختباره)
export const DEFAULTS = {
  closedThreshold: 0.5,   // قيمة إغلاق الجفن (0..1)
  wideRatio: 1.25,        // نسبة فتح العين مقارنة بالوضع الطبيعي
  squintRatio: 0.65,
  blinkMin: 350,          // أقل من هذا = رمشة طبيعية تُهمل
  closeMin: 1100,
  pauseMin: 2800,
  winkMin: 350,
  wideMin: 450,
  squintMin: 800,
  flickMax: 1100,         // أقصى زمن للنظرة السريعة نحو الحافة والعودة
};

export const GESTURES = {
  blink: 'رمشة متعمدة',
  double_blink: 'رمشتان سريعتان',
  long_close: 'إغلاق العينين ثانية ونصف',
  very_long_close: 'إغلاق العينين 3 ثوانٍ',
  wink_left: 'غمزة بالعين اليسرى',
  wink_right: 'غمزة بالعين اليمنى',
  wide: 'فتح العينين بشكل واسع',
  squint: 'تضييق العينين',
  look_left: 'نظرة سريعة لليسار',
  look_right: 'نظرة سريعة لليمين',
  look_up: 'نظرة سريعة للأعلى',
  look_down: 'نظرة سريعة للأسفل',
};

export class GestureDetector {
  constructor(config = {}) {
    this.cfg = { ...DEFAULTS, ...config };
    this.reset();
  }

  reset() {
    this.closedSince = null;
    this.lastShort = null;
    this.wink = null;
    this.wide = { since: null, fired: false };
    this.squint = { since: null, fired: false };
    this.centerAt = null;
    this.flick = null;
  }

  // frame: { t, left, right, openness, x, y }  (x,y من 0 إلى 1 على الشاشة، أو null)
  update(f) {
    const c = this.cfg, out = [], t = f.t;
    const on = c.closedThreshold, off = on * 0.75;
    const both = f.left > on && f.right > on;

    if (this.closedSince === null && both) {
      this.closedSince = t;
      this.wink = null;
    } else if (this.closedSince !== null && f.left < off && f.right < off) {
      const d = t - this.closedSince;
      this.closedSince = null;
      if (d >= c.pauseMin) out.push('very_long_close');
      else if (d >= c.closeMin) out.push('long_close');
      else if (d >= c.blinkMin) out.push('blink');
      else if (d >= 60) {
        if (this.lastShort !== null && t - this.lastShort < 500) {
          out.push('double_blink');
          this.lastShort = null;
        } else this.lastShort = t;
      }
    }
    if (this.closedSince !== null) {
      this.wide.since = this.squint.since = null;
      this.flick = null;
      return out;
    }

    // الغمزة: عين مغلقة والأخرى مفتوحة بوضوح
    const side = f.left > on && f.right < off ? 'wink_left'
      : f.right > on && f.left < off ? 'wink_right' : null;
    if (!side) this.wink = null;
    else if (this.wink?.side !== side) this.wink = { side, since: t, fired: false };
    else if (!this.wink.fired && t - this.wink.since >= c.winkMin) {
      this.wink.fired = true;
      out.push(side);
    }

    const calm = !side && f.left < off && f.right < off;
    this.hold(this.wide, calm && f.openness > c.wideRatio,
      f.openness < 1 + (c.wideRatio - 1) * 0.4, c.wideMin, t, () => out.push('wide'));
    this.hold(this.squint, !side && !both && f.openness < c.squintRatio,
      f.openness > c.squintRatio + 0.15, c.squintMin, t, () => out.push('squint'));

    if (calm && f.x != null) this.updateFlick(f, out);
    return out;
  }

  hold(state, active, released, min, t, fire) {
    if (active) {
      state.since ??= t;
      if (!state.fired && t - state.since >= min) { state.fired = true; fire(); }
    } else {
      state.since = null;
      if (released) state.fired = false;
    }
  }

  updateFlick({ t, x, y }, out) {
    const center = x > 0.25 && x < 0.75 && y > 0.2 && y < 0.8;
    const edge = x < 0.06 ? 'look_left' : x > 0.94 ? 'look_right'
      : y < 0.06 ? 'look_up' : y > 0.94 ? 'look_down' : null;
    if (center) {
      if (this.flick && t - this.flick.start <= this.cfg.flickMax) out.push(this.flick.dir);
      this.flick = null;
      this.centerAt = t;
    } else if (edge && !this.flick && this.centerAt !== null && t - this.centerAt < 500) {
      this.flick = { dir: edge, start: this.centerAt };
    }
  }

  get eyesClosed() { return this.closedSince !== null; }
}

// الحركات المخصصة: تسلسل من حركتين أو أكثر يدرّبه المستخدم
export class SequenceMatcher {
  constructor(custom = [], gap = 1500) {
    this.custom = custom;
    this.gap = gap;
    this.buffer = [];
    this.last = 0;
  }

  push(gesture, t) {
    const out = this.tick(t);
    const next = [...this.buffer, gesture];
    const exact = this.custom.find(c => same(c.seq, next));
    const prefix = this.custom.some(c => c.seq.length > next.length && same(c.seq.slice(0, next.length), next));
    if (prefix) { this.buffer = next; this.last = t; return out; }
    if (exact) { this.buffer = []; return [...out, { custom: exact }]; }
    if (this.buffer.length) {
      out.push(...this.flush());
      return [...out, ...this.push(gesture, t)];
    }
    return [...out, { gesture }];
  }

  tick(t) {
    return this.buffer.length && t - this.last > this.gap ? this.flush() : [];
  }

  flush() {
    const b = this.buffer;
    this.buffer = [];
    const exact = this.custom.find(c => same(c.seq, b));
    return exact ? [{ custom: exact }] : b.map(gesture => ({ gesture }));
  }
}

const same = (a, b) => a.length === b.length && a.every((v, i) => v === b[i]);
