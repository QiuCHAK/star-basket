// 星星篮子 - 微信小游戏正式版
// 玩法：滑动篮子接星星得分，避开炸弹，接磁铁/护盾道具；每 15 秒升一级（最高 Lv.8）。
// 变现：纯 IAA。激励视频广告位 ID 待流量主开通后填入 REWARDED_AD_UNIT_ID。
'use strict';

// TODO: 流量主开通后填入激励视频广告位 ID（形如 adunit-xxxxxxxxxxxxxxxx）
var REWARDED_AD_UNIT_ID = '';

var canvas = wx.createCanvas();
var ctx = canvas.getContext('2d');
var sys = wx.getSystemInfoSync();
var W = sys.windowWidth;
var H = sys.windowHeight;
var DPR = Math.min(sys.pixelRatio || 1, 2);
canvas.width = W * DPR;
canvas.height = H * DPR;
ctx.scale(DPR, DPR);

var BEST_KEY = 'starBasketBest';
var best = 0;
try { best = wx.getStorageSync(BEST_KEY) || 0; } catch (e) { best = 0; }

function saveBest() {
  try { wx.setStorageSync(BEST_KEY, best); } catch (e) {}
}

// ---------- 激励视频广告（流量主开通后启用） ----------
var rewardedAd = null;
var adCallback = null;
function initRewardedAd() {
  if (!REWARDED_AD_UNIT_ID) return; // 广告位 ID 待填，暂不创建
  try {
    rewardedAd = wx.createRewardedVideoAd({ adUnitId: REWARDED_AD_UNIT_ID });
    rewardedAd.onClose(function (res) {
      var cb = adCallback;
      adCallback = null;
      if (cb) cb(!!(res && res.isEnded));
    });
    rewardedAd.onError(function () {
      var cb = adCallback;
      adCallback = null;
      if (cb) cb(false);
    });
  } catch (e) {
    rewardedAd = null;
  }
}
initRewardedAd();

function showRewardedAd(done) {
  if (rewardedAd) {
    adCallback = done;
    rewardedAd.show().catch(function () {
      rewardedAd.load().then(function () { return rewardedAd.show(); }).catch(function () {
        var cb = adCallback;
        adCallback = null;
        if (cb) cb(false);
      });
    });
  } else {
    // 流量主未开通或广告位未填时不发放广告奖励。
    done(false);
  }
}

// ---------- 游戏状态 ----------
var state = 'start'; // start | playing | paused | over
var basket = { x: W / 2, w: 88, h: 26 };
var items = [];
var particles = [];
var score = 0;
var combo = 1;
var maxCombo = 1;
var starsCaught = 0;
var timeLeft = 60;
var elapsed = 0;
var level = 1;
var spawnCount = 0;
var lastSpawn = 0;
var magnetLeft = 0;
var shield = false;
var doubled = false;
var revived = false;
var bannerText = '';
var bannerLeft = 0;
var lastT = 0;

function levelCfg(lv) {
  return {
    spawnMs: Math.max(260, 540 - (lv - 1) * 45),
    speed: 2.1 + (lv - 1) * 0.35,
    bombRate: Math.min(0.34, 0.16 + (lv - 1) * 0.03)
  };
}

function reset() {
  basket = { x: W / 2, w: 88, h: 26 };
  items = [];
  particles = [];
  score = 0;
  combo = 1;
  maxCombo = 1;
  starsCaught = 0;
  timeLeft = 60;
  elapsed = 0;
  level = 1;
  spawnCount = 0;
  doubled = false;
  revived = false;
  magnetLeft = 0;
  shield = false;
  lastSpawn = 0;
  bannerText = '';
  bannerLeft = 0;
}

function startGame() {
  reset();
  state = 'playing';
}

function endGame() {
  state = 'over';
  if (score > best) {
    best = score;
    saveBest();
  }
}

