import { course, HALF, PERIMETER, spineX, trackDistance } from './track.mjs';
import * as pc from '/node_modules/playcanvas/build/playcanvas.mjs';
import { C, createRace, stepRace, formatTime, scoredLaps, rankRacers, finalStandings, replayControl } from './model.mjs';
import { createRaceAudio } from './audio.mjs';
import { buildArena } from './arena.mjs';
import { carPortraits } from './car-portraits.mjs';

const $ = (id) => document.getElementById(id),
  canvas = $('screen'),
  game = $('game'),
  banner = $('banner');
const manual = new URLSearchParams(location.search).get('test') === '1';
const held = new Set(),
  touches = new Map(),
  sound = createRaceAudio();
let app,
  arena,
  race = createRace(),
  ghost = createRace(),
  tape = [],
  ghostIndex = 0,
  pace = [], extraGhosts = [createRace(),createRace()], extraTapes = [[],[]], extraIndices = [0,0], extraPace = [[],[]], comparison = 0, lastControl={};
let mode = 0,
  phase = 'ready',
  accumulator = 0,
  message = '',
  until = 0,
  layout,
  startingMarkup;
const views = ['俯视跟车', '追车', '车头'];
let rivalFX=[{},{},{}], respawnQueued=false;
function text(id, value) {
  const el = $(id);
  if (el.textContent !== String(value)) el.textContent = value;
}
function clearInput() {
  held.clear();
  touches.clear();
  respawnQueued=false;
  lastControl={};
  document.querySelectorAll('[data-key]').forEach((el) => el.classList.remove('down'));
}
const bind = {
  ArrowUp: 'throttle',
  KeyW: 'throttle',
  ArrowLeft: 'left',
  KeyA: 'left',
  ArrowRight: 'right',
  KeyD: 'right',
  ArrowDown: 'brake',
  KeyS: 'brake',
  Space: 'brake',
  KeyE: 'respawn',
};
function pressed(k) {
  for (const key of held) if (bind[key] === k) return true;
  for (const key of touches.values()) if (key === k) return true;
  return false;
}
function input() {
  const steer=+pressed('right')-pressed('left');
  const drift=Boolean(held.has('Space') && steer);
  const respawn=respawnQueued||pressed('respawn');respawnQueued=false;
  return { throttle:+pressed('throttle'),
    brake:drift ? +(held.has('KeyS')||held.has('ArrowDown')||[...touches.values()].includes('brake')) : +pressed('brake'),
    steer, drift, burstEnabled:true,contactEnabled:true,respawn };
}
const rivalColors=['#bc98ff','#ffbc68','#76aeff'];
const rivalNames=['标准','入门','进阶'];
function currentPace(){return comparison===0?pace:extraPace[comparison-1];}
const rankNames=['你 · AURORA','标准 · IRIS','入门 · SOL','进阶 · VECTOR'];
const rankColors=['#70ffdc',...rivalColors];
const rankShort=['玩家','标准','入门','进阶'];
const rankStates=()=>[race,ghost,...extraGhosts];
const ranked=()=>rankRacers(rankStates());
const racerPortrait=i=>'<img class="carPortrait" src="'+carPortraits[i]+'" alt="'+rankNames[i]+' 赛车实图">';
let previousRank='';
function updateRanking(){
  const rows=ranked();
  const me=rows.find(x=>x.index===0);
  if(!me)return;
  const order=rows.map(x=>x.index).join(',');
  if(previousRank!==order||!$('rankList').children.length){
    $('rankList').innerHTML=rows.map((x,i)=>'<li data-racer="'+x.index+'" class="'+(x.index===0?'own':'')+'" style="--car:'+rankColors[x.index]+'"><span class="rankNo">'+(i+1)+'</span>'+racerPortrait(x.index)+'<span class="racerName">'+rankShort[x.index]+'</span><strong class="racerGap"></strong></li>').join('');
    previousRank=order;
  }
  const leader=rows[0],pos=rows.findIndex(x=>x.index===0),neighbor=pos===0?rows[1]:rows[pos-1];
  text('rankPosition','当前：第 '+(pos+1)+' 名');
  const gap=neighbor?Math.abs(me.meters-neighbor.meters):0;
  $('rankTarget').style.color=neighbor?rankColors[neighbor.index]:rankColors[0];
  text('rankTarget',neighbor ? rankNames[neighbor.index]:'—');
  text('rankDistance',neighbor ? gap.toFixed(1)+' m':'—');
  text('rankDirection',pos===0?'领先下一名':'距前一名');
  rows.forEach(x=>{
    const el=$('rankList').querySelector('[data-racer="'+x.index+'"] .racerGap');
    const value=x.index===leader.index?'领跑':'−'+Math.max(0,leader.meters-x.meters).toFixed(1)+'m';
    if(el.textContent!==value)el.textContent=value;
  });
  return {rows,position:pos+1,gap};
}

