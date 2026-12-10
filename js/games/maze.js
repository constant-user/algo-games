(function () {
  'use strict';
  var el = window.GU.el;

  // ЕДИНСТВЕННАЯ сложная карта для всех игроков (подобрана перебором,
  // проверена validate-maze.js): 19×13, минимум 56 шагов (было 26),
  // 32 маршрута к выходу, 8 тупиков-ловушек (глубокий — 16 клеток),
  // 15 точек выбора на оптимуме, лишь 3 равных кратчайших маршрута.
  // '#' — стена, '.' — проходимая клетка. Старт (1,1), выход (cols-2, rows-2).
  var MAP = [
    '###################',
    '#...#.......#.....#',
    '###.##..###.#####.#',
    '#.#.#...#.#.....#.#',
    '#.#.#.###.###.#.#.#',
    '#...#.#.......#.#.#',
    '#.###.#..####.#.#.#',
    '#.....#...#.#...#.#',
    '#########.#.#####.#',
    '#.......#.#.....#.#',
    '#.###.###.#.###.#.#',
    '#...#.......#.....#',
    '###################'
  ];
  var SX = 1, SY = 1;

  function bfsFrom(maze, cols, rows, from) {
    var dist = {};
    dist[from[0] + ',' + from[1]] = 0;
    var q = [from], head = 0;
    while (head < q.length) {
      var c = q[head++];
      var d = dist[c[0] + ',' + c[1]];
      [[1, 0], [-1, 0], [0, 1], [0, -1]].forEach(function (dd) {
        var x = c[0] + dd[0], y = c[1] + dd[1], k = x + ',' + y;
        if (x < 0 || y < 0 || x >= cols || y >= rows || maze[y][x] === 1 || dist[k] !== undefined) return;
        dist[k] = d + 1;
        q.push([x, y]);
      });
    }
    return dist;
  }

  window.registerGame({
    id: 'maze',
    title: 'Лабиринт: BFS и DFS',
    icon: '🗺️',
    cat: 'graph',
    tag: 'Графы',
    desc: 'Один и тот же продуманный лабиринт для всех: десятки маршрутов к жёлтой клетке. Играй сам (клавиатура, D-pad или свайп) либо включи авто-режим и смотри, как граф обходят BFS и DFS.',
    meta: 'BFS · DFS · единая карта · маршруты',
    mount: function (root, ctx) {
      root.innerHTML =
        '<div class="g-controls">' +
          '<div class="tabs" id="m-tabs">' +
            '<button class="tab active" data-pane="manual">🎮 Вручную</button>' +
            '<button class="tab" data-pane="auto">🤖 Авто</button>' +
          '</div>' +
          '<button class="btn" id="m-new">🔄 Заново</button>' +
        '</div>' +
        '<div class="maze-wrap">' +
          '<div class="maze-grid" id="m-grid"></div>' +
          '<div class="maze-side">' +
            '<div class="pane" id="pane-manual">' +
              '<div class="scoreboard">' +
                '<div class="score-item">Шагов<b id="m-steps">0</b></div>' +
                '<div class="score-item">Минимум<b id="m-par">—</b></div>' +
                '<div class="score-item hot">Время<b id="m-time">0:00</b></div>' +
              '</div>' +
              '<div class="dpad" id="m-dpad">' +
                '<button class="dp up" data-d="0,-1" aria-label="Вверх">▲</button>' +
                '<button class="dp left" data-d="-1,0" aria-label="Влево">◀</button>' +
                '<button class="dp mid" disabled>🏁</button>' +
                '<button class="dp right" data-d="1,0" aria-label="Вправо">▶</button>' +
                '<button class="dp down" data-d="0,1" aria-label="Вниз">▼</button>' +
              '</div>' +
              '<p class="g-hint">Цель — золотая клетка справа внизу. Маршрутов много: выбери короче, чтобы набрать больше очков. Управление: стрелки, D-pad или свайп по полю.</p>' +
            '</div>' +
            '<div class="pane hidden" id="pane-auto">' +
              '<div class="g-controls">' +
                '<button class="btn btn-primary" id="m-bfs">BFS — в ширину</button>' +
                '<button class="btn" id="m-dfs">DFS — в глубину</button>' +
              '</div>' +
              '<div class="scoreboard">' +
                '<div class="score-item">Посещено<b id="m-vis">0</b></div>' +
                '<div class="score-item"><span id="m-front-lbl">Очередь</span><b id="m-front">0</b></div>' +
                '<div class="score-item">Путь<b id="m-path">—</b></div>' +
              '</div>' +
              '<p class="g-hint">BFS проходит слой за слоем и гарантированно находит кратчайший путь. DFS ныряет вглубь — путь может оказаться длиннее.</p>' +
            '</div>' +
          '</div>' +
        '</div>' +
        '<div class="msg" id="m-msg">Доберись до золотой клетки — или переключись в авто-режим.</div>';

      var grid = root.querySelector('#m-grid');
      var msg = root.querySelector('#m-msg');
      var tabs = root.querySelector('#m-tabs');
      var paneManual = root.querySelector('#pane-manual');
      var paneAuto = root.querySelector('#pane-auto');
      var stepsEl = root.querySelector('#m-steps');
      var parEl = root.querySelector('#m-par');
      var timeEl = root.querySelector('#m-time');
      var visEl = root.querySelector('#m-vis');
      var frontEl = root.querySelector('#m-front');
      var frontLbl = root.querySelector('#m-front-lbl');
      var pathEl = root.querySelector('#m-path');

      var rows = MAP.length, cols = MAP[0].length;
      var maze = MAP.map(function (row) {
        return row.split('').map(function (ch) { return ch === '#' ? 1 : 0; });
      });
      var GX = cols - 2, GY = rows - 2;
      var par = bfsFrom(maze, cols, rows, [SX, SY])[GX + ',' + GY] || 0;

      var cellEls, px, py, steps, won, startTs, timerOn;
      var mode = 'manual', busy = false;

      function fmt(sec) {
        var m = Math.floor(sec / 60), s = sec % 60;
        return m + ':' + (s < 10 ? '0' : '') + s;
      }

      function build() {
        px = SX; py = SY; steps = 0; won = false;
        startTs = 0; timerOn = false;
        stepsEl.textContent = '0';
        parEl.textContent = par;
        timeEl.textContent = '0:00';
        visEl.textContent = '0';
        frontEl.textContent = '0';
        pathEl.textContent = '—';

        grid.style.gridTemplateColumns = 'repeat(' + cols + ', 1fr)';
        grid.innerHTML = '';
        cellEls = [];
        for (var y = 0; y < rows; y++) {
          var row = [];
          for (var x = 0; x < cols; x++) {
            var c = el('div', 'cell');
            if (maze[y][x] === 1) c.classList.add('wall');
            if (x === GX && y === GY) c.classList.add('goal');
            if (x === SX && y === SY) c.classList.add('me');
            grid.appendChild(c);
            row.push(c);
          }
          cellEls.push(row);
        }

        msg.className = 'msg';
        msg.textContent = mode === 'manual'
          ? 'Одна карта для всех. Минимальный маршрут — ' + par + ' шагов. Успей быстрее и без лишних поворотов!'
          : 'Выбери BFS или DFS и наблюдай за обходом графа.';
      }

      function tickTime() {
        if (timerOn && !won) {
          timeEl.textContent = fmt(Math.floor((Date.now() - startTs) / 1000));
        }
      }

      function move(dx, dy) {
        if (busy || won || mode !== 'manual') return;
        var nx = px + dx, ny = py + dy;
        if (nx < 0 || ny < 0 || nx >= cols || ny >= rows || maze[ny][nx] === 1) {
          msg.className = 'msg bad';
          msg.textContent = 'Стена! Ищи другой путь. 🧱';
          return;
        }
        if (!timerOn) { timerOn = true; startTs = Date.now(); }

        cellEls[py][px].classList.remove('me');
        px = nx; py = ny;
        cellEls[py][px].classList.add('me');
        steps++;
        stepsEl.textContent = steps;

        if (px === GX && py === GY) {
          won = true;
          timerOn = false;
          tickTime();
          var sec = Math.max(1, Math.round((Date.now() - startTs) / 1000));
          var eff = Math.min(1, par / Math.max(steps, 1));
          var parTime = Math.max(15, Math.round(par * 1.6));
          var speed = window.GU.clamp(parTime / sec, 0, 1);
          var sp = Math.round(165 * eff);
          var tp = Math.round(135 * speed);
          var score = Math.max(40, sp + tp);
          msg.className = 'msg win';
          msg.innerHTML = '🏁 Финиш за <b>' + steps + '</b> шагов (минимум ' + par + ') и <b>' + fmt(sec) + '</b>. ' +
            'Очки: <b>' + score + '</b> = ' + sp + ' (шаги) + ' + tp + ' (скорость). ' +
            window.GameScore.note('maze', score) +
            ' <button class="btn btn-primary btn-sm" id="m-again" style="margin-top:10px">Ещё раз</button>';
          msg.querySelector('#m-again').addEventListener('click', build);
        }
      }

      function onKey(e) {
        var map = { ArrowUp: [0, -1], ArrowDown: [0, 1], ArrowLeft: [-1, 0], ArrowRight: [1, 0] };
        if (!map[e.key]) return;
        if (overlayOpen()) e.preventDefault();
        move(map[e.key][0], map[e.key][1]);
      }
      function overlayOpen() {
        var ov = document.getElementById('overlay');
        return ov && !ov.hidden;
      }
      document.addEventListener('keydown', onKey);
      ctx.onDispose(function () { document.removeEventListener('keydown', onKey); });

      root.querySelector('#m-dpad').addEventListener('click', function (e) {
        var b = e.target.closest('.dp');
        if (!b || !b.dataset.d) return;
        var d = b.dataset.d.split(',').map(Number);
        move(d[0], d[1]);
      });

      // свайп по полю — для телефонов
      var tx = 0, ty = 0;
      grid.addEventListener('touchstart', function (e) {
        var t = e.changedTouches[0]; tx = t.clientX; ty = t.clientY;
      }, { passive: true });
      grid.addEventListener('touchend', function (e) {
        var t = e.changedTouches[0];
        var dx = t.clientX - tx, dy = t.clientY - ty;
        if (Math.max(Math.abs(dx), Math.abs(dy)) < 24) return;
        if (Math.abs(dx) > Math.abs(dy)) move(Math.sign(dx), 0);
        else move(0, Math.sign(dy));
      }, { passive: true });

      ctx.every(500, tickTime);

      tabs.addEventListener('click', function (e) {
        var b = e.target.closest('.tab');
        if (!b || busy) return;
        tabs.querySelectorAll('.tab').forEach(function (t) { t.classList.remove('active'); });
        b.classList.add('active');
        mode = b.dataset.pane;
        paneManual.classList.toggle('hidden', mode !== 'manual');
        paneAuto.classList.toggle('hidden', mode !== 'auto');
        msg.className = 'msg';
        msg.textContent = mode === 'manual'
          ? 'Доберись до золотой клетки.'
          : 'Запусти BFS или DFS и наблюдай за обходом графа.';
      });

      root.querySelector('#m-new').addEventListener('click', function () { if (!busy) build(); });
      root.querySelector('#m-bfs').addEventListener('click', function () { runAuto('bfs'); });
      root.querySelector('#m-dfs').addEventListener('click', function () { runAuto('dfs'); });

      function clearAuto() {
        for (var y = 0; y < rows; y++) {
          for (var x = 0; x < cols; x++) {
            cellEls[y][x].classList.remove('vis', 'fro', 'sol');
          }
        }
        visEl.textContent = '0';
        frontEl.textContent = '0';
        pathEl.textContent = '—';
      }

      async function runAuto(kind) {
        if (busy) return;
        busy = true;
        root.querySelectorAll('#pane-auto .btn').forEach(function (b) { b.disabled = true; });
        clearAuto();
        var isBfs = kind === 'bfs';
        frontLbl.textContent = isBfs ? 'Очередь' : 'Стек';
        msg.className = 'msg warn';
        msg.textContent = isBfs
          ? 'BFS использует очередь: посещённые соседи добавляются в конец.'
          : 'DFS использует стек: посещённые соседи берутся с вершины.';

        var seen = {}, parent = {};
        var frontier = [[SX, SY]];
        seen[SX + ',' + SY] = true;
        var visited = 0, found = false;
        var delay = 26;

        while (frontier.length) {
          var cur = isBfs ? frontier.shift() : frontier.pop();
          var ck = cur[0] + ',' + cur[1];
          cellEls[cur[1]][cur[0]].classList.add('vis');
          visited++;
          visEl.textContent = visited;
          frontEl.textContent = frontier.length;
          if (cur[0] === GX && cur[1] === GY) { found = true; break; }
          var neigh = [[1, 0], [-1, 0], [0, 1], [0, -1]];
          for (var i = 0; i < neigh.length; i++) {
            var x = cur[0] + neigh[i][0], y = cur[1] + neigh[i][1], k = x + ',' + y;
            if (x < 0 || y < 0 || x >= cols || y >= rows || maze[y][x] !== 0 || seen[k]) continue;
            seen[k] = true;
            parent[k] = ck;
            frontier.push([x, y]);
            cellEls[y][x].classList.add('fro');
          }
          await ctx.sleep(delay);
        }
        frontEl.textContent = frontier.length;

        if (!found) {
          msg.className = 'msg bad';
          msg.textContent = 'Путь не найден — карта связная, попробуй ещё раз.';
          busy = false;
          root.querySelectorAll('#pane-auto .btn').forEach(function (b) { b.disabled = false; });
          return;
        }

        // восстановление пути
        var path = [], k2 = GX + ',' + GY;
        while (k2 !== SX + ',' + SY) {
          var p = k2.split(',');
          path.push([+p[0], +p[1]]);
          k2 = parent[k2];
        }
        path.push([SX, SY]);
        var direct = path.length - 1;
        for (var j = path.length - 1; j >= 0; j--) {
          cellEls[path[j][1]][path[j][0]].classList.add('sol');
          await ctx.sleep(delay + 10);
        }
        pathEl.textContent = direct;
        msg.className = 'msg good';
        msg.textContent = isBfs
          ? 'BFS посетил ' + visited + ' клеток и нашёл путь из ' + direct + ' шагов — это кратчайший путь до выхода!'
          : 'DFS посетил ' + visited + ' клеток и нашёл путь из ' + direct + ' шагов' +
            (direct > par ? ', а кратчайший — ' + par + '. BFS всегда находит оптимум!' : '. Повезло — путь кратчайший!');
        busy = false;
        root.querySelectorAll('#pane-auto .btn').forEach(function (b) { b.disabled = false; });
      }

      build();
    }
  });
})();
