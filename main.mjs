import {
  WIDTH, HEIGHT, HALF, DIVIDER, FIGHTER_WIDTH, FIGHTER_HEIGHT, createRound, step, cpuInput,
} from './duel.mjs';

const mode = document.querySelector('#mode');
const arena = document.querySelector('#arena');
const canvas = document.querySelector('#field');
const ctx = canvas.getContext('2d');
const status = document.querySelector('#status');
const result = document.querySelector('#result');
const sound = document.querySelector('#sound');
const rematch = document.querySelector('#rematch');
const start = document.querySelector('#start');
const redControls = document.querySelector('[data-player="red"]');
const opponent = document.querySelector('#opponent');

const presets = {
  classic: ['SoumitraSir1.jpeg', '1.1.png', '2.1.png'],
  campus: ['2.jpeg', '1.png', '2.png'],
  orbit: ['space.png', 'spaceship_yellow.png', 'spaceship_red.png'],
};
const art = Object.fromEntries(Object.entries(presets).map(([name, filenames]) => [
  name, filenames.map(filename => Object.assign(new Image(), { src: 'assets/' + filename })),
]));
const audio = {
  fire: new Audio('assets/Gun%2BSilencer.mp3'),
  hit: new Audio('assets/Grenade%2B1.mp3'),
};
audio.fire.volume = .33;
audio.hit.volume = .43;

const keys = new Set();
const pointers = new Map();
const pendingFire = new Set();
const bindings = {
  yellow: { up: 'KeyW', down: 'KeyS', left: 'KeyA', right: 'KeyD', fire: 'Digit1' },
  red: { up: 'ArrowUp', down: 'ArrowDown', left: 'ArrowLeft', right: 'ArrowRight', fire: 'Digit0' },
};
const allowedKeys = new Set(Object.values(bindings).flatMap(Object.values));
const colours = { yellow: '#f8e777', red: '#ff8072' };
const scores = { yellow: 0, red: 0 };
let round = createRound();
let playing = false;
let soundOn = false;

function playSound(name) {
  if (!soundOn) return;
  const clip = audio[name];
  clip.currentTime = 0;
  clip.play().catch(() => {});
}

sound.addEventListener('click', () => {
  soundOn = !soundOn;
  sound.textContent = soundOn ? 'Sound on' : 'Sound off';
  sound.setAttribute('aria-pressed', String(soundOn));
  if (soundOn) playSound('fire');
});

function clearInputs() {
  keys.clear();
  pendingFire.clear();
  for (const entry of pointers.values()) entry.button.classList.remove('pressed');
  pointers.clear();
}

function readInputs(player) {
  return Object.fromEntries(Object.entries(bindings[player]).map(([action, code]) => [
    action, (action === 'fire' && pendingFire.has(player)) || keys.has(code) || [...pointers.values()].some(entry => entry.player === player && entry.action === action),
  ]));
}

window.addEventListener('keydown', event => {
  if (!playing || !allowedKeys.has(event.code) || event.target.matches('select, input, textarea')) return;
  event.preventDefault();
  keys.add(event.code);
  if (event.code === 'Digit1') pendingFire.add('yellow');
  if (event.code === 'Digit0') pendingFire.add('red');
});
window.addEventListener('keyup', event => keys.delete(event.code));
window.addEventListener('blur', clearInputs);
document.addEventListener('visibilitychange', () => {
  if (document.hidden) clearInputs();
});

for (const button of document.querySelectorAll('[data-action]')) {
  button.addEventListener('pointerdown', event => {
    if (!playing || event.button !== 0) return;
    event.preventDefault();
    button.setPointerCapture(event.pointerId);
    button.classList.add('pressed');
    const player = button.closest('[data-player]').dataset.player;
    const action = button.dataset.action;
    pointers.set(event.pointerId, { button, player, action });
    if (action === 'fire') pendingFire.add(player);
  });
  function release(event) {
    pointers.delete(event.pointerId);
    if (![...pointers.values()].some(entry => entry.button === button)) button.classList.remove('pressed');
  }
  for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) {
    button.addEventListener(type, release);
  }
}

