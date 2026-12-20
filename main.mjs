import {mountLeaderboard} from './leaderboard.mjs';
import {WIDTH, HEIGHT, makeWave, step, opponentOf} from './duel.mjs';

const byId = id => document.getElementById(id);
const canvas = byId('arena');
const ctx = canvas.getContext('2d');
const start = byId('start');
const menu = byId('menu');
const leaderboard = mountLeaderboard();
const fighters = [...document.querySelectorAll('[data-fighter]')];
const stick = byId('stick');
const fire = byId('fire');
const sound = byId('sound');
const hud = byId('hud');
const notice = byId('notice');
const images = {};
for (const name of ['arena', 'pilots']) {
  images[name] = new Image();
  images[name].src = './assets/' + name + '.webp';
}
const art = {
  suri: {crop:[33,77,658,721],color:'#ffca58'},
  harshit: {crop:[1062,78,679,720],color:'#fc7568'},
};

let audio;
let laughBuffer;
let laughSource;
let soundOn = false;
let selected = 'suri';
let round = makeWave();
let running = false;
let queuedWave = 0;
let nextLaugh = 10;
let laughter = 0;
let shake = 0;
let flash = 0;
let last = 0;
let stickId = null;
let axis = {x:0,y:0};
let fireId = null;
let tap = 0;
const keys = new Set();
const sparks = [];

sound.addEventListener('click', () => {
  soundOn = !soundOn;
  sound.textContent = soundOn ? 'Sound on' : 'Sound off';
  sound.setAttribute('aria-pressed',String(soundOn));
  if (soundOn) {
    const AudioEngine = window.AudioContext || window.webkitAudioContext;
    if (AudioEngine) {
      audio ||= new AudioEngine();
      audio.resume().then(() => tone(280,520,.12,.09)).catch(() => {});
      laughBuffer ||= fetch('./assets/announcer.mp3')
        .then(response => response.arrayBuffer())
        .then(data => audio.decodeAudioData(data))
        .catch(() => null);
    }
  } else stopLaugh();
});

function tone(from, to, duration, volume, type='triangle') {
  if (!soundOn || !audio || audio.state!=='running') return;
  const time = audio.currentTime;
  const oscillator = audio.createOscillator();
  const gain = audio.createGain();
  const filter = audio.createBiquadFilter();
  filter.type='lowpass';
  filter.frequency.value=1550;
  oscillator.type=type;
  oscillator.frequency.setValueAtTime(from,time);
  oscillator.frequency.exponentialRampToValueAtTime(to,time+duration);
  gain.gain.setValueAtTime(volume,time);
  gain.gain.exponentialRampToValueAtTime(.001,time+duration);
  oscillator.connect(filter).connect(gain).connect(audio.destination);
  oscillator.start(time);
  oscillator.stop(time+duration);
}

fighters.forEach(button => button.addEventListener('click', () => {
  selected=button.dataset.fighter;
  fighters.forEach(item => item.setAttribute('aria-pressed',String(item===button)));
  notice.textContent=`You are ${button.textContent}. The AI is ${opponentOf(selected)}.`;
  tone(270,390,.075,.07);
}));

function begin(wave=1, shield=3) {
  round=makeWave(wave,shield);
  queuedWave=0;
  sparks.length=0;
  flash=0;
  nextLaugh=wave===1 ? 8 : 6;
  running=true;
  clearInput();
  menu.hidden=true;
  hud.hidden=false;
  updateHud();
  notice.textContent=`Wave ${wave}`;
  tone(210,570,.23,.12);
}

menu.addEventListener('submit', event => {
  event.preventDefault();
  if (leaderboard.start()) begin();
});
byId('scores').addEventListener('close',clearInput);
byId('scores-open').addEventListener('click',clearInput);

const direction = {
  KeyA:['x',-1], ArrowLeft:['x',-1], KeyD:['x',1], ArrowRight:['x',1],
  KeyW:['y',-1], ArrowUp:['y',-1], KeyS:['y',1], ArrowDown:['y',1],
};
window.addEventListener('keydown', event => {
  if (!running || !(event.code in direction || event.code==='Space')) return;
  event.preventDefault();
  keys.add(event.code);
  if (event.code==='Space' && !event.repeat) tap=.12;
});
window.addEventListener('keyup',event => keys.delete(event.code));

function setStick(event) {
  const box=stick.getBoundingClientRect();
  const x=event.clientX-box.left-box.width/2;
  const y=event.clientY-box.top-box.height/2;
  const extent=box.width*.30;
  const length=Math.hypot(x,y);
  const scale=length>extent ? extent/length : 1;
  stick.style.setProperty('--x',`${x*scale}px`);
  stick.style.setProperty('--y',`${y*scale}px`);
  axis={x:x*scale/extent,y:y*scale/extent};
  if (Math.hypot(axis.x,axis.y)<.13) axis={x:0,y:0};
}
function resetStick() {
  stickId=null;
  axis={x:0,y:0};
  stick.style.setProperty('--x','0px');
  stick.style.setProperty('--y','0px');
}

