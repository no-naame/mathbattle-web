const key = 'mathbattle-player';
const get = id => document.getElementById(id);

export function mountLeaderboard() {
  const input=get('player-name');
  const dialog=get('scores');
  const list=get('score-list');
  const message=get('scores-message');
  const toast=get('score-toast');
  let profile;
  let submitted=0;
  let toastTimer;

  try {
    profile=JSON.parse(localStorage.getItem(key));
    if (typeof profile?.name==='string') input.value=profile.name;
  } catch {
    profile=null;
  }

  function rows({leaders,rank}) {
    list.replaceChildren();
    message.textContent=leaders.length ? (rank ? `Your rank: #${rank}` : 'Best wave cleared') : 'Clear a wave to set the first score.';
    for (const entry of leaders) {
      const row=document.createElement('li');
      const name=document.createElement('span');
      const wave=document.createElement('strong');
      name.textContent=entry.name;
      wave.textContent=String(entry.wave);
      if (entry.you) row.className='your-score';
      row.append(name,wave);
      list.append(row);
    }
  }

  function announce(text) {
    toast.textContent=text;
    toast.hidden=false;
    clearTimeout(toastTimer);
    toastTimer=setTimeout(() => { toast.hidden=true; },3600);
  }

  get('scores-open').addEventListener('click',async () => {
    list.replaceChildren();
    message.textContent='Loading scores…';
    dialog.showModal();
    try {
      const query=profile?.id ? `?id=${encodeURIComponent(profile.id)}` : '';
      const response=await fetch('/api/leaderboard'+query);
      if (!response.ok) throw new Error('Leaderboard unavailable');
      rows(await response.json());
    } catch {
      message.textContent='Scores are temporarily unavailable.';
    }
  });

  input.addEventListener('input',() => input.setCustomValidity(''));
  return {
    start() {
      const name=input.value.trim().replace(/\s+/g,' ');
      if (!name || /[\p{C}]/u.test(name)) {
        input.setCustomValidity('Enter a player name.');
        input.reportValidity();
        return false;
      }
      if (!profile?.id || profile.name!==name) {
        profile={id:crypto.randomUUID(),name};
        submitted=0;
      }
      try { localStorage.setItem(key,JSON.stringify(profile)); } catch {}
      return true;
    },
    async score(wave) {
      if (!profile || wave<=submitted) return;
      const player=profile;
      submitted=wave;
      try {
        const response=await fetch('/api/leaderboard',{
          method:'POST',headers:{'Content-Type':'application/json'},
          body:JSON.stringify({...player,wave}),
        });
        if (!response.ok) throw new Error('Submission failed');
        const board=await response.json();
        if (profile!==player || submitted!==wave) return;
        if (dialog.open) rows(board);
        if (board.rank) announce(`Rank #${board.rank} · Best wave ${board.best}`);
      } catch {
        if (profile===player && submitted===wave) {
          submitted=0;
          announce('Score sync unavailable');
        }
      }
    },
  };
}