function spawn() {
  var cfg = levelCfg(level);
  spawnCount++;
  var kind = 'star';
  var r = Math.random();
  if (spawnCount % 14 === 0) kind = Math.random() < 0.5 ? 'magnet' : 'shield';
  else if (r < cfg.bombRate) kind = 'bomb';
  items.push({
    x: 22 + Math.random() * (W - 44),
    y: -22,
    kind: kind,
    v: cfg.speed + Math.random() * 2.2,
    rot: Math.random() * Math.PI * 2,
    vr: (Math.random() - 0.5) * 2
  });
}

function burst(x, y, color) {
  for (var i = 0; i < 10; i++) {
    var a = Math.random() * Math.PI * 2;
    var s = 40 + Math.random() * 90;
    particles.push({ x: x, y: y, vx: Math.cos(a) * s, vy: Math.sin(a) * s - 30, life: 0.45, color: color });
  }
}

// ---------- 绘制 ----------
function roundRect(x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + w - r, y);
  ctx.arcTo(x + w, y, x + w, y + r, r);
  ctx.lineTo(x + w, y + h - r);
  ctx.arcTo(x + w, y + h, x + w - r, y + h, r);
  ctx.lineTo(x + r, y + h);
  ctx.arcTo(x, y + h, x, y + h - r, r);
  ctx.lineTo(x, y + r);
  ctx.arcTo(x, y, x + r, y, r);
  ctx.closePath();
}

function drawStar(x, y, r, rot) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(rot);
  ctx.beginPath();
  for (var i = 0; i < 10; i++) {
    var a = -Math.PI / 2 + i * Math.PI / 5;
    var rr = i % 2 ? r * 0.45 : r;
    if (i === 0) ctx.moveTo(Math.cos(a) * rr, Math.sin(a) * rr);
    else ctx.lineTo(Math.cos(a) * rr, Math.sin(a) * rr);
  }
  ctx.closePath();
  ctx.fillStyle = '#ffd94d';
  ctx.fill();
  ctx.strokeStyle = '#e8a91c';
  ctx.lineWidth = 1.5;
  ctx.stroke();
  ctx.restore();
}

function drawBomb(x, y) {
  ctx.beginPath();
  ctx.arc(x, y, 13, 0, Math.PI * 2);
  ctx.fillStyle = '#3a3f52';
  ctx.fill();
  ctx.strokeStyle = '#22263a';
  ctx.stroke();
  ctx.fillStyle = '#ff5b5b';
  ctx.font = 'bold 14px sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('!', x, y + 5);
}

function drawMagnet(x, y) {
  ctx.save();
  ctx.translate(x, y);
  ctx.strokeStyle = '#ff5b5b';
  ctx.lineWidth = 7;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.arc(0, 2, 9, Math.PI, 0);
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(-9, 2); ctx.lineTo(-9, 10);
  ctx.moveTo(9, 2); ctx.lineTo(9, 10);
  ctx.stroke();
  ctx.strokeStyle = '#e8ecf7';
  ctx.beginPath();
  ctx.moveTo(-9, 10); ctx.lineTo(-9, 13);
  ctx.moveTo(9, 10); ctx.lineTo(9, 13);
  ctx.stroke();
  ctx.restore();
}

