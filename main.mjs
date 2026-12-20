import {mountLeaderboard} from './leaderboard.mjs';
import {WIDTH, HEIGHT, makeWave, step, opponentOf, rewardAfter, activePower, POWER_SECONDS} from './duel.mjs';

const byId = id => document.getElementById(id);
const canvas = byId('arena');
const ctx = canvas.getContext('2d');
const menu = byId('menu');
const leaderboard = mountLeaderboard();
const fighters = [...document.querySelectorAll('[data-fighter]')];
const stick = byId('stick');
const fire = byId('fire');
const sound = byId('sound');
const hud = byId('hud');
const powerBadge=byId('power-status');
const notice = byId('notice');
const screenTitle=byId('screen-title');
const interlude=byId('interlude');
const rewardText=byId('reward');
const consoleCase=document.querySelector('.console');
const loadImage=path => Object.assign(new Image(),{src:'./assets/'+path});
const arena=loadImage('SoumitraSir1.jpeg');
const art={
  suri:{image:loadImage('1.1.png'),crop:[46,49,319,351],color:'#ffdb49',seam:.33,name:'Suri'},
  harshit:{image:loadImage('2.1.png'),crop:[0,6,400,394],color:'#ff665b',seam:.52,name:'Harshit'},
};
const clips={
  fire:{path:'Gun%2BSilencer.mp3',volume:.42},
  hit:{path:'Grenade%2B1.mp3',volume:.34},
};
let audio;
let soundOn = false;
let selected = 'suri';
let round = makeWave();
let running = false;
let queuedWave = 0;
let reward;
let shake = 0;
let flash = 0;
let last = 0;
let stickId = null;
let axis = {x:0,y:0};
let movement={x:0,y:0};
let anchor;
let fireId = null;
let tap = 0;
const keys = new Set();
const sparks = [];

sound.addEventListener('click', () => {
  soundOn=!soundOn;
  sound.textContent=soundOn ? 'Sound on' : 'Sound off';
  sound.setAttribute('aria-pressed',String(soundOn));
  const AudioEngine=window.AudioContext || window.webkitAudioContext;
  if (!soundOn || !AudioEngine) return;
  audio ||= new AudioEngine();
  audio.resume().catch(() => {});
  for (const clip of Object.values(clips)) {
    clip.buffer ||= fetch('./assets/'+clip.path)
      .then(response => response.arrayBuffer())
      .then(data => audio.decodeAudioData(data)).catch(() => null);
  }
});

function playEffect(name) {
  const clip=clips[name];
  if (!soundOn || !clip.buffer) return;
  clip.buffer.then(buffer => {
    if (!soundOn || !buffer || audio.state!=='running') return;
    const source=audio.createBufferSource();
    const gain=audio.createGain();
    source.buffer=buffer;
    gain.gain.value=clip.volume;
    source.connect(gain).connect(audio.destination);
    source.start();
  });
}

const quote=name => `Das rupaye ki Pepsi, ${art[name].name} sir sexy`;
fighters.forEach(button => button.addEventListener('click', () => {
  selected=button.dataset.fighter;
  fighters.forEach(item => item.setAttribute('aria-pressed',String(item===button)));
  const rival=art[opponentOf(selected)].name;
  byId('start-label').textContent='Play against '+rival;
  notice.textContent=`You play as ${art[selected].name}, against ${rival}.`;
}));

function begin(wave=1, perks={}) {
  round=makeWave(wave,perks);
  queuedWave=0;
  sparks.length=0;
  flash=0;
  running=true;
  clearInput();
  menu.hidden=true;
  interlude.hidden=true;
  rewardText.hidden=true;
  consoleCase.classList.add('playing');
  hud.hidden=false;
  updateHud();
  updatePowerStatus();
  notice.textContent=`Score ${wave-1}`;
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
  const x=event.clientX-(anchor?.x ?? box.left+box.width/2);
  const y=event.clientY-(anchor?.y ?? box.top+box.height/2);
  const extent=box.width*.30;
  const length=Math.hypot(x,y);
  const scale=length>extent ? extent/length : 1;
  stick.style.setProperty('--x',`${x*scale}px`);
  stick.style.setProperty('--y',`${y*scale}px`);
  const travel=Math.min(1,length/extent);
  const input=length ? Math.max(0,(travel-.10)/.90)/length : 0;
  axis={x:x*input,y:y*input};
}
function resetStick() {
  stickId=null;
  anchor=null;
  stick.classList.remove('dragging');
  axis={x:0,y:0};
  stick.style.setProperty('--x','0px');
  stick.style.setProperty('--y','0px');
}

