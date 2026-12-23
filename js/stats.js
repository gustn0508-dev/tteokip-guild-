/* ═══════════════════════════════════════════
   stats.js — 📊 길드 통계 (실시간 자동 업데이트)
   TG.store.onRoster 구독 → 누가 등록/수정/삭제하면
   새로고침 없이 즉시 재계산 · 재렌더링
   ═══════════════════════════════════════════ */
(function () {
  var TG = window.TG;

  var GROUP_ORDER = ['warrior', 'mage', 'archer', 'thief', 'pirate', 'etc'];
  var GROUP_LABEL = { warrior: '전사', mage: '법사', archer: '궁수', thief: '도적', pirate: '해적', etc: '기타' };
  var ROLE_ORDER = ['master', 'submaster', 'officer', 'member'];
  var ROLE_LABEL = { master: '길마', submaster: '부길마', officer: '간부', member: '길드원' };

  var els = {};
  var lastUpdated = 0;
  var bound = false;

  function esc(s) { return TG.esc(s); }
  function num(n) { return Number(n || 0).toLocaleString('ko-KR'); }

  /* ── 집계 ── */
  function compute(members) {
    var list = Array.isArray(members) ? members : [];
    var mains = list.length;
    var subs = 0;

    var groups = {};
    GROUP_ORDER.forEach(function (id) { groups[id] = { main: 0, sub: 0 }; });
    var roles = {};
    ROLE_ORDER.forEach(function (id) { roles[id] = 0; });
    var jobs = {}; /* name → { name, gid, count } */

    function addGroup(gid, isMain) {
      var id = groups[gid] ? gid : 'etc';
      if (isMain) groups[id].main++; else groups[id].sub++;
    }
    function addJob(rawJob, fallbackGid) {
      var raw = String(rawJob == null ? '' : rawJob).trim();
      if (!raw) return; /* 미입력은 세부 직업 순위에서 제외 */
      var j = TG.job(raw);
      var key = j.name || raw;
      if (!jobs[key]) jobs[key] = { name: key, gid: groups[j.id] ? j.id : (fallbackGid || 'etc'), count: 0 };
      jobs[key].count++;
    }

    list.forEach(function (m) {
      if (!m) return;
      var mj = TG.job(m.mainJob);
      addGroup(mj.id, true);
      addJob(m.mainJob, mj.id);
      var r = roles[m.role] !== undefined ? m.role : 'member';
      roles[r]++;
      var subsArr = Array.isArray(m.subs) ? m.subs : [];
      subs += subsArr.length;
      subsArr.forEach(function (s) {
        if (!s) return;
        var sj = TG.job(s.job);
        addGroup(sj.id, false);
        addJob(s.job, sj.id);
      });
    });

    var jobList = Object.keys(jobs).map(function (k) { return jobs[k]; });
    jobList.sort(function (a, b) {
      if (b.count !== a.count) return b.count - a.count;
      var ga = GROUP_ORDER.indexOf(a.gid), gb = GROUP_ORDER.indexOf(b.gid);
      if (ga !== gb) return ga - gb;
      return a.name.localeCompare(b.name, 'ko');
    });

    var topSubs = list.filter(function (m) { return m && Array.isArray(m.subs) && m.subs.length > 0; })
      .slice()
      .sort(function (a, b) {
        if (b.subs.length !== a.subs.length) return b.subs.length - a.subs.length;
        return String(a.mainName || '').localeCompare(String(b.mainName || ''), 'ko');
      })
      .slice(0, 10);

    return {
      mains: mains,
      subs: subs,
      total: mains + subs,
      avgSubs: mains ? subs / mains : 0,
      groups: groups,
      roles: roles,
      jobs: jobList.slice(0, 10),
      topSubs: topSubs
    };
  }

  /* ── 1. KPI 카드 ── */
  function renderKpi(d) {
    if (!els.kpi) return;
    var cards = [
      { ico: '👥', val: num(d.mains), lbl: '등록 길드원', cls: '' },
      { ico: '👑', val: num(d.mains), lbl: '본캐', cls: '' },
      { ico: '🧙', val: num(d.subs), lbl: '부캐', cls: 'k-green' },
      { ico: '📈', val: d.avgSubs.toFixed(1) + '개', lbl: '1인당 평균 부캐', cls: 'k-green' }
    ];
    els.kpi.innerHTML = cards.map(function (c) {
      return '<div class="skpi ' + c.cls + '">' +
        '<span class="k-ico" aria-hidden="true">' + c.ico + '</span>' +
        '<b>' + esc(c.val) + '</b>' +
        '<span class="k-lbl">' + c.lbl + '</span>' +
        '</div>';
    }).join('');
  }

  /* ── 2. 직업군별 분포 ── */
  function renderGroups(d) {
    if (!els.groups) return;
    if (!d.total) {
      if (els.groupHint) els.groupHint.textContent = '';
      els.groups.innerHTML = '<p class="stats-empty">아직 등록된 길드원이 없어요</p>';
      return;
    }
    if (els.groupHint) els.groupHint.textContent = '전체 캐릭터 ' + num(d.total) + '개';
    els.groups.innerHTML = GROUP_ORDER.map(function (gid) {
      var g = d.groups[gid] || { main: 0, sub: 0 };
      var tot = g.main + g.sub;
      var pm = tot ? (g.main / d.total * 100) : 0;
      var ps = tot ? (g.sub / d.total * 100) : 0;
      var pct = tot ? (tot / d.total * 100) : 0;
      return '<div class="stg-row jc-' + gid + '">' +
        '<span class="job-badge job-' + gid + '">' + GROUP_LABEL[gid] + '</span>' +
        '<div class="stg-bar" aria-hidden="true">' +
          '<span class="seg main" style="width:' + pm.toFixed(2) + '%"></span>' +
          '<span class="seg sub" style="width:' + ps.toFixed(2) + '%"></span>' +
        '</div>' +
        '<span class="stg-val">' + num(tot) + '명<em>' + pct.toFixed(1) + '%</em></span>' +
        '<span class="stg-sub">본캐 ' + num(g.main) + ' · 부캐 ' + num(g.sub) + '</span>' +
        '</div>';
    }).join('');
  }

  /* ── 3. 직위별 분포 ── */
  function renderRoles(d) {
    if (!els.roles) return;
    if (!d.mains) {
      els.roles.innerHTML = '<p class="stats-empty">아직 등록된 길드원이 없어요</p>';
      return;
    }
    els.roles.innerHTML = ROLE_ORDER.map(function (r) {
      var n = d.roles[r] || 0;
      var pct = d.mains ? (n / d.mains * 100) : 0;
      var tagCls = r === 'member' ? 'member-ex' : r;
      return '<div class="str-row r-' + r + '">' +
        '<span class="role-tag ' + tagCls + '">' + ROLE_LABEL[r] + '</span>' +
        '<div class="str-bar" aria-hidden="true"><span style="width:' + pct.toFixed(1) + '%"></span></div>' +
        '<span class="stg-val">' + num(n) + '명<em>' + pct.toFixed(1) + '%</em></span>' +
        '</div>';
    }).join('');
  }

  /* ── 4. 세부 직업 TOP 10 ── */
  function renderJobs(d) {
    if (!els.jobs) return;
    if (!d.jobs.length) {
      els.jobs.innerHTML = '<p class="stats-empty">직업이 등록된 캐릭터가 아직 없어요</p>';
      return;
    }
    var max = d.jobs[0].count || 1;
    els.jobs.innerHTML = d.jobs.map(function (j, i) {
      var w = j.count / max * 100;
      var share = d.total ? (j.count / d.total * 100) : 0;
      var rankCls = i < 3 ? ' r' + (i + 1) : '';
      var gid = GROUP_ORDER.indexOf(j.gid) >= 0 ? j.gid : 'etc';
      return '<div class="stj-row jc-' + gid + '">' +
        '<span class="stj-rank' + rankCls + '">' + (i + 1) + '</span>' +
        '<span class="job-badge job-' + gid + ' stj-badge" title="' + esc(j.name) + '">' + esc(j.name) + '</span>' +
        '<div class="stj-bar" aria-hidden="true"><span style="width:' + w.toFixed(1) + '%"></span></div>' +
        '<span class="stj-count" title="전체 캐릭터의 ' + share.toFixed(1) + '%"><b>' + num(j.count) + '명</b><small>' + share.toFixed(1) + '%</small></span>' +
        '</div>';
    }).join('');
  }

  /* ── 5. 부캐 보유 TOP 10 길드원 ── */
  function renderTopSubs(topSubs) {
    if (!els.topSubs) return;
    if (!topSubs.length) {
      els.topSubs.innerHTML = '<p class="stats-empty">아직 부캐를 등록한 길드원이 없어요</p>';
      return;
    }
    var max = topSubs[0].subs.length || 1;
    els.topSubs.innerHTML = topSubs.map(function (m, i) {
      var cls = i === 0 ? ' r1' : i === 1 ? ' r2' : i === 2 ? ' r3' : '';
      var w = m.subs.length / max * 100;
      var role = m.role === 'master' ? '길마' : m.role === 'submaster' ? '부길마' : m.role === 'officer' ? '간부' : '';
      var roleTag = role ? '<span class="role-tag ' + m.role + '">' + role + '</span>' : '';
      return '<div class="sts-row' + cls + '">' +
        '<span class="sts-rank" aria-label="' + (i + 1) + '위">' + (i + 1) + '</span>' +
        '<div class="sts-main">' +
          '<div class="sts-top">' +
            '<span class="sts-name">' + esc(m.mainName || '') + '</span>' + roleTag +
            TG.jobBadge(m.mainJob) +
            '<span class="sts-count">부캐 <b>' + num(m.subs.length) + '</b>명</span>' +
          '</div>' +
          '<div class="sts-bar" aria-hidden="true"><span style="width:' + w.toFixed(1) + '%"></span></div>' +
        '</div>' +
        '</div>';
    }).join('');
  }

  /* ── 6. ● 실시간 연동 중 상태 + 마지막 갱신 시각 ── */
  function paintLive() {
    if (!els.live) return;
    var net = (TG.store && TG.store.net) || 'local';
    var cls = net === 'online' ? '' : (net === 'connecting' ? ' off' : ' err');
    var text = net === 'online' ? '● 실시간 연동 중'
      : net === 'connecting' ? '● 실시간 연결 중…'
      : net === 'local' ? '● 로컬 모드 (이 기기 저장본)' : '● 오프라인 (저장본 기준)';
    els.live.className = 'stats-live' + cls;
    if (els.liveText) els.liveText.textContent = text;
    if (els.updated) {
      if (lastUpdated) {
        var d = new Date(lastUpdated);
        els.updated.textContent = '마지막 갱신 ' + TG.p2(d.getHours()) + ':' + TG.p2(d.getMinutes()) + ':' + TG.p2(d.getSeconds());
      } else {
        els.updated.textContent = '마지막 갱신 --:--:--';
      }
    }
  }

  /* ── 전체 렌더 ── */
  function render(members) {
    if (!els.kpi) return;
    var list = Array.isArray(members) ? members : ((TG.store && TG.store.members) || []);
    var d = compute(list);
    lastUpdated = Date.now();
    renderKpi(d);
    renderGroups(d);
    renderRoles(d);
    renderJobs(d);
    renderTopSubs(d.topSubs);
    paintLive();
    return d;
  }

  function init() {
    els.kpi = document.getElementById('statsKpi');
    els.groups = document.getElementById('statsGroups');
    els.groupHint = document.getElementById('statsGroupHint');
    els.roles = document.getElementById('statsRoles');
    els.jobs = document.getElementById('statsJobs');
    els.topSubs = document.getElementById('statsTopSubs');
    els.live = document.getElementById('statsLive');
    els.liveText = document.getElementById('statsLiveText');
    els.updated = document.getElementById('statsUpdated');
    if (!els.kpi) return;

    if (!bound && TG.store) {
      bound = true;
      /* 실시간 구독: 명단이 바뀔 때마다(등록·수정·삭제·30초 동기화) 즉시 재계산 */
      TG.store.onRoster(function (list) { render(list); });
      TG.store.onNet(function () { paintLive(); });
    }
    render();
  }

  TG.stats = { init: init, render: render, compute: compute };
})();
