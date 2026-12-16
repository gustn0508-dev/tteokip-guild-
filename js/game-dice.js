/* ═══════════════════════════════════════════
   game-dice.js — 🎲 주사위 대결
   ═══════════════════════════════════════════ */
(function () {
  var TG = window.TG;

  var PIPS = {
    1: [4], 2: [0, 8], 3: [0, 4, 8], 4: [0, 2, 6, 8], 5: [0, 2, 4, 6, 8], 6: [0, 2, 3, 5, 6, 8]
  };

  function dieHtml(value) {
    var on = PIPS[value] || [];
    var cells = '';
    for (var i = 0; i < 9; i++) cells += '<i class="' + (on.indexOf(i) >= 0 ? 'on' : '') + '"></i>';
    return '<div class="die">' + cells + '</div>';
  }
  function setDie(el, value) {
    var on = PIPS[value] || [];
    var html = '';
    for (var i = 0; i < 9; i++) html += '<i class="' + (on.indexOf(i) >= 0 ? 'on' : '') + '"></i>';
    el.innerHTML = html;
  }

  TG.registerGame({
    id: 'dice',
    emoji: '🎲',
    name: '주사위 대결',
    short: '주사위 합계 순위',
    desc: '참가자마다 주사위를 굴려 합계가 높은 사람이 이겨요. 주사위 개수를 1~3개로 바꿀 수 있습니다.',
    mount: function (body, ctx) {
      body.innerHTML =
        '<div class="ctrl-row">' +
          '<label class="chk">주사위 ' +
            '<select id="diceCount" style="width:auto;padding:6px 26px 6px 10px;font-size:12.5px">' +
              '<option>1</option><option selected>2</option><option>3</option>' +
            '</select> 개</label>' +
          '<button class="btn primary" id="diceBtn">🎲 굴리기</button>' +
          '<span class="hint">합계 높은 순 → 순위</span>' +
        '</div>' +
        '<div class="dice-grid" id="diceGrid"></div>';

      var grid = body.querySelector('#diceGrid');
      var btn = body.querySelector('#diceBtn');
      var countSel = body.querySelector('#diceCount');
      var cards = [];
      var rolling = false;

      function buildCards() {
        var parts = TG.picker.getSelected();
        if (parts.length > 40) parts = parts.slice(0, 40);
        cards = [];
        grid.innerHTML = parts.map(function (p, i) {
          return '<div class="dice-card" data-i="' + i + '">' +
            '<div class="dn" style="color:' + ['#f6c453', '#a78bfa', '#34d399', '#60a5fa', '#f472b6', '#fb7185'][i % 6] + '">' + TG.esc(p.name) + '</div>' +
            '<div class="dice-row"></div>' +
            '<div class="dtotal">–</div>' +
            '<div class="drank"></div>' +
          '</div>';
        }).join('') || '<div class="empty" style="grid-column:1/-1"><span class="big">🎲</span>참가자를 골라 주세요</div>';

        var nodes = grid.querySelectorAll('.dice-card');
        for (var i = 0; i < nodes.length; i++) {
          cards.push({ el: nodes[i], p: parts[i], diceRow: nodes[i].querySelector('.dice-row'), totalEl: nodes[i].querySelector('.dtotal'), rankEl: nodes[i].querySelector('.drank') });
          cards[i].diceRow.innerHTML = new Array(TG.clamp(parseInt(countSel.value, 10) || 2, 1, 3) + 1).join('<div class="die"></div>');
        }
      }

      function roll() {
        if (rolling) return;
        var parts = TG.picker.getSelected();
        if (parts.length < 2) { TG.toast('참가자를 2명 이상 골라 주세요', 'bad'); return; }
        buildCards();
        if (!cards.length) return;
        rolling = true;
        btn.disabled = true;
        btn.textContent = '🎲 굴리는 중…';
        cards.forEach(function (c) { c.totalEl.textContent = '–'; c.rankEl.textContent = ''; c.el.classList.remove('win', 'lose'); });

        var diceN = TG.clamp(parseInt(countSel.value, 10) || 2, 1, 3);
        var t0 = performance.now();
        var dur = 1400;
        var timer = setInterval(function () {
          cards.forEach(function (c) {
            var dice = c.diceRow.querySelectorAll('.die');
            for (var i = 0; i < dice.length; i++) {
              dice[i].classList.add('rolling');
              setDie(dice[i], 1 + TG.randInt(6));
            }
          });
          TG.sfx.tick();
        }, 80);

        setTimeout(function () {
          clearInterval(timer);
          var results = cards.map(function (c) {
            var dice = c.diceRow.querySelectorAll('.die');
            var vals = [], sum = 0;
            for (var i = 0; i < dice.length; i++) {
              var v = 1 + TG.randInt(6);
              vals.push(v);
              sum += v;
              dice[i].classList.remove('rolling');
              setDie(dice[i], v);
            }
            c.vals = vals;
            c.sum = sum;
            c.totalEl.innerHTML = sum + '<small>/ ' + (diceN * 6) + '</small>';
            return c;
          });

          var sorted = results.slice().sort(function (a, b) { return b.sum - a.sum; });
          var rank = 0, prevSum = null;
          sorted.forEach(function (c, i) {
            if (c.sum !== prevSum) { rank = i + 1; prevSum = c.sum; }
            c.rank = rank;
            var tied = sorted.filter(function (x) { return x.sum === c.sum; }).length > 1;
            c.rankEl.textContent = (rank === 1 ? '🥇 ' : rank === 2 ? '🥈 ' : rank === 3 ? '🥉 ' : '') +
              rank + '위' + (tied ? ' (공동)' : '');
          });
          sorted[0].el.classList.add('win');
          if (results.length > 2) sorted[sorted.length - 1].el.classList.add('lose');

          rolling = false;
          btn.disabled = false;
          btn.textContent = '🎲 다시 굴리기';
          TG.sfx.win();

          var lines = ['👥 참가자 ' + results.length + '명 · 주사위 ' + diceN + '개'];
          lines.push('');
          sorted.forEach(function (c) {
            lines.push(c.rank + '위' + (c.rank === 1 ? ' 🥇' : '') + ' ' + c.p.name + ' — ' + c.vals.join('+') + ' = ' + c.sum);
          });
          lines.push('');
          lines.push('🏆 우승: ' + sorted[0].p.name + ' (' + sorted[0].sum + ')');
          ctx.result('🎲 주사위 대결', lines);
        }, dur + 120);
      }

      btn.addEventListener('click', roll);
      countSel.addEventListener('change', function () { if (!rolling) buildCards(); });
      ctx.onPicker(function () { if (!rolling) buildCards(); });
      buildCards();

      return function cleanup() { rolling = false; };
    }
  });
})();