stick.addEventListener('pointerdown',event => {
  if (!running || stickId!==null || event.button!==0) return;
  event.preventDefault();
  stickId=event.pointerId;
  stick.setPointerCapture(stickId);
  setStick(event);
});
stick.addEventListener('pointermove',event => {
  if (event.pointerId===stickId) setStick(event);
});
fire.addEventListener('pointerdown',event => {
  if (!running || fireId!==null || event.button!==0) return;
  event.preventDefault();
  fireId=event.pointerId;
  fire.setPointerCapture(fireId);
  fire.classList.add('down');
  tap=.12;
});
fire.addEventListener('click',event => {
  if (running && event.detail===0) tap=.12;
});
for (const type of ['pointerup','pointercancel','lostpointercapture']) {
  stick.addEventListener(type,event => {
    if (event.pointerId===stickId) resetStick();
  });
  fire.addEventListener(type,event => {
    if (event.pointerId===fireId) {
      fireId=null;
      fire.classList.remove('down');
    }
  });
}

function clearInput() {
  keys.clear();
  resetStick();
  fireId=null;
  fire.classList.remove('down');
  tap=0;
}
window.addEventListener('blur',clearInput);
document.addEventListener('visibilitychange',() => {
  if (document.hidden) clearInput();
});

function controls() {
  const vector={...axis};
  for (const [key,[axisName,value]] of Object.entries(direction))
    if (keys.has(key)) vector[axisName]+=value;
  const scale=Math.max(1,Math.hypot(vector.x,vector.y));
  return {x:vector.x/scale,y:vector.y/scale,fire:tap>0 || fireId!==null || keys.has('Space')};
}

function updateHud() {
  byId('shields').textContent=Array.from({length:3},(_,i) => i<round.shield ? '◆' : '◇').join(' ');
  byId('shields').setAttribute('aria-label',`${round.shield} shields`);
  byId('wave').textContent='WAVE '+String(round.wave).padStart(2,'0');
  byId('enemy-hp').textContent='◆'.repeat(round.enemy.hp);
}

function stopLaugh() {
  if (!laughSource) return;
  laughSource.stop();
  laughSource=null;
}

function playLaugh() {
  laughter=3.7;
  if (!soundOn || !laughBuffer) return;
  laughBuffer.then(buffer => {
    if (!soundOn || !buffer || !laughter || audio.state!=='running') return;
    stopLaugh();
    const source=audio.createBufferSource();
    const gain=audio.createGain();
    gain.gain.value=.48;
    source.buffer=buffer;
    source.connect(gain).connect(audio.destination);
    laughSource=source;
    source.onended=() => {
      if (laughSource===source) laughSource=null;
    };
    source.start();
  });
}

function burst(x,y,color,count) {
  for (let i=0;i<count;i++) {
    const angle=Math.random()*Math.PI*2;
    const speed=60+Math.random()*245;
    const life=.2+Math.random()*.29;
    sparks.push({x,y,color,life,max:life,vx:Math.cos(angle)*speed,vy:Math.sin(angle)*speed});
  }
}

function effects(events) {
  for (const event of events) {
    const color=art[event.owner==='player' ? selected : opponentOf(selected)].color;
    if (event.type==='fire') {
      tone(event.owner==='player' ? 590 : 350,87,.14,.095,'sawtooth');
      const pilot=round[event.owner];
      burst(pilot.x+(event.owner==='player'?30:-30),pilot.y+5,color,5);
    } else {
      shake=.20;
      if (event.owner==='enemy') flash=.24;
      burst(event.x,event.y,color,25);
      tone(143,38,.29,.24,'sawtooth');
    }
  }
}

function paintPilot(pilot,name,side,time) {
  if (!pilot.hp) return;
  const {crop,color}=art[name];
  const [sx,sy,sw,sh]=crop;
  const y=pilot.y+Math.sin(time*6+side)*2;
  const x=pilot.x-side*pilot.recoil*6;
  ctx.save();
  ctx.translate(x,y);
  ctx.scale((name==='suri' ? side : -side),1);
  if (pilot.safeUntil>round.time && Math.sin(round.time*58)>.15) ctx.globalAlpha=.45;
  const shadow=ctx.createRadialGradient(0,5,15,0,5,50);
  shadow.addColorStop(0,color+'50');
  shadow.addColorStop(1,color+'00');
  ctx.fillStyle=shadow;
  ctx.fillRect(-52,-48,104,104);
  if (images.pilots.naturalWidth) {
    const width=76;
    const height=width*sh/sw;
    const seam=.60;
    const baseY=-height/2;
    ctx.drawImage(images.pilots,sx,sy,sw,sh*seam,-width/2,baseY,width,height*seam+.4);
    ctx.drawImage(images.pilots,sx,sy+sh*seam,sw,sh*(1-seam),-width/2,
      baseY+height*seam,width,height*(1-seam)+pilot.recoil*6);
  } else {
    ctx.strokeStyle=color;
    ctx.lineWidth=4;
    ctx.beginPath();
    ctx.arc(0,0,32,0,Math.PI*2);
    ctx.stroke();
  }
  ctx.restore();
}

