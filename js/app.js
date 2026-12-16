/* ═══════════════════════════════════════════
   app.js — 탭 이동 · 초기화 · 오류 표시
   ═══════════════════════════════════════════ */
(function () {
  var TG = window.TG;
  var currentTab = 'register';

  function showTab(name) {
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
    if (name === 'games' && TG.picker) TG.picker.render();
    if (name === 'history' && TG.historyTab) TG.historyTab.render();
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
    try { TG.gamesCore.init(); } catch (e) { console.error('games init', e); window.__errors.push('games: ' + e.message); }
    try { TG.historyTab.init(); } catch (e) { console.error('history init', e); window.__errors.push('history: ' + e.message); }

    document.getElementById('tabs').addEventListener('click', function (e) {
      var tab = e.target.closest('.tab');
      if (tab) { showTab(tab.getAttribute('data-tab')); TG.scrollTop(); }
    });

    var hash = (location.hash || '').replace('#', '');
    if (['register', 'roster', 'games', 'history'].indexOf(hash) >= 0) showTab(hash);

    TG.app.showTab = showTab;
    window.addEventListener('hashchange', function () {
      var h = (location.hash || '').replace('#', '');
      if (['register', 'roster', 'games', 'history'].indexOf(h) >= 0 && h !== currentTab) showTab(h);
    });
  }

  TG.app = { showTab: showTab };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})();
