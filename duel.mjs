export const WIDTH = 900;
export const HEIGHT = 720;
export const POWER_SECONDS = 8;
const RADIUS = 36;
const PAD_X = 51;
const PAD_TOP = 68;
const PAD_BOTTOM = HEIGHT - 58;
const SHOT_LIMIT = 2;
const clamp = (n, min, max) => Math.max(min, Math.min(max, n));

export const opponentOf = fighter => fighter === 'suri' ? 'harshit' : 'suri';

export function makeWave(wave = 1, {shield=3, power=null}={}) {
  return {
    wave, shield, power, time:0, result:null, shots:[], warp:null,
    nextWarp: wave >= 3 ? 10 : Infinity,
    nextTrick: wave >= 2 ? Math.max(2.2,5-wave*.23) : Infinity,
    player:{x:143,y:365,hp:shield,cooldown:0,recoil:0,vx:0,vy:0,facing:1,safeUntil:0},
    enemy:{x:754,y:331,hp:Math.min(7,2+Math.floor((wave-1)/3)),cooldown:1.05,recoil:0,vx:0,vy:0,facing:-1,safeUntil:0,surgeUntil:0},
  };
}

export function activePower(state) {
  return state.time < POWER_SECONDS ? state.power : null;
}

export function rewardAfter({wave,shield}) {
  if ((wave%3===0 || shield===1) && shield<4)
    return {shield:shield+1,power:null,label:'+1 LIFELINE',kind:'life'};
  if (wave%3===2)
    return {shield,power:'double',label:'DOUBLE SHOT · 8 SEC',kind:'spread'};
  return {shield,power:'speed',label:'SPEED UP · 8 SEC',kind:'speed'};
}

function projectile(source, owner, angle, speed, bank=false) {
  const dx=Math.cos(angle);
  const dy=Math.sin(angle);
  return {owner,x:source.x+dx*RADIUS,y:source.y+dy*RADIUS,vx:dx*speed,vy:dy*speed,bank,bounces:bank?1:0};
}

function go(pilot, dx, dy, speed, dt) {
  const scale=Math.max(1,Math.hypot(dx,dy));
  const x=clamp(pilot.x+dx/scale*speed*dt,PAD_X,WIDTH-PAD_X);
  const y=clamp(pilot.y+dy/scale*speed*dt,PAD_TOP,PAD_BOTTOM);
  pilot.vx=(x-pilot.x)/dt;
  pilot.vy=(y-pilot.y)/dt;
  pilot.x=x;
  pilot.y=y;
}

function steerRival(state, level, dt) {
  const {player,enemy,time}=state;
  const dx=player.x-enemy.x;
  const dy=player.y-enemy.y;
  const distance=Math.hypot(dx,dy)||1;
  const orbit=Math.sin(time*1.35)>.13 ? 1 : -1;
  const pressure=clamp((distance-(195-level*3))/87,-1,1);
  let moveX=dx/distance*pressure-dy/distance*.69*orbit;
  let moveY=dy/distance*pressure+dx/distance*.69*orbit;
  for (const shot of state.shots) {
    if (shot.owner!=='player') continue;
    const gapX=enemy.x-shot.x;
    const gapY=enemy.y-shot.y;
    const eta=(gapX*shot.vx+gapY*shot.vy)/(shot.vx**2+shot.vy**2);
    if (eta<=0 || eta>.14+level*.005) continue;
    const missX=gapX-shot.vx*eta;
    const missY=gapY-shot.vy*eta;
    if (Math.hypot(missX,missY)>48) continue;
    const speed=Math.hypot(shot.vx,shot.vy);
    const rightX=-shot.vy/speed;
    const rightY=shot.vx/speed;
    const sign=(missX*rightX+missY*rightY)>0 ? 1 : -1;
    const safe=enemy.x+rightX*sign*75>PAD_X && enemy.x+rightX*sign*75<WIDTH-PAD_X &&
      enemy.y+rightY*sign*75>PAD_TOP && enemy.y+rightY*sign*75<PAD_BOTTOM;
    const dodge=safe ? sign : -sign;
    const response=.43+level*.081;
    moveX+=rightX*dodge*response;
    moveY+=rightY*dodge*response;
    break;
  }
  const surge=time<enemy.surgeUntil ? 100 : 0;
  go(enemy,moveX,moveY,280+level*14+surge,dt);
}

function startWarp(state, level, random) {
  const {player,enemy,time}=state;
  const moving=Math.hypot(player.vx,player.vy)>40;
  const away=moving ? Math.atan2(-player.vy,-player.vx) : Math.atan2(player.y-enemy.y,player.x-enemy.x);
  const directions=[0,.8,-.8,1.6,-1.6,Math.PI];
  const positions=directions.map(offset => {
    const angle=away+offset;
    return {x:clamp(player.x+Math.cos(angle)*190,PAD_X,WIDTH-PAD_X),
      y:clamp(player.y+Math.sin(angle)*190,PAD_TOP,PAD_BOTTOM)};
  });
  const spot=positions.find(p=>Math.hypot(p.x-player.x,p.y-player.y)>145) || positions[0];
  state.warp={...spot,ends:time+.6};
  state.nextWarp=time+Math.max(8,15-level*.38)+random()*4;
}

function closestDistance(x,y,a,b) {
  const dx=b.x-a.x;
  const dy=b.y-a.y;
  const fraction=clamp(((x-a.x)*dx+(y-a.y)*dy)/(dx*dx+dy*dy||1),0,1);
  return Math.hypot(x-a.x-dx*fraction,y-a.y-dy*fraction);
}

