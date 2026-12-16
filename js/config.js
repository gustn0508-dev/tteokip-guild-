/* ═══════════════════════════════════════════
   config.js — 설정값 · 공용 유틸
   ═══════════════════════════════════════════ */
window.TG = window.TG || {};

/* 오류 수집 (검증용) */
window.__errors = window.__errors || [];
window.addEventListener('error', function (e) {
  window.__errors.push('err: ' + (e.message || '') + ' @' + (e.filename || '') + ':' + (e.lineno || 0));
});
window.addEventListener('unhandledrejection', function (e) {
  var r = e.reason;
  window.__errors.push('promise: ' + ((r && (r.message || r.toString())) || 'unknown'));
});

/* ── Supabase (방범 메이플과 같은 프로젝트) ── */
TG.SB_URL = 'https://ltrnrycmcmsvjbfcwagj.supabase.co';
TG.SB_KEY = 'sb_publishable_9xZu9mLwK2Z9mQSVHly8yA_Yc6s45sK';
TG.ROSTER_ID = 200;    // 길드원 명단 전용 행 (기존 1,2,90~99,196~198과 겹치지 않음)
TG.HISTORY_ID = 201;   // 이벤트 결과 기록 전용 행

/* ── 권한 ── */
TG.ADMIN_MAIN_NAME = '야동';   // 길드 관리자 — 항목 삭제 권한은 이 본캐에게만

/* ── 직업 ── */
TG.JOBS = [
  { id: 'warrior', name: '전사',   full: '전사 (히어로)',      emoji: '⚔️' },
  { id: 'mage',    name: '마법사', full: '마법사 (아크메이지)', emoji: '❄️' },
  { id: 'archer',  name: '궁수',   full: '궁수 (보우마스터)',   emoji: '🏹' },
  { id: 'thief',   name: '도적',   full: '도적 (나이트로드)',   emoji: '🌟' },
  { id: 'pirate',  name: '해적',   full: '해적 (캡틴)',         emoji: '💥' },
  { id: 'etc',     name: '기타',   full: '기타 / 미정',         emoji: '✨' }
];
TG.job = function (val) {
  var s = String(val == null ? '' : val).trim();
  if (!s) return { id: 'etc', name: '미입력', full: '미입력', emoji: '' };
  for (var i = 0; i < TG.JOBS.length; i++) if (TG.JOBS[i].id === s) return TG.JOBS[i];
  var low = s.toLowerCase();
  var cls = 'etc';
  if (/도적|나로|나이트로드|섀도|듀얼|듀블|나워|팬텀|카데|호영/.test(low)) cls = 'thief';
  else if (/법사|마법|불독|썬콜|비숍|아크메이지|플위|에반|배메|루미|키네|라라/.test(low)) cls = 'mage';
  else if (/궁수|보마|보우|신궁|윈브|메르|와헌|패파|카인/.test(low)) cls = 'archer';
  else if (/해적|바이퍼|캡틴|스커|메카|캐논|엔버|은월|아크/.test(low)) cls = 'pirate';
  else if (/전사|히어로|팔라|나이트|다크|소울|아란|데몬|미하일|카이저|블래/.test(low)) cls = 'warrior';
  return { id: cls, name: s, full: s, emoji: '' };
};
TG.jobName = function (id) { return TG.job(id).name; };
TG.jobBadge = function (id) {
  var j = TG.job(id);
  return '<span class="job-badge job-' + j.id + '">' + TG.esc(j.name) + '</span>';
};

