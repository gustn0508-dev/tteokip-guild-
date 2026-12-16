/* ═══════════════════════════════════════════
   game-pinball.js — 🔮 핀볼 드롭
   ═══════════════════════════════════════════ */
(function () {
  var TG = window.TG;
  var COLORS = ['#f6c453', '#a78bfa', '#34d399', '#60a5fa', '#f472b6', '#fb7185',
    '#22d3ee', '#c084fc', '#4ade80', '#f59e0b', '#818cf8', '#2dd4bf',
    '#e879f9', '#facc15', '#38bdf8', '#a3e635'];

  function trunc(s, n) { s = String(s); return s.length > n ? s.slice(0, n - 1) + '…' : s; }

  TG.registerGame({
    id: 'pinball',
    emoji: '🔮',
    name: '핀볼 드롭',
    short: '장애물 핀볼 1등/꼴찌',
    desc: '참가자 구슬이 장애물을 튕기며 떨어져요. 바닥에 가장 먼저 닿은 사람이 1등, 가장 늦은 사람이 꼴찌! (최대 16명)',
    mount: function (body, ctx) {
      body.innerHTML =
        '<div class="ctrl-row">' +
          '<button class="btn primary" id="pinBtn">🔮 구슬 떨어뜨리기</button>' +
          '<span class="hint">최대 16명 · 약 5초</span>' +
        '</div>' +
        '<div class="track-wrap"><canvas id="pinCv"></canvas></div>' +
        '<div class="rank-list" id="pinOrder"></div>';

      var cv = body.querySelector('#pinCv');
      var g = cv.getContext('2d');
      var orderEl = body.querySelector('#pinOrder');
      var btn = body.querySelector('#pinBtn');

      var W = 380, H = 560;
      var pegs = [];
      var balls = [];
      var state = 'idle';
      var raf = 0, lastT = 0, landedCount = 0, raceT = 0;

      function layout() {
        var wrapW = cv.parentElement.clientWidth - 12;
        W = Math.max(300, Math.min(wrapW, 440));
        H = Math.round(W * 1.42);
        cv.width = W; cv.height = H;
        buildPegs();
      }

      function buildPegs() {
        pegs = [];
        var rows = 8;
        var top = H * 0.20;
        var bottom = H * 0.76;
        var rPeg = Math.max(4, W * 0.018);
        for (var r = 0; r < rows; r++) {
          var y = top + (bottom - top) * (r / (rows - 1));
          var cols = (r % 2 === 0) ? 5 : 6;
          var spanW = W * 0.80;
          var step = spanW / cols;
          for (var c = 0; c < cols; c++) {
            pegs.push({ x: (W - spanW) / 2 + step * (c + 0.5), y: y, r: rPeg });
          }
        }
      }

      function reset() {
        var parts = TG.picker.getSelected();
        if (parts.length > 16) { TG.toast('핀볼은 최대 16명까지예요 (앞 16명만)', 'bad'); parts = parts.slice(0, 16); }
        balls = parts.map(function (p, i) {
          var spread = W * 0.62;
          var x = (W - spread) / 2 + spread * (parts.length > 1 ? i / (parts.length - 1) : 0.5);
          return {
            p: p, idx: i, color: COLORS[i % COLORS.length],
            x: x + (Math.random() - 0.5) * 8,
            y: H * 0.06 + Math.random() * 4,
            vx: (Math.random() - 0.5) * 90,
            vy: 30 + Math.random() * 30,
            r: Math.max(5.5, W * 0.019),
            trail: [], landed: false, order: 0, time: 0
          };
        });
        state = 'idle';
        landedCount = 0;
        raceT = 0;
        draw();
        renderOrder();
      }

      function draw() {
        /* 배경 */
        var bg = g.createLinearGradient(0, 0, 0, H);
        bg.addColorStop(0, 'rgba(14,20,36,.95)');
        bg.addColorStop(.55, 'rgba(9,14,26,.98)');
        bg.addColorStop(1, 'rgba(6,10,20,1)');
        g.fillStyle = bg;
        g.fillRect(0, 0, W, H);

        /* 낙하 안내선 */
        g.strokeStyle = 'rgba(167,139,250,.12)';
        g.lineWidth = 1;
        g.setLineDash([4, 8]);
        for (var i = 1; i < 4; i++) {
          var x = W * i / 4;
          g.beginPath(); g.moveTo(x, 0); g.lineTo(x, H - 34); g.stroke();
        }
        g.setLineDash([]);

        /* 바닥 */
        var floor = H - 30;
        var fg = g.createLinearGradient(0, floor, 0, H);
        fg.addColorStop(0, 'rgba(52,211,153,.18)');
        fg.addColorStop(1, 'rgba(52,211,153,.02)');
        g.fillStyle = fg;
        g.fillRect(0, floor, W, 30);
        g.strokeStyle = 'rgba(52,211,153,.55)';
        g.lineWidth = 2;
        g.beginPath(); g.moveTo(0, floor); g.lineTo(W, floor); g.stroke();

        /* 장애물 */
        pegs.forEach(function (p) {
          g.beginPath();
          g.arc(p.x, p.y, p.r, 0, Math.PI * 2);
          g.fillStyle = 'rgba(246,196,83,.75)';
          g.shadowColor = 'rgba(246,196,83,.7)';
          g.shadowBlur = 8;
          g.fill();
          g.shadowBlur = 0;
        });

        /* 구슬 */
        balls.forEach(function (b) {
          if (b.trail.length) {
            g.beginPath();
            b.trail.forEach(function (t, i) {
              if (i === 0) g.moveTo(t.x, t.y); else g.lineTo(t.x, t.y);
            });
            g.strokeStyle = b.color;
            g.globalAlpha = 0.28;
            g.lineWidth = 2;
            g.stroke();
            g.globalAlpha = 1;
          }
          g.beginPath();
          g.arc(b.x, b.y, b.r, 0, Math.PI * 2);
          g.fillStyle = b.color;
          g.shadowColor = b.color;
          g.shadowBlur = b.landed ? 4 : 12;
          g.fill();
          g.shadowBlur = 0;
          g.strokeStyle = 'rgba(0,0,0,.45)';
          g.lineWidth = 1.5;
          g.stroke();

          if (!b.landed) {
            g.font = 'bold 10px -apple-system,"Malgun Gothic",sans-serif';
            g.textAlign = 'center';
            g.fillStyle = b.color;
            g.globalAlpha = .9;
            g.fillText(trunc(b.p.name, 5), b.x, b.y - b.r - 5);
            g.globalAlpha = 1;
          }
        });

        if (!balls.length) {
          g.textAlign = 'center';
          g.fillStyle = '#64748b';
          g.font = 'bold 14px sans-serif';
          g.fillText('참가자를 골라 주세요', W / 2, H / 2);
        }
      }

      function step(dt) {
        var floor = H - 30;
        var sub = 2;
        var h = dt / sub;
        for (var s = 0; s < sub; s++) {
          balls.forEach(function (b) {
            if (b.landed) return;
            b.vy += 620 * h;
            b.vx *= Math.pow(0.55, h);
            b.x += b.vx * h;
            b.y += b.vy * h;

            /* 벽 */
            if (b.x < b.r + 2) { b.x = b.r + 2; b.vx = Math.abs(b.vx) * 0.65; }
            if (b.x > W - b.r - 2) { b.x = W - b.r - 2; b.vx = -Math.abs(b.vx) * 0.65; }

            /* 장애물 충돌 */
            for (var i = 0; i < pegs.length; i++) {
              var pg = pegs[i];
              var dx = b.x - pg.x, dy = b.y - pg.y;
              var d2 = dx * dx + dy * dy;
              var minD = b.r + pg.r;
              if (d2 < minD * minD && d2 > 0.0001) {
                var d = Math.sqrt(d2);
                var nx = dx / d, ny = dy / d;
                b.x = pg.x + nx * minD;
                b.y = pg.y + ny * minD;
                var vn = b.vx * nx + b.vy * ny;
                b.vx -= 1.55 * vn * nx;
                b.vy -= 1.55 * vn * ny;
                b.vx += (Math.random() - 0.5) * 170;
                b.vy = TG.clamp(b.vy, -250, 560);
                if (Math.abs(b.vy) < 55) b.vy = -78;
                if (Math.random() < 0.5) TG.sfx.tick();
              }
            }

            /* 속도 제한 */
            var sp = Math.sqrt(b.vx * b.vx + b.vy * b.vy);
            if (sp > 680) { b.vx = b.vx / sp * 680; b.vy = b.vy / sp * 680; }

            /* 착지 */
            if (b.y >= floor - b.r) {
              b.y = floor - b.r;
              b.landed = true;
              b.time = raceT;
              landedCount += 1;
              b.order = landedCount;
              b.vx = 0; b.vy = 0;
              TG.sfx.pop();
              renderOrder();
            }
          });
          raceT += h;
        }

        balls.forEach(function (b) {
          if (b.landed) return;
          b.trail.push({ x: b.x, y: b.y });
          if (b.trail.length > 12) b.trail.shift();
        });
      }

      function renderOrder() {
        var landed = balls.filter(function (b) { return b.landed; }).sort(function (a, b) { return a.order - b.order; });
        if (!landed.length) { orderEl.innerHTML = ''; return; }
        var lastPos = balls.length > 3 ? balls.length : 0;
        orderEl.innerHTML = landed.map(function (b) {
          var i = b.order - 1;
          var cls = i === 0 ? ' gold' : i === 1 ? ' silver' : i === 2 ? ' bronze' : (b.order === lastPos ? ' last' : '');
          return '<div class="rank-row' + cls + '"><span class="pos">' + (i === 0 ? '🥇' : i === 1 ? '🥈' : i === 2 ? '🥉' : b.order + '위') + '</span>' +
            '<span class="nm" style="color:' + b.color + '">' + TG.esc(b.p.name) + '</span>' +
            '<span class="meta">' + (b.order === lastPos ? '꼴찌 😭 · ' : '') + b.time.toFixed(2) + '초</span></div>';
        }).join('');
      }

      function start() {
        if (state === 'run' || state === 'count') return;
        var parts = TG.picker.getSelected();
        if (parts.length < 2) { TG.toast('참가자를 2명 이상 골라 주세요', 'bad'); return; }
        reset();
        state = 'count';
        btn.disabled = true;
        btn.textContent = '🔮 떨어지는 중…';
        var t0 = performance.now();
        function countFrame(now) {
          var t = (now - t0) / 1000;
          draw();
          g.textAlign = 'center'; g.textBaseline = 'middle';
          g.fillStyle = 'rgba(3,6,12,.5)';
          g.fillRect(0, 0, W, H);
          g.font = '900 78px -apple-system,sans-serif';
          var left = Math.ceil(3 - t);
          g.fillStyle = left > 0 ? '#f6c453' : '#34d399';
          g.shadowColor = g.fillStyle; g.shadowBlur = 24;
          g.fillText(left > 0 ? String(left) : '출발!', W / 2, H / 2);
          g.shadowBlur = 0;
          if (left > 0) { TG.sfx.tick(); }
          if (t < 3) raf = requestAnimationFrame(countFrame);
          else {
            state = 'run';
            lastT = performance.now();
            raceT = 0;
            TG.sfx.go();
            raf = requestAnimationFrame(loop);
          }
        }
        raf = requestAnimationFrame(countFrame);
      }

      function loop(now) {
        var dt = Math.min((now - lastT) / 1000, 0.04);
        lastT = now;
        step(dt);
        draw();
        var allLanded = balls.every(function (b) { return b.landed; });
        if (allLanded || raceT > 25) finish();
        else raf = requestAnimationFrame(loop);
      }

      function finish() {
        state = 'done';
        /* 25초 넘은 구슬은 남은 높이 순으로 마무리 */
        balls.filter(function (b) { return !b.landed; })
          .sort(function (a, b) { return b.y - a.y; })
          .forEach(function (b) {
            b.landed = true;
            landedCount += 1;
            b.order = landedCount;
            b.time = raceT;
          });
        draw();
        renderOrder();
        TG.sfx.win();
        btn.disabled = false;
        btn.textContent = '🔮 다시 떨어뜨리기';

        var ranked = balls.slice().sort(function (a, b) { return a.order - b.order; });
        if (!ranked.length) return;
        var first = ranked[0], last = ranked[ranked.length - 1];
        var lines = ['👥 참가자 ' + ranked.length + '명'];
        ranked.forEach(function (b, i) { lines.push((i + 1) + '위 ' + b.p.name); });
        lines.push('');
        lines.push('🥇 1등: ' + first.p.name);
        if (ranked.length > 2) lines.push('😭 꼴찌: ' + last.p.name);
        ctx.result('🔮 핀볼 드롭', lines);
      }

      btn.addEventListener('click', start);
      ctx.onPicker(function () { if (state !== 'run' && state !== 'count') reset(); });
      layout();
      reset();

      window.addEventListener('resize', function () {
        if (state === 'run' || state === 'count') return;
        layout();
        reset();
      });

      return function cleanup() { cancelAnimationFrame(raf); state = 'idle'; };
    }
  });
})();
