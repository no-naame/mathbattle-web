import { BlobPreconditionFailedError, get, put } from '@vercel/blob';

const path = 'scores.json';
const access = 'private';
const isId = id => typeof id === 'string' && /^[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/i.test(id);

async function readBoard() {
  const file = await get(path, {access,useCache:false});
  if (!file) return {scores:[], etag:null};
  const scores = await new Response(file.stream).json();
  return {scores,etag:file.blob.etag};
}

function view(scores,id) {
  const sorted = [...scores].sort((a,b) => b.wave-a.wave || a.reached-b.reached || a.id.localeCompare(b.id));
  const player = sorted.findIndex(score => score.id===id);
  return {
    rank: player<0 ? null : player+1,
    best: player<0 ? null : sorted[player].wave,
    leaders: sorted.slice(0,20).map(({id:owner,name,wave},i) => ({rank:i+1,name,wave,you:owner===id})),
  };
}

async function submit(id,name,wave) {
  for (let attempt=0;attempt<5;attempt++) {
    const {scores,etag}=await readBoard();
    const prior=scores.find(score => score.id===id);
    if (prior && prior.wave>=wave) return view(scores,id);
    const next=scores.filter(score => score.id!==id);
    next.push({id,name,wave,reached:Date.now()});
    try {
      await put(path,JSON.stringify(next),{
        access,contentType:'application/json',addRandomSuffix:false,allowOverwrite:!!etag,
        ...(etag ? {ifMatch:etag} : {}),
      });
      return view(next,id);
    } catch (error) {
      const conflict=error instanceof BlobPreconditionFailedError || (!etag && /already exists/i.test(error.message));
      if (!conflict || attempt===4) throw error;
    }
  }
}

export default async function handler(req,res) {
  res.setHeader('Cache-Control','no-store');
  if (!['GET','POST'].includes(req.method)) {
    res.setHeader('Allow','GET, POST');
    return res.status(405).json({error:'Method not allowed'});
  }
  try {
    if (req.method==='GET') {
      const {scores}=await readBoard();
      return res.json(view(scores,isId(req.query.id) ? req.query.id : null));
    }
    const {id,wave}=req.body || {};
    const rawName=req.body?.name;
    const name=typeof rawName==='string' ? rawName.trim().replace(/\s+/g,' ') : '';
    if (!isId(id) || !name || name.length>18 || /[\p{C}]/u.test(name) ||
        !Number.isInteger(wave) || wave<1 || wave>9999) {
      return res.status(400).json({error:'Enter a valid player name and cleared wave.'});
    }
    return res.json(await submit(id,name,wave));
  } catch (error) {
    console.error('Leaderboard storage request failed',error.name);
    return res.status(503).json({error:'Scores are temporarily unavailable.'});
  }
}
