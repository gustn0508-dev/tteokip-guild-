/* ═══════════════════════════════════════════
   game-oddeven.js — 🥤 야바위 홀짝 서바이벌
   3컵 셔플 → 시스템이 1컵 지정 → 길드원 홀/짝 실시간 투표
   → 컵을 열면 동전이 또르륵 → 홀/짝 판정으로 생존·탈락
   실시간 공유: Supabase maple_guild_event id=202 (state.oddEven)
   ═══════════════════════════════════════════ */
(function () {
  var TG = window.TG;
  var store = TG.store;

  var OE_ID = 202;              // 이 게임 전용 행 (명단 200 · 기록 201과 분리)
  var POLL_MS = 1800;           // 실시간 폴링 간격
  var LS_ME = 'tg_oddeven_me_v1';
  var LS_CACHE = 'tg_oddeven_cache_v1';

  var SHUFFLE_T = 2.2;          // 컵 섞는 시간(초)
  var LIFT_T = 0.55;            // 컵 들리는 시간
  var COIN_T0 = 0.25;           // 첫 동전 나오는 시각
  var COIN_GAP = 0.12;          // 동전 사이 간격
  var COIN_DUR = 0.6;           // 동전 하나 굴러오는 시간

  /* ─────────────────────────────────────
     씨앗 → 목표 컵 · 동전 개수 (모든 화면이 같은 값)
     ───────────────────────────────────── */
  function hash32(s) {
    var h = 0x811c9dc5;
    for (var i = 0; i < s.length; i++) {
      h ^= s.charCodeAt(i);
      h = Math.imul(h, 16777619) >>> 0;
    }
    return h >>> 0;
  }
  function targetOf(seed) { return seed ? hash32('t:' + seed) % 3 : 0; }
  function coinsOf(seed) { return seed ? 1 + (hash32('c:' + seed) % 9) : 1; }
  function parityOf(n) { return n % 2 ? 'odd' : 'even'; }

  /* ─────────────────────────────────────
     상태 모양
     ───────────────────────────────────── */
  function blank() {
    return {
      v: 1, phase: 'idle', round: 0, seed: '', startedAt: 0, openedAt: 0,
      players: [], votes: {}, log: [], outNames: [], winner: '', logged: false,
      host: '', rev: 0, updatedAt: ''
    };
  }
  function norm(st) {
    var o = blank();
    if (!st || typeof st !== 'object') return o;
    o.phase = ['idle', 'vote', 'result', 'final'].indexOf(st.phase) >= 0 ? st.phase : 'idle';
    o.round = Math.max(0, Number(st.round) || 0);
    o.seed = typeof st.seed === 'string' ? st.seed : '';
    o.startedAt = Number(st.startedAt) || 0;
    o.openedAt = Number(st.openedAt) || 0;
    o.players = Array.isArray(st.players) ? st.players.filter(function (p) { return p && p.name; })
      .slice(0, 80).map(function (p) {
        return {
          key: String(p.key || p.name),
          name: String(p.name).slice(0, 24),
          alive: p.alive !== false,
          out: Number(p.out) || 0
        };
      }) : [];
    o.votes = {};
    if (st.votes && typeof st.votes === 'object') {
      Object.keys(st.votes).forEach(function (k) {
        var v = st.votes[k];
        if (v === 'odd' || v === 'even') o.votes[String(k).slice(0, 24)] = v;
      });
    }
    o.log = Array.isArray(st.log) ? st.log.filter(function (r) { return r && r.r; }).slice(-30).map(function (r) {
      return {
        r: Number(r.r) || 0,
        c: Number(r.c) || 0,
        p: r.p === 'odd' ? 'odd' : 'even',
        a: Array.isArray(r.a) ? r.a.map(String) : [],
        d: Array.isArray(r.d) ? r.d.map(String) : []
      };
    }) : [];
    o.outNames = Array.isArray(st.outNames) ? st.outNames.map(String).slice(0, 80) : [];
    o.winner = typeof st.winner === 'string' ? st.winner : '';
    o.logged = !!st.logged;
    o.host = typeof st.host === 'string' ? st.host.slice(0, 24) : '';
    o.rev = Number(st.rev) || 0;
    o.updatedAt = typeof st.updatedAt === 'string' ? st.updatedAt : '';
    return o;
  }

  function loadCache() {
    try {
      var raw = localStorage.getItem(LS_CACHE);
      if (!raw) return null;
      var o = JSON.parse(raw);
      return o ? norm(o) : null;
    } catch (_) { return null; }
  }
  function saveCache(st) {
    try { localStorage.setItem(LS_CACHE, JSON.stringify(st)); } catch (_) {}
  }

  /* ─────────────────────────────────────
     서버 읽기/쓰기
     ───────────────────────────────────── */
  function readState() {
    if (!store.sb) return Promise.resolve(loadCache() || blank());
    return store.sb.from('maple_guild_event').select('state').eq('id', OE_ID).maybeSingle()
      .then(function (res) {
        if (res.error) throw res.error;
        var raw = res.data && res.data.state ? res.data.state.oddEven : null;
        return norm(raw);
      });
  }

  /* ─────────────────────────────────────
     그리기 (캔버스)
     ───────────────────────────────────── */
  var DRAW = { W: 420, H: 292, cupY: 132, slots: [78, 210, 342] };
  var CUP_LIFT = 56;
  var SWAPS = [[0, 1], [1, 2], [0, 2], [1, 2], [0, 1], [0, 2]];
  var FINAL_ORDER = (function () {
    var o = [0, 1, 2];
    SWAPS.forEach(function (ab) { var t = o[ab[0]]; o[ab[0]] = o[ab[1]]; o[ab[1]] = t; });
    return o;   /* 셔플이 끝난 뒤 슬롯 → 컵 번호 */
  })();

  function rrect(g, x, y, w, h, r) {
    r = Math.min(r, w / 2, h / 2);
    g.beginPath();
    g.moveTo(x + r, y);
    g.lineTo(x + w - r, y);
    g.quadraticCurveTo(x + w, y, x + w, y + r);
    g.lineTo(x + w, y + h - r);
    g.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
    g.lineTo(x + r, y + h);
    g.quadraticCurveTo(x, y + h, x, y + h - r);
    g.lineTo(x, y + r);
    g.quadraticCurveTo(x, y, x + r, y);
    g.closePath();
  }

  function drawFloor(g) {
    var W = DRAW.W, H = DRAW.H;
    var bg = g.createRadialGradient(W / 2, H * 0.55, 18, W / 2, H * 0.55, W * 0.78);
    bg.addColorStop(0, '#14532d');
    bg.addColorStop(0.65, '#052e16');
    bg.addColorStop(1, '#02120a');
    g.fillStyle = bg;
    g.fillRect(0, 0, W, H);

    g.strokeStyle = 'rgba(146,64,14,.8)';
    g.lineWidth = 6;
    rrect(g, 3, 3, W - 6, H - 6, 15);
    g.stroke();
    g.strokeStyle = 'rgba(251,191,36,.22)';
    g.lineWidth = 1.5;
    rrect(g, 10, 10, W - 20, H - 20, 10);
    g.stroke();

    g.beginPath();
    g.moveTo(16, 188);
    g.lineTo(W - 16, 188);
    g.strokeStyle = 'rgba(251,191,36,.14)';
    g.lineWidth = 2;
    g.stroke();
  }

  function drawCup(g, x, y, lift, chosen, dim, label) {
    g.save();
    g.translate(x, y - lift);
    if (dim) g.globalAlpha = 0.36;

    g.beginPath();
    g.ellipse(0, 46 + lift, 34 - lift * 0.06, 8, 0, 0, Math.PI * 2);
    g.fillStyle = 'rgba(0,0,0,.45)';
    g.fill();

    g.beginPath();
    g.moveTo(-26, -44); g.lineTo(26, -44); g.lineTo(36, 44); g.lineTo(-36, 44);
    g.closePath();
    var grad = g.createLinearGradient(-32, 0, 32, 0);
    grad.addColorStop(0, chosen ? '#92400e' : '#78350f');
    grad.addColorStop(0.4, chosen ? '#fbbf24' : '#d97706');
    grad.addColorStop(1, '#451a03');
    g.fillStyle = grad;
    g.fill();
    g.lineWidth = chosen ? 3.5 : 2;
    g.strokeStyle = chosen ? '#fef08a' : '#fbbf24';
    g.stroke();

    g.beginPath();
    g.ellipse(0, -44, 26, 6, 0, 0, Math.PI * 2);
    g.fillStyle = chosen ? '#fde047' : '#f59e0b';
    g.fill();
    g.strokeStyle = '#fef9c3';
    g.lineWidth = 1.5;
    g.stroke();

    g.fillStyle = '#fff';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    if (label === '🎯') {
      g.font = '900 22px sans-serif';
    } else {
      g.font = '900 17px sans-serif';
    }
    g.fillText(label, 0, 6);
    g.restore();
  }

  function drawCoin(g, cx, cy, r, label, rot) {
    var sy = 0.35 + 0.65 * Math.abs(Math.cos(rot || 0));
    g.beginPath();
    g.ellipse(cx, cy + r * 0.9, r * 0.9, r * 0.3, 0, 0, Math.PI * 2);
    g.fillStyle = 'rgba(0,0,0,.38)';
    g.fill();

    g.save();
    g.translate(cx, cy);
    g.scale(1, sy);
    g.beginPath();
    g.arc(0, 0, r, 0, Math.PI * 2);
    g.fillStyle = '#fbbf24';
    g.fill();
    g.lineWidth = Math.max(2, r * 0.16);
    g.strokeStyle = '#92400e';
    g.stroke();
    g.beginPath();
    g.arc(0, 0, r * 0.68, 0, Math.PI * 2);
    g.strokeStyle = 'rgba(255,255,255,.5)';
    g.lineWidth = 1.2;
    g.stroke();
    g.fillStyle = '#451a03';
    g.font = '900 ' + Math.round(r * 1.0) + 'px sans-serif';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText(String(label), 0, 1);
    g.restore();
  }

  /* 컵 안에서 굴러나올 동전 자리 (1~9개) */
  function coinSpots(n, cupX) {
    var rows, r;
    if (n <= 5) { r = 18; rows = [{ n: n, y: 198 }]; }
    else if (n <= 7) { r = 16; rows = [{ n: Math.ceil(n / 2), y: 192 }, { n: n - Math.ceil(n / 2), y: 222 }]; }
    else { r = 14; rows = [{ n: Math.ceil(n / 2), y: 190 }, { n: n - Math.ceil(n / 2), y: 220 }]; }

    var gap = r * 2 + 6;
    var widest = 0;
    rows.forEach(function (row) { widest = Math.max(widest, (row.n - 1) * gap); });
    var cx = TG.clamp(cupX, 26 + r + widest / 2, DRAW.W - 26 - r - widest / 2);
    var out = [];
    rows.forEach(function (row) {
      var half = (row.n - 1) * gap / 2;
      var sx = cx - half;
      for (var i = 0; i < row.n; i++) out.push({ x: sx + i * gap, y: row.y, r: r });
    });
    return out;
  }

  function drawStage(cvs, st, now) {
    if (!cvs) return;
    var g = cvs.getContext('2d');
    if (!g) return;

    drawFloor(g);

    var target = targetOf(st.seed);
    var nCoins = coinsOf(st.seed);
    var revealed = (st.phase === 'result' || st.phase === 'final');
    var openT = revealed ? Math.max(0, (now - st.openedAt) / 1000) : 0;

    /* 컵 위치 */
    var coords = [{ x: 0, y: DRAW.cupY, lift: 0 }, { x: 0, y: DRAW.cupY, lift: 0 }, { x: 0, y: DRAW.cupY, lift: 0 }];
    var order = (st.phase === 'idle') ? [0, 1, 2] : FINAL_ORDER;
    for (var i = 0; i < 3; i++) coords[order[i]].x = DRAW.slots[i];

    if (st.phase === 'vote') {
      var t = Math.max(0, (now - st.startedAt) / 1000);
      if (t < SHUFFLE_T) {
        /* 셔플: 슬롯 자리에서 서로 자리를 바꿔 가며 섞인다 */
        var segDur = SHUFFLE_T / SWAPS.length;
        var step = Math.min(SWAPS.length - 1, Math.floor(t / segDur));
        var p = (t - step * segDur) / segDur;
        var ord = [0, 1, 2];
        for (var s = 0; s < step; s++) {
          var sw = SWAPS[s];
          var tmp = ord[sw[0]]; ord[sw[0]] = ord[sw[1]]; ord[sw[1]] = tmp;
        }
        for (var k = 0; k < 3; k++) coords[ord[k]].x = DRAW.slots[k];
        var a = SWAPS[step][0], b = SWAPS[step][1];
        var ca = ord[a], cb = ord[b];
        var sm = 0.5 - 0.5 * Math.cos(p * Math.PI);
        coords[ca].x = DRAW.slots[a] + (DRAW.slots[b] - DRAW.slots[a]) * sm;
        coords[cb].x = DRAW.slots[b] + (DRAW.slots[a] - DRAW.slots[b]) * sm;
        coords[ca].y = DRAW.cupY - Math.sin(p * Math.PI) * 24;
        coords[cb].y = DRAW.cupY + Math.sin(p * Math.PI) * 20;
      }
    }

    var cupX = coords[target].x;
    if (revealed) coords[target].lift = Math.min(1, openT / LIFT_T) * CUP_LIFT;

    /* 동전 (컵보다 먼저 그려서, 컵이 덮고 있다가 열리면 굴러 나오게) */
    if (revealed) {
      var spots = coinSpots(nCoins, cupX);
      for (var c = 0; c < spots.length; c++) {
        var spot = spots[c];
        var ct0 = COIN_T0 + c * COIN_GAP;
        var cp = TG.clamp((openT - ct0) / COIN_DUR, 0, 1);
        if (cp <= 0) continue;
        var ease = 1 - Math.pow(1 - cp, 2.2);
        var x = cupX + (spot.x - cupX) * ease;
        var y = (DRAW.cupY + 38) + (spot.y - (DRAW.cupY + 38)) * ease - Math.sin(cp * Math.PI) * 34;
        if (cp >= 1) { y = spot.y; }
        drawCoin(g, x, y, spot.r, c + 1, cp >= 1 ? 0 : cp * Math.PI * 3);
      }
    }

    /* 컵 (아래에 있는 것부터) */
    var drawOrder = [0, 1, 2].slice().sort(function (a1, b1) { return coords[a1].y - coords[b1].y; });
    var verdictAt = COIN_T0 + Math.max(0, nCoins - 1) * COIN_GAP + COIN_DUR;
    var picking = (st.phase === 'vote' && Math.max(0, (now - st.startedAt) / 1000) >= SHUFFLE_T);
    for (var d = 0; d < 3; d++) {
      var id = drawOrder[d];
      var chosen = false, dim = false;
      if (picking || revealed) { chosen = (id === target); dim = !chosen; }
      var label = (id + 1) + '번';
      drawCup(g, coords[id].x, coords[id].y, coords[id].lift, chosen, dim, label);
    }

    /* 목표 컵 화살표 */
    if (picking) {
      var bob = Math.sin((now / 1000 - st.startedAt / 1000) * 6) * 6;
      g.fillStyle = '#fde047';
      g.font = '900 22px sans-serif';
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.fillText('⬇', cupX, 52 + bob);
    }

    /* 동전 개수 · 홀짝 공개 */
    if (revealed && openT >= verdictAt) {
      var par = parityOf(nCoins);
      var txt = '동전 ' + nCoins + '개 → ' + (par === 'odd' ? '홀' : '짝');
      g.font = '900 17px sans-serif';
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      var w = g.measureText(txt).width + 28;
      var bx = DRAW.W / 2 - w / 2, by = DRAW.H - 34;
      g.fillStyle = par === 'odd' ? 'rgba(37,99,235,.9)' : 'rgba(220,38,38,.9)';
      rrect(g, bx, by, w, 26, 13);
      g.fill();
      g.strokeStyle = par === 'odd' ? '#93c5fd' : '#fca5a5';
      g.lineWidth = 1.5;
      g.stroke();
      g.fillStyle = '#fff';
      g.fillText(txt, DRAW.W / 2, by + 14);
    }
  }

  /* ─────────────────────────────────────
     게임 등록
     ───────────────────────────────────── */
  TG.registerGame({
    id: 'oddeven',
    emoji: '🥤',
    name: '야바위 홀짝',
    short: '3컵 셔플 · 홀짝 생존 서바이벌',
    desc: '3개 컵이 쉭쉭 섞이면 시스템이 컵 하나를 지정해요. 그 컵 안의 동전이 홀수인지 짝수인지 투표하고, 컵을 열어 살아남는 서바이벌! (길드원 모두 같은 화면으로 실시간 진행)',
    mount: function (body, ctx) {

      /* ── 스타일 (이 게임에서만 쓰는 클래스) ── */
      if (!document.getElementById('oe-style')) {
        var css = document.createElement('style');
        css.id = 'oe-style';
        css.textContent = [
          '.oe{font-family:inherit}',
          '.oe-head{display:flex;justify-content:space-between;align-items:center;gap:8px;margin-bottom:10px;flex-wrap:wrap}',
          '.oe-round{font-size:15px;font-weight:900;color:var(--gold2)}',
          '.oe-phase{font-size:11px;font-weight:800;padding:4px 10px;border-radius:999px;background:rgba(148,163,184,.12);border:1px solid var(--line-strong);color:var(--dim);white-space:nowrap}',
          '.oe-phase.vote{background:rgba(246,196,83,.16);border-color:rgba(246,196,83,.5);color:var(--gold2)}',
          '.oe-phase.result{background:rgba(52,211,153,.16);border-color:rgba(52,211,153,.5);color:#a7f3d0}',
          '.oe-stage{position:relative;max-width:520px;margin:0 auto;border-radius:14px;padding:8px;background:radial-gradient(ellipse at 50% 30%,rgba(20,83,45,.55),rgba(3,10,7,.92));border:1px solid rgba(146,64,14,.6);display:flex;flex-direction:column;align-items:center;gap:8px}',
          '.oe-stage canvas{width:100%;max-width:440px;height:auto;display:block;border-radius:11px}',
          '.oe-banner{width:100%;text-align:center;font-size:13px;font-weight:900;line-height:1.45;padding:9px 10px;border-radius:10px;background:rgba(15,23,42,.88);border:1px solid rgba(148,163,184,.18);color:#e2e8f0;min-height:40px;display:flex;align-items:center;justify-content:center}',
          '.oe-banner.idle{color:#cbd5e1}',
          '.oe-banner.pick{background:rgba(245,158,11,.2);border-color:rgba(251,191,36,.55);color:#fde68a}',
          '.oe-banner.odd{background:rgba(37,99,235,.26);border-color:rgba(96,165,250,.6);color:#bfdbfe}',
          '.oe-banner.even{background:rgba(220,38,38,.24);border-color:rgba(248,113,113,.6);color:#fecaca}',
          '.oe-banner.win{background:rgba(16,185,129,.2);border-color:rgba(52,211,153,.6);color:#a7f3d0}',
          '.oe-ctrl{display:flex;gap:8px;flex-wrap:wrap;align-items:center;margin-top:12px}',
          '.oe-ctrl .btn{flex:1 1 160px}',
          '.oe-host{font-size:11px;color:var(--dim2);width:100%}',
          '.oe-ballot{margin-top:12px;border-radius:13px;padding:11px;background:rgba(255,255,255,.03);border:1px solid var(--line)}',
          '.oe-meline{display:flex;align-items:center;gap:8px;flex-wrap:wrap}',
          '.oe-meline label{font-size:11.5px;font-weight:800;color:var(--dim)}',
          '.oe-meline select{flex:1 1 150px;min-width:0;padding:8px 28px 8px 10px;font-size:13px;border-radius:10px}',
          '.oe-live{font-size:10.5px;font-weight:800;color:var(--emerald);white-space:nowrap}',
          '.oe-vote{display:grid;grid-template-columns:1fr 1fr;gap:9px;margin-top:10px}',
          '.oe-vbtn{padding:15px 8px;border-radius:12px;font-size:16px;font-weight:900;font-family:inherit;cursor:pointer;border:1.5px solid;transition:.15s;line-height:1.2}',
          '.oe-vbtn:active{transform:scale(.97)}',
          '.oe-vbtn.odd{background:rgba(37,99,235,.16);border-color:rgba(96,165,250,.5);color:#bfdbfe}',
          '.oe-vbtn.even{background:rgba(220,38,38,.16);border-color:rgba(248,113,113,.5);color:#fecaca}',
          '.oe-vbtn.odd.on{background:linear-gradient(180deg,#3b82f6,#1d4ed8);border-color:#93c5fd;color:#fff;box-shadow:0 6px 18px -8px rgba(59,130,246,.9)}',
          '.oe-vbtn.even.on{background:linear-gradient(180deg,#f87171,#dc2626);border-color:#fca5a5;color:#fff;box-shadow:0 6px 18px -8px rgba(248,113,113,.9)}',
          '.oe-vbtn:disabled{opacity:.4;cursor:not-allowed;transform:none}',
          '.oe-msg{margin-top:8px;font-size:11.5px;font-weight:700;color:var(--dim);min-height:16px;text-align:center}',
          '.oe-msg.bad{color:#fda4af}',
          '.oe-teams{display:grid;grid-template-columns:1fr 1fr;gap:9px;margin-top:10px}',
          '.oe-team{border-radius:12px;padding:9px;border:1px solid var(--line);background:rgba(15,23,42,.72);transition:.3s}',
          '.oe-team.odd{border-color:rgba(96,165,250,.45)}',
          '.oe-team.even{border-color:rgba(251,113,133,.45)}',
          '.oe-team.win{border-color:#34d399;background:rgba(6,78,59,.45);box-shadow:0 0 16px rgba(52,211,153,.22)}',
          '.oe-team.lose{opacity:.45;filter:grayscale(.5)}',
          '.oe-team-h{display:flex;justify-content:space-between;align-items:center;gap:6px;font-size:12px;font-weight:900;margin-bottom:7px}',
          '.oe-team-h b{font-size:11px;color:var(--dim)}',
          '.oe-chips{display:flex;flex-wrap:wrap;gap:4px;min-height:22px}',
          '.oe-chip{font-size:11.5px;font-weight:800;padding:3px 8px;border-radius:999px;background:rgba(255,255,255,.08);border:1px solid transparent}',
          '.oe-chip.me{border-color:var(--gold);color:var(--gold2)}',
          '.oe-chip.dead{opacity:.45;text-decoration:line-through}',
          '.oe-none{font-size:11px;color:var(--dim2)}',
          '.oe-surv{display:grid;grid-template-columns:1fr 1fr;gap:9px;margin-top:9px}',
          '.oe-sbox{border-radius:12px;padding:9px;border:1px solid rgba(52,211,153,.42);background:rgba(6,78,59,.2)}',
          '.oe-sbox.dead{border-color:rgba(100,116,139,.35);background:rgba(30,41,59,.4)}',
          '.oe-sbox .oe-team-h span{color:#6ee7b7}',
          '.oe-sbox.dead .oe-team-h span{color:#94a3b8}',
          '.oe-champ{margin-top:11px;border-radius:14px;padding:14px;text-align:center;background:radial-gradient(circle at 50% 0%,rgba(246,196,83,.3),rgba(20,26,42,.92));border:1px solid rgba(246,196,83,.45);animation:pop .4s ease}',
          '.oe-champ .crown{font-size:26px}',
          '.oe-champ b{display:block;font-size:18px;margin-top:3px;background:linear-gradient(92deg,#fff,var(--gold));-webkit-background-clip:text;background-clip:text;color:transparent}',
          '.oe-champ span{font-size:11.5px;color:var(--dim);display:block;margin-top:3px}',
          '.oe-foot{margin-top:10px;font-size:11px;color:var(--dim2);line-height:1.5}',
          '@media (max-width:420px){.oe-teams,.oe-surv{grid-template-columns:1fr}.oe-vbtn{font-size:15px;padding:13px 6px}}'
        ].join('\n');
        document.head.appendChild(css);
      }

      body.innerHTML =
        '<div class="oe">' +
          '<div class="oe-head">' +
            '<div class="oe-round" id="oeRound">🥤 야바위 홀짝</div>' +
            '<div class="oe-phase" id="oePhase">대기 중</div>' +
          '</div>' +
          '<div class="oe-stage">' +
            '<canvas id="oeCv" width="' + DRAW.W + '" height="' + DRAW.H + '"></canvas>' +
            '<div class="oe-banner" id="oeBanner">▶ 참가자를 고르고 [라운드 시작]을 눌러 주세요</div>' +
          '</div>' +
          '<div class="oe-ctrl">' +
            '<button class="btn primary" id="oeStart">▶ 라운드 시작 / 컵 섞기</button>' +
            '<button class="btn gold" id="oeOpen" hidden>🥤 컵 열기 &amp; 결과 공개</button>' +
            '<button class="btn emerald" id="oeNext" hidden>▶ 다음 라운드 (생존자만)</button>' +
            '<button class="btn" id="oeAgain" hidden>🔄 새 게임</button>' +
            '<button class="btn" id="oeLogBtn" hidden>📜 기록 남기기</button>' +
            '<button class="btn danger" id="oeEnd" hidden>🏁 게임 종료</button>' +
            '<span class="oe-host" id="oeHost"></span>' +
          '</div>' +
          '<div class="oe-ballot">' +
            '<div class="oe-meline">' +
              '<label for="oeWho">내 닉네임</label>' +
              '<select id="oeWho"></select>' +
              '<button class="btn small" id="oeName">✏️ 직접 입력</button>' +
              '<span class="oe-live" id="oeLive">● 실시간</span>' +
            '</div>' +
            '<div class="oe-vote">' +
              '<button class="oe-vbtn odd" id="oeOdd">🔵 홀</button>' +
              '<button class="oe-vbtn even" id="oeEven">🔴 짝</button>' +
            '</div>' +
            '<div class="oe-msg" id="oeMsg"></div>' +
          '</div>' +
          '<div class="oe-teams">' +
            '<div class="oe-team odd" id="oeOddBox">' +
              '<div class="oe-team-h"><span>🔵 홀 투표</span><b id="oeOddN">0명</b></div>' +
              '<div class="oe-chips" id="oeOddList"></div>' +
            '</div>' +
            '<div class="oe-team even" id="oeEvenBox">' +
              '<div class="oe-team-h"><span>🔴 짝 투표</span><b id="oeEvenN">0명</b></div>' +
              '<div class="oe-chips" id="oeEvenList"></div>' +
            '</div>' +
          '</div>' +
          '<div class="oe-surv" id="oeSurv" hidden>' +
            '<div class="oe-sbox">' +
              '<div class="oe-team-h"><span>✅ 생존자 (투표 가능)</span><b id="oeAliveN">0명</b></div>' +
              '<div class="oe-chips" id="oeAliveList"></div>' +
            '</div>' +
            '<div class="oe-sbox dead">' +
              '<div class="oe-team-h"><span>💀 탈락자 (관전)</span><b id="oeDeadN">0명</b></div>' +
              '<div class="oe-chips" id="oeDeadList"></div>' +
            '</div>' +
          '</div>' +
          '<div class="oe-champ" id="oeChamp" hidden></div>' +
          '<div class="oe-foot" id="oeFoot">컵 3개가 섞인 뒤 시스템이 컵 하나를 골라요. 동전 개수는 컵을 열기 전까지 비밀이에요!</div>' +
        '</div>';

      var els = {};
      ['oeRound', 'oePhase', 'oeCv', 'oeBanner', 'oeStart', 'oeOpen', 'oeNext', 'oeAgain', 'oeLogBtn', 'oeEnd',
        'oeHost', 'oeWho', 'oeName', 'oeLive', 'oeOdd', 'oeEven', 'oeMsg',
        'oeOddBox', 'oeOddN', 'oeOddList', 'oeEvenBox', 'oeEvenN', 'oeEvenList',
        'oeSurv', 'oeAliveN', 'oeAliveList', 'oeDeadN', 'oeDeadList', 'oeChamp', 'oeFoot'].forEach(function (id) {
        els[id] = body.querySelector('#' + id);
      });

      var cur = blank();
      var sig = '';
      var pollTimer = null;
      var rafId = 0;
      var lastSub = '';
      var rtChannel = null;
      var kick = 0;

      /* ── 내 닉네임 ── */
      function myName() {
        var n = '';
        try { n = localStorage.getItem(LS_ME) || ''; } catch (_) {}
        if (n) return n;
        var uid = store.myUid && store.myUid();
        var m = uid && store.findMember ? store.findMember(uid) : null;
        return m ? m.mainName : '';
      }
      function setMyName(n) {
        try { localStorage.setItem(LS_ME, n || ''); } catch (_) {}
      }

      /* ── 파생 값 ── */
      function aliveList(st) { return st.players.filter(function (p) { return p.alive; }).map(function (p) { return p.name; }); }
      function deadList(st) { return st.players.filter(function (p) { return !p.alive; }); }
      function oddList(st) {
        return st.players.map(function (p) { return p.name; }).filter(function (n) { return st.votes[n] === 'odd'; });
      }
      function evenList(st) {
        return st.players.map(function (p) { return p.name; }).filter(function (n) { return st.votes[n] === 'even'; });
      }
      function verdictAt(st) {
        return COIN_T0 + Math.max(0, coinsOf(st.seed) - 1) * COIN_GAP + COIN_DUR;
      }
      function subPhase(st, now) {
        if (st.phase === 'vote') {
          return (Math.max(0, now - st.startedAt) / 1000 < SHUFFLE_T) ? 'shuffle' : 'pick';
        }
        if (st.phase === 'result' || st.phase === 'final') {
          return (Math.max(0, now - st.openedAt) / 1000 < verdictAt(st)) ? 'opening' : 'verdict';
        }
        return st.phase;
      }

      /* ── 닉네임 목록 ── */
      function fillWho(st) {
        var names = [];
        function add(n) { if (n && names.indexOf(n) < 0) names.push(n); }
        st.players.forEach(function (p) { add(p.name); });
        try { TG.picker.getSelected().forEach(function (p) { add(p.name); }); } catch (_) {}
        (store.members || []).slice(0, 40).forEach(function (m) { add(m.mainName); });
        add(myName());
        var me = myName();
        var dead = {};
        st.players.forEach(function (p) { if (!p.alive) dead[p.name] = 1; });
        (st.outNames || []).forEach(function (n) { dead[n] = 1; });
        els.oeWho.innerHTML = '<option value="">— 닉네임 선택 —</option>' + names.map(function (n) {
          return '<option value="' + TG.esc(n) + '">' + TG.esc(n) + (dead[n] ? ' 💀' : '') + '</option>';
        }).join('');
        els.oeWho.value = (me && names.indexOf(me) >= 0) ? me : '';
      }

      function chips(names, st, extraCls) {
        if (!names.length) return '<span class="oe-none">없음</span>';
        var me = myName();
        return names.map(function (n) {
          var p = null;
          for (var i = 0; i < st.players.length; i++) if (st.players[i].name === n) { p = st.players[i]; break; }
          var cls = 'oe-chip' + (n === me ? ' me' : '') + ((p && !p.alive) ? ' dead' : '');
          return '<span class="' + cls + '">' + TG.esc(n) + '</span>';
        }).join('');
      }

      /* ── 화면 그리기 ── */
      function paint() {
        var st = cur;
        var now = Date.now();
        var sp = subPhase(st, now);
        var nCoins = coinsOf(st.seed);
        var par = parityOf(nCoins);
        var me = myName();
        var mine = me ? st.votes[me] : '';

        els.oeRound.textContent = st.phase === 'idle'
          ? '🥤 야바위 홀짝 · 대기 중'
          : (st.phase === 'final' ? '🥤 야바위 홀짝 · 최종 결과' : '🥤 야바위 홀짝 · ' + st.round + '라운드');

        var badge = st.phase === 'final'
          ? (sp === 'opening' ? '3. 컵 여는 중' : '🏆 최종 결과')
          : ({ idle: '대기 중', shuffle: '1. 컵 섞는 중', pick: '2. 목표 컵 지정', opening: '3. 컵 여는 중', verdict: '결과 공개' }[sp] || '대기 중');
        els.oePhase.textContent = badge;
        els.oePhase.className = 'oe-phase' + (sp === 'pick' ? ' vote' : (sp === 'opening' || sp === 'verdict') ? ' result' : '');

        /* 안내 배너 */
        var bt = '', bc = 'idle';
        if (st.phase === 'idle') {
          var nSel = 0;
          try { nSel = TG.picker.getSelected().length; } catch (_) {}
          bt = '▶ 참가자를 고르고 [라운드 시작 / 컵 섞기]를 눌러 주세요 · 지금 ' + nSel + '명 선택';
        } else if (sp === 'shuffle') {
          bt = '🥤 3개 컵이 쉭쉭 섞이고 있어요...';
          bc = 'idle';
        } else if (sp === 'pick') {
          bt = '🎯 ' + (targetOf(st.seed) + 1) + '번 컵에는 동전이 몇 개(홀/짝) 들었을까요? — 홀/짝 투표!';
          bc = 'pick';
        } else if (sp === 'opening') {
          bt = '🥤 컵을 여는 중... 동전이 또르륵!';
          bc = 'idle';
        } else {
          var a = aliveList(st).length, d = deadList(st).length;
          var winSide = par === 'odd' ? '홀' : '짝';
          bt = (par === 'odd' ? '🔵' : '🔴') + ' 동전 ' + nCoins + '개 → ' + winSide + '! ' +
            winSide + ' 팀 ' + (par === 'odd' ? oddList(st).length : evenList(st).length) + '명 ✅ 생존 · ' +
            '다른 팀 💀 탈락' + (st.phase === 'final' && st.winner ? ' — 🏆 ' + st.winner : '');
          bc = par === 'odd' ? 'odd' : 'even';
          if (st.phase === 'final') bc = 'win';
        }
        if (els.oeBanner.textContent !== bt) els.oeBanner.textContent = bt;
        els.oeBanner.className = 'oe-banner ' + bc;

        /* 진행 버튼 */
        els.oeStart.hidden = !(st.phase === 'idle');
        els.oeOpen.hidden = !(st.phase === 'vote');
        els.oeNext.hidden = !(st.phase === 'result');
        els.oeAgain.hidden = !(st.phase === 'final');
        els.oeLogBtn.hidden = !(st.phase === 'final' && !st.logged);
        els.oeEnd.hidden = !(st.phase === 'vote' || st.phase === 'result');
        els.oeOpen.disabled = (sp === 'shuffle');
        els.oeOpen.textContent = sp === 'shuffle' ? '🥤 섞이는 중...' : '🥤 컵 열기 & 결과 공개';
        els.oeHost.textContent = st.host ? ('🎙 진행: ' + st.host) : '';

        /* 내 닉네임 */
        if (document.activeElement !== els.oeWho) fillWho(st);
        els.oeLive.textContent = store.sb ? '● 실시간' : '⚠ 이 기기에서만';

        /* 투표 버튼 */
        var myP = null;
        for (var i = 0; i < st.players.length; i++) if (st.players[i].name === me) { myP = st.players[i]; break; }
        var isOut = !!me && (st.outNames || []).indexOf(me) >= 0;
        var canVote = (st.phase === 'vote' && sp === 'pick' && !!me && !isOut && (!myP || myP.alive));
        els.oeOdd.disabled = !canVote;
        els.oeEven.disabled = !canVote;
        els.oeOdd.className = 'oe-vbtn odd' + (mine === 'odd' ? ' on' : '');
        els.oeEven.className = 'oe-vbtn even' + (mine === 'even' ? ' on' : '');

        var msg = '', bad = false;
        if (st.phase === 'idle') {
          msg = '라운드가 시작되면 내 닉네임을 골라 홀/짝을 눌러 주세요.';
        } else if (st.phase === 'vote') {
          if (!me) { msg = '👆 내 닉네임을 먼저 골라 주세요'; bad = true; }
          else if (isOut) { msg = '💀 ' + me + '님은 이미 탈락 — 이번 라운드는 관전이에요'; bad = true; }
          else if (myP && !myP.alive) { msg = '💀 ' + me + '님은 ' + (myP.out ? myP.out + '라운드에서 탈락' : '탈락') + ' — 이번 라운드는 관전이에요'; bad = true; }
          else if (sp === 'shuffle') { msg = '컵이 다 섞이면 투표할 수 있어요'; }
          else if (mine) { msg = (mine === 'odd' ? '🔵 홀' : '🔴 짝') + ' 투표 완료 — 한 번 더 누르면 취소돼요'; }
          else { msg = '🔵 홀 / 🔴 짝 중 하나를 눌러 주세요'; }
        } else if (st.phase === 'result') {
          msg = '▶ [다음 라운드]를 누르면 생존자만 이어서 진행해요';
        } else if (st.phase === 'final') {
          msg = st.logged ? '📜 기록에 이번 결과를 남겼어요' : '📜 [기록 남기기]로 이벤트 기록에 남길 수 있어요';
        }
        if (els.oeMsg.textContent !== msg) els.oeMsg.textContent = msg;
        els.oeMsg.className = 'oe-msg' + (bad ? ' bad' : '');

        /* 홀/짝 팀 */
        var odd = oddList(st), even = evenList(st);
        els.oeOddN.textContent = odd.length + '명';
        els.oeEvenN.textContent = even.length + '명';
        els.oeOddList.innerHTML = chips(odd, st);
        els.oeEvenList.innerHTML = chips(even, st);
        var judged = (st.phase === 'result' || st.phase === 'final') && sp === 'verdict';
        els.oeOddBox.className = 'oe-team odd' + (judged ? (par === 'odd' ? ' win' : ' lose') : '');
        els.oeEvenBox.className = 'oe-team even' + (judged ? (par === 'even' ? ' win' : ' lose') : '');

        /* 생존자 / 탈락자 */
        var showSurv = (st.phase === 'result' || st.phase === 'final') && sp === 'verdict';
        els.oeSurv.hidden = !showSurv;
        if (showSurv) {
          var alive = aliveList(st), dead = deadList(st);
          els.oeAliveN.textContent = alive.length + '명';
          els.oeDeadN.textContent = dead.length + '명';
          els.oeAliveList.innerHTML = chips(alive, st);
          els.oeDeadList.innerHTML = dead.length ? dead.map(function (p) {
            return '<span class="oe-chip dead' + (p.name === me ? ' me' : '') + '">' + TG.esc(p.name) +
              (p.out ? ' <small>' + p.out + 'R</small>' : '') + '</span>';
          }).join('') : '<span class="oe-none">없음</span>';
        }

        /* 최종 우승 */
        if (st.phase === 'final' && sp === 'verdict') {
          els.oeChamp.hidden = false;
          var winner = st.winner;
          els.oeChamp.innerHTML = winner
            ? '<div class="crown">🏆</div><b>' + TG.esc(winner) + '</b><span>' + st.round + '라운드 최종 우승 · 생존 ' + aliveList(st).length + '명</span>'
            : '<div class="crown">😱</div><b>우승자 없음</b><span>전원 탈락! 다음 판에 다시 도전해요</span>';
        } else {
          els.oeChamp.hidden = true;
        }

        els.oeFoot.textContent = st.phase === 'idle'
          ? '컵 3개가 섞인 뒤 시스템이 컵 하나를 골라요. 동전 개수는 컵을 열기 전까지 비밀이에요!'
          : '동전이 홀수면 🔵 홀 팀 생존, 짝수면 🔴 짝 팀 생존 — 반대쪽은 탈락! (미투표도 탈락이에요)';
      }

      /* ── 상태 반영 ── */
      function applyState(st, fromPoll) {
        var ns = (st.updatedAt || '') + '|' + st.rev + '|' + st.phase + '|' + st.round;
        if (fromPoll && ns === sig) return;
        sig = ns;
        cur = st;
        if (!store.sb) saveCache(st);
        fillWho(st);
        lastSub = '';
        paint();
      }

      /* ── 저장(변경) 큐 ── */
      var queue = Promise.resolve();
      function mutate(fn) {
        queue = queue.then(function () {
          return readState().then(function (latest) {
            var out = fn(latest || blank());
            if (!out) return null;
            out.updatedAt = new Date().toISOString();
            out.rev = (Number(out.rev) || 0) + 1;
            if (!store.sb) { saveCache(out); applyState(out); return out; }
            return store.sb.from('maple_guild_event').upsert({
              id: OE_ID,
              state: { oddEven: out },
              updated_at: new Date().toISOString()
            }).then(function (res) {
              if (res.error) throw res.error;
              applyState(out);
              return out;
            });
          });
        }).catch(function (e) {
          console.warn('oddeven save failed', e && (e.message || e));
          TG.toast('저장 실패 — 실시간 연결을 확인해 주세요', 'bad');
          return null;
        });
        return queue;
      }

      /* ── 진행 동작 ── */
      function startRound(fromFinal) {
        var parts = [];
        try { parts = TG.picker.getSelected(); } catch (_) {}
        if (parts.length < 2) {
          TG.toast('위쪽 미니게임 참가자를 2명 이상 골라 주세요 (지금 ' + parts.length + '명)', 'bad');
          return;
        }
        if (parts.length > 40) parts = parts.slice(0, 40);
        var me = myName();

        function go() {
          mutate(function (st) {
            if (st.phase !== 'idle' && st.phase !== 'final') return null;
            st.phase = 'vote';
            st.round = 1;
            st.seed = TG.uid('oe') + Date.now().toString(36);
            st.startedAt = Date.now();
            st.openedAt = 0;
            st.votes = {};
            st.log = [];
            st.outNames = [];
            st.winner = '';
            st.logged = false;
            st.players = parts.map(function (p) { return { key: p.key || p.name, name: p.name, alive: true, out: 0 }; });
            st.host = me || '진행자';
            return st;
          }).then(function (r) {
            if (r) { TG.sfx.go(); TG.toast('1라운드 시작! 컵이 섞여요 🥤', 'good'); }
          });
        }

        if (fromFinal) { go(); return; }
        if (cur.phase === 'idle' && cur.round > 0) {
          TG.modal({ title: '🔄 새로 시작', message: '지금 판을 끝내고 1라운드부터 새로 시작할까요?', okText: '새로 시작' })
            .then(function (r) { if (r.ok) go(); });
          return;
        }
        go();
      }

      function openRound() {
        if (cur.phase !== 'vote') { TG.toast('이미 열렸어요 — 새로고침 해 주세요', 'bad'); return; }
        var voted = Object.keys(cur.votes).length;
        function go() {
          mutate(function (st) {
            if (st.phase !== 'vote') return null;
            var n = coinsOf(st.seed);
            var par = parityOf(n);
            var dead = [];
            st.players = st.players.map(function (p) {
              var v = st.votes[p.name];
              var alive = (v === par);
              if (!alive) dead.push(p.name);
              return { key: p.key, name: p.name, alive: alive, out: alive ? 0 : st.round };
            });
            st.outNames = st.outNames.concat(dead.filter(function (n) { return st.outNames.indexOf(n) < 0; }));
            st.log = (st.log || []).concat([{
              r: st.round, c: n, p: par,
              a: st.players.filter(function (p) { return p.alive; }).map(function (p) { return p.name; }),
              d: dead
            }]).slice(-30);
            st.openedAt = Date.now();
            var alive = st.players.filter(function (p) { return p.alive; });
            if (alive.length <= 1) {
              st.phase = 'final';
              st.winner = alive.length ? alive[0].name : '';
            } else {
              st.phase = 'result';
            }
            return st;
          }).then(function (r) {
            if (!r) return;
            if (r.phase === 'final') {
              TG.sfx.win();
              TG.toast(r.winner ? ('🏆 최종 우승: ' + r.winner) : '😱 전원 탈락', r.winner ? 'good' : 'bad');
              saveHistory(r);
            }
          });
        }
        if (!voted) {
          TG.modal({ title: '🥤 컵 열기', message: '아직 아무도 투표하지 않았어요. 이대로 열면 전원 탈락이에요. 그래도 열까요?', okText: '열기', danger: true })
            .then(function (r) { if (r.ok) go(); });
          return;
        }
        go();
      }

      function nextRound() {
        if (cur.phase !== 'result') { TG.toast('지금은 다음 라운드를 열 수 없어요', 'bad'); return; }
        var me = myName();
        mutate(function (st) {
          if (st.phase !== 'result') return null;
          var alive = st.players.filter(function (p) { return p.alive; });
          if (alive.length <= 1) return null;
          st.phase = 'vote';
          st.round = Number(st.round) + 1;
          st.seed = TG.uid('oe') + Date.now().toString(36);
          st.startedAt = Date.now();
          st.openedAt = 0;
          st.votes = {};
          st.players = alive.map(function (p) { return { key: p.key, name: p.name, alive: true, out: 0 }; });
          st.host = me || st.host;
          return st;
        }).then(function (r) {
          if (r) { TG.sfx.go(); TG.toast(r.round + '라운드 시작 — 생존자 ' + r.players.length + '명!', 'good'); }
        });
      }

      function endGame() {
        var me = myName();
        TG.modal({ title: '🏁 게임 종료', message: '지금 생존자를 최종 우승자로 정하고 기록을 남길까요?', okText: '종료', danger: true })
          .then(function (r) {
            if (!r.ok) return;
            mutate(function (st) {
              if (st.phase === 'idle') return null;
              var alive = st.players.filter(function (p) { return p.alive; });
              st.phase = 'final';
              st.winner = alive.length === 1 ? alive[0].name : (alive.length > 1 ? alive[0].name + ' 외 ' + (alive.length - 1) + '명' : '');
              st.logged = false;
              st.host = me || st.host;
              return st;
            }).then(function (r2) { if (r2) saveHistory(r2); });
          });
      }

      /* ── 기록 (TG.saveHistory) ── */
      function buildHistoryText(st) {
        var lines = [];
        lines.push('🥤 야바위 홀짝 서바이벌 · 최종 결과');
        lines.push('');
        (st.log || []).forEach(function (r) {
          lines.push('R' + r.r + ' · 동전 ' + r.c + '개 → ' + (r.p === 'odd' ? '홀 🔵' : '짝 🔴'));
          lines.push('   ✅ 생존(' + r.a.length + '): ' + (r.a.join(', ') || '없음'));
          lines.push('   💀 탈락(' + r.d.length + '): ' + (r.d.join(', ') || '없음'));
        });
        if (!(st.log || []).length) lines.push('(기록된 라운드 없음)');
        lines.push('');
        lines.push('🏆 최종 우승: ' + (st.winner || '없음 (전원 탈락)'));
        lines.push('👥 마지막 생존자: ' + (aliveList(st).join(', ') || '없음'));
        return TG.resultText('🥤 야바위 홀짝 서바이벌', lines) + '\n';
      }
      if (!TG.saveHistory) {
        TG.saveHistory = function (entry) { return store.addHistory(entry); };
      }
      function saveHistory(st) {
        if (!st || st.logged) return Promise.resolve(false);
        var me = myName();
        return TG.saveHistory({
          id: TG.uid('h'),
          ts: Date.now(),
          game: 'oddeven',
          title: '🥤 야바위 홀짝',
          text: buildHistoryText(st),
          who: me || ''
        }).then(function () {
          TG.toast('📜 이벤트 기록에 남겼어요', 'good');
          return mutate(function (s) { s.logged = true; return s; });
        }).catch(function (e) {
          console.warn('history save failed', e);
          TG.toast('기록 저장 실패 — [📜 기록 남기기]로 다시 시도해 주세요', 'bad');
          return false;
        });
      }

      /* ── 투표 ── */
      function castVote(side) {
        var me = myName();
        if (!me) { TG.toast('먼저 내 닉네임을 골라 주세요', 'bad'); return; }
        if (cur.phase !== 'vote') { TG.toast('지금은 투표할 수 없어요', 'bad'); return; }
        if ((cur.outNames || []).indexOf(me) >= 0) { TG.toast('이미 탈락한 사람이에요 — 관전으로 지켜봐 주세요', 'bad'); return; }
        var myP = null;
        for (var i = 0; i < cur.players.length; i++) if (cur.players[i].name === me) { myP = cur.players[i]; break; }
        if (myP && !myP.alive) { TG.toast('이미 탈락했어요 — 이번 라운드는 관전이에요', 'bad'); return; }

        var want = (cur.votes[me] === side) ? null : side;
        mutate(function (st) {
          if (st.phase !== 'vote') return null;
          if ((st.outNames || []).indexOf(me) >= 0) return null;
          var p = null;
          for (var j = 0; j < st.players.length; j++) if (st.players[j].name === me) { p = st.players[j]; break; }
          if (p && !p.alive) return null;
          if (!p) st.players.push({ key: 'n:' + me, name: me, alive: true, out: 0 });
          if (want) st.votes[me] = want; else delete st.votes[me];
          return st;
        }).then(function (r) {
          if (!r) return;
          TG.sfx.pop();
          if (!want) { TG.toast('투표를 취소했어요'); return; }
          /* 다른 사람과 동시에 눌러 덮였는지 한 번만 확인 */
          if (cur.votes[me] !== want) {
            mutate(function (st) {
              if (st.phase !== 'vote') return null;
              st.votes[me] = want;
              return st;
            });
          }
        });
      }

      /* ── 이벤트 연결 ── */
      els.oeStart.addEventListener('click', function () { startRound(false); });
      els.oeAgain.addEventListener('click', function () { startRound(true); });
      els.oeOpen.addEventListener('click', openRound);
      els.oeNext.addEventListener('click', nextRound);
      els.oeLogBtn.addEventListener('click', function () { saveHistory(cur); });
      els.oeEnd.addEventListener('click', endGame);
      els.oeOdd.addEventListener('click', function () { castVote('odd'); });
      els.oeEven.addEventListener('click', function () { castVote('even'); });
      els.oeWho.addEventListener('change', function () {
        setMyName(els.oeWho.value);
        paint();
      });
      els.oeName.addEventListener('click', function () {
        TG.modal({ title: '✏️ 내 닉네임', message: '명단에 없는 이름이면 직접 적어 주세요.', input: true, value: myName(), placeholder: '닉네임', okText: '적용' })
          .then(function (r) {
            if (!r.ok) return;
            var n = String(r.value || '').trim().slice(0, 24);
            if (!n) { TG.toast('이름을 적어 주세요', 'bad'); return; }
            setMyName(n);
            fillWho(cur);
            paint();
            TG.toast('내 닉네임: ' + n, 'good');
          });
      });

      /* 참가자 선택이 바뀌면 대기 화면 문구 갱신 + 이벤트 종료 버튼 */
      var unPicker = ctx.onPicker(function () { if (cur.phase === 'idle') paint(); });

      /* ── 폴링 ── */
      function poll() {
        readState().then(function (st) {
          if (st) applyState(st, true);
        }).catch(function (e) {
          console.warn('oddeven poll failed', e && (e.message || e));
        });
      }
      function mounted() { return !!els.oeCv && document.body.contains(els.oeCv); }
      pollTimer = setInterval(function () {
        if (document.hidden || !mounted()) return;
        poll();
      }, POLL_MS);

      function onVis() { if (!document.hidden) poll(); }
      document.addEventListener('visibilitychange', onVis);

      /* ── 실시간(있으면 즉시 반영) ── */
      if (store.sb) {
        try {
          rtChannel = store.sb.channel('tteokip-oddeven-v1')
            .on('postgres_changes', { event: '*', schema: 'public', table: 'maple_guild_event', filter: 'id=eq.' + OE_ID }, function () { poll(); })
            .subscribe();
        } catch (e) { console.warn('oddeven realtime failed', e); }
      }

      /* ── 애니메이션 ── */
      function frame() {
        rafId = requestAnimationFrame(frame);
        if (document.hidden || !mounted()) return;
        var now = Date.now();
        var sp = subPhase(cur, now);
        if (sp !== lastSub) {
          lastSub = sp;
          paint();
          if (sp === 'verdict') TG.sfx.win();
        }
        drawStage(els.oeCv, cur, now);
        kick++;
        if (sp === 'shuffle' && kick % 12 === 0) TG.sfx.tick();
      }

      /* ── 시작 ── */
      var cached = loadCache();
      if (cached) { cur = cached; }
      paint();
      readState().then(function (st) { if (st) applyState(st); }).catch(function () {});
      rafId = requestAnimationFrame(frame);

      /* ── 정리 ── */
      return function cleanup() {
        if (pollTimer) clearInterval(pollTimer);
        if (rafId) cancelAnimationFrame(rafId);
        document.removeEventListener('visibilitychange', onVis);
        if (unPicker) { try { unPicker(); } catch (_) {} }
        if (rtChannel && store.sb) { try { store.sb.removeChannel(rtChannel); } catch (_) {} }
        rtChannel = null;
      };
    }
  });

  TG.ODDEVEN_ID = OE_ID;
})();
