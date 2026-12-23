import { COLLEGES, DIFFICULTIES } from './catalog.js';
import { commands, matchSpeeds } from './league.js';
import * as game from './game.js';

const api = ['localhost','127.0.0.1'].includes(location.hostname)
  ? 'http://127.0.0.1:8787' : import.meta.leagueUrl;
const escape = v => String(v??'').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;');
const button = (action,text,disabled=false,primary=false) =>
  '<button type="button" data-mp="'+action+'" class="'+(primary?'primary':'secondary')+'" '+(disabled?'disabled':'')+'>'+escape(text)+'</button>';
const details = r => DIFFICULTIES[r.difficulty].name+' · '+r.years+'년 · '+r.speed+'배속 · '+r.count+'/'+r.limit+'명';
const key = 'univ.league.v1';

export function multiplayer({toast,begin,update,cancel,pause}) {
  const trigger = document.querySelector('#multiplayer');
  if (!api || import.meta.unlimitedFunds === true) return {};
  trigger.hidden = false;
  const modal = document.createElement('dialog');
  modal.id='league';
  document.body.append(modal);
  let socket, room, profile, reports=[], placing=false, retry, pending=false, showing=false;
  const invite = new URL(location.href).searchParams.get('room');
  const own = () => room.roster.find(p=>p.id===room.me);
  function show(title,body) {
    modal.innerHTML = '<div class="league-head"><div><small>UNIV.IO　/　MULTIPLAYER</small><h2>'+escape(title)+'</h2></div>'+
      button('close',room && !room.state?'퇴장':'닫기')+'</div>'+body+'<p class="mp-error" role="alert"></p>';
    if (!modal.open) modal.showModal();
  }
  function error(msg) {
    if (modal.open) modal.querySelector('.mp-error').textContent=msg;
    else toast(msg);
  }
  function save(data) {
    profile = {...profile,...data};
    localStorage.setItem(key,JSON.stringify(profile));
  }
  function lobby() {
    pause();
    try {
      profile=JSON.parse(localStorage.getItem(key)||'{}');
      save({token:profile.token||crypto.randomUUID()});
    } catch { return toast('브라우저 저장을 허용해 주세요.'); }
    show('멀티플레이',`
      <label>대학 이름<input id="mp-name" maxlength="24" placeholder="나의 대학교" value="${escape(profile.name)}"></label>
      ${profile.code?button('resume','진행한 경기로 돌아가기 · '+profile.code):''}
      <div class="mp-line"><input aria-label="초대 코드" id="mp-code" placeholder="초대 코드" maxlength="12" value="${escape(invite)}">${button('join','참가')}${button('create','방 만들기',false,true)}</div>
      <div class="mp-line"><h3>공개 대기실</h3>${button('list','새로고침')}</div><div id="mp-rooms"></div>`);
    list();
  }
  async function list() {
    const el=modal.querySelector('#mp-rooms');
    el.textContent='방을 찾고 있어요…';
    try {
      const rooms=await (await fetch(api+'/rooms',{cache:'no-store'})).json();
      el.innerHTML=rooms.map(r=>'<div class="mp-line"><div><b>'+escape(r.title)+'</b><p>'+details(r)+'</p></div>'+
        button('join:'+r.code,r.count===r.limit?'정원 마감':'참가',r.count>=r.limit)+'</div>').join('') || '대기 중인 공개 방이 없습니다.';
    } catch {el.textContent='서버에 연결하지 못했습니다. 잠시 후 새로고침해 주세요.';}
  }
  function setup() {
    show('방 만들기',`<form id="mp-create">
      <label>방 제목<input name="title" required maxlength="24" value="${escape(profile.name)}의 경기"></label>
      <div class="mp-fields">
      <label>공개 범위<select name="visibility"><option>공개</option><option>비공개</option></select></label>
      <label>최대 인원<input name="limit" type="number" min="2" max="8" required value="8"></label>
      <label>경기 기간 (년)<input name="years" type="number" min="10" max="100" required value="30"></label>
      <label>고정 배속<select name="speed">${matchSpeeds.map(s=>'<option'+(s===5?' selected':'')+'>'+s+'</option>').join('')}</select></label>
      <label>난이도<select name="difficulty"><option value="easy">쉬움</option><option value="hard" selected>어려움</option><option value="impossible">불가능</option></select></label></div>
      <p id="mp-time"></p><h3>공통 단과대 3곳</h3><div class="mp-colleges">${Object.entries(COLLEGES).map(([id,c],i)=>'<label><input type="checkbox" name="college" value="'+id+'" '+(i<3?'checked':'')+'>'+c.name+'</label>').join('')}</div>
      <div class="mp-line">${button('back','이전')}<button class="primary">방 만들기</button></div></form>`);
    const form=modal.querySelector('form');
    form.oninput=()=>modal.querySelector('#mp-time').textContent='개교 준비 포함 약 '+Math.ceil((Number(form.elements.years.value)+1)*365.25/form.elements.speed.value/60)+'분 · 일시정지 없음';
    form.oninput();
    form.onsubmit=e=>{
      e.preventDefault();
      const f=new FormData(form);
      const colleges=f.getAll('college');
      if(colleges.length!==3) return error('단과대 3곳을 선택해 주세요.');
      connect('create',{title:f.get('title'),limit:+f.get('limit'),years:+f.get('years'),speed:+f.get('speed'),
        difficulty:f.get('difficulty'),privateRoom:f.get('visibility')==='비공개',colleges});
    };
  }
  function waiting() {
    const host = room.host===room.me;
    show(room.title,'<p>'+details(room)+' · '+(room.privateRoom?'비공개':'공개')+'</p><div class="mp-line"><strong>'+room.code+'</strong>'+button('copy','초대 링크 복사')+'</div><p>'+
      room.colleges.map(id=>COLLEGES[id].name).join(' · ')+'</p>'+
      room.roster.map(p=>'<div class="mp-line"><b>'+escape(p.name)+(p.id===room.me?' (나)':'')+(p.id===room.host?' · 방장':'')+'</b><span>'+(p.ready?'준비 완료':'대기 중')+'</span></div>').join('')+
      '<div class="mp-line">'+button('place',room.position?'본관 위치 변경':'본관 위치 선택',own().ready,!room.position)+
      button('ready',own().ready?'준비 취소':'준비 완료',!room.position,!own().ready)+
      (host?button('start','경기 시작',room.count<2||!room.roster.every(p=>p.ready),true):'')+'</div>');
  }
  function scores() {
    showing=true;
    show(room.done?'최종 순위':'플레이어 순위','<p>'+escape(room.title)+' · '+details(room)+'</p><p>'+
      (room.done?'종합점수 동점 시 순자금으로 결정':reports.length?reports.length+'년차 결산 기준':'첫 결산 전입니다.')+'</p>'+
      room.roster.map(p=>'<div class="mp-line"><div><b>'+(p.place?(room.done&&p.place===1?'우승':p.place+'위'):'—')+'　'+escape(p.name)+(p.id===room.me?' (나)':'')+'</b><p>'+
        (p.score!=null?p.score.toFixed(2)+'점 · 국내 '+p.rank+'위 · ':'')+'학생 '+p.students+'명 · 예상 교수 '+p.professors+'명</p></div>'+
        button('watch:'+p.id,p.id===room.me?'내 대학':'방문')+'</div>').join('')+
      '<small>교수 수는 재학생 20명당 1명으로 추정합니다.</small><div class="mp-line">'+button('exit',room.done?'싱글플레이로':'연결 종료')+button('home','내 대학으로',false,true)+'</div>');
  }
  function send(data) {
    if(socket?.readyState!==1) return error('서버에 다시 연결하는 중입니다.');
    socket.send(JSON.stringify(data));
    return true;
  }
  function disconnect() {
    clearTimeout(retry);
    const old=socket;
    socket=null;
    old?.close();
  }
  function connect(code,options) {
    if(!options && !/^[A-F0-9]{12}$/.test(code)) return error('초대 코드 12자리를 확인해 주세요.');
    disconnect();
    const ws=socket=new WebSocket(api.replace(/^http/,'ws')+'/'+code);
    ws.onopen=()=>send({type:'hello',name:profile.name,token:profile.token,options});
    ws.onmessage=e=>{
      if(socket!==ws) return;
      const data=JSON.parse(e.data);
      if(data.error) { pending=false; return error(data.error); }
      const previous=room;
      room=data;
      if(!previous) save({code:room.code,name:own().name});
      if(!room.state) {
        if(!placing) waiting();
        return;
      }
      if(room.reports) reports=room.reports;
      room.state.reports=reports;
      if(room.seq>=pending) pending=false;
      if(!previous?.state) modal.close();
      const visitor=room.roster.find(p=>p.id===room.visit?.id);
      trigger.textContent=room.done?'최종 순위':visitor?'내 대학 복귀':room.speed+'× · '+(own().place?own().place+'위':'순위');
      update(room,visitor);
      if(room.done&&!previous?.done) scores();
      else if(showing&&modal.open && JSON.stringify(previous?.roster)!==JSON.stringify(room.roster)) {
        const scroll=modal.scrollTop;
        scores();
        modal.scrollTop=scroll;
      }
    };
    ws.onclose=e=>{
      if(socket!==ws)return;
      pending=false;
      if(e.code===4001){ location.replace(location.pathname); return; }
      if(room?.state&&!room.done && e.code!==4000) {
        trigger.textContent='재연결 중';
        retry=setTimeout(()=>connect(room.code),2500);
      } else if(!room && e.code!==4000) error('서버에 연결하지 못했습니다.');
      else if(room&&!room.state) {room=null; placing=false; cancel(); lobby();error('대기실 연결이 종료됐습니다.');}
    };
  }
  function watch(id) {
    send({type:'watch',id:id===room.me?null:id});
    modal.close();
  }
  function close() {
    if(!room?.state) {
      disconnect();
      if(room) {save({code:null});room=null;cancel();}
    }
    modal.close();
  }
  trigger.onclick=()=>room?.state?(room.visit?watch(null):scores()):placing?back():lobby();
  modal.oncancel=e=>{e.preventDefault();close();};
  modal.onclose=()=>{showing=false;};
  modal.onclick=async e=>{
    const value=e.target.dataset.mp;
    if(!value)return;
    const [action,id]=value.split(':');
    if(['join','create'].includes(action)){
      const name=modal.querySelector('#mp-name').value.trim();
      if(!name)return error('대학 이름을 입력해 주세요.');
      save({name});
    }
    switch(action){
      case 'close':return close();
      case 'list':return list();
      case 'back':return lobby();
      case 'resume':return connect(profile.code);
      case 'join':return connect(id||modal.querySelector('#mp-code').value.trim().toUpperCase());
      case 'create':return setup();
      case 'copy':
        try {await navigator.clipboard.writeText(location.origin+location.pathname+'?room='+room.code);toast('초대 링크를 복사했습니다.');}
        catch { error('초대 코드를 직접 공유해 주세요.'); } return;
      case 'place':placing=true;modal.close();return begin(room);
      case 'ready':return send({type:'ready',ready:!own().ready});
      case 'start':return send({type:'start'});
      case 'home':return watch(null);
      case 'watch':return watch(id);
      case 'exit':disconnect();location.replace(location.pathname);return;
    }
  };
  function back(position) {
    placing=false;
    if(position)send({type:'ready',position,ready:false});
    waiting();
  }
  if(invite)queueMicrotask(lobby);
  return {
    get active(){return !!room;},get playing(){return !!room?.state;},get placing(){return placing;},
    back,
    action(op,s,args){
      if(!room?.state || !commands.has(op))return game[op](s,...args);
      if(room.visit||room.done||pending||socket?.readyState!==1)return {ok:false,message:'지금은 변경할 수 없습니다.'};
      const result=game[op](s,...args);
      if(result?.ok||op==='markNewsRead'){
        pending=room.seq+1;
        send({type:'act',op,args,seq:pending});
      }
      return result;
    }
  };
}
