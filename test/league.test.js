import test from 'node:test';
import assert from 'node:assert/strict';
import { settings, join, start, advance, command, standings, campusView } from '../src/league.js';
import { UNIVERSITY_COUNT } from '../src/catalog.js';
function match(count=2,years=10) {
  const room = {...settings({title:'대학전',limit:count,years,speed:5,difficulty:'hard',
    colleges:['law','social','business']}),serial:0,players:[]};
  for(let i=0;i<count;i++) {
    const p=join(room,'token'+i,'대학'+i);
    p.ready=true;
    p.position={x:i,y:0,rotation:0};
  }
  return room;
}
test('방장과 준비, 정원, 참가 조건을 검사한다',()=>{
  const r=match();
  assert.throws(()=>settings({...r,years:9}));
  assert.throws(()=>settings({...r,limit:9}));
  assert.throws(()=>join(r,'test','새 대학'));
  assert.throws(()=>start(r,r.players[1],1));
  r.players[1].ready=false;
  assert.throws(()=>start(r,r.players[0],1));
  r.players[1].ready=true;
  start(r,r.players[0],1);
  assert.throws(()=>start(r,r.players[0],1));
});
test('20배속은 1초에 20일 진행하며 재접속 시 소수 초도 누적한다',()=>{
  const r=match();
  Object.assign(r,settings({...r,speed:20}));
  start(r,r.players[0],1000);
  advance(r,1999);
  assert.equal(r.players[0].state.day,19);
  const restored=structuredClone(r);
  advance(restored,2000);
  assert.deepEqual(restored.players.map(p=>p.state.day),[20,20]);
  assert.throws(()=>settings({...r,speed:21}));
});
test('5배속 1분 복구, 중복 요청, 비공개 정보와 권한',()=>{
  const r=match(), p=r.players[0];
  start(r,p,1);
  advance(r,60001);
  const msg={seq:1,op:'changeLoan',args:[100]};
  command(r,p,msg);command(r,p,msg);
  assert.equal(p.state.debt,100);
  assert.equal(r.players[1].state.debt,0);
  assert.equal(p.state.day,300);
  assert.throws(()=>command(r,p,{seq:2,op:'advanceDays',args:[200]}));
  for(const key of ['debt','cash','tuition','reports','colleges','token']) assert.ok(!(key in campusView(p.state)));
  const recovered=JSON.parse(JSON.stringify(r));
  advance(r,1e6);
  for(let time=60001;time<=1e6;time+=10000) advance(recovered,time);
  advance(recovered,1e6);
  assert.deepEqual(r,recovered);
  assert.equal(p.state.reports.length,10);
  assert.equal(r.done,true);
  assert.throws(()=>command(r,p,{...msg,seq:2}));
});
test('최종 점수, 순자금, 공동 우승 순서',()=>{
  const r=match(3);start(r,r.players[0],1);
  for(const [i,p] of r.players.entries())p.state.reports=[{score:80, cash:100+i, debt:i}];
  r.done=true;
  assert.deepEqual(standings(r).map(p=>p.place),[1,1,1]);
  r.players[1].state.reports[0].cash++;
  assert.equal(standings(r)[0].id,'p2');
  r.players[2].state.reports[0].score++;
  assert.equal(standings(r)[0].id,'p3');
});
test('8인 100년 경기의 입시, AI 투자와 순위가 처리 순서에 무관하다',()=>{
  const r=match(8,100);start(r,r.players[0],42);
  const other=structuredClone(r);
  other.players.reverse();
  advance(r,1e8);advance(other,1e8);
  assert.deepEqual(r.players,other.players.reverse());
  for(const p of r.players){
    assert.equal(p.state.reports.length,100);
    assert.equal(p.state.campaignYear,100);
    assert.equal(p.state.reviewPending,false);
    assert.equal(p.state.reports.at(-1).rankings.length,UNIVERSITY_COUNT+7);
    assert.deepEqual(p.state.reports.map(t=>t.investments),r.players[0].state.reports.map(t=>t.investments));
    assert.ok(p.state.reports.every(t=>t.investments.every(i=>i.id.startsWith('rival-'))));
  }
});
