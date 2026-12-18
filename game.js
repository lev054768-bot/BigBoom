/* =========================================================================
   РАКЕТА 2D: РАЗРУШЕНИЕ ГОРОДА + МАГАЗИН + ЯДЕРНАЯ БОМБА + КРАТЕРЫ
   Запас ракет: 10
   Управление:
     Мышь — прицел, клик / Space — пуск
     В полёте: W/S/A/D — управление ракетой
     1-4 — выбор ракеты в магазине
     B — скрыть / показать магазин
     R — рестарт
   ========================================================================= */
(function () {
  'use strict';

  // ──────────────────────────── DOM ────────────────────────────
  const W = 1000, H = 620;

  document.documentElement.style.cssText = 'height:100%;margin:0;padding:0;';
  document.body.style.cssText =
    'margin:0;padding:0;height:100%;display:flex;flex-direction:column;' +
    'align-items:center;justify-content:center;overflow:hidden;' +
    'background:radial-gradient(circle at 50% 20%,#0d1a30,#04070d 70%);' +
    "font-family:'Segoe UI',Arial,sans-serif;";

  const canvas = document.createElement('canvas');
  canvas.width  = W;
  canvas.height = H;
  canvas.style.cssText =
    'display:block;max-width:100vw;max-height:calc(100vh - 44px);' +
    'width:auto;height:auto;border-radius:14px;cursor:crosshair;' +
    'touch-action:none;' +
    'box-shadow:0 0 60px rgba(70,140,255,.28),0 0 0 1px rgba(120,180,255,.18);';
  document.body.appendChild(canvas);

  const hint = document.createElement('div');
  hint.textContent = 'Мышь — прицел · Клик/Space — пуск · W/S/A/D — управление · 1-4 — ракета · B — магазин · R — рестарт';
  hint.style.cssText =
    'margin-top:10px;font-size:13px;letter-spacing:.3px;' +
    'opacity:.55;color:#cfe3ff;text-align:center;';
  document.body.appendChild(hint);

  const ctx = canvas.getContext('2d');

  // ──────────────────────────── КОНСТАНТЫ ────────────────────────────
  const GROUND_Y      = H - 80;
  const GRAVITY       = 800;
  const MAX_MISSILES  = 10;
  const MISSILE_HUD_STEP = 20;
  const LAUNCHER      = { x: 120, y: GROUND_Y - 54 };
  const STEER_X       = 500;
  const STEER_UP      = 1200;
  const STEER_DOWN    = 400;
  const MISSILE_R     = 7;

  // Магазин — сдвинут ниже, чтобы кратеры были видны
  const SHOP = { x: 155, y: 576, w: 690, h: 44 };
  const SHOP_BTN_W = 164;
  const SHOP_BTN_H = 32;
  const SHOP_BTN_GAP = 5;

  // Типы ракет
  const MISSILE_TYPES = [
    { id: 'regular',  name: 'Обычная',   cost: 0,    damageMul: 1,   explosionMul: 1.0 },
    { id: 'enhanced', name: 'Усиленная', cost: 150,  damageMul: 2,   explosionMul: 1.4 },
    { id: 'heavy',    name: 'Тяжёлая',   cost: 300,  damageMul: 4,   explosionMul: 1.9 },
    { id: 'nuclear',  name: 'ЯДЕРНАЯ',   cost: 1000, damageMul: 100, explosionMul: 6.0 }
  ];

  // ──────────────────────────── УТИЛИТЫ ────────────────────────────
  const rand  = (a, b) => a + Math.random() * (b - a);
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const hash  = n => { const x = Math.sin(n * 12.9898) * 43758.5453; return x - Math.floor(x); };

  function shuffle(a) {
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
  }

  function roundRect(x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y,     x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x,     y + h, r);
    ctx.arcTo(x,     y + h, x,     y,     r);
    ctx.arcTo(x,     y,     x + w, y,     r);
    ctx.closePath();
  }

  // ──────────────────────────── СОСТОЯНИЕ ────────────────────────────
  const game = {
    phase: 'aim',
    buildings: [],
    craters: [],
    missile: null,
    trail: [],
    particles: [],
    explosion: null,
    floating: [],
    score: 0,
    missilesLeft: MAX_MISSILES,
    wind: 0,
    aim: { angle: -Math.PI / 4, power: 0.75, dragging: false },
    lastResult: null,
    resultTimer: 0,
    shake: 0,
    selectedMissile: 0,
    nuclearActive: false,
    flashTimer: 0,
    shockwave: null,
    shopOpen: true
  };

  const keys = {};

  // ──────────────────────────── ФОН ────────────────────────────
  const stars = Array.from({ length: 70 }, () => ({
    x: Math.random() * W,
    y: Math.random() * H * 0.45,
    r: Math.random() * 1.4 + 0.4,
    a: Math.random() * 0.7 + 0.2
  }));

  const clouds = Array.from({ length: 6 }, () => ({
    x: Math.random() * W,
    y: 60 + Math.random() * 190,
    s: 0.55 + Math.random() * 0.9,
    v: 4 + Math.random() * 9
  }));

  const bgCity = [];
  {
    let bx = -40;
    while (bx < W + 40) {
      const w = rand(25, 70);
      const h = rand(60, 190);
      bgCity.push({ x: bx, w, h });
      bx += w * 0.65 + rand(0, 12);
    }
  }

  // ──────────────────────────── ШАБЛОНЫ ────────────────────────────
  const TEMPLATES = [
    { name: 'ШКОЛА',       color: '#e07a5f', points: 100 },
    { name: 'ГИМНАЗИЯ',    color: '#e8b84b', points: 150 },
    { name: 'КОЛЛЕДЖ',     color: '#4f9dd9', points: 120 },
    { name: 'ЛИЦЕЙ',       color: '#a86fc9', points: 200 },
    { name: 'УНИВЕРСИТЕТ', color: '#3fa87a', points: 250 },
    { name: 'ТЕХНИКУМ',    color: '#d96a9a', points: 170 },
    { name: 'АКАДЕМИЯ',    color: '#5d7fd6', points: 220 }
  ];

  function makeBuildings() {
    const buildings = [];
    const startX = 240;
    const endX = W - 20;
    const availW = endX - startX;
    const count = 8;

    let templates = [];
    while (templates.length < count) {
      templates = templates.concat(shuffle(TEMPLATES.slice()));
    }
    templates = templates.slice(0, count);

    let widths = templates.map(() => rand(55, 95));
    let totalW = widths.reduce((s, w) => s + w, 0);
    const minGap = 10;
    const maxTotalW = availW - minGap * (count - 1);

    if (totalW > maxTotalW) {
      const scale = maxTotalW / totalW;
      widths = widths.map(w => w * scale);
      totalW = maxTotalW;
    }

    const gap = (availW - totalW) / (count - 1);

    let x = startX;
    for (let i = 0; i < count; i++) {
      const t = templates[i];
      const w = Math.round(widths[i]);
      const h = Math.round(rand(120, 300));
      const hp = Math.round(80 + h * 0.4);

      buildings.push({
        name: t.name,
        color: t.color,
        points: t.points,
        w, h,
        x: Math.round(x),
        y: GROUND_Y - h,
        hp, maxHp: hp,
        damage: [],
        seed: Math.random() * 1000,
        state: 'intact',
        collapsePieces: null
      });

      x += w + gap;
    }

    return buildings;
  }

  // ──────────────────────────── КРАТЕРЫ ────────────────────────────
  function addCrater(x, damageMul) {
    const isNuclear = damageMul >= 100;
    let width, depth;

    if (isNuclear) {
      width = rand(230, 340);
      depth = rand(38, 52);
    } else {
      const size = Math.min(damageMul, 5);
      width = 34 + size * 20 + rand(-6, 6);
      depth = 9 + size * 5 + rand(-2, 2);
    }

    game.craters.push({
      x: clamp(x + rand(-10, 10), 30, W - 30),
      width,
      depth
    });
  }

  function drawCraters() {
    for (const c of game.craters) {
      const rx = c.width / 2;
      const ry = c.depth;

      // Внутренность кратера (тёмная воронка)
      const grd = ctx.createRadialGradient(
        c.x, GROUND_Y, 2,
        c.x, GROUND_Y, rx
      );
      grd.addColorStop(0,    'rgba(6, 4, 2, 0.98)');
      grd.addColorStop(0.5,  'rgba(18, 12, 6, 0.95)');
      grd.addColorStop(1,    'rgba(40, 28, 16, 0.9)');

      ctx.beginPath();
      ctx.ellipse(c.x, GROUND_Y, rx, ry, 0, 0, Math.PI);
      ctx.fillStyle = grd;
      ctx.fill();

      // Прямоугольник — перекрывает линию земли в месте кратера
      ctx.fillStyle = 'rgba(18, 12, 6, 0.98)';
      ctx.fillRect(c.x - rx, GROUND_Y - 2, c.width, 3);

      // Обод кратера (светлая дуга)
      ctx.strokeStyle = 'rgba(95, 65, 38, 0.85)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.ellipse(c.x, GROUND_Y, rx, ry, 0, 0, Math.PI);
      ctx.stroke();

      // Дополнительная тень внутри
      ctx.strokeStyle = 'rgba(0, 0, 0, 0.55)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.ellipse(c.x, GROUND_Y, rx * 0.88, ry * 0.85, 0, 0, Math.PI);
      ctx.stroke();
    }
  }

  // ──────────────────────────── ЛОГИКА ────────────────────────────
  function resetGame() {
    game.buildings      = makeBuildings();
    game.craters        = [];
    game.score          = 0;
    game.missilesLeft   = MAX_MISSILES;
    game.missile        = null;
    game.trail          = [];
    game.particles      = [];
    game.explosion      = null;
    game.floating       = [];
    game.shake          = 0;
    game.wind           = rand(-1, 1) * 120;
    game.aim            = { angle: -Math.PI / 4, power: 0.75, dragging: false };
    game.phase          = 'aim';
    game.lastResult     = null;
    game.resultTimer    = 0;
    game.selectedMissile = 0;
    game.nuclearActive  = false;
    game.flashTimer     = 0;
    game.shockwave      = null;
    game.shopOpen       = true;
  }

  function fire() {
    if (game.phase !== 'aim' || game.missilesLeft <= 0) return;

    let type = MISSILE_TYPES[game.selectedMissile];
    if (type.cost > game.score) {
      game.selectedMissile = 0;
      type = MISSILE_TYPES[0];
      game.floating.push({
        x: LAUNCHER.x, y: LAUNCHER.y - 80,
        text: 'НЕДОСТАТОЧНО ОЧКОВ',
        life: 1.5, color: '#ff6b6b', size: 16
      });
    }

    game.score -= type.cost;
    game.missilesLeft--;

    const a     = game.aim.angle;
    const p     = game.aim.power;
    const speed = 250 + p * 700;
    const dist  = 55;

    game.missile = {
      x: LAUNCHER.x + Math.cos(a) * dist,
      y: LAUNCHER.y + Math.sin(a) * dist,
      vx: Math.cos(a) * speed,
      vy: Math.sin(a) * speed,
      r: MISSILE_R,
      angle: a,
      type: type
    };

    game.trail      = [];
    game.lastResult = null;
    game.phase      = 'fly';
    game.shake      = 6;
  }

  function nextShot() {
    if (game.missilesLeft <= 0) {
      game.phase     = 'gameover';
      game.explosion = null;
      return;
    }
    game.missile      = null;
    game.trail        = [];
    game.explosion    = null;
    game.lastResult   = null;
    game.wind         = rand(-1, 1) * 120;
    game.phase        = 'aim';
    game.aim.dragging = false;
  }

  function boom(x, y, scale) {
    scale = scale || 1;
    game.explosion = { x, y, max: 92 * scale, life: 0.55 + scale * 0.15, dur: 0.55 + scale * 0.15 };
    game.shake = Math.max(game.shake, 16 * scale);

    const colors = ['#ffd166', '#ff8c42', '#ff4d4d', '#ffe9a8', '#9aa5b1'];
    const count = Math.round(48 * scale);
    for (let i = 0; i < count; i++) {
      const a  = Math.random() * Math.PI * 2;
      const sp = rand(60, 430) * scale;
      game.particles.push({
        x, y,
        vx: Math.cos(a) * sp,
        vy: Math.sin(a) * sp - 90,
        life: rand(0.4, 1.15),
        maxLife: 1.15,
        size: rand(2, 6) * Math.sqrt(scale),
        color: colors[Math.floor(Math.random() * colors.length)]
      });
    }
  }

  // ──────────────────────────── ЯДЕРНЫЙ ГРИБ ────────────────────────────
  function spawnMushroomCloud(x, y) {
    const palette = ['#ffd166', '#ff8c42', '#ffe9a8', '#ffdd44', '#ffffff', '#ffaa55'];

    // Ножка гриба — вертикальный столб
    for (let i = 0; i < 55; i++) {
      const angle = rand(-0.12, 0.12);
      const speed = rand(160, 260);
      game.particles.push({
        x: x + rand(-10, 10),
        y: y - rand(0, 30),
        vx: Math.sin(angle) * speed * 0.3,
        vy: -speed,
        life: rand(3.5, 5.0),
        maxLife: 5.0,
        size: rand(15, 28),
        color: palette[Math.floor(Math.random() * palette.length)],
        isMushroom: true,
        isStem: true,
        gravity: -5
      });
    }

    // Шапка гриба — широкий диск вверху
    for (let i = 0; i < 130; i++) {
      const angle = rand(0, Math.PI * 2);
      const radius = rand(20, 90);
      const speed = rand(50, 190);
      game.particles.push({
        x: x + Math.cos(angle) * radius * 0.4,
        y: y - 200 - rand(0, 70),
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed * 0.25 - rand(10, 50),
        life: rand(3.5, 5.2),
        maxLife: 5.2,
        size: rand(20, 42),
        color: palette[Math.floor(Math.random() * palette.length)],
        isMushroom: true,
        isCap: true,
        gravity: -3
      });
    }

    // Яркое ядро вспышки у основания
    for (let i = 0; i < 25; i++) {
      game.particles.push({
        x: x + rand(-30, 30),
        y: y - rand(0, 40),
        vx: rand(-110, 110),
        vy: rand(-160, -50),
        life: rand(0.5, 1.2),
        maxLife: 1.2,
        size: rand(20, 35),
        color: i % 2 === 0 ? '#ffffff' : '#fff5a0',
        isMushroom: true,
        isCore: true
      });
    }

    // Разлетающиеся обломки
    for (let i = 0; i < 40; i++) {
      const angle = rand(-Math.PI * 0.85, -Math.PI * 0.15);
      const speed = rand(200, 450);
      game.particles.push({
        x, y,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed,
        life: rand(1.5, 2.8),
        maxLife: 2.8,
        size: rand(3, 7),
        color: '#3a2a20',
        isDebris: true
      });
    }
  }

  // ──────────────────────────── РАЗРУШЕНИЕ ────────────────────────────
  function createCollapsePieces(b) {
    const pieces = [];
    const chunkW = 14;
    const chunkH = 16;
    const cols = Math.ceil(b.w / chunkW);
    const rows = Math.ceil(b.h / chunkH);

    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        if (Math.random() < 0.25) continue;

        const px = b.x + c * chunkW + chunkW / 2;
        const py = b.y + r * chunkH + chunkH / 2;

        pieces.push({
          x: px, y: py,
          w: chunkW, h: chunkH,
          vx: (px - b.x - b.w / 2) * 1.5 + rand(-30, 30),
          vy: rand(-100, -20),
          rot: 0,
          vrot: rand(-10, 10),
          color: b.color,
          life: 2.5 + Math.random() * 1.5,
          alpha: 1
        });
      }
    }
    return pieces;
  }

  function updateCollapse(dt) {
    for (const b of game.buildings) {
      if (b.state !== 'collapsing' || !b.collapsePieces) continue;

      for (const p of b.collapsePieces) {
        p.vy += GRAVITY * 0.6 * dt;
        p.x  += p.vx * dt;
        p.y  += p.vy * dt;
        p.rot += p.vrot * dt;
        p.life -= dt;

        if (p.y + p.h / 2 > GROUND_Y) {
          p.y = GROUND_Y - p.h / 2;
          p.vy *= -0.25;
          p.vx *= 0.6;
          p.vrot *= 0.4;
          if (Math.abs(p.vy) < 60) p.vy = 0;
        }

        p.alpha = clamp(p.life / 1.0, 0, 1);
      }

      b.collapsePieces = b.collapsePieces.filter(p => p.life > 0);

      if (b.collapsePieces.length === 0) {
        b.state = 'destroyed';
        b.collapsePieces = null;
      }
    }
  }

  // ──────────────────────────── ЯДЕРНЫЙ УДАР ────────────────────────────
  function handleNuclearDetonation(x, y) {
    let totalPts = 0;

    for (const b of game.buildings) {
      if (b.state === 'intact') {
        totalPts += b.points;
        b.hp = 0;
        b.state = 'collapsing';
        b.collapsePieces = createCollapsePieces(b);
      }
    }

    game.score += totalPts;
    game.nuclearActive = true;
    game.flashTimer = 0.7;
    game.shockwave = { x, y, radius: 0, maxRadius: 950, life: 2.0, maxLife: 2.0 };
    game.shake = 34;
    game.missilesLeft = 0;

    // ОГРОМНЫЙ КРАТЕР
    addCrater(x, 100);

    game.floating.push({
      x, y: y - 40,
      text: 'ЯДЕРНЫЙ УДАР! +' + totalPts,
      life: 3.2, color: '#ffdd44', size: 46
    });

    boom(x, y, 4.5);
    spawnMushroomCloud(x, y);

    game.lastResult = {
      hit: true,
      destroyed: true,
      nuclear: true,
      points: totalPts,
      name: 'ЯДЕРНАЯ БОМБА'
    };

    game.phase = 'result';
    game.resultTimer = 4.0;
  }

  // ──────────────────────────── ПОПАДАНИЯ ────────────────────────────
  function doImpact(b) {
    const m = game.missile;
    if (!m) return;

    const type = m.type;
    const hitX = m.x;
    const hitY = m.y;

    if (type.id === 'nuclear') {
      game.missile = null;
      handleNuclearDetonation(hitX, hitY);
      return;
    }

    const baseDmg = 100 + Math.random() * 80;
    const dmg = baseDmg * type.damageMul;
    b.hp -= dmg;

    const relY = clamp((GROUND_Y - hitY) / b.h, 0, 1);
    const centerX = b.x + b.w / 2;
    const acc = clamp(1 - Math.abs(hitX - centerX) / (b.w / 2), 0, 1);

    const basePts = Math.round(30 + acc * 60 + relY * 40);
    let totalPts = basePts;
    let destroyed = false;

    if (b.hp <= 0 && b.state !== 'collapsing') {
      destroyed = true;
      totalPts += b.points;
      b.hp = 0;
      b.state = 'collapsing';
      b.collapsePieces = createCollapsePieces(b);
    }

    game.score += totalPts;
    b.damage.push({ x: hitX, y: hitY, r: (20 + Math.random() * 10) * type.explosionMul });

    // КРАТЕР у основания здания
    addCrater(hitX, type.damageMul);

    if (destroyed) {
      game.floating.push({
        x: hitX, y: hitY - 28,
        text: 'РАЗРУШЕНО! +' + totalPts,
        life: 2.0, color: '#ffd166', size: 34
      });
      boom(hitX, hitY, 1.5 * type.explosionMul);
    } else {
      game.floating.push({
        x: hitX, y: hitY - 20,
        text: '+' + totalPts,
        life: 1.5, color: '#ffd166', size: 28
      });
      boom(hitX, hitY, type.explosionMul);
    }

    game.lastResult = {
      hit: true,
      destroyed: destroyed,
      points: totalPts,
      name: b.name
    };

    game.missile = null;
    game.phase = 'result';
    game.resultTimer = destroyed ? 2.2 : 1.5;
  }

  function doMiss(x, y, ground) {
    const m = game.missile;

    if (m && m.type.id === 'nuclear') {
      game.missile = null;
      handleNuclearDetonation(x, Math.max(0, y));
      return;
    }

    const dmgMul = m ? m.type.damageMul : 1;

    if (game.missile) game.missile = null;

    game.phase = 'result';
    game.resultTimer = 1.25;
    game.lastResult = { hit: false };

    if (ground) {
      // КРАТЕР на месте падения
      addCrater(x, dmgMul);
      boom(x, y, 1);
      game.floating.push({
        x, y: y - 22, text: '0', life: 1.2, color: '#ff6b6b', size: 32
      });
    }
  }

  function checkCollision() {
    const m = game.missile;
    if (!m) return false;

    for (const b of game.buildings) {
      if (b.state === 'destroyed' || b.state === 'collapsing') continue;

      if (m.x + m.r > b.x && m.x - m.r < b.x + b.w &&
          m.y + m.r > b.y && m.y - m.r < b.y + b.h) {
        doImpact(b);
        return true;
      }
    }

    if (m.y + m.r >= GROUND_Y) {
      doMiss(m.x, GROUND_Y, true);
      return true;
    }

    if (m.x > W + 100 || m.x < -100 || m.y < -1000) {
      doMiss(m.x, m.y, false);
      return true;
    }

    return false;
  }

  // ──────────────────────────── UPDATE ────────────────────────────
  function update(dt) {
    for (const c of clouds) {
      c.x += c.v * dt;
      if (c.x > W + 160) c.x = -160;
    }

    if (game.shake > 0) game.shake = Math.max(0, game.shake - dt * 70);
    if (game.flashTimer > 0) game.flashTimer = Math.max(0, game.flashTimer - dt);

    if (game.shockwave) {
      game.shockwave.life -= dt;
      game.shockwave.radius = game.shockwave.maxRadius *
        (1 - game.shockwave.life / game.shockwave.maxLife);
      if (game.shockwave.life <= 0) game.shockwave = null;
    }

    for (let i = game.floating.length - 1; i >= 0; i--) {
      const f = game.floating[i];
      f.life -= dt;
      f.y -= 46 * dt;
      if (f.life <= 0) game.floating.splice(i, 1);
    }

    for (let i = game.particles.length - 1; i >= 0; i--) {
      const p = game.particles[i];

      if (p.isMushroom) {
        if (p.isCore) {
          p.vx *= 0.92;
          p.vy *= 0.92;
        } else if (p.isStem) {
          p.vy += (p.gravity || -5) * dt;
          p.vx *= 0.97;
          p.vy *= 0.99;
        } else if (p.isCap) {
          p.vx *= 0.96;
          p.vy *= 0.94;
          p.vy += (p.gravity || -3) * dt;
        }
      } else {
        p.vy += 520 * dt;
        p.vx *= 0.985;
      }

      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.life -= dt;
      if (p.life <= 0) game.particles.splice(i, 1);
    }

    if (game.explosion) {
      game.explosion.life -= dt;
      if (game.explosion.life <= 0) game.explosion = null;
    }

    updateCollapse(dt);

    if (game.phase === 'fly' && game.missile) {
      const m = game.missile;
      const steps = 6;
      const h = dt / steps;

      for (let i = 0; i < steps; i++) {
        if (game.phase !== 'fly') break;

        m.vy += GRAVITY * h;
        m.vx += game.wind * h;

        if (keys['KeyA'] || keys['ArrowLeft'])  m.vx -= STEER_X * h;
        if (keys['KeyD'] || keys['ArrowRight']) m.vx += STEER_X * h;
        if (keys['KeyW'] || keys['ArrowUp'])    m.vy -= STEER_UP * h;
        if (keys['KeyS'] || keys['ArrowDown'])  m.vy += STEER_DOWN * h;

        m.x += m.vx * h;
        m.y += m.vy * h;

        if (checkCollision()) break;
      }

      if (game.phase === 'fly' && game.missile) {
        m.angle = Math.atan2(m.vy, m.vx);
        game.trail.push({ x: m.x, y: m.y });
        if (game.trail.length > 80) game.trail.shift();
      }
    } else if (game.phase === 'result') {
      game.resultTimer -= dt;
      if (game.resultTimer <= 0) nextShot();
    }
  }

  // ──────────────────────────── ОТРИСОВКА ────────────────────────────
  function drawSky() {
    const g = ctx.createLinearGradient(0, 0, 0, GROUND_Y);
    g.addColorStop(0,    '#0a1730');
    g.addColorStop(0.45, '#274b78');
    g.addColorStop(1,    '#7ba7c9');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H);

    for (const s of stars) {
      ctx.globalAlpha = s.a;
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(s.x, s.y, s.r, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  }

  function drawClouds() {
    ctx.fillStyle = 'rgba(190,215,240,0.13)';
    for (const c of clouds) {
      const s = c.s;
      ctx.beginPath();
      ctx.ellipse(c.x,          c.y,          46 * s, 17 * s, 0, 0, Math.PI * 2);
      ctx.ellipse(c.x + 38 * s, c.y + 6 * s,  34 * s, 14 * s, 0, 0, Math.PI * 2);
      ctx.ellipse(c.x - 40 * s, c.y + 8 * s,  30 * s, 12 * s, 0, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  function drawBgCity() {
    for (let i = 0; i < bgCity.length; i++) {
      const b = bgCity[i];
      const shade = 10 + (i % 3) * 4;
      ctx.fillStyle = 'rgba(' + shade + ',' + (shade + 10) + ',' + (shade + 30) + ',0.92)';
      ctx.fillRect(b.x, GROUND_Y - b.h, b.w, b.h);
    }
  }

  function drawHills() {
    ctx.fillStyle = '#123252';
    ctx.beginPath();
    ctx.moveTo(0, GROUND_Y);
    for (let x = 0; x <= W; x += 20) {
      const y = GROUND_Y - 62 - Math.sin(x * 0.004) * 36 - Math.sin(x * 0.011) * 18;
      ctx.lineTo(x, y);
    }
    ctx.lineTo(W, GROUND_Y);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = '#0c2238';
    ctx.beginPath();
    ctx.moveTo(0, GROUND_Y);
    for (let x = 0; x <= W; x += 20) {
      const y = GROUND_Y - 32 - Math.sin(x * 0.007 + 1.5) * 22;
      ctx.lineTo(x, y);
    }
    ctx.lineTo(W, GROUND_Y);
    ctx.closePath();
    ctx.fill();
  }

  function drawGround() {
    const g = ctx.createLinearGradient(0, GROUND_Y, 0, H);
    if (game.nuclearActive) {
      g.addColorStop(0, '#4a3220');
      g.addColorStop(1, '#1f1208');
    } else {
      g.addColorStop(0, '#2f4d2f');
      g.addColorStop(1, '#132218');
    }
    ctx.fillStyle = g;
    ctx.fillRect(0, GROUND_Y, W, H - GROUND_Y);

    ctx.strokeStyle = game.nuclearActive ? '#6a4a2a' : '#3f6f3f';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(0, GROUND_Y);
    ctx.lineTo(W, GROUND_Y);
    ctx.stroke();

    // КРАТЕРЫ — рисуются поверх земли
    drawCraters();
  }

  function drawCollapsePieces(b) {
    if (!b.collapsePieces) return;

    for (const p of b.collapsePieces) {
      ctx.save();
      ctx.translate(p.x, p.y);
      ctx.rotate(p.rot);
      ctx.globalAlpha = p.alpha;
      ctx.fillStyle = p.color;
      ctx.fillRect(-p.w / 2, -p.h / 2, p.w, p.h);
      ctx.fillStyle = 'rgba(0,0,0,0.28)';
      ctx.fillRect(-p.w / 2, p.h / 2 - 2, p.w, 2);
      ctx.restore();
    }
    ctx.globalAlpha = 1;
  }

  function drawBuildings() {
    for (const b of game.buildings) {
      if (b.state === 'destroyed') continue;

      if (b.state === 'collapsing') {
        drawCollapsePieces(b);
        continue;
      }

      ctx.fillStyle = 'rgba(0,0,0,0.35)';
      ctx.beginPath();
      ctx.ellipse(b.x + b.w / 2, GROUND_Y + 7, b.w * 0.62, 11, 0, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = b.color;
      ctx.fillRect(b.x, b.y, b.w, b.h);

      ctx.fillStyle = 'rgba(0,0,0,0.18)';
      ctx.fillRect(b.x + b.w - 14, b.y, 14, b.h);
      ctx.fillStyle = 'rgba(255,255,255,0.12)';
      ctx.fillRect(b.x, b.y, 7, b.h);

      ctx.fillStyle = 'rgba(0,0,0,0.30)';
      ctx.fillRect(b.x - 4, b.y - 9, b.w + 8, 11);
      ctx.fillStyle = 'rgba(255,255,255,0.16)';
      ctx.fillRect(b.x - 4, b.y - 12, b.w + 8, 3);

      const padX = 10, winW = 12, winH = 16, gapX = 7, gapY = 10;
      const usableW = b.w - padX * 2;
      const cols = Math.max(1, Math.floor((usableW + gapX) / (winW + gapX)));
      const gridW = cols * winW + (cols - 1) * gapX;
      const startX = b.x + (b.w - gridW) / 2;
      const topY = b.y + 20;
      const rows = Math.max(1, Math.floor((b.h - 32) / (winH + gapY)));

      for (let r = 0; r < rows; r++) {
        for (let c = 0; c < cols; c++) {
          const wx = startX + c * (winW + gapX);
          const wy = topY + r * (winH + gapY);
          const lit = hash(b.seed + r * 31 + c * 7) > 0.55;
          ctx.fillStyle = lit ? '#ffe9a0' : '#22384f';
          ctx.fillRect(wx, wy, winW, winH);
          ctx.fillStyle = 'rgba(0,0,0,0.25)';
          ctx.fillRect(wx, wy + winH - 2, winW, 2);
        }
      }

      ctx.font = 'bold 11px "Segoe UI", Arial';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      const tw = ctx.measureText(b.name).width;
      ctx.fillStyle = 'rgba(8,14,26,0.88)';
      roundRect(b.x + b.w / 2 - tw / 2 - 8, b.y - 36, tw + 16, 19, 5);
      ctx.fill();
      ctx.strokeStyle = 'rgba(140,190,255,0.45)';
      ctx.lineWidth = 1.5;
      ctx.stroke();
      ctx.fillStyle = '#cfe3ff';
      ctx.fillText(b.name, b.x + b.w / 2, b.y - 26);

      if (b.damage.length) {
        ctx.save();
        ctx.beginPath();
        ctx.rect(b.x, b.y, b.w, b.h);
        ctx.clip();
        for (const d of b.damage) {
          const g = ctx.createRadialGradient(d.x, d.y, 2, d.x, d.y, d.r);
          g.addColorStop(0,    'rgba(15,15,20,0.95)');
          g.addColorStop(0.55, 'rgba(35,28,26,0.75)');
          g.addColorStop(1,    'rgba(35,28,26,0)');
          ctx.fillStyle = g;
          ctx.beginPath();
          ctx.arc(d.x, d.y, d.r, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.restore();
      }

      if (b.hp < b.maxHp) {
        const ratio = clamp(b.hp / b.maxHp, 0, 1);
        const barW = b.w - 16;
        const barX = b.x + 8;
        const barY = b.y + 6;
        ctx.fillStyle = 'rgba(0,0,0,0.6)';
        ctx.fillRect(barX, barY, barW, 5);
        ctx.fillStyle = ratio > 0.5 ? '#8fe3b0' : (ratio > 0.25 ? '#ffb84d' : '#ff6b6b');
        ctx.fillRect(barX, barY, barW * ratio, 5);
      }
    }
  }

  function drawLauncher() {
    const x = LAUNCHER.x;
    const y = GROUND_Y;

    ctx.fillStyle = '#1b2733';
    ctx.beginPath(); ctx.arc(x - 42, y - 11, 12, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.arc(x + 42, y - 11, 12, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#3a4a5a';
    ctx.beginPath(); ctx.arc(x - 42, y - 11, 5, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.arc(x + 42, y - 11, 5, 0, Math.PI * 2); ctx.fill();

    ctx.fillStyle = '#3b4a5a';
    roundRect(x - 62, y - 48, 124, 36, 7);
    ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.10)';
    roundRect(x - 62, y - 48, 124, 10, 7);
    ctx.fill();

    ctx.save();
    ctx.translate(x, y - 54);
    ctx.rotate(game.aim.angle);

    ctx.fillStyle = '#6b7c8f';
    roundRect(0, -9, 70, 18, 6);
    ctx.fill();

    ctx.fillStyle = '#8fa3b8';
    roundRect(60, -11, 15, 22, 5);
    ctx.fill();

    ctx.fillStyle = 'rgba(255,255,255,0.18)';
    roundRect(0, -9, 70, 5, 6);
    ctx.fill();

    ctx.restore();

    ctx.fillStyle = '#4a5a6b';
    ctx.beginPath(); ctx.arc(x, y - 54, 11, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#6b7c8f';
    ctx.beginPath(); ctx.arc(x, y - 54, 5, 0, Math.PI * 2); ctx.fill();
  }

  function drawAim() {
    if (game.phase !== 'aim') return;

    const a = game.aim.angle;
    const p = game.aim.power;
    const len = 70 + p * 150;

    const x1 = LAUNCHER.x + Math.cos(a) * 58;
    const y1 = LAUNCHER.y + Math.sin(a) * 58;
    const x2 = LAUNCHER.x + Math.cos(a) * len;
    const y2 = LAUNCHER.y + Math.sin(a) * len;

    ctx.save();
    ctx.setLineDash([9, 9]);
    ctx.lineDashOffset = -(performance.now() / 45) % 18;
    ctx.strokeStyle = 'rgba(255,215,120,0.9)';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(x1, y1);
    ctx.lineTo(x2, y2);
    ctx.stroke();
    ctx.setLineDash([]);

    const ang = Math.atan2(y2 - y1, x2 - x1);
    ctx.translate(x2, y2);
    ctx.rotate(ang);
    ctx.fillStyle = 'rgba(255,215,120,0.95)';
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(-14, -7);
    ctx.lineTo(-14, 7);
    ctx.closePath();
    ctx.fill();
    ctx.restore();

    const bx = 22, by = GROUND_Y - 30, bw = 150, bh = 12;
    ctx.fillStyle = 'rgba(8,14,26,0.75)';
    roundRect(bx, by, bw, bh, 6);
    ctx.fill();
    ctx.fillStyle = p > 0.8 ? '#ff8c42' : '#8fe3b0';
    roundRect(bx + 2, by + 2, (bw - 4) * p, bh - 4, 4);
    ctx.fill();
    ctx.strokeStyle = 'rgba(140,190,255,0.5)';
    ctx.lineWidth = 1.5;
    roundRect(bx, by, bw, bh, 6);
    ctx.stroke();
  }

  function drawTrailAndMissile() {
    const m = game.missile;
    if (!m || game.phase !== 'fly') return;

    for (let i = 0; i < game.trail.length; i++) {
      const t = game.trail[i];
      const a = (i / game.trail.length) * 0.45;
      const color = m.type.id === 'nuclear'
        ? 'rgba(255,230,120,' + a + ')'
        : 'rgba(255,180,90,' + a + ')';
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.arc(t.x, t.y, 2 + a * 7, 0, Math.PI * 2);
      ctx.fill();
    }

    if (m.type.id === 'nuclear') {
      const pulse = 0.6 + 0.4 * Math.sin(performance.now() / 120);
      const grd = ctx.createRadialGradient(m.x, m.y, 0, m.x, m.y, 40);
      grd.addColorStop(0, 'rgba(255,235,120,' + (0.5 * pulse) + ')');
      grd.addColorStop(1, 'rgba(255,235,120,0)');
      ctx.fillStyle = grd;
      ctx.beginPath();
      ctx.arc(m.x, m.y, 40, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.save();
    ctx.translate(m.x, m.y);
    ctx.rotate(m.angle);

    const scale = m.type.id === 'nuclear' ? 1.5
                : m.type.id === 'heavy'   ? 1.25
                : m.type.id === 'enhanced'? 1.1
                : 1.0;
    ctx.scale(scale, scale);

    const f = 16 + Math.random() * 14;
    const grd = ctx.createLinearGradient(-14, 0, -14 - f, 0);
    if (m.type.id === 'nuclear') {
      grd.addColorStop(0, 'rgba(255,255,200,0.98)');
      grd.addColorStop(0.5, 'rgba(255,220,90,0.8)');
      grd.addColorStop(1, 'rgba(255,150,40,0)');
    } else if (m.type.id === 'heavy') {
      grd.addColorStop(0, 'rgba(255,220,100,0.95)');
      grd.addColorStop(0.5, 'rgba(255,100,40,0.75)');
      grd.addColorStop(1, 'rgba(255,30,10,0)');
    } else {
      grd.addColorStop(0, 'rgba(255,225,130,0.95)');
      grd.addColorStop(0.5, 'rgba(255,140,40,0.7)');
      grd.addColorStop(1, 'rgba(255,60,10,0)');
    }
    ctx.fillStyle = grd;
    ctx.beginPath();
    ctx.moveTo(-14, -5);
    ctx.lineTo(-14 - f, 0);
    ctx.lineTo(-14, 5);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = m.type.id === 'nuclear' ? '#665500' : '#c0392b';
    ctx.beginPath();
    ctx.moveTo(-12, -6); ctx.lineTo(-23, -13); ctx.lineTo(-12, -1);
    ctx.closePath(); ctx.fill();
    ctx.beginPath();
    ctx.moveTo(-12, 6); ctx.lineTo(-23, 13); ctx.lineTo(-12, 1);
    ctx.closePath(); ctx.fill();

    ctx.fillStyle = m.type.id === 'nuclear' ? '#e8d878' : '#e8eef5';
    roundRect(-14, -6, 26, 12, 5);
    ctx.fill();

    ctx.fillStyle = m.type.id === 'nuclear' ? '#8a7020' : '#d94f4f';
    ctx.beginPath();
    ctx.moveTo(11, -6);
    ctx.lineTo(22, 0);
    ctx.lineTo(11, 6);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = m.type.id === 'nuclear' ? '#ffe580' : '#7fc4ff';
    ctx.beginPath();
    ctx.arc(2, 0, 3, 0, Math.PI * 2);
    ctx.fill();

    ctx.restore();
  }

  function drawParticles() {
    for (const p of game.particles) {
      const a = clamp(p.life / p.maxLife, 0, 1);
      ctx.globalAlpha = a;
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.size * a, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  }

  function drawExplosion() {
    const e = game.explosion;
    if (!e) return;

    const k = clamp(e.life / e.dur, 0, 1);
    const r = Math.max(1, e.max * (1 - k));

    const g = ctx.createRadialGradient(e.x, e.y, 0, e.x, e.y, r);
    g.addColorStop(0,   'rgba(255,245,200,' + k + ')');
    g.addColorStop(0.4, 'rgba(255,150,50,' + (k * 0.8) + ')');
    g.addColorStop(1,   'rgba(255,60,10,0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(e.x, e.y, r, 0, Math.PI * 2);
    ctx.fill();

    ctx.strokeStyle = 'rgba(255,220,150,' + (k * 0.6) + ')';
    ctx.lineWidth = 3 * k + 1;
    ctx.beginPath();
    ctx.arc(e.x, e.y, e.max * (1 - k) * 1.35, 0, Math.PI * 2);
    ctx.stroke();
  }

  function drawShockwave() {
    const s = game.shockwave;
    if (!s) return;

    const k = clamp(s.life / s.maxLife, 0, 1);

    ctx.strokeStyle = 'rgba(255, 240, 180, ' + (k * 0.9) + ')';
    ctx.lineWidth = 6 * k + 2;
    ctx.beginPath();
    ctx.arc(s.x, s.y, s.radius, 0, Math.PI * 2);
    ctx.stroke();

    ctx.strokeStyle = 'rgba(255, 200, 100, ' + (k * 0.5) + ')';
    ctx.lineWidth = 12 * k + 2;
    ctx.beginPath();
    ctx.arc(s.x, s.y, s.radius * 0.85, 0, Math.PI * 2);
    ctx.stroke();
  }

  function drawFloating() {
    for (const f of game.floating) {
      const a = clamp(f.life / 1.2, 0, 1);
      ctx.globalAlpha = a;
      ctx.font = 'bold ' + f.size + 'px "Segoe UI", Arial';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.lineWidth = 5;
      ctx.strokeStyle = 'rgba(0,0,0,0.6)';
      ctx.strokeText(f.text, f.x, f.y);
      ctx.fillStyle = f.color;
      ctx.fillText(f.text, f.x, f.y);
    }
    ctx.globalAlpha = 1;
  }

  function drawNuclearAtmosphere() {
    if (!game.nuclearActive) return;

    ctx.fillStyle = 'rgba(80, 210, 170, 0.18)';
    ctx.fillRect(0, 0, W, GROUND_Y);

    const g = ctx.createLinearGradient(0, 0, 0, GROUND_Y);
    g.addColorStop(0,   'rgba(100, 230, 180, 0.22)');
    g.addColorStop(0.5, 'rgba(80, 200, 160, 0.14)');
    g.addColorStop(1,   'rgba(60, 160, 120, 0.08)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, GROUND_Y);
  }

  function drawWhiteFlash() {
    if (game.flashTimer <= 0) return;
    const alpha = Math.min(1, game.flashTimer / 0.4);
    ctx.fillStyle = 'rgba(255, 255, 255, ' + (alpha * 0.85) + ')';
    ctx.fillRect(0, 0, W, H);
  }

  // ──────────────────────────── HUD ────────────────────────────
  function drawHUD() {
    ctx.fillStyle = 'rgba(8,16,28,0.72)';
    roundRect(18, 16, 230, 56, 12);
    ctx.fill();
    ctx.strokeStyle = 'rgba(120,180,255,0.35)';
    ctx.lineWidth = 1.5;
    ctx.stroke();

    ctx.fillStyle = '#8fb8e8';
    ctx.font = 'bold 13px "Segoe UI", Arial';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText('ОЧКИ', 34, 32);

    ctx.fillStyle = '#ffd166';
    ctx.font = 'bold 26px "Segoe UI", Arial';
    ctx.fillText(String(game.score), 34, 54);

    ctx.fillStyle = 'rgba(8,16,28,0.72)';
    roundRect(W - 260, 16, 242, 56, 12);
    ctx.fill();
    ctx.strokeStyle = 'rgba(120,180,255,0.35)';
    ctx.stroke();

    ctx.fillStyle = '#8fb8e8';
    ctx.font = 'bold 13px "Segoe UI", Arial';
    ctx.textAlign = 'right';
    ctx.fillText('РАКЕТЫ  ' + game.missilesLeft + '/' + MAX_MISSILES, W - 34, 32);

    for (let i = 0; i < MAX_MISSILES; i++) {
      const ix = W - 44 - i * MISSILE_HUD_STEP;
      const iy = 54;
      const active = i < game.missilesLeft;
      ctx.globalAlpha = active ? 1 : 0.22;
      ctx.fillStyle = active ? '#e8eef5' : '#5a6a7a';
      roundRect(ix - 10, iy - 4, 14, 8, 3);
      ctx.fill();
      ctx.fillStyle = active ? '#d94f4f' : '#5a6a7a';
      ctx.beginPath();
      ctx.moveTo(ix + 4, iy - 4);
      ctx.lineTo(ix + 9, iy);
      ctx.lineTo(ix + 4, iy + 4);
      ctx.closePath();
      ctx.fill();
    }
    ctx.globalAlpha = 1;

    const wx = W / 2;
    ctx.fillStyle = 'rgba(8,16,28,0.72)';
    roundRect(wx - 95, 16, 190, 42, 12);
    ctx.fill();
    ctx.strokeStyle = 'rgba(120,180,255,0.35)';
    ctx.stroke();

    ctx.fillStyle = '#8fb8e8';
    ctx.font = 'bold 12px "Segoe UI", Arial';
    ctx.textAlign = 'left';
    ctx.fillText('ВЕТЕР', wx - 78, 31);

    const strength = Math.min(5, Math.round(Math.abs(game.wind) / 26));
    const dir = game.wind >= 0 ? '→' : '←';
    ctx.fillStyle = Math.abs(game.wind) > 70 ? '#ff8c42' : '#8fe3b0';
    ctx.font = 'bold 17px "Segoe UI", Arial';
    ctx.fillText(dir.repeat(Math.max(1, strength)), wx - 78, 47);

    if (game.phase === 'fly') {
      const cx = W / 2;
      ctx.fillStyle = 'rgba(8,16,28,0.78)';
      roundRect(cx - 170, 78, 340, 44, 12);
      ctx.fill();
      ctx.strokeStyle = 'rgba(120,180,255,0.45)';
      ctx.stroke();

      ctx.fillStyle = '#cfe3ff';
      ctx.font = 'bold 13px "Segoe UI", Arial';
      ctx.textAlign = 'center';
      ctx.fillText('W/S — вверх/вниз   ·   A/D — влево/вправо', cx, 93);
      ctx.fillStyle = '#8fb8e8';
      ctx.font = '12px "Segoe UI", Arial';
      ctx.fillText('управляй ракетой в полёте', cx, 111);
    }
  }

  // ──────────────────────────── МАГАЗИН ────────────────────────────
  function drawShop() {
    if (!game.shopOpen) {
      const bx = 20, by = 584, bw = 130, bh = 28;
      ctx.fillStyle = 'rgba(8, 14, 26, 0.9)';
      roundRect(bx, by, bw, bh, 8);
      ctx.fill();
      ctx.strokeStyle = 'rgba(255, 215, 100, 0.9)';
      ctx.lineWidth = 2;
      roundRect(bx, by, bw, bh, 8);
      ctx.stroke();
      ctx.fillStyle = '#ffd166';
      ctx.font = 'bold 13px "Segoe UI", Arial';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('МАГАЗИН [B]', bx + bw / 2, by + bh / 2);
      return;
    }

    ctx.fillStyle = 'rgba(16, 32, 56, 0.96)';
    roundRect(SHOP.x, SHOP.y, SHOP.w, SHOP.h, 10);
    ctx.fill();

    ctx.strokeStyle = 'rgba(255, 215, 100, 0.9)';
    ctx.lineWidth = 2;
    roundRect(SHOP.x, SHOP.y, SHOP.w, SHOP.h, 10);
    ctx.stroke();

    ctx.save();
    ctx.translate(SHOP.x - 12, SHOP.y + SHOP.h / 2);
    ctx.rotate(-Math.PI / 2);
    ctx.fillStyle = '#ffd166';
    ctx.font = 'bold 13px "Segoe UI", Arial';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('МАГАЗИН', 0, 0);
    ctx.restore();

    for (let i = 0; i < MISSILE_TYPES.length; i++) {
      const t = MISSILE_TYPES[i];
      const bx = SHOP.x + 8 + i * (SHOP_BTN_W + SHOP_BTN_GAP);
      const by = SHOP.y + 6;
      const selected = i === game.selectedMissile;
      const affordable = game.score >= t.cost;
      const isNuclear = t.id === 'nuclear';

      if (selected) {
        ctx.fillStyle = 'rgba(255, 200, 60, 0.4)';
      } else if (isNuclear && affordable) {
        ctx.fillStyle = 'rgba(255, 60, 40, 0.4)';
      } else if (!affordable) {
        ctx.fillStyle = 'rgba(40, 50, 65, 0.7)';
      } else {
        ctx.fillStyle = 'rgba(50, 90, 140, 0.7)';
      }
      roundRect(bx, by, SHOP_BTN_W, SHOP_BTN_H, 6);
      ctx.fill();

      if (selected) {
        ctx.strokeStyle = '#ffd166';
        ctx.lineWidth = 2.5;
      } else if (isNuclear && affordable) {
        ctx.strokeStyle = '#ff6b3d';
        ctx.lineWidth = 1.5;
      } else if (affordable) {
        ctx.strokeStyle = 'rgba(140, 200, 255, 0.8)';
        ctx.lineWidth = 1.5;
      } else {
        ctx.strokeStyle = 'rgba(90, 110, 130, 0.5)';
        ctx.lineWidth = 1;
      }
      roundRect(bx, by, SHOP_BTN_W, SHOP_BTN_H, 6);
      ctx.stroke();

      ctx.fillStyle = selected ? '#ffd166' : (affordable ? '#8fb8e8' : '#6a7a8a');
      ctx.beginPath();
      ctx.arc(bx + 14, by + 16, 9, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#0d1a30';
      ctx.font = 'bold 11px "Segoe UI", Arial';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(String(i + 1), bx + 14, by + 17);

      ctx.fillStyle = selected ? '#ffffff' : (affordable ? '#e8f0ff' : '#7a8a9a');
      ctx.font = 'bold 12px "Segoe UI", Arial';
      ctx.textAlign = 'left';
      ctx.fillText(t.name, bx + 28, by + 11);

      const costText = t.cost === 0 ? '∞ бесплатно' : String(t.cost) + ' очков';
      ctx.fillStyle = affordable ? '#8fe3b0' : '#ff6b6b';
      ctx.font = 'bold 11px "Segoe UI", Arial';
      ctx.fillText(costText, bx + 28, by + 24);

      if (selected) {
        ctx.fillStyle = '#ffd166';
        ctx.font = 'bold 9px "Segoe UI", Arial';
        ctx.textAlign = 'right';
        ctx.fillText('✓ ВЫБРАНО', bx + SHOP_BTN_W - 5, by + 24);
      }
    }
  }

  function isInShop(px, py) {
    return px >= SHOP.x && px <= SHOP.x + SHOP.w &&
           py >= SHOP.y && py <= SHOP.y + SHOP.h;
  }

  function handleShopClick(px, py) {
    for (let i = 0; i < MISSILE_TYPES.length; i++) {
      const bx = SHOP.x + 8 + i * (SHOP_BTN_W + SHOP_BTN_GAP);
      const by = SHOP.y + 6;

      if (px >= bx && px <= bx + SHOP_BTN_W &&
          py >= by && py <= by + SHOP_BTN_H) {
        const t = MISSILE_TYPES[i];
        if (game.score >= t.cost) {
          game.selectedMissile = i;
        } else {
          game.floating.push({
            x: bx + SHOP_BTN_W / 2,
            y: by - 12,
            text: 'НЕДОСТАТОЧНО ОЧКОВ',
            life: 1.5,
            color: '#ff6b6b',
            size: 16
          });
        }
        return true;
      }
    }
    return false;
  }

  // ──────────────────────────── ОВЕРЛЕИ ────────────────────────────
  function drawOverlay() {
    if (game.phase === 'result' && game.lastResult) {
      const r = game.lastResult;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';

      if (r.nuclear) {
        ctx.font = 'bold 58px "Segoe UI", Arial';
        ctx.lineWidth = 9;
        ctx.strokeStyle = 'rgba(0,0,0,0.6)';
        ctx.strokeText('ЯДЕРНЫЙ УДАР!', W / 2, 155);
        ctx.fillStyle = '#ffdd44';
        ctx.fillText('ЯДЕРНЫЙ УДАР!', W / 2, 155);

        ctx.font = 'bold 26px "Segoe UI", Arial';
        ctx.lineWidth = 6;
        ctx.strokeText('ВЕСЬ ГОРОД УНИЧТОЖЕН  +' + r.points, W / 2, 210);
        ctx.fillStyle = '#8fe3b0';
        ctx.fillText('ВЕСЬ ГОРОД УНИЧТОЖЕН  +' + r.points, W / 2, 210);
      } else if (r.destroyed) {
        ctx.font = 'bold 52px "Segoe UI", Arial';
        ctx.lineWidth = 8;
        ctx.strokeStyle = 'rgba(0,0,0,0.55)';
        ctx.strokeText('РАЗРУШЕНО!', W / 2, 160);
        ctx.fillStyle = '#ffd166';
        ctx.fillText('РАЗРУШЕНО!', W / 2, 160);

        ctx.font = 'bold 26px "Segoe UI", Arial';
        ctx.lineWidth = 6;
        ctx.strokeText(r.name + '  +' + r.points, W / 2, 210);
        ctx.fillStyle = '#8fe3b0';
        ctx.fillText(r.name + '  +' + r.points, W / 2, 210);
      } else if (r.hit) {
        ctx.font = 'bold 46px "Segoe UI", Arial';
        ctx.lineWidth = 8;
        ctx.strokeStyle = 'rgba(0,0,0,0.55)';
        ctx.strokeText('ПОПАДАНИЕ!', W / 2, 160);
        ctx.fillStyle = '#ffd166';
        ctx.fillText('ПОПАДАНИЕ!', W / 2, 160);

        ctx.font = 'bold 24px "Segoe UI", Arial';
        ctx.lineWidth = 6;
        ctx.strokeText('+' + r.points, W / 2, 205);
        ctx.fillStyle = '#8fe3b0';
        ctx.fillText('+' + r.points, W / 2, 205);
      } else {
        ctx.font = 'bold 44px "Segoe UI", Arial';
        ctx.lineWidth = 8;
        ctx.strokeStyle = 'rgba(0,0,0,0.55)';
        ctx.strokeText('МИМО', W / 2, 180);
        ctx.fillStyle = '#ff6b6b';
        ctx.fillText('МИМО', W / 2, 180);
      }
    }

    if (game.phase === 'gameover') {
      ctx.fillStyle = 'rgba(4,8,16,0.85)';
      ctx.fillRect(0, 0, W, H);

      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';

      const header = game.nuclearActive ? 'ГОРОД УНИЧТОЖЕН' : 'БОЕЗАПАС ИСЧЕРПАН';
      ctx.font = 'bold 56px "Segoe UI", Arial';
      ctx.fillStyle = game.nuclearActive ? '#ffdd44' : '#cfe3ff';
      ctx.fillText(header, W / 2, H / 2 - 90);

      ctx.font = 'bold 32px "Segoe UI", Arial';
      ctx.fillStyle = '#8fb8e8';
      ctx.fillText('ИТОГОВЫЙ СЧЁТ', W / 2, H / 2 - 20);

      ctx.font = 'bold 96px "Segoe UI", Arial';
      ctx.fillStyle = '#ffd166';
      ctx.fillText(String(game.score), W / 2, H / 2 + 60);

      const pulse = 0.55 + 0.45 * Math.abs(Math.sin(performance.now() / 400));
      ctx.globalAlpha = pulse;
      ctx.font = 'bold 22px "Segoe UI", Arial';
      ctx.fillStyle = '#8fe3b0';
      ctx.fillText('Нажми в любом месте, чтобы начать заново', W / 2, H / 2 + 160);
      ctx.globalAlpha = 1;
    }
  }

  // ──────────────────────────── RENDER ────────────────────────────
  function render() {
    ctx.save();

    if (game.shake > 0) {
      ctx.translate(rand(-1, 1) * game.shake, rand(-1, 1) * game.shake);
    }

    drawSky();
    drawClouds();
    drawBgCity();
    drawHills();
    drawGround();
    drawBuildings();
    drawLauncher();
    drawAim();
    drawTrailAndMissile();
    drawParticles();
    drawExplosion();
    drawShockwave();
    drawNuclearAtmosphere();
    drawFloating();

    ctx.restore();

    drawWhiteFlash();
    drawHUD();
    drawShop();
    drawOverlay();
  }

  // ──────────────────────────── ВВОД ────────────────────────────
  function pointerPos(e) {
    const r = canvas.getBoundingClientRect();
    return {
      x: (e.clientX - r.left) * (W / r.width),
      y: (e.clientY - r.top)  * (H / r.height)
    };
  }

  function updateAim(px, py) {
    const dx = px - LAUNCHER.x;
    const dy = py - LAUNCHER.y;
    const dist = Math.hypot(dx, dy);
    if (dist < 5) return;
    game.aim.angle = Math.atan2(dy, dx);
    game.aim.power = clamp(dist / 320, 0.15, 1);
  }

  canvas.addEventListener('pointerdown', function (e) {
    e.preventDefault();

    if (game.phase === 'gameover') {
      resetGame();
      return;
    }

    const p = pointerPos(e);

    if (!game.shopOpen) {
      if (p.x >= 20 && p.x <= 150 && p.y >= 584 && p.y <= 612) {
        game.shopOpen = true;
        return;
      }
    } else {
      if (isInShop(p.x, p.y)) {
        handleShopClick(p.x, p.y);
        return;
      }
    }

    if (game.phase !== 'aim') return;

    updateAim(p.x, p.y);
    game.aim.dragging = true;

    try { canvas.setPointerCapture(e.pointerId); } catch (_) {}
  });

  canvas.addEventListener('pointermove', function (e) {
    if (!game.aim.dragging || game.phase !== 'aim') return;
    const p = pointerPos(e);
    updateAim(p.x, p.y);
  });

  function release() {
    if (!game.aim.dragging) return;
    game.aim.dragging = false;
    if (game.phase === 'aim') fire();
  }

  canvas.addEventListener('pointerup', release);
  canvas.addEventListener('pointercancel', release);

  function trySelectMissile(i) {
    if (i < 0 || i >= MISSILE_TYPES.length) return;
    const t = MISSILE_TYPES[i];
    if (game.score >= t.cost) {
      game.selectedMissile = i;
    } else {
      game.floating.push({
        x: LAUNCHER.x, y: LAUNCHER.y - 80,
        text: 'НЕДОСТАТОЧНО ОЧКОВ',
        life: 1.5, color: '#ff6b6b', size: 16
      });
    }
  }

  window.addEventListener('keydown', function (e) {
    keys[e.code] = true;

    if (e.code === 'Space') {
      e.preventDefault();
      if (game.phase === 'aim') fire();
      else if (game.phase === 'gameover') resetGame();
    }
    if (e.code === 'KeyR') resetGame();
    if (e.code === 'KeyB') game.shopOpen = !game.shopOpen;

    if (game.phase === 'aim') {
      if (e.code === 'Digit1') trySelectMissile(0);
      if (e.code === 'Digit2') trySelectMissile(1);
      if (e.code === 'Digit3') trySelectMissile(2);
      if (e.code === 'Digit4') trySelectMissile(3);
    }

    if (['ArrowUp','ArrowDown','ArrowLeft','ArrowRight'].indexOf(e.code) >= 0) {
      e.preventDefault();
    }
  });

  window.addEventListener('keyup', function (e) {
    keys[e.code] = false;
  });

  window.addEventListener('blur', function () {
    for (const k in keys) keys[k] = false;
  });

  // ──────────────────────────── ЦИКЛ ────────────────────────────
  let lastTime = performance.now();

  function loop(now) {
    const dt = Math.min((now - lastTime) / 1000, 0.033);
    lastTime = now;

    update(dt);
    render();

    requestAnimationFrame(loop);
  }

  // ──────────────────────────── СТАРТ ────────────────────────────
  try {
    resetGame();
    requestAnimationFrame(loop);
  } catch (err) {
    console.error('Ошибка запуска игры:', err);
    const div = document.createElement('div');
    div.style.cssText =
      'position:fixed;top:20px;left:20px;color:#ff6b6b;' +
      "font-family:'Segoe UI',Arial;font-size:16px;z-index:999;" +
      'background:rgba(0,0,0,0.8);padding:14px 18px;border-radius:8px;' +
      'max-width:80vw;white-space:pre-wrap;';
    div.textContent = 'Ошибка запуска: ' + err.message + '\n' + (err.stack || '');
    document.body.appendChild(div);
  }

})();