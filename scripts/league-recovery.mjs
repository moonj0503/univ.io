// Accelerate the clock only inside an isolated local Worker bundle.
import { build } from 'esbuild';
import { Miniflare, convertV4MiniflareOptions } from 'miniflare';
import { mkdtemp } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import assert from 'node:assert/strict';
import { setTimeout as sleep } from 'node:timers/promises';

const path = await mkdtemp(join(tmpdir(),'league-'));
const {outputFiles} = await build({entryPoints:['server/worker.js'],bundle:true,write:false,
  format:'esm',external:['cloudflare:workers'],define:{'Date.now':'testClock'}});
let mf;
const base=Date.now();
async function boot(offset) {
  mf = new Miniflare({...convertV4MiniflareOptions({resourcePersistencePath:path,modules:true,script:'const testClock=()=>'+(base+offset)+';\n'+outputFiles[0].text,
    durableObjects:{ROOMS:{className:'Room',useSQLite:true}},compatibilityDate:'2025-09-01'})});
  await mf.ready;
}
const options={title:'비공개 테스트',speed:60,years:100,limit:8,privateRoom:true,difficulty:'easy',colleges:['law','social','business']};
const tokens=Array.from({length:9},()=>crypto.randomUUID());
let code='create',bytes=0;
async function until(fn){
  for(let i=0;i<500;i++){ if(fn())return; await sleep(20); }
  throw Error('Timed out: '+fn);
}
async function enter(i) {
  const response=await mf.dispatchFetch('http://localhost/'+code,{headers:{Upgrade:'websocket'}});
  const ws=response.webSocket;
  const client={ws,send:msg=>ws.send(JSON.stringify(msg))};
  ws.accept();
  ws.addEventListener('message',e=>{bytes+=Buffer.byteLength(e.data);client.data=JSON.parse(e.data);});
  client.send({type:'hello',token:tokens[i],name:'대학'+i,options});
  await until(()=>client.data);
  assert.ok(!client.data.error,client.data.error);
  code=client.data.code;
  return client;
}
try {
  await boot(0);
  const host=await enter(8);
  const first=await enter(0);
  host.ws.close(1000);
  await until(()=>first.data.host===first.data.me);
  const players=[first];
  for(let i=1;i<8;i++) players.push(await enter(i));
  assert.deepEqual(await (await mf.dispatchFetch('http://localhost/rooms')).json(),[]);
  for(const p of players)p.send({type:'ready',ready:true,position:{x:0,y:0,rotation:0}});
  await until(()=>first.data.roster.length===8 && first.data.roster.every(p=>p.ready));
  first.send({type:'start'});
  await until(()=>players.every(p=>p.data.state));
  first.send({type:'act',op:'changeLoan',args:[100],seq:1});
  await until(()=>first.data.seq===1);
  players[1].send({type:'watch',id:first.data.me});
  await until(()=>players[1].data.visit);
  assert.ok(!('cash' in players[1].data.visit));
  for(const p of players)p.ws.close(1000);
  await sleep(100);
  await mf.dispose();
  await boot(310000);
  const halfway=await enter(0);
  assert.equal(halfway.data.state.day,18600);
  assert.equal(halfway.data.state.debt,100);
  console.log('Halfway',halfway.data.reports.length,halfway.data.state.day);
  await sleep(800);
  halfway.ws.close(1000);
  await mf.dispose();
  await boot(620000);
  console.time('Finish after restart');
  const final=await enter(0);
  console.timeEnd('Finish after restart');
  assert.ok(final.data.done);
  assert.equal(final.data.reports.length,100);
  assert.equal(final.data.state.debt,100);
  const second=await enter(1);
  assert.deepEqual(final.data.roster,second.data.roster);
  console.log('Final',final.data.roster.length,final.data.state.day,bytes,'total bytes received');
  final.ws.close(1000);second.ws.close(1000);
} finally { await mf?.dispose(); }
