(function () {
  'use strict';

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
  function sessionNick() {
    try { return localStorage.getItem(S_KEY); } catch (e) { return null; }
  }
  function setSession(nick) {
    try { nick ? localStorage.setItem(S_KEY, nick) : localStorage.removeItem(S_KEY); } catch (e) { /* ignore */ }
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
  function currentUser() {
    var nick = sessionNick();
    if (!nick) return null;
    var users = readUsers();
    return users[nick] ? nick : null;
  }

  // ---------- API для игр ----------
  window.GameScore = {
    /**
     * Засчитывает результат игры ОДИН РАЗ — при первом прохождении.
     * Повторные прохождения показывают результат, но не меняют очки
     * и не влияют на таблицу лидеров.
     * Возвращает HTML-строку для финального сообщения игры.
     */
    note: function (gameId, score) {
      score = Math.max(0, Math.round(score));
      var nick = currentUser();
      if (!nick) {
        return '<button class="btn btn-sm rating-cta" data-open-auth>🔒 Войти, чтобы сохранить ' + score + ' очков</button>';
      }
      var users = readUsers();
      var user = users[nick];
      if (!user) return '';
      user.scores = user.scores || {};
      var first = user.scores[gameId] || 0;
      if (first > 0) {
        // уже пройдено — первая попытка остаётся в зачёте
        return '<span class="rating-note">🔒 Игра уже пройдена. В зачёт идёт первая попытка: <b>' +
          first + '</b> очков · эта попытка: <b>' + score + '</b> (не засчитана)</span>';
      }
      user.scores[gameId] = score;
      writeUsers(users);
      renderHeader();
      renderRating();
      return '<span class="rating-note">⭐ Сохранено: <b>' + score + '</b> очков · всего <b>' + totalOf(user) + '</b></span>';
    }
  };

  // ---------- шапка: кнопка входа / чип игрока ----------
  function renderHeader() {
    var area = document.getElementById('auth-area');
    if (!area) return;
    var nick = currentUser();
    if (nick) {
      var user = readUsers()[nick];
      area.innerHTML =
        '<span class="user-chip"><span class="uc-nick">' + escapeHtml(nick) + '</span> <b>' + totalOf(user) + '</b>★</span>' +
        '<button class="btn btn-sm" id="logout-btn">Выйти</button>';
      area.querySelector('#logout-btn').addEventListener('click', function () {
        setSession(null);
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
    var users = readUsers();
    var rows = Object.keys(users).map(function (nick) {
      return { nick: nick, total: totalOf(users[nick]), games: gamesPlayed(users[nick]) };
    }).sort(function (a, b) { return b.total - a.total; }).slice(0, 10);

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
        '<span class="lb-total">' + r.total + '</span>' +
        '<span class="lb-games">' + r.games + '/' + window.GameRegistry.length + '</span>' +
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
    var users = readUsers();
    var key = findKey(users, nick);

    if (mode === 'register') {
      if (key) { showMsg('Такой ник уже занят — придумай другой.'); return; }
      users[nick] = { pass: hashPass(nick, pass), created: Date.now(), scores: {} };
      writeUsers(users);
      setSession(nick);
      finishAuth(nick, 'Аккаунт создан! Результаты будут сохраняться автоматически.');
    } else {
      if (!key || users[key].pass !== hashPass(key, pass)) {
        showMsg('Неверный ник или пароль.');
        return;
      }
      setSession(key);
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
    closeAuth();
    // короткое подтверждение в шапке через тост
    var chip = document.querySelector('.user-chip');
    if (chip) {
      chip.classList.add('flash');
      setTimeout(function () { chip.classList.remove('flash'); }, 1200);
    }
    void text;
  }

  // ---------- инициализация ----------
  document.addEventListener('DOMContentLoaded', function () {
    renderHeader();
    renderRating();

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
