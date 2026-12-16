/* ═══════════════════════════════════════════
   roster.js — 길드원 명단 (검색 · 통계 · 수정/삭제)
   ═══════════════════════════════════════════ */
(function () {
  var TG = window.TG;
  var store = TG.store;

  var els = {};
  var query = '';
  var sortMode = 'recent';

  function $(id) { return document.getElementById(id); }

  function highlight(text, q) {
    var safe = TG.esc(text);
    if (!q) return safe;
    var idx = text.toLowerCase().indexOf(q);
    if (idx < 0) return safe;
    var before = TG.esc(text.slice(0, idx));
    var hit = TG.esc(text.slice(idx, idx + q.length));
    var after = TG.esc(text.slice(idx + q.length));
    return before + '<mark>' + hit + '</mark>' + after;
  }

  function matches(m, q) {
    if (!q) return { hit: true, why: '' };
    var ql = q.toLowerCase();
    if (m.mainName.toLowerCase().indexOf(ql) >= 0) return { hit: true, why: 'main' };
    if (TG.jobName(m.mainJob).toLowerCase().indexOf(ql) >= 0) return { hit: true, why: 'mainjob' };
    for (var i = 0; i < m.subs.length; i++) {
      if (m.subs[i].name.toLowerCase().indexOf(ql) >= 0) return { hit: true, why: 'sub', sub: m.subs[i] };
      if (TG.jobName(m.subs[i].job).toLowerCase().indexOf(ql) >= 0) return { hit: true, why: 'subjob' };
    }
    return { hit: false, why: '' };
  }

  function stats() {
    var members = store.members;
    var chars = 0, subs = 0, jobs = {};
    members.forEach(function (m) {
      chars += 1 + m.subs.length;
      subs += m.subs.length;
      jobs[m.mainJob || 'etc'] = 1;
      m.subs.forEach(function (s) { jobs[s.job || 'etc'] = 1; });
    });
    els.statMembers.textContent = members.length;
    els.statChars.textContent = chars;
    els.statSubs.textContent = subs;
    els.statJobs.textContent = Object.keys(jobs).length;
  }

  function cardHtml(m) {
    var ql = query.toLowerCase();
    var mine = store.myUid() === m.uid;
    var roleCls = m.role === 'master' ? ' master' : m.role === 'submaster' ? ' submaster' : m.role === 'officer' ? ' officer' : '';
    var roleTag = m.role === 'master' ? '<span class="role-tag master">👑 길마</span>'
      : m.role === 'submaster' ? '<span class="role-tag submaster">⭐ 부길마</span>'
      : m.role === 'officer' ? '<span class="role-tag officer">🛡️ 간부</span>' : '';

    var subsHtml = '';
    if (m.subs.length) {
      subsHtml = '<ul class="mc-subs">' + m.subs.map(function (s) {
        return '<li class="mc-sub"><span class="dot"></span>' +
          '<span class="nm">' + highlight(s.name, ql) + '</span>' +
          TG.jobBadge(s.job) + '</li>';
      }).join('') + '</ul>';
    } else {
      subsHtml = '<p class="mc-empty">등록된 부캐 없음</p>';
    }

    var info = matches(m, query);
    var matchNote = '';
    if (query && info.why === 'sub') {
      matchNote = '<p class="mc-match">🔍 부캐 “' + TG.esc(info.sub.name) + '” 검색됨 → <b>' + TG.esc(m.mainName) + '</b> 본캐 소속</p>';
    } else if (query && (info.why === 'subjob' || info.why === 'mainjob')) {
      matchNote = '<p class="mc-match">🔍 ' + TG.esc(TG.jobName(info.why === 'mainjob' ? m.mainJob : query)) + ' 직업으로 찾음</p>';
    }

    return '<article class="member-card role-' + (m.role || 'member') + roleCls + (mine ? ' mine' : '') + '" data-uid="' + TG.esc(m.uid) + '">' +
      '<div class="mc-head">' +
        roleTag +
        '<span class="mc-name">' + highlight(m.mainName, ql) + '</span>' +
        TG.jobBadge(m.mainJob) +
        (mine ? '<span class="mc-owner-tag">내 항목</span>' : '') +
        (m.pinHash ? '<span title="PIN 잠금">🔒</span>' : '') +
      '</div>' +
      subsHtml +
      matchNote +
      '<div class="mc-actions">' +
        '<button data-act="edit" data-uid="' + TG.esc(m.uid) + '">✏️ 수정</button>' +
        '<button data-act="del" data-uid="' + TG.esc(m.uid) + '" class="del">🗑 삭제</button>' +
      '</div>' +
    '</article>';
  }

  function render() {
    stats();
    var list = store.members.slice();
    var q = query.trim();
    var shown = list.filter(function (m) { return matches(m, q).hit; });

    if (sortMode === 'name') {
      shown.sort(function (a, b) { return a.mainName.localeCompare(b.mainName, 'ko'); });
    } else if (sortMode === 'chars') {
      shown.sort(function (a, b) { return (b.subs.length + 1) - (a.subs.length + 1); });
    } else {
      shown.sort(function (a, b) { return (b.upd || b.ts || 0) - (a.upd || a.ts || 0); });
    }

    if (!list.length) {
      els.rosterList.innerHTML = '<div class="empty" style="grid-column:1/-1"><span class="big">📝</span>' +
        '아직 등록된 길드원이 없어요.<br>“📝 내 캐릭터” 탭에서 본캐와 부캐를 등록해 보세요!</div>';
      els.rosterHint.textContent = '';
      return;
    }
    if (!shown.length) {
      els.rosterList.innerHTML = '<div class="empty" style="grid-column:1/-1"><span class="big">🔍</span>' +
        '“' + TG.esc(q) + '” 검색 결과가 없어요.<br>본캐·부캐 닉네임 또는 직업(전사·마법사…)으로 검색해 보세요.</div>';
      els.rosterHint.textContent = '';
      return;
    }
    els.rosterList.innerHTML = shown.map(cardHtml).join('');
    els.rosterHint.textContent = q
      ? '검색 결과 ' + shown.length + '명 / 전체 ' + list.length + '명'
      : '전체 ' + list.length + '명 · 카드를 눌러 바로 수정할 수 있어요';
  }

  function rosterText() {
    var list = store.members.slice().sort(function (a, b) { return (a.ts || 0) - (b.ts || 0); });
    var lines = [];
    var chars = list.reduce(function (n, m) { return n + 1 + m.subs.length; }, 0);
    lines.push('🎉 떡잎방범대 길드 명단');
    lines.push('🕐 ' + TG.fmtTime(Date.now()));
    lines.push('👥 길드원 ' + list.length + '명 · 캐릭터 ' + chars + '개');
    lines.push('');
    list.forEach(function (m) {
      var role = m.role === 'master' ? ' [길마]' : m.role === 'submaster' ? ' [부길마]' : m.role === 'officer' ? ' [간부]' : '';
      lines.push('👑 ' + m.mainName + ' (' + TG.jobName(m.mainJob) + ')' + role);
      m.subs.forEach(function (s, i) {
        var last = i === m.subs.length - 1;
        lines.push((last ? '  └ ' : '  ├ ') + s.name + ' (' + TG.jobName(s.job) + ')');
      });
    });
    return lines.join('\n');
  }

  function init() {
    els.rosterList = $('rosterList');
    els.statMembers = $('statMembers');
    els.statChars = $('statChars');
    els.statSubs = $('statSubs');
    els.statJobs = $('statJobs');
    els.searchInput = $('searchInput');
    els.searchClear = $('searchClear');
    els.sortSel = $('sortSel');
    els.rosterHint = $('rosterHint');
    els.copyBtn = $('copyRosterBtn');

    var t = null;
    els.searchInput.addEventListener('input', function () {
      query = els.searchInput.value;
      els.searchClear.hidden = !query;
      clearTimeout(t);
      t = setTimeout(render, 120);
    });
    els.searchClear.addEventListener('click', function () {
      els.searchInput.value = '';
      query = '';
      els.searchClear.hidden = true;
      render();
    });
    els.sortSel.addEventListener('change', function () {
      sortMode = els.sortSel.value;
      render();
    });
    els.copyBtn.addEventListener('click', function () {
      if (!store.members.length) { TG.toast('복사할 명단이 없어요', 'bad'); return; }
      TG.copyText(rosterText()).then(function (ok) {
        TG.toast(ok ? '명단을 복사했어요! 디코에 붙여넣으세요' : '복사 실패 — 길게 눌러 직접 복사해 주세요', ok ? 'good' : 'bad');
      });
    });

    els.rosterList.addEventListener('click', function (e) {
      var btn = e.target.closest('button[data-act]');
      if (btn) {
        var uid = btn.getAttribute('data-uid');
        if (btn.getAttribute('data-act') === 'edit') TG.loadMemberIntoForm(uid);
        else TG.deleteMemberFromForm(uid);
        return;
      }
      var card = e.target.closest('.member-card');
      if (card && !e.target.closest('button')) {
        /* 카드 본문을 누르면 수정으로 */
        TG.loadMemberIntoForm(card.getAttribute('data-uid'));
      }
    });

    store.onRoster(render);
    render();
  }

  TG.roster = { init: init, render: render };
})();
