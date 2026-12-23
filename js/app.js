/* ═══════════════════════════════════════════
   app.js — 탭 이동 · 초기화 · 오류 표시
   ═══════════════════════════════════════════ */
(function () {
  var TG = window.TG;
  var VALID_TABS = ['register', 'roster', 'stats', 'calc'];
  var currentTab = 'register';

  function isValidTab(name) { return VALID_TABS.indexOf(name) >= 0; }

  function showTab(name) {
    /* 옛 해시(#games, #history 등)나 모르는 값은 내 캐릭터 탭으로 안전하게 돌린다 */
    if (!isValidTab(name)) name = 'register';
    currentTab = name;
    var tabs = document.querySelectorAll('.tab');
    for (var i = 0; i < tabs.length; i++) {
      tabs[i].classList.toggle('active', tabs[i].getAttribute('data-tab') === name);
    }
    var panels = document.querySelectorAll('.panel');
    for (var j = 0; j < panels.length; j++) {
      panels[j].classList.toggle('active', panels[j].id === 'panel-' + name);
    }
    try {
      if (window.location.hash !== '#' + name) history.replaceState(null, '', '#' + name);
    } catch (_) {}
    if (name === 'roster' && TG.roster) TG.roster.render();
    if (name === 'stats' && TG.stats) TG.stats.render();
    if (name === 'calc' && TG.calc) TG.calc.render();
    if (name === 'register' && TG.register) TG.register.refreshStatus();
  }
  TG.showTab = showTab;

  function initSfx() {
    var btn = document.getElementById('sfxBtn');
    function paint() {
      btn.textContent = TG.sfx.isOn() ? '🔊' : '🔇';
      btn.classList.toggle('muted', !TG.sfx.isOn());
    }
    paint();
    btn.addEventListener('click', function () {
      TG.sfx.toggle();
      paint();
      TG.toast(TG.sfx.isOn() ? '효과음 켜짐' : '효과음 꺼짐', null, 1200);
    });
  }

  function initErrorBadge() {
    var badge = document.createElement('div');
    badge.className = 'err-badge';
    document.body.appendChild(badge);
    function paint() {
      var n = window.__errors.length;
      if (!n) { badge.style.display = 'none'; return; }
      badge.style.display = 'block';
      badge.textContent = '⚠ JS 오류 ' + n + '건 (눌러서 보기)';
    }
    badge.addEventListener('click', function () {
      TG.modal({ title: 'JS 오류 ' + window.__errors.length + '건', message: window.__errors.slice(-8).join('\n') || '없음', hideCancel: true, okText: '닫기' });
    });
    setInterval(paint, 1500);
    paint();
  }

  function boot() {
    initErrorBadge();
    initSfx();

    TG.store.init();

    try { TG.register.init(); } catch (e) { console.error('register init', e); window.__errors.push('register: ' + e.message); }
    try { TG.roster.init(); } catch (e) { console.error('roster init', e); window.__errors.push('roster: ' + e.message); }
    try { TG.stats.init(); } catch (e) { console.error('stats init', e); window.__errors.push('stats: ' + e.message); }
    try { TG.calc.init(); } catch (e) { console.error('calc init', e); window.__errors.push('calc: ' + e.message); }

    document.getElementById('tabs').addEventListener('click', function (e) {
      var tab = e.target.closest('.tab');
      if (tab) { showTab(tab.getAttribute('data-tab')); TG.scrollTop(); }
    });

    /* 처음 들어온 해시가 register/roster/stats/calc면 그 탭, 모르는 값이면 register로 fallback */
    var hash = (location.hash || '').replace('#', '');
    showTab(isValidTab(hash) ? hash : 'register');

    TG.app.showTab = showTab;
    window.addEventListener('hashchange', function () {
      var h = (location.hash || '').replace('#', '');
      if (isValidTab(h) && h !== currentTab) showTab(h);
      else if (!isValidTab(h) && h !== currentTab) showTab('register');
    });
  }

  TG.app = { showTab: showTab };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})();
