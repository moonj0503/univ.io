import { DurableObject } from 'cloudflare:workers';
import { settings, join, start, check, advance, command, standings, campusView } from '../src/league.js';
import { assessMainPlacement } from '../src/game.js';

const day = 86400000;
const codePattern = /^[A-F0-9]{12}$/;
const directory = env => env.ROOMS.getByName('public-index');
const lobbyInfo = ({code,title,limit,speed,years,difficulty,players}) =>
  ({code,title,limit,speed,years,difficulty,count:players.length});

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const origin = request.headers.get('Origin');
    if (origin && !['https://univio-theta.vercel.app',url.origin,env.FRONTEND].includes(origin) &&
        !(/^http:\/\/(localhost|127\.0\.0\.1):\d+$/.test(origin) && ['localhost','127.0.0.1'].includes(url.hostname))) {
      return new Response('Forbidden',{status:403});
    }
    if (url.pathname === '/rooms') {
      return Response.json(await directory(env).list(),{headers:{'Access-Control-Allow-Origin':origin || url.origin,'Cache-Control':'no-store'}});
    }
    if (request.headers.get('Upgrade') !== 'websocket') return new Response('univ.io');
    const code = url.pathname === '/create' ? crypto.randomUUID().replaceAll('-','').slice(0,12).toUpperCase() : url.pathname.slice(1);
    if (!codePattern.test(code)) return new Response('Invalid room',{status:400});
    return env.ROOMS.getByName(code).fetch(new Request(url.origin+'/'+code+'?new='+Number(url.pathname==='/create'),request));
  }
};

export class Room extends DurableObject {
  constructor(ctx,env) {
    super(ctx,env);
    this.sql = ctx.storage.sql;
    this.sql.exec('CREATE TABLE IF NOT EXISTS data (id TEXT PRIMARY KEY, body TEXT)');
    this.sql.exec('CREATE TABLE IF NOT EXISTS actions (id INTEGER PRIMARY KEY, body TEXT)');
    const saved = this.sql.exec("SELECT body FROM data WHERE id LIKE 'part%' ORDER BY id").toArray();
    if (!saved.length) return;
    this.room = JSON.parse(saved.map(row=>row.body).join(''));
    // Replay only decisions made since the last checkpoint.
    for (const {body} of this.sql.exec('SELECT body FROM actions ORDER BY id')) {
      const {at,id,op,args,seq} = JSON.parse(body);
      advance(this.room,at);
      command(this.room,this.room.players.find(p => p.id === id),{op,args,seq});
    }
    this.tick();
  }

