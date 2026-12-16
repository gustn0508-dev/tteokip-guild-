/* ═══════════════════════════════════════════
   history.js — 📜 이벤트 기록
   ═══════════════════════════════════════════ */
(function () {
  var TG = window.TG;
  var store = TG.store;
  var els = {};

  function render() {
    var list = store.history || [];
    els.count.textContent = list.length + '건';
    if (!list.length) {
      els.list.innerHTML = '<div class="empty"><span class="big">📜</span>아직 기록이 없어요.<br>' +
        '🎮 미니게임 탭에서 게임을 한 번 돌리면 결과가 여기에 쌓입니다.</div>';
      return;
    }
    els.list.innerHTML = list.map(function (h) {
      return '<div class="hist-card" data-id="' + TG.esc(h.id) + '">' +
        '<div class="hist-head">' +
          '<span class="hist-title">' + TG.esc(h.title || '이벤트') + '</span>' +
          '<span class="hist-time">' + TG.fmtTime(h.ts) + ' · ' + TG.fmtAgo(h.ts) + '</span>' +
        '</div>' +
        '<pre class="hist-body">' + TG.esc(h.text || '') + '</pre>' +
        '<div class="hist-actions">' +
          '<button class="btn small" data-act="copy">📋 복사</button>' +
          '<button class="btn small danger" data-act="del">🗑 삭제</button>' +
        '</div>' +
      '</div>';
    }).join('');
  }

  function init() {
    els.list = document.getElementById('historyList');
    els.count = document.getElementById('historyCount');
    els.clearBtn = document.getElementById('clearHistoryBtn');

    els.list.addEventListener('click', function (e) {
      var btn = e.target.closest('button[data-act]');
      if (!btn) return;
      var card = btn.closest('.hist-card');
      var id = card.getAttribute('data-id');
      var item = (store.history || []).filter(function (h) { return h.id === id; })[0];
      if (btn.getAttribute('data-act') === 'copy') {
        if (!item) return;
        TG.copyText(item.text || '').then(function (ok) {
          TG.toast(ok ? '결과를 복사했어요' : '복사 실패', ok ? 'good' : 'bad');
        });
      } else {
        TG.modal({ title: '🗑 기록 삭제', message: '이 기록을 지울까요? 길드원 모두의 기록에서 사라져요.', okText: '삭제', danger: true })
          .then(function (r) {
            if (!r.ok) return;
            store.removeHistory(id).then(function () { TG.toast('기록을 삭제했어요'); })
              .catch(function (e) { console.warn(e); TG.toast('삭제 실패 — 연결을 확인해 주세요', 'bad'); });
          });
      }
    });

    els.clearBtn.addEventListener('click', function () {
      if (!(store.history || []).length) { TG.toast('지울 기록이 없어요', 'bad'); return; }
      TG.modal({
        title: '🧹 전체 비우기',
        message: '이벤트 기록 ' + store.history.length + '건을 모두 지울까요?\n길드원 모두의 기록에서 사라지고 되돌릴 수 없어요.',
        okText: '전체 삭제', danger: true
      }).then(function (r) {
        if (!r.ok) return;
        store.clearHistory().then(function () { TG.toast('기록을 모두 비웠어요'); })
          .catch(function (e) { console.warn(e); TG.toast('실패 — 연결을 확인해 주세요', 'bad'); });
      });
    });

    store.onHistory(render);
    render();
  }

  TG.historyTab = { init: init, render: render };
})();
