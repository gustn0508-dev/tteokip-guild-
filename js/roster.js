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
    var subs = 0;
    members.forEach(function (m) {
      subs += m.subs.length;
    });
    els.statMembers.textContent = members.length;
    if (els.statMains) els.statMains.textContent = members.length;
    els.statSubs.textContent = subs;
  }

  function cardHtml(m) {
    var ql = query.toLowerCase();
    var mine = store.myUid() === m.uid;
    var canEdit = TG.canEdit(m);
    var isAdmin = TG.isAdmin();
    var roleCls = m.role === 'master' ? ' master' : m.role === 'submaster' ? ' submaster' : m.role === 'officer' ? ' officer' : '';
    var roleTag = m.role === 'master' ? '<span class="role-tag master">길마</span>'
      : m.role === 'submaster' ? '<span class="role-tag submaster">부길마</span>'
      : m.role === 'officer' ? '<span class="role-tag officer">간부</span>' : '';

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

    var actionsHtml = '';
    if (canEdit || isAdmin) {
      actionsHtml = '<div class="mc-actions">' +
        (canEdit ? '<button data-act="edit" data-uid="' + TG.esc(m.uid) + '">✏️ 수정</button>' : '') +
        (isAdmin ? '<button data-act="del" data-uid="' + TG.esc(m.uid) + '" class="del">🗑 삭제</button>' : '') +
        '</div>';
    } else {
      actionsHtml = '<p class="mc-locked">🔒 등록한 본인만 수정할 수 있어요</p>';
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
      actionsHtml +
    '</article>';
  }

  function render() {
    stats();
    paintAdminBtn();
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
      : '전체 ' + list.length + '명 · 내 항목은 ✏️ 수정으로 바로 고칠 수 있어요';
  }

  /* ══════════ 관리자(야동) 인증 — 삭제 권한 ══════════ */
  function paintAdminBtn() {
    if (!els.adminBtn) return;
    var on = TG.isAdmin();
    els.adminBtn.textContent = on ? '🔓 관리자' : '🔐 관리자';
    els.adminBtn.classList.toggle('emerald', on);
    els.adminBtn.title = on
      ? '관리자 모드 켜짐 · 삭제 버튼이 보여요'
      : '길드 관리자(야동) 인증 — 삭제 권한';
    if (TG.register && TG.register.refreshStatus) TG.register.refreshStatus();
  }

  /* 인증에 쓸 수 있는 PIN 해시 후보 (이 기기 설정값 + 명단의 야동 PIN) */
  function adminCandidates() {
    var out = [];
    var dev = store.adminPinHash();
    if (dev) out.push(dev);
    store.members.forEach(function (m) {
      if (m.mainName === TG.ADMIN_MAIN_NAME && m.pinHash) out.push(m.pinHash);
    });
    return out.filter(function (h, i, a) { return a.indexOf(h) === i; });
  }

  function askAdminPin(cands, msg) {
    return TG.modal({
      title: '🔐 관리자 인증',
      message: msg || '삭제는 길드 관리자(야동)만 할 수 있어요.\n관리자 PIN 4자리를 넣어 주세요.',
      input: true, password: true, maxLength: 4, okText: '인증', placeholder: '••••'
    }).then(function (r) {
      if (!r.ok) return false;
      if (!/^\d{4}$/.test(r.value)) {
        TG.toast('PIN은 숫자 4자리예요', 'bad');
        return askAdminPin(cands, '4자리 숫자를 넣어 주세요.');
      }
      return TG.hashPin(r.value).then(function (h) {
        if (cands.indexOf(h) >= 0) return true;
        return askAdminPin(cands, 'PIN이 맞지 않아요. 다시 넣어 주세요.');
      });
    });
  }

  function askNewAdminPin(msg) {
    return TG.modal({
      title: '🔐 관리자 PIN 만들기',
      message: msg || '아직 관리자 PIN이 없어요. 이 기기에서 쓸 관리자 PIN 4자리를 정해 주세요.\n(명단의 “야동” 항목에 PIN이 있으면 그 PIN도 인증에 쓸 수 있어요)',
      input: true, password: true, maxLength: 4, okText: '저장', placeholder: '••••'
    }).then(function (r) {
      if (!r.ok) return false;
      if (!/^\d{4}$/.test(r.value)) {
        TG.toast('PIN은 숫자 4자리예요', 'bad');
        return askNewAdminPin('4자리 숫자를 넣어 주세요.');
      }
      return TG.hashPin(r.value).then(function (h) {
        store.setAdminPinHash(h);
        return true;
      });
    });
  }

  function adminLogin() {
    if (store.adminSession()) {
      store.setAdminSession(false);
      TG.toast('관리자 모드를 껐어요');
      paintAdminBtn();
      render();
      return;
    }
    if (store.ownsAdminMain()) {
      TG.toast('이 기기는 “' + TG.ADMIN_MAIN_NAME + '” 항목을 등록해서 관리자 권한이 켜져 있어요', 'good');
      return;
    }
    var cands = adminCandidates();
    var p = cands.length ? askAdminPin(cands) : askNewAdminPin();
    p.then(function (ok) {
      if (!ok) return;
      store.setAdminSession(true);
      TG.toast('관리자 인증 완료 · 삭제 버튼이 열렸어요', 'good');
      TG.sfx.win();
      paintAdminBtn();
      render();
    });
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
    els.statMains = $('statMains');
    els.statSubs = $('statSubs');
    els.searchInput = $('searchInput');
    els.searchClear = $('searchClear');
    els.sortSel = $('sortSel');
    els.rosterHint = $('rosterHint');
    els.copyBtn = $('copyRosterBtn');
    els.adminBtn = $('adminBtn');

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
        if (btn.getAttribute('data-act') === 'edit') {
          TG.loadMemberIntoForm(uid);
        } else {
          /* 삭제는 길드 관리자(야동) 전용 */
          if (!TG.isAdmin()) {
            TG.toast('삭제는 길드 관리자(야동)만 할 수 있어요', 'bad');
            return;
          }
          TG.deleteMemberFromForm(uid);
        }
        return;
      }
      var card = e.target.closest('.member-card');
      if (card && !e.target.closest('button')) {
        /* 카드 본문을 누르면 수정으로 */
        TG.loadMemberIntoForm(card.getAttribute('data-uid'));
      }
    });

    if (els.adminBtn) els.adminBtn.addEventListener('click', adminLogin);

    store.onRoster(render);
    render();
  }

  TG.roster = { init: init, render: render };
})();