function moveShot(state, shot, dt, effects) {
  const target=shot.owner==='player'?state.enemy:state.player;
  const start={x:shot.x,y:shot.y};
  const end={x:shot.x+shot.vx*dt,y:shot.y+shot.vy*dt};
  const edges=[
    end.x<0 ? [0,'x'] : end.x>WIDTH ? [WIDTH,'x'] : null,
    end.y<0 ? [0,'y'] : end.y>HEIGHT ? [HEIGHT,'y'] : null,
  ].filter(Boolean).map(([edge,axis])=>({axis,t:(edge-start[axis])/(end[axis]-start[axis])}));
  const edge=edges.sort((a,b)=>a.t-b.t)[0];
  const points=[start];
  if (edge && shot.bounces) {
    const impact={x:start.x+shot.vx*dt*edge.t,y:start.y+shot.vy*dt*edge.t};
    points.push(impact);
    const component=edge.axis==='x'?'vx':'vy';
    shot[component]*=-1;
    shot.bounces--;
    end.x=impact.x+shot.vx*dt*(1-edge.t);
    end.y=impact.y+shot.vy*dt*(1-edge.t);
    effects.push({type:'bounce',owner:shot.owner,...impact});
  }
  points.push(end);
  shot.x=end.x;
  shot.y=end.y;
  const canHit=target.hp && !(shot.owner==='player' && state.warp);
  if (canHit && points.slice(1).some((p,i)=>closestDistance(target.x,target.y,points[i],p)<RADIUS)) {
    if (state.time>=target.safeUntil) {
      target.hp--;
      target.safeUntil=state.time+(shot.owner==='player'?.10:.55);
      effects.push({type:'hit',owner:shot.owner,x:target.x,y:target.y});
    }
    return false;
  }
  return end.x>=0 && end.x<=WIDTH && end.y>=0 && end.y<=HEIGHT;
}

export function step(state,input,dt,random=Math.random) {
  if (state.result || dt<=0) return [];
  const {player,enemy,wave}=state;
  const effects=[];
  state.time+=dt;
  for (const pilot of [player,enemy]) {
    pilot.cooldown=Math.max(0,pilot.cooldown-dt);
    pilot.recoil=Math.max(0,pilot.recoil-dt*4.8);
  }
  const level=Math.min(22,wave-1);
  const power=activePower(state);
  go(player,input.x,input.y,power==='speed'?565:450,dt);

  if (!state.warp && state.time>=state.nextWarp) startWarp(state,level,random);
  if (state.warp && state.time>=state.warp.ends) {
    enemy.x=state.warp.x;
    enemy.y=state.warp.y;
    enemy.cooldown=Math.max(.52,enemy.cooldown);
    effects.push({type:'warp',owner:'enemy',x:enemy.x,y:enemy.y});
    state.warp=null;
  }
  if (!state.warp) steerRival(state,level,dt);

  const assist=Math.min(.15,Math.hypot(enemy.x-player.x,enemy.y-player.y)/1700);
  const aim=Math.atan2(enemy.y+enemy.vy*assist-player.y,enemy.x+enemy.vx*assist-player.x);
  player.facing=enemy.x>=player.x?1:-1;
  enemy.facing=-player.facing;
  const playerRoom=SHOT_LIMIT-state.shots.filter(s=>s.owner==='player').length;
  if (input.fire && !player.cooldown && playerRoom>0) {
    const count=power==='double' && playerRoom===2 ? 2 : 1;
    for(let i=0;i<count;i++) {
      const angle=aim+(i-(count-1)/2)*.14;
      state.shots.push(projectile(player,'player',angle,720));
    }
    player.cooldown=.38;
    player.recoil=1;
    effects.push({type:'fire',owner:'player'});
  }

  const rivalRoom=SHOT_LIMIT-state.shots.filter(s=>s.owner==='enemy').length;
  const distance=Math.hypot(player.x-enemy.x,player.y-enemy.y);
  if (!state.warp && !enemy.cooldown && rivalRoom && distance>RADIUS*1.85) {
    const trick=state.time>=state.nextTrick;
    const bank=trick && random()<.65;
    const lead=Math.min(.21,.07+level*.009);
    const aimX=player.x+player.vx*lead;
    const aimY=player.y+player.vy*lead;
    const wall=enemy.x<WIDTH/2 ? 0 : WIDTH;
    let angle=Math.atan2(aimY-enemy.y,(bank?wall*2-aimX:aimX)-enemy.x);
    if (!bank) angle+=Math.sin(state.time*4.9)*Math.max(.045,.20-level*.007);
    if (trick && !bank) angle+=(random()-.5)*.7;
    state.shots.push(projectile(enemy,'enemy',angle,490+level*16,bank));
    if (trick) {
      state.nextTrick=state.time+Math.max(3.4,7-level*.19)+random()*3;
      if (wave>=4) enemy.surgeUntil=state.time+2;
    }
    enemy.cooldown=Math.max(.51,1.05-level*.024);
    enemy.recoil=1;
    effects.push({type:'fire',owner:'enemy'});
  }

  state.shots=state.shots.filter(shot=>moveShot(state,shot,dt,effects));
  state.shield=player.hp;
  if (!player.hp) state.result='loss';
  else if (!enemy.hp) state.result='clear';
  return effects;
}
