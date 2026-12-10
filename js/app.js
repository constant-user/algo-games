(function () {
  'use strict';

  window.GameRegistry = [];
  window.registerGame = function (game) { window.GameRegistry.push(game); };

  window.GU = {
    el: function (tag, cls, txt) {
      var e = document.createElement(tag);
      if (cls) e.className = cls;
      if (txt !== undefined && txt !== null) e.textContent = txt;
      return e;
    },
    shuffle: function (arr) {
      var a = arr.slice();
      for (var i = a.length - 1; i > 0; i--) {
        var j = Math.floor(Math.random() * (i + 1));
        var t = a[i]; a[i] = a[j]; a[j] = t;
      }
      return a;
    },
    randInt: function (a, b) { return a + Math.floor(Math.random() * (b - a + 1)); },
    clamp: function (v, a, b) { return Math.max(a, Math.min(b, v)); },
    stars: function (n) {
      n = window.GU.clamp(Math.round(n), 0, 3);
      return '★'.repeat(n) + '☆'.repeat(3 - n);
    }
  };

  function GameCtx() {
    this.dead = false;
    this._timers = new Set();
    this._cleanups = [];
  }
  GameCtx.prototype.sleep = function (ms) {
    var self = this;
    return new Promise(function (res) {
      if (self.dead) { res(); return; }
      var t = setTimeout(function () { self._timers.delete(t); res(); }, ms);
      self._timers.add(t);
    });
  };
  GameCtx.prototype.later = function (ms, fn) {
    var self = this;
    if (this.dead) return null;
    var t = setTimeout(function () { self._timers.delete(t); if (!self.dead) fn(); }, ms);
    this._timers.add(t);
    return t;
  };
  GameCtx.prototype.every = function (ms, fn) {
    var self = this;
    (function step() {
      if (self.dead) return;
      var t = setTimeout(function () {
        self._timers.delete(t);
        if (self.dead) return;
        fn();
        step();
      }, ms);
      self._timers.add(t);
    })();
  };
  GameCtx.prototype.onDispose = function (fn) { this._cleanups.push(fn); };
  GameCtx.prototype.dispose = function () {
    this.dead = true;
    this._timers.forEach(function (t) { clearTimeout(t); });
    this._timers.clear();
    this._cleanups.forEach(function (fn) { try { fn(); } catch (e) { /* ignore */ } });
    this._cleanups = [];
  };
  window.GameCtx = GameCtx;

  document.addEventListener('DOMContentLoaded', init);

  function init() {
    var grid = document.getElementById('games-grid');
    window.GameRegistry.forEach(function (g) { grid.appendChild(cardFor(g)); });

    // Фильтры-чипы
    var chips = document.getElementById('chips');
    chips.addEventListener('click', function (e) {
      var btn = e.target.closest('.chip');
      if (!btn) return;
      chips.querySelectorAll('.chip').forEach(function (c) { c.classList.remove('active'); });
      btn.classList.add('active');
      var cat = btn.dataset.cat;
      grid.querySelectorAll('.card').forEach(function (card) {
        card.classList.toggle('hidden', cat !== 'all' && card.dataset.cat !== cat);
      });
    });

    // Плавный скролл для кнопок
    document.querySelectorAll('[data-goto]').forEach(function (b) {
      b.addEventListener('click', function () {
        var t = document.querySelector(b.dataset.goto);
        if (t) t.scrollIntoView({ behavior: 'smooth', block: 'start' });
      });
    });

    buildHeroBars();
    setupOverlay();
  }

  function cardFor(g) {
    var card = window.GU.el('button', 'card');
    card.dataset.cat = g.cat;
    card.innerHTML =
      '<span class="card-icon">' + g.icon + '</span>' +
      '<span class="card-tag">' + g.tag + '</span>' +
      '<h3>' + g.title + '</h3>' +
      '<p>' + g.desc + '</p>' +
      '<span class="card-foot"><span class="card-meta">' + g.meta + '</span><span class="card-play">Играть →</span></span>';
    card.addEventListener('click', function () { openGame(g, card); });
    return card;
  }

  var overlay, stage, ovTitle, ovIcon, lastCard = null, ctx = null, current = null;

  function setupOverlay() {
    overlay = document.getElementById('overlay');
    stage = document.getElementById('stage');
    ovTitle = document.getElementById('ov-title');
    ovIcon = document.getElementById('ov-ic');
    document.getElementById('ov-close').addEventListener('click', closeGame);
    overlay.addEventListener('click', function (e) { if (e.target === overlay) closeGame(); });
    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape' && !overlay.hidden) closeGame();
    });
  }

  function openGame(g, card) {
    lastCard = card || null;
    current = g;
    ovTitle.textContent = g.title;
    ovIcon.textContent = g.icon;
    stage.innerHTML = '';
    stage.scrollTop = 0;
    overlay.hidden = false;
    document.body.classList.add('no-scroll');
    ctx = new GameCtx();
    try {
      g.mount(stage, ctx);
    } catch (err) {
      console.error(err);
      stage.innerHTML = '<div class="msg bad">Не удалось запустить игру: ' + err.message + '</div>';
    }
    document.getElementById('ov-close').focus();
  }

  function closeGame() {
    if (overlay.hidden) return;
    if (ctx) { ctx.dispose(); ctx = null; }
    overlay.hidden = true;
    stage.innerHTML = '';
    document.body.classList.remove('no-scroll');
    current = null;
    if (lastCard) lastCard.focus();
  }

  function buildHeroBars() {
    var wrap = document.getElementById('hp-bars');
    if (!wrap) return;
    for (var i = 0; i < 20; i++) {
      var b = window.GU.el('i');
      b.style.height = window.GU.randInt(22, 100) + '%';
      b.style.animationDelay = (i * 0.12).toFixed(2) + 's';
      wrap.appendChild(b);
    }
  }
})();
