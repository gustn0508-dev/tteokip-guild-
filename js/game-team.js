/* ═══════════════════════════════════════════
   game-team.js — ⚔️ 랜덤 팀 짜기 / 대진표
   ═══════════════════════════════════════════ */
(function () {
  var TG = window.TG;
  var TEAM_META = [
    { name: '1팀', emoji: '🔴' }, { name: '2팀', emoji: '🔵' },
    { name: '3팀', emoji: '🟢' }, { name: '4팀', emoji: '🟡' },
    { name: '5팀', emoji: '🟣' }, { name: '6팀', emoji: '🟠' }
  ];

  function sleep(ms) { return new Promise(function (r) { setTimeout(r, ms); }); }

  TG.registerGame({
    id: 'team',
    emoji: '⚔️',
    name: '팀 짜기 / 대진표',
    short: 'N팀 균등 배분 · 1:1 토너먼트',
    desc: '참가자를 팀 수만큼 최대한 균등하게 나눠요. 1:1 토너먼트를 고르면 대진표를 만들고 한 경기씩 결과를 뽑아 올라갑니다.',
    mount: function (body, ctx) {
      body.innerHTML =
        '<div class="ctrl-row">' +
          '<div class="seg" id="teamMode">' +
            '<button data-mode="teams" class="active">👥 팀 나누기</button>' +
            '<button data-mode="bracket">⚔️ 1:1 토너먼트</button>' +
          '</div>' +
          '<label class="chk" id="teamCountWrap">팀 수 ' +
            '<select id="teamCount" style="width:auto;padding:6px 26px 6px 10px;font-size:12.5px">' +
              '<option>2</option><option selected>3</option><option>4</option><option>5</option><option>6</option>' +
            '</select>' +
          '</label>' +
          '<button class="btn primary" id="teamGo">🎲 시작</button>' +
          '<button class="btn small" id="teamAgain" hidden>🎲 다시 뽑기</button>' +
        '</div>' +
        '<div class="team-out" id="teamOut"></div>';

      var modeEl = body.querySelector('#teamMode');
      var countWrap = body.querySelector('#teamCountWrap');
      var countEl = body.querySelector('#teamCount');
      var goBtn = body.querySelector('#teamGo');
      var againBtn = body.querySelector('#teamAgain');
      var out = body.querySelector('#teamOut');

      var mode = 'teams';
      var rounds = [];
      var champion = null;
      var running = false;

      function setMode(m) {
        if (running) return;
        mode = m;
        var btns = modeEl.querySelectorAll('button');
        for (var i = 0; i < btns.length; i++) btns[i].classList.toggle('active', btns[i].getAttribute('data-mode') === m);
        countWrap.hidden = m !== 'teams';
        out.innerHTML = '';
        champion = null;
        againBtn.hidden = true;
        goBtn.textContent = m === 'teams' ? '🎲 팀 나누기' : '⚔️ 대진표 만들기';
      }

      /* ── 팀 나누기 ── */
      function makeTeams() {
        var parts = TG.picker.getSelected();
        if (parts.length < 2) { TG.toast('참가자를 2명 이상 골라 주세요', 'bad'); return; }
        var n = TG.clamp(parseInt(countEl.value, 10) || 2, 2, 6);
        if (n > parts.length) { n = parts.length; TG.toast('참가자가 적어 ' + n + '팀으로 나눠요', 'bad'); }
        var shuffled = TG.shuffle(parts);
        var teams = [];
        for (var i = 0; i < n; i++) teams.push([]);
        shuffled.forEach(function (p, i) { teams[i % n].push(p); });
        /* 순서대로 팀원이 많은 팀부터 보여 주기 */
        teams.sort(function (a, b) { return b.length - a.length; });

        out.innerHTML = '<div class="teams-grid">' + teams.map(function (t, i) {
          var meta = TEAM_META[i % TEAM_META.length];
          return '<div class="team-card" style="animation-delay:' + (i * 90) + 'ms">' +
            '<h4><span>' + meta.emoji + '</span>' + meta.name + '<span>' + t.length + '명</span></h4>' +
            '<ul>' + t.map(function (p) {
              return '<li>' + TG.esc(p.name) + (p.isSub ? ' <small style="color:#64748b">(' + TG.esc(p.owner) + ' 부캐)</small>' : '') + '</li>';
            }).join('') + '</ul></div>';
        }).join('') + '</div>';

        TG.sfx.win();
        var lines = ['👥 참가자 ' + parts.length + '명 · ' + n + '팀'];
        lines.push('');
        teams.forEach(function (t, i) {
          var meta = TEAM_META[i % TEAM_META.length];
          lines.push(meta.emoji + ' ' + meta.name + ' (' + t.length + '명): ' + t.map(function (p) { return p.name; }).join(', '));
        });
        ctx.result('⚔️ 랜덤 팀 짜기', lines);
        againBtn.hidden = false;
      }

      /* ── 토너먼트 ── */
      function roundName(matchCount) {
        if (matchCount === 1) return '결승';
        if (matchCount === 2) return '준결승';
        if (matchCount === 4) return '8강';
        if (matchCount === 8) return '16강';
        if (matchCount === 16) return '32강';
        return matchCount * 2 + '강';
      }

      function buildBracket() {
        var parts = TG.picker.getSelected();
        if (parts.length < 2) { TG.toast('참가자를 2명 이상 골라 주세요', 'bad'); return false; }
        if (parts.length > 32) { TG.toast('토너먼트는 32명까지예요 (앞 32명)', 'bad'); parts = parts.slice(0, 32); }
        var shuffled = TG.shuffle(parts);
        var size = 1;
        while (size < shuffled.length) size *= 2;
        var byes = size - shuffled.length;
        var matchCount = size / 2;
        var slots = new Array(size).fill(null);
        var pi = 0;
        for (var mi = 0; mi < matchCount; mi++) {
          /* 부전승은 경기당 최대 한 명 → 부전승끼리 맞붙는 칸이 생기지 않음 */
          var byeMatch = mi < byes;
          if (pi < shuffled.length) slots[mi * 2] = shuffled[pi++];
          if (!byeMatch && pi < shuffled.length) slots[mi * 2 + 1] = shuffled[pi++];
        }

        rounds = [];
        var first = [];
        for (var i = 0; i < size; i += 2) {
          first.push({ a: slots[i], b: slots[i + 1], winner: null, bye: !slots[i] || !slots[i + 1] });
        }
        rounds.push(first);
        var n = first.length;
        while (n > 1) {
          n = n / 2;
          var r = [];
          for (var j = 0; j < n; j++) r.push({ a: null, b: null, winner: null, bye: false });
          rounds.push(r);
        }
        champion = null;
        renderBracket();
        return true;
      }

      function playerName(p) { return p ? p.name : '부전승'; }

      function renderBracket() {
        out.innerHTML = '<div class="bracket">' + rounds.map(function (r, ri) {
          return '<div class="bracket-round"><div class="rname">' + roundName(r.length) + '</div>' +
            r.map(function (m, mi) {
              var aCls = m.winner ? (m.winner === m.a ? ' win' : (m.a ? ' lose' : ' bye')) : '';
              var bCls = m.winner ? (m.winner === m.b ? ' win' : (m.b ? ' lose' : ' bye')) : '';
              return '<div class="match" data-r="' + ri + '" data-m="' + mi + '">' +
                '<div class="slot' + aCls + '">' + TG.esc(playerName(m.a)) + (m.winner === m.a && m.a ? ' ✓' : '') + '</div>' +
                '<div class="slot' + bCls + '">' + TG.esc(playerName(m.b)) + (m.winner === m.b && m.b ? ' ✓' : '') + '</div>' +
              '</div>';
            }).join('') + '</div>';
        }).join('') + '</div>' +
        (champion ? '<div class="champ"><span class="crown">👑</span><b>' + TG.esc(champion.name) + '</b><span>떡잎방범대 토너먼트 우승!</span></div>' : '');
      }

      function highlight(ri, mi) {
        var el = out.querySelector('.match[data-r="' + ri + '"][data-m="' + mi + '"]');
        var all = out.querySelectorAll('.match.live');
        for (var i = 0; i < all.length; i++) all[i].classList.remove('live');
        if (el) el.classList.add('live');
      }

      function simulate() {
        if (running) return;
        if (!buildBracket()) return;
        running = true;
        goBtn.disabled = true;
        againBtn.hidden = true;
        var total = 0;
        rounds.forEach(function (r) { total += r.length; });
        var played = 0;

        function stepRound(ri) {
          if (ri >= rounds.length) return Promise.resolve();
          var r = rounds[ri];
          var seq = Promise.resolve();
          r.forEach(function (m, mi) {
            seq = seq.then(function () {
              if (m.winner) return;
              highlight(ri, mi);
              return sleep(ri === 0 ? 380 : 460).then(function () {
                if (m.a && m.b) {
                  m.winner = Math.random() < 0.5 ? m.a : m.b;
                  TG.sfx.tick();
                } else {
                  m.winner = m.a || m.b;
                }
                if (m.winner) {
                  var next = rounds[ri + 1];
                  if (next) {
                    var nm = next[Math.floor(mi / 2)];
                    if (mi % 2 === 0) nm.a = m.winner; else nm.b = m.winner;
                  } else {
                    champion = m.winner;
                  }
                }
                played++;
                renderBracket();
              });
            });
          });
          return seq.then(function () {
            /* 다음 라운드에 부전승 자동 처리 */
            if (rounds[ri + 1]) {
              rounds[ri + 1].forEach(function (nm) {
                if (!nm.a && !nm.b) return;
                if (nm.a && nm.b) return;
                if (nm.a || nm.b) {
                  /* 상대가 아직 안 정해졌을 수 있으니 이번 라운드가 끝난 뒤 확정 */
                }
              });
            }
            return stepRound(ri + 1);
          });
        }

        stepRound(0).then(function () {
          running = false;
          goBtn.disabled = false;
          againBtn.hidden = false;
          renderBracket();
          TG.sfx.win();
          if (!champion) { TG.toast('대진표를 만들지 못했어요', 'bad'); return; }
          var lines = ['👥 참가자 ' + TG.picker.getSelected().length + '명 · 1:1 토너먼트'];
          lines.push('');
          rounds.forEach(function (r, i) {
            lines.push('[' + roundName(r.length) + ']');
            r.forEach(function (m) {
              if (!m.a && !m.b) return;
              lines.push('  ' + playerName(m.a) + ' vs ' + playerName(m.b) + ' → ' + (m.winner ? m.winner.name : '?') + ' 승');
            });
          });
          lines.push('');
          lines.push('👑 우승: ' + champion.name);
          ctx.result('⚔️ 1:1 토너먼트', lines);
        }).catch(function (e) {
          console.warn(e);
          running = false;
          goBtn.disabled = false;
        });
      }

      modeEl.addEventListener('click', function (e) {
        var b = e.target.closest('button[data-mode]');
        if (b) setMode(b.getAttribute('data-mode'));
      });
      goBtn.addEventListener('click', function () {
        if (mode === 'teams') makeTeams();
        else simulate();
      });
      againBtn.addEventListener('click', function () {
        if (mode === 'teams') makeTeams();
        else simulate();
      });

      setMode('teams');
      ctx.onPicker(function () {
        if (running) return;
        out.innerHTML = '';
        champion = null;
        againBtn.hidden = true;
      });

      return function cleanup() { running = false; };
    }
  });
})();
