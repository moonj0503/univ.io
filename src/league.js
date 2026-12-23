import * as game from './game.js';
import { COLLEGES, DIFFICULTIES, UNIVERSITY_COUNT } from './catalog.js';

export const matchSpeeds = [0.5, 1, 5, 20, 60];
export const commands = new Set([
  'markNewsRead','editTuition','changeLoan','editCollege','editVenture','openCollege',
  'startBatchConstruction','demolishBuilding','startUpgrade','startGroupUpgrade',
  'changeExterior','changeGroupExterior','startMaintenance','startBatchMaintenance',
  'editPaving','addShuttleRoute','removeShuttleRoute','expandCampus',
]);

export function check(ok, message = '요청을 확인해 주세요.') {
  if (!ok) throw new Error(message);
}

export function label(value) {
  check(typeof value === 'string' && /^[\p{L}\p{N} ._()·-]{1,24}$/u.test(value.trim()), '이름은 한글, 영문, 숫자 등 24자 이내로 입력해 주세요.');
  return value.trim();
}

export function settings({ title, limit, years, speed, difficulty, colleges, privateRoom }) {
  check(Number.isInteger(limit) && limit >= 2 && limit <= 8);
  check(Number.isInteger(years) && years >= 10 && years <= 100);
  check(matchSpeeds.includes(speed) && Object.hasOwn(DIFFICULTIES,difficulty));
  check(Array.isArray(colleges) && colleges.length === 3 && new Set(colleges).size === 3 &&
    colleges.every(id => typeof id === 'string' && Object.hasOwn(COLLEGES,id)), '단과대 3곳을 골라 주세요.');
  return { title:label(title), limit, years, speed, difficulty, colleges, privateRoom:!!privateRoom };
}

export function join(room, token, name) {
  check(!room.start && room.players.length < room.limit, '이미 시작했거나 정원이 찬 방입니다.');
  name = label(name);
  check(!room.players.some(p => p.name === name || p.token === token), '이미 참가 중인 대학입니다. 이름을 변경해 주세요.');
  const player = { token, name, id:'p'+ (++room.serial), ready:false, seq:0 };
  room.players.push(player);
  return player;
}

export function start(room, player, now) {
  check(!room.start && room.players[0] === player && room.players.length >= 2 &&
    room.players.every(p => p.ready), '두 명 이상 모두 준비해야 방장이 시작할 수 있습니다.');
  for (const p of room.players) {
    p.state = game.createGame(room.colleges, now, p.position, room.difficulty);
    p.state.universityCount = UNIVERSITY_COUNT + room.players.length - 1;
  }
  room.start = now;
}

// A catch-up may span many years. Never cross admissions until all February reports are committed.
export function advance(room, now, budget = Infinity) {
  if (!room.start || room.done) return false;
  const first = room.players[0].state;
  const target = Math.floor((now - room.start) * room.speed / 1000);
  const end = Math.min(target, first.day + budget);
  while (first.day < end) {
    for (const p of room.players) game.advanceDays(p.state, 1);
    if (first.pendingReport) {
      game.finishLeagueYear(room.players);
      if (first.campaignYear === room.years) {
        room.done = true;
        break;
      }
    }
  }
  return !room.done && first.day < target;
}

export function command(room,p,{ op,args,seq }) {
  check(room.start && !room.done && commands.has(op) && Array.isArray(args));
  check(Number.isSafeInteger(seq) && seq > 0);
  if (seq <= p.seq) return;
  check(seq === p.seq+1, '연결을 다시 확인해 주세요.');
  check(args.length<=5 && args.every(v => !Array.isArray(v) || v.length <= 512));
  if (['openCollege','startBatchConstruction','editVenture','editCollege'].includes(op)) check(typeof args[0]==='string');
  if (op==='editPaving') check(typeof args[1]==='string' && typeof args[2]==='boolean');
  const s = p.state;
  const result = game[op](s,...args);
  if (result) check(result.ok,result.message);
  p.seq = seq;
}

export function standings(room) {
  const rows = room.players.map(({ id,name,ready,state:s }) => {
    const report = s?.reports.at(-1);
    const students = s ? game.enrollment(s) : 0;
    return { id,name,ready,students, professors: Math.ceil(students/20),
      rank: report?.rank, score:report?.score, net:room.done ? Math.round((report.cash-report.debt)*100) : 0 };
  }).sort((a,b) => b.score-a.score || b.net-a.net);
  let place = 1;
  return rows.map(({net,...row},i) => {
    if (i && (rows[i-1].score !== row.score || rows[i-1].net !== net)) place = i+1;
    return { ...row, place:row.score == null ? null : place };
  });
}

export function campusView({ day,buildings,parcels,secondaryParcels,expansionLevel,paving,shuttleRoutes }) {
  return { day,buildings,parcels,secondaryParcels,expansionLevel,paving,shuttleRoutes };
}