function draw(time) {
  ctx.fillStyle='#0e2026';
  ctx.fillRect(0,0,WIDTH,HEIGHT);
  ctx.save();
  const wobble=laughter ? Math.sin(laughter*32)*2.6 : 0;
  const hitShake=shake ? (Math.random()-.5)*shake*45 : 0;
  ctx.translate(hitShake,0);
  if (images.arena.naturalWidth) {
    ctx.drawImage(images.arena,-4,-4+wobble,WIDTH+8,HEIGHT+8);
  }
  if (laughter && images.arena.naturalWidth) {
    ctx.save();
    ctx.globalAlpha=.13;
    ctx.translate(WIDTH/2,HEIGHT/2);
    ctx.scale(1.04,1.04);
    ctx.drawImage(images.arena,-WIDTH/2,-HEIGHT/2,WIDTH,HEIGHT);
    ctx.restore();
  }
  ctx.fillStyle='rgba(4,17,20,.26)';
  ctx.fillRect(0,0,WIDTH,HEIGHT);
  ctx.fillStyle='#08191c88';
  ctx.fillRect(WIDTH/2-4,0,8,HEIGHT);
  ctx.strokeStyle='#6bb3a47a';
  ctx.setLineDash([7,10]);
  ctx.beginPath();
  ctx.moveTo(WIDTH/2,.5);
  ctx.lineTo(WIDTH/2,HEIGHT);
  ctx.stroke();
  ctx.setLineDash([]);
  for (const shot of round.shots) {
    const color=art[shot.owner==='player' ? selected : opponentOf(selected)].color;
    ctx.save();
    ctx.translate(shot.x,shot.y);
    ctx.rotate(Math.atan2(shot.vy,shot.vx));
    const gradient=ctx.createLinearGradient(-29,0,7,0);
    gradient.addColorStop(0,color+'00');
    gradient.addColorStop(.78,color);
    gradient.addColorStop(1,'#fff8d9');
    ctx.shadowColor=color;
    ctx.shadowBlur=9;
    ctx.fillStyle=gradient;
    ctx.fillRect(-29,-3,36,6);
    ctx.restore();
  }
  paintPilot(round.player,selected,1,time);
  paintPilot(round.enemy,opponentOf(selected),-1,time);
  for(const p of sparks) {
    ctx.globalAlpha=p.life/p.max;
    ctx.fillStyle=p.color;
    ctx.fillRect(p.x,p.y,3,3);
  }
  ctx.globalAlpha=1;
  if (flash) {
    ctx.fillStyle=`rgba(255,75,43,${flash*.58})`;
    ctx.fillRect(0,0,WIDTH,HEIGHT);
  }
  if (queuedWave) {
    ctx.textAlign='center';
    ctx.font='900 40px system-ui';
    ctx.fillStyle='#fff0c5';
    ctx.shadowColor='#000';
    ctx.shadowBlur=14;
    ctx.fillText('WAVE CLEAR',WIDTH/2,HEIGHT/2);
    ctx.shadowBlur=0;
  }
  ctx.restore();
}

function frame(milliseconds) {
  const time=milliseconds/1000;
  const dt=last ? Math.min(.033,time-last) : 0;
  last=time;
  if (byId('scores').open) {
    requestAnimationFrame(frame);
    return;
  }
  if (running && !round.result) {
    const changes=step(round,controls(),dt);
    effects(changes);
    tap=Math.max(0,tap-dt);
    if (changes.some(event => event.type==='hit')) updateHud();
    if (round.time>nextLaugh) {
      playLaugh();
      nextLaugh+=14;
    }
    if (round.result==='clear') {
      queuedWave=.83;
      playLaugh();
      notice.textContent='Wave clear';
      leaderboard.score(round.wave);
    }
    if (round.result==='loss') {
      playLaugh();
      running=false;
      clearInput();
      byId('screen-title').textContent='Wave '+round.wave;
      start.firstChild.textContent='Retry AI ';
      menu.hidden=false;
      notice.textContent='Run ended on wave '+round.wave;
    }
  } else if (queuedWave) {
    queuedWave=Math.max(0,queuedWave-dt);
    if (!queuedWave) begin(round.wave+1,round.shield);
  }
  laughter=Math.max(0,laughter-dt);
  shake=Math.max(0,shake-dt);
  flash=Math.max(0,flash-dt);
  for (let i=sparks.length-1;i>=0;i--) {
    const p=sparks[i];
    p.x+=p.vx*dt; p.y+=p.vy*dt; p.life-=dt;
    if (p.life<=0) sparks.splice(i,1);
  }
  draw(time);
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
