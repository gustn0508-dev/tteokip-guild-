/* ═══════════════════════════════════════════
   game-roulette.js — 🎡 행운의 룰렛
   ═══════════════════════════════════════════ */
(function () {
  var TG = window.TG;
  var COLORS = ['#f6c453', '#a78bfa', '#34d399', '#60a5fa', '#f472b6', '#fbbf24',
    '#fb7185', '#22d3ee', '#c084fc', '#4ade80', '#f59e0b', '#818cf8',
    '#2dd4bf', '#e879f9', '#facc15', '#38bdf8'];

  function trunc(s, n) {
    s = String(s);
    return s.length > n ? s.slice(0, n - 1) + '…' : s;
  }
  function mod2pi(v) { var t = v % (Math.PI * 2); return t < 0 ? t + Math.PI * 2 : t; }

  TG.registerGame({
    id: 'roulette',
    emoji: '🎡',
    name: '행운의 룰렛',
    short: '돌림판 추첨 · 연속 뽑기',
    desc: '참가자 전원이 돌림판에 올라가요. 돌려서 당첨자를 뽑고, “당첨자 제외”를 켜면 남은 사람으로 계속 뽑을 수 있어요.',
    mount: function (body, ctx) {
      body.innerHTML =
        '<div class="wheel-wrap">' +
          '<canvas id="wheelCv" width="720" height="720"></canvas>' +
          '<div class="wheel-center" id="wheelCenter">🎡</div>' +
        '</div>' +
        '<div class="ctrl-row" style="justify-content:center">' +
          '<button class="btn primary big" id="spinBtn" style="flex:0 0 auto">🎡 돌리기</button>' +
          '<label class="chk"><input type="checkbox" id="excludeChk" checked> 당첨자 제외하고 연속 추첨</label>' +
          '<button class="btn small" id="resetDrawBtn">🔄 추첨 초기화</button>' +
        '</div>' +
        '<div class="win-banner" id="winBanner"></div>' +
        '<div class="winner-list" id="winnerList"></div>';

      var cv = body.querySelector('#wheelCv');
      var g = cv.getContext('2d');
      var center = body.querySelector('#wheelCenter');
      var spinBtn = body.querySelector('#spinBtn');
      var excludeChk = body.querySelector('#excludeChk');
      var resetBtn = body.querySelector('#resetDrawBtn');
      var banner = body.querySelector('#winBanner');
      var winnerList = body.querySelector('#winnerList');

      var angle = -Math.PI / 2 - 0.0001;
      var current = [];
      var winners = [];
      var spinning = false;
      var raf = 0;

      function pointerIndex(rot) {
        var n = current.length;
        if (!n) return 0;
        var per = Math.PI * 2 / n;
        var a = mod2pi(-Math.PI / 2 - rot);
        return Math.floor(a / per) % n;
      }

      function draw(rot) {
        var W = cv.width, cx = W / 2, cy = W / 2, R = W / 2 - 16;
        g.clearRect(0, 0, W, W);

        /* 바깥 테두리 */
        g.beginPath();
        g.arc(cx, cy, R + 8, 0, Math.PI * 2);
        var rim = g.createLinearGradient(0, 0, W, W);
        rim.addColorStop(0, '#f6c453'); rim.addColorStop(.5, '#7c3aed'); rim.addColorStop(1, '#34d399');
        g.fillStyle = rim; g.fill();
        g.beginPath(); g.arc(cx, cy, R, 0, Math.PI * 2); g.fillStyle = '#0a0e18'; g.fill();

        var n = current.length;
        if (!n) {
          g.fillStyle = '#64748b';
          g.font = 'bold 30px sans-serif';
          g.textAlign = 'center';
          g.fillText('참가자를 선택해 주세요', cx, cy - 20);
          /* 포인터 */
          drawPointer(cx, cy, R);
          return;
        }
        var per = Math.PI * 2 / n;
        for (var i = 0; i < n; i++) {
          var a0 = rot + i * per, a1 = a0 + per;
          g.beginPath(); g.moveTo(cx, cy); g.arc(cx, cy, R, a0, a1); g.closePath();
          g.fillStyle = COLORS[i % COLORS.length];
          g.globalAlpha = (n > 1 && i % 2) ? 0.86 : 0.95;
          g.fill();
          g.globalAlpha = 1;
          g.strokeStyle = 'rgba(8,11,18,.5)'; g.lineWidth = 3; g.stroke();

          /* 이름 */
          g.save();
          g.translate(cx, cy);
          var midA = a0 + per / 2;
          var flip = Math.cos(midA) < 0;
          g.rotate(flip ? midA + Math.PI : midA);
          g.textAlign = flip ? 'left' : 'right';
          g.textbaseline = 'middle';
          g.fillStyle = '#101724';
          var fs = n <= 6 ? 30 : n <= 10 ? 23 : n <= 14 ? 19 : 16;
          g.font = '900 ' + fs + 'px -apple-system,"Malgun Gothic",sans-serif';
          var maxLen = n <= 6 ? 8 : n <= 10 ? 6 : n <= 14 ? 4 : 3;
          g.fillText(trunc(current[i].name, maxLen), flip ? -(R - 24) : R - 24, 0);
          g.restore();
        }
        /* 허브 */
        g.beginPath(); g.arc(cx, cy, 46, 0, Math.PI * 2);
        g.fillStyle = '#0f1524'; g.fill();
        g.strokeStyle = 'rgba(246,196,83,.6)'; g.lineWidth = 4; g.stroke();
        drawPointer(cx, cy, R);
      }

      function drawPointer(cx, cy, R) {
        g.save();
        g.beginPath();
        g.moveTo(cx, cy - R + 26);
        g.lineTo(cx - 17, cy - R - 12);
        g.lineTo(cx + 17, cy - R - 12);
        g.closePath();
        g.fillStyle = '#ffe9a8';
        g.shadowColor = 'rgba(246,196,83,.95)'; g.shadowBlur = 18;
        g.fill();
        g.restore();
      }

      function refreshPool() {
        var all = TG.picker.getSelected();
        current = excludeChk.checked
          ? all.filter(function (p) { return !winners.some(function (w) { return w.key === p.key; }); })
          : all.slice();
        draw(angle);
        if (excludeChk.checked && all.length && !current.length) {
          banner.textContent = '🎉 전원 추첨 완료! 초기화를 누르면 다시 돌릴 수 있어요';
          banner.classList.add('show');
        } else if (winners.length && excludeChk.checked) {
          banner.textContent = '남은 인원 ' + current.length + '명';
          banner.classList.add('show');
        } else {
          banner.textContent = '';
          banner.classList.remove('show');
        }
      }

      function renderWinners() {
        if (!winners.length) { winnerList.innerHTML = ''; return; }
        winnerList.innerHTML = winners.map(function (w, i) {
          return '<div class="winner-row"><span class="rk">' + (i + 1) + '번째</span><span class="nm">' + TG.esc(w.name) + '</span>' +
            '<span class="job-badge job-' + TG.job(w.job).id + '">' + TG.job(w.job).emoji + ' ' + TG.esc(TG.jobName(w.job)) + '</span></div>';
        }).join('');
      }

      function spin() {
        if (spinning) return;
        var all = TG.picker.getSelected();
        if (all.length < 1) { TG.toast('참가자를 골라 주세요', 'bad'); return; }
        refreshPool();
        if (!current.length) {
          TG.toast(excludeChk.checked ? '남은 참가자가 없어요. 초기화를 눌러 주세요' : '참가자가 없어요', 'bad');
          return;
        }
        spinning = true;
        spinBtn.disabled = true;
        spinBtn.textContent = '🎡 도는 중…';
        banner.textContent = '두구두구…';
        banner.classList.add('show');
        center.classList.add('spin');

        var n = current.length;
        var per = Math.PI * 2 / n;
        var k = TG.randInt(n);
        var start = angle;
        var turns = 5 + Math.random() * 3;
        var desired = -Math.PI / 2 - (k + 0.5) * per;
        var target = start + turns * Math.PI * 2 + mod2pi(desired - start);
        var dur = excludeChk.checked && n <= 2 ? 3200 : 4400;
        var t0 = performance.now();
        var lastIdx = pointerIndex(start);

        function frame(now) {
          var t = TG.clamp((now - t0) / dur, 0, 1);
          var e = 1 - Math.pow(1 - t, 4);
          angle = start + (target - start) * e;
          draw(angle);
          var idx = pointerIndex(angle);
          if (idx !== lastIdx) { lastIdx = idx; TG.sfx.tick(); }
          if (t < 1) {
            raf = requestAnimationFrame(frame);
          } else {
            finishSpin(k);
          }
        }
        raf = requestAnimationFrame(frame);
      }

      function finishSpin(k) {
        angle = angle % (Math.PI * 2);
        var w = current[k];
        winners.push({ key: w.key, name: w.name, job: w.job });
        spinning = false;
        spinBtn.disabled = false;
        spinBtn.textContent = '🎡 돌리기';
        center.classList.remove('spin');
        banner.textContent = '🏆 당첨: ' + w.name;
        banner.classList.add('show');
        TG.sfx.win();
        renderWinners();

        var lines = ['👥 참가자 ' + TG.picker.getSelected().length + '명'];
        lines.push('🏆 당첨: ' + w.name + (w.isSub ? ' (' + w.owner + ' 부캐)' : ''));
        if (winners.length > 1) {
          lines.push('');
          lines.push('📋 추첨 순서 (' + winners.length + '명):');
          winners.forEach(function (x, i) { lines.push('  ' + (i + 1) + '. ' + x.name); });
        }
        if (excludeChk.checked) {
          var remain = TG.picker.getSelected().filter(function (p) { return !winners.some(function (x) { return x.key === p.key; }); });
          lines.push('');
          lines.push('⏳ 남은 인원: ' + remain.length + '명' + (remain.length ? ' (' + remain.map(function (p) { return p.name; }).join(', ') + ')' : ''));
        }
        ctx.result('🎡 행운의 룰렛', lines);
        refreshPool();
        if (excludeChk.checked) banner.textContent = '🏆 당첨: ' + w.name + ' · 남은 ' + current.length + '명';
      }

      spinBtn.addEventListener('click', spin);
      excludeChk.addEventListener('change', function () {
        if (spinning) return;
        refreshPool();
      });
      resetBtn.addEventListener('click', function () {
        if (spinning) return;
        winners = [];
        renderWinners();
        refreshPool();
        TG.toast('추첨을 초기화했어요');
      });

      ctx.onPicker(function () { if (!spinning) refreshPool(); });
      refreshPool();
      renderWinners();

      return function cleanup() {
        cancelAnimationFrame(raf);
        spinning = false;
      };
    }
  });
})();