stick.addEventListener('pointerdown',event => {
  if (!running || stickId!==null || event.button!==0) return;
  event.preventDefault();
  stickId=event.pointerId;
  anchor=event.pointerType==='touch' ? {x:event.clientX,y:event.clientY} : null;
  stick.classList.add('dragging');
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
  movement={x:0,y:0};
  resetStick();
  fireId=null;
  fire.classList.remove('down');
  tap=0;
}
window.addEventListener('blur',clearInput);
document.addEventListener('visibilitychange',() => {
  if (document.hidden) clearInput();
});

function controls(dt) {
  const ease=1-Math.exp(-dt*32);
  movement.x+=(axis.x-movement.x)*ease;
  movement.y+=(axis.y-movement.y)*ease;
  const vector={...movement};
  for (const [key,[axisName,value]] of Object.entries(direction))
    if (keys.has(key)) vector[axisName]+=value;
  const scale=Math.max(1,Math.hypot(vector.x,vector.y));
  return {x:vector.x/scale,y:vector.y/scale,fire:tap>0 || fireId!==null || keys.has('Space')};
}

function updateHud() {
  byId('shields').textContent=Array.from({length:Math.max(3,round.shield)},(_,i) => i<round.shield ? '◆' : '◇').join(' ');
  byId('shields').setAttribute('aria-label',`${round.shield} shields`);
  byId('score-value').textContent=String(round.wave-(round.result==='clear'?0:1)).padStart(2,'0');
  byId('enemy-hp').textContent='◆'.repeat(round.enemy.hp);
}

function updatePowerStatus() {
  const power=activePower(round);
  powerBadge.hidden=!power;
  if (power) {
    const label=power==='speed'?'Speed':'Double shot';
    const text=`${label} · ${Math.ceil(POWER_SECONDS-round.time)}s`;
    if (powerBadge.textContent!==text) powerBadge.textContent=text;
  }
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
      playEffect('fire');
      const pilot=round[event.owner];
      burst(pilot.x+pilot.facing*30,pilot.y+5,color,5);
    } else if (event.type==='warp' || event.type==='bounce') {
      burst(event.x,event.y,'#ffc58d',event.type==='warp'?26:9);
    } else {
      shake=.20;
      if (event.owner==='enemy') flash=.24;
      burst(event.x,event.y,color,25);
      playEffect('hit');
    }
  }
}

function paintPilot(pilot,name,side,time) {
  if (!pilot.hp || (pilot===round.enemy && round.warp)) return;
  const {image,crop,color,seam}=art[name];
  const [sx,sy,sw,sh]=crop;
  const y=pilot.y+Math.sin(time*4+side)*1.7;
  ctx.save();
  ctx.translate(pilot.x-pilot.facing*pilot.recoil*5,y);
  if (pilot.safeUntil>round.time && Math.sin(round.time*55)>.15) ctx.globalAlpha=.48;
  if (pilot.surgeUntil>round.time) {
    ctx.strokeStyle='#ffab60c9';
    ctx.lineWidth=3;
    ctx.beginPath();
    ctx.ellipse(0,49,51,12,0,0,Math.PI*2);
    ctx.stroke();
  }
  ctx.fillStyle=color;
  ctx.shadowColor='#092536';
  ctx.shadowBlur=7;
  ctx.fillRect(-26,54,52,4);
  ctx.shadowBlur=0;
  if (image.naturalWidth) {
    const width=103;
    const height=width*sh/sw;
    const top=-height/2;
    ctx.drawImage(image,sx,sy,sw,sh*seam,-width/2,top,width,height*seam+.5);
    ctx.drawImage(image,sx,sy+sh*seam,sw,sh*(1-seam),-width/2,
      top+height*seam,width,height*(1-seam)+pilot.recoil*3.5);
  }
  ctx.restore();
}

