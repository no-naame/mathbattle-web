export const WIDTH = 900;
export const HEIGHT = 500;
export const FIGHTER_WIDTH = 40;
export const FIGHTER_HEIGHT = 60;
export const HALF = WIDTH / 2;
export const DIVIDER = 10;
const SHOT_SPEED = 600;
const MOVE_SPEED = 540;
const FIRE_INTERVAL = .26;
const BULLET_WIDTH = 10;
const BULLET_HEIGHT = 5;

export function createRound() {
  return {
    yellow: { x: 100, y: 200, cooldown: 0 },
    red: { x: 700, y: 200, cooldown: 0 },
    shots: [],
    winner: null,
    elapsed: 0,
  };
}

function move(ship, input, dt, minX, maxX) {
  const x = Number(Boolean(input.right)) - Number(Boolean(input.left));
  const y = Number(Boolean(input.down)) - Number(Boolean(input.up));
  const distance = MOVE_SPEED * dt / (Math.hypot(x, y) || 1);
  ship.x = Math.min(maxX, Math.max(minX, ship.x + x * distance));
  ship.y = Math.min(HEIGHT - FIGHTER_HEIGHT, Math.max(0, ship.y + y * distance));
}

export function cpuInput(round) {
  const { red, yellow } = round;
  const phase = Math.sin(round.elapsed * 2);
  const desiredY = yellow.y + (Math.abs(phase) > .72 ? 78 * Math.sign(phase) : 0);
  return {
    up: red.y - desiredY > 9,
    down: desiredY - red.y > 9,
    fire: round.elapsed > .9 && Math.abs(red.y - yellow.y) < 21 && red.cooldown <= 0,
  };
}

export function step(round, dt, yellowInput, redInput) {
  if (round.winner) return [];
  const effects = [];
  round.elapsed += dt;
  move(round.yellow, yellowInput, dt, 0, HALF - DIVIDER / 2 - FIGHTER_WIDTH);
  move(round.red, redInput, dt, HALF + DIVIDER / 2, WIDTH - FIGHTER_WIDTH);

  for (const [owner, input] of [['yellow', yellowInput], ['red', redInput]]) {
    const ship = round[owner];
    ship.cooldown = Math.max(0, ship.cooldown - dt);
    if (input.fire && ship.cooldown === 0) {
      const fromLeft = owner === 'yellow';
      round.shots.push({
        owner,
        x: fromLeft ? ship.x + FIGHTER_WIDTH : ship.x - BULLET_WIDTH,
        y: ship.y + (FIGHTER_HEIGHT - BULLET_HEIGHT) / 2,
      });
      ship.cooldown = owner === 'red' && input.cpu ? .9 : FIRE_INTERVAL;
      effects.push('fire');
    }
  }

  const hits = new Set();
  round.shots = round.shots.filter(shot => {
    const oldX = shot.x;
    const fromLeft = shot.owner === 'yellow';
    shot.x += (fromLeft ? 1 : -1) * SHOT_SPEED * dt;
    const target = fromLeft ? round.red : round.yellow;
    if (
      Math.min(oldX, shot.x) < target.x + FIGHTER_WIDTH &&
      Math.max(oldX, shot.x) + BULLET_WIDTH > target.x &&
      shot.y < target.y + FIGHTER_HEIGHT &&
      shot.y + BULLET_HEIGHT > target.y
    ) {
      hits.add(shot.owner);
      return false;
    }
    return shot.x < WIDTH && shot.x + BULLET_WIDTH > 0;
  });
  if (hits.size) {
    round.winner = hits.size === 2 ? 'draw' : [...hits][0];
    effects.push('hit');
  }
  return effects;
}
