/* ═══════════════════════════════════════════
   game-horse.js — 🐎 떡잎 경마
   ═══════════════════════════════════════════ */
(function () {
  var TG = window.TG;
  var COLORS = ['#f6c453', '#a78bfa', '#34d399', '#60a5fa', '#f472b6', '#fb7185',
    '#22d3ee', '#c084fc', '#4ade80', '#f59e0b', '#818cf8', '#2dd4bf'];

  function trunc(s, n) { s = String(s); return s.length > n ? s.slice(0, n - 1) + '…' : s; }

  TG.registerGame({
    id: 'horse',
    emoji: '🐎',
    name: '떡잎 경마',
    short: '실시간 레인 달리기',
    desc: '참가자들이 각자 레인에서 달려요. 결승선을 먼저 통과한 순서대로 1등부터 순위가 정해집니다. (최대 12명)',
    mount: function (body, ctx) {
      body.innerHTML =
        '<div class="ctrl-row">' +
          '<button class="btn primary" id="raceBtn">🐎 경마 시작</button>' +
          '<span class="hint">최대 12명 · 레이스는 약 7초</span>' +
        '</div>' +
        '<div class="track-wrap"><canvas id="raceCv"></canvas></div>' +
        '<div class="rank-list" id="raceRank"></div>';

      var cv = body.querySelector('#raceCv');
      var g = cv.getContext('2d');
      var rankEl = body.querySelector('#raceRank');
      var btn = body.querySelector('#raceBtn');

      var st = { horses: [], W: 700, H: 300, startX: 82, finishX: 660, laneH: 44, state: 'idle', count: 0, raceT: 0 };
      var raf = 0, lastT = 0, countdownT = 0;

      function layout() {
        var lanes = Math.max(st.horses.length, 1);
        var wrapW = cv.parentElement.clientWidth - 12;
        st.W = Math.max(wrapW, 320);
        st.laneH = lanes > 8 ? 38 : 44;
        st.H = lanes * st.laneH + 46;
        st.startX = 66;
        st.finishX = st.W - 30;
        cv.width = st.W; cv.height = st.H;
      }

      function resetHorses() {
        var parts = TG.picker.getSelected();
        if (parts.length > 12) { TG.toast('경마는 최대 12명까지예요 (앞 12명만 출전)', 'bad'); parts = parts.slice(0, 12); }
        st.horses = parts.map(function (p, i) {
          return {
            p: p, idx: i, color: COLORS[i % COLORS.length],
            d: 0, speed: 0, base: 0, phase: Math.random() * 6.28,
            finished: false, order: 0, time: 0, boost: 0
          };
        });
        layout();
        st.state = 'idle';
        rankEl.innerHTML = '';
        draw(0);
      }

      function draw(progress) {
        var W = st.W, H = st.H;
        g.clearRect(0, 0, W, H);

        /* 잔디 트랙 */
        var bg = g.createLinearGradient(0, 0, 0, H);
        bg.addColorStop(0, 'rgba(16,45,34,.9)');
        bg.addColorStop(1, 'rgba(8,20,18,.95)');
        g.fillStyle = bg;
        g.fillRect(0, 0, W, H);

        var lanes = Math.max(st.horses.length, 1);
        for (var i = 0; i < lanes; i++) {
          var y = 24 + i * st.laneH;
          if (i % 2 === 0) {
            g.fillStyle = 'rgba(255,255,255,.025)';
            g.fillRect(0, y, W, st.laneH);
          }
          g.beginPath();
          g.moveTo(0, y + st.laneH); g.lineTo(W, y + st.laneH);
          g.strokeStyle = 'rgba(148,163,184,.18)'; g.lineWidth = 1; g.stroke();
        }

        /* 출발선 */
        g.beginPath();
        g.moveTo(st.startX, 16); g.lineTo(st.startX, H - 14);
        g.strokeStyle = 'rgba(246,196,83,.35)'; g.lineWidth = 2; g.setLineDash([6, 6]); g.stroke();
        g.setLineDash([]);

        /* 결승선 (체커) */
        var cell = 9;
        for (var yy = 16; yy < H - 14; yy += cell) {
          for (var xx = 0; xx < 2; xx++) {
            var isBlack = ((Math.floor((yy - 16) / cell) + xx) % 2) === 0;
            g.fillStyle = isBlack ? '#e7ecf5' : '#0b1120';
            g.fillRect(st.finishX + xx * cell, yy, cell, Math.min(cell, H - 14 - yy));
          }
        }
        g.fillStyle = 'rgba(231,236,245,.75)';
        g.font = 'bold 11px sans-serif';
        g.textAlign = 'center';
        g.fillText('FINISH', st.finishX + cell, 10);

        /* 말들 */
        st.horses.forEach(function (h, i) {
          var y = 24 + i * st.laneH + st.laneH / 2;
          var x = st.startX + h.d;
          /* 이름 */
          g.textAlign = 'left'; g.textBaseline = 'middle';
          g.font = 'bold 12px -apple-system,"Malgun Gothic",sans-serif';
          g.fillStyle = h.color;
          g.fillText(trunc(h.p.name, 4), 4, y);

          /* 레인 색 줄 */
          g.fillStyle = h.color;
          g.globalAlpha = .25;
          g.fillRect(st.startX, y - st.laneH / 2 + 3, Math.max(0, Math.min(h.d, st.finishX - st.startX)), st.laneH - 6);
          g.globalAlpha = 1;

          /* 말 이모지 */
          g.font = '22px "Segoe UI Emoji","Apple Color Emoji",sans-serif';
          g.textAlign = 'center';
          g.fillText('🏇', x, y);

          /* 순위 배지 */
          if (h.finished) {
            g.font = 'bold 11px sans-serif';
            g.fillStyle = h.color;
            g.textAlign = 'center';
            g.fillText(h.order + '위', x, y - 15);
          }
        });

        /* 카운트다운 */
        if (st.state === 'count') {
          var txt = st.count > 0 ? String(st.count) : '출발!';
          g.fillStyle = 'rgba(3,6,12,.45)';
          g.fillRect(0, 0, W, H);
          g.textAlign = 'center'; g.textBaseline = 'middle';
          g.font = '900 ' + (st.count > 0 ? 96 : 64) + 'px -apple-system,sans-serif';
          g.fillStyle = st.count > 0 ? '#f6c453' : '#34d399';
          g.shadowColor = g.fillStyle; g.shadowBlur = 30;
          g.fillText(txt, W / 2, H / 2);
          g.shadowBlur = 0;
        }
      }

      function startCountdown() {
        if (st.state !== 'idle' && st.state !== 'done') return;
        var parts = TG.picker.getSelected();
        if (parts.length < 2) { TG.toast('참가자를 2명 이상 골라 주세요', 'bad'); return; }
        resetHorses();
        st.state = 'count';
        st.count = 3;
        btn.disabled = true;
        btn.textContent = '🐎 달리는 중…';
        countdownT = performance.now();
        TG.sfx.go();
        tick();
      }

      function tick() {
        var now = performance.now();
        var elapsed = now - countdownT;
        var c = 3 - Math.floor(elapsed / 700);
        if (c !== st.count) {
          st.count = c;
          TG.sfx.tick();
        }
        if (elapsed < 2800) {
          draw(0);
          raf = requestAnimationFrame(tick);
        } else {
          st.state = 'race';
          st.count = 0;
          st.raceT = 0;
          lastT = performance.now();
          TG.sfx.pop();
          st.horses.forEach(function (h) {
            h.target = 6.4 + Math.random() * 1.9;
            h.base = (st.finishX - st.startX) / h.target;
            h.speed = h.base;
            h.boost = 0;
          });
          raf = requestAnimationFrame(loop);
        }
      }

      function loop(now) {
        var dt = Math.min((now - lastT) / 1000, 0.05);
        lastT = now;
        st.raceT += dt;
        var trackLen = st.finishX - st.startX;

        st.horses.forEach(function (h) {
          if (h.finished) return;
          /* 속도 변동: 물결 + 돌발 가속 */
          h.phase += dt * (2.1 + h.idx * 0.13);
          var wob = Math.sin(h.phase) * 0.24 + Math.sin(h.phase * 2.7) * 0.11;
          if (Math.random() < dt * 0.55) h.boost = h.base * 0.7;
          h.boost *= Math.pow(0.15, dt);
          h.speed = Math.max(h.base * 0.35, h.base * (1 + wob) + h.boost);
          h.d += h.speed * dt;
          if (h.d >= trackLen) {
            h.d = trackLen;
            h.finished = true;
            h.time = st.raceT;
            h.order = st.horses.filter(function (x) { return x.finished; }).length;
            TG.sfx.tick();
          }
        });

        draw(0);

        var done = st.horses.every(function (h) { return h.finished; });
        if (done || st.raceT > 16) finish();
        else raf = requestAnimationFrame(loop);
      }

      function finish() {
        st.state = 'done';
        /* 16초 넘긴 말은 남은 거리 순으로 마무리 */
        st.horses.filter(function (h) { return !h.finished; })
          .sort(function (a, b) { return b.d - a.d; })
          .forEach(function (h) {
            h.finished = true;
            h.order = st.horses.filter(function (x) { return x.finished; }).length + 1;
            h.time = st.raceT;
          });
        var ranked = st.horses.slice().sort(function (a, b) { return a.order - b.order; });
        draw(0);
        TG.sfx.win();
        btn.disabled = false;
        btn.textContent = '🐎 다시 경마';

        var medal = ['🥇', '🥈', '🥉'];
        rankEl.innerHTML = ranked.map(function (h, i) {
          var cls = i === 0 ? ' gold' : i === 1 ? ' silver' : i === 2 ? ' bronze' : (i === ranked.length - 1 && ranked.length > 3 ? ' last' : '');
          return '<div class="rank-row' + cls + '"><span class="pos">' + (medal[i] || (i + 1) + '위') + '</span>' +
            '<span class="nm" style="color:' + h.color + '">' + TG.esc(h.p.name) + '</span>' +
            '<span class="meta">' + (i === ranked.length - 1 && ranked.length > 3 ? '꼴찌 😭 · ' : '') + h.time.toFixed(2) + '초</span></div>';
        }).join('');

        var lines = ['👥 출전 ' + ranked.length + '명'];
        ranked.forEach(function (h, i) {
          lines.push((i + 1) + '위 ' + (medal[i] || '') + ' ' + h.p.name);
        });
        lines.push('');
        lines.push('🏆 우승: ' + ranked[0].p.name + ' (' + ranked[0].time.toFixed(2) + '초)');
        if (ranked.length > 3) lines.push('😭 꼴찌: ' + ranked[ranked.length - 1].p.name);
        ctx.result('🐎 떡잎 경마', lines);
      }

      btn.addEventListener('click', startCountdown);
      ctx.onPicker(function () {
        if (st.state === 'race' || st.state === 'count') return;
        resetHorses();
      });
      resetHorses();

      window.addEventListener('resize', function () {
        if (st.state === 'race' || st.state === 'count') return;
        layout();
        if (!st.horses.length) resetHorses();
        else draw(0);
      });

      return function cleanup() { cancelAnimationFrame(raf); st.state = 'idle'; };
    }
  });
})();