function draw(time) {
  ctx.fillStyle='#0e2026';
  ctx.fillRect(0,0,WIDTH,HEIGHT);
  ctx.save();
  const hitShake=shake ? (Math.random()-.5)*shake*28 : 0;
  ctx.translate(hitShake,0);
  if (arena.naturalWidth) ctx.drawImage(arena,0,6,800,730,-4,-4,WIDTH+8,HEIGHT+8);
  ctx.fillStyle='rgba(2,18,26,.12)';
  ctx.fillRect(0,0,WIDTH,HEIGHT);
  if (queuedWave) {
    const pulse=Math.max(0,queuedWave-2.2);
    const glow=ctx.createRadialGradient(WIDTH*.59,HEIGHT*.25,12,WIDTH*.59,HEIGHT*.25,280);
    glow.addColorStop(0,`rgba(255,148,83,${pulse*.48})`);
    glow.addColorStop(1,'rgba(255,148,83,0)');
    ctx.fillStyle=glow;
    ctx.fillRect(0,0,WIDTH,HEIGHT);
  }
  if (round.warp) {
    ctx.strokeStyle='#ffcf91';
    ctx.lineWidth=3;
    ctx.setLineDash([10,9]);
    ctx.beginPath();
    ctx.arc(round.warp.x,round.warp.y,44+Math.sin(time*25)*5,0,Math.PI*2);
    ctx.stroke();
    ctx.setLineDash([]);
  }
  for (const shot of round.shots) {
    const color=shot.bank?'#ffd7a1':art[shot.owner==='player' ? selected : opponentOf(selected)].color;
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
  if (activePower(round)==='speed' && Math.hypot(round.player.vx,round.player.vy)>180) {
    const mx=round.player.vx/565;
    const my=round.player.vy/565;
    ctx.strokeStyle='#ffc85e86';
    ctx.lineWidth=3;
    for (let i=0;i<3;i++) {
      const offset=i*13-13;
      ctx.beginPath();
      ctx.moveTo(round.player.x-mx*43+offset,round.player.y-my*43);
      ctx.lineTo(round.player.x-mx*(76+i*6)+offset,round.player.y-my*(76+i*6));
      ctx.stroke();
    }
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
    const changes=step(round,controls(dt),dt);
    effects(changes);
    updatePowerStatus();
    tap=Math.max(0,tap-dt);
    if (changes.some(event => event.type==='hit')) updateHud();
    if (round.result==='clear') {
      clearInput();
      reward=rewardAfter(round);
      queuedWave=2.85;
      const rival=art[opponentOf(selected)].name;
      byId('dialogue').textContent=quote(selected);
      byId('banter').textContent=round.wave%2 ? `${rival}: Aur dada gaay!` : 'Soumitra sir: Bas? Phir se.';
      rewardText.textContent=reward.label;
      rewardText.dataset.kind=reward.kind;
      rewardText.style.left=`${Math.max(20,Math.min(43,round.player.x/WIDTH*100))}%`;
      rewardText.style.top=`${Math.max(27,Math.min(73,round.player.y/HEIGHT*100))}%`;
      rewardText.hidden=false;
      interlude.hidden=false;
      notice.textContent=`Knockout. Score ${round.wave}. ${quote(selected)}. ${reward.label}.`;
      leaderboard.score(round.wave);
    }
    if (round.result==='loss') {
      running=false;
      clearInput();
      consoleCase.classList.remove('playing');
      hud.hidden=true;
      screenTitle.textContent=quote(opponentOf(selected));
      menu.hidden=false;
      notice.textContent='Final score '+(round.wave-1);
    }
  } else if (queuedWave) {
    queuedWave=Math.max(0,queuedWave-dt);
    if (!queuedWave) begin(round.wave+1,reward);
  }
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
