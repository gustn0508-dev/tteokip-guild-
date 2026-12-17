/* ═══════════════════════════════════════════
   game-horse.js — 🐎 떡잎 경마 (타원 트랙)
   ═══════════════════════════════════════════ */
(function () {
  var TG = window.TG;
  var COLORS = ['#f6c453', '#a78bfa', '#34d399', '#60a5fa', '#f472b6', '#fb7185',
    '#22d3ee', '#c084fc', '#4ade80', '#f59e0b', '#818cf8', '#2dd4bf'];

  function trunc(s, n) { s = String(s); return s.length > n ? s.slice(0, n - 1) + '…' : s; }
  function lerpK(dt, k) { return 1 - Math.exp(-dt * k); }

  TG.registerGame({
    id: 'horse',
    emoji: '🐎',
    name: '떡잎 경마',
    short: '타원 트랙 실시간 레이스',
    desc: '참가자들이 각자 레인에서 타원 트랙 한 바퀴를 달려요. 결승선을 먼저 통과한 순서대로 1등부터 순위가 정해집니다. (최대 12명)',
    mount: function (body, ctx) {
      body.innerHTML =
        '<div class="ctrl-row">' +
          '<button class="btn primary" id="raceBtn">🐎 경마 시작</button>' +
          '<span class="hint">최대 12명 · 한 바퀴 약 15~20초</span>' +
        '</div>' +
        '<div class="track-wrap"><canvas id="raceCv"></canvas></div>' +
        '<div class="rank-list" id="raceRank"></div>';

      var cv = body.querySelector('#raceCv');
      var g = cv.getContext('2d');
      var rankEl = body.querySelector('#raceRank');
      var btn = body.querySelector('#raceBtn');

      var st = {
        horses: [], W: 700, H: 420, cx: 350, cy: 210, R: 180, gap: 9,
        hStraight: 180, Rref: 120, trackLen: 1000, state: 'idle', count: 0, raceT: 0,
        cam: { x: 350, y: 210, z: 1 }
      };
      var raf = 0, lastT = 0, countdownT = 0;

      /* ── 트랙 기하 (타원 = 두 직선 + 두 반원) ── */
      function perimeter(r) { return 4 * st.hStraight + 2 * Math.PI * r; }
      function innerRadius(lanes) { return st.R - (lanes - 1) * st.gap; }

      function layout() {
        var lanes = Math.max(st.horses.length, 1);
        var wrapW = cv.parentElement.clientWidth - 12;
        st.W = Math.max(wrapW, 300);
        st.H = Math.round(Math.min(Math.max(st.W * 0.66, 320), 480));
        st.cx = st.W / 2;
        st.cy = st.H / 2;
        var margin = 18;
        st.R = Math.max((st.H - margin * 2) / 2, 90);
        st.gap = lanes > 1 ? Math.min(13, Math.max(6, (st.R - 56) / (lanes - 1))) : 13;
        st.hStraight = Math.max((st.W - 2 * st.R - margin * 2) / 2, 24);
        st.Rref = st.R - (lanes - 1) * st.gap / 2;
        st.trackLen = perimeter(st.Rref);
        cv.width = st.W; cv.height = st.H;
        if (st.state !== 'race') { st.cam.z = 1; st.cam.x = st.cx; st.cam.y = st.cy; }
      }

      /* 진행률 f(0~1) — 결승한 말은 순위별로 살짝 간격을 둬 겹치지 않게 */
      function fracOf(h) {
        var d = h.d - (h.finished && h.order > 0 ? (h.order - 1) * 12 : 0);
        return Math.max(0, d) / st.trackLen;
      }

      /* 진행률 f(0~1) → 트랙 위 좌표 + 진행 방향(라디안) */
      function posAt(idx, f) {
        var r = st.R - idx * st.gap;
        var hh = st.hStraight;
        var P = st.trackLen;
        var fa = (2 * hh) / P;
        var fb = fa + (Math.PI * st.Rref) / P;
        var fc = fb + (2 * hh) / P;
        f = Math.max(0, Math.min(1, f));
        var x, y, ang, u, ph;
        if (f < fa) {
          u = fa > 0 ? f / fa : 0;
          x = st.cx - hh + u * 2 * hh; y = st.cy - r; ang = 0;
        } else if (f < fb) {
          u = (f - fa) / Math.max(fb - fa, 1e-6);
          ph = -Math.PI / 2 + u * Math.PI;
          x = st.cx + hh + r * Math.cos(ph); y = st.cy + r * Math.sin(ph); ang = ph + Math.PI / 2;
        } else if (f < fc) {
          u = (f - fb) / Math.max(fc - fb, 1e-6);
          x = st.cx + hh - u * 2 * hh; y = st.cy + r; ang = Math.PI;
        } else {
          u = (f - fc) / Math.max(1 - fc, 1e-6);
          ph = Math.PI / 2 + u * Math.PI;
          x = st.cx - hh + r * Math.cos(ph); y = st.cy + r * Math.sin(ph); ang = ph + Math.PI / 2;
        }
        return { x: x, y: y, ang: ang };
      }

      /* 현재 경로에 타원 트랙 외곽선을 덧붙임 */
      function addStadium(radius) {
        var hh = st.hStraight;
        g.moveTo(st.cx - hh, st.cy - radius);
        g.lineTo(st.cx + hh, st.cy - radius);
        g.arc(st.cx + hh, st.cy, radius, -Math.PI / 2, Math.PI / 2);
        g.lineTo(st.cx - hh, st.cy + radius);
        g.arc(st.cx - hh, st.cy, radius, Math.PI / 2, Math.PI * 1.5);
        g.closePath();
      }

      function roundRectPath(x, y, w, h, r) {
        g.beginPath();
        g.moveTo(x + r, y);
        g.lineTo(x + w - r, y); g.quadraticCurveTo(x + w, y, x + w, y + r);
        g.lineTo(x + w, y + h - r); g.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
        g.lineTo(x + r, y + h); g.quadraticCurveTo(x, y + h, x, y + h - r);
        g.lineTo(x, y + r); g.quadraticCurveTo(x, y, x + r, y);
        g.closePath();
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
        draw();
      }

      /* ── 그리기 ── */
      function draw() {
        var W = st.W, H = st.H;
        var lanes = Math.max(st.horses.length, 1);
        var outerR = st.R + st.gap * 0.62;
        var innerR = innerRadius(lanes) - st.gap * 0.62;

        /* 배경 */
        g.setTransform(1, 0, 0, 1, 0, 0);
        var bg = g.createLinearGradient(0, 0, 0, H);
        bg.addColorStop(0, 'rgba(16,45,34,.95)');
        bg.addColorStop(1, 'rgba(8,20,18,.98)');
        g.fillStyle = bg;
        g.fillRect(0, 0, W, H);

        /* 카메라 */
        g.save();
        g.translate(W / 2, H / 2);
        g.scale(st.cam.z, st.cam.z);
        g.translate(-st.cam.x, -st.cam.y);

        /* 안쪽 잔디 */
        g.beginPath();
        addStadium(Math.max(innerR - 1, 12));
        g.fillStyle = 'rgba(30,78,52,.95)';
        g.fill();

        /* 트랙 흙바닥 (링) */
        g.beginPath();
        addStadium(outerR);
        addStadium(Math.max(innerR, 10));
        g.fillStyle = '#8a5a34';
        g.fill('evenodd');

        /* 레인 구분선 */
        g.lineWidth = 1;
        for (var li = 0; li < lanes; li++) {
          var lr = st.R - li * st.gap;
          g.beginPath();
          addStadium(lr);
          g.setLineDash([7, 7]);
          g.strokeStyle = 'rgba(255,255,255,.16)';
          g.stroke();
        }
        g.setLineDash([]);

        /* 바깥 레일 */
        g.beginPath();
        addStadium(outerR);
        g.strokeStyle = 'rgba(255,255,255,.42)';
        g.lineWidth = 2;
        g.stroke();

        /* 결승선 (체커) — 위쪽 직선 시작 지점 */
        var cell = Math.max(6, st.gap * 0.8);
        var yTop = st.cy - outerR, yBot = st.cy - Math.max(innerR, 10);
        var fx = st.cx - st.hStraight;
        var rows = Math.max(1, Math.round((yBot - yTop) / cell));
        var cellH = (yBot - yTop) / rows;
        for (var ri = 0; ri < rows; ri++) {
          for (var ci = 0; ci < 2; ci++) {
            g.fillStyle = ((ri + ci) % 2) ? '#0b1120' : '#e7ecf5';
            g.fillRect(fx + ci * cellH, yTop + ri * cellH, cellH, cellH);
          }
        }
        g.fillStyle = 'rgba(231,236,245,.8)';
        g.font = 'bold 11px sans-serif';
        g.textAlign = 'center'; g.textBaseline = 'alphabetic';
        g.fillText('START / FINISH', fx + cellH, yTop - 6);

        /* 말들 */
        var leader = leaderHorse();
        st.horses.forEach(function (h, i) {
          var p = posAt(i, fracOf(h));
          var halo = Math.max(8, st.gap * 0.62);
          g.save();
          g.translate(p.x, p.y);

          g.beginPath();
          g.arc(0, 0, halo, 0, 6.2832);
          g.fillStyle = h.color;
          g.globalAlpha = h.finished ? 0.16 : 0.3;
          g.fill();
          g.globalAlpha = 1;
          g.strokeStyle = (leader === h && st.state === 'race') ? '#fff' : h.color;
          g.lineWidth = (leader === h && st.state === 'race') ? 2 : 1.2;
          g.globalAlpha = h.finished ? 0.45 : 0.9;
          g.stroke();
          g.globalAlpha = 1;

          /* 진행 방향으로 회전 (🏇 기본이 왼쪽을 봄) */
          g.rotate(p.ang + Math.PI);
          g.font = Math.round(Math.max(12, st.gap * 1.15)) + 'px "Segoe UI Emoji","Apple Color Emoji",sans-serif';
          g.textAlign = 'center'; g.textBaseline = 'middle';
          g.globalAlpha = h.finished ? 0.55 : 1;
          g.fillText('🏇', 0, 1);
          g.globalAlpha = 1;
          g.restore();

          /* 순위 배지 */
          if (h.finished) {
            g.font = 'bold 11px sans-serif';
            g.fillStyle = h.color;
            g.textAlign = 'center'; g.textBaseline = 'alphabetic';
            g.fillText(h.order + '위', p.x, p.y - halo - 3);
          }

          /* 선두 이름 */
          if (leader === h && st.state === 'race') {
            g.font = 'bold 11px -apple-system,"Malgun Gothic",sans-serif';
            g.textAlign = 'center'; g.textBaseline = 'alphabetic';
            g.fillStyle = 'rgba(255,255,255,.92)';
            g.fillText(trunc(h.p.name, 5), p.x, p.y + halo + 13);
          }
        });

        g.restore();

        drawMiniMap();
        drawCountdown();
      }

      function drawMiniMap() {
        var lanes = Math.max(st.horses.length, 1);
        if (!lanes || !st.horses.length) return;
        var mw = Math.min(150, st.W * 0.34);
        var k = mw / st.W;
        var mh = st.H * k;
        var mx = st.W - mw - 10, my = st.H - mh - 10;
        var leader = leaderHorse();

        g.save();
        g.globalAlpha = 0.9;
        roundRectPath(mx - 7, my - 7, mw + 14, mh + 14, 9);
        g.fillStyle = 'rgba(3,10,8,.72)';
        g.fill();
        g.strokeStyle = 'rgba(255,255,255,.14)';
        g.lineWidth = 1;
        g.stroke();
        g.globalAlpha = 1;

        g.save();
        g.translate(mx, my);
        g.scale(k, k);
        g.beginPath();
        addStadium(st.R + st.gap * 0.62);
        addStadium(innerRadius(lanes) - st.gap * 0.62);
        g.fillStyle = 'rgba(170,118,72,.9)';
        g.fill('evenodd');
        g.restore();

        st.horses.forEach(function (h, i) {
          var p = posAt(i, fracOf(h));
          var isLead = (leader === h && st.state === 'race');
          g.beginPath();
          g.arc(mx + p.x * k, my + p.y * k, isLead ? 3.4 : 2.2, 0, 6.2832);
          g.fillStyle = h.color;
          g.fill();
          if (isLead) {
            g.strokeStyle = '#fff';
            g.lineWidth = 1.2;
            g.stroke();
          }
        });
        g.restore();
      }

      function drawCountdown() {
        if (st.state !== 'count') return;
        var W = st.W, H = st.H;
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

      /* ── 선두 / 카메라 ── */
      function leaderHorse() {
        var best = null, bestD = -1;
        st.horses.forEach(function (h) {
          if (h.finished) return;
          if (h.d > bestD) { bestD = h.d; best = h; }
        });
        if (!best) {
          st.horses.forEach(function (h) { if (h.order === 1 && !best) best = h; });
        }
        return best || st.horses[0] || null;
      }

      function clampCam() {
        var hw = st.W / (2 * st.cam.z);
        var hh = st.H / (2 * st.cam.z);
        st.cam.x = Math.min(Math.max(st.cam.x, hw), Math.max(st.W - hw, hw));
        st.cam.y = Math.min(Math.max(st.cam.y, hh), Math.max(st.H - hh, hh));
      }

      function updateCam(dt) {
        var lanes = Math.max(st.horses.length, 1);
        var zoomGoal, tx, ty;
        if (st.state === 'race') {
          zoomGoal = lanes > 8 ? 1.3 : 1.45;
          var lead = leaderHorse();
          if (lead) {
            var p = posAt(lead.idx, lead.d / st.trackLen);
            var look = 40;
            tx = p.x + Math.cos(p.ang) * look;
            ty = p.y + Math.sin(p.ang) * look;
          } else {
            tx = st.cx; ty = st.cy;
          }
        } else {
          /* 대기·계측·결승 후: 트랙 전체가 보이게 줌아웃 */
          zoomGoal = 1;
          tx = st.cx; ty = st.cy;
        }
        if (!isFinite(tx) || !isFinite(ty)) { tx = st.cx; ty = st.cy; }
        st.cam.x += (tx - st.cam.x) * lerpK(dt, 3.2);
        st.cam.y += (ty - st.cam.y) * lerpK(dt, 3.2);
        st.cam.z += (zoomGoal - st.cam.z) * lerpK(dt, 2.4);
        if (st.cam.z < 1) st.cam.z = 1;
        clampCam();
      }

      /* ── 진행 ── */
      function startCountdown() {
        if (st.state !== 'idle' && st.state !== 'done') return;
        var parts = TG.picker.getSelected();
        if (parts.length < 2) { TG.toast('참가자를 2명 이상 골라 주세요', 'bad'); return; }
        resetHorses();
        st.state = 'count';
        st.count = 3;
        st.cam.z = 1; st.cam.x = st.cx; st.cam.y = st.cy;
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
          updateCam(1 / 60);
          draw();
          raf = requestAnimationFrame(tick);
        } else {
          st.state = 'race';
          st.count = 0;
          st.raceT = 0;
          lastT = performance.now();
          TG.sfx.pop();
          st.horses.forEach(function (h) {
            h.target = 19.2 + Math.random() * 3.6;   /* 결승선 도달 목표 — 실제 완주 약 15~20초 */
            h.base = st.trackLen / h.target;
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
        var trackLen = st.trackLen;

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

        updateCam(dt);
        draw();

        var done = st.horses.every(function (h) { return h.finished; });
        if (done || st.raceT > 24) finish();
        else raf = requestAnimationFrame(loop);
      }

      function finish() {
        st.state = 'done';
        /* 24초 넘긴 말은 남은 거리 순으로 마무리 */
        st.horses.filter(function (h) { return !h.finished; })
          .sort(function (a, b) { return b.d - a.d; })
          .forEach(function (h) {
            h.finished = true;
            h.order = st.horses.filter(function (x) { return x.finished; }).length + 1;
            h.time = st.raceT;
          });
        var ranked = st.horses.slice().sort(function (a, b) { return a.order - b.order; });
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

        /* 결승 후 줌아웃 연출 */
        var t0 = performance.now(), prev = t0;
        (function settle(now) {
          var dt = Math.min((now - prev) / 1000, 0.05);
          prev = now;
          updateCam(dt);
          draw();
          if (now - t0 < 1300) raf = requestAnimationFrame(settle);
        })(t0);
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
        else draw();
      });

      return function cleanup() { cancelAnimationFrame(raf); st.state = 'idle'; };
    }
  });
})();