/* ── 작은 도우미 ── */
TG.esc = function (s) {
  return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
    return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
  });
};
TG.uid = function (prefix) {
  var r;
  try {
    var a = new Uint32Array(2);
    crypto.getRandomValues(a);
    r = a[0].toString(36) + a[1].toString(36);
  } catch (_) {
    r = Math.random().toString(36).slice(2, 8) + Math.random().toString(36).slice(2, 6);
  }
  return (prefix || 'x') + '_' + r;
};
TG.randInt = function (n) {
  if (n <= 0) return 0;
  try {
    var a = new Uint32Array(1), lim = Math.floor(4294967296 / n) * n;
    do { crypto.getRandomValues(a); } while (a[0] >= lim);
    return a[0] % n;
  } catch (_) { return Math.floor(Math.random() * n); }
};
TG.shuffle = function (arr) {
  var a = arr.slice();
  for (var i = a.length - 1; i > 0; i--) {
    var j = TG.randInt(i + 1), t = a[i]; a[i] = a[j]; a[j] = t;
  }
  return a;
};
TG.clamp = function (v, a, b) { return v < a ? a : v > b ? b : v; };
TG.p2 = function (n) { return (n < 10 ? '0' : '') + n; };
TG.fmtTime = function (ts) {
  var d = new Date(ts);
  return d.getFullYear() + '-' + TG.p2(d.getMonth() + 1) + '-' + TG.p2(d.getDate()) +
    ' ' + TG.p2(d.getHours()) + ':' + TG.p2(d.getMinutes());
};
TG.fmtAgo = function (ts) {
  var s = Math.max(1, Math.round((Date.now() - ts) / 1000));
  if (s < 60) return s + '초 전';
  if (s < 3600) return Math.round(s / 60) + '분 전';
  if (s < 86400) return Math.round(s / 3600) + '시간 전';
  return Math.round(s / 86400) + '일 전';
};

/* PIN 해시 (원문은 저장하지 않음) */
TG.hashPin = function (pin) {
  var raw = 'tteokip-guild:' + pin;
  if (window.crypto && crypto.subtle) {
    return crypto.subtle.digest('SHA-256', new TextEncoder().encode(raw)).then(function (buf) {
      var arr = new Uint8Array(buf), out = '';
      for (var i = 0; i < arr.length; i++) out += ('0' + arr[i].toString(16)).slice(-2);
      return out;
    }).catch(function () { return TG._hashPinFallback(raw); });
  }
  return Promise.resolve(TG._hashPinFallback(raw));
};
TG._hashPinFallback = function (raw) {
  var h1 = 0x811c9dc5, h2 = 0x1000193;
  for (var i = 0; i < raw.length; i++) {
    var c = raw.charCodeAt(i);
    h1 = (h1 ^ c) >>> 0; h1 = (h1 * 16777619) >>> 0;
    h2 = (h2 + c * (i + 7)) >>> 0;
  }
  return 'f' + h1.toString(16) + h2.toString(16);
};

/* ── 권한 도우미 (실제 판정은 store.js의 isAdmin/canEdit) ── */
TG.isAdmin = function () {
  return !!(window.TG.store && TG.store.isAdmin && TG.store.isAdmin());
};
TG.canEdit = function (member) {
  return !!(window.TG.store && TG.store.canEdit && TG.store.canEdit(member));
};

/* ── 토스트 ── */
var toastTimer = null;
TG.toast = function (msg, kind, ms) {
  var el = document.getElementById('toast');
  if (!el) return;
  el.textContent = msg;
  el.className = 'toast' + (kind ? ' ' + kind : '');
  el.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(function () { el.hidden = true; }, ms || 2400);
};

/* ── 모달 (확인 / 입력) ── */
TG.modal = function (opt) {
  opt = opt || {};
  return new Promise(function (resolve) {
    var wrap = document.getElementById('modal');
    var title = document.getElementById('modalTitle');
    var msg = document.getElementById('modalMsg');
    var input = document.getElementById('modalInput');
    var ok = document.getElementById('modalOk');
    var cancel = document.getElementById('modalCancel');

    title.textContent = opt.title || '확인';
    msg.textContent = opt.message || '';
    msg.hidden = !opt.message;
    ok.textContent = opt.okText || '확인';
    ok.className = 'btn ' + (opt.danger ? 'danger' : 'primary');
    cancel.textContent = opt.cancelText || '취소';
    cancel.hidden = !!opt.hideCancel;

    if (opt.input) {
      input.hidden = false;
      input.type = opt.password ? 'password' : 'text';
      input.inputMode = opt.password ? 'numeric' : 'text';
      input.maxLength = opt.maxLength || 24;
      input.placeholder = opt.placeholder || '';
      input.value = opt.value || '';
    } else {
      input.hidden = true;
      input.value = '';
      input.type = 'text';
    }
    wrap.hidden = false;
    setTimeout(function () { (opt.input ? input : ok).focus(); }, 40);

    function done(res) {
      wrap.hidden = true;
      ok.removeEventListener('click', onOk);
      cancel.removeEventListener('click', onCancel);
      wrap.removeEventListener('click', onBack);
      document.removeEventListener('keydown', onKey);
      resolve(res);
    }
    function onOk() { done(opt.input ? { ok: true, value: input.value.trim() } : { ok: true }); }
    function onCancel() { done({ ok: false }); }
    function onBack(e) { if (e.target === wrap) done({ ok: false }); }
    function onKey(e) {
      if (e.key === 'Enter') { e.preventDefault(); onOk(); }
      else if (e.key === 'Escape') { e.preventDefault(); onCancel(); }
    }
    ok.addEventListener('click', onOk);
    cancel.addEventListener('click', onCancel);
    wrap.addEventListener('click', onBack);
    document.addEventListener('keydown', onKey);
  });
};