function drawShield(x, y) {
  ctx.save();
  ctx.translate(x, y);
  ctx.beginPath();
  ctx.arc(0, 0, 13, 0, Math.PI * 2);
  ctx.strokeStyle = '#7bc4ff';
  ctx.lineWidth = 3;
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(0, 0, 7, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(123,196,255,.35)';
  ctx.fill();
  ctx.restore();
}

var buttons = [];
function drawButton(x, y, w, h, text, bg, fg, id) {
  roundRect(x, y, w, h, 12);
  ctx.fillStyle = bg;
  ctx.fill();
  ctx.fillStyle = fg;
  ctx.font = 'bold 16px sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText(text, x + w / 2, y + h / 2 + 6);
  buttons.push({ x: x, y: y, w: w, h: h, id: id });
}

function drawHud() {
  ctx.fillStyle = '#9fb0e8';
  ctx.font = '11px sans-serif';
  ctx.textAlign = 'left';
  ctx.fillText('分数', 16, 24);
  ctx.fillStyle = '#fff';
  ctx.font = 'bold 17px sans-serif';
  ctx.fillText(String(score), 16, 44);
  ctx.fillStyle = '#ffd94d';
  ctx.font = 'bold 12px sans-serif';
  ctx.fillText('最高 ' + Math.max(best, score), 16, 62);

  ctx.fillStyle = '#9fb0e8';
  ctx.font = '11px sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('关卡', W / 2, 24);
  ctx.fillStyle = '#fff';
  ctx.font = 'bold 17px sans-serif';
  ctx.fillText('Lv.' + level, W / 2, 44);

  ctx.fillStyle = '#9fb0e8';
  ctx.font = '11px sans-serif';
  ctx.textAlign = 'right';
  ctx.fillText('时间', W - 16, 24);
  ctx.fillStyle = '#fff';
  ctx.font = 'bold 17px sans-serif';
  ctx.fillText(String(Math.ceil(Math.max(0, timeLeft))), W - 16, 44);

  // 连击条
  ctx.fillStyle = '#26305c';
  roundRect(16, 70, W - 32, 5, 3);
  ctx.fill();
  ctx.fillStyle = '#ffb02e';
  var cw = (W - 32) * ((combo - 1) / 7);
  if (cw > 0) { roundRect(16, 70, cw, 5, 3); ctx.fill(); }

  ctx.font = '12px sans-serif';
  ctx.textAlign = 'left';
  var bx = 16;
  if (magnetLeft > 0) {
    ctx.fillStyle = '#cfe0ff';
    ctx.fillText('磁铁 ' + Math.ceil(magnetLeft) + 's', bx, 94);
    bx += 76;
  }
  if (shield) {
    ctx.fillStyle = '#cfe0ff';
    ctx.fillText('护盾就绪', bx, 94);
    bx += 76;
  }
  if (combo > 1) {
    ctx.fillStyle = '#ffd94d';
    ctx.fillText('连击 x' + combo, bx, 94);
  }

  if (bannerLeft > 0) {
    ctx.globalAlpha = Math.min(1, bannerLeft * 2);
    ctx.fillStyle = '#ffd94d';
    ctx.font = 'bold 30px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(bannerText, W / 2, H * 0.4);
    ctx.globalAlpha = 1;
  }

  // 暂停按钮
  ctx.beginPath();
  ctx.arc(W - 30, 100, 16, 0, Math.PI * 2);
  ctx.fillStyle = '#26305c';
  ctx.fill();
  ctx.fillStyle = '#fff';
  ctx.font = 'bold 12px sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('II', W - 30, 104);
  buttons.push({ x: W - 46, y: 84, w: 32, h: 32, id: 'pause' });
}

function drawScene(t) {
  ctx.fillStyle = '#0b1024';
  ctx.fillRect(0, 0, W, H);
  ctx.fillStyle = 'rgba(255,255,255,.22)';
  for (var i = 0; i < 26; i++) {
    ctx.fillRect((i * 67) % W, (i * 113 + t * 0.015) % H, 2, 2);
  }
  var by = H - 58;
  for (var j = 0; j < items.length; j++) {
    var it = items[j];
    if (it.kind === 'star') drawStar(it.x, it.y, 14, it.rot);
    else if (it.kind === 'bomb') drawBomb(it.x, it.y);
    else if (it.kind === 'magnet') drawMagnet(it.x, it.y);
    else drawShield(it.x, it.y);
  }
  for (var k = 0; k < particles.length; k++) {
    var p = particles[k];
    ctx.globalAlpha = Math.max(0, p.life * 2);
    ctx.fillStyle = p.color;
    ctx.beginPath();
    ctx.arc(p.x, p.y, 3, 0, Math.PI * 2);
    ctx.fill();
    ctx.globalAlpha = 1;
  }
  ctx.fillStyle = '#ff8a3d';
  roundRect(basket.x - basket.w / 2, by, basket.w, basket.h, 8);
  ctx.fill();
  ctx.fillStyle = '#ffb02e';
  ctx.fillRect(basket.x - basket.w / 2, by, basket.w, 6);
  if (shield) {
    ctx.beginPath();
    ctx.arc(basket.x, by + 13, basket.w / 2 + 10, Math.PI, 0);
    ctx.strokeStyle = 'rgba(123,196,255,.8)';
    ctx.lineWidth = 3;
    ctx.stroke();
  }
  if (magnetLeft > 0) {
    ctx.beginPath();
    ctx.arc(basket.x, by, 150, 0, Math.PI * 2);
    ctx.strokeStyle = 'rgba(255,123,123,.18)';
    ctx.lineWidth = 2;
    ctx.stroke();
  }
  ctx.fillStyle = '#9fb0e8';
  ctx.font = '13px sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('滑动篮子接星星，躲开炸弹，接道具更强', W / 2, H - 14);
}

function drawPanel(title) {
  ctx.fillStyle = 'rgba(5,8,20,.82)';
  ctx.fillRect(0, 0, W, H);
  var cw = Math.min(W * 0.86, 340);
  var ch = 320;
  var cx = (W - cw) / 2;
  var cy = (H - ch) / 2;
  roundRect(cx, cy, cw, ch, 18);
  ctx.fillStyle = '#1c2547';
  ctx.fill();
  ctx.fillStyle = '#fff';
  ctx.font = 'bold 22px sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText(title, W / 2, cy + 42);
  return { x: cx, y: cy, w: cw, h: ch };
}

function drawStart() {
  var p = drawPanel('星星篮子');
  ctx.fillStyle = '#c9d4f5';
  ctx.font = '14px sans-serif';
  ctx.textAlign = 'left';
  var lines = [
    '滑动篮子接住星星得分，连击越高分越多。',
    '炸弹会扣分并断连击，漏接星星也会断连击。',
    '道具：磁铁自动吸附附近星星，护盾挡一次炸弹。',
    '每 15 秒升一级，星星掉得更快、炸弹更多。'
  ];
  for (var i = 0; i < lines.length; i++) {
    ctx.fillText(lines[i], p.x + 22, p.y + 82 + i * 26);
  }
  drawButton(p.x + 22, p.y + p.h - 74, p.w - 44, 48, '开始游戏', '#ffd94d', '#3a2400', 'start');
}

function drawOver() {
  var p = drawPanel('本局结束');
  ctx.fillStyle = '#ffd94d';
  ctx.font = 'bold 44px sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText(String(score), W / 2, p.y + 96);
  ctx.fillStyle = '#7dff9a';
  ctx.font = 'bold 14px sans-serif';
  ctx.fillText(score >= best && score > 0 ? '新纪录！' : '最高分 ' + best, W / 2, p.y + 122);
  ctx.fillStyle = '#c9d4f5';
  ctx.font = '13px sans-serif';
  ctx.fillText('最高连击 x' + maxCombo + '   接住星星 ' + starsCaught + '   到达 Lv.' + level, W / 2, p.y + 152);
  var y = p.y + 176;
  if (rewardedAd && !revived) { drawButton(p.x + 22, y, p.w - 44, 44, '看广告复活（+20秒）', '#ffb02e', '#3a2400', 'revive'); y += 54; }
  if (rewardedAd && !doubled) { drawButton(p.x + 22, y, p.w - 44, 44, '看广告双倍积分', '#ffb02e', '#3a2400', 'double'); y += 54; }
  drawButton(p.x + 22, y, p.w - 44, 44, '再来一局', '#33406e', '#fff', 'again');
}

function drawPaused() {
  var p = drawPanel('已暂停');
  drawButton(p.x + 22, p.y + 90, p.w - 44, 48, '继续', '#ffd94d', '#3a2400', 'resume');
  drawButton(p.x + 22, p.y + 152, p.w - 44, 48, '重新开始', '#33406e', '#fff', 'restart');
}


// ---------- 更新与主循环 ----------
function update(dt, t) {
  elapsed += dt;
  timeLeft -= dt;
  if (magnetLeft > 0) magnetLeft -= dt;
  if (bannerLeft > 0) bannerLeft -= dt;
  var newLevel = Math.min(8, 1 + Math.floor(elapsed / 15));
  if (newLevel !== level) {
    level = newLevel;
    bannerText = 'Lv.' + level + ' 速度提升';
    bannerLeft = 0.9;
  }
  var cfg = levelCfg(level);
  if (t - lastSpawn > cfg.spawnMs) {
    spawn();
    lastSpawn = t;
  }
  var by = H - 58;
  var kept = [];
  for (var i = 0; i < items.length; i++) {
    var it = items[i];
    it.y += it.v * dt * 60;
    it.rot += it.vr * dt;
    if (magnetLeft > 0 && it.kind === 'star') {
      var dx = basket.x - it.x;
      var dy = by - it.y;
      var d = Math.sqrt(dx * dx + dy * dy);
      if (d < 150 && d > 1) {
        it.x += dx / d * dt * 260;
        it.y += dy / d * dt * 260;
      }
    }
    var caught = it.y > by - 10 && it.y < by + 22 && Math.abs(it.x - basket.x) < basket.w / 2 + 10;
    if (caught) {
      if (it.kind === 'bomb') {
        if (shield) { shield = false; burst(it.x, by, '#7bc4ff'); }
        else { score = Math.max(0, score - 30); combo = 1; burst(it.x, by, '#ff5b5b'); }
      } else if (it.kind === 'magnet') {
        magnetLeft = 8;
        burst(it.x, by, '#ff7b7b');
      } else if (it.kind === 'shield') {
        shield = true;
        burst(it.x, by, '#7bc4ff');
      } else {
        score += 10 * combo;
        starsCaught++;
        combo = Math.min(combo + 1, 8);
        maxCombo = Math.max(maxCombo, combo);
        burst(it.x, by, '#ffd94d');
      }
      continue;
    }
    if (it.y > H + 24) {
      if (it.kind === 'star') combo = 1;
      continue;
    }
    kept.push(it);
  }
  items = kept;

  var pk = [];
  for (var j = 0; j < particles.length; j++) {
    var p = particles[j];
    p.life -= dt;
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    p.vy += 240 * dt;
    if (p.life > 0) pk.push(p);
  }
  particles = pk;

  if (timeLeft <= 0) endGame();
}

function frame(t) {
  if (!lastT) lastT = t;
  var dt = Math.min((t - lastT) / 1000, 0.05);
  lastT = t;
  buttons = [];

  if (state === 'playing') update(dt, t);
  drawScene(t);
  if (state === 'playing' || state === 'paused') drawHud();
  if (state === 'start') drawStart();
  else if (state === 'over') drawOver();
  else if (state === 'paused') drawPaused();

  requestAnimationFrame(frame);
}

// ---------- 触摸与按钮 ----------
function moveBasket(x) {
  basket.x = Math.max(42, Math.min(W - 42, x));
}

function hitButton(x, y) {
  for (var i = buttons.length - 1; i >= 0; i--) {
    var b = buttons[i];
    if (x >= b.x && x <= b.x + b.w && y >= b.y && y <= b.y + b.h) return b.id;
  }
  return null;
}

function onTap(x, y) {
  var id = hitButton(x, y);
  if (!id) return false;
  if (id === 'start' || id === 'again' || id === 'restart') startGame();
  else if (id === 'pause' && state === 'playing') state = 'paused';
  else if (id === 'resume' && state === 'paused') state = 'playing';
  else if (id === 'revive' && state === 'over') {
    showRewardedAd(function (ok) {
      if (!ok) return;
      revived = true;
      timeLeft = 20;
      state = 'playing';
    });
  } else if (id === 'double' && state === 'over') {
    showRewardedAd(function (ok) {
      if (!ok) return;
      doubled = true;
      score *= 2;
      if (score > best) { best = score; saveBest(); }
    });
  }
  return true;
}

wx.onTouchStart(function (e) {
  var t = e.touches && e.touches[0];
  if (!t) return;
  if (!onTap(t.clientX, t.clientY) && state === 'playing') moveBasket(t.clientX);
});
wx.onTouchMove(function (e) {
  var t = e.touches && e.touches[0];
  if (!t) return;
  if (state === 'playing') moveBasket(t.clientX);
});

reset();
requestAnimationFrame(frame);
