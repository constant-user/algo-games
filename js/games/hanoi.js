(function () {
  'use strict';
  var COLORS = ['#f87171', '#fbbf24', '#34d399', '#22d3ee', '#a78bfa', '#f472b6'];

  window.registerGame({
    id: 'hanoi',
    title: 'Башня Ханой',
    icon: '🗼',
    cat: 'struct',
    tag: 'Рекурсия и стек',
    desc: 'Перенеси башню на третий стержень за минимальное число ходов. Диски нельзя класть на меньший — классика про рекурсию.',
    meta: 'Рекурсия · 2ⁿ−1 ходов',
    mount: function (root, ctx) {
      root.innerHTML =
        '<div class="g-controls">' +
          '<label class="ctl">Дисков <select id="h-n">' +
            '<option value="3" selected>3</option><option value="4">4</option><option value="5">5</option><option value="6">6</option>' +
          '</select></label>' +
          '<button class="btn" id="h-reset">🔄 Заново</button>' +
          '<button class="btn btn-ghost" id="h-hint">💡 Подсказка</button>' +
        '</div>' +
        '<div class="hanoi" id="h-pegs"></div>' +
        '<div class="scoreboard">' +
          '<div class="score-item">Ходов<b id="h-moves">0</b></div>' +
          '<div class="score-item">Оптимум<b id="h-opt">7</b></div>' +
          '<div class="score-item hot">Время<b id="h-time">0:00</b></div>' +
        '</div>' +
        '<div class="msg" id="h-msg">Тапни диск, чтобы взять его, затем — стержень, чтобы положить.</div>' +
        '<p class="g-hint">Лучшее решение для n дисков — 2ⁿ−1 ходов. Идея рекурсии: чтобы перенести n дисков, сначала перенеси n−1 на вспомогательный стержень, потом большой — на цель, и повтори для оставшихся.</p>';

      var pegsWrap = root.querySelector('#h-pegs');
      var msg = root.querySelector('#h-msg');
      var movesEl = root.querySelector('#h-moves');
      var optEl = root.querySelector('#h-opt');
      var timeEl = root.querySelector('#h-time');

      var n = 3, pegs = [], moves = 0, sel = -1, won = false;
      var startTs = 0, timerOn = false;
      var selPeg = -1;

      function fmt(sec) {
        var m = Math.floor(sec / 60), s = sec % 60;
        return m + ':' + (s < 10 ? '0' : '') + s;
      }

      function reset() {
        n = +root.querySelector('#h-n').value;
        pegs = [Array.from({ length: n }, function (_, i) { return n - i; }), [], []];
        moves = 0; sel = -1; won = false; selPeg = -1;
        startTs = 0; timerOn = false;
        movesEl.textContent = '0';
        optEl.textContent = Math.pow(2, n) - 1;
        timeEl.textContent = '0:00';
        msg.className = 'msg';
        msg.textContent = 'Тапни диск, чтобы взять его, затем — стержень, чтобы положить.';
        render();
      }

      function render() {
        pegsWrap.innerHTML = '';
        pegs.forEach(function (peg, pi) {
          var p = document.createElement('button');
          p.className = 'peg';
          p.setAttribute('aria-label', 'Стержень ' + (pi + 1));
          peg.forEach(function (size) {
            var d = document.createElement('div');
            d.className = 'disc' + (sel !== -1 && pi === selPeg && size === top(selPeg) ? ' top-picked' : '');
            d.style.width = (34 + (size - 1) * (66 / Math.max(1, n - 1))) + '%';
            d.style.background = 'linear-gradient(135deg,' + COLORS[(size - 1) % COLORS.length] + ',' + shade(COLORS[(size - 1) % COLORS.length]) + ')';
            d.textContent = size;
            p.appendChild(d);
          });
          p.addEventListener('click', function () { clickPeg(pi); });
          pegsWrap.appendChild(p);
        });
      }

      function top(pi) { return pegs[pi].length ? pegs[pi][pegs[pi].length - 1] : null; }

      function shade(hex) {
        var map = { '#f87171': '#dc2626', '#fbbf24': '#d97706', '#34d399': '#059669', '#22d3ee': '#0891b2', '#a78bfa': '#7c3aed', '#f472b6': '#db2777' };
        return map[hex] || hex;
      }

      ctx.every(500, function () {
        if (timerOn) timeEl.textContent = fmt(Math.floor((Date.now() - startTs) / 1000));
      });

      function clickPeg(pi) {
        if (won) return;
        if (sel === -1) {
          if (!pegs[pi].length) {
            msg.className = 'msg bad';
            msg.textContent = 'Этот стержень пуст — брать нечего.';
            return;
          }
          sel = pi;
          selPeg = pi;
          render();
          msg.className = 'msg';
          msg.textContent = 'Диск ' + top(pi) + ' взят. Выбери стержень, куда положить.';
          return;
        }
        if (sel === pi) {
          sel = -1; selPeg = -1;
          render();
          msg.className = 'msg';
          msg.textContent = 'Диск возвращён.';
          return;
        }
        var d = pegs[sel].pop();
        var dstTop = top(pi);
        if (dstTop !== null && dstTop < d) {
          pegs[sel].push(d);
          msg.className = 'msg bad';
          msg.textContent = 'Нельзя класть диск ' + d + ' на меньший диск ' + dstTop + '!';
          pegsWrap.classList.add('shake');
          ctx.later(450, function () { pegsWrap.classList.remove('shake'); });
          return;
        }
        pegs[pi].push(d);
        moves++;
        movesEl.textContent = moves;
        if (!timerOn) { timerOn = true; startTs = Date.now(); }
        sel = -1; selPeg = -1;
        render();
        if (pegs[2].length === n) {
          won = true;
          timerOn = false;
          var opt = Math.pow(2, n) - 1;
          var sec = Math.max(1, Math.round((Date.now() - startTs) / 1000));
          var eff = Math.min(1, opt / moves);
          var parTime = Math.max(12, opt * 3);
          var speed = window.GU.clamp(parTime / sec, 0, 1);
          var sp = Math.round(165 * eff);
          var tp = Math.round(135 * speed);
          var score = Math.max(40, sp + tp);
          msg.className = 'msg win';
          msg.innerHTML = '🗼 Башня перенесена за <b>' + moves + '</b> ходов (оптимум ' + opt + ') и <b>' + fmt(sec) + '</b>. ' +
            'Очки: <b>' + score + '</b> = ' + sp + ' (ходы) + ' + tp + ' (скорость). ' +
            window.GameScore.note('hanoi', score) +
            ' <button class="btn btn-primary btn-sm" id="h-again" style="margin-top:10px">Ещё раз</button>';
          msg.querySelector('#h-again').addEventListener('click', reset);
        } else {
          msg.className = 'msg good';
          msg.textContent = 'Ход ' + moves + '. На цели: ' + pegs[2].length + ' из ' + n + '.';
        }
      }

      root.querySelector('#h-reset').addEventListener('click', reset);
      root.querySelector('#h-n').addEventListener('change', reset);
      root.querySelector('#h-hint').addEventListener('click', function () {
        msg.className = 'msg warn';
        msg.textContent = 'Правило: диск можно класть только на больший или на пустой стержень. ' +
          'Чтобы перенести ' + n + ' дисков на цель, сначала освободи от них верхние ' + (n - 1) + ' — они уедут на вспомогательный стержень.';
      });

      reset();
    }
  });
})();
