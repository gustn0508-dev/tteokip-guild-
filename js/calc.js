/* ═══════════════════════════════════════════
   calc.js — 🧮 큐브·기댓값
   소소월드 테스트 월드 2026.12.22 패치노트 반영
   1) 인터랙티브 큐브 기댓값 계산기
   2) 한눈에 보는 표 + 원본 이미지 크게 보기/다운로드
   3) 일반 연속 성공 확률 계산기
   ═══════════════════════════════════════════ */
(function () {
  var TG = window.TG;

  /* 줄 등급: 1줄 100% 현재등급 / 2줄 10% 현재 · 90% 하위 / 3줄 1% 현재 · 99% 하위 */
  var LINE_CUR_W = [1.0, 0.10, 0.01];

  /* 한 등급 아래 (하위 등급) */
  var LOWER = { unique: 'epic', epic: 'rare', rare: null };

  /* 확률 상수 (%) — 소소월드 테스트 월드 2026.12.22 패치노트 */
  var RATES = {
    miracle: {
      weapon: {
        unique: { atk: 5.4, dmg: 6.5, boss10: 6.5, boss15: 6.5, ied: 5.4, stat: 5.4 },
        epic:   { atk: 5.4, dmg: 6.5, ied: 5.4, stat: 5.4 },
        rare:   { atk: 6.2, dmg: 7.4, ied: 6.2, stat: 6.2 }
      },
      armor: {
        unique: { stat: 8.4, all: 8.4 },
        epic:   { stat: 8.8, all: 8.8 },
        rare:   { stat: 8.8, all: 0 }
      },
      shoes: {
        unique: { stat: 7.2, all: 7.2 },
        epic:   { stat: 7.5, all: 7.5 },
        rare:   { stat: 7.5, all: 0 }
      }
    },
    suspicious: {
      weapon: {
        epic: { atk: 1.5, dmg: 1.5, ied: 1.5, stat: 1.5 },
        rare: { atk: 1.3, dmg: 1.3, ied: 2.1, stat: 1.3 }
      },
      armor: {
        epic: { stat: 1.4, all: 1.0 },
        rare: { stat: 1.4, all: 0 }
      },
      shoes: {
        epic: { stat: 1.2, all: 0.8 },
        rare: { stat: 1.2, all: 0 }
      }
    }
  };

  /* 등업 확률: 레어→에픽 / 에픽→유니크 (수상한은 에픽→유니크 불가) */
  var RANK_UP = {
    miracle:    { rare: 0.060, epic: 0.018 },
    suspicious: { rare: 0.045 }
  };

  var CUBE_LABEL = { miracle: '미라클 큐브', suspicious: '수상한 큐브' };
  var PART_LABEL = { weapon: '무기', armor: '방어구·장신구', shoes: '신발' };
  var GRADE_LABEL = { rare: '레어', epic: '에픽', unique: '유니크' };
  var GRADES_BY_CUBE = { miracle: ['rare', 'epic', 'unique'], suspicious: ['rare', 'epic'] };
  var PRESETS = { miracle: [500, 800, 1000], suspicious: [100, 300, 500] };

  /* 목표 옵션 — keys: RATES 표의 옵션 id 합. needs: 이 옵션이 현재/하위 등급에 실제로 있을 때만 노출 */
  var TARGETS = {
    weapon: [
      { id: 'useful', keys: ['atk', 'dmg', 'boss10', 'boss15', 'ied'], label: function (g) {
          return g === 'unique' ? '유효 (공%·총뎀%·보공·방무%)' : '유효 (공%·총뎀%·방무%)';
        } },
      { id: 'usefulStat', keys: ['atk', 'dmg', 'boss10', 'boss15', 'ied', 'stat'], label: function () { return '유효 + 주스탯%'; } },
      { id: 'atk', keys: ['atk'], label: function () { return '공% / 마% 단일'; } },
      { id: 'boss', keys: ['boss10', 'boss15'], label: function () { return '보공 10/15%'; }, needs: 'boss10' },
      { id: 'ied', keys: ['ied'], label: function () { return '방무% 단일'; } },
      { id: 'dmg', keys: ['dmg'], label: function () { return '총뎀% 단일'; } },
      { id: 'stat', keys: ['stat'], label: function () { return '주스탯% 단일'; } }
    ],
    armor: [
      { id: 'statAll', keys: ['stat', 'all'], label: function () { return '주스탯% + 올스탯%'; }, needs: 'all' },
      { id: 'stat', keys: ['stat'], label: function () { return '주스탯% 단일'; } },
      { id: 'all', keys: ['all'], label: function () { return '올스탯% 단일'; }, needs: 'all' }
    ],
    shoes: [
      { id: 'statAll', keys: ['stat', 'all'], label: function () { return '주스탯% + 올스탯%'; }, needs: 'all' },
      { id: 'stat', keys: ['stat'], label: function () { return '주스탯% 단일'; } },
      { id: 'all', keys: ['all'], label: function () { return '올스탯% 단일'; }, needs: 'all' }
    ]
  };

  var state = { cube: 'miracle', part: 'weapon', grade: 'unique', target: 'useful', lines: 2, price: 500, includeUp: false };
  var els = {};
  var bound = false;

  function esc(s) { return TG.esc(s); }
  function $(id) { return document.getElementById(id); }

  /* ══════════ 계산 엔진 ══════════ */
  function optionExists(cube, part, grade, key) {
    var cur = RATES[cube][part][grade];
    var low = LOWER[grade] ? RATES[cube][part][LOWER[grade]] : null;
    return !!((cur && cur[key] > 0) || (low && low[key] > 0));
  }

  function targetList(cube, part, grade) {
    return TARGETS[part].filter(function (t) {
      return !t.needs || optionExists(cube, part, grade, t.needs);
    });
  }

  function getTarget(cube, part, grade, id) {
    var list = targetList(cube, part, grade);
    for (var i = 0; i < list.length; i++) if (list[i].id === id) return list[i];
    return list[0] || TARGETS[part][0];
  }

  function keysProb(table, keys) {
    if (!table) return 0;
    var s = 0;
    for (var i = 0; i < keys.length; i++) s += Number(table[keys[i]] || 0);
    return s / 100; /* % → 확률 */
  }

  function rankStages(cube, grade) {
    var out = [];
    if (grade === 'epic' || grade === 'unique') {
      if (RANK_UP[cube].rare > 0) out.push(RANK_UP[cube].rare);
    }
    if (grade === 'unique') {
      if (RANK_UP[cube].epic > 0) out.push(RANK_UP[cube].epic);
    }
    return out;
  }

  /* 줄별 적중 확률: q[i] = W[i]·현재등급 + (1−W[i])·하위등급 */
  function lineRates(cube, part, grade, target) {
    var cur = RATES[cube][part][grade];
    var low = LOWER[grade] ? RATES[cube][part][LOWER[grade]] : null;
    var pCur = keysProb(cur, target.keys);
    var pLow = keysProb(low, target.keys);
    var q = LINE_CUR_W.map(function (w) { return w * pCur + (1 - w) * pLow; });
    return { pCur: pCur, pLow: pLow, q: q };
  }

  /* 목표 줄 수: 1 = 1줄 이상 · 2 = 2줄 이상 · 3 = 3줄 모두 */
  function lineCountProb(q, lines) {
    var a = q[0], b = q[1], c = q[2];
    if (lines === 1) return 1 - (1 - a) * (1 - b) * (1 - c);
    if (lines === 2) return a * b + a * c + b * c - 2 * a * b * c;
    return a * b * c;
  }

  /* T = Σ Geom(p_i): 매 시도 현재 단계 i가 p_i로 성공하면 다음 단계로.
     targets 각각에 대해 P(T ≤ n) ≥ target 이 되는 최소 n 반환 */
  function quantiles(stages, targets) {
    var k = stages.length;
    var out = targets.map(function () { return null; });
    if (!k) return targets.map(function () { return 0; });
    var pLast = stages[k - 1];
    if (k === 1) {
      for (var a = 0; a < targets.length; a++) {
        out[a] = (pLast >= 1) ? 1 : Math.max(1, Math.ceil(Math.log1p(-targets[a]) / Math.log1p(-pLast)));
      }
      return out;
    }
    var LIMIT = 300000;
    var p0 = stages[0], p1 = stages[1];
    var p2 = (k > 2) ? stages[2] : 0;
    var s0 = 1, s1 = 0, s2 = 0, done = 0;
    var remaining = targets.length;
    var n = 0;
    if (k === 2) {
      for (n = 1; n <= LIMIT && remaining > 0; n++) {
        var nd2 = done + s1 * p1;
        var a0 = s0 * (1 - p0);
        var a1 = s0 * p0 + s1 * (1 - p1);
        s0 = a0; s1 = a1; done = nd2;
        for (var i2 = 0; i2 < targets.length; i2++) {
          if (out[i2] === null && done >= targets[i2]) { out[i2] = n; remaining--; }
        }
      }
    } else {
      for (n = 1; n <= LIMIT && remaining > 0; n++) {
        var nd3 = done + s2 * p2;
        var b0 = s0 * (1 - p0);
        var b1 = s0 * p0 + s1 * (1 - p1);
        var b2 = s1 * p1 + s2 * (1 - p2);
        s0 = b0; s1 = b1; s2 = b2; done = nd3;
        for (var i3 = 0; i3 < targets.length; i3++) {
          if (out[i3] === null && done >= targets[i3]) { out[i3] = n; remaining--; }
        }
      }
    }
    /* 30만 개 안에 안 끝나는 아주 희귀한 목표 → 남은 확률이 마지막 단계에 몰렸다고 보고 기하분포로 보정 */
    if (remaining > 0) {
      for (var j = 0; j < targets.length; j++) {
        if (out[j] === null) {
          var ratio = (1 - targets[j]) / Math.max(1e-300, 1 - done);
          var m = Math.ceil(Math.log(Math.max(ratio, 1e-300)) / Math.log1p(-pLast));
          out[j] = LIMIT + Math.max(0, m);
        }
      }
    }
    return out;
  }

  function computeState(st) {
    var cube = st.cube, part = st.part, grade = st.grade, lines = Number(st.lines);
    var t = getTarget(cube, part, grade, st.target);
    var lr = lineRates(cube, part, grade, t);
    var pOpt = lineCountProb(lr.q, lines);
    var up = (st.includeUp && rankStages(cube, grade).length) ? rankStages(cube, grade) : [];
    var upMean = 0;
    up.forEach(function (p) { upMean += 1 / p; });
    var optMean = pOpt > 0 ? 1 / pOpt : Infinity;
    var mean = optMean + upMean;
    var cuts = quantiles(up.concat([pOpt]), [0.5, 0.9, 0.95]);
    var priceMan = (st.price === null || st.price === undefined || st.price === '') ? NaN : Number(st.price);
    var hasPrice = isFinite(priceMan) && priceMan > 0;
    return {
      target: t, targetLabel: t.label(grade), q: lr.q, pOpt: pOpt, up: up, upMean: upMean,
      optMean: optMean, mean: mean, cuts: cuts,
      priceMan: hasPrice ? priceMan : null,
      costMan: hasPrice ? mean * priceMan : null
    };
  }

  /* ══════════ 숫자 포맷 ══════════ */
  function fmtPct(p) {
    if (!isFinite(p) || p <= 0) return '0%';
    var v = p * 100;
    if (v >= 1) return v.toFixed(2) + '%';
    if (v >= 0.01) return v.toFixed(3) + '%';
    if (v >= 0.0001) return v.toFixed(5).replace(/0+$/, '').replace(/\.$/, '') + '%';
    if (v >= 1e-7) return v.toFixed(7).replace(/0+$/, '').replace(/\.$/, '') + '%';
    return v.toExponential(2) + '%';
  }
  function fixedComma(v, d) {
    return Number(v).toLocaleString('ko-KR', { minimumFractionDigits: d, maximumFractionDigits: d });
  }
  function fmtCountUnit(n) {
    if (!isFinite(n)) return '—';
    if (n >= 1e12) return fixedComma(n / 1e12, 1) + '조개';
    if (n >= 1e8) return fixedComma(n / 1e8, 1) + '억개';
    return null;
  }
  function fmtMean(n) {
    if (!isFinite(n)) return '—';
    var big = fmtCountUnit(n);
    if (big) return big;
    if (n >= 1000) return n.toLocaleString('ko-KR', { minimumFractionDigits: 1, maximumFractionDigits: 1 }) + '개';
    return (Math.round(n * 10) / 10).toLocaleString('ko-KR', { minimumFractionDigits: 1, maximumFractionDigits: 1 }) + '개';
  }
  function fmtQty(n) {
    if (n === null || n === undefined || !isFinite(n)) return '—';
    var big = fmtCountUnit(n);
    if (big) return big;
    return Math.round(n).toLocaleString('ko-KR') + '개';
  }
  function fmtManShort(man) {
    return Number(man).toLocaleString('ko-KR') + '만';
  }
  function fmtMesoMan(man) { /* man: 만 메소 */
    if (man === null || man === undefined || !isFinite(man)) return '—';
    if (man >= 1e12) return fixedComma(man / 1e12, 2) + '경 메소';
    if (man >= 1e8) return fixedComma(man / 1e8, 2) + '조 메소';
    if (man >= 10000) return fixedComma(man / 10000, 2) + '억 메소';
    if (man >= 100) return Math.round(man).toLocaleString('ko-KR') + '만 메소';
    return (Math.round(man * 10) / 10).toLocaleString('ko-KR') + '만 메소';
  }
  function fmtExactMeso(man) {
    return Math.round(man * 10000).toLocaleString('ko-KR') + ' 메소';
  }
  function fmtMesoWon(v) { /* v: 메소 */
    if (!isFinite(v)) return '—';
    if (v >= 1e16) return fixedComma(v / 1e16, 2) + '경 메소';
    if (v >= 1e12) return fixedComma(v / 1e12, 2) + '조 메소';
    if (v >= 1e8) return fixedComma(v / 1e8, 2) + '억 메소';
    if (v >= 1e4) return Math.round(v / 1e4).toLocaleString('ko-KR') + '만 메소';
    return Math.round(v).toLocaleString('ko-KR') + ' 메소';
  }

  /* ══════════ 화면 ══════════ */
  function setOn(nodes, key) {
    for (var i = 0; i < nodes.length; i++) {
      var v = nodes[i].getAttribute('data-' + key);
      var on = String(state[key]) === v;
      nodes[i].classList.toggle('on', on);
      nodes[i].setAttribute('aria-pressed', on ? 'true' : 'false');
    }
  }

  function paintSegs() {
    if (els.cube) setOn(els.cube.querySelectorAll('button[data-cube]'), 'cube');
    if (els.part) setOn(els.part.querySelectorAll('button[data-part]'), 'part');
    if (els.grade) {
      setOn(els.grade.querySelectorAll('button[data-grade]'), 'grade');
      var gBtns = els.grade.querySelectorAll('button[data-grade]');
      for (var i = 0; i < gBtns.length; i++) {
        var g = gBtns[i].getAttribute('data-grade');
        var dis = GRADES_BY_CUBE[state.cube].indexOf(g) < 0;
        gBtns[i].disabled = dis;
        gBtns[i].title = dis ? '수상한 큐브는 에픽 → 유니크 등업이 불가해요' : '';
      }
    }
    if (els.lines) setOn(els.lines.querySelectorAll('button[data-lines]'), 'lines');
  }

  function paintPresets() {
    if (!els.presets) return;
    var list = PRESETS[state.cube] || [];
    els.presets.innerHTML = list.map(function (v) {
      var on = Number(state.price) === v;
      return '<button type="button" class="price-preset' + (on ? ' on' : '') + '" data-price="' + v + '" aria-pressed="' + (on ? 'true' : 'false') + '">' +
        Number(v).toLocaleString('ko-KR') + '만</button>';
    }).join('');
  }

  function paintTargets() {
    if (!els.target) return;
    var list = targetList(state.cube, state.part, state.grade);
    var found = false;
    for (var i = 0; i < list.length; i++) if (list[i].id === state.target) found = true;
    if (!found) state.target = list.length ? list[0].id : '';
    els.target.innerHTML = list.map(function (t) {
      return '<option value="' + esc(t.id) + '"' + (t.id === state.target ? ' selected' : '') + '>' + esc(t.label(state.grade)) + '</option>';
    }).join('');
    els.target.value = state.target;
  }

  function paintInclude() {
    if (!els.include || !els.includeWrap) return;
    var stages = rankStages(state.cube, state.grade);
    var dis = stages.length === 0;
    els.include.disabled = dis;
    els.includeWrap.classList.toggle('disabled', dis);
    if (dis) {
      state.includeUp = false;
      els.include.checked = false;
      els.includeLabel.textContent = '등업 포함 · 레어는 최저 등급이라 등업 비용이 없어요';
      return;
    }
    els.include.checked = !!state.includeUp;
    if (state.grade === 'unique') {
      els.includeLabel.innerHTML = '등업 포함 · 레어 → 유니크 등업 비용 합산 <small>(레어→에픽 ' +
        (RANK_UP[state.cube].rare * 100).toFixed(1) + '% + 에픽→유니크 ' + (RANK_UP[state.cube].epic * 100).toFixed(1) + '%)</small>';
    } else {
      els.includeLabel.innerHTML = '등업 포함 · 레어 → 에픽 등업 비용 합산 <small>(레어→에픽 ' +
        (RANK_UP[state.cube].rare * 100).toFixed(1) + '%' +
        (state.cube === 'suspicious' ? ' · 에픽→유니크 등업 불가' : '') + ')</small>';
    }
  }

  function paintPartNote() {
    if (els.partNote) els.partNote.hidden = state.part !== 'armor';
  }

  function paintResult() {
    if (!els.result) return;
    var r = computeState(state);
    var q = r.q;
    var probSub = '줄별 적중 — 1줄 ' + fmtPct(q[0]) + ' · 2줄 ' + fmtPct(q[1]) + ' · 3줄 ' + fmtPct(q[2]);
    var meanSub = r.up.length
      ? '등업 ' + fmtMean(r.upMean) + ' + 옵션작 ' + fmtMean(r.optMean)
      : '= 1 ÷ ' + fmtPct(r.pOpt) + ' (기하분포 평균)';
    var costMain = r.costMan === null ? '—' : fmtMesoMan(r.costMan);
    var costSub = r.costMan === null
      ? '큐브 1개 가격을 입력해 주세요'
      : '= ' + fmtExactMeso(r.costMan) + ' (' + fmtManShort(r.priceMan) + ' × ' + fmtMean(r.mean) + ')';

    var sumline = '';
    if (r.up.length) {
      var parts = [];
      if (state.grade === 'unique') {
        parts.push('레어→에픽 ' + (r.up[0] * 100).toFixed(1) + '% · 평균 ' + fmtMean(1 / r.up[0]));
        parts.push('에픽→유니크 ' + (r.up[1] * 100).toFixed(1) + '% · 평균 ' + fmtMean(1 / r.up[1]));
      } else {
        parts.push('레어→에픽 ' + (r.up[0] * 100).toFixed(1) + '% · 평균 ' + fmtMean(1 / r.up[0]));
      }
      sumline = '<p class="calc-sumline">📌 <b>' + GRADE_LABEL[state.grade] + ' 옵션작 전 등업</b> — ' + parts.join(' + ') +
        ' = 평균 <b>' + fmtMean(r.upMean) + '</b> → 그다음 ' + GRADE_LABEL[state.grade] + '에서 옵션작(평균 ' + fmtMean(r.optMean) +
        ') → 합계 <b>' + fmtMean(r.mean) + '</b></p>';
    }

    els.result.innerHTML =
      '<div class="calc-res-grid">' +
        '<div class="calc-res primary"><span class="cr-lbl">단일 시도 확률</span><b>' + fmtPct(r.pOpt) + '</b><small>' + probSub + '</small></div>' +
        '<div class="calc-res"><span class="cr-lbl">평균 필요 큐브</span><b>' + fmtMean(r.mean) + '</b><small>' + meanSub + '</small></div>' +
        '<div class="calc-res"><span class="cr-lbl">총 예상 비용</span><b>' + costMain + '</b><small>' + costSub + '</small></div>' +
      '</div>' +
      '<div class="calc-cuts">' +
        '<div class="calc-cut"><span>50% 확률 컷</span><b>' + fmtQty(r.cuts[0]) + '</b></div>' +
        '<div class="calc-cut"><span>90% 확률 컷</span><b>' + fmtQty(r.cuts[1]) + '</b></div>' +
        '<div class="calc-cut"><span>95% 확률 컷</span><b>' + fmtQty(r.cuts[2]) + '</b></div>' +
      '</div>' + sumline;
  }

  function update() {
    paintSegs();
    paintPresets();
    paintTargets();
    paintInclude();
    paintPartNote();
    paintResult();
  }

  /* ══════════ 이미지 크게 보기 / 다운로드 ══════════ */
  function openLightbox(src, title, dl) {
    if (!els.lb) return;
    els.lbTitle.textContent = title || '큐브 이미지';
    els.lbImg.src = src;
    els.lbImg.alt = title || '큐브 이미지';
    els.lbDl.href = src;
    els.lbDl.setAttribute('download', dl || 'cube.png');
    els.lb.hidden = false;
    try { var x = els.lb.querySelector('.online-pop-x'); if (x && x.focus) x.focus({ preventScroll: true }); } catch (_) {}
  }
  function closeLightbox() {
    if (els.lb) els.lb.hidden = true;
  }
  function bindLightbox() {
    els.lb = $('calcLightbox');
    els.lbImg = $('calcLbImg');
    els.lbTitle = $('calcLbTitle');
    els.lbDl = $('calcLbDownload');
    if (!els.lb) return;
    var card = $('calcTableCard');
    if (card) {
      card.addEventListener('click', function (e) {
        var b = e.target.closest('button[data-calc-img]');
        if (!b) return;
        openLightbox(b.getAttribute('data-calc-img'), b.getAttribute('data-calc-title'), b.getAttribute('data-calc-dl'));
      });
    }
    els.lb.addEventListener('click', function (e) {
      if (e.target.closest('[data-lbclose]')) closeLightbox();
    });
    document.addEventListener('keydown', function (e) {
      if ((e.key === 'Escape' || e.key === 'Esc') && !els.lb.hidden) closeLightbox();
    });
  }

  /* ══════════ 일반 연속 성공 확률 계산기 ══════════ */
  function paintSeq() {
    if (!els.seqResult || !els.seqP) return;
    var pct = Number(els.seqP.value);
    var n = Math.floor(Number(els.seqN.value));
    var cost = Number(els.seqCost.value);
    if (!isFinite(pct) || pct <= 0 || pct > 100 || !isFinite(n) || n < 1) {
      els.seqResult.innerHTML = '<p class="stats-empty">성공 확률(0~100%)과 연속 횟수(1 이상)를 넣어 주세요</p>';
      return;
    }
    if (!isFinite(cost) || cost < 0) cost = 0;
    var p = Math.min(1, pct / 100);
    var prob = Math.pow(p, n);
    var mean = prob > 0 ? 1 / prob : Infinity; /* 평균 시도 횟수 = 1 / 연속 성공 확률 */
    var total = mean * cost;
    var meanTxt = '—';
    if (isFinite(mean)) {
      if (mean >= 1e12) meanTxt = fixedComma(mean / 1e12, 1) + '조회';
      else if (mean >= 1e8) meanTxt = fixedComma(mean / 1e8, 1) + '억회';
      else if (mean >= 10) meanTxt = Math.round(mean).toLocaleString('ko-KR') + '회';
      else meanTxt = (Math.round(mean * 10) / 10) + '회';
    }
    var pctTxt = (Math.round(pct * 100) / 100).toLocaleString('ko-KR');
    els.seqResult.innerHTML =
      '<div class="calc-res-grid">' +
        '<div class="calc-res primary"><span class="cr-lbl">연속 성공 확률</span><b>' + fmtPct(prob) + '</b><small>' + pctTxt + '% × ' + n + '연속 = ' + fmtPct(prob) + '</small></div>' +
        '<div class="calc-res"><span class="cr-lbl">평균 시도 횟수</span><b>' + meanTxt + '</b><small>= 1 ÷ 연속 성공 확률</small></div>' +
        '<div class="calc-res"><span class="cr-lbl">총 기대 비용</span><b>' + fmtMesoWon(total) + '</b><small>= ' + fmtMesoWon(cost) + ' × ' + meanTxt + '</small></div>' +
      '</div>';
  }

  function bindSeq() {
    els.seqP = $('seqP');
    els.seqN = $('seqN');
    els.seqCost = $('seqCost');
    els.seqResult = $('seqResult');
    if (!els.seqResult) return;
    [els.seqP, els.seqN, els.seqCost].forEach(function (el) {
      if (el) el.addEventListener('input', paintSeq);
    });
    paintSeq();
  }

  /* ══════════ 초기화 ══════════ */
  function init() {
    els.result = $('calcResult');
    if (!els.result) return;
    els.cube = $('calcCube');
    els.part = $('calcPart');
    els.grade = $('calcGrade');
    els.lines = $('calcLines');
    els.target = $('calcTarget');
    els.price = $('calcPrice');
    els.presets = $('calcPresets');
    els.include = $('calcIncludeUp');
    els.includeWrap = $('calcIncludeWrap');
    els.includeLabel = $('calcIncludeLabel');
    els.partNote = $('calcPartNote');
    if (els.price && document.activeElement !== els.price) els.price.value = String(state.price);

    if (!bound) {
      bound = true;
      els.cube.addEventListener('click', function (e) {
        var b = e.target.closest('button[data-cube]');
        if (!b) return;
        state.cube = b.getAttribute('data-cube');
        if (GRADES_BY_CUBE[state.cube].indexOf(state.grade) < 0) state.grade = 'epic';
        update();
      });
      els.part.addEventListener('click', function (e) {
        var b = e.target.closest('button[data-part]');
        if (!b) return;
        state.part = b.getAttribute('data-part');
        update();
      });
      els.grade.addEventListener('click', function (e) {
        var b = e.target.closest('button[data-grade]');
        if (!b || b.disabled) return;
        state.grade = b.getAttribute('data-grade');
        update();
      });
      els.lines.addEventListener('click', function (e) {
        var b = e.target.closest('button[data-lines]');
        if (!b) return;
        state.lines = Number(b.getAttribute('data-lines'));
        update();
      });
      els.target.addEventListener('change', function () {
        state.target = els.target.value;
        update();
      });
      els.price.addEventListener('input', function () {
        var v = String(els.price.value).trim();
        state.price = v === '' ? null : Number(v);
        update();
      });
      els.presets.addEventListener('click', function (e) {
        var b = e.target.closest('button[data-price]');
        if (!b) return;
        state.price = Number(b.getAttribute('data-price'));
        if (els.price) els.price.value = String(state.price);
        update();
      });
      els.include.addEventListener('change', function () {
        state.includeUp = !!els.include.checked;
        update();
      });
      bindLightbox();
      bindSeq();
    }
    update();
  }

  TG.calc = {
    init: init,
    render: update,
    compute: computeState,
    quantiles: quantiles,
    state: state,
    api: {
      RATES: RATES, RANK_UP: RANK_UP, LINE_CUR_W: LINE_CUR_W, TARGETS: TARGETS,
      PRESETS: PRESETS, LOWER: LOWER, targetList: targetList, rankStages: rankStages, lineRates: lineRates
    }
  };
})();
