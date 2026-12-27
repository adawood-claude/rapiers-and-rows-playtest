// node run.js <ids> <diff> <n> <who,who> [extraModesFile]  -> JSON lines
const {load}=require('./web'); const {play}=require('./player'); const fs=require('fs');
const [ids,diff,n,whos,extra]=process.argv.slice(2);
const S=load(process.env.HTML||require('path').join(__dirname,'../../play/index.html'), extra?fs.readFileSync(extra,'utf8'):null);
for (const id of ids.split(',')) for (const who of whos.split(',')) {
  let w=0; const reasons={}; let pieces=0;
  for (let i=0;i<+n;i++){ const r=play(S,id,diff,who,1000+i*7919); if(r.won) w++; else reasons[r.reason]=(reasons[r.reason]||0)+1; pieces+=r.pieces; }
  console.log(JSON.stringify({id,who,d:diff,win:Math.round(100*w/n)+'%',reasons,avgPieces:Math.round(pieces/n)}));
}
process.exit(0);