function startRound() {
  clearInputs();
  round = createRound();
  playing = true;
  result.hidden = true;
  status.textContent = 'One hit wins';
  start.textContent = 'Restart match';
}

function syncMode() {
  const solo = mode.value === 'solo';
  redControls.hidden = solo;
  opponent.textContent = solo ? 'CPU' : 'Player 2';
}
mode.addEventListener('change', () => {
  syncMode();
  scores.yellow = scores.red = 0;
  updateScore();
  if (playing || !result.hidden) startRound();
});
arena.addEventListener('change', () => {
  if (playing || !result.hidden) startRound();
});
document.querySelector('#setup').addEventListener('submit', event => {
  event.preventDefault();
  startRound();
});
rematch.addEventListener('click', () => {
  startRound();
  start.focus({ preventScroll: true });
});

function updateScore() {
  for (const player of ['yellow', 'red']) {
    document.querySelector('#' + player + '-score').textContent = scores[player];
  }
}

function finish(winner) {
  playing = false;
  clearInputs();
  const label = winner === 'draw' ? 'Double knockout' : winner === 'yellow' ? 'Player 1 wins' : opponent.textContent + ' wins';
  const quotes = {
    yellow: '10 Rupay Ki Pepsi Suri Sir Sexy',
    red: '10 Rupay Ki Pepsi Harshit Sir Sexy',
    draw: 'Both shots landed.',
  };
  if (winner !== 'draw') scores[winner]++;
  updateScore();
  status.textContent = label;
  document.querySelector('#winner').textContent = label;
  document.querySelector('#quote').textContent = quotes[winner];
  result.hidden = false;
}

function drawAsset(image, x, y, width, height) {
  if (image.complete && image.naturalWidth) ctx.drawImage(image, x, y, width, height);
}

function draw() {
  const [background, yellowArt, redArt] = art[arena.value];
  ctx.fillStyle = '#20342b';
  ctx.fillRect(0, 0, WIDTH, HEIGHT);
  drawAsset(background, 0, 0, WIDTH, HEIGHT);
  ctx.fillStyle = 'rgba(9, 17, 13, .37)';
  ctx.fillRect(0, 0, WIDTH, HEIGHT);
  ctx.fillStyle = '#10170f';
  ctx.fillRect(HALF - DIVIDER / 2, 0, DIVIDER, HEIGHT);

  for (const [player, image] of [['yellow', yellowArt], ['red', redArt]]) {
    const ship = round[player];
    ctx.strokeStyle = colours[player];
    ctx.lineWidth = 3;
    ctx.strokeRect(ship.x - 2, ship.y - 2, FIGHTER_WIDTH + 4, FIGHTER_HEIGHT + 4);
    ctx.fillStyle = 'rgba(14, 22, 15, .72)';
    ctx.fillRect(ship.x, ship.y, FIGHTER_WIDTH, FIGHTER_HEIGHT);
    drawAsset(image, ship.x, ship.y, FIGHTER_WIDTH, FIGHTER_HEIGHT);
  }
  for (const shot of round.shots) {
    ctx.fillStyle = colours[shot.owner];
    ctx.fillRect(shot.x, shot.y, 10, 5);
  }
}

let previous = null;
function frame(now) {
  const dt = previous === null ? 0 : Math.min((now - previous) / 1000, .033);
  previous = now;
  if (playing) {
    const red = mode.value === 'solo' ? { ...cpuInput(round), cpu: true } : readInputs('red');
    for (const effect of step(round, dt, readInputs('yellow'), red)) playSound(effect);
    pendingFire.clear();
    if (round.winner) finish(round.winner);
  }
  draw();
  requestAnimationFrame(frame);
}
syncMode();
requestAnimationFrame(frame);
