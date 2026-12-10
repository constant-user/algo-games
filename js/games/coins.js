(function () {
  'use strict';

  var LEVELS = [
    { change: 47, den: [1, 5, 10, 25] },
    { change: 63, den: [1, 5, 10, 25] },
    { change: 6, den: [1, 3, 4] },
    { change: 8, den: [1, 3, 4] },
    { change: 66, den: [1, 5, 10, 20] }
  ];

  function minCoins(amount, den) {
    var dp = new Array(amount + 1).fill(Infinity);
    dp[0] = 0;
    for (var a = 1; a <= amount; a++) {
      for (var i = 0; i < den.length; i++) {
        if (den[i] <= a && dp[a - den[i]] + 1 < dp[a]) dp[a] = dp[a - den[i]] + 1;
      }
    }
    return dp[amount];
  }

  function greedyCoins(amount, den) {
    var sorted = den.slice().sort(function (a, b) { return b - a; });
    var rem = amount, out = [];
    for (var i = 0; i < sorted.length; i++) {
      while (rem >= sorted[i]) { rem -= sorted[i]; out.push(sorted[i]); }
    }
    return out;
  }

  window.registerGame({
    id: 'coins',
    title: 'Жадный кассир',
    icon: '💰',
    cat: 'algo',
    tag: 'Жадные алгоритмы',
    desc: 'Сдай сдачу наименьшим числом монет. На одном уровне жадность проиграет — найди решение лучше неё!',
    meta: 'Жадность · DP · монеты',
    mount: function (root, ctx) {
      root.innerHTML =
        '<div class="scoreboard">' +
          '<div class="score-item">Уровень<b id="c-lvl">1/5</b></div>' +
          '<div class="score-item">Монеты<b id="c-coins">0</b></div>' +
          '<div class="score-item hot">Время<b id="c-time">0:00</b></div>' +
        '</div>' +
        '<div class="coin-amount">' +
          '<div class="coin-big">Сдача: <b id="c-need">47</b></div>' +
          '<div class="g-hint" id="c-den-hint"></div>' +
        '</div>' +
        '<div class="tray" id="c-tray"></div>' +
        '<div class="coin-row" id="c-coins-row"></div>' +
        '<div class="g-controls" style="margin-top:14px">' +
          '<button class="btn btn-primary" id="c-pay">✅ Сдать</button>' +
          '<button class="btn" id="c-clear">↺ Сброс</button>' +
        '</div>' +
        '<div class="msg" id="c-msg">Набери ровно нужную сумму из монет.</div>' +
        '<p class="g-hint">Жадный алгоритм всегда берёт самую крупную монету. Это быстро и часто оптимально… но не всегда. Оптимум считает динамическое программирование.</p>';

      var trayWrap = root.querySelector('#c-tray');
      var coinsWrap = root.querySelector('#c-coins-row');
      var needEl = root.querySelector('#c-need');
      var denHint = root.querySelector('#c-den-hint');
      var msg = root.querySelector('#c-msg');
      var lvlEl = root.querySelector('#c-lvl');
      var coinsEl = root.querySelector('#c-coins');
      var timeEl = root.querySelector('#c-time');

      var level = 0, tray = [], locked = false;
      var usedTotal = 0, optTotal = 0;
      var startTs = Date.now();

      function lv() { return LEVELS[level]; }
      function total() { return tray.reduce(function (s, v) { return s + v; }, 0); }

      function fmt(sec) {
        var m = Math.floor(sec / 60), s = sec % 60;
        return m + ':' + (s < 10 ? '0' : '') + s;
      }

      ctx.every(500, function () {
        timeEl.textContent = fmt(Math.floor((Date.now() - startTs) / 1000));
      });

      function render() {
        lvlEl.textContent = (level + 1) + '/' + LEVELS.length;
        coinsEl.textContent = usedTotal;
        needEl.textContent = lv().change;
        denHint.textContent = 'Монеты: ' + lv().den.join(', ');
        coinsWrap.innerHTML = '';
        lv().den.forEach(function (d) {
          var b = document.createElement('button');
          b.className = 'coin';
          b.textContent = d;
          b.setAttribute('aria-label', 'Монета ' + d);
          b.addEventListener('click', function () { add(d); });
          coinsWrap.appendChild(b);
        });
        renderTray();
      }

      function renderTray() {
        var t = total();
        trayWrap.innerHTML = (tray.length
          ? tray.map(function (v) { return '<span class="tray-chip">' + v + '</span>'; }).join('')
          : '<span class="tray-empty">пока пусто — жми на монеты</span>') +
          '<span class="tray-total">' + t + ' / ' + lv().change + '</span>';
      }

      function add(d) {
        if (locked) return;
        if (total() + d > lv().change) {
          msg.className = 'msg bad';
          msg.textContent = 'Перебор! ' + (total() + d) + ' > ' + lv().change + '. Сбрось и начни заново.';
          trayWrap.classList.add('shake');
          ctx.later(450, function () { trayWrap.classList.remove('shake'); });
          return;
        }
        tray.push(d);
        renderTray();
        msg.className = 'msg';
        msg.textContent = 'Добавлена монета ' + d + '. Осталось сдать: ' + (lv().change - total()) + '.';
      }

      root.querySelector('#c-clear').addEventListener('click', function () {
        if (locked) return;
        tray = [];
        renderTray();
        msg.className = 'msg';
        msg.textContent = 'Сброс. Набери нужную сумму заново.';
      });

      root.querySelector('#c-pay').addEventListener('click', pay);

      function pay() {
        if (locked) return;
        var need = lv().change, t = total();
        if (t < need) {
          msg.className = 'msg bad';
          msg.textContent = 'Не хватает ' + (need - t) + '. Добавь ещё монет.';
          return;
        }
        locked = true;
        var den = lv().den;
        var greedy = greedyCoins(need, den);
        var opt = minCoins(need, den);
        var used = tray.length;
        usedTotal += used;
        optTotal += opt;
        coinsEl.textContent = usedTotal;

        var extra = '';
        if (opt < greedy.length) {
          extra = '<br>🤯 Жадный алгоритм дал бы <b>' + greedy.length + '</b> монет (' + greedy.join('+') +
            '), а оптимум — <b>' + opt + '</b>. Ты нашёл решение лучше жадности — это и есть динамическое программирование!';
        } else if (used === greedy.length) {
          extra = '<br>Жадность справилась: ' + greedy.join(' + ') + ' — это и есть оптимум.';
        }

        msg.className = 'msg win';
        msg.innerHTML = '<div class="end-card" style="margin-top:0"><h3>Сдача выдана!</h3>' +
          '<p>Твои монеты: <b>' + used + '</b> · Оптимум: <b>' + opt + '</b> · Жадность: <b>' + greedy.length + '</b></p>' +
          '<p style="font-size:14px">' + extra + '</p>' +
          '<div class="btn-row"><button class="btn btn-primary" id="c-next">' +
          (level + 1 < LEVELS.length ? 'Следующий уровень ▶' : 'Финиш 🏁') + '</button></div></div>';
        msg.querySelector('#c-next').addEventListener('click', function () {
          if (level + 1 < LEVELS.length) {
            level++;
            tray = [];
            locked = false;
            render();
            msg.className = 'msg';
            msg.textContent = 'Новый заказ! Набери сдачу.';
          } else {
            var sec = Math.max(1, Math.round((Date.now() - startTs) / 1000));
            var eff = Math.min(1, optTotal / Math.max(usedTotal, 1));
            var parTime = LEVELS.length * 15;
            var speed = window.GU.clamp(parTime / sec, 0, 1);
            var sp = Math.round(165 * eff);
            var tp = Math.round(135 * speed);
            var score = Math.max(40, sp + tp);
            msg.innerHTML = '<div class="end-card" style="margin-top:0"><h3>🎉 Касса закрыта!</h3>' +
              '<p>Монет израсходовано: <b>' + usedTotal + '</b> · Оптимум: <b>' + optTotal + '</b> · Время: <b>' + fmt(sec) + '</b></p>' +
              '<p>Очки: <b>' + score + '</b> = ' + sp + ' (экономия монет) + ' + tp + ' (скорость).</p>' +
              '<p>Жадный алгоритм хорош, когда локальный выбор совпадает с глобальным. А когда нет — выручает динамическое программирование.</p>' +
              '<p>' + window.GameScore.note('coins', score) + '</p>' +
              '<div class="btn-row"><button class="btn btn-primary" id="c-restart">Играть сначала</button></div></div>';
            msg.querySelector('#c-restart').addEventListener('click', function () {
              level = 0; tray = []; locked = false;
              usedTotal = 0; optTotal = 0;
              startTs = Date.now();
              render();
              msg.className = 'msg';
              msg.textContent = 'Набери ровно нужную сумму из монет.';
            });
          }
        });
      }

      render();
    }
  });
})();