/* ── 복사 ── */
TG.copyText = function (text) {
  if (navigator.clipboard && window.isSecureContext) {
    return navigator.clipboard.writeText(text).then(function () { return true; })
      .catch(function () { return TG._copyFallback(text); });
  }
  return Promise.resolve(TG._copyFallback(text));
};
TG._copyFallback = function (text) {
  try {
    var ta = document.createElement('textarea');
    ta.value = text;
    ta.setAttribute('readonly', '');
    ta.style.position = 'fixed';
    ta.style.top = '-1000px';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.select();
    ta.setSelectionRange(0, text.length);
    var ok = document.execCommand('copy');
    document.body.removeChild(ta);
    return ok;
  } catch (_) { return false; }
};

/* ── 효과음 (WebAudio, 소리 없이 실패해도 무해) ── */
TG.sfx = (function () {
  var ctx = null;
  var on = true;
  try { on = localStorage.getItem('tg_sfx') !== '0'; } catch (_) {}

  function ac() {
    if (!ctx) {
      var C = window.AudioContext || window.webkitAudioContext;
      if (!C) return null;
      ctx = new C();
    }
    if (ctx.state === 'suspended') ctx.resume().catch(function () {});
    return ctx;
  }
  function beep(freq, dur, type, gain) {
    if (!on) return;
    var a = ac();
    if (!a) return;
    try {
      var o = a.createOscillator(), g = a.createGain();
      o.type = type || 'sine';
      o.frequency.value = freq;
      g.gain.value = gain == null ? 0.05 : gain;
      o.connect(g); g.connect(a.destination);
      var t = a.currentTime;
      g.gain.setValueAtTime(g.gain.value, t);
      g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      o.start(t); o.stop(t + dur + 0.02);
    } catch (_) {}
  }
  var lastTick = 0;
  return {
    isOn: function () { return on; },
    toggle: function () {
      on = !on;
      try { localStorage.setItem('tg_sfx', on ? '1' : '0'); } catch (_) {}
      if (on) beep(880, 0.08, 'square', 0.04);
      return on;
    },
    tick: function () {
      var t = Date.now();
      if (t - lastTick < 45) return;
      lastTick = t;
      beep(1250, 0.035, 'square', 0.022);
    },
    win: function () {
      beep(660, 0.12, 'triangle', 0.07);
      setTimeout(function () { beep(880, 0.12, 'triangle', 0.07); }, 110);
      setTimeout(function () { beep(1180, 0.24, 'triangle', 0.07); }, 220);
    },
    pop: function () { beep(520, 0.06, 'sine', 0.035); },
    go: function () { beep(320, 0.18, 'sawtooth', 0.05); }
  };
})();

/* ── 결과 텍스트 만들기 ── */
TG.resultText = function (title, lines) {
  var out = ['🎉 떡잎방범대 이벤트 🎉', title, '🕐 ' + TG.fmtTime(Date.now())];
  out = out.concat(lines || []);
  out.push('');
  out.push('— 떡잎방범대 길드 명단 · 미니게임');
  return out.join('\n');
};

/* 화면 맨 위로 부드럽게 */
TG.scrollTop = function () {
  try { window.scrollTo({ top: 0, behavior: 'smooth' }); } catch (_) { window.scrollTo(0, 0); }
};
