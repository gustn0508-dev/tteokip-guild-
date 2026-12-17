/* ═══════════════════════════════════════════
   register.js — 내 캐릭터 등록 / 수정 (본캐 + 부캐 20칸)
   ═══════════════════════════════════════════ */
(function () {
  var TG = window.TG;
  var store = TG.store;

  var DEFAULT_SUBS = 1;
  var MAX_SUBS = 60;

  var els = {};
  var saving = false;
  var editingUid = '';

  function $(id) { return document.getElementById(id); }

  function jobOptions(selected) {
    return TG.JOBS.map(function (j) {
      return '<option value="' + j.id + '"' + (j.id === selected ? ' selected' : '') + '>' +
        j.emoji + ' ' + j.name + '</option>';
    }).join('');
  }

  function makeSubRow(idx, data) {
    var row = document.createElement('div');
    row.className = 'sub-row';
    row.innerHTML =
      '<span class="idx">' + idx + '</span>' +
      '<input class="sub-name" type="text" maxlength="20" placeholder="부캐 닉네임" autocomplete="off" spellcheck="false">' +
      '<span class="job-wrap">' +
        '<input class="sub-job" type="text" maxlength="20" list="jobSuggestList" placeholder="직업" autocomplete="off" spellcheck="false">' +
        '<button type="button" class="job-pick-btn" aria-label="직업 목록에서 고르기" title="직업 목록">▾</button>' +
      '</span>' +
      '<button type="button" class="row-del" title="이 칸 삭제">✕</button>';
    var nameEl = row.querySelector('.sub-name');
    var jobEl = row.querySelector('.sub-job');
    if (data && data.name) {
      nameEl.value = data.name;
      row.classList.add('filled');
    }
    if (data && data.job) {
      jobEl.value = TG.jobName(data.job);
    }
    nameEl.addEventListener('input', function () {
      row.classList.toggle('filled', !!nameEl.value.trim());
      updateCount();
    });
    row.querySelector('.row-del').addEventListener('click', function () {
      if (els.subList.children.length > 1) {
        row.remove();
        renumber();
        updateCount();
      } else {
        nameEl.value = '';
        jobEl.value = '';
        row.classList.remove('filled');
        updateCount();
        nameEl.focus();
      }
    });
    return row;
  }

  function addRow(data) {
    if (els.subList.children.length >= MAX_SUBS) {
      TG.toast('부캐 칸은 최대 ' + MAX_SUBS + '개까지 만들 수 있어요', 'bad');
      return;
    }
    els.subList.appendChild(makeSubRow(els.subList.children.length + 1, data));
    renumber();
    updateCount();
  }

  /* ══════════ 직업 선택 팝업 (15개 세부 직업 · 아이폰 datalist 대체) ══════════ */
  var JOB_GROUPS = [
    { key: 'warrior', name: '전사',   jobs: ['히어로', '팔라딘', '다크나이트', '아란'] },
    { key: 'archer',  name: '궁수',   jobs: ['신궁', '보우마스터'] },
    { key: 'mage',    name: '마법사', jobs: ['불독', '썬콜', '비숍', '에반'] },
    { key: 'pirate',  name: '해적',   jobs: ['바이퍼', '캡틴'] },
    { key: 'thief',   name: '도적',   jobs: ['듀얼블레이드', '섀도어', '나이트로드'] }
  ];
  var jobPick = { el: null, box: null, groups: null, target: null };

  function buildJobPick() {
    if (jobPick.el) return;
    jobPick.el = $('jobPick');
    if (!jobPick.el) return;
    jobPick.box = jobPick.el.querySelector('.jobpick-box');
    jobPick.groups = $('jobPickGroups');
    jobPick.groups.innerHTML = JOB_GROUPS.map(function (g) {
      return '<div class="jobpick-group">' +
        '<span class="jobpick-glabel jg-' + g.key + '">' + g.name + '</span>' +
        '<div class="jobpick-btns">' +
        g.jobs.map(function (name) {
          return '<button type="button" class="jobpick-btn jb-' + g.key + '" data-job="' + TG.esc(name) + '">' + TG.esc(name) + '</button>';
        }).join('') +
        '</div></div>';
    }).join('');

    jobPick.el.addEventListener('click', function (e) {
      if (e.target.closest('[data-jobclose]')) { closeJobPick(); return; }
      var jb = e.target.closest('.jobpick-btn');
      if (jb) { applyJob(jb.getAttribute('data-job')); }
    });
    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape' && isJobPickOpen()) { e.preventDefault(); closeJobPick(); }
    });
    window.addEventListener('resize', placeJobPick);
    window.addEventListener('scroll', placeJobPick, true);
  }

  function isJobPickOpen() { return !!(jobPick.el && !jobPick.el.hidden); }

  function placeJobPick() {
    if (!isJobPickOpen()) return;
    var vw = window.innerWidth, vh = window.innerHeight;
    var sheet = vw <= 560;
    jobPick.el.classList.toggle('sheet', sheet);
    if (sheet) {
      jobPick.box.style.top = ''; jobPick.box.style.left = ''; jobPick.box.style.width = '';
      return;
    }
    var anchor = jobPick.target.getBoundingClientRect();
    var w = Math.min(360, vw - 20);
    jobPick.box.style.width = w + 'px';
    var h = jobPick.box.offsetHeight || 320;
    var top = anchor.bottom + 8;
    if (top + h > vh - 10) top = Math.max(10, anchor.top - h - 8);
    var left = Math.min(Math.max(10, anchor.left), vw - w - 10);
    jobPick.box.style.top = Math.round(top) + 'px';
    jobPick.box.style.left = Math.round(left) + 'px';
  }

  function openJobPick(input) {
    buildJobPick();
    if (!jobPick.el || !input) return;
    jobPick.target = input;
    var cur = String(input.value || '').trim();
    var btns = jobPick.groups.querySelectorAll('.jobpick-btn');
    for (var i = 0; i < btns.length; i++) {
      var on = btns[i].getAttribute('data-job') === cur;
      btns[i].classList.toggle('on', on);
      btns[i].setAttribute('aria-pressed', on ? 'true' : 'false');
    }
    jobPick.el.hidden = false;
    placeJobPick();
    try { jobPick.box.scrollTop = 0; } catch (_) {}
  }

  function closeJobPick() {
    if (!jobPick.el) return;
    jobPick.el.hidden = true;
    jobPick.el.classList.remove('sheet');
    jobPick.target = null;
  }

  function applyJob(name) {
    var input = jobPick.target;
    closeJobPick();
    if (!input || !name) return;
    input.value = name;
    try { input.dispatchEvent(new Event('input', { bubbles: true })); } catch (_) {}
    if (TG.sfx && TG.sfx.pop) TG.sfx.pop();
  }

  /* ▾ 버튼은 나중에 생기는 부캐 칸에도 붙으므로 문서 단위로 받는다 */
  document.addEventListener('click', function (e) {
    var btn = e.target.closest('.job-pick-btn');
    if (!btn) return;
    e.preventDefault();
    var wrap = btn.parentNode;
    var input = wrap ? wrap.querySelector('input') : null;
    if (!input) return;
    if (isJobPickOpen() && jobPick.target === input) { closeJobPick(); return; }
    openJobPick(input);
  });

  function renumber() {
    var rows = els.subList.querySelectorAll('.sub-row');
    for (var i = 0; i < rows.length; i++) rows[i].querySelector('.idx').textContent = i + 1;
  }

  function updateCount() {
    var rows = els.subList.querySelectorAll('.sub-row');
    var filled = collectSubs().length;
    els.subCount.textContent = filled + '명 입력 · ' + rows.length + '칸';
  }

  function collectSubs() {
    var out = [];
    var rows = els.subList.querySelectorAll('.sub-row');
    for (var i = 0; i < rows.length; i++) {
      var name = rows[i].querySelector('.sub-name').value.trim();
      if (!name) continue;
      out.push({ name: name, job: rows[i].querySelector('.sub-job').value });
    }
    return out;
  }

  function buildRows(subs) {
    els.subList.innerHTML = '';
    var list = subs && subs.length ? subs.slice() : [];
    var total = Math.max(DEFAULT_SUBS, list.length);
    for (var i = 0; i < total; i++) els.subList.appendChild(makeSubRow(i + 1, list[i] || null));
    renumber();
    updateCount();
  }

  function setStatus(text, cls) {
    els.myStatus.textContent = text;
    els.myStatus.className = 'hint' + (cls ? ' ' + cls : '');
  }

  function refreshStatus() {
    paintPerms();
    var uid = store.myUid();
    var m = uid ? store.findMember(uid) : null;
    if (!m) {
      setStatus('아직 등록 안 됨');
      els.clearPinWrap.hidden = true;
      return;
    }
    var roleTxt = m.role === 'master' ? ' [길마]' : m.role === 'submaster' ? ' [부길마]' : m.role === 'officer' ? ' [간부]' : '';
    setStatus('등록됨: ' + m.mainName + roleTxt + ' · 본캐 1 + 부캐 ' + m.subs.length + ' · ' + TG.fmtAgo(m.upd || m.ts));
    els.clearPinWrap.hidden = !m.pinHash;
    els.clearPinChk.checked = false;
  }

  function fillForm(m) {
    editingUid = m ? m.uid : '';
    els.mainName.value = m ? m.mainName : '';
    els.mainJob.value = m ? (m.mainJob ? TG.jobName(m.mainJob) : '') : '';
    els.roleSel.value = m ? (m.role || 'member') : 'member';
    els.pinInput.value = '';
    els.pinInput.placeholder = m && m.pinHash ? '새 PIN을 넣으면 바뀌어요 (비우면 유지)' : '비우면 이 기기에서만 수정 가능';
    els.clearPinWrap.hidden = !(m && m.pinHash);
    els.clearPinChk.checked = false;
    buildRows(m ? m.subs : []);
    els.deleteBtn.disabled = !m;
    paintPerms();
  }

  function clearForm() {
    editingUid = '';
    els.mainName.value = '';
    els.mainJob.value = '';
    els.roleSel.value = 'member';
    els.pinInput.value = '';
    els.pinInput.placeholder = '비우면 이 기기에서만 수정 가능';
    els.clearPinWrap.hidden = true;
    els.clearPinChk.checked = false;
    buildRows([]);
    els.deleteBtn.disabled = true;
    els.saveHint.textContent = '';
    paintPerms();
  }

  /* ── 권한에 따른 버튼 노출 (삭제는 관리자만) ── */
  function paintPerms() {
    if (!els.deleteBtn) return;
    var admin = TG.isAdmin();
    els.deleteBtn.hidden = !admin;
    if (els.deleteNote) els.deleteNote.hidden = admin;
  }

  /* ── PIN 확인 ── */
  TG.verifyPin = function (member) {
    if (!member) return Promise.resolve(false);
    /* 이 기기에서 등록한 본인 항목이면 PIN 없이 통과 */
    if (store.ownHas(member.uid) || store.myUid() === member.uid) return Promise.resolve(true);
    /* PIN이 없으면 등록한 본인만 수정 가능 — 다른 기기에서는 통과 불가 */
    if (!member.pinHash) return Promise.resolve(false);

    function ask(msg) {
      return TG.modal({
        title: '🔒 PIN 입력', message: msg,
        input: true, password: true, maxLength: 4, okText: '확인', placeholder: '••••'
      }).then(function (r) {
        if (!r.ok) return false;
        if (!/^\d{4}$/.test(r.value)) {
          TG.toast('PIN은 숫자 4자리예요', 'bad');
          return ask('4자리 숫자를 넣어 주세요.');
        }
        return TG.hashPin(r.value).then(function (h) {
          if (h === member.pinHash) { store.ownAdd(member.uid); return true; }
          return ask('PIN이 맞지 않아요. 다시 넣어 주세요.');
        });
      });
    }
    return ask('“' + member.mainName + '” 님의 항목은 PIN으로 잠겨 있어요.\n4자리 PIN을 넣어 주세요.');
  };

  /* ── 다른 사람 항목 불러오기(명단 탭에서 수정 누를 때) ── */
  TG.loadMemberIntoForm = function (uid) {
    var m = store.findMember(uid);
    if (!m) { TG.toast('항목을 찾을 수 없어요', 'bad'); return; }
    if (!TG.canEdit(m)) {
      TG.toast('등록한 본인만 수정할 수 있어요', 'bad');
      return;
    }
    TG.verifyPin(m).then(function (ok) {
      if (!ok) { TG.toast('등록한 본인만 수정할 수 있어요', 'bad'); return; }
      fillForm(m);
      store.setMyUid(m.uid);
      refreshStatus();
      els.saveHint.textContent = '✏️ “' + m.mainName + '” 항목을 불러왔어요. 고친 뒤 저장을 눌러 주세요.';
      TG.app.showTab('register');
      TG.scrollTop();
    });
  };

  TG.deleteMemberFromForm = function (uid) {
    /* 삭제는 길드 관리자(야동) 전용 */
    if (!TG.isAdmin()) {
      TG.toast('삭제는 길드 관리자(야동)만 할 수 있어요', 'bad');
      return Promise.resolve(false);
    }
    var m = store.findMember(uid);
    if (!m) { TG.toast('항목을 찾을 수 없어요', 'bad'); return Promise.resolve(false); }
    return TG.modal({
      title: '🗑 명단에서 삭제',
      message: '“' + m.mainName + '” 님의 본캐와 부캐 ' + m.subs.length + '개를 명단에서 지울까요?\n지우면 되돌릴 수 없어요.',
      okText: '삭제', danger: true
    }).then(function (r) {
      if (!r.ok) return false;
      return store.removeMember(uid).then(function () {
        store.ownRemove(uid);
        if (editingUid === uid) clearForm();
        refreshStatus();
        TG.toast('명단에서 삭제했어요');
        return true;
      }).catch(function (e) {
        console.warn(e);
        TG.toast('삭제 실패: ' + ((e && e.message) || '연결을 확인해 주세요'), 'bad');
        return false;
      });
    });
  };

  /* ── 저장 ── */
  function save() {
    if (saving) return;
    var mainName = els.mainName.value.trim();
    if (!mainName) {
      TG.toast('본캐 닉네임을 적어 주세요', 'bad');
      els.mainName.focus();
      return;
    }
    /* 남의 항목은 PIN/본인 확인 전에는 저장 불가 */
    if (editingUid) {
      var target = store.findMember(editingUid);
      if (target && !TG.canEdit(target)) {
        TG.toast('등록한 본인만 수정할 수 있어요', 'bad');
        return;
      }
    }
    var subs = collectSubs();
    var seen = {};
    for (var i = 0; i < subs.length; i++) {
      if (seen[subs[i].name]) {
        TG.toast('부캐 닉네임 “' + subs[i].name + '” 이 두 번 들어 있어요', 'bad');
        return;
      }
      seen[subs[i].name] = 1;
    }
    if (seen[mainName]) {
      TG.toast('본캐 닉네임이 부캐 칸에도 들어 있어요. 부캐 칸에서 빼 주세요', 'bad');
      return;
    }

    var pin = els.pinInput.value.trim();
    if (pin && !/^\d{4}$/.test(pin)) {
      TG.toast('PIN은 숫자 4자리로 넣어 주세요', 'bad');
      els.pinInput.focus();
      return;
    }

    var existing = editingUid ? store.findMember(editingUid) : null;
    var uid = existing ? existing.uid : TG.uid('m');

    var pinHashP;
    if (els.clearPinChk.checked && !pin) pinHashP = Promise.resolve('');
    else if (pin) pinHashP = TG.hashPin(pin);
    else pinHashP = Promise.resolve(existing ? existing.pinHash : '');

    saving = true;
    els.saveBtn.disabled = true;
    els.saveBtn.textContent = '⏳ 저장 중…';

    function write() {
      pinHashP.then(function (pinHash) {
        var member = {
          uid: uid,
          mainName: mainName,
          mainJob: els.mainJob.value,
          subs: subs,
          role: els.roleSel.value,
          pinHash: pinHash,
          ts: existing ? (existing.ts || Date.now()) : Date.now(),
          upd: Date.now()
        };
        return store.saveMember(member).then(function () {
          store.setMyUid(uid);
          store.ownAdd(uid);
          editingUid = uid;
          refreshStatus();
          els.saveHint.textContent = '✅ ' + TG.fmtTime(Date.now()) + ' 저장 완료';
          TG.toast('명단에 저장했어요! 길드원 모두에게 보여요', 'good');
          TG.sfx.win();
          setTimeout(function () {
            if (typeof TG.showTab === 'function') TG.showTab('roster');
          }, 350);
        });
      }).catch(function (e) {
        console.warn('save failed', e);
        TG.toast('저장 실패: ' + ((e && e.message) || '연결을 확인해 주세요'), 'bad');
      }).then(function () {
        saving = false;
        els.saveBtn.disabled = false;
        els.saveBtn.textContent = '💾 명단에 등록 / 수정';
      });
    }

    /* 같은 본캐가 이미 있으면 한 번 물어보기 */
    var dup = store.members.filter(function (m) {
      return m.mainName === mainName && (!existing || m.uid !== existing.uid);
    })[0];
    if (dup) {
      TG.modal({
        title: '이미 등록된 본캐',
        message: '“' + mainName + '” 본캐가 이미 명단에 있어요.\n같은 사람이면 “길드원 명단”에서 ✏️ 수정을 눌러 주세요.\n그래도 새로 등록할까요?',
        okText: '새로 등록'
      }).then(function (r) {
        if (r.ok) write();
        else { saving = false; els.saveBtn.disabled = false; els.saveBtn.textContent = '💾 명단에 등록 / 수정'; }
      });
    } else {
      write();
    }
  }

  /* ── 초기화 ── */
  function init() {
    els.mainName = $('mainName');
    els.mainJob = $('mainJob');
    els.roleSel = $('roleSel');
    els.pinInput = $('pinInput');
    els.clearPinWrap = $('clearPinWrap');
    els.clearPinChk = $('clearPinChk');
    els.subList = $('subList');
    els.subCount = $('subCount');
    els.saveBtn = $('saveBtn');
    els.resetBtn = $('resetBtn');
    els.deleteBtn = $('deleteBtn');
    els.addSubBtn = $('addSubBtn');
    els.myStatus = $('myStatus');
    els.saveHint = $('saveHint');
    els.deleteNote = $('deleteNote');

    buildRows([]);

    els.addSubBtn.addEventListener('click', function () { addRow(null); });
    els.saveBtn.addEventListener('click', save);
    els.resetBtn.addEventListener('click', function () {
      clearForm();
      TG.toast('입력 칸을 비웠어요 (명단은 그대로)');
    });
    els.deleteBtn.addEventListener('click', function () {
      if (!TG.isAdmin()) {
        TG.toast('삭제는 길드 관리자(야동)만 할 수 있어요', 'bad');
        return;
      }
      var uid = editingUid || store.myUid();
      if (!uid) return;
      TG.deleteMemberFromForm(uid).then(function () { refreshStatus(); });
    });
    els.mainName.addEventListener('keydown', function (e) {
      if (e.key === 'Enter') { e.preventDefault(); els.mainJob.focus(); }
    });

    store.onRoster(function () {
      refreshStatus();
      if (!editingUid) {
        var uid = store.myUid();
        if (uid && store.findMember(uid) && !els.mainName.value) {
          fillForm(store.findMember(uid));
        }
      }
    });

    /* 내 항목 자동 불러오기 */
    var uid = store.myUid();
    var mine = uid ? store.findMember(uid) : null;
    if (mine) fillForm(mine);
    else { clearForm(); }
    refreshStatus();
  }

  TG.register = { init: init, refreshStatus: refreshStatus, fillForm: fillForm, clearForm: clearForm };
})();