  list() {
    return this.sql.exec('SELECT body FROM data ORDER BY rowid DESC LIMIT 100').toArray()
      .map(r => JSON.parse(r.body)).filter(r => r.expires>Date.now());
  }
  update(info,remove) {
    if (remove) this.sql.exec('DELETE FROM data WHERE id=?',info.code);
    else this.sql.exec('INSERT OR REPLACE INTO data VALUES (?,?)',info.code,
      JSON.stringify({...info,expires:Date.now()+day}));
  }
  checkpoint() {
    const data = JSON.stringify(this.room);
    this.ctx.storage.transactionSync(() => {
      this.sql.exec('DELETE FROM actions');
      this.sql.exec('DELETE FROM data');
      // Keep individual rows below the SQLite row size limit.
      for (let i=0; i<data.length; i+=250000) {
        this.sql.exec('INSERT INTO data VALUES (?,?)','part'+String(i).padStart(10,'0'),data.slice(i,i+250000));
      }
    });
    this.savedYear = this.room.players[0]?.state?.campaignYear ?? 0;
  }
  saveLobby() {
    const room = this.room;
    this.checkpoint();
    if (!room.privateRoom) this.ctx.waitUntil(directory(this.env).update(lobbyInfo(room),!!room.start || !room.players.length));
    this.ctx.storage.setAlarm(Date.now()+ (room.start ? 3 : 1)*day);
  }
  async alarm() {
    if (this.room && !this.room.privateRoom) await directory(this.env).update(lobbyInfo(this.room),true);
    for (const ws of this.ctx.getWebSockets()) ws.close(1000,'expired');
    this.room = null;
    await this.ctx.storage.deleteAll();
  }
  fetch(request) {
    const url = new URL(request.url);
    const [client,ws] = Object.values(new WebSocketPair());
    this.ctx.acceptWebSocket(ws);
    ws.serializeAttachment({code:url.pathname.slice(1),create:url.searchParams.get('new')==='1'});
    return new Response(null,{status:101,webSocket:client});
  }
  tick() {
    const room = this.room;
    if (!room?.start || room.done || this.timer || !this.ctx.getWebSockets().length) return;
    this.timer = setTimeout(() => {
      this.timer = null;
      const before = room.players[0].state.day;
      advance(room,Date.now());
      if (room.done || room.players[0].state.campaignYear >= (this.savedYear??0)+10) this.checkpoint();
      if (room.players[0].state.day !== before) this.broadcast();
      this.tick();
    },500);
  }
  webSocketMessage(ws,raw) {
    try {
      check(typeof raw === 'string' && raw.length<=64000);
      const msg = JSON.parse(raw);
      const meta = ws.deserializeAttachment();
      const now = Date.now();
      if (!meta.id) {
        check(msg.type === 'hello' && /^[a-f0-9-]{36}$/.test(msg.token));
        if (meta.create && !this.room) {
          const room = {...settings(msg.options),code:meta.code,players:[],serial:0};
          join(room,msg.token,msg.name);
          this.room = room;
        }
        const room = this.room;
        check(room,'방을 찾을 수 없습니다.');
        const p = room.players.find(x=>x.token===msg.token) ?? join(room,msg.token,msg.name);
        for (const other of this.ctx.getWebSockets()) {
          if (other.deserializeAttachment().id===p.id) {
            other.serializeAttachment({});
            other.close(4001,'replaced');
          }
        }
        ws.serializeAttachment({id:p.id});
        if (!room.start) this.saveLobby();
        if (!room.done && room.start) {
          advance(room,now);
          if (room.done) this.checkpoint();
        }
        this.broadcast();
        this.tick();
        return;
      }
      const room = this.room;
      const p = room.players.find(x=>x.id===meta.id);
      check(p);
      const wasDone = room.done;
      advance(room,now);
      if (!wasDone && room.done) this.checkpoint();
      if (msg.type==='watch') {
        check(room.start && (!msg.id || room.players.some(x=>x.id===msg.id)));
        ws.serializeAttachment({...meta,watch:msg.id});
      } else if (msg.type==='act') {
        const previous = p.seq;
        command(room,p,msg);
        if (previous !== p.seq) {
          const {op,args,seq} = msg;
          this.sql.exec('INSERT INTO actions(body) VALUES (?)',JSON.stringify({at:now,id:p.id,op,args,seq}));
        }
      } else {
        check(!room.start);
        if (msg.type==='start') start(room,p,now);
        else if (msg.type==='ready') {
          if (msg.position) {
            const {x,y,rotation} = msg.position;
            check(assessMainPlacement(x,y,rotation).ok);
            p.position = {x,y,rotation};
          }
          check(p.position);
          p.ready = !!msg.ready;
        } else check(false);
        this.saveLobby();
      }
      this.broadcast();
      this.tick();
    } catch (err) {
      ws.send(JSON.stringify({error:err instanceof TypeError ? '잘못된 요청입니다.' : err.message}));
      if (!ws.deserializeAttachment().id) ws.close(4000,'invalid');
      else this.broadcast(true);
    }
  }
  broadcast(force=false) {
    const r = this.room;
    const roster = standings(r);
    for (const ws of this.ctx.getWebSockets()) {
      const meta = ws.deserializeAttachment();
      const p = r.players.find(x=>x.id===meta.id);
      if (!p || ws.readyState!==1) continue;
      const visitor = r.players.find(x=>x.id===meta.watch);
      const packet = {...lobbyInfo(r),privateRoom:r.privateRoom,colleges:r.colleges,roster,
        host:r.players[0].id,me:p.id,position:p.position,seq:p.seq,done:r.done,
        visit:visitor && {id:visitor.id,...campusView(visitor.state)}};
      if (p.state) {
        const {reports,...state} = p.state;
        packet.state = state;
        if (force || meta.years !== reports.length) {
          packet.reports = reports.map((report,i) => i>=reports.length-5 ? report :
            {year:report.year,score:report.score,rank:report.rank,rankings:report.rankings.slice(0,3),
              achievement:report.achievement,publications:report.publications,graduates:report.graduates,employed:report.employed});
          ws.serializeAttachment({...meta,years:reports.length});
        }
      }
      ws.send(JSON.stringify(packet));
    }
  }
  webSocketClose(ws,code) {
    ws.close(code===1000 ? 1000 : 4000);
    const id = ws.deserializeAttachment()?.id;
    const room = this.room;
    if (!id || !room || room.start) return;
    room.players = room.players.filter(p=>p.id!==id);
    this.saveLobby();
    if (!room.players.length) {
      this.room = null;
      this.sql.exec('DELETE FROM data');
    } else this.broadcast();
  }
  webSocketError(ws) { this.webSocketClose(ws,4000); }
}
