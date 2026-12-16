/* ═══════════════════════════════════════════
   game-ladder.js — 🪜 사다리 타기
   ═══════════════════════════════════════════ */
(function () {
  var TG = window.TG;
  var COLORS = ['#f6c453', '#a78bfa', '#34d399', '#60a5fa', '#f472b6', '#fb7185',
    '#22d3ee', '#c084fc', '#4ade80', '#f59e0b', '#818cf8', '#2dd4bf'];

  var DEFAULT_PRIZES = [
    '🏆 1등 상품', '🥈 2등 상품', '🥉 3등 상품', '🍗 치킨 쿠폰',
    '☕ 커피 쿠폰', '🎁 랜덤 상품', '💀 벌칙: 길드 공지 3줄', '😱 벌칙: 다음 레이드 리더'
  ];

  function trunc(s, n) { s = String(s); return s.length > n ? s.slice(0, n - 1) + '…' : s; }

  TG.registerGame({
    id: 'ladder',
    emoji: '🪜',
    name: '사다리 타기',
    short: '참가자 ↔ 보상 1:1',
    desc: '참가자와 보상(벌칙)을 사다리로 1:1 매칭해요. 아래 칸에 보상을 한 줄에 하나씩 적으면 참가자 수에 맞춰 자동으로 맞춰집니다.',
    mount: function (body, ctx) {
      body.innerHTML =
        '<div class="field" style="margin-bottom:10px">' +
          '<span>🎁 보상 / 벌칙 목록 (한 줄에 하나)</span>' +
          '<textarea id="ladderPrizes" rows="6"></textarea>' +
        '</div>' +
        '<div class="ctrl-row">' +
          '<button class="btn primary" id="ladderBtn">🪜 사다리 타기 시작</button>' +
          '<span class="hint">참가자 수에 맞춰 보상 칸이 자동 조정돼요</span>' +
        '</div>' +
        '<div class="track-wrap" style="overflow-x:auto"><canvas id="ladderCv"></canvas></div>' +
        '<div class="ladder-status" id="ladderStatus"></div>' +
        '<div class="ladder-result-list" id="ladderResult"></div>';

      var ta = body.querySelector('#ladderPrizes');
      var cv = body.querySelector('#ladderCv');
      var g = cv.getContext('2d');
      var statusEl = body.querySelector('#ladderStatus');
      var resultEl = body.querySelector('#ladderResult');
      var startBtn = body.querySelector('#ladderBtn');

      ta.value = DEFAULT_PRIZES.join('\n');

      var LEVELS = 16;
      var st = { players: [], prizes: [], rungs: [], map: [], colors: [], geom: null };
      var anim = 0;
      var running = false;

      function readPrizes(n) {
        var lines = ta.value.split('\n').map(function (s) { return s.trim(); }).filter(function (s) { return s; });
        while (lines.length < n) lines.push('🎁 상품 ' + (lines.length + 1));
        lines = lines.slice(0, n);
        ta.value = lines.join('\n');
        return lines;
      }

      function layout() {
        var n = st.players.length;
        if (!n) { cv.width = 600; cv.height = 380; return; }
        var wrapW = cv.parentElement.clientWidth - 12;
        var W = Math.max(wrapW, n * 78 + 40);
        var H = 440;
        cv.width = W; cv.height = H;
        cv.style.maxWidth = 'none';
        cv.style.width = W + 'px';
        var padX = 26;
        var step = n > 1 ? (W - padX * 2) / (n - 1) : 0;
        st.geom = {
          W: W, H: H, padX: padX,
          topY: 56, botY: H - 56, step: step,
          x: function (i) { return n > 1 ? padX + i * step : W / 2; },
          levelY: function (r) { return this.topY + (this.botY - this.topY) * ((r + 0.5) / LEVELS); }
        };
      }

      function makeRungs(n) {
        var rungs = [];
        for (var r = 0; r < LEVELS; r++) {
          var set = {};
          var i = 0;
          while (i < n - 1) {
            if (Math.random() < 0.46) { set[i] = 1; i += 2; } else { i += 1; }
          }
          rungs.push(set);
        }
        return rungs;
      }

      function computePath(startCol) {
        var gm = st.geom;
        var pts = [{ x: gm.x(startCol), y: gm.topY }];
        var c = startCol;
        for (var r = 0; r < LEVELS; r++) {
          var y = gm.levelY(r);
          pts.push({ x: gm.x(c), y: y });
          if (st.rungs[r][c]) { c = c + 1; pts.push({ x: gm.x(c), y: y }); }
          else if (c > 0 && st.rungs[r][c - 1]) { c = c - 1; pts.push({ x: gm.x(c), y: y }); }
        }
        pts.push({ x: gm.x(c), y: gm.botY });
        return { pts: pts, endCol: c };
      }

      function prep() {
        var parts = TG.picker.getSelected();
        if (!parts.length) return false;
        var players = parts.slice(0, 16);
        if (parts.length > 16) TG.toast('사다리는 최대 16명까지 (앞 16명만 참가)', 'bad');
        st.players = players;
        st.prizes = readPrizes(players.length);
        layout();
        st.rungs = makeRungs(players.length);
        st.map = [];
        var used = {};
        for (var i = 0; i < players.length; i++) {
          var p = computePath(i);
          /* 사다리 특성상 끝 열은 서로 겹치지 않음 */
          var col = p.endCol;
          if (used[col] != null) {
            /* 방어: 혹시 겹치면 남은 열로 */
            for (var c2 = 0; c2 < players.length; c2++) if (used[c2] == null) { col = c2; break; }
          }
          used[col] = i;
          st.map.push({ player: players[i], prize: st.prizes[col], path: p.pts, color: COLORS[i % COLORS.length] });
        }
        return true;
      }

      function drawBase() {
        var gm = st.geom;
        g.clearRect(0, 0, gm.W, gm.H);
        var n = st.players.length;
        if (!n) {
          g.fillStyle = '#64748b'; g.font = 'bold 15px sans-serif'; g.textAlign = 'center';
          g.fillText('참가자를 골라 주세요', gm.W / 2, gm.H / 2);
          return;
        }
        /* 세로 기둥 */
        for (var i = 0; i < n; i++) {
          g.beginPath();
          g.moveTo(gm.x(i), gm.topY); g.lineTo(gm.x(i), gm.botY);
          g.strokeStyle = 'rgba(148,163,184,.35)'; g.lineWidth = 2; g.stroke();
        }
        /* 가로 발판 */
        for (var r = 0; r < LEVELS; r++) {
          var y = gm.levelY(r);
          for (var k in st.rungs[r]) {
            var kk = parseInt(k, 10);
            g.beginPath();
            g.moveTo(gm.x(kk), y); g.lineTo(gm.x(kk + 1), y);
            g.strokeStyle = 'rgba(246,196,83,.55)'; g.lineWidth = 3; g.stroke();
          }
        }
        /* 이름 / 보상 */
        g.textAlign = 'center'; g.textBaseline = 'middle';
        for (var j = 0; j < n; j++) {
          g.font = '900 14px -apple-system,"Malgun Gothic",sans-serif';
          g.fillStyle = st.map[j] ? st.map[j].color : '#e7ecf5';
          g.fillText(trunc(st.players[j].name, 7), gm.x(j), 26);

          g.font = '900 13px -apple-system,"Malgun Gothic",sans-serif';
          g.fillStyle = '#cbd5e1';
          g.fillText(trunc(st.prizes[j], 8), gm.x(j), gm.H - 26);
        }
      }

      function pointAt(pts, dist) {
        var acc = 0;
        for (var i = 0; i < pts.length - 1; i++) {
          var dx = pts[i + 1].x - pts[i].x, dy = pts[i + 1].y - pts[i].y;
          var len = Math.sqrt(dx * dx + dy * dy);
          if (acc + len >= dist) {
            var t = len ? (dist - acc) / len : 0;
            return { x: pts[i].x + dx * t, y: pts[i].y + dy * t, seg: i };
          }
          acc += len;
        }
        var last = pts[pts.length - 1];
        return { x: last.x, y: last.y, seg: pts.length - 2 };
      }

      function pathLen(pts) {
        var acc = 0;
        for (var i = 0; i < pts.length - 1; i++) {
          var dx = pts[i + 1].x - pts[i].x, dy = pts[i + 1].y - pts[i].y;
          acc += Math.sqrt(dx * dx + dy * dy);
        }
        return acc;
      }

      function drawProgress(p) {
        drawBase();
        var gm = st.geom;
        st.map.forEach(function (m) {
          var total = pathLen(m.path);
          var d = total * p;
          var end = pointAt(m.path, d);
          g.beginPath();
          g.moveTo(m.path[0].x, m.path[0].y);
          var acc = 0;
          for (var i = 0; i < end.seg; i++) {
            g.lineTo(m.path[i + 1].x, m.path[i + 1].y);
          }
          g.lineTo(end.x, end.y);
          g.strokeStyle = m.color;
          g.lineWidth = 3.5;
          g.globalAlpha = 0.95;
          g.shadowColor = m.color; g.shadowBlur = 12;
          g.stroke();
          g.shadowBlur = 0;
          g.globalAlpha = 1;
          /* 토큰 */
          g.beginPath(); g.arc(end.x, end.y, 7, 0, Math.PI * 2);
          g.fillStyle = m.color; g.fill();
          g.strokeStyle = '#0a0e18'; g.lineWidth = 2; g.stroke();
        });
        /* 시작 위치 표시 */
        g.globalAlpha = 1;
      }

      function start() {
        if (running) return;
        if (!prep()) { TG.toast('참가자를 2명 이상 골라 주세요', 'bad'); return; }
        running = true;
        startBtn.disabled = true;
        startBtn.textContent = '🪜 내려가는 중…';
        resultEl.innerHTML = '';
        statusEl.textContent = '사다리를 타는 중… 🪜';
        TG.sfx.go();

        var t0 = performance.now();
        var dur = 2400;
        var lastP = 0;
        function frame(now) {
          var t = TG.clamp((now - t0) / dur, 0, 1);
          var e = t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2;
          drawProgress(e);
          if (t - lastP > 0.12) { lastP = t; TG.sfx.tick(); }
          if (t < 1) { anim = requestAnimationFrame(frame); }
          else finish();
        }
        anim = requestAnimationFrame(frame);
      }

      function finish() {
        running = false;
        startBtn.disabled = false;
        startBtn.textContent = '🪜 사다리 타기 시작';
        statusEl.textContent = '✅ 결과가 나왔어요!';
        TG.sfx.win();
        drawProgress(1);
        resultEl.innerHTML = st.map.map(function (m, i) {
          return '<div class="lr-row"><span class="nm" style="color:' + m.color + '">' + TG.esc(m.player.name) + '</span>' +
            '<span class="arrow">→</span><span class="pr">' + TG.esc(m.prize) + '</span></div>';
        }).join('');

        var lines = ['👥 참가자 ' + st.players.length + '명'];
        st.map.forEach(function (m, i) {
          lines.push((i + 1) + '. ' + m.player.name + ' → ' + m.prize);
        });
        ctx.result('🪜 사다리 타기', lines);
      }

      startBtn.addEventListener('click', start);
      ctx.onPicker(function () {
        if (running) return;
        var parts = TG.picker.getSelected();
        st.players = parts.slice(0, 16);
        st.prizes = [];
        for (var i = 0; i < st.players.length; i++) st.prizes.push('🎁 상품 ' + (i + 1));
        layout();
        st.rungs = makeRungs(st.players.length);
        st.map = st.players.map(function (p, i) {
          return { player: p, prize: st.prizes[i], path: [], color: COLORS[i % COLORS.length] };
        });
        drawBase();
      });

      /* 초기 미리보기 */
      (function () {
        var parts = TG.picker.getSelected();
        st.players = parts.slice(0, 16);
        st.prizes = st.players.map(function (p, i) { return '🎁 상품 ' + (i + 1); });
        layout();
        st.rungs = makeRungs(Math.max(st.players.length, 1));
        st.map = st.players.map(function (p, i) {
          return { player: p, prize: st.prizes[i], path: [], color: COLORS[i % COLORS.length] };
        });
        drawBase();
      })();

      window.addEventListener('resize', function () {
        if (running) return;
        if (st.players.length) { layout(); drawBase(); }
      });

      return function cleanup() { cancelAnimationFrame(anim); running = false; };
    }
  });
})();
