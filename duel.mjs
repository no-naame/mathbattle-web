export const WIDTH = 900;
export const HEIGHT = 720;
const MID = WIDTH / 2;
const RADIUS = 41;
const DX_MIN = 52;
const DY_MIN = 66;
const DY_MAX = HEIGHT - 59;
const clamp = (n, min, max) => Math.max(min, Math.min(max, n));

export const opponentOf = fighter => fighter === 'suri' ? 'harshit' : 'suri';

export function makeWave(wave = 1, shield = 3, speed = 0, spread = 1) {
  return {
    wave, shield, speed, spread, time: 0, result: null, shots: [],
    player: {x:143,y:365,hp:shield,cooldown:0,recoil:0,vy:0},
    enemy: {x:754,y:331,hp:Math.min(4, 2 + Math.floor((wave-1)/3)),cooldown:.75,recoil:0,vy:0},
  };
}

export function rewardAfter({wave,shield,speed,spread}) {
  const state={shield,speed,spread};
  if ((wave%3===0 || shield===1) && shield<4)
    return {...state,shield:shield+1,label:'+1 LIFELINE',kind:'life'};
  if (wave%3!==2 && speed<255)
    return {...state,speed:speed+85,label:'+1 SPEED',kind:'speed'};
  if (spread<4)
    return {...state,spread:spread+1,label:`${spread+1}× SHOT`,kind:'spread'};
  if (shield<4)
    return {...state,shield:shield+1,label:'+1 LIFELINE',kind:'life'};
  return {...state,label:'FULL POWER',kind:'full'};
}

function projectile(source, owner, direction, angle, speed) {
  const vx = Math.cos(angle) * speed * direction;
  const vy = Math.sin(angle) * speed;
  return {owner,x:source.x+direction*RADIUS,y:source.y+5,vx,vy};
}

function go(pilot, dx, dy, speed, dt, low, high) {
  pilot.x = clamp(pilot.x + dx * speed * dt, low, high);
  const priorY = pilot.y;
  pilot.y = clamp(pilot.y + dy * speed * dt, DY_MIN, DY_MAX);
  pilot.vy = (pilot.y-priorY)/dt;
}

export function step(state, input, dt) {
  if (state.result || dt <= 0) return [];
  const {player,enemy,wave} = state;
  const effects = [];
  state.time += dt;
  for (const ship of [player,enemy]) {
    ship.cooldown = Math.max(0,ship.cooldown-dt);
    ship.recoil = Math.max(0,ship.recoil-dt*4.8);
  }
  go(player,input.x,input.y,505+state.speed,dt,DX_MIN,MID-56);
  const level = Math.min(10,wave-1);
  const beat = Math.sin(state.time*(2.6+level*.23));
  const threat = state.shots.find(shot => shot.owner === 'player' && enemy.x-shot.x < 150+level*9 &&
    enemy.x>shot.x && Math.abs(shot.y-enemy.y)<RADIUS+7);
  const drift = state.time < .72 ? .18 : beat;
  const target = threat && wave > 1 ? enemy.y + (enemy.y < DY_MAX-66 && (enemy.y>threat.y || enemy.y<DY_MIN+66) ? 90 : -90)
    : player.y + (48 + level*4)*drift;
  go(enemy,Math.sin(state.time*1.65)*.35,clamp((target-enemy.y)/59,-1,1),
    325+level*19,dt,MID+56,WIDTH-DX_MIN);
  if (input.fire && !player.cooldown) {
    for (let i=0;i<state.spread;i++) {
      const angle=(i-(state.spread-1)/2)*.115;
      state.shots.push(projectile(player,'player',1,angle,860));
    }
    player.cooldown=.19;
    player.recoil=1;
    effects.push({type:'fire',owner:'player'});
  }
  if (!enemy.cooldown && Math.abs(player.y-enemy.y) < 145+level*8) {
    const aim = clamp((player.y+player.vy*(.055+level*.011)-enemy.y)/(enemy.x-player.x),-.42,.42);
    state.shots.push(projectile(enemy,'enemy',-1,Math.atan(aim),640+level*29));
    if (wave>=4 && Math.sin(state.time*3)>.3)
      state.shots.push(projectile(enemy,'enemy',-1,Math.atan(aim)+.14,640+level*29));
    enemy.cooldown=.63-level*.037;
    enemy.recoil=1;
    effects.push({type:'fire',owner:'enemy'});
  }
  state.shots = state.shots.filter(shot => {
    const target = shot.owner==='player' ? enemy : player;
    const oldX=shot.x;
    shot.x+=shot.vx*dt;
    shot.y+=shot.vy*dt;
    if (target.hp && Math.min(oldX,shot.x)<target.x+RADIUS-5 &&
        Math.max(oldX,shot.x)>target.x-RADIUS+5 && Math.abs(shot.y-target.y)<RADIUS-3) {
      if (shot.owner==='player' || state.time >= (target.safeUntil || 0)) {
        target.hp--;
        target.safeUntil=state.time+.46;
        effects.push({type:'hit',owner:shot.owner,x:target.x,y:target.y});
      }
      return false;
    }
    return shot.x>-25 && shot.x<WIDTH+25 && shot.y>0 && shot.y<HEIGHT;
  });
  state.shield=player.hp;
  if (!player.hp) state.result='loss';
  else if (!enemy.hp) state.result='clear';
  return effects;
}
