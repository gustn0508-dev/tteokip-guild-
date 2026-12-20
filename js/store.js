/* ═══════════════════════════════════════════
   store.js — Supabase 실시간 명단/기록 저장소
   ─ maple_guild_event id=200 (명단) / id=201 (기록)
   ═══════════════════════════════════════════ */
(function () {
  var TG = window.TG;

  var LS = {
    members: 'tg_roster_cache_v1',
    history: 'tg_history_cache_v1',
    myUid: 'tg_my_uid_v1',
    owned: 'tg_owned_v1',
    sel: 'tg_sel_v1',
    subs: 'tg_include_subs_v1',
    adminPin: 'tg_admin_pin_v1'   // 이 기기에 설정한 관리자 PIN 해시
  };
  TG.LS = LS;

  function readLS(key, dflt) {
    try {
      var raw = localStorage.getItem(key);
      if (raw == null) return dflt;
      var v = JSON.parse(raw);
      return v == null ? dflt : v;
    } catch (_) { return dflt; }
  }
  function writeLS(key, val) {
    try { localStorage.setItem(key, JSON.stringify(val)); } catch (_) {}
  }

  var store = {
    sb: null,
    mode: 'local',        // 'cloud' | 'local'
    net: 'connecting',    // 'online' | 'offline' | 'local'
    online: 0,            // 지금 접속 중인 사람 수 (0 = 아직 모름)
    onlineList: [],       // 지금 접속 중인 사람 [{ key, name, uid, isMe }]
    members: [],
    history: [],
    _rListeners: [],
    _hListeners: [],
    _nListeners: [],
    _channel: null,
    _dbChannel: null,
    _onlineChannel: null,
    _onlineSubscribed: false,
    _onlineTrackedSig: '',
    _onlineAt: '',
    _sessionKey: '',
    _lastFetchOk: false,
    _lastSaveAt: 0,

    /* ── 초기화 ── */
    init: function () {
      try {
        if (window.supabase && window.supabase.createClient) {
          this.sb = window.supabase.createClient(TG.SB_URL, TG.SB_KEY);
          this.mode = 'cloud';
        }
      } catch (e) {
        console.warn('supabase init failed', e);
      }
      this.members = readLS(LS.members, []) || [];
      this.history = readLS(LS.history, []) || [];
      if (!Array.isArray(this.members)) this.members = [];
      if (!Array.isArray(this.history)) this.history = [];
      this._emitRoster();
      this._emitHistory();
      this._setNet(this.mode === 'cloud' ? 'connecting' : 'local');
      this.refreshRoster();
      this.refreshHistory();
      this._connect();
      this._connectPresence();
      this._startPoll();
      /* 배지 클릭 → 실시간 접속자 팝업 */
      this._bindOnlinePop();
      return this;
    },

    /* ── 상태 배지 (실시간 · N명) ── */
    _paintNet: function () {
      var el = document.getElementById('netBadge');
      if (!el) return;
      var s = this.net;
      var list = Array.isArray(this.onlineList) ? this.onlineList : [];
      if (s === 'online') {
        if (this.online > 0) {
          el.textContent = '● 실시간 · ' + this.online + '명';
          var names = list.map(function (p) {
            return String((p && p.name) || '익명') + (p && p.isMe ? ' (나)' : '');
          });
          el.title = '지금 떡잎.GG에 접속 중인 사람 ' + this.online + '명' +
            (names.length ? ' — ' + names.join(', ') : '');
        } else {
          el.textContent = '● 실시간 연결';
          el.title = '실시간 연결 상태';
        }
        el.className = 'net-badge on';
      } else if (s === 'connecting') {
        el.textContent = '○ 연결 중…'; el.className = 'net-badge off'; el.title = '실시간 연결 상태';
      } else if (s === 'local') {
        el.textContent = '⚠ 로컬 모드'; el.className = 'net-badge err'; el.title = '실시간 연결 상태';
      } else {
        el.textContent = '⚠ 오프라인'; el.className = 'net-badge off'; el.title = '실시간 연결 상태';
      }
      this._paintOnlinePop();
    },

    /* ── 접속자 팝업 바인딩 (배지 클릭 · 키보드 · 닫기) ── */
    _bindOnlinePop: function () {
      if (this._onlinePopBound) return;
      var self = this;
      var nb = document.getElementById('netBadge');
      var pop = document.getElementById('onlinePop');
      if (!nb || !pop) return;
      this._onlinePopBound = true;
      nb.addEventListener('click', function () { self._toggleOnlinePop(); });
      /* <button>이 아닌 요소여도 Enter/Space로 열고 닫히게 (버튼은 기본 동작으로 click 발생) */
      nb.addEventListener('keydown', function (e) {
        if (nb.tagName === 'BUTTON') return;
        if (e.key === 'Enter' || e.key === ' ' || e.key === 'Spacebar') {
          e.preventDefault();
          self._toggleOnlinePop();
        }
      });
      pop.addEventListener('click', function (e) {
        var t = e.target && e.target.closest ? e.target.closest('[data-onlineclose]') : null;
        if (t) self._closeOnlinePop();
      });
      document.addEventListener('keydown', function (e) {
        if ((e.key === 'Escape' || e.key === 'Esc') && !pop.hidden) self._closeOnlinePop();
      });
    },

    _toggleOnlinePop: function () {
      var pop = document.getElementById('onlinePop');
      if (!pop) return;
      if (pop.hidden) this._openOnlinePop(); else this._closeOnlinePop();
    },

    _openOnlinePop: function () {
      var pop = document.getElementById('onlinePop');
      if (!pop) return;
      pop.hidden = false;
      var nb = document.getElementById('netBadge');
      if (nb) nb.setAttribute('aria-expanded', 'true');
      this._paintOnlinePop();
      try {
        var x = pop.querySelector('.online-pop-x');
        if (x && x.focus) x.focus({ preventScroll: true });
      } catch (_) {}
    },

    _closeOnlinePop: function () {
      var pop = document.getElementById('onlinePop');
      if (!pop || pop.hidden) return;
      var hadFocus = false;
      try { hadFocus = !!(document.activeElement && pop.contains(document.activeElement)); } catch (_) {}
      pop.hidden = true;
      var nb = document.getElementById('netBadge');
      if (nb) {
        nb.setAttribute('aria-expanded', 'false');
        if (hadFocus) { try { nb.focus({ preventScroll: true }); } catch (_) {} }
      }
    },

    /* ── 접속자 팝업 내용 (열린 채로 presence가 바뀌면 즉시 갱신 · textContent만 사용 — XSS 방지) ── */
    _paintOnlinePop: function () {
      var pop = document.getElementById('onlinePop');
      var title = document.getElementById('onlinePopTitle');
      var box = document.getElementById('onlinePopList');
      if (!pop || !title || !box) return;
      var list = Array.isArray(this.onlineList) ? this.onlineList : [];
      var online = this.net === 'online';
      if (online) title.textContent = '🟢 지금 접속 중 · ' + list.length + '명';
      else if (this.net === 'connecting') title.textContent = '🟡 연결 중…';
      else if (this.net === 'local') title.textContent = '⚠ 로컬 모드';
      else title.textContent = '⚠ 오프라인';
      while (box.firstChild) box.removeChild(box.firstChild);
      if (!online || list.length === 0) {
        var empty = document.createElement('p');
        empty.className = 'online-pop-empty';
        empty.textContent = online ? '지금 확인되는 접속자가 없어요' : '실시간 연결 후 확인할 수 있어요';
        box.appendChild(empty);
        return;
      }
      var anonCount = 0;
      list.forEach(function (p) {
        var name = String(p && p.name != null ? p.name : '').trim().slice(0, 24) || '익명';
        if (name === '익명') { anonCount++; return; }
        var chip = document.createElement('span');
        chip.className = 'online-chip' + (p && p.isMe ? ' me' : '');
        chip.textContent = name + (p && p.isMe ? ' (나)' : '');
        chip.title = name + (p && p.isMe ? ' · 나' : '');
        box.appendChild(chip);
      });
      if (anonCount > 0) {
        var ac = document.createElement('span');
        ac.className = 'online-chip anon';
        ac.textContent = anonCount > 1 ? '익명 ×' + anonCount : '익명';
        ac.title = '닉네임을 아직 알리지 않은 접속자 ' + anonCount + '명';
        box.appendChild(ac);
      }
    },

    /* 접속자 목록 반영 (외부 테스트/디버그용으로도 열어 둠) */
    _setOnlineList: function (list) {
      this.onlineList = Array.isArray(list) ? list.slice() : [];
      this.online = this.onlineList.length;
      this._paintNet();
    },

    _setNet: function (s) {
      var changed = this.net !== s;
      this.net = s;
      this._paintNet();
      if (!changed) return;
      this._nListeners.forEach(function (fn) { try { fn(s); } catch (_) {} });
    },

    /* 접속자 수 반영 (0 = 모름 → 기존 '실시간 연결' 표시 유지) */
    _setOnline: function (n) {
      var c = Math.max(0, Number(n) || 0);
      if (this.online === c) return;
      this.online = c;
      if (this.net === 'online') this._paintNet();
    },

    onNet: function (fn) { this._nListeners.push(fn); },
    onRoster: function (fn) { this._rListeners.push(fn); },
    onHistory: function (fn) { this._hListeners.push(fn); },
    _emitRoster: function () {
      var m = this.members;
      this._rListeners.forEach(function (fn) { try { fn(m); } catch (_) {} });
      this._trackPresence();
    },
    _emitHistory: function () { var h = this.history; this._hListeners.forEach(function (fn) { try { fn(h); } catch (_) {} }); },

    /* ── 읽기 ── */
    _fetchState: function (id) {
      var self = this;
      if (!this.sb) return Promise.reject(new Error('no supabase'));
      return this.sb.from('maple_guild_event').select('state').eq('id', id).maybeSingle()
        .then(function (res) {
          if (res.error) throw res.error;
          self._lastFetchOk = true;
          self._setNet('online');
          return res.data && res.data.state ? res.data.state : null;
        });
    },

    refreshRoster: function () {
      var self = this;
      if (!this.sb) { this._setNet('local'); return Promise.resolve(this.members); }
      return this._fetchState(TG.ROSTER_ID).then(function (st) {
        var list = st && Array.isArray(st.members) ? st.members : [];
        list = self._clean(list);
        self.members = list;
        writeLS(LS.members, list);
        self._emitRoster();
        return list;
      }).catch(function (e) {
        console.warn('roster fetch failed', e && (e.message || e));
        self._lastFetchOk = false;
        self._setNet('offline');
        return self.members;
      });
    },

    refreshHistory: function () {
      var self = this;
      if (!this.sb) return Promise.resolve(this.history);
      return this._fetchState(TG.HISTORY_ID).then(function (st) {
        var items = st && Array.isArray(st.items) ? st.items : [];
        self.history = items.slice(0, 200);
        writeLS(LS.history, self.history);
        self._emitHistory();
        return self.history;
      }).catch(function (e) {
        console.warn('history fetch failed', e && (e.message || e));
        return self.history;
      });
    },

    /* 형식이 깨진 항목 방어 */
    _clean: function (list) {
      return (list || []).filter(function (m) { return m && m.uid && m.mainName; }).map(function (m) {
        return {
          uid: String(m.uid),
          mainName: String(m.mainName).slice(0, 24),
          mainJob: m.mainJob || 'etc',
          subs: Array.isArray(m.subs) ? m.subs.filter(function (s) { return s && s.name; }).slice(0, 60).map(function (s) {
            return { name: String(s.name).slice(0, 24), job: s.job || 'etc' };
          }) : [],
          role: m.role === 'master' || m.role === 'submaster' || m.role === 'officer' ? m.role : 'member',
          pinHash: typeof m.pinHash === 'string' ? m.pinHash : '',
          ts: Number(m.ts) || 0,
          upd: Number(m.upd) || Number(m.ts) || 0
        };
      });
    },

    /* ── 쓰기: 명단 ── */
    _writeRoster: function (list) {
      var self = this;
      this.members = list;
      writeLS(LS.members, list);
      this._emitRoster();
      if (!this.sb) { this._setNet('local'); return Promise.resolve(list); }
      return this.sb.from('maple_guild_event').upsert({
        id: TG.ROSTER_ID,
        state: { members: list, updatedAt: new Date().toISOString() },
        updated_at: new Date().toISOString()
      }).then(function (res) {
        if (res.error) throw res.error;
        self._setNet('online');
        self._broadcast('roster', { n: list.length });
        return list;
      });
    },

    saveMember: function (member) {
      var self = this;
      var baseP;
      if (this.sb) {
        baseP = this._fetchState(TG.ROSTER_ID).then(function (st) {
          return st && Array.isArray(st.members) ? self._clean(st.members) : self.members.slice();
        }).catch(function () { return self.members.slice(); });
      } else {
        baseP = Promise.resolve(this.members.slice());
      }
      return baseP.then(function (base) {
        var list = base.slice();
        var idx = -1;
        for (var i = 0; i < list.length; i++) if (list[i].uid === member.uid) { idx = i; break; }
        if (idx >= 0) list[idx] = member; else list.push(member);
        return self._writeRoster(list).then(function () { return list; });
      });
    },

    removeMember: function (uid) {
      var self = this;
      var baseP;
      if (this.sb) {
        baseP = this._fetchState(TG.ROSTER_ID).then(function (st) {
          return st && Array.isArray(st.members) ? self._clean(st.members) : self.members.slice();
        }).catch(function () { return self.members.slice(); });
      } else {
        baseP = Promise.resolve(this.members.slice());
      }
      return baseP.then(function (base) {
        var list = base.filter(function (m) { return m.uid !== uid; });
        return self._writeRoster(list).then(function () { return list; });
      });
    },

    findMember: function (uid) {
      for (var i = 0; i < this.members.length; i++) if (this.members[i].uid === uid) return this.members[i];
      return null;
    },

    /* ── 쓰기: 기록 ── */
    addHistory: function (entry) {
      var self = this;
      var baseP;
      if (this.sb) {
        baseP = this._fetchState(TG.HISTORY_ID).then(function (st) {
          return st && Array.isArray(st.items) ? st.items.slice() : self.history.slice();
        }).catch(function () { return self.history.slice(); });
      } else {
        baseP = Promise.resolve(this.history.slice());
      }
      return baseP.then(function (base) {
        base.unshift(entry);
        var list = base.slice(0, 150);
        self.history = list;
        writeLS(LS.history, list);
        self._emitHistory();
        if (!self.sb) return list;
        return self.sb.from('maple_guild_event').upsert({
          id: TG.HISTORY_ID,
          state: { items: list, updatedAt: new Date().toISOString() },
          updated_at: new Date().toISOString()
        }).then(function (res) {
          if (res.error) throw res.error;
          self._broadcast('history', {});
          return list;
        });
      });
    },

    removeHistory: function (id) {
      var self = this;
      var list = this.history.filter(function (h) { return h.id !== id; });
      this.history = list;
      writeLS(LS.history, list);
      this._emitHistory();
      if (!this.sb) return Promise.resolve(list);
      return this.sb.from('maple_guild_event').upsert({
        id: TG.HISTORY_ID, state: { items: list }, updated_at: new Date().toISOString()
      }).then(function (res) {
        if (res.error) throw res.error;
        self._broadcast('history', {});
        return list;
      });
    },

    clearHistory: function () {
      var self = this;
      this.history = [];
      writeLS(LS.history, []);
      this._emitHistory();
      if (!this.sb) return Promise.resolve([]);
      return this.sb.from('maple_guild_event').upsert({
        id: TG.HISTORY_ID, state: { items: [] }, updated_at: new Date().toISOString()
      }).then(function (res) {
        if (res.error) throw res.error;
        self._broadcast('history', {});
        return [];
      });
    },

    /* ── 실시간 ── */
    _broadcast: function (event, payload) {
      if (!this._channel) return;
      try { this._channel.send({ type: 'broadcast', event: event, payload: payload || {} }); } catch (_) {}
    },

    _connect: function () {
      if (!this.sb) return;
      var self = this;
      try {
        this._channel = this.sb.channel('tteokip-guild-v1', { config: { broadcast: { self: false } } });
        this._channel
          .on('broadcast', { event: 'roster' }, function () { self.refreshRoster(); })
          .on('broadcast', { event: 'history' }, function () { self.refreshHistory(); })
          .subscribe(function (status) {
            if (status === 'SUBSCRIBED' && self._lastFetchOk) self._setNet('online');
          });
      } catch (e) {
        console.warn('broadcast channel failed', e);
      }
      /* postgres_changes도 시도 (프로젝트에서 켜져 있으면 다른 기기 변경도 즉시 반영) */
      try {
        this._dbChannel = this.sb.channel('tteokip-guild-db-v1')
          .on('postgres_changes', { event: '*', schema: 'public', table: 'maple_guild_event' }, function (payload) {
            var row = payload && (payload.new || payload.old);
            if (!row) return;
            if (Number(row.id) === TG.ROSTER_ID) self.refreshRoster();
            else if (Number(row.id) === TG.HISTORY_ID) self.refreshHistory();
          });
        this._dbChannel.subscribe();
      } catch (e) {
        console.warn('postgres_changes channel failed', e);
      }
    },

    /* ── 동접자 수 (Realtime Presence) ── */
    sessionKey: function () {
      if (this._sessionKey) return this._sessionKey;
      var k = '';
      try { k = sessionStorage.getItem('tg_session_key') || ''; } catch (_) {}
      if (!k) {
        k = TG.uid('s');
        try { sessionStorage.setItem('tg_session_key', k); } catch (_) {}
      }
      this._sessionKey = k;
      return k;
    },

    _connectPresence: function () {
      if (!this.sb) return;
      var self = this;
      try {
        this._onlineChannel = this.sb.channel('tteokip-guild-online', {
          config: { presence: { key: this.sessionKey() } }
        });
        this._onlineChannel
          .on('presence', { event: 'sync' }, function () {
            var st = {};
            try { st = self._onlineChannel.presenceState() || {}; } catch (_) { st = {}; }
            var list = [];
            Object.keys(st || {}).forEach(function (key) {
              var arr = st[key];
              if (!arr || !arr.length) return;
              var meta = arr[arr.length - 1] || {};
              var raw = meta.name == null ? '' : String(meta.name).trim();
              var name = raw.slice(0, 24) || '익명';
              list.push({
                key: key,
                name: name,
                uid: meta.uid == null ? '' : String(meta.uid),
                isMe: key === self.sessionKey()
              });
            });
            list.sort(function (a, b) {
              if (a.isMe !== b.isMe) return a.isMe ? -1 : 1;
              var aa = a.name === '익명', bb = b.name === '익명';
              if (aa !== bb) return aa ? 1 : -1;
              if (aa && bb) return 0;
              return a.name.localeCompare(b.name, 'ko');
            });
            self._setOnlineList(list);
            if (list.length > 0 && self.net === 'connecting') self._setNet('online');
          })
          .subscribe(function (status) {
            if (status === 'SUBSCRIBED') {
              self._onlineSubscribed = true;
              self._trackPresence(true);
            } else if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT' || status === 'CLOSED') {
              self._onlineSubscribed = false;
              self._onlineTrackedSig = '';
              self._onlineAt = '';
              self._setOnlineList([]);
              self._setOnline(0);
            }
          });
      } catch (e) {
        console.warn('presence channel failed', e);
      }
    },

    _startPoll: function () {
      var self = this;
      setInterval(function () {
        if (document.hidden) return;
        if (self.mode !== 'cloud') return;
        self.refreshRoster();
      }, 30000);
    },

    /* ── 접속자 닉네임 (Presence) ── */
    myDisplayName: function () {
      var uid = this.myUid();
      var m = uid ? this.findMember(uid) : null;
      if (m && m.mainName) return String(m.mainName).trim().slice(0, 24);
      for (var i = 0; i < this.members.length; i++) {
        var mm = this.members[i];
        if (mm && mm.mainName && this.ownHas(mm.uid)) return String(mm.mainName).trim().slice(0, 24);
      }
      var raw = '';
      try { raw = localStorage.getItem('tg_oddeven_me_v1') || ''; } catch (_) { raw = ''; }
      if (raw) {
        var s = raw;
        try {
          var j = JSON.parse(raw);
          if (typeof j === 'string') s = j;
        } catch (_) {}
        s = String(s == null ? '' : s).trim().slice(0, 24);
        if (s) return s;
      }
      return '';
    },

    _trackPresence: function (force) {
      if (!this._onlineChannel || !this._onlineSubscribed) return;
      var name = this.myDisplayName();
      var uid = this.myUid() || '';
      var sig = name + '|' + uid;
      if (!force && sig === this._onlineTrackedSig) return;
      if (!this._onlineAt) this._onlineAt = new Date().toISOString();
      this._onlineTrackedSig = sig;
      try {
        var p = this._onlineChannel.track({ online_at: this._onlineAt, name: name || '익명', uid: uid });
        if (p && typeof p.catch === 'function') p.catch(function () {});
      } catch (_) {}
    },

    /* ── 내 정보 ── */
    myUid: function () { return readLS(LS.myUid, ''); },
    setMyUid: function (uid) { writeLS(LS.myUid, uid || ''); this._trackPresence(); },
    owned: function () { var o = readLS(LS.owned, []); return Array.isArray(o) ? o : []; },
    ownAdd: function (uid) {
      var o = this.owned();
      if (o.indexOf(uid) < 0) { o.push(uid); writeLS(LS.owned, o); }
      this._trackPresence();
    },
    ownHas: function (uid) { return this.owned().indexOf(uid) >= 0; },
    ownRemove: function (uid) {
      var o = this.owned().filter(function (x) { return x !== uid; });
      writeLS(LS.owned, o);
      if (this.myUid() === uid) this.setMyUid('');
    },

    /* ══════════ 권한 ══════════
       수정 = 등록한 본인(이 기기) 또는 본인이 건 PIN
       삭제 = 길드 관리자(야동)만 */
    isMine: function (m) {
      return !!m && (this.ownHas(m.uid) || this.myUid() === m.uid);
    },
    canEdit: function (m) {
      if (!m) return false;
      if (this.isMine(m)) return true;
      return !!m.pinHash;
    },
    /* 관리자 인증 세션 (탭을 닫으면 사라짐) */
    adminSession: function () {
      try { return sessionStorage.getItem('tg_admin_v1') === '1'; } catch (_) { return false; }
    },
    setAdminSession: function (on) {
      try {
        if (on) sessionStorage.setItem('tg_admin_v1', '1');
        else sessionStorage.removeItem('tg_admin_v1');
      } catch (_) {}
    },
    /* 이 기기에서 정한 관리자 PIN (해시) */
    adminPinHash: function () { return String(readLS(LS.adminPin, '') || ''); },
    setAdminPinHash: function (h) { writeLS(LS.adminPin, String(h || '')); },
    /* 이 기기가 '야동' 본캐 항목을 등록/소유하고 있는지 */
    ownsAdminMain: function () {
      var self = this;
      return this.members.some(function (m) {
        return !!m && m.mainName === TG.ADMIN_MAIN_NAME && self.ownHas(m.uid);
      });
    },
    isAdmin: function () {
      if (this.adminSession()) return true;
      return this.ownsAdminMain();
    }
  };

  TG.store = store;
})();
