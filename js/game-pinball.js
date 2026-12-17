/* ═══════════════════════════════════════════
   game-pinball.js — 🔮 핀볼 드롭
   롱 코스(월드 3.2배) · 카메라 추적 · 진행도 미니맵 · 선두/마지막 1등
   ═══════════════════════════════════════════ */
(function () {
  var TG = window.TG;
  var COLORS = ['#f6c453', '#a78bfa', '#34d399', '#60a5fa', '#f472b6', '#fb7185',
    '#22d3ee', '#c084fc', '#4ade80', '#f59e0b', '#818cf8', '#2dd4bf',
    '#e879f9', '#facc15', '#38bdf8', '#a3e635'];

  /* ── 낙하 감각 조절값 (롱 코스에서 12~15초에 완주하도록 맞춘 값) ── */
  var CFG = {
    WORLD: 3.2,      // worldH = viewH * 3.2
    ROWS: 24,        // 장애물 줄 수
    GRAV: 585,       // 중력
    AIR: 0.35,       // 공기 저항(초당)
    VY_CAP: 350,     // 최대 낙하 속도
    SIDE: 0.70,      // 벽 · 지그재그 벽 반발
    PEG: 1.45,       // 장애물 반발 (1 + e)
    BUMP_E: 0.90,    // 범퍼 반발 (1 + e)
    BUMP_KICK: 110,  // 범퍼가 더해 주는 튕김
    NUDGE_T: 0.8,    // 이 시간 동안 6px도 못 내려가면 끼임으로 보고 튕겨 준다
    SWEEP: 14,       // 이 시간을 넘기면 남은 구슬을 살짝 아래로 몰아 준다
    LIMIT: 45        // 안전 종료(초)
  };

  var MM_W = 11;     // 우측 진행도 미니맵 폭

  function trunc(s, n) { s = String(s); return s.length > n ? s.slice(0, n - 1) + '…' : s; }

  function rr(x, y, w, h, r) {
    var g = this;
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

  TG.registerGame({
    id: 'pinball',
    emoji: '🔮',
    name: '핀볼 드롭',
    short: '장애물 핀볼 · 선두/마지막 1등',
    desc: '참가자 구슬이 긴 장애물 코스를 튕기며 떨어져요. 🏆 선두 1등이면 가장 먼저, 🐢 마지막 1등이면 가장 늦게 도착한 사람이 우승! (최대 16명)',
    mount: function (body, ctx) {
      body.innerHTML =
        '<div class="ctrl-row">' +
          '<button class="btn primary" id="pinBtn">🔮 구슬 떨어뜨리기</button>' +
          '<div class="seg" id="pinMode">' +
            '<button data-mode="first" class="active">🏆 선두 1등</button>' +
            '<button data-mode="last">🐢 마지막 1등</button>' +
          '</div>' +
          '<span class="hint" id="pinHint">최대 16명 · 롱 코스 약 15초</span>' +
        '</div>' +
        '<div class="track-wrap"><canvas id="pinCv"></canvas></div>' +
        '<div class="rank-list" id="pinOrder"></div>';

      var cv = body.querySelector('#pinCv');
      var g = cv.getContext('2d');
      var orderEl = body.querySelector('#pinOrder');
      var btn = body.querySelector('#pinBtn');
      var modeEl = body.querySelector('#pinMode');
      var hintEl = body.querySelector('#pinHint');

      var W = 380, H = 540, worldH = H * CFG.WORLD, floorY = 0, playR = 300;
      var rows = [];          // [{ y, pegs:[{x,y,r}] }]
      var bumpers = [];       // [{ x, y, r, neon }]
      var walls = [];         // [{ x1,y1,x2,y2,t }]
      var balls = [];
      var state = 'idle';     // idle | count | run | done
      var mode = 'first';     // first = 선두 1등, last = 마지막 1등
      var raf = 0, lastT = 0, landedCount = 0, raceT = 0, startY = 0;
      var camY = 0, camPrev = 0, ballR = 7;

      function isRunning() { return state === 'count' || state === 'run'; }

      /* ─────────────────────────────────────
         화면 · 코스 구성
         ───────────────────────────────────── */
      function layout() {
        var wrapW = cv.parentElement.clientWidth - 12;
        W = Math.max(300, Math.min(wrapW, 440));
        H = Math.round(W * 1.42);
        cv.width = W; cv.height = H;
        worldH = Math.round(H * CFG.WORLD);
        floorY = worldH - Math.round(H * 0.13);
        playR = W - MM_W - 3;
        ballR = Math.max(5, W * 0.018);
        startY = Math.round(worldH * 0.035);
        buildCourse();
      }

      /* 점에서 선분까지 거리 (장애물 · 램프 사이 주머니 검사용) */
      function segDist(px, py, s) {
        var dx = s.x2 - s.x1, dy = s.y2 - s.y1;
        var len2 = dx * dx + dy * dy;
        if (len2 < 0.001) return Math.sqrt((px - s.x1) * (px - s.x1) + (py - s.y1) * (py - s.y1));
        var t = ((px - s.x1) * dx + (py - s.y1) * dy) / len2;
        t = t < 0 ? 0 : t > 1 ? 1 : t;
        var cx = s.x1 + dx * t, cy = s.y1 + dy * t;
        return Math.sqrt((px - cx) * (px - cx) + (py - cy) * (py - cy));
      }

      function buildCourse() {
        rows = []; bumpers = []; walls = [];
        var courseTop = worldH * 0.085;
        var courseBot = floorY - H * 0.10;
        var gapY = (courseBot - courseTop) / (CFG.ROWS - 1);
        var rPeg = Math.max(3.2, W * 0.014);
        var edge = rPeg;                  // 벽에 딱 붙여 벽과 장애물 사이에 끼는 틈을 없앤다

        for (var r = 0; r < CFG.ROWS; r++) {
          var y = courseTop + gapY * r;
          var cols = (r % 2 === 0) ? 5 : 6;
          var spanW = playR * 0.84;
          var step = spanW / cols;
          var shift = Math.sin(r * 1.35) * spanW * 0.05;
          var list = [];
          for (var c = 0; c < cols; c++) {
            var x = (playR - spanW) / 2 + step * (c + 0.5) + shift;
            list.push({ x: TG.clamp(x, edge, playR - edge), y: y, r: rPeg });
          }
          rows.push({ y: y, pegs: list });
        }

        /* 지그재그 램프 — 좌우를 번갈아 가로지르며 아래로 흐른다 */
        var wt = Math.max(3, W * 0.009);
        for (var w = 0; w < 10; w++) {
          var wy = worldH * (0.19 + w * 0.076);
          var left = (w % 2 === 0);
          walls.push({
            x1: left ? -12 : playR + 12,          // 벽 바깥까지 붙여 틈에 끼지 않게
            y1: wy,
            x2: left ? playR * 0.40 : playR * 0.60,
            y2: wy + H * 0.085,
            t: wt
          });
        }

        /* 고반발 원형 범퍼 — 램프 사이 빈 쪽에 네온으로 배치 */
        var bR = Math.max(8, W * 0.043);
        for (var i = 0; i < 9; i++) {
          var leftWall = (i % 2 === 0);
          var by = worldH * (0.19 + i * 0.076) + H * 0.10;
          var bx = playR * (leftWall ? 0.70 : 0.30) + (Math.random() - 0.5) * playR * 0.05;
          bumpers.push({ x: bx, y: by, r: bR, neon: i % 2 });
        }

        /* 범퍼 · 램프 주변 장애물은 제거 (구슬이 사이에 끼는 주머니 방지) */
        rows.forEach(function (row) {
          row.pegs = row.pegs.filter(function (p) {
            for (var i = 0; i < bumpers.length; i++) {
              var bp = bumpers[i];
              var dx = p.x - bp.x, dy = p.y - bp.y;
              var lim = bp.r + p.r + 7;
              if (dx * dx + dy * dy < lim * lim) return false;
            }
            for (var w2 = 0; w2 < walls.length; w2++) {
              if (segDist(p.x, p.y, walls[w2]) < p.r + ballR * 2 + 9) return false;
            }
            return true;
          });
        });
      }

      /* ─────────────────────────────────────
         상태
         ───────────────────────────────────── */
      function reset() {
        var parts = TG.picker.getSelected();
        if (parts.length > 16) { TG.toast('핀볼은 최대 16명까지예요 (앞 16명만)', 'bad'); parts = parts.slice(0, 16); }
        balls = parts.map(function (p, i) {
          var spread = playR * 0.64;
          var x = (playR - spread) / 2 + spread * (parts.length > 1 ? i / (parts.length - 1) : 0.5);
          return {
            p: p, idx: i, color: COLORS[i % COLORS.length],
            x: x + (Math.random() - 0.5) * 8,
            y: startY + Math.random() * 4,
            vx: (Math.random() - 0.5) * 80,
            vy: 30 + Math.random() * 30,
            r: ballR,
            trail: [], landed: false, order: 0, time: 0,
            stuck: 0, stuckY: startY
          };
        });
        state = 'idle';
        landedCount = 0;
        raceT = 0;
        camY = 0; camPrev = 0;
        draw();
        renderOrder();
      }

      /* 순위 — 마지막 1등 모드에서는 가장 늦게 도착한 구슬이 1위 */
      function rankOf(b) {
        if (!b.order) return 0;
        return mode === 'last' ? (balls.length - b.order + 1) : b.order;
      }

      /* 카메라가 따라갈 구슬 — 선두 모드는 가장 아래, 마지막 모드는 가장 위(뒤처진) */
      function trackedBall() {
        var pick = null;
        for (var i = 0; i < balls.length; i++) {
          var b = balls[i];
          if (b.landed) continue;
          if (!pick || (mode === 'last' ? b.y < pick.y : b.y > pick.y)) pick = b;
        }
        return pick;
      }

      function progressOf(b) {
        var span = floorY - b.r - startY;
        var p = (b.y - startY) / span;
        return p < 0 ? 0 : p > 1 ? 1 : p;
      }

      function updateCam(dt) {
        var maxCam = worldH - H;
        var pick = trackedBall();
        var target;
        if (pick) {
          target = pick.y - H * (mode === 'last' ? 0.30 : 0.42);
        } else {
          target = maxCam;
        }
        target = TG.clamp(target, 0, maxCam);
        camY += (target - camY) * (1 - Math.exp(-dt * 5.2));
        if (camY < camPrev) camY = camPrev;      // 역전 때 화면이 위로 튀지 않게
        camY = TG.clamp(camY, 0, maxCam);
        camPrev = camY;
      }

      /* ─────────────────────────────────────
         물리
         ───────────────────────────────────── */
      function hitPeg(b, pg) {
        var dx = b.x - pg.x, dy = b.y - pg.y;
        var d2 = dx * dx + dy * dy;
        var minD = b.r + pg.r;
        if (d2 >= minD * minD || d2 < 0.0001) return false;
        var d = Math.sqrt(d2);
        var nx = dx / d, ny = dy / d;
        b.x = pg.x + nx * minD;
        b.y = pg.y + ny * minD;
        var vn = b.vx * nx + b.vy * ny;
        if (vn < 0) {
          b.vx -= CFG.PEG * vn * nx;
          b.vy -= CFG.PEG * vn * ny;
        }
        b.vx += (Math.random() - 0.5) * 150;
        b.vy = TG.clamp(b.vy, -260, CFG.VY_CAP);
        /* 거의 멈춘 구슬은 장애물 위에 얹히지 않게 옆으로 흘려보낸다 */
        if (Math.abs(b.vx) + Math.abs(b.vy) < 130) {
          b.vx += nx * 130 + (Math.random() - 0.5) * 80;
          b.vy = Math.max(b.vy, 40);
        }
        if (Math.random() < 0.22) TG.sfx.tick();
        return true;
      }

      function hitBumper(b, bp) {
        var dx = b.x - bp.x, dy = b.y - bp.y;
        var d2 = dx * dx + dy * dy;
        var minD = b.r + bp.r;
        if (d2 >= minD * minD || d2 < 0.0001) return false;
        var d = Math.sqrt(d2);
        var nx = dx / d, ny = dy / d;
        b.x = bp.x + nx * minD;
        b.y = bp.y + ny * minD;
        if (ny < -0.55) {
          /* 범퍼 꼭대기에 얹힌 구슬 → 계속 위로 튀지 않게 옆으로 흘린다 */
          b.vx = (b.vx >= 0 ? 1 : -1) * (140 + Math.random() * 90);
          b.vy = Math.max(b.vy, 70);
        } else {
          var vn = b.vx * nx + b.vy * ny;
          if (vn < 0) {
            b.vx -= (1 + CFG.BUMP_E) * vn * nx;
            b.vy -= (1 + CFG.BUMP_E) * vn * ny;
          }
          b.vx += nx * CFG.BUMP_KICK + (Math.random() - 0.5) * 70;
          b.vy += ny * CFG.BUMP_KICK;
        }
        b.vy = TG.clamp(b.vy, -280, CFG.VY_CAP + 40);
        if (Math.random() < 0.5) TG.sfx.tick();
        return true;
      }

      function hitWall(b, s) {
        var dx = s.x2 - s.x1, dy = s.y2 - s.y1;
        var len2 = dx * dx + dy * dy;
        if (len2 < 0.001) return false;
        var t = ((b.x - s.x1) * dx + (b.y - s.y1) * dy) / len2;
        t = t < 0 ? 0 : t > 1 ? 1 : t;
        var px = s.x1 + dx * t, py = s.y1 + dy * t;
        var nx = b.x - px, ny = b.y - py;
        var d2 = nx * nx + ny * ny;
        var minD = b.r + s.t;
        if (d2 >= minD * minD || d2 < 0.0001) return false;
        var d = Math.sqrt(d2);
        nx /= d; ny /= d;
        b.x = px + nx * minD;
        b.y = py + ny * minD;
        var vn = b.vx * nx + b.vy * ny;
        if (vn < 0) {
          b.vx -= (1 + CFG.SIDE) * vn * nx;
          b.vy -= (1 + CFG.SIDE) * vn * ny;
        }
        return true;
      }

      /* 골인한 구슬들이 결승선에서 서로 겹치지 않게 좌우로 벌려 준다 */
      function spreadLanded() {
        var arr = balls.filter(function (b) { return b.landed; })
          .sort(function (a, b) { return a.x - b.x; });
        var gap = ballR * 2 + 3;
        var minX = ballR + 2, maxX = playR - ballR;
        for (var i = 0; i < arr.length; i++) {
          var lo = i === 0 ? minX : arr[i - 1].x + gap;
          if (arr[i].x < lo) arr[i].x = lo;
        }
        for (var j = arr.length - 1; j >= 0; j--) {
          var hi = (j === arr.length - 1) ? maxX : arr[j + 1].x - gap;
          if (arr[j].x > hi) arr[j].x = hi;
        }
        for (var k = 0; k < arr.length; k++) arr[k].x = TG.clamp(arr[k].x, minX, maxX);
      }

      function step(dt) {
        var sub = 3;
        var h = dt / sub;
        for (var s = 0; s < sub; s++) {
          for (var bi = 0; bi < balls.length; bi++) {
            var b = balls[bi];
            if (b.landed) continue;

            var late = raceT > CFG.SWEEP ? (raceT - CFG.SWEEP) : 0;
            b.vy += CFG.GRAV * h * (1 + Math.min(2.6, late * 0.45));
            b.vy -= b.vy * CFG.AIR * h;
            var cap = CFG.VY_CAP * (1 + Math.min(0.9, late * 0.22));
            if (b.vy > cap) b.vy = cap;
            b.vx *= Math.pow(0.55, h);
            b.x += b.vx * h;
            b.y += b.vy * h;

            /* 좌우 벽 */
            if (b.x < b.r + 2) { b.x = b.r + 2; b.vx = Math.abs(b.vx) * 0.65; }
            if (b.x > playR - b.r) { b.x = playR - b.r; b.vx = -Math.abs(b.vx) * 0.65; }

            /* 장애물 — 가까운 줄만 검사 */
            if (rows.length) {
              var rGap = rows.length > 1 ? (rows[1].y - rows[0].y) : 1;
              var ri = Math.round((b.y - rows[0].y) / rGap);
              for (var k = ri - 1; k <= ri + 1; k++) {
                if (k < 0 || k >= rows.length) continue;
                var line = rows[k];
                for (var pi = 0; pi < line.pegs.length; pi++) hitPeg(b, line.pegs[pi]);
              }
            }

            /* 범퍼 */
            for (var mi = 0; mi < bumpers.length; mi++) hitBumper(b, bumpers[mi]);

            /* 지그재그 램프 */
            for (var wi = 0; wi < walls.length; wi++) {
              var wl = walls[wi];
              if (b.y < Math.min(wl.y1, wl.y2) - b.r - 4 || b.y > Math.max(wl.y1, wl.y2) + b.r + 4) continue;
              hitWall(b, wl);
            }

            /* 끼임 방지 — 일정 시간 내려가지 못하면 가로로 튕기고 최소 낙하 속도를 준다 */
            if (b.y > b.stuckY + 6) { b.stuckY = b.y; b.stuck = 0; }
            else {
              b.stuck += h;
              if (b.stuck > CFG.NUDGE_T) {
                b.nudges = (b.nudges || 0) + 1;
                b.vx += (Math.random() - 0.5) * 320;
                /* 두 번 이상 못 빠져나오면 주머니에 끼인 것 → 위로 튕겨 꺼낸다 */
                b.vy = b.nudges % 3 === 0 ? -240 : Math.max(b.vy, 130 + Math.random() * 70);
                b.stuck = 0; b.stuckY = b.y;
              }
            }

            /* 속도 제한 */
            var sp = Math.sqrt(b.vx * b.vx + b.vy * b.vy);
            if (sp > 720) { b.vx = b.vx / sp * 720; b.vy = b.vy / sp * 720; }

            /* 골인 */
            if (b.y >= floorY - b.r) {
              b.y = floorY - b.r;
              b.landed = true;
              b.time = raceT;
              landedCount += 1;
              b.order = landedCount;
              b.vx = 0; b.vy = 0;
              spreadLanded();
              TG.sfx.pop();
              renderOrder();
            }
          }
          raceT += h;
        }

        for (var ti = 0; ti < balls.length; ti++) {
          var tb = balls[ti];
          if (tb.landed) continue;
          tb.trail.push({ x: tb.x, y: tb.y });
          if (tb.trail.length > 12) tb.trail.shift();
        }

        updateCam(dt);
      }

      /* ─────────────────────────────────────
         그리기
         ───────────────────────────────────── */
      function draw() {
        var topView = camY - 60, botView = camY + H + 60;

        /* 배경 (월드) — 진행바 영역을 침범하지 않게 잘라 그린다 */
        g.setTransform(1, 0, 0, 1, 0, 0);
        g.clearRect(0, 0, W, H);
        g.save();
        g.beginPath();
        g.rect(0, 0, playR, H);
        g.clip();
        g.translate(0, -camY);

        var bg = g.createLinearGradient(0, 0, 0, worldH);
        bg.addColorStop(0, 'rgba(16,22,40,.98)');
        bg.addColorStop(0.5, 'rgba(10,15,28,1)');
        bg.addColorStop(1, 'rgba(6,10,20,1)');
        g.fillStyle = bg;
        g.fillRect(0, camY, playR, H);

        /* 깊이 안내선 */
        g.strokeStyle = 'rgba(148,163,184,.07)';
        g.lineWidth = 1;
        var gy0 = Math.floor(topView / 120) * 120;
        for (var gy = gy0; gy < botView; gy += 120) {
          g.beginPath(); g.moveTo(0, gy); g.lineTo(playR, gy); g.stroke();
        }

        /* 낙하 안내선 */
        g.strokeStyle = 'rgba(167,139,250,.10)';
        g.setLineDash([4, 10]);
        for (var li = 1; li < 4; li++) {
          var lx = playR * li / 4;
          g.beginPath(); g.moveTo(lx, camY); g.lineTo(lx, camY + H); g.stroke();
        }
        g.setLineDash([]);

        /* 지그재그 램프 */
        for (var wi = 0; wi < walls.length; wi++) {
          var wl = walls[wi];
          if (Math.max(wl.y1, wl.y2) < topView || Math.min(wl.y1, wl.y2) > botView) continue;
          g.lineCap = 'round';
          g.strokeStyle = 'rgba(96,165,250,.20)';
          g.lineWidth = wl.t * 3.4;
          g.beginPath(); g.moveTo(wl.x1, wl.y1); g.lineTo(wl.x2, wl.y2); g.stroke();
          g.strokeStyle = 'rgba(147,197,253,.78)';
          g.lineWidth = wl.t;
          g.beginPath(); g.moveTo(wl.x1, wl.y1); g.lineTo(wl.x2, wl.y2); g.stroke();
        }

        /* 장애물 */
        g.fillStyle = 'rgba(246,196,83,.72)';
        for (var ri = 0; ri < rows.length; ri++) {
          var line = rows[ri];
          if (line.y < topView || line.y > botView) continue;
          for (var pi = 0; pi < line.pegs.length; pi++) {
            var pg = line.pegs[pi];
            g.beginPath();
            g.arc(pg.x, pg.y, pg.r, 0, Math.PI * 2);
            g.fill();
          }
        }
        g.fillStyle = 'rgba(255,240,200,.55)';
        for (var ri2 = 0; ri2 < rows.length; ri2++) {
          var ln2 = rows[ri2];
          if (ln2.y < topView || ln2.y > botView) continue;
          for (var pj = 0; pj < ln2.pegs.length; pj++) {
            var pg2 = ln2.pegs[pj];
            g.beginPath();
            g.arc(pg2.x - pg2.r * 0.3, pg2.y - pg2.r * 0.3, pg2.r * 0.36, 0, Math.PI * 2);
            g.fill();
          }
        }

        /* 범퍼 */
        for (var mj = 0; mj < bumpers.length; mj++) {
          var bp = bumpers[mj];
          if (bp.y + bp.r < topView || bp.y - bp.r > botView) continue;
          var neon = bp.neon ? '34,211,238' : '192,132,252';
          g.beginPath();
          g.arc(bp.x, bp.y, bp.r, 0, Math.PI * 2);
          g.fillStyle = 'rgba(' + neon + ',.18)';
          g.fill();
          g.lineWidth = Math.max(2, bp.r * 0.16);
          g.strokeStyle = 'rgba(' + neon + ',.95)';
          g.shadowColor = 'rgba(' + neon + ',.9)';
          g.shadowBlur = 14;
          g.stroke();
          g.shadowBlur = 0;
          g.beginPath();
          g.arc(bp.x, bp.y, bp.r * 0.36, 0, Math.PI * 2);
          g.fillStyle = 'rgba(' + neon + ',.65)';
          g.fill();
        }

        /* 결승선 */
        if (floorY - 40 < botView) {
          g.strokeStyle = 'rgba(52,211,153,.85)';
          g.lineWidth = 2;
          g.shadowColor = 'rgba(52,211,153,.8)';
          g.shadowBlur = 12;
          g.beginPath(); g.moveTo(0, floorY); g.lineTo(playR, floorY); g.stroke();
          g.shadowBlur = 0;

          var sq = 7;
          for (var cx = 0; cx < playR; cx += sq * 2) {
            for (var crow = 0; crow < 2; crow++) {
              var on = ((cx / sq) + crow) % 2 === 0;
              g.fillStyle = on ? 'rgba(226,232,240,.75)' : 'rgba(30,41,59,.9)';
              g.fillRect(cx + (crow ? sq : 0), floorY + 3 + crow * sq, sq, sq);
            }
          }

          /* 순위 박스 — 결승선 아래에 지금까지의 1·2·3등과 꼴찌 */
          var done = balls.filter(function (b) { return b.landed; });          if (done.length) {
            var sorted = done.slice().sort(function (a, b) { return rankOf(a) - rankOf(b); });
            var txt = '', parts2 = [];
            for (var q = 0; q < sorted.length && q < 3; q++) {
              parts2.push((q === 0 ? '🥇' : q === 1 ? '🥈' : '🥉') + ' ' + trunc(sorted[q].p.name, 5));
            }
            if (done.length === balls.length && balls.length > 3) {
              parts2.push('😭 ' + trunc(sorted[sorted.length - 1].p.name, 5));
            }
            txt = parts2.join('   ');
            g.font = 'bold 10.5px -apple-system,"Malgun Gothic",sans-serif';
            g.textAlign = 'center';
            var tw = g.measureText(txt).width;
            var bx = Math.max(6, (playR - tw - 20) / 2);
            g.fillStyle = 'rgba(8,13,24,.78)';
            rr.call(g, bx, floorY + 16, Math.min(playR - 12, tw + 20), 24, 10);
            g.fill();
            g.strokeStyle = 'rgba(52,211,153,.35)';
            g.lineWidth = 1;
            g.stroke();
            g.fillStyle = '#a7f3d0';
            g.fillText(txt, bx + Math.min(playR - 12, tw + 20) / 2, floorY + 32);
          }
        }

        /* 구슬 */
        for (var k = 0; k < balls.length; k++) {
          var b = balls[k];
          if (b.y < topView || b.y > botView) continue;

          if (b.trail.length) {
            g.beginPath();
            for (var t = 0; t < b.trail.length; t++) {
              if (t === 0) g.moveTo(b.trail[t].x, b.trail[t].y); else g.lineTo(b.trail[t].x, b.trail[t].y);
            }
            g.strokeStyle = b.color;
            g.globalAlpha = 0.26;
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
          g.lineWidth = 1.4;
          g.stroke();

          if (b.landed) {
            /* 골인한 구슬은 작은 검은 배지에 순위 숫자 */
            g.beginPath();
            g.arc(b.x, b.y, b.r * 0.86, 0, Math.PI * 2);
            g.fillStyle = 'rgba(6,10,20,.82)';
            g.fill();
            g.font = 'bold ' + Math.round(b.r * 1.05) + 'px -apple-system,sans-serif';
            g.textAlign = 'center';
            g.textBaseline = 'middle';
            g.fillStyle = '#fff';
            g.fillText(String(rankOf(b)), b.x, b.y + 0.5);
          }
        }

        if (!balls.length) {
          g.textAlign = 'center';
          g.textBaseline = 'alphabetic';
          g.fillStyle = '#64748b';
          g.font = 'bold 14px sans-serif';
          g.fillText('참가자를 골라 주세요', playR / 2, H / 2);
        }

        /* 이름표 — 겹치는 이름은 건너뛰고, 선두(추적 구슬)를 먼저 */
        var lead = trackedBall();
        var cand = balls.filter(function (b) {
          return !b.landed && b.y > topView && b.y < botView;
        });
        cand.sort(function (a, b) {
          if (a === lead) return -1;
          if (b === lead) return 1;
          return b.y - a.y;
        });
        var boxes = [];
        for (var ci = 0; ci < cand.length; ci++) {
          var cb = cand[ci];
          var txt = trunc(cb.p.name, 5);
          g.font = 'bold 9.5px -apple-system,"Malgun Gothic",sans-serif';
          var tw = g.measureText(txt).width;
          var below = (cb.y - camY) < 74;
          var ly = below ? cb.y + cb.r + 12 : cb.y - cb.r - 5;
          var box = [cb.x - tw / 2 - 3, ly - 9.5, cb.x + tw / 2 + 3, ly + 2];
          var hit = false;
          for (var bi2 = 0; bi2 < boxes.length; bi2++) {
            var o = boxes[bi2];
            if (box[0] < o[2] && box[2] > o[0] && box[1] < o[3] && box[3] > o[1]) { hit = true; break; }
          }
          if (hit) continue;
          boxes.push(box);
          g.textAlign = 'center';
          g.textBaseline = 'alphabetic';
          g.strokeStyle = 'rgba(3,6,12,.88)';
          g.lineWidth = 3;
          g.strokeText(txt, cb.x, ly);
          g.fillStyle = cb.color;
          g.fillText(txt, cb.x, ly);
        }

        /* 결승선 라벨 — 아직 골인한 구슬이 없을 때만 (골인 뒤엔 순위 박스가 자리를 대신한다) */
        if (floorY - 40 < botView && !balls.some(function (b) { return b.landed; })) {
          g.font = 'bold 10px -apple-system,"Malgun Gothic",sans-serif';
          g.textAlign = 'left';
          g.textBaseline = 'middle';
          var lw = g.measureText('🏁 결승선').width + 14;
          g.fillStyle = 'rgba(8,13,24,.82)';
          rr.call(g, 6, floorY - 22, lw, 18, 9);
          g.fill();
          g.strokeStyle = 'rgba(52,211,153,.5)';
          g.lineWidth = 1;
          g.stroke();
          g.fillStyle = '#6ee7b7';
          g.fillText('🏁 결승선', 13, floorY - 13);
        }

        g.restore();

        /* ── 화면 고정 UI ── */
        var fade = g.createLinearGradient(0, 0, 0, 44);
        fade.addColorStop(0, 'rgba(4,7,13,.85)');
        fade.addColorStop(1, 'rgba(4,7,13,0)');
        g.fillStyle = fade;
        g.fillRect(0, 0, playR, 44);

        /* 모드 · 타이머 배지 */
        var badgeTxt = (mode === 'last' ? '🐢 마지막 1등' : '🏆 선두 1등') +
          (state === 'run' ? ' · ' + raceT.toFixed(1) + '초' : state === 'done' ? ' · 완주' : '');
        g.font = 'bold 10.5px -apple-system,"Malgun Gothic",sans-serif';
        var bw = g.measureText(badgeTxt).width + 16;
        g.fillStyle = 'rgba(8,13,24,.72)';
        rr.call(g, 6, 7, bw, 19, 9); g.fill();
        g.strokeStyle = mode === 'last' ? 'rgba(244,114,182,.5)' : 'rgba(246,196,83,.5)';
        g.lineWidth = 1; g.stroke();
        g.fillStyle = mode === 'last' ? '#f9a8d4' : '#f6c453';
        g.textAlign = 'left';
        g.textBaseline = 'middle';
        g.fillText(badgeTxt, 14, 17);

        drawMinimap();
        if (state === 'count') drawCountdown();
      }

      function drawMinimap() {
        var x = W - MM_W - 2;
        var y0 = 8, y1 = H - 8, hh = y1 - y0;

        g.fillStyle = 'rgba(148,163,184,.10)';
        rr.call(g, x, y0, MM_W, hh, MM_W / 2); g.fill();
        g.strokeStyle = 'rgba(148,163,184,.22)';
        g.lineWidth = 1;
        rr.call(g, x + 0.5, y0 + 0.5, MM_W - 1, hh - 1, MM_W / 2); g.stroke();

        /* 지금 보이는 구간 */
        var c0 = y0 + (camY / worldH) * hh;
        var c1 = y0 + ((camY + H) / worldH) * hh;
        g.fillStyle = 'rgba(167,139,250,.20)';
        rr.call(g, x, c0, MM_W, Math.max(4, c1 - c0), (MM_W / 2)); g.fill();

        /* 결승 지점 */
        g.fillStyle = 'rgba(52,211,153,.9)';
        g.fillRect(x + 1, y1 - 2, MM_W - 2, 2);

        /* 구슬 위치 */
        var lead = trackedBall();
        for (var i = 0; i < balls.length; i++) {
          var b = balls[i];
          var yy = y0 + progressOf(b) * hh;
          g.beginPath();
          g.arc(x + MM_W / 2, yy, b.landed ? 2 : 2.3, 0, Math.PI * 2);
          g.fillStyle = b.color;
          g.globalAlpha = b.landed ? 0.7 : 1;
          g.fill();
          g.globalAlpha = 1;
          if (lead === b) {
            g.beginPath();
            g.arc(x + MM_W / 2, yy, 3.6, 0, Math.PI * 2);
            g.strokeStyle = 'rgba(255,255,255,.85)';
            g.lineWidth = 1;
            g.stroke();
          }
        }
      }

      function drawCountdown() {
        g.fillStyle = 'rgba(3,6,12,.55)';
        g.fillRect(0, 0, W, H);
        g.textAlign = 'center';
        g.textBaseline = 'middle';
        var left = Math.ceil(3 - countT);
        g.font = '900 76px -apple-system,sans-serif';
        g.fillStyle = left > 0 ? '#f6c453' : '#34d399';
        g.shadowColor = g.fillStyle; g.shadowBlur = 24;
        g.fillText(left > 0 ? String(left) : '출발!', playR / 2, H / 2 - 10);
        g.shadowBlur = 0;
        g.font = 'bold 13px -apple-system,"Malgun Gothic",sans-serif';
        g.fillStyle = mode === 'last' ? '#f9a8d4' : '#fcd34d';
        g.fillText(mode === 'last' ? '🐢 가장 늦게 도착한 구슬이 우승!' : '🏆 가장 먼저 도착한 구슬이 우승!', playR / 2, H / 2 + 58);
      }

      /* ─────────────────────────────────────
         순위표
         ───────────────────────────────────── */
      function renderOrder() {
        var landed = balls.filter(function (b) { return b.landed; });
        if (!landed.length) { orderEl.innerHTML = ''; return; }
        var n = balls.length;
        landed.sort(function (a, b) { return rankOf(a) - rankOf(b); });

        orderEl.innerHTML = landed.map(function (b) {
          var rank = rankOf(b);
          var worst = rank === n && n >= 3;
          var cls = rank === 1 ? ' gold' : rank === 2 ? ' silver' : rank === 3 ? ' bronze' : (worst ? ' last' : '');
          var pos = rank === 1 ? '🥇' : rank === 2 ? '🥈' : rank === 3 ? '🥉' : rank + '위';
          var tag = worst ? '꼴찌 😭 · ' : (rank === 1 && mode === 'last' ? '마지막 도착 🐢 · ' : '');
          return '<div class="rank-row' + cls + '">' +
            '<span class="pos">' + pos + '</span>' +
            '<span class="nm" style="color:' + b.color + '">' + TG.esc(b.p.name) + '</span>' +
            '<span class="meta">' + tag + b.time.toFixed(2) + '초</span></div>';
        }).join('');
      }

      /* ─────────────────────────────────────
         시작 / 종료
         ───────────────────────────────────── */
      var countT = 0;

      function lockMode(on) {
        var btns = modeEl.querySelectorAll('button');
        for (var i = 0; i < btns.length; i++) btns[i].disabled = on;
      }

      function start() {
        if (isRunning()) return;
        var parts = TG.picker.getSelected();
        if (parts.length < 2) { TG.toast('참가자를 2명 이상 골라 주세요', 'bad'); return; }
        reset();
        state = 'count';
        countT = 0;
        btn.disabled = true;
        btn.textContent = '🔮 떨어지는 중…';
        lockMode(true);
        var t0 = performance.now();
        function countFrame(now) {
          countT = (now - t0) / 1000;
          draw();
          if (countT < 3) raf = requestAnimationFrame(countFrame);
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
        var allLanded = true;
        for (var i = 0; i < balls.length; i++) if (!balls[i].landed) { allLanded = false; break; }
        if (allLanded || raceT > CFG.LIMIT) finish();
        else raf = requestAnimationFrame(loop);
      }

      function finish() {
        state = 'done';
        /* 제한 시간이 지난 구슬은 남은 높이 순으로 마무리 */
        balls.filter(function (b) { return !b.landed; })
          .sort(function (a, b) { return b.y - a.y; })
          .forEach(function (b) {
            b.landed = true;
            landedCount += 1;
            b.order = landedCount;
            b.time = raceT;
          });
        camY = worldH - H;
        camPrev = camY;
        draw();
        renderOrder();
        TG.sfx.win();
        btn.disabled = false;
        btn.textContent = '🔮 다시 떨어뜨리기';
        lockMode(false);

        var n = balls.length;
        if (!n) return;
        var ranked = balls.slice().sort(function (a, b) { return rankOf(a) - rankOf(b); });
        var winner = ranked[0], loser = ranked[ranked.length - 1];

        var lines = ['👥 참가자 ' + n + '명', ''];
        ranked.forEach(function (b, i) {
          lines.push((i + 1) + '위 ' + b.p.name + ' (' + b.time.toFixed(2) + '초 도착)');
        });
        lines.push('');
        lines.push((mode === 'last' ? '🐢 마지막 1등' : '🏆 선두 1등') + ' · 🥇 우승: ' + winner.p.name);
        if (n > 2) lines.push('😭 꼴찌: ' + loser.p.name);
        ctx.result('🔮 핀볼 드롭 · ' + (mode === 'last' ? '마지막 1등' : '선두 1등'), lines);
      }

      /* ─────────────────────────────────────
         모드
         ───────────────────────────────────── */
      function setMode(m) {
        if (isRunning()) { TG.toast('떨어지는 중에는 모드를 바꿀 수 없어요', 'bad'); return; }
        mode = (m === 'last') ? 'last' : 'first';
        var btns = modeEl.querySelectorAll('button');
        for (var i = 0; i < btns.length; i++) {
          btns[i].classList.toggle('active', btns[i].getAttribute('data-mode') === mode);
        }
        hintEl.textContent = mode === 'last' ? '최대 16명 · 가장 늦게 도착한 구슬이 우승' : '최대 16명 · 롱 코스 약 15초';
        reset();
        TG.sfx.tick();
      }

      modeEl.addEventListener('click', function (e) {
        var b = e.target.closest('button[data-mode]');
        if (!b || b.disabled) return;
        setMode(b.getAttribute('data-mode'));
      });

      btn.addEventListener('click', start);
      ctx.onPicker(function () { if (!isRunning()) reset(); });

      layout();
      reset();

      var onResize = function () {
        if (isRunning()) return;
        layout();
        reset();
      };
      window.addEventListener('resize', onResize);

      /* 로컬 자동 검증용 (검증 페이지가 window.__TG_PIN_DEBUG 를 켰을 때만) */
      if (window.__TG_PIN_DEBUG) {
        window.__pinState = function () {
          return {
            state: state, mode: mode, camY: camY, worldH: worldH, viewH: H,
            playR: playR, floorY: floorY, raceT: raceT, startY: startY,
            balls: balls.map(function (b) {
              return {
                name: b.p.name, x: Math.round(b.x * 10) / 10, y: Math.round(b.y * 10) / 10,
                landed: b.landed, order: b.order, time: Math.round(b.time * 100) / 100,
                rank: rankOf(b), prog: Math.round(progressOf(b) * 100) / 100,
                stuck: Math.round(b.stuck * 100) / 100, nudges: b.nudges || 0
              };
            })
          };
        };
      }

      return function cleanup() {
        cancelAnimationFrame(raf);
        window.removeEventListener('resize', onResize);
        state = 'idle';
      };
    }
  });
})();
