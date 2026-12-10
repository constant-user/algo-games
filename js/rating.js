(function () {
  'use strict';

  var cfg = window.RATING_API || { url: '', key: '' };
  if (cfg.url) cfg.url = String(cfg.url).replace(/\/+$/, '');
  function serverMode() { return !!(cfg.url && cfg.key); }

  var U_KEY = 'algogames.users';
  var S_KEY = 'algogames.session';
  var NICK_RE = /^[A-Za-zА-Яа-яЁё0-9_]{3,16}$/;

  // ---------- хранилище ----------
  function readUsers() {
    try { return JSON.parse(localStorage.getItem(U_KEY)) || {}; }
    catch (e) { return {}; }
  }
  function writeUsers(u) {
    try { localStorage.setItem(U_KEY, JSON.stringify(u)); } catch (e) { /* приватный режим */ }
  }
  // Сессия: {nick, token}. В локальном режиме token отсутствует,
  // старый формат (просто ник) тоже распознаётся.
  function session() {
    try {
      var raw = localStorage.getItem(S_KEY);
      if (!raw) return null;
      var o = null;
      try { o = JSON.parse(raw); } catch (e) { o = null; }
      if (o && typeof o === 'object' && o.nick) return { nick: o.nick, token: o.token || null };
      return { nick: raw, token: null };
    } catch (e) { return null; }
  }
  function setSession(v) {
    try {
      if (!v) { localStorage.removeItem(S_KEY); return; }
      localStorage.setItem(S_KEY, JSON.stringify({ nick: v.nick, token: v.token || null }));
    } catch (e) { /* ignore */ }
  }
  function hashPass(nick, pass) {
    var s = nick.toLowerCase() + '|' + pass;
    var h = 5381;
    for (var i = 0; i < s.length; i++) h = ((h << 5) + h) ^ s.charCodeAt(i);
    return (h >>> 0).toString(36);
  }
  function totalOf(user) {
    var s = 0;
    for (var k in user.scores) s += user.scores[k];
    return s;
  }
  function gamesPlayed(user) {
    var n = 0;
    for (var k in user.scores) if (user.scores[k] > 0) n++;
    return n;
  }
  function sumScores(scores) {
    var s = 0;
    for (var k in scores) s += (+scores[k] || 0);
    return s;
  }
  function currentUser() {
    var s = session();
    if (!s) return null;
    if (serverMode()) return s.token ? s.nick : null;
    return readUsers()[s.nick] ? s.nick : null;
  }

  // ---------- сервер (Supabase REST) ----------
  function apiHeaders() {
    var h = { 'Content-Type': 'application/json', 'apikey': cfg.key };
    // anon-ключ — это JWT (начинается с eyJ), его можно и в Authorization;
    // новый publishable-ключ отправляем только в apikey
    if (/^eyJ/.test(cfg.key)) h['Authorization'] = 'Bearer ' + cfg.key;
    return h;
  }
  function rpc(name, args) {
    return fetch(cfg.url + '/rest/v1/rpc/' + name, {
      method: 'POST',
      headers: apiHeaders(),
      body: JSON.stringify(args || {})
    }).then(function (res) {
      return res.json().catch(function () { return null; }).then(function (data) {
        if (!res.ok) {
          var err = new Error((data && data.message) || ('HTTP ' + res.status));
          err.http = res.status;
          throw err;
        }
        return data;
      });
    });
  }
  function friendlyErr(msg) {
    msg = String(msg || '');
    if (msg === 'nick_taken') return 'Такой ник уже занят — придумай другой.';
    if (msg === 'bad_credentials') return 'Неверный ник или пароль.';
    if (msg === 'bad_nick') return 'Ник: 3–16 символов — буквы, цифры и «_».';
    if (msg === 'bad_pass') return 'Пароль: минимум 4 символа.';
    if (msg === 'auth_required') return 'Сессия истекла — войди ещё раз.';
    if (/fetch|network|load|HTTP 5/i.test(msg)) return 'Сервер недоступен — проверь интернет и попробуй позже.';
    return 'Ошибка: ' + msg;
  }

  // кэш моих очков с сервера: {nick, scores:{game:score}}
  var myCache = null;
  var noteSeq = 0;

  function refreshMe() {
    if (!serverMode()) return;
    var s = session();
    if (!s || !s.token) {
      myCache = null;
      renderHeader();
      renderMyGames();
      return;
    }
    rpc('api_my_scores', { p_token: s.token }).then(function (data) {
      if (!data || !data.nick) return;
      myCache = data;
      renderHeader();
      renderMyGames();
    }).catch(function (err) {
      if (err && err.message === 'auth_required') {
        setSession(null);
        myCache = null;
        renderHeader();
        renderMyGames();
      }
    });
  }

  // ---------- API для игр ----------
  window.GameScore = {
    /**
     * Засчитывает результат игры ОДИН РАЗ — при первом прохождении.
     * Повторные прохождения показывают результат, но не меняют очки
     * и не влияют на таблицу лидеров. В серверном режиме правило
     * выполняется на сервере (повторная запись невозможна).
     * Возвращает HTML-строку для финального сообщения игры.
     */
    note: function (gameId, score) {
      score = Math.max(0, Math.round(score));
      var nick = currentUser();
      if (!nick) {
        return '<button class="btn btn-sm rating-cta" data-open-auth>🔒 Войти, чтобы сохранить ' + score + ' очков</button>';
      }

      // ---- локальный режим ----
      if (!serverMode()) {
        var users = readUsers();
        var user = users[nick];
        if (!user) return '';
        user.scores = user.scores || {};
        var first = user.scores[gameId] || 0;
        if (first > 0) {
          return '<span class="rating-note">🔒 Игра уже пройдена. В зачёт идёт первая попытка: <b>' +
            first + '</b> очков · эта попытка: <b>' + score + '</b> (не засчитана)</span>';
        }
        user.scores[gameId] = score;
        writeUsers(users);
        renderHeader();
        renderRating();
        return '<span class="rating-note">⭐ Сохранено: <b>' + score + '</b> очков · всего <b>' + totalOf(user) + '</b></span>';
      }

      // ---- серверный режим: отправляем результат ----
      var s = session();
      if (!s || !s.token) {
        return '<button class="btn btn-sm rating-cta" data-open-auth>🔒 Войти, чтобы сохранить ' + score + ' очков</button>';
      }
      var noteId = 'score-note-' + (++noteSeq);
      rpc('api_submit', { p_token: s.token, p_game: gameId, p_score: score }).then(function (r) {
        var node = document.getElementById(noteId);
        if (node) {
          node.innerHTML = r && r.saved
            ? '⭐ Сохранено: <b>' + r.score + '</b> очков · всего <b>' + r.total + '</b>'
            : '🔒 Игра уже пройдена. В зачёт идёт первая попытка: <b>' + (r && r.score) +
              '</b> очков · эта попытка: <b>' + score + '</b> (не засчитана)';
        }
        refreshMe();
        renderRating();
      }).catch(function (err) {
        var node = document.getElementById(noteId);
        if (node) node.innerHTML = '⚠ ' + friendlyErr(err && err.message) + ' Результат не сохранён.';
      });
      return '<span class="rating-note" id="' + noteId + '">⏳ Сохраняем результат…</span>';
    }
  };

  // ---------- шапка: кнопка входа / чип игрока ----------
  function renderHeader() {
    var area = document.getElementById('auth-area');
    if (!area) return;
    var nick = currentUser();
    if (nick) {
      var total = null;
      if (serverMode()) {
        if (myCache && myCache.nick === nick) total = sumScores(myCache.scores);
      } else {
        var user = readUsers()[nick];
        total = user ? totalOf(user) : 0;
      }
      area.innerHTML =
        '<span class="user-chip"><span class="uc-nick">' + escapeHtml(nick) + '</span>' +
        (total !== null ? ' <b>' + total + '</b>★' : '') + '</span>' +
        '<button class="btn btn-sm" id="logout-btn">Выйти</button>';
      area.querySelector('#logout-btn').addEventListener('click', function () {
        if (serverMode()) {
          var s = session();
          if (s && s.token) rpc('api_logout', { p_token: s.token }).catch(function () { /* ignore */ });
        }
        setSession(null);
        myCache = null;
        renderHeader();
        renderRating();
      });
    } else {
      area.innerHTML = '<button class="btn btn-primary btn-sm" id="login-btn">Войти</button>';
      area.querySelector('#login-btn').addEventListener('click', function () { openAuth('login'); });
    }
  }

  // ---------- таблица лидеров и мои результаты ----------
  function renderRating() {
    renderLeaderboard();
    renderMyGames();
  }

  function renderLeaderboard() {
    var body = document.getElementById('lb-body');
    if (!body) return;

    if (serverMode()) {
      body.innerHTML = '<div class="lb-empty">Загружаем рейтинг…</div>';
      rpc('api_leaderboard', {}).then(function (rows) {
        paintLeaderboard(rows || []);
      }).catch(function () {
        body.innerHTML = '<div class="lb-empty">Рейтинг временно недоступен — обнови страницу через минуту.</div>';
      });
      return;
    }

    var users = readUsers();
    var rows = Object.keys(users).map(function (nick) {
      return { nick: nick, total: totalOf(users[nick]), games: gamesPlayed(users[nick]) };
    }).sort(function (a, b) { return b.total - a.total; }).slice(0, 10);
    paintLeaderboard(rows);
  }

  function paintLeaderboard(rows) {
    var body = document.getElementById('lb-body');
    if (!body) return;
    if (!rows.length) {
      body.innerHTML = '<div class="lb-empty">Пока пусто — сыграй хотя бы одну игру и результат появится здесь.</div>';
      return;
    }
    var me = currentUser();
    body.innerHTML = rows.map(function (r, i) {
      var medal = i === 0 ? '🥇' : i === 1 ? '🥈' : i === 2 ? '🥉' : (i + 1);
      return '<div class="lb-row' + (r.nick === me ? ' me' : '') + '">' +
        '<span class="lb-place">' + medal + '</span>' +
        '<span class="lb-nick">' + escapeHtml(r.nick) + (r.nick === me ? ' <i>(ты)</i>' : '') + '</span>' +
        '<span class="lb-total">' + (+r.total || 0) + '</span>' +
        '<span class="lb-games">' + (+r.games || 0) + '/' + window.GameRegistry.length + '</span>' +
        '</div>';
    }).join('');
  }

  function renderMyGames() {
    var grid = document.getElementById('my-grid');
    if (!grid) return;
    var nick = currentUser();
    if (!nick) {
      grid.innerHTML = '<div class="my-empty">Создай аккаунт, чтобы накапливать очки за пройденные игры и соревноваться с другими игроками. ' +
        '<button class="btn btn-sm" data-open-auth style="margin-top:10px">Регистрация</button></div>';
      return;
    }

    // серверный режим: берём из кэша (пока грузится — показываем «…»)
    if (serverMode()) {
      var scores = (myCache && myCache.nick === nick) ? myCache.scores : null;
      grid.innerHTML = window.GameRegistry.map(function (g) {
        var best = scores ? (+scores[g.id] || 0) : null;
        var text = best === null ? '…' : (best ? best + ' очк.' : '—');
        return '<div class="my-card">' +
          '<span class="my-ic">' + g.icon + '</span>' +
          '<span class="my-name">' + g.title + '</span>' +
          '<span class="my-best' + (best ? '' : ' zero') + '">' + text + '</span>' +
          '</div>';
      }).join('');
      return;
    }

    var user = readUsers()[nick];
    grid.innerHTML = window.GameRegistry.map(function (g) {
      var best = (user.scores && user.scores[g.id]) || 0;
      return '<div class="my-card">' +
        '<span class="my-ic">' + g.icon + '</span>' +
        '<span class="my-name">' + g.title + '</span>' +
        '<span class="my-best' + (best ? '' : ' zero') + '">' + (best ? best + ' очк.' : '—') + '</span>' +
        '</div>';
    }).join('');
  }

  function escapeHtml(s) {
    return String(s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }

  // ---------- окно входа / регистрации ----------
  var mode = 'login';

  function openAuth(m) {
    var ov = document.getElementById('auth-overlay');
    if (!ov) return;
    setMode(m || 'login');
    ov.hidden = false;
    document.body.classList.add('no-scroll');
    document.getElementById('f-nick').focus();
  }

  function closeAuth() {
    var ov = document.getElementById('auth-overlay');
    if (!ov) return;
    ov.hidden = true;
    if (document.getElementById('overlay').hidden) document.body.classList.remove('no-scroll');
    hideMsg();
    document.getElementById('auth-form').reset();
  }

  function setMode(m) {
    mode = m;
    document.querySelectorAll('#auth-tabs .tab').forEach(function (t) {
      t.classList.toggle('active', t.dataset.mode === m);
    });
    document.getElementById('auth-submit').textContent = m === 'login' ? 'Войти' : 'Создать аккаунт';
    document.getElementById('f-pass').setAttribute('autocomplete', m === 'login' ? 'current-password' : 'new-password');
    document.getElementById('f-pass').placeholder = m === 'login' ? '••••••' : 'минимум 4 символа';
    hideMsg();
  }

  function showMsg(text, good) {
    var m = document.getElementById('auth-msg');
    m.hidden = false;
    m.className = 'msg ' + (good ? 'good' : 'bad');
    m.textContent = text;
  }
  function hideMsg() {
    var m = document.getElementById('auth-msg');
    m.hidden = true;
  }

  function submit(e) {
    e.preventDefault();
    var nick = document.getElementById('f-nick').value.trim();
    var pass = document.getElementById('f-pass').value;

    if (!NICK_RE.test(nick)) {
      showMsg('Ник: 3–16 символов — буквы, цифры и «_».');
      return;
    }
    if (pass.length < 4) {
      showMsg('Пароль: минимум 4 символа.');
      return;
    }

    // ---- серверный режим ----
    if (serverMode()) {
      var btn = document.getElementById('auth-submit');
      btn.disabled = true;
      btn.textContent = 'Подключаемся…';
      rpc(mode === 'register' ? 'api_register' : 'api_login', { p_nick: nick, p_pass: pass })
        .then(function (data) {
          setSession({ nick: data.nick, token: data.token });
          finishAuth(data.nick);
        })
        .catch(function (err) {
          showMsg(friendlyErr(err && err.message));
        })
        .then(function () {
          btn.disabled = false;
          btn.textContent = mode === 'login' ? 'Войти' : 'Создать аккаунт';
        });
      return;
    }

    // ---- локальный режим ----
    var users = readUsers();
    var key = findKey(users, nick);

    if (mode === 'register') {
      if (key) { showMsg('Такой ник уже занят — придумай другой.'); return; }
      users[nick] = { pass: hashPass(nick, pass), created: Date.now(), scores: {} };
      writeUsers(users);
      setSession({ nick: nick });
      finishAuth(nick, 'Аккаунт создан! Результаты будут сохраняться автоматически.');
    } else {
      if (!key || users[key].pass !== hashPass(key, pass)) {
        showMsg('Неверный ник или пароль.');
        return;
      }
      setSession({ nick: key });
      finishAuth(key, 'С возвращением, ' + key + '!');
    }
  }

  function findKey(users, nick) {
    var lower = nick.toLowerCase();
    for (var k in users) if (k.toLowerCase() === lower) return k;
    return null;
  }

  function finishAuth(nick, text) {
    renderHeader();
    renderRating();
    if (serverMode()) refreshMe();
    closeAuth();
    // короткое подтверждение в шапке через тост
    var chip = document.querySelector('.user-chip');
    if (chip) {
      chip.classList.add('flash');
      setTimeout(function () { chip.classList.remove('flash'); }, 1200);
    }
    void nick;
    void text;
  }

  // ---------- инициализация ----------
  document.addEventListener('DOMContentLoaded', function () {
    renderHeader();
    renderRating();
    if (serverMode() && currentUser()) refreshMe();

    document.getElementById('auth-close').addEventListener('click', closeAuth);
    document.getElementById('auth-overlay').addEventListener('click', function (e) {
      if (e.target.id === 'auth-overlay') closeAuth();
    });
    document.getElementById('auth-tabs').addEventListener('click', function (e) {
      var t = e.target.closest('.tab');
      if (t) setMode(t.dataset.mode);
    });
    document.getElementById('auth-form').addEventListener('submit', submit);

    // «Войти, чтобы сохранить…» внутри игр
    document.addEventListener('click', function (e) {
      if (e.target.closest('[data-open-auth]')) openAuth('login');
    });

    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape' && !document.getElementById('auth-overlay').hidden) closeAuth();
    });
  });
})();
