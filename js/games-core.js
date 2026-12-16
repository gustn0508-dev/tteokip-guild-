/* ═══════════════════════════════════════════
   games-core.js — 참가자 선택기 · 게임 등록/마운트 · 결과
   ═══════════════════════════════════════════ */
(function () {
  var TG = window.TG;
  var store = TG.store;

  /* ─────────────────────────────────────
     참가자 선택기
     ───────────────────────────────────── */
  var picker = (function () {
    var sel = {};
    var custom = {};          // key -> {key, name}
    var includeSubs = false;
    var listeners = [];
    var els = {};
    var lastSig = null;

    function load() {
      try {
        var arr = JSON.parse(localStorage.getItem(TG.LS.sel) || '[]');
        if (Array.isArray(arr)) arr.forEach(function (k) { sel[k] = 1; });
        var c = JSON.parse(localStorage.getItem('tg_custom_v1') || '[]');
        if (Array.isArray(c)) c.forEach(function (o) { if (o && o.key) custom[o.key] = o; });
        includeSubs = localStorage.getItem(TG.LS.subs) === '1';
      } catch (_) {}
    }
    function persist() {
      try {
        localStorage.setItem(TG.LS.sel, JSON.stringify(Object.keys(sel)));
        localStorage.setItem('tg_custom_v1', JSON.stringify(Object.keys(custom).map(function (k) { return custom[k]; })));
        localStorage.setItem(TG.LS.subs, includeSubs ? '1' : '0');
      } catch (_) {}
    }

    function entries() {
      /* [{key, name, job, owner, isSub, groupUid}] 순서대로 */
      var out = [];
      store.members.forEach(function (m) {
        out.push({ key: m.uid, name: m.mainName, job: m.mainJob, owner: m.mainName, isSub: false, groupUid: m.uid, role: m.role });
        if (includeSubs) {
          m.subs.forEach(function (s, i) {
            out.push({ key: m.uid + '#' + i, name: s.name, job: s.job, owner: m.mainName, isSub: true, groupUid: m.uid });
          });
        }
      });
      Object.keys(custom).forEach(function (k) {
        if (custom[k]) out.push({ key: k, name: custom[k].name, job: 'etc', owner: '직접 추가', isSub: false, groupUid: '', custom: true });
      });
      return out;
    }

    function getSelected() {
      var out = [];
      store.members.forEach(function (m) {
        if (sel[m.uid]) out.push({ key: m.uid, name: m.mainName, job: m.mainJob, owner: m.mainName, isSub: false });
        if (includeSubs) {
          m.subs.forEach(function (s, i) {
            var k = m.uid + '#' + i;
            if (sel[k]) out.push({ key: k, name: s.name, job: s.job, owner: m.mainName, isSub: true });
          });
        }
      });
      Object.keys(custom).forEach(function (k) {
        if (sel[k] && custom[k]) out.push({ key: k, name: custom[k].name, job: 'etc', owner: '직접 추가', isSub: false });
      });
      return out;
    }

    function countGroups() {
      var n = 0;
      store.members.forEach(function (m) {
        if (sel[m.uid]) n++;
        if (includeSubs) m.subs.forEach(function (s, i) { if (sel[m.uid + '#' + i]) n++; });
      });
      Object.keys(custom).forEach(function (k) { if (sel[k]) n++; });
      return n;
    }

    function render() {
      if (!els.box) return;
      if (!store.members.length && !Object.keys(custom).length) {
        els.box.innerHTML = '<div class="pick-empty">아직 등록된 길드원이 없어요.<br>“📝 내 캐릭터” 탭에서 먼저 등록해 주세요.</div>';
      } else {
        var html = '';
        store.members.forEach(function (m) {
          var allKeys = [m.uid];
          if (includeSubs) m.subs.forEach(function (s, i) { allKeys.push(m.uid + '#' + i); });
          var allOn = allKeys.every(function (k) { return sel[k]; });
          var someOn = allKeys.some(function (k) { return sel[k]; });
          html += '<div class="pick-group">' +
            '<label class="pick-member"><input type="checkbox" data-grp="' + TG.esc(m.uid) + '"' + (allOn ? ' checked' : '') + ' data-some="' + (someOn && !allOn ? 1 : 0) + '">' +
            '<b>' + TG.esc(m.mainName) + '</b>' + TG.jobBadge(m.mainJob) +
            (m.role === 'master' ? '<span class="role-tag master">길마</span>' : m.role === 'submaster' ? '<span class="role-tag submaster">부길마</span>' : m.role === 'officer' ? '<span class="role-tag officer">간부</span>' : '') +
            '</label>';
          if (includeSubs && m.subs.length) {
            html += '<div class="pick-subs">' + m.subs.map(function (s, i) {
              var k = m.uid + '#' + i;
              return '<label class="pick-sub"><input type="checkbox" data-key="' + TG.esc(k) + '"' + (sel[k] ? ' checked' : '') + '>' +
                TG.esc(s.name) + TG.jobBadge(s.job) + '<span class="own">' + TG.esc(m.mainName) + '의 부캐</span></label>';
            }).join('') + '</div>';
          }
          html += '</div>';
        });
        Object.keys(custom).forEach(function (k) {
          if (!custom[k]) return;
          html += '<div class="pick-group"><label class="pick-member"><input type="checkbox" data-key="' + TG.esc(k) + '"' + (sel[k] ? ' checked' : '') + '>' +
            '<b>' + TG.esc(custom[k].name) + '</b><span class="own" style="font-size:10.5px;color:#64748b">직접 추가</span></label></div>';
        });
        els.box.innerHTML = html;
      }

      var chosen = getSelected();
      els.count.textContent = chosen.length + '명 선택';
      els.chips.innerHTML = chosen.length
        ? chosen.map(function (p, i) {
            return '<span class="chip' + (p.isSub ? ' sub' : '') + '">' + (i + 1) + '. ' + TG.esc(p.name) +
              (p.isSub ? '<small>' + TG.esc(p.owner) + ' 부캐</small>' : '') +
              '<span class="x" data-rm="' + TG.esc(p.key) + '">✕</span></span>';
          }).join('')
        : '<span class="hint">참가자를 골라 주세요. (미니게임은 2명 이상)</span>';

      /* 선택이나 명단 내용이 실제로 바뀰을 때만 게임 화면에 알림 (30초 폴링에 화면이 지워지지 않도록) */
      var sig = chosen.map(function (p) { return p.key; }).join('|') + '||' +
        store.members.map(function (m) { return m.uid + ':' + m.mainName + ':' + m.subs.length; }).join(',');
      if (sig !== lastSig) {
        lastSig = sig;
        listeners.forEach(function (fn) { try { fn(chosen); } catch (e) { console.warn(e); } });
      }
      persist();
    }

    function setGroup(uid, on) {
      var m = store.findMember(uid);
      if (!m) return;
      var keys = [m.uid];
      if (includeSubs) m.subs.forEach(function (s, i) { keys.push(m.uid + '#' + i); });
      keys.forEach(function (k) { if (on) sel[k] = 1; else delete sel[k]; });
    }

    function init() {
      els.box = document.getElementById('pickerBox');
      els.chips = document.getElementById('pickerChips');
      els.count = document.getElementById('pickerCount');
      els.includeSubs = document.getElementById('includeSubs');
      els.selAll = document.getElementById('selAllBtn');
      els.selNone = document.getElementById('selNoneBtn');
      els.customName = document.getElementById('customName');
      els.customAdd = document.getElementById('customAddBtn');

      load();
      els.includeSubs.checked = includeSubs;

      els.includeSubs.addEventListener('change', function () {
        includeSubs = els.includeSubs.checked;
        render();
      });
      els.selAll.addEventListener('click', function () {
        entries().forEach(function (e) { sel[e.key] = 1; });
        render();
        TG.toast(getSelected().length + '명 전체 선택', 'good');
      });
      els.selNone.addEventListener('click', function () {
        sel = {};
        render();
      });
      els.box.addEventListener('change', function (e) {
        var t = e.target;
        if (t.matches('input[data-grp]')) {
          setGroup(t.getAttribute('data-grp'), t.checked);
          render();
        } else if (t.matches('input[data-key]')) {
          var k = t.getAttribute('data-key');
          if (t.checked) sel[k] = 1; else delete sel[k];
          render();
        }
      });
      els.chips.addEventListener('click', function (e) {
        var x = e.target.closest('[data-rm]');
        if (!x) return;
        delete sel[x.getAttribute('data-rm')];
        render();
      });
      function addCustom() {
        var name = els.customName.value.trim();
        if (!name) { TG.toast('추가할 이름을 적어 주세요', 'bad'); return; }
        var key = 'c:' + name;
        custom[key] = { key: key, name: name };
        sel[key] = 1;
        els.customName.value = '';
        render();
        TG.toast('“' + name + '” 참가자로 추가했어요', 'good');
      }
      els.customAdd.addEventListener('click', addCustom);
      els.customName.addEventListener('keydown', function (e) {
        if (e.key === 'Enter') { e.preventDefault(); addCustom(); }
      });

      store.onRoster(function () { render(); });
      render();
    }

    return {
      init: init,
      render: render,
      getSelected: getSelected,
      subscribe: function (fn) { listeners.push(fn); return function () { listeners = listeners.filter(function (f) { return f !== fn; }); }; }
    };
  })();
  TG.picker = picker;

  /* ─────────────────────────────────────
     게임 등록 / 마운트
     ───────────────────────────────────── */
  TG.games = [];
  TG.registerGame = function (def) { TG.games.push(def); };

  var currentCleanup = null;
  var currentGame = '';

  function resultText(title, lines) { return TG.resultText(title, lines); }

  function mountGame(game) {
    var host = document.getElementById('gamePanel');
    if (!host) return;
    if (typeof currentCleanup === 'function') {
      try { currentCleanup(); } catch (e) { console.warn(e); }
    }
    currentCleanup = null;
    currentGame = game.id;

    var btns = document.querySelectorAll('.game-btn');
    for (var i = 0; i < btns.length; i++) btns[i].classList.toggle('active', btns[i].getAttribute('data-game') === game.id);

    host.innerHTML =
      '<div class="game-head">' +
        '<h2>' + game.emoji + ' ' + TG.esc(game.name) + '</h2>' +
        '<p>' + TG.esc(game.desc) + '</p>' +
      '</div>' +
      '<div class="game-body"></div>';

    var body = host.querySelector('.game-body');

    var ctx = {
      getParticipants: function (min) {
        var p = picker.getSelected();
        var need = min || 2;
        if (p.length < need) {
          TG.toast('참가자를 ' + need + '명 이상 골라 주세요 (지금 ' + p.length + '명)', 'bad');
          return null;
        }
        return p;
      },
      result: function (title, lines) {
        var text = resultText(title, lines);
        showResult(host, text, game, lines);
        return text;
      },
      resultBig: function (text) {
        showResult(host, text, game, null);
        return text;
      },
      onPicker: function (fn) {
        var un = picker.subscribe(fn);
        var prev = currentCleanup;
        currentCleanup = function () { un(); if (typeof prev === 'function') prev(); };
        return un;
      }
    };

    try {
      var cleanup = game.mount(body, ctx);
      if (typeof cleanup === 'function') {
        var prev2 = currentCleanup;
        currentCleanup = function () { cleanup(); if (typeof prev2 === 'function') prev2(); };
      }
    } catch (e) {
      console.error('game mount failed', e);
      body.innerHTML = '<div class="empty">게임을 여는 중 문제가 생겼어요. 새로고침 해 주세요.<br><small>' + TG.esc(e && e.message) + '</small></div>';
    }
  }

  function showResult(host, text, game, lines) {
    var box = host.querySelector('.game-result');
    if (!box) {
      box = document.createElement('div');
      box.className = 'game-result';
      box.innerHTML = '<div class="gr-head"><span>🏁 결과</span><button class="btn small" data-copy>📋 결과 복사</button></div><pre class="gr-text"></pre>';
      host.appendChild(box);
      box.querySelector('[data-copy]').addEventListener('click', function () {
        TG.copyText(box.querySelector('.gr-text').textContent).then(function (ok) {
          TG.toast(ok ? '결과를 복사했어요! 디코에 붙여넣으세요' : '복사 실패', ok ? 'good' : 'bad');
        });
      });
    }
    box.hidden = false;
    box.querySelector('.gr-text').textContent = text;

    /* 기록 저장 */
    store.addHistory({
      id: TG.uid('h'),
      ts: Date.now(),
      game: game.id,
      title: game.emoji + ' ' + game.name,
      text: text,
      who: (store.myUid() && store.findMember(store.myUid())) ? store.findMember(store.myUid()).mainName : ''
    }).catch(function (e) { console.warn('history save failed', e); });

    try { box.scrollIntoView({ behavior: 'smooth', block: 'nearest' }); } catch (_) {}
  }

  function init() {
    picker.init();
    var grid = document.getElementById('gameGrid');
    grid.innerHTML = TG.games.map(function (g) {
      return '<button class="game-btn" data-game="' + g.id + '">' +
        '<span class="em">' + g.emoji + '</span>' +
        '<span class="nm">' + TG.esc(g.name) + '</span>' +
        '<span class="dsc">' + TG.esc(g.short || '') + '</span>' +
      '</button>';
    }).join('');
    grid.addEventListener('click', function (e) {
      var btn = e.target.closest('.game-btn');
      if (!btn) return;
      var id = btn.getAttribute('data-game');
      var game = TG.games.filter(function (g) { return g.id === id; })[0];
      if (game) { TG.sfx.pop(); mountGame(game); }
    });
  }

  TG.gamesCore = { init: init, mountGame: mountGame, currentGame: function () { return currentGame; } };
})();