function selectComparison(){
  comparison=(comparison+1)%3;
  text('compareName',rivalNames[comparison]);
  render();
}

function state(next) {
  phase = next;
  game.dataset.phase = next;
  clearInput();
  accumulator = 0;
  $('break').hidden = next !== 'paused';
  banner.classList.toggle('hidden', next === 'racing' || next === 'paused');
  $('pause').setAttribute('aria-label', next === 'paused' ? '继续比赛' : '暂停');
  $('pause').textContent = next === 'paused' ? '▶' : 'Ⅱ';
  sound.setFocused(!document.hidden && next !== 'paused');
}
function syncAudio() {
  const a = sound.state();
  const on = a.active ? a.enabled : a.requested;
  text('audio', a.active ? (on ? '音效 开' : '音效 关') : (on ? '音效 自动' : '音效 关'));
  $('audio').setAttribute('aria-pressed', String(on));
}
function start() {
  if (!arena) return;
  race = createRace();
  rivalFX=[{},{},{}];
  ghost = createRace();
  ghostIndex = 0;
  extraGhosts=[createRace(),createRace()];extraIndices=[0,0];
  state('racing');
  sound.start().then(syncAudio);
  syncAudio();
  message = '油门爆发　·　弯前松油';
  until = 2.75;
  resize();
  render();
}
function pause() {
  if (phase === 'racing') {
    state('paused');
    $('resume').focus();
  } else if (phase === 'paused') {
    state('racing');
    $('resume').blur();
  }
  render();
}
function changeView() {
  if (!arena || phase === 'ready' || phase === 'finish') return;
  mode = (mode + 1) % views.length;
  game.dataset.view = String(mode);
  $('view').querySelector('span').textContent = views[mode];
  resize();
  render();
}
function compare(v) {
  return Math.abs(v) < 0.0005 ? '持平' : (v < 0 ? '领先 ' : '落后 ') + Math.abs(v).toFixed(3) + ' s';
}
function finish() {
  state('finish');
  sound.finish();
  const shown = scoredLaps(race.lapTimes);
  const rows = race.lapTimes
    .map(
      (t, i) =>
        '<div class="result ' +
        (t === race.bestLap ? 'fast' : '') +
        '"><span>第 0' +
        (i + 1) +
        ' 圈' +
        (t === race.bestLap ? '　/ 最佳圈' : '') +
        '</span><b>' +
        formatTime(shown[i]) +
        '</b></div>'
    )
    .join('');
  const standings=finalStandings(race.elapsed,[pace.at(-1),...extraPace.map(x=>x.at(-1))]);
  const playerRank=standings.find(x=>x.index===0)?.rank;
  const rankedRows=standings.map(x=>'<li data-finish-racer="'+x.index+'" data-finish-rank="'+(x.rank||'')+'" data-finish-time="'+(x.time??'')+'" class="'+(x.index===0?'own ':'')+(x.rank===1?'winner':'')+'" style="--car:'+rankColors[x.index]+'"><span class="finishRank">'+(x.rank===null?'—':String(x.rank).padStart(2,'0'))+'</span>'+racerPortrait(x.index)+'<span class="resultLabel"><strong>'+rankNames[x.index]+'</strong><small>'+(x.recorded?'预录幽灵成绩':'本场实跑')+'</small></span><b class="finishTime">'+(Number.isFinite(x.time)?formatTime(x.time):'待完成')+'</b></li>').join('');
  banner.innerHTML =
    '<div class="finishHeader"><div><small>TIME ATTACK　 /　 FINISH</small><h1>三圈完赛</h1></div><div class="rankBadge">最终 <b>第 '+(playerRank||'—')+' 名</b></div></div>'+
    '<div class="finishGrid"><section class="finishSummary" aria-label="个人成绩"><small>总用时　/　TOTAL TIME</small><div class="total">'+formatTime(race.elapsed)+'</div>'+
    '<div class="results">'+rows+'</div><div class="finishDiff">对比 '+rivalNames[comparison]+'　'+compare(race.elapsed-currentPace().at(-1))+'</div></section>'+
    '<section class="finishStandings"><h2>总排名 <small>FINAL STANDINGS</small></h2><ol id="finalRanks">'+rankedRows+'</ol><p>幽灵为完整本地预录三圈成绩；本局玩家计时已停止。</p></section></div>'+
    '<div class="restartrow"><button id="home">主菜单</button><button id="again" class="cta">再跑一次　↗</button></div>';
  $('again').onclick = start;
  $('home').onclick = home;
}
function home() {
  sound.home();
  race = createRace();
  rivalFX=[{},{},{}];
  ghost = createRace();
  ghostIndex = 0;
  extraGhosts=[createRace(),createRace()];extraIndices=[0,0];
  until = 0;
  state('ready');
  banner.innerHTML = startingMarkup;
  $('start').onclick = start;
  syncAudio();
  mode = 0;
  game.dataset.view = '0';
  $('view').querySelector('span').textContent = views[0];
  resize();
  render();
}
// Rival effects follow the same decoded 60Hz recorded controls and resulting
// production physics state as its trajectory; no guessed slip/acceleration.
function replayFX(s,control){
  if(s.finished)return {};
  const wallContact=s.contactTime>0&&(s.contactKind==='inner'||s.contactKind==='outer');
  return {throttle:Number(control.throttle)||0,brake:Number(control.brake)||0,
    drift:!!s.drifting,acceleration:Number(s.acceleration)||0,
    intensity:Number(s.boostIntensity)||0,steer:Number(control.steer)||0,
    collision:wallContact?(s.contactIntensity||0):0,
    contactKind:wallContact?s.contactKind:'',contactTime:wallContact?s.contactTime:0,
    hitPoint:wallContact?s.contactPoint||s.hitPoint||null:null};
}
function tick(control) {
  if (phase !== 'racing') return;
  const rev = race.rejectedReverse,
    invalid = race.invalidCrossings,
    gates = race.splits.length;
  lastControl=control;
  const beforeContact=race.contactCount||0,beforeFlash=race.respawnFlash||0;
  stepRace(race, {...control,rivals:[ghost,...extraGhosts]});
  if ((race.contactCount||0)>beforeContact) {
    sound.collision(race.contactIntensity);
    message=race.contactKind==='rival'?'接触对手 · 车速降低':'碰撞护栏 · 回正后继续';
    until=race.elapsed+1.2;
  }
  if((race.respawnFlash||0)>beforeFlash+.1){
    sound.respawn();message='已回正 · 冷却5秒';until=race.elapsed+1.2;
  }
  if (ghostIndex < tape.length) {
    const control=replayControl(tape[ghostIndex++]);
    stepRace(ghost,control);
    rivalFX[0]=replayFX(ghost,control);
  } else rivalFX[0]={};
  for (let i=0;i<extraGhosts.length;i++) {
    if(extraIndices[i]>=extraTapes[i].length){rivalFX[i+1]={};continue;}
    const control=replayControl(extraTapes[i][extraIndices[i]++]);
    stepRace(extraGhosts[i],control);
    rivalFX[i+1]=replayFX(extraGhosts[i],control);
  }
  if (race.rejectedReverse > rev) {
    message = '逆向通过　·　此门无效';
    until = race.elapsed + 2;
  } else if (race.invalidCrossings > invalid) {
    message = '未计入　·　请从赛道内通过 0' + (race.nextGate + 1) + ' 号门';
    until = race.elapsed + 2;
  } else if (race.splits.length > gates) {
    message = race.nextGate
      ? '0' + race.nextGate + ' 号门通过　·　' + compare(race.splits[gates] - currentPace()[gates])
      : '完成第 ' + race.lapTimes.length + ' 圈　' + formatTime(race.lapTimes.at(-1));
    until = race.elapsed + 1.65;
    if (!race.finished) sound.gate();
  }
  sound.update(race.speed,control.throttle||0,control.brake||0,control.steer||0,race.offTrack,race.boostIntensity||0,race.drifting);
  if (race.finished) finish();
}
function drawMap() {
  const g = $('map').getContext('2d');
  g.setTransform(1, 0, 0, 1, 136, 136);
  g.clearRect(-136, -136, 272, 272);
  function disc(x, z, r, c) {
    g.fillStyle = c;
    g.beginPath();
    g.arc(x, z, r, 0, Math.PI * 2);
    g.fill();
  }
  const scale = 2.04;
  g.beginPath();
  g.moveTo(-HALF * scale, 0);
  g.lineTo(HALF * scale, 0);
  g.lineCap = 'round';
  g.strokeStyle = '#6c82a3';
  g.lineWidth = 60.8 * scale;
  g.stroke();
  g.strokeStyle = '#0f1a34';
  g.lineWidth = 43.2 * scale;
  g.stroke();
  for (let i = 0; i < 4; i++) {
    const p = course(((i + 1) * PERIMETER) / 4);
    disc(
      p.x * scale,
      p.z * scale,
      i === race.nextGate ? 9 : 4.5,
      i === race.nextGate ? '#ffe68e' : '#afcce4'
    );
  }
  [ghost,...extraGhosts].forEach((v,i)=>{if(v.elapsed>.2)disc(v.x*scale,v.z*scale,6.5,rivalColors[i]);});
  g.translate(race.x * scale, race.z * scale);
  g.rotate(race.heading);
  g.beginPath();
  g.moveTo(16, 0);
  g.lineTo(-11, -10);
  g.lineTo(-7, 0);
  g.lineTo(-11, 10);
  g.closePath();
  g.fillStyle = '#70ffdc';
  g.strokeStyle = '#040c1a';
  g.lineWidth = 3;
  g.stroke();
  g.fill();
}
function render() {
  app.renderNextFrame = true;
  arena.frame(race, ghost, mode, phase, layout,{ghosts:extraGhosts,boost:race.boostIntensity>0,intensity:race.boostIntensity||0,brake:!!lastControl.brake,drift:race.drifting,throttle:lastControl.throttle||0,collision:race.contactTime>0?race.contactIntensity||0:0,contactKind:race.contactKind,contactTime:race.contactTime||0,hitPoint:race.contactPoint||race.hitPoint||null,flash:race.respawnFlash||0,rivalFX});
  if (phase === 'ready') return;
  const n = race.splits.length,
    shown = race.finished ? scoredLaps(race.lapTimes) : race.lapTimes;
  text('time', formatTime(race.elapsed));
  text('lap', Math.min(3, race.lapTimes.length + 1));
  text('gateText', race.finished ? '全部完成' : '下一门　0' + (race.nextGate + 1));
  Array.from($('gates').children).forEach(
    (el, i) =>
      (el.className = race.finished || i < race.nextGate ? 'on' : i === race.nextGate ? 'next' : '')
  );
  Array.from($('lapList').children).forEach((el, i) => {
    const value = formatTime(
      shown[i] ?? (i === race.lapTimes.length && race.elapsed > 0 ? race.elapsed - race.lapStart : null)
    );
    const child = el.querySelector('span');
    if (child.textContent !== value) child.textContent = value;
  });
  text('best', formatTime(race.finished ? Math.min(...shown) : race.bestLap));
  text('speed', Math.round(race.speed * 3.6));
  updateRanking();
  const boost=(race.boostTime||0), cooldown=(race.boostCooldown||0);
  text('boostState',boost>0?'爆发 '+boost.toFixed(1)+'s':cooldown>0?'冷却 '+cooldown.toFixed(1)+'s':'就绪');
  text('pedalStatus',boost>0?'动力爆发':cooldown>0?cooldown.toFixed(1)+'s':'就绪');
  $('boostMeter').style.width=(boost>0?100*boost/(C.boostDuration||1.5):cooldown>0?100*(1-cooldown/(C.boostCooldown||3)):100)+'%';
  $('boostBox').dataset.status=boost>0?'active':cooldown>0?'cooldown':'ready';
  $('game').dataset.boost=boost>0?'active':cooldown>0?'cooldown':'ready';
  const resetCD=race.respawnCooldown||0;
  text('respawnState',resetCD>0?resetCD.toFixed(1)+'s':'就绪');
  text('respawnPedal',resetCD>0?resetCD.toFixed(1)+'s':'就绪');
  $('game').dataset.respawn=resetCD>0?'cooldown':'ready';
  $('speedBar').setAttribute('stroke-dasharray', Math.min(100,(100 * race.speed) / C.boostMaxSpeed) + ' 100');
  const wrong =
    !race.offTrack &&
    race.speed > 0.25 &&
    (race.x - spineX(race.x)) * Math.sin(race.heading) - race.z * Math.cos(race.heading) < -3;
  text('trackState', race.offTrack ? '离开赛道 · 限速 29' : wrong ? '逆向行驶' : '赛道内 · TRACK');
  $('trackState').classList.toggle('warn', race.offTrack || wrong);
  text('delta', n ? compare(race.splits[n - 1] - currentPace()[n - 1]) : '—');
  let tip = race.elapsed < until ? message : '';
  $('event').dataset.alert='normal';
  if (race.contactTime>0 && (race.contactKind==='inner'||race.contactKind==='outer')) {
    tip='碰撞护栏 · E回正后继续';
    $('event').dataset.alert='impact';
  }else if(race.offTrack)
    tip = '离道　·　向' + (trackDistance(race.x, race.z) > C.radius ? '内' : '外') + '侧驶回蓝线';
  else if (wrong) tip = '逆向行驶　·　请顺时针通过下一门';
  text('event', phase === 'racing' ? tip : '');
  drawMap();
}
function resize() {
  const width = Math.max(1, game.clientWidth),
    height = Math.max(1, game.clientHeight);
  app.resizeCanvas(width, height);
  const rect = (s) => document.querySelector(s).getBoundingClientRect();
  const touch = rect('.touch'),
    feet = rect('.bottom'),
    topBar = rect('.top'),
    left = rect('.left'),
    right = rect('.right');
  const compact = width <= 650 || height <= 510;
  const panelBottom = compact && height > width ? Math.max(left.bottom, right.bottom) : topBar.bottom;
  const top = panelBottom + 11,
    bottom = (touch.height ? touch.top : feet.height ? feet.top : height) - 11;
  const side =
    compact || phase === 'ready' || phase === 'finish'
      ? width / 2 - 4
      : Math.min(width / 2 - left.right, right.left - width / 2) - 11;
  const portrait = height > width * 1.16;
  const halfH = Math.max(1, (bottom - top) / 2),
    halfW = Math.max(1, side);
  const scale = (height / 2) * Math.max((portrait ? 64 : 38) / halfH, (portrait ? 38 : 64) / halfW);
  game.dataset.portrait = String(portrait);
  game.style.setProperty('--track-mid', (top + bottom) / 2 + 'px');
  const followScale = Math.max(12.5, portrait ? 8.4*height/width : 9.7*height/Math.max(240, bottom-top));
  // Car centre near lower half of usable area rather than beneath timer/controls.
  const targetY = top + (bottom-top)*0.64;
  const lead = (targetY-height/2)*2*followScale/height;
  layout = { width, height, scale, portrait, followScale, lead, z: ((height / 2 - (top + bottom) / 2) * 2 * scale) / height };
}
function controls() {
  addEventListener('keydown', (e) => {
    if (e.metaKey || e.ctrlKey || e.altKey) return;
    if (bind[e.code] && phase === 'racing') {
      e.preventDefault();
      if (!e.repeat){held.add(e.code);if(e.code==='KeyE')respawnQueued=true;}
    }
    if (e.repeat) return;
    if (e.code === 'KeyR') {
      e.preventDefault();
      start();
    }
    if (e.code === 'KeyV') changeView();
    if(e.code==='KeyC' && phase==='racing')selectComparison();
    if (e.code === 'KeyP' || e.code === 'Escape') pause();
    if (e.code === 'Enter' && e.target.tagName !== 'BUTTON' && (phase === 'ready' || phase === 'finish'))
      start();
  });
  addEventListener('keyup', (e) => held.delete(e.code));
  addEventListener('blur', () => {
    clearInput();
    sound.setFocused(false);
  });
  addEventListener('focus', () => sound.setFocused(phase !== 'paused' && !document.hidden));
  document.addEventListener('visibilitychange', () => {
    if (document.hidden && phase === 'racing') pause();
    sound.setFocused(!document.hidden && phase !== 'paused' && document.hasFocus());
  });
  $('audio').onclick = async () => {
    await sound.toggle();
    syncAudio();
  };
  document.querySelectorAll('[data-key]').forEach((b) => {
    const k = b.dataset.key;
    b.addEventListener('pointerdown', (e) => {
      if (phase !== 'racing') return;
      e.preventDefault();
      b.setPointerCapture(e.pointerId);
      touches.set(e.pointerId, k);
      if(k==='respawn')respawnQueued=true;
      b.classList.add('down');
    });
    for (const type of ['pointerup', 'pointercancel', 'lostpointercapture'])
      b.addEventListener(type, (e) => {
        touches.delete(e.pointerId);
        if (!pressed(k)) b.classList.remove('down');
      });
  });
  $('view').onclick = changeView;
  $('compare').onclick = selectComparison;
  $('pause').onclick = pause;
  $('resume').onclick = pause;
  $('start').disabled = false;
  $('start').innerHTML = '开始竞速 <span>❯❯</span>';
  startingMarkup = banner.innerHTML;
  $('start').onclick = start;
  $('restart').onclick = start;
  addEventListener('resize', () => {
    resize();
    render();
  });
}
async function boot() {
  const fixture = await (await fetch('./ghost-input.json')).json();
  if (fixture.stepHz !== 60) throw Error('幽灵车记录频率不匹配');
  tape = fixture.inputs;
  const rivals = [await (await fetch('./ghost-easy-input.json')).json(),await (await fetch('./ghost-hard-input.json')).json()];
  if(rivals.some(x=>x.stepHz!==60)) throw Error('幽灵车记录频率不匹配');
  extraTapes=rivals.map(x=>x.inputs);
  // Derive all 12 reference splits from the tape, even when the player is ahead.
  const sample = createRace();
  for (const row of tape) stepRace(sample,replayControl(row));
  if (!sample.finished || sample.splits.length !== 12) throw Error('幽灵车轨迹不完整');
  pace = sample.splits;
  extraPace=extraTapes.map(rows=>{const sample=createRace();
    for(const row of rows)stepRace(sample,replayControl(row));
    if(!sample.finished||sample.splits.length!==12)throw Error('额外幽灵车轨迹不完整');
    return sample.splits;});
  app = new pc.Application(canvas, {
    graphicsDeviceOptions: { alpha: false, antialias: true, preserveDrawingBuffer: true },
  });
  app.graphicsDevice.maxPixelRatio = Math.min(window.devicePixelRatio || 1, 2);
  app.autoRender = false;
  app.maxDeltaTime = 0.75;
  app.setCanvasResolution(pc.RESOLUTION_AUTO);
  app.setCanvasFillMode(pc.FILLMODE_NONE);
  arena = buildArena(app);
  controls();
  syncAudio();
  resize();
  render();
  app.on('update', (dt) => {
    if (!manual && phase === 'racing') {
      accumulator += dt;
      while (accumulator >= C.step && phase === 'racing') {
        accumulator -= C.step;
        tick(input());
      }
      render();
    }
  });
  app.start();
  if (manual)
    window.__RACE_TEST__ = {
      start,
      tick,
      advance: (n, control) => {
        for (let i = 0; i < n; i++) tick(typeof control === 'function' ? control(race) : control);
        render();
      },
      getState: () => JSON.parse(JSON.stringify(race)),
      getGhost: () => JSON.parse(JSON.stringify(ghost)),
      getGhosts:()=>JSON.parse(JSON.stringify([ghost,...extraGhosts])),
      getRanking:()=>ranked(),
      audioState: () => sound.state(),
      app,
      stats: () => ({
        engine: pc.version,
        renderer: app.graphicsDevice.deviceType,
        canvas: [canvas.width, canvas.height],
        entities: app.root.children.length,
        orthoHeight: arena.camera.camera.orthoHeight,
        cameraX: arena.camera.getPosition().x,
        cameraY: arena.camera.getPosition().y,
        lead: arena.cameraLead(),
        visual:arena.visualState(),
        cssSize: [layout.width,layout.height],
        pixelRatio: app.graphicsDevice.maxPixelRatio,
        portrait: layout.portrait,
        cameraZ: arena.camera.getPosition().z,
        phase,
        mode,
      }),
    };
  document.body.dataset.ready = 'true';
}
boot().catch((err) => {
  $('error').hidden = false;
  text('error', '无法启动比赛，请检查 WebGL2 和本地资源。' + err.message);
  console.error(err);
});
