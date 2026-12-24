import { ADMISSION_PREFERENCE, buildingSpec, DIFFICULTIES, TRACKS, CAMPUS_EXPANSION, COLLEGES, DEFAULT_EXTERIOR, EXTERIOR_COMBO_POINTS, EXTERIORS, FACILITIES, FACILITY_GROUPS, LIBRARY_EFFECT, PAVING, SATISFACTION, SECOND_CAMPUS_LEVEL, SETTINGS, transportEntrance, UNIVERSITY_COUNT, VENTURES } from './catalog.js';
import * as engine from './game.js';
import { commands } from './league.js';
import { multiplayer } from './multiplayer.js';

let league, visitor, match;
const game = { ...engine };
for (const op of commands) {
  game[op] = (s,...args) => league?.playing ? league.action(op,s,args) : engine[op](s,...args);
}
import { createSound } from './sound.js';
import { createMusic } from './music.js';
import { campusNightLevel, campusSunsetLevel, campusWalks, intercampusShuttlePosition, landscapeWalks, makeCampus, shuttleLeg, studentDistribution, studentPositions, vehiclePositions, vehicleRoutes, zoomPan } from './campus.js';

const $ = (selector) => document.querySelector(selector);
const canvas = $('#campus-map');
const mapFrame = $('.map-frame');
let map;
let loadingMap = false;
async function loadMap() {
  loadingMap = true;
  const status = $('#map-loading');
  status.hidden = false;
  try {
    const { makeCampus3D } = await import('./campus-3d.js');
    const context = canvas.getContext('webgl2', { antialias: true });
    if (context) map = makeCampus3D(canvas, redrawCamera, context);
  } catch (error) {
    console.error('3D 지도 로드 실패', error);
  }
  if (!map) map = makeCampus(canvas, document.createElement('canvas'));
  canvas.dataset.renderer = map.controls ? '3d' : '2d';
  status.hidden = true;
  drawMap();
}
const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
const inspector = $('#inspector');
const management = $('#management');
const dialog = $('#dialog');
const saveKey = game.unlimitedFunds ? 'univ-io-sandbox-v1' : 'univ-io-v1';
if (game.unlimitedFunds) {
  document.title = '무제한 자금 · 대학교 키우기';
  $('.brand strong').textContent = '무제한 자금 모드';
}
const lightingKey = 'univ-io-day-night';
const lightingButton = $('#day-night');
const markerKey = 'univ-io-building-labels';
const markerButton = $('#marker-toggle');
const soundButton = $('#sound');
const sound = createSound(window.AudioContext ?? window.webkitAudioContext);
const soundKey = 'univ-io-sound';
let soundEnabled = true;
try { soundEnabled = localStorage.getItem(soundKey) !== 'off'; } catch {}

const music = createMusic(window.AudioContext ?? window.webkitAudioContext);
const musicButton = $('#music');
const musicKey = 'univ-io-music';
let musicEnabled = soundEnabled;
try {
  const setting = localStorage.getItem(musicKey);
  if (setting !== null) musicEnabled = setting === 'on';
  else localStorage.setItem(musicKey, musicEnabled ? 'on' : 'off');
} catch {}
function showMusicSetting() {
  musicButton.setAttribute('aria-pressed', String(musicEnabled));
  musicButton.title = musicEnabled ? '배경음악 끄기' : '배경음악 켜기';
}
function syncMusic() {
  if (state && musicEnabled && !document.hidden) music.start();
  else music.pause();
}
showMusicSetting();
musicButton.addEventListener('click', () => {
  musicEnabled = !musicEnabled;
  showMusicSetting();
  try { localStorage.setItem(musicKey, musicEnabled ? 'on' : 'off'); } catch {}
});

function showSoundSetting() {
  soundButton.setAttribute('aria-pressed', String(soundEnabled));
  soundButton.title = soundEnabled ? '효과음 끄기' : '효과음 켜기';
}
showSoundSetting();
soundButton.addEventListener('click', () => {
  soundEnabled = !soundEnabled;
  showSoundSetting();
  try { localStorage.setItem(soundKey, soundEnabled ? 'on' : 'off'); } catch {}
  if (soundEnabled) {
    sound.unlock();
    sound.play('confirm');
  } else sound.mute();
});
document.addEventListener('click', event => {
  if (soundEnabled && !soundButton.contains(event.target) && !musicButton.contains(event.target)) sound.unlock();
}, true);
document.addEventListener('visibilitychange', () => {
  syncMusic();
  if (document.hidden) sound.mute();
  else if (soundEnabled) sound.unlock();
});
const gameDayMs = 1000;
const integer = new Intl.NumberFormat('ko-KR', { maximumFractionDigits: 0 });
const decimal = new Intl.NumberFormat('ko-KR', { maximumFractionDigits: 2 });
const people = (value) => integer.format(value) + '명';
const money = (value) => Math.abs(value) >= 100
  ? decimal.format(value / 100) + '억 원'
  : decimal.format(value) + '백만 원';
const cashText = amount => game.unlimitedFunds ? '∞ 무제한' : money(amount);
const operatingCostRange = ({ minCost, maxCost }) => money(minCost) + ' ~ ' + money(maxCost);
const rate = (value) => value === null ? '—' : decimal.format(value) + '%';
const points = (value) => decimal.format(value) + '점';
const scoreLabel = (score) => score == null ? '—' : points(score);
const gridLabel = ({ width, height }) => width + '×' + height;
const calendar = (day) => {
  const date = game.gameDate(day);
  return date.month + '월 ' + date.day + '일';
};
const html = (value) => String(value).replace(/[&<>"']/g, (character) =>
  ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[character]);

const slotIds = [1, 2, 3];
const slotKey = id => id === 1 ? saveKey : saveKey + '-' + id;
let activeSlot, pendingSlot, slotChoices;
let state = load();
let difficulty = 'hard';
const perStudent = value => decimal.format(value) + '만 원';
const trackOf = spec => TRACKS[spec.track];
let previousGame = null;
let currentTab = 'campus';
let showWorldRankings = false;
let activeCampus = 1;
let speed = 0;
let elapsed = 0;
let lastGameTick = performance.now();
let choosing = new Set();
let selected = null;
let buildMenu = false;
let expansion = null;
let placement = null;
let pavingEdit = null;
let hover = null;
let keyboardCell = { x: 0, y: 0 };
let zoom = 1;
let pan = { x: 0, y: 0 };
let drag = null;
let parcelDrag = null;
let toastTimer;
let newsTimer;
let lastNews = state?.news[0];
let dialogSubmit = null;
const walkCache = new Map();
let mapScene = null;
let walkTime = 0;
let lightingEnabled = loadToggle(lightingKey);
let markersEnabled = loadToggle(markerKey);
function showMarkerSetting() {
  $('#markers').hidden = !markersEnabled;
  markerButton.setAttribute('aria-pressed', String(markersEnabled));
  markerButton.title = markersEnabled ? '건물 이름표 숨기기' : '건물 이름표 표시하기';
}
showMarkerSetting();
markerButton.addEventListener('click', () => {
  markersEnabled = !markersEnabled;
  showMarkerSetting();
  try { localStorage.setItem(markerKey, markersEnabled ? 'on' : 'off'); } catch {}
  drawMap();
});
let paintedLighting = { night: 0, sunset: 0 };
let campusFrame = null;
let lastCampusFrame = null;

function loadToggle(key) {
  try {
    return localStorage.getItem(key) !== 'off';
  } catch {
    return true;
  }
}

function readSlot(id) {
  const raw = localStorage.getItem(slotKey(id));
  return { id, raw, game: raw === null ? null : game.readSave(raw) };
}

function load() {
  pendingSlot = null;
  try {
    const last = Number(localStorage.getItem(saveKey + '-last'));
    const slots = slotIds.map(readSlot);
    activeSlot = slots.find(s => s.id === last && s.game) ?? slots.find(s => s.game) ??
      slots.find(s => s.raw === null) ?? slots[0];
    return activeSlot.game;
  } catch {
    activeSlot = { id: 1, raw: null };
    return null;
  }
}

function save(automatic = false) {
  if (!state || league?.active) return;
  try {
    const key = slotKey(activeSlot.id);
    if (localStorage.getItem(key) !== activeSlot.raw) {
      return saveFailure('다른 탭에서 저장이 변경됐습니다. 새로고침해 주세요.');
    }
    const raw = JSON.stringify(state);
    localStorage.setItem(key, raw);
    activeSlot.raw = raw;
    localStorage.setItem(saveKey + '-last', String(activeSlot.id));
    const status = $('#save-status');
    status.hidden = false;
    status.classList.remove('failed');
    status.textContent = activeSlot.id + '번 저장됨';
    status.title = '이 브라우저에 저장 · ' + new Date().toLocaleTimeString('ko-KR');
    if (!automatic && !reducedMotion.matches) {
      status.animate([{ opacity: .4, transform: 'scale(.9)' }, { opacity: 1, transform: 'scale(1)' }], 240);
    }
  } catch {
    saveFailure('브라우저에 저장할 수 없습니다.');
  }
}

function saveFailure(message) {
  const status = $('#save-status');
  if (!status.classList.contains('failed')) toast(message);
  status.hidden = false;
  status.classList.add('failed');
  status.title = message;
  status.textContent = activeSlot.id + '번 저장 실패';
}

function toast(message) {
  const element = $('#toast');
  element.textContent = message;
  element.classList.add('visible');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => element.classList.remove('visible'), 2600);
}

function setSpeed(value) {
  if (league?.active) return;
  advanceGameClock(performance.now());
  speed = state?.reviewPending ? 0 : value;
  renderHeader();
  if (mapScene && currentTab === 'campus') paintMap();
  syncCampusAnimation();
}

function hideNewsAlert() {
  clearTimeout(newsTimer);
  $('#news-alert').hidden = true;
}

function renderInbox() {
  const messages = state?.news ?? [];
  const unread = messages.filter(entry => entry.unread).length;
  $('#inbox').hidden = !state;
  $('#unread').hidden = !unread;
  $('#unread').textContent = unread || '';
  $('#inbox').setAttribute('aria-label', unread ? '수신함 · 안 읽은 소식 ' + unread + '건' : '수신함');
  if (messages[0] === lastNews) return;
  hideNewsAlert();
  const added = messages.indexOf(lastNews);
  lastNews = messages[0];
  if (!lastNews || !unread) return;
  const count = added < 0 ? unread : added;
  const recent = messages.slice(0, count);
  const cue = ['report', 'finance', 'admission', 'construction'].find(kind => recent.some(entry => entry.kind === kind));
  if (!document.hidden) sound.play(cue ?? 'confirm', true);
  if (state.reviewPending) return;
  const alert = $('#news-alert');
  alert.textContent = lastNews.title + (count > 1 ? ' 외 ' + (count - 1) + '건' : '');
  alert.hidden = false;
  newsTimer = setTimeout(hideNewsAlert, 3500);
}

function openInbox() {
  if (!state) return;
  hideNewsAlert();
  const rows = state.news.map(entry => {
    const date = game.gameDate(entry.day);
    return '<li><strong>' + (entry.unread ? '<span class="news-new">새 소식</span>' : '') +
      html(entry.title) + '</strong><small>' + date.year + '년 ' + calendar(entry.day) + '</small>' +
      '<p>' + html(entry.detail) + '</p></li>';
  }).join('');
  showDialog('수신함', rows ? '<ul class="news" tabindex="0" aria-label="캠퍼스 소식">' + rows + '</ul>' :
    '<p>아직 도착한 캠퍼스 소식이 없습니다.</p>', () => ({ ok: true }), '닫기', '');
  game.markNewsRead(state);
  renderInbox();
  save();
}

function renderHeader() {
  renderInbox();
  $('#year').textContent = match ? (match.done ? '경기 종료' : (state.campaignYear || 0) + ' / ' + match.years + '년차') :
    DIFFICULTIES[state?.difficulty ?? difficulty].name + ' · ' + (state?.campaignYear ? '운영 ' + state.campaignYear + '년차' : '개교 준비');
  $('#date').textContent = calendar(state?.day ?? 0);
  $('#cash').textContent = cashText(state?.cash ?? DIFFICULTIES[difficulty].cash);
  $('#cash').classList.toggle('cash-warning', (state?.cash ?? 0) < 0);
  $('#rank').textContent = state ? game.currentRank(state) + '위' : '—';
  $('#preference-stat').disabled = !state;
  $('#new-game').disabled = !state;
  $('#preference-score').textContent = state ? points(game.studentPreference(state).score) : '—';
  for (const button of document.querySelectorAll('[data-speed]')) {
    button.disabled = !state || state.reviewPending;
    button.setAttribute('aria-pressed', Number(button.dataset.speed) === speed);
  }
  for (const button of document.querySelectorAll('[data-tab]')) {
    button.disabled = !state && button.dataset.tab !== 'campus';
    if (button.dataset.tab === currentTab) button.setAttribute('aria-current', 'page');
    else button.removeAttribute('aria-current');
  }
}

const panelHead = (title, caption = '', eyebrow = '') => `
  <div class="panel-heading">
    ${eyebrow ? '<span class="panel-eyebrow">' + eyebrow + '</span>' : ''}
    <h2>${title}</h2>${caption ? '<p>' + caption + '</p>' : ''}
  </div>`;
const line = (label, value) => '<div class="stat-row"><span>' + label + '</span><strong>' + value + '</strong></div>';
const btn = (label, action, id = '', style = 'secondary', disabled = false) => `
  <button type="button" class="${style}" data-action="${action}" data-id="${id}" ${disabled ? 'disabled' : ''}>${label}</button>`;

function facilityEffect(building, day) {
  const spec = FACILITIES[building.type];
  const effects = game.facilityBenefits(building, day);
  if (building.type === 'main') {
    return '강의 수용 인원 +' + people(effects.capacity) + '<br>행정 수용 인원 +' + people(effects.administration);
  }
  if (building.type === 'library') {
    return '논문 생산 +' + rate(LIBRARY_EFFECT.research * effects.strength) +
      ' · 학업 성취도 +' + points(LIBRARY_EFFECT.learning * effects.strength);
  }
  if (spec.college) {
    return '정원 상한 +' + people(effects.capacity) + ' · 행정 수용 인원 +' + people(effects.administration) +
      ' · 전공 성과 ' + decimal.format(effects.strength) + '배';
  }
  if (spec.group === 'venture' || spec.group === 'transport') return spec.effect;
  if ((building.level ?? 1) === 1 && game.facilityCondition(building, day) === 100) return spec.effect;
  if (effects.preference) return '학생 선호도 +' + points(effects.preference);
  if (building.type === 'hall') return '강의 수용 인원 +' + people(effects.capacity);
  if (building.type === 'administration') return '행정 수용 인원 +' + people(effects.capacity);
  if (building.type === 'dorm') return '기숙사 ' + effects.capacity + '석 · 등록률 향상';
  return '정원 상한 +' + people(effects.capacity) + ' · 전공 성과 ' + decimal.format(effects.strength) + '배';
}

function difficultyPicker() {
  return '<div class="difficulty">' + Object.entries(DIFFICULTIES).map(([id, spec]) =>
    '<button type="button" data-action="difficulty" data-id="' + id + '" aria-pressed="' +
    (difficulty === id) + '">' + spec.name + '</button>').join('') + '</div>';
}

function migrationDialog() {
  const { before, after } = state.migration;
  showDialog('기존 대학 난이도 선택', difficultyPicker() +
    '<p>학생 1인당 예산으로 변경합니다. 재학생이 없는 단과대는 모집 정원 기준으로 환산합니다. 진행 중인 학기의 연구비는 기존 예산으로 추정합니다.</p>' +
    line('기존 월 예산', money(before)) + line('환산 월 예산', money(after)) +
    line('예산 차이', money(after - before)), () => game.selectDifficulty(state, difficulty), '난이도 확정', '');
}

function updateChoices() {
  const full = choosing.size === 3;
  for (const button of inspector.querySelectorAll('[data-action="choose"]')) {
    const chosen = choosing.has(button.dataset.id);
    button.setAttribute('aria-pressed', chosen);
    button.disabled = full && !chosen;
  }
  for (const button of inspector.querySelectorAll('[data-action="difficulty"]')) {
    button.setAttribute('aria-pressed', difficulty === button.dataset.id);
  }
  $('#choice-count').textContent = choosing.size + ' / 3';
  $('#choice-help').textContent = full ? '다른 곳을 고르려면 선택한 단과대를 한 번 더 누르세요.' :
    '단과대를 ' + (3 - choosing.size) + '곳 더 선택하세요.';
  $('[data-action="place-main"]').disabled = !full;
}

function kickoffPanel() {
  const choiceList = Object.entries(COLLEGES).map(([id, college]) => `
    <button class="choice" data-action="choose" data-id="${id}" aria-pressed="${choosing.has(id)}">
      <strong>${college.name}</strong><small>${trackOf(college).name} · ${trackOf(college).focus}</small>
    </button>`).join('');
  const levels = Object.entries(DIFFICULTIES).map(([id, spec]) =>
    '<button data-action="difficulty" data-id="' + id + '"><strong>' + spec.name +
    '</strong><span>' + cashText(spec.cash) + '</span>' + (game.unlimitedFunds ? '' : '<small>연 금리 ' + rate(spec.interest * 100) + '</small>') + '</button>').join('');
  return '<h2 id="level-title">난이도와 설립 자금</h2>' +
    '<div class="levels" role="group" aria-labelledby="level-title">' + levels + '</div>' +
    '<h2 id="college-title">개교할 단과대 <span id="choice-count"></span></h2>' +
    '<div class="college-picker" role="group" aria-labelledby="college-title">' + choiceList + '</div>' +
    '<div class="setup-actions"><span id="choice-help" role="status"></span>' +
    (previousGame ? '<strong>' + pendingSlot.id + '번에 저장 예정</strong>' + btn('기존 대학으로 돌아가기', 'restore-game') : '') +
    btn('본관 위치 정하기 →', 'place-main', '', 'primary') + '</div>';
}

function overviewPanel() {
  const prep = state.campaignYear === 0;
  const main = game.mainBuilding(state);
  const outlook = game.admissionOutlook(state, true);
  const repairable = state.buildings.filter(building => game.nextMaintenance(state, building));
  const worn = repairable.filter(building => game.facilityCondition(building, state.day) <= 80);
  return panelHead(prep ? '개교 준비' : '캠퍼스 현황',
    '두 캠퍼스의 시설 효과는 대학 전체에 합산됩니다.', '제' + activeCampus + '캠퍼스') +
    line('본관', 'Lv.' + main.level + ' ' + btn('시설 보기', 'select-building', main.id)) +
    line('재학생', people(game.enrollment(state))) +
    line('강의 수용 인원', people(game.campusCapacity(state))) +
    line('행정 수용 인원', people(outlook.administration)) +
    (outlook.administration < outlook.returning + outlook.planned ?
      '<p class="notice">본관을 개선하거나 행정관, 단과대 전용 건물을 늘려 행정 수용 여력을 확보하세요.</p>' : '') +
    line('기숙사 수용 인원', people(game.residentCapacity(state))) +
    line('학생 선호도', points(game.studentPreference(state).score) + ' / 100') +
    line('재학생 만족도', scoreLabel(game.studentSatisfaction(state).score)) +
    line('보수 가능 ' + repairable.length + '곳', btn('일괄 보수', 'maintain-all', '', 'secondary', !repairable.length)) +
    (worn.length ? '<div class="notice">보수가 필요한 시설 ' + worn.length + '곳</div><ul class="panel-list">' +
      worn.map((building) => '<li><span>' + FACILITIES[building.type].name + ' · 상태 ' +
        rate(game.facilityCondition(building, state.day)) + '</span>' + btn('시설 보기', 'select-building', building.id) + '</li>').join('') +
      '</ul>' : '') +
    '<div class="panel-actions">' + btn('선호도 관리', 'go-admissions') + btn('셔틀 노선', 'shuttle-routes') + '</div>' +
    (prep ? line('첫 신입생 등록', (SETTINGS.startYear + 1) + '년 3월 1일') : '');
}

function facilityMenu() {
  const types = Object.keys(FACILITIES).filter((type) =>
    type !== 'main' && (!FACILITIES[type].college || state.colleges.some((college) => college.id === type)));
  const { count, percent } = game.constructionTier(state);
  return panelHead('건설할 시설', '시설을 고른 뒤 지도에서 위치를 선택하세요.') +
    line('두 캠퍼스 합계 ' + count + '동', '공사비 +' + percent + '%') +
    '<p class="notice">본관과 공사 중인 건물을 포함해 ' + SETTINGS.constructionStep + '동마다 모든 신축 공사비가 기본가의 ' +
      SETTINGS.constructionStepPercent + '%씩 오릅니다. 조경·교통 시설은 동수에서 제외합니다.</p>' +
    Object.entries(FACILITY_GROUPS).map(([group, name]) => `
      <section class="facility-group" data-group="${group}">
        <h3><span class="group-dot" aria-hidden="true"></span>${name}</h3>
        <ul class="facility-list">${types.filter((id) => FACILITIES[id].group === group).map((id) => {
      const spec = FACILITIES[id];
      const restriction = game.constructionRestriction(state, id);
      return `<li><button type="button" class="choice" data-action="facility" data-id="${id}"${restriction ? ' disabled' : ''}>
        <span class="facility-meta"><strong>${spec.name}</strong><span>${money(game.constructionCost(id, state))}</span></span>
        <small>${restriction || spec.duration + '일 · ' + facilityEffect({ type: id })}</small>
      </button></li>`;
    }).join('')}</ul></section>`).join('') + '<div class="panel-actions">' + btn('닫기', 'cancel-build') + '</div>';
}

const parcelKey = ({ x, y }) => x + ',' + y;
function parcelAt({ x, y }) {
  const { size } = CAMPUS_EXPANSION;
  return parcelKey({ x: Math.floor(x / size) * size, y: Math.floor(y / size) * size });
}

function expansionPanel() {
  const total = expansion.size * CAMPUS_EXPANSION.cost;
  const limit = game.expansionLimit(state);
  const available = game.availableParcels(state, activeCampus).length;
  return panelHead('캠퍼스 확장', '시작 부지에서 동서남북으로 각각 ' + limit.reach + '칸까지 확장할 수 있습니다.') +
    line('본관 Lv.' + limit.level + ' 매입 범위', gridLabel(limit)) +
    (limit.next ? line('본관 Lv.' + (limit.level + 1) + '부터', '각 방향 ' + limit.next + '칸') : '') +
    (!available ? '<p class="notice">현재 범위의 부지를 모두 매입했습니다.' +
      (limit.next ? ' 본관을 업그레이드하면 더 확장할 수 있습니다.' : '') + '</p>' : '') +
    line('부지 한 곳', '2×2 · ' + money(CAMPUS_EXPANSION.cost)) +
    line('선택한 부지', expansion.size + '곳 · ' + expansion.size * CAMPUS_EXPANSION.size ** 2 + '칸') +
    line('총 매입비', money(total)) + line('보유 현금', cashText(state.cash)) +
    (total > game.availableCash(state) && expansion.size ? '<p class="notice">선택한 부지를 매입할 현금이 부족합니다.</p>' : '') +
    '<div class="panel-actions">' + btn('선택 부지 매입', 'purchase-land', '', 'primary', !expansion.size || total > game.availableCash(state)) +
    btn('취소', 'cancel-expansion') + '</div>';
}

function plannedSiteAt({ x, y }) {
  return placement?.sites?.find(site => {
    const spec = buildingSpec(site);
    return x >= site.x && y >= site.y && x < site.x + spec.width && y < site.y + spec.height;
  });
}

function assessSite({ x, y }) {
  if (placement.sites) {
    return game.assessBatchConstruction(state, placement.type,
      [...placement.sites, { x, y, rotation: placement.rotation }], activeCampus);
  }
  return state ? game.assessPlacement(state, placement.type, x, y, activeCampus, placement.rotation) : game.assessMainPlacement(x, y, placement.rotation);
}

const directionName = building => ['남향', '서향', '북향', '동향'][building.rotation ?? 0];

function placementPanel() {
  const spec = buildingSpec(placement);
  const rotate = line('배치 방향', directionName(placement) + ' · ' + gridLabel(spec) + ' ' +
    btn('↻ 90° 회전 (R)', 'rotate-building'));
  const point = placement.point;
  const result = point ? assessSite(point) : null;
  const coordinates = point ? tileName(point) : '';
  if (!state) {
    return panelHead('본관 위치를 정하세요', '지도에서 ' + gridLabel(spec) + ' 부지를 선택하세요. 본관은 무료로 완공된 상태에서 시작합니다.', '2단계 · ' + DIFFICULTIES[difficulty].name + ' · ' + cashText(DIFFICULTIES[difficulty].cash)) +
      rotate + '<p>' + [...choosing].map(id => COLLEGES[id].name).join(' · ') + '</p>' +
      '<p class="notice" aria-live="polite">' + (result ? (result.ok ? '선택한 위치 · ' + coordinates : result.message) : '지도에서 원하는 위치를 클릭하세요.') + '</p>' +
      '<div class="panel-actions">' + btn('본관 배치 확정', 'begin', '', 'primary', !result?.ok) +
      '<button type="button" class="secondary back-button" data-action="cancel-build" aria-label="단과대 선택으로 돌아가기">←</button>' +
      (previousGame ? '<strong>' + pendingSlot.id + '번에 저장 예정</strong>' + btn('기존 대학으로 돌아가기', 'restore-game') : '') + '</div>';
  }
  const sites = placement.sites;
  const quote = sites?.length ? game.assessBatchConstruction(state, placement.type, sites, activeCampus) : null;
  const total = quote?.cost ?? sites?.reduce((sum, _, i) => sum + game.constructionCost(placement.type, state, i), 0);
  const actions =
    (quote && !quote.ok ? '<p class="notice">' + quote.message + '</p>' : '') +
    (sites?.length ? line('최근 배치', tileName(sites.at(-1)) + ' ' + btn('되돌리기', 'undo-site')) : '') +
    '<div class="panel-actions">' + btn(sites ? sites.length + '개 일괄 착공' : '착공', 'confirm-build', '', 'primary',
      sites ? !quote?.ok : !result?.ok) +
    btn('취소', 'cancel-build') + '</div>';
  const instructions = sites ? '위치를 누를 때마다 추가됩니다. 배치한 곳을 다시 누르면 제외됩니다.' :
    '지도에서 위치를 고르고 착공을 확정하세요.';
  return panelHead(spec.name, instructions, '건설 배치') +
    line(sites ? '여러 개 배치 중' : '한 개 배치 중', btn(sites ? '한 개만 배치' : '여러 개 배치', 'toggle-batch')) +
    rotate +
    (sites ? line('선택 ' + sites.length + '개 · 총 공사비', money(total)) +
      line('보유 현금', cashText(state.cash)) + actions : '') +
    line(sites ? '다음 배치 공사비' : '공사비', money(game.constructionCost(placement.type, state, sites?.length))) + line('공사 기간', spec.duration + '일') +
    (placement.type === 'hospital' ? line(sites ? '개당 월 운영비' : '월 운영비 범위', operatingCostRange(game.hospitalFinances(state, 1))) :
      line(sites ? '개당 월 유지비' : '월 유지비', money(game.upkeep(state, spec.upkeep)))) +
    line(sites ? '개당 완공 효과' : '완공 후', facilityEffect({ type: placement.type })) +
    (!result && placement.type === 'hospital' && (sites?.length || game.campusBuildings(state, activeCampus).some(({ type }) => type === 'hospital')) ?
      '<p class="notice">추가 병원은 이 캠퍼스의 기존 대학병원과 변을 한 칸 이상 맞대어 지어야 합니다.</p>' : '') +
    (result ? '<p class="notice">' + (result.ok ? '착공 가능 · ' + coordinates : result.message) + '</p>' : '') +
    (sites ? '' : actions);
}

function pavingSelection(end = pavingEdit.end) {
  const { start, layer, remove } = pavingEdit;
  if (!start) return null;
  const cells = game.pavingLine(start, end ?? start);
  return { cells, remove, ...game.assessPaving(state, cells, layer, remove, activeCampus) };
}

function pavingPanel() {
  const selection = pavingSelection();
  const { layer, remove } = pavingEdit;
  const { cost, decoration } = PAVING[layer];
  const tool = (name, key, erase) =>
    btn(name, 'paving-tool', key + (erase ? '-remove' : ''), key === layer && erase === remove ? 'primary' : 'secondary');
  return panelHead('길·도로', '첫 칸을 고르세요. 다른 칸까지 잇거나 한 칸만 적용할 수 있습니다.') +
    '<div class="panel-actions paving-tools">' + tool('보행로', 'walk', false) + tool('차도', 'road', false) +
    tool('보행로 철거', 'walk', true) + tool('차도 철거', 'road', true) + '</div>' +
    '<fieldset class="paving-decorations"><legend>도로 꾸미기</legend><div class="panel-actions paving-tools">' +
    tool('가로등', 'streetlight', false) + tool('휘장', 'banner', false) +
    tool('가로등 철거', 'streetlight', true) + tool('휘장 철거', 'banner', true) + '</div></fieldset>' +
    (decoration && !remove ? '<p class="paving-help">포장된 보행로나 차도에 설치할 수 있습니다.</p>' : '') +
    (remove ? '' : line(decoration ? '한 칸 설치비' : '한 칸 포장비', cost ? money(cost) : '무료')) +
    (selection ? line('선택한 구간', selection.cells.length + '칸') +
      (selection.cost === undefined ? '' : line('총비용', selection.cost ? money(selection.cost) : '무료')) +
      (!selection.ok ? '<p class="notice">' + selection.message + '</p>' :
        selection.changes.size ? '' : '<p class="notice">이 구간에는 바뀌는 칸이 없습니다.</p>') : '') +
    '<div class="panel-actions">' +
    btn(remove ? '철거 적용' : decoration ? '설치 적용' : '포장 적용', 'confirm-paving', '', 'primary', !selection?.ok || !selection.changes.size) +
    btn('닫기', 'close-paving') + '</div>';
}

function elapsedTime(days) {
  const years = Math.floor(days / 365);
  return years ? years + '년' + (days % 365 ? ' ' + days % 365 + '일' : '') : days + '일';
}

function maintenanceDetails(building, compact = false) {
  const { condition, ageDays, daysUntilWear, quote } = game.maintenanceInfo(state, building);
  const rows = [];
  if (building.completeDay <= state.day) {
    rows.push(['건물 상태', rate(condition)], ['준공 후', elapsedTime(ageDays)]);
  }
  if (building.maintenance) {
    const paid = building.maintenance.cost;
    if (Number.isFinite(paid)) rows.push(['지불한 보수비', money(paid)]);
  } else {
    if (daysUntilWear) rows.push(['상태 하락까지', elapsedTime(daysUntilWear)]);
    rows.push([daysUntilWear ? '상태 99% 보수비' : building.upgrade ? '현재 레벨 보수비' : '보수비',
      money(quote.cost) + ' · ' + quote.duration + '일']);
  }
  return compact ? '<small>' + rows.map(([label, value]) => label + ' ' + value).join(' · ') + '</small>'
    : rows.map(([label, value]) => line(label, value)).join('');
}

function buildingPanel(building) {
  const spec = FACILITIES[building.type];
  const college = state.colleges.find((item) => item.id === spec.college);
  const complete = building.completeDay <= state.day;
  const upgrade = building.upgrade;
  const maintenance = building.maintenance;
  const activeWork = maintenance ?? upgrade ?? building;
  const next = game.nextUpgrade(state, building);
  const repair = game.nextMaintenance(state, building);
  const canChangeExterior = game.canChangeExterior(state, building);
  const exterior = EXTERIORS[building.exterior ?? DEFAULT_EXTERIOR];
  const progress = Math.max(0, Math.min(100,
    Math.floor((state.day - activeWork.startDay) / (activeWork.completeDay - activeWork.startDay) * 100)));
  const status = maintenance ? '보수 중' : upgrade ? 'Lv.' + upgrade.level + ' 업그레이드 중' : '공사 중';
  const level = building.level ?? 1;
  const maxLevel = game.maximumBuildingLevel(state, building);
  const main = building.type === 'main';
  const parking = building.type === 'parking';
  const stop = building.type === 'shuttleStop';
  const hospital = building.type === 'hospital' && complete ? game.ventureProjection(state, 'hospital') : null;
  const driveway = spec.group === 'transport' ? transportEntrance(building) : null;
  const route = stop && (state.shuttleRoutes ?? []).find(({ first, second }) => [first, second].includes(building.id));
  const other = route && state.buildings.find((item) => item.id === (route.first === building.id ? route.second : route.first));
  return panelHead(spec.name, '', college ? COLLEGES[college.id].name : '대학 공용') +
    line('시설 종류', FACILITY_GROUPS[spec.group] + ' · ' + directionName(building)) +
    (complete ? line('시설 레벨', 'Lv.' + level + ' / ' + maxLevel) : '') +
    (main ? line('제2캠퍼스', game.campusUnlocked(state, 2) ? '개방됨' : '본관 Lv.' + SECOND_CAMPUS_LEVEL + '에서 개방') :
      complete && !upgrade && level === maxLevel && (spec.upgradable || !['venture', 'transport'].includes(spec.group)) &&
        maxLevel < game.maximumBuildingLevel(state, game.mainBuilding(state))
        ? '<p class="notice">본관 업그레이드를 완료하면 시설 레벨 한도가 오릅니다.</p>' : '') +
    maintenanceDetails(building) +
    (canChangeExterior ? line('건물 외관', exterior.name) : '') +
    (complete && !upgrade && !maintenance ? line('시설 상태', '운영 중') : line('시설 상태', status) +
      '<div class="progress"><progress aria-label="공사 진행률" max="100" value="' + progress + '"></progress>' + progress + '%</div>' +
      line('완료 예정일', calendar(activeWork.completeDay))) +
    line(complete ? '시설 효과' : '완공 후', facilityEffect(building, state.day)) +
    (parking ? line('주차 면수', spec.spaces + '면') : '') +
    (driveway ? line(stop ? '승차 위치' : '출입구', tileName(driveway) + ' · ' +
      (game.roadConnected(state, building) ? '차도 연결' : '차도 미연결')) : '') +
    (stop ? line('셔틀 노선', other ? stopName(other) +
      (game.shuttleStopStatus(state, building) === 'ready' && game.shuttleStopStatus(state, other) === 'ready'
        ? ' · 운행 가능' : ' · 운행 중지') : '미등록') : '') +
    (hospital ? line('월 예상 진료 수입', money(hospital.revenue)) + line('월 운영비 범위', operatingCostRange(hospital)) :
      complete ? line('월 유지비', money(game.upkeep(state, game.facilityBenefits(building, state.day).upkeep))) : '') +
    (upgrade ? line('업그레이드 후', facilityEffect({ ...building, level: upgrade.level }, upgrade.completeDay)) : '') +
    (college ? '<hr class="panel-divider">' + line('입학 정원', people(college.quota)) +
      line('1인당 월 연구비', perStudent(college.research) + ' ' + btn('편집', 'budget', college.id)) +
      line('누적 연구 실적', integer.format(college.publications) + '건') : '') +
    '<div class="panel-actions building-actions">' + (next ? btn('업그레이드', 'upgrade', building.id, 'primary') : '') +
    (repair ? btn('시설 보수', 'maintain', building.id, 'primary') : '') +
    (canChangeExterior ? btn('외관 변경', 'exterior', building.id) : '') +
    (!main ? btn('철거', 'demolish', building.id) : '') +
    (stop ? btn('셔틀 노선', 'shuttle-routes', building.id) : '') +
    btn('캠퍼스 현황', 'clear-selection') + '</div>';
}

function buildingGroupPanel(group) {
  const [first] = group;
  const landscape = FACILITIES[first.type].group === 'landscape';
  const quote = game.groupUpgradeQuote(state, first.id);
  const mixedLevels = group.some(member => (member.level ?? 1) !== (first.level ?? 1));
  const { exterior, mixed } = game.buildingExteriorSummary(group);
  const hospital = first.type === 'hospital' ? game.ventureProjection(state, 'hospital') : null;
  const rows = group.map((building) => {
    const { id, upgrade, maintenance } = building;
    const work = upgrade ?? maintenance;
    const status = upgrade ? 'Lv.' + upgrade.level + ' 개선 중' : maintenance ? '보수 중' : '운영 중';
    const next = (landscape || mixedLevels) && game.nextUpgrade(state, building);
    const actions = (next ? btn(landscape ? '업그레이드' : '이 동 업그레이드', 'upgrade', id) : '') +
      (landscape ? '' : btn('이 동 외관 변경', 'exterior-single', id)) +
      btn(landscape ? '이 구역 철거' : '이 동 철거', 'demolish', id) +
      (game.nextMaintenance(state, building) ? btn('시설 보수', 'maintain', id) : '');
    return '<li><div><strong>' + tileName(building) + ' · Lv.' + (building.level ?? 1) + '</strong>' +
      '<small>' + (landscape ? facilityEffect(building, state.day) : EXTERIORS[building.exterior ?? DEFAULT_EXTERIOR].name) + ' · ' + status + (work ? ' · ' + calendar(work.completeDay) + ' 완료 예정' : '') + '</small>' + maintenanceDetails(building, true) + '</div>' +
      (actions ? '<div class="building-member-actions">' + actions + '</div>' : '') + '</li>';
  }).join('');
  return panelHead(FACILITIES[first.type].name + ' · ' + group.length + (landscape ? '구역' : '동')) +
    (landscape ? line('학생 선호도 합계', '+' + points(group.reduce((total, item) =>
      total + game.facilityBenefits(item, state.day).preference, 0))) :
      line('건물 외관', mixed ? '동별 외관 유지' : EXTERIORS[exterior].name)) +
    (hospital ? line('월 예상 진료 수입', money(hospital.revenue)) + line('월 운영비 범위', operatingCostRange(hospital)) : '') +
    '<ul class="panel-list building-members">' + rows + '</ul>' +
    '<div class="panel-actions building-actions">' +
    btn('일괄 업그레이드', 'upgrade-group', first.id, 'primary', !quote.duration) +
    btn('일괄 보수', 'maintain-group', first.id, 'secondary', !group.some(b => game.nextMaintenance(state, b))) +
    (landscape ? '' : btn('전체 외관 변경', 'exterior', first.id)) +
    btn('캠퍼스 현황', 'clear-selection') + '</div>' +
    (!quote.duration ? '<p class="notice">지금 업그레이드할 수 있는 시설이 없습니다.</p>' : '');
}

function updateMarkup(element, markup) {
  if (element.dataset.lastMarkup === markup) return;
  const focus = document.activeElement;
  const selector = focus && element.contains(focus) && focus.dataset.action
    ? '[data-action="' + focus.dataset.action + '"][data-id="' + focus.dataset.id + '"]' : null;
  element.innerHTML = markup;
  element.dataset.lastMarkup = markup;
  if (selector) element.querySelector(selector)?.focus({ preventScroll: true });
}

function landRevision(campus) {
  const parcels = campus === 1 ? state?.parcels : state?.secondaryParcels;
  const main = campus === 1 ? game.mainBuilding(state) : null;
  return [campus, campus === 1 ? state?.expansionLevel ?? 0 : 0,
    main ? parcelKey(main) : '', ...(parcels ?? []).map(parcelKey)].join('/');
}

function pavingRevision(paving) {
  return paving.map(({ x, y, road, walk }) => [x, y, Number(road), Number(walk)].join(',')).join(';');
}

function routesForCampus(campus) {
  if (!state || !game.campusUnlocked(state, campus)) return { walks: [], traffic: [], shuttleLegs: new Map() };
  const buildings = game.campusBuildings(state, campus);
  const paving = game.pavingForCampus(state, campus);
  const key = [!!map?.controls, landRevision(campus), pavingRevision(paving), ...buildings.map((building) =>
    [building.id, building.type, building.x, building.y, building.exterior, building.rotation, building.footprintHeight,
      building.completeDay <= state.day, building.level].join(','))].join('|');
  const cached = walkCache.get(campus);
  if (cached?.key === key) return cached;
  const shuttleLegs = new Map(buildings.filter((building) => game.shuttleStopStatus(state, building) === 'ready')
    .map((stop) => [stop.id, shuttleLeg(paving, stop)]));
  const owns = (x, y) => game.ownsCampusCell(state, x, y, campus);
  const walks = campusWalks(game.campusGrid(state, [], campus), owns, buildings, state.day, paving, !!map?.controls);
  const strolls = landscapeWalks(buildings, state.day);
  // Alternate trips to class with leisure walks even on a lightly populated map.
  strolls.forEach((route, i) => walks.splice(2 * i + 1, 0, route));
  const entry = { key, shuttleLegs, walks, traffic: vehicleRoutes(paving, buildings, state.day, owns) };
  walkCache.set(campus, entry);
  return entry;
}

function mapLighting(now = performance.now()) {
  const progress = Math.min(gameDayMs, elapsed + pendingGameTime(now)) / gameDayMs;
  const enabled = lightingEnabled && !reducedMotion.matches;
  return { night: campusNightLevel(progress, enabled), sunset: campusSunsetLevel(progress, enabled) };
}
const mapHasTraffic = () => Boolean(mapScene?.count || mapScene?.traffic.length || mapScene?.shuttles.length);

function paintMap(lighting = mapLighting()) {
  const { night, sunset } = lighting;
  const { campus, campusId, options, routes, count, traffic, shuttles } = mapScene;
  const intercampus = shuttles.map((route, index) => intercampusShuttlePosition(route, campusId, walkTime + index * 1400))
    .filter(Boolean);
  paintedLighting = lighting;
  const phase = sunset >= .15 ? '노을 · ' : night >= .75 ? '밤 · ' : night > 0 ? '낮과 밤 사이 · ' : '낮 · ';
  const title = lightingEnabled ? phase + '낮·밤 전환 켜짐' : '낮·밤 전환 꺼짐';
  if (lightingButton.title !== title) lightingButton.title = title;
  map.draw(campus, { ...options, ...lighting, walkers: studentPositions(routes, count, walkTime),
    vehicles: [...vehiclePositions(traffic, walkTime), ...intercampus] });
}

function syncCampusAnimation() {
  const playing = (mapHasTraffic() || lightingEnabled) &&
    currentTab === 'campus' && speed && !state?.reviewPending &&
    !document.hidden && !reducedMotion.matches && !dialog.open;
  if (!playing) {
    if (campusFrame !== null) cancelAnimationFrame(campusFrame);
    campusFrame = lastCampusFrame = null;
  } else if (campusFrame === null) {
    campusFrame = requestAnimationFrame(animateCampus);
  }
}

function animateCampus(timestamp) {
  campusFrame = null;
  const step = timestamp - (lastCampusFrame ?? timestamp);
  if (lastCampusFrame === null || step >= 32) {
    const lighting = mapLighting(timestamp);
    walkTime += Math.min(100, step);
    lastCampusFrame = timestamp;
    if (mapHasTraffic() || paintedLighting.night !== lighting.night || paintedLighting.sunset !== lighting.sunset) {
      paintMap(lighting);
    }
  }
  syncCampusAnimation();
}

function drawMap() {
  if (currentTab !== 'campus' || (!state && !placement)) return;
  if (!map) { if (!loadingMap) loadMap(); return; }
  const point = hover ?? placement?.point;
  const planned = placement?.sites ?? [];
  const preview = placement && point && !plannedSiteAt(point) ? {
    ...point, type: placement.type, rotation: placement.rotation, ok: assessSite(point).ok,
  } : null;
  const parcels = expansion ? game.availableParcels(state, activeCampus) : [];
  const buildings = game.campusBuildings(state, activeCampus);
  const groups = game.buildingGroups(buildings, state?.day);
  const selection = groups.find((group) => group.some(({ id }) => id === selected));
  const students = visitor?.students ?? (state ? game.enrollment(state) : 0);
  const maps = [routesForCampus(1), routesForCampus(2)];
  const shuttles = (state?.shuttleRoutes ?? []).flatMap(({ first, second }) => {
    const firstLeg = maps[0].shuttleLegs.get(first), secondLeg = maps[1].shuttleLegs.get(second);
    return firstLeg && secondLeg ? [{ first: firstLeg, second: secondLeg }] : [];
  });
  const counts = studentDistribution(students, maps.map(({ walks }) => walks.length));
  const campus = activeCampus;
  const paving = game.pavingForCampus(state, campus);
  const pavingPreview = pavingEdit ? (pavingSelection(pavingEdit.end ?? hover) ??
    (hover ? { cells: [hover], remove: pavingEdit.remove,
      ...game.assessPaving(state, [hover], pavingEdit.layer, pavingEdit.remove, campus) } : null)) : null;
  const options = {
    grid: game.campusGrid(state, parcels, campus), owns: (x, y) => game.ownsCampusCell(state, x, y, campus),
    parcels: parcels.map((parcel) => ({ ...parcel, size: CAMPUS_EXPANSION.size, selected: expansion.has(parcelKey(parcel)) })),
    selectedIds: selection?.map(({ id }) => id) ?? [], planned, preview, paving, pavingPreview,
    landRevision: landRevision(campus) + '/' + pavingRevision(paving),
    cursor: !preview && !pavingEdit && canvas.matches(':focus-visible') ? keyboardCell : null, zoom, pan,
  };
  if (map.controls) {
    options.sceneRevision = map.sceneKey(buildings, state?.day ?? 0, options);
    options.overlayRevision = options.sceneRevision +
      JSON.stringify([planned, preview, pavingPreview, options.parcels, options.selectedIds, options.cursor]);
  }
  mapScene = { campus: state ? { day: state.day, buildings } : null, campusId: campus, options, groups, selection,
    routes: maps[campus - 1].walks, count: counts[campus - 1], traffic: maps[campus - 1].traffic, shuttles };
  lightingButton.setAttribute('aria-pressed', lightingEnabled);
  paintMap();
  syncCampusAnimation();
  $('#zoom-reset').textContent = decimal.format(map.controls?.scale ?? zoom) + '×';
  $('#view-season').textContent = map.controls ? canvas.dataset.season + ' · ' + (matchMedia('(pointer: coarse)').matches ? '두 손가락 회전·확대' : expansion ? '빈 곳 드래그 이동 · 우클릭 회전' : '좌클릭 드래그 이동 · 우클릭 회전') : '기본 지도';
  drawParcelMarkers(parcels);
  const markers = $('#markers');
  if (!markersEnabled || placement || expansion || pavingEdit) {
    if (markers.childElementCount) updateMarkup(markers, '');
    markers.dataset.signature = '';
    return;
  }
  const signature = groups.map((group) => group.map((building) =>
    [building.id, building.completeDay <= state.day, building.level, building.upgrade?.level, building.maintenance?.completeDay,
      game.facilityCondition(building, state.day) <= 80].join(':')).join(',')).join(';');
  if (markers.dataset.signature !== signature) {
    updateMarkup(markers, groups.map((group) => {
      const [building] = group;
      const spec = FACILITIES[building.type];
      const status = group.length > 1 ? ' · ' + group.length + (spec.group === 'landscape' ? '구역' : '동') : building.completeDay > state.day ? ' · 공사 중' :
        building.maintenance ? ' · 보수 중' : building.upgrade ? ' · 개선 중' :
          game.facilityCondition(building, state.day) <= 80 ? ' · 보수 필요' :
          (building.level ?? 1) > 1 ? ' · Lv.' + building.level : '';
      return '<button class="marker" data-action="select-building" data-id="' + building.id + '" data-group="' +
        spec.group + '" title="' + FACILITY_GROUPS[spec.group] + '">' +
        '<span class="group-dot" aria-hidden="true"></span>' + spec.name + status + '</button>';
    }).join(''));
    markers.dataset.signature = signature;
  }
  positionMarkers(groups, selection);
}

// Camera gestures don't change paths, construction quotes or the campus simulation.
function redrawCamera() {
  if (!mapScene || currentTab !== 'campus' || (!state && !placement)) return;
  paintMap();
  $('#zoom-reset').textContent = decimal.format(map.controls.scale) + '×';
  if (expansion) drawParcelMarkers(mapScene.options.parcels);
  else if (!placement && !pavingEdit) positionMarkers(mapScene.groups, mapScene.selection);
}

function positionMarkers(groups, selection) {
  const markers = $('#markers');
  for (const [i, marker] of Array.from(markers.children).entries()) {
    const group = groups[i];
    const location = map.groupMarker(group, state.day);
    marker.style.left = location.x + 'px';
    marker.style.top = location.y + 'px';
    marker.setAttribute('aria-pressed', group === selection);
  }
}

function drawParcelMarkers(parcels) {
  const element = $('#parcel-markers');
  element.hidden = !parcels.length;
  const keys = parcels.map(parcelKey);
  const signature = keys.join(';');
  if (element.dataset.signature !== signature) {
    element.innerHTML = parcels.map((parcel) => '<button type="button" class="parcel-marker" data-action="toggle-parcel" data-id="' +
      parcelKey(parcel) + '" aria-label="' + tileName(parcel) + ' 부지"></button>').join('');
    element.dataset.signature = signature;
  }
  for (const [index, marker] of Array.from(element.children).entries()) {
    const center = map.parcelCenter(parcels[index], CAMPUS_EXPANSION.size);
    const selected = expansion.has(keys[index]);
    marker.style.left = center.x + 'px';
    marker.style.top = center.y + 'px';
    marker.setAttribute('aria-pressed', selected);
    marker.textContent = selected ? '✓' : '＋';
  }
}

function renderCampus() {
  const group = game.buildingGroup(state, selected);
  const [building] = group;
  const markup = visitor ? panelHead(html(visitor.name), '방문 중 · 읽기 전용', '상대 캠퍼스') +
    line('국내 순위', visitor.rank ? visitor.rank+'위' : '평가 전') + line('종합점수', visitor.score ?? '—') +
    line('재학생',people(visitor.students)) + line('예상 교수 수',people(visitor.professors)) +
    '<p class="notice">재학생 20명당 교수 1명으로 추정합니다.</p>' :
    placement ? placementPanel() : !state ? kickoffPanel() : pavingEdit ? pavingPanel() : expansion ? expansionPanel() : buildMenu ? facilityMenu() :
    group.length > 1 ? buildingGroupPanel(group) : building ? buildingPanel(building) : overviewPanel();
  updateMarkup(inspector, markup);
  if (!state && !placement) {
    updateChoices();
    return;
  }
  $('#build-button').disabled = !state || !!expansion;
  $('#pave-button').disabled = !state;
  $('#expand-button').disabled = !state || !!expansion;
  const second = $('#second-campus');
  const unlocked = game.campusUnlocked(state, 2);
  $('#campus-switch').hidden = !state;
  $('[data-action="switch-campus"][data-id="1"]').setAttribute('aria-pressed', activeCampus === 1);
  second.setAttribute('aria-pressed', activeCampus === 2);
  second.disabled = !unlocked;
  second.textContent = '제2캠퍼스' + (unlocked ? '' : ' · 본관 Lv.' + SECOND_CAMPUS_LEVEL);
  const size = gridLabel(game.campusGrid(state, [], activeCampus));
  $('#map-context').textContent = (DIFFICULTIES[state?.difficulty ?? difficulty].name + ' · ' + (state?.campaignYear ? '운영 ' + state.campaignYear + '년차' : '개교 준비')) + ' · ' + size + ' 격자';
  canvas.setAttribute('aria-label', size + ' 캠퍼스 지도. 방향키로 이동하고 Enter로 선택합니다.');
  $('#map-stat').innerHTML = '전체 강의 수용 인원 <strong>' + people(state ? game.campusCapacity(state) : 0) + '</strong>';
  const hint = $('#map-footnote');
  hint.hidden = !!state && !placement && !expansion && !pavingEdit;
  hint.textContent = expansion ? (game.availableParcels(state, activeCampus).length ?
    '＋에서 드래그하면 선택하고, ✓에서 시작하면 해제합니다.' : '현재 확장 한도에 도달했습니다.') :
    pavingEdit ? '지도에서 편집할 칸이나 구간을 선택하세요.' :
      placement?.sites ? '파란색은 배치한 위치입니다. 회전은 다음 시설부터 적용됩니다.' :
      placement?.point ? (assessSite(placement.point).ok ? '위치를 선택했습니다. 다른 칸을 눌러 바꿀 수 있어요.' : assessSite(placement.point).message) :
        '빈 격자를 눌러 위치를 선택하세요.';
  drawMap();
}

const title = (name, desc, actions = '') => '<header class="page-title"><div><h1>' + name +
  '</h1><p>' + desc + '</p></div>' + actions + '</header>';
const table = (headings, rows) => '<div class="table-shell"><table><thead><tr>' + headings.map((entry) =>
  '<th scope="col"' + (entry.startsWith('#') ? ' class="number">' + entry.slice(1) : '>' + entry) + '</th>').join('') +
  '</tr></thead><tbody>' + rows.join('') + '</tbody></table></div>';
const row = (cells, highlight = false) => '<tr' + (highlight ? ' class="highlight"' : '') + '>' + cells.map((entry) =>
  entry && typeof entry === 'object' ? '<td class="number">' + entry.content + '</td>' : '<td>' + entry + '</td>').join('') + '</tr>';
const number = (content) => ({ content });
const cards = (entries) => '<div class="summary-cards">' + entries.map(([label, value]) =>
  '<div class="card"><small>' + label + '</small><strong>' + value + '</strong></div>').join('') + '</div>';
const empty = (name, detail) => '<div class="card empty"><h2>' + name + '</h2><p>' + detail + '</p></div>';

function collegesPage() {
  const collegeRows = state.colleges.map((college) => {
    const spec = COLLEGES[college.id];
    const facilities = state.buildings.filter((item) => item.type === college.id);
    const inProgress = facilities.find((item) => item.completeDay > state.day);
    const facilityStatus = inProgress ? spec.facility + ' 공사 중<small>' +
      Math.floor((state.day - inProgress.startDay) / (inProgress.completeDay - inProgress.startDay) * 100) +
      '% · ' + calendar(inProgress.completeDay) + ' 준공</small>' :
      facilities.length ? spec.facility + ' 운영 중' : '—';
    return row([
      '<strong>' + spec.name + '</strong><small>' + trackOf(spec).name + ' · ' + spec.program + '</small>',
      number(people(college.quota) + '<small>상한 ' + people(game.quotaLimit(state, college.id)) + '</small>'),
      number(perStudent(college.research) + btn('편집', 'budget', college.id)),
      facilityStatus,
    ], state.buildings.some((item) => item.id === selected && item.type === college.id));
  });
  return title('단과대 운영', '단과대별 모집 정원, 월 예산, 전용 시설을 관리합니다.',
    state.campaignYear ? btn('단과대 신설', 'launch') : '') +
    table(['단과대', '#입학 정원', '#1인당 월 연구비', '시설 상태'], collegeRows) +
    table(['단과대', '#재학생', '#논문·연구 실적', '#누적 외부 연구비', '#최근 취업률'], state.colleges.map((college) =>
      row([COLLEGES[college.id].name, number(people(game.enrollment(state, college))),
        number(integer.format(college.publications) + '건'), number(money(college.grants)), number(rate(college.employment))])));
}

function financePage() {
  const current = state.current;
  const balance = current.revenue - current.spending;
  const report = state.reports.at(-1);
  const alumni = game.alumniOutcomes(state);
  const values = [
    ['등록금 수입', current.tuition], ['외부 연구비', current.grants],
    ['사업·기부 수입', current.ventureRevenue ?? 0], ['사업 운영비', -(current.ventureCosts ?? 0)], ['인건비', -current.staff],
    ['시설 유지비', -current.facilities], ['단과대 운영 예산', -current.programs], ['이자 비용', -current.interest],
    ['시설 투자·부지 매입·신설 지출', -current.capital],
  ];
  return title('재정', game.unlimitedFunds ? '무제한 자금 · 지출은 기록되며 잔액 제한 없이 사용할 수 있습니다.' : '대학 금고의 운영수지와 대출을 관리합니다.',
    game.unlimitedFunds ? '' :
    '<div>' + btn('대출', 'loan') + ' ' + btn('상환', 'repay', '', 'secondary', state.debt === 0) + '</div>') +
    cards([['보유 현금', cashText(state.cash)], ['현재 운영수지', money(balance)], ['대출 잔액', money(state.debt)]]) +
    (state.cash < 0 ? '<p class="notice">부족액 ' + money(-state.cash) + ' · 단과대 운영 예산을 줄이거나 한도 내에서 대출을 신청하세요.</p>' : '') +
    '<div class="two-cards"><div>' + table(['현재 연도 항목', '#누적 금액'], values.map(([label, value]) => row([label, number(money(value))]))) +
    '</div><div class="card"><h2>등록금</h2>' +
    line('학생 1인당 월 등록금', integer.format(state.tuition) + '만 원 ' + btn('등록금 변경', 'tuition')) +
    (game.unlimitedFunds ? '' : '<hr class="panel-divider"><h2>대출 조건</h2>' + line('연 이자율', rate(DIFFICULTIES[state.difficulty].interest * 100)) +
    line('남은 대출 한도', money(SETTINGS.loanLimit - state.debt))) +
    (report ? '<hr class="panel-divider"><h2>' + report.year + '년차 결산</h2>' +
      line('운영수지', money(report.balance)) + line('시설 투자·부지 매입·신설 지출', money(report.accounts.capital)) +
      (report.withdrawals == null ? '' : line('자퇴 인원', people(report.withdrawals))) +
      line('대출 잔액', money(report.debt)) : '') +
    '</div></div><section class="venture-section"><h2>재정 사업과 기부금</h2>' +
    '<p class="notice">재학생이 늘면 인건비가 증가합니다. 사업 예산은 월 4천만 원을 넘기면 수익 증가폭이 줄어듭니다.</p>' +
    table(['사업과 필요 시설', '수입을 좌우하는 지표', '#월 운영비', '#다음 달 평균 예상 수입', '#월 적자 확률', '#최근 월 손익',
      '#올해 누적 수입', '#올해 누적 비용'],
      Object.entries(VENTURES).map(([id, venture]) => {
        const forecast = game.ventureProjection(state, id);
        const ready = forecast.status === 'ready';
        const automatic = Boolean(venture.operatingCost);
        const facility = FACILITIES[venture.facility].name;
        const facilityStatus = ready ? (automatic ? '자동 운영' : '운영 가능') : forecast.status === 'building'
          ? '공사 중 · ' + calendar(forecast.completionDay) + ' 준공'
          : game.constructionRestriction(state, venture.facility) || '미건설';
        const budget = ready ? (automatic ? operatingCostRange(forecast) : money(forecast.cost) + btn('편집', 'venture', id)) :
          forecast.budget ? money(forecast.budget) + '<small>준공 후 재개</small>' : '—';
        const actual = current.ventures?.[id];
        const latest = state.ventureResults?.[id];
        const balance = latest ? latest.revenue - latest.cost : null;
        const lastResult = latest ? '<span class="' + (balance < 0 ? 'negative' : 'positive') + '">' + money(balance) +
          '</span><small>' + calendar(latest.day) + ' 정산' + (latest.downturn ? ' · 저조' : '') + '</small>' +
          (automatic ? '<small>운영비 ' + money(latest.cost) + '</small>' : '') : '—';
        return row(['<strong>' + venture.name + '</strong><small>' +
          facility + ' · ' + facilityStatus + '</small>' +
          (forecast.active ? '<small>운영 ' + forecast.months + '개월 · 준비 12개월</small>' : ''),
          venture.driver + (id === 'partnership' ? partnershipDetails() : ''), number(budget),
          number(ready ? money(forecast.revenue) : '—'), number(forecast.active ? rate(forecast.lossChance * 100) : '—'), number(lastResult),
          number(money(actual?.revenue ?? 0)), number(money(actual?.cost ?? 0))]);
      })) + '<p class="notice">' + (alumni.graduates ?
      '최근 졸업생 ' + people(alumni.graduates) + ' · 취업률 ' + rate(alumni.employment) +
      ' · 학업 성취도 ' + (alumni.achievement === null ? '—' : points(alumni.achievement)) :
      '동문회관이 완공된 뒤 졸업생이 나오면 취업률과 학업 성취도에 따라 기본 기부금이 들어옵니다.') + '</p></section>';
}

function admissionsPage() {
  const last = state.admissions.at(-1);
  const preference = game.studentPreference(state);
  const outlook = game.admissionOutlook(state, true);
  const modifier = (value) => (value > 0 ? '+' : '') + points(value);
  const { average, fillPercent } = ADMISSION_PREFERENCE;
  const preferences = state.colleges.map((college) => {
    const current = game.studentPreference(state, college);
    return row([COLLEGES[college.id].name, number(points(current.score)), number(modifier(current.admission)),
      number(perStudent(college.support) + btn('편집', 'support-budget', college.id))]);
  });
  return title('입시', '모집 정원은 단과대 탭에서 바꿀 수 있습니다.', btn('정원 편집', 'go-colleges')) +
    cards([['다음 모집 계획', people(outlook.planned)], ['다음 모집 수용 여력', people(outlook.available)],
      ['학생 행정 수용 인원', people(outlook.administration)]]) +
    (outlook.pressure > 0 ? '<p class="notice">수용 여력에 비해 모집 정원이 많아 교육 여건과 등록 확률이 낮아집니다.</p>' : '') +
    '<div class="two-cards preference-details"><div class="card"><h2>학생 선호도 ' +
    points(preference.score) + ' / 100</h2><p class="notice">현재 단과대 평균입니다. 선호도가 높으면 합격자의 등록 가능성이 올라갑니다.</p>' +
    line('기본 점수', points(preference.base)) + line('교육 여건', modifier(preference.quality)) +
    line('기숙사', modifier(preference.housing)) + line('학생 지원비', modifier(preference.support)) +
    line('등록금', modifier(preference.tuition)) +
    line('전년도 입시 결과', modifier(preference.admission)) +
    preference.facilities.map(({ type, points: value }) => line(FACILITIES[type].name, modifier(value))).join('') +
    line('건물 외관', modifier(preference.exterior)) +
    preference.exteriorCombos.map(({ style, count, points: value }) =>
      line(EXTERIORS[style].name + ' 콤보 · ' + count + '동', modifier(value))).join('') +
    (preference.difficulty < 0 ? line('상위 점수 보정', modifier(preference.difficulty)) : '') +
    '<div class="panel-actions">' + btn('편의시설 건설', 'build', '', 'primary') + '</div></div>' +
    '<div>' + table(['단과대', '#현재 선호도', '#전년도 입시', '#1인당 월 지원비'], preferences) +
    '<p class="notice">최근 모집 결과를 다음 모집에 반영합니다. 합격 평균 ' + average.baseline + '점에서 ' + average.step +
    '점 차이마다 선호도 ±1점(최대 ±' + average.cap + '점), 충원율 ' + fillPercent.baseline + '%에서 ' + fillPercent.step +
    '%p 차이마다 ±1점(최대 ±' + fillPercent.cap + '점)입니다. 모집하지 않은 단과대는 0점입니다.</p></div></div>' +
    (!last ? empty('첫 모집을 준비하고 있어요', '개교하는 해 3월 1일에 첫 입시 결과를 확인할 수 있습니다.') :
      '<div class="panel-heading"><h2>' + last.year + '년차 입시 결과</h2></div>' +
      table(['단과대', '#모집 정원', '#지원자', '#등록 인원', '#충원율', '#등록 확률', '#합격 평균', '#합격 최저'], last.rows.map((entry) =>
        row([COLLEGES[entry.id].name, number(people(entry.quota)), number(people(entry.applicants)), number(people(entry.enrolled)),
          number(entry.quota ? rate(entry.enrolled / entry.quota * 100) : '—'),
          number(entry.registrationChance === undefined ? '—' : rate(entry.registrationChance)),
          number(entry.avgScore === null ? '—' : decimal.format(entry.avgScore)),
          number(entry.minScore === null ? '—' : decimal.format(entry.minScore))]))));
}

function satisfactionSection() {
  const factors = [
    ['base', '기본'], ['teaching', '강의'], ['administration', '행정'],
    ['housing', '기숙사'], ['support', '지원비'], ['happiness', '프로그램'], ['amenities', '편의시설'],
  ];
  return '<section class="performance-section"><h2>재학생 만족도 ' +
    scoreLabel(game.studentSatisfaction(state).score) + '</h2><p class="notice">연평균이 ' +
    points(SATISFACTION.safeScore) + ' 미만이면 2월 말 진급 대상의 ' + rate(SATISFACTION.withdrawalRate * 100) +
    ', ' + points(SATISFACTION.highRiskScore) + ' 미만이면 ' + rate(SATISFACTION.highWithdrawalRate * 100) +
    '가 자퇴할 수 있습니다. 현재 점수는 시설이나 지원비 변경 즉시, 연평균은 월 정산 때 갱신됩니다.</p>' +
    table(['단과대', '#현재 만족도', '현재 점수 구성', '#올해 월평균', '#예상 자퇴', '#1인당 월 지원비'],
      state.colleges.map((college) => {
        const current = game.studentSatisfaction(state, college);
        const retention = game.studentRetention(college);
        const breakdown = current.score === null ? '—' :
          factors.map(([key, label]) => label + ' ' + points(current[key])).join(' · ');
        return row([COLLEGES[college.id].name, number(scoreLabel(current.score)), '<small>' + breakdown + '</small>',
          number(scoreLabel(retention.average)), number(retention.average === null ? '—' : people(retention.expectedWithdrawals)),
          number(perStudent(college.support) + btn('편집', 'support-budget', college.id))]);
      })) + '</section>';
}

function performancePage() {
  const library = game.libraryEffects(state);
  const achievement = game.studentAchievement(state);
  const last = state.researchTerms?.at(-1);
  const reports = state.reports.slice(-5).reverse();
  return title('성과 관리', '단과대별 연구 실적과 학생 성과를 비교하고 월 예산을 조정합니다.') +
    cards([['재학생 학업 성취도', achievement === null ? '—' : points(achievement)],
      ['도서관 논문 생산 보정', '+' + rate(library.research)],
      ['도서관 학업 보정', '+' + points(library.learning)]]) +
    satisfactionSection() +
    '<section class="performance-section"><h2>연구 성과</h2>' +
    (last ? '<p class="notice">최근 집계 · ' + last.year + '년차 ' + last.term + '학기</p>' :
      '<p class="notice">논문과 외부 연구비는 8월과 2월 말에 집계합니다.</p>') +
    table(['단과대', '#1인당 월 연구비', '#학기 누적 투자', '#예상 논문', '#최근 학기 논문', '#최근 학기 연구비', '#누적 논문'],
      state.colleges.map((college) => {
        const result = last?.rows.find((item) => item.id === college.id);
        return row([COLLEGES[college.id].name, number(perStudent(college.research) + btn('편집', 'budget', college.id)),
          number(money(college.term?.investment ?? 0)), number(game.researchForecast(state, college) + '건'),
          number(result ? result.publications + '건' : '—'), number(result ? money(result.grants) : '—'),
          number(integer.format(college.publications) + '건')]);
      })) + '</section><section class="performance-section"><h2>학생 성과</h2>' +
    table(['단과대', '#재학생', '#현재 학업 성취도', '#최근 졸업생', '#졸업생 학업 성취도', '#취업률'],
      state.colleges.map((college) => {
        const current = game.studentAchievement(state, college);
        return row([COLLEGES[college.id].name, number(people(game.enrollment(state, college))),
          number(current === null ? '—' : points(current)), number(people(college.graduated)),
          number(college.graduateAchievement == null ? '—' : points(college.graduateAchievement)),
          number(rate(college.employment) + employmentDetail(college))]);
      })) + '</section>' +
    (reports.length ? '<section class="performance-section"><h2>연도별 실적</h2>' +
      table(['운영 연도', '#외부 연구비', '#졸업생', '#졸업생 학업 성취도', '#졸업생 취업률', '#자퇴 인원'],
        reports.map((report) => row([report.year + '년차', number(money(report.accounts.grants)),
          number(people(report.graduates)), number(report.achievement == null ? '—' : points(report.achievement)),
          number(report.graduates ? rate(report.scores.employment) : '—'),
          number(report.withdrawals == null ? '—' : people(report.withdrawals))]))) + '</section>' : '');
}

function worldRankingsPage(last, unlockedYear) {
  const entries = game.worldRankingRows(state);
  const player = entries.find(entry => entry.id === 'player');
  const movement = change => change === null ? '첫 평가' : change === 0 ? '유지' :
    (change > 0 ? '▲ ' : '▼ ') + Math.abs(change);
  return title('세계 대학평가', last.year + '년차 · 국내외 ' + entries.length +
    '개 대학을 매년 2월에 평가합니다.', btn('국내 평가', 'rank-domestic')) +
    cards([['세계 순위', player.rank + '위'], ['전년 대비', movement(player.change)],
      ['세계 평가 점수', points(player.score)]]) +
    '<div class="panel-heading"><h2>우리 대학 점수</h2><p>국내 종합 ' + points(player.domesticScore) +
    ' × ' + rate(SETTINGS.worldScoreWeight * 100) + ' + 국제 평판 ' + points(player.reputation) +
    ' = ' + points(player.score) + '</p><p>국제 평판은 ' + unlockedYear + '년차에 ' +
    points(SETTINGS.worldBaseReputation) + '으로 시작합니다. 해금 후 국내 1·2·3위를 기록하면 다음 평가부터 각각 ' +
    SETTINGS.worldPodiumPoints.map(points).join('·') + '을 더합니다. 직전 ' + SETTINGS.worldHistoryYears +
    '년의 실적만 반영합니다.</p></div>' +
    '<div class="panel-heading"><h2>세계 순위표</h2><p>' + (match ? '경기 승패는 플레이어 순위로 결정합니다.' : '입시와 100년 목표는 국내 순위를 기준으로 합니다.') + '</p></div>' +
    table(['#순위', '대학', '#종합 점수', '#변동'], entries.map(entry =>
      row([number(entry.rank + '위'), html(entry.name) + '<small>' + html(entry.country) + '</small>',
        number(decimal.format(entry.score) + '점'), number(entry.change === null ? '—' : movement(entry.change))],
        entry.id === 'player')));
}

function rankingsPage() {
  const last = state.reports.at(-1);
  const { streak, unlockedYear } = game.worldRankingProgress(state);
  if (showWorldRankings && unlockedYear !== null) return worldRankingsPage(last, unlockedYear);
  const world = unlockedYear !== null
    ? line('세계 대학평가 · ' + unlockedYear + '년차 해금', btn('세계 순위 보기', 'rank-world', '', 'primary'))
    : line('세계 대학평가 · 국내 ' + SETTINGS.worldUnlockYears + '년 연속 1위 달성 시 해금',
      streak + ' / ' + SETTINGS.worldUnlockYears + '년');
  const projects = last?.investments ?? [];
  const newInvestments = projects.filter(p => p.start === last.year).map(p =>
    last.rankings.find(entry => entry.id === p.id)).filter(Boolean);
  const previous = state.reports.at(-2);
  const delta = previous && last ? previous.rank - last.rank : 0;
  const rankChange = !previous ? '첫 평가' : delta === 0 ? '전년과 동일' : Math.abs(delta) + '계단 ' + (delta > 0 ? '상승' : '하락');
  const topYears = state.reports.filter((report) => report.year > SETTINGS.campaignYears - SETTINGS.rankWindow &&
    report.year <= SETTINGS.campaignYears && report.rank <= SETTINGS.targetRank).length;
  return title('대학평가', '우리 대학을 포함한 국내 ' + game.universityCount(state) + '개 대학을 교육·연구·취업 성과로 평가합니다.',
    state.reviewPending ? btn(SETTINGS.campaignYears + '년차 성적표', 'review', '', 'primary') : '') +
    '<div class="world-access">' + world + '</div>' +
    '<p class="notice">연구 점수는 최근 최대 ' + SETTINGS.researchWindow + '년의 연평균 논문 수를 기준으로 합니다. ' +
    '기본 ' + points(SETTINGS.researchBase) + '에 1건당 ' + points(SETTINGS.researchPointsPerPaper) +
    '을 더합니다. 핵심 시설이 노후하면 교육 점수가 낮아집니다.</p>' +
    (match ? '<p class="notice">'+match.years+'년차 최종 종합점수로 승부합니다. 동점이면 순자금을 비교합니다.</p>' :
    '<p class="notice">' + SETTINGS.campaignYears + '년차 목표 · 종합 ' + SETTINGS.targetRank +
    '위 이내 · 교육·연구·취업 각 ' + SETTINGS.targetScore + '점 이상 · 마지막 ' + SETTINGS.profitYears +
    '년 연속 운영 흑자 · 91~100년차 중 ' + SETTINGS.topRankYears + '년 이상 상위 ' + SETTINGS.targetRank +
    '위 (' + topYears + ' / ' + SETTINGS.topRankYears + '년)</p>') +
    (!last ? '<div class="panel-heading"><h2>시작 순위 ' + game.currentRank(state) +
      '위</h2><p>운영 1년차 2월 결산에서 첫 평가 점수가 발표됩니다.</p></div>' :
      cards([['교육', last.scores.education + '점'], ['연구', last.scores.research + '점'],
        ['취업', last.graduates ? last.scores.employment + '점' : '졸업생 없음']]) +
      '<div class="panel-heading"><h2>' + last.year + '년차 종합 ' + last.rank + '위</h2><p>' + rankChange +
      (last.researchAverage == null ? '' : ' · 최근 최대 5년 평균 논문 ' + decimal.format(last.researchAverage) + '건') + '</p></div>') +
    newInvestments.map(entry => '<p class="notice">' + html(entry.name) +
      '의 장기 투자가 결실을 맺기 시작했습니다. 올해 종합 ' + entry.rank + '위입니다.</p>').join('') +
    table(['#순위', '대학', '#종합 점수'], game.rankingRows(state).map(entry => {
      const project = projects.find(p => p.id === entry.id);
      const detail = project ? '<small>투자 성공 · ' + html(project.start) + '년차 투자 전 ' +
        html(project.from) + '위 → 현재 ' + entry.rank + '위</small>' : '';
      return row([number(entry.rank + '위'), html(entry.name) + detail,
        number(entry.id === 'player' && !last ? '평가 전' : decimal.format(entry.score) + '점')], entry.id === 'player');
    }));
}

const pages = { colleges: collegesPage, finance: financePage, admissions: admissionsPage,
  performance: performancePage, rankings: rankingsPage };

function render() {
  document.body.classList.toggle('setup', !state && !placement);
  document.body.classList.toggle('siting', !state && !!placement);
  renderHeader();
  $('#campus').hidden = currentTab !== 'campus';
  management.hidden = currentTab === 'campus';
  if (currentTab === 'campus') renderCampus();
  else {
    syncCampusAnimation();
    updateMarkup(management, pages[currentTab]());
  }
}

function showDialog(titleText, contents, submit, confirm = '확인', cancel = '취소') {
  dialogSubmit = submit;
  const actions = (cancel ? '<button class="secondary" type="button" data-action="close-dialog">' + cancel + '</button>' : '') +
    (confirm ? '<button class="primary" type="submit">' + confirm + '</button>' : '');
  dialog.innerHTML = '<form class="dialog-body"><h2 id="dialog-title">' + titleText + '</h2>' + contents +
    '<p id="dialog-error" class="dialog-error" role="alert" hidden></p><div class="panel-actions">' + actions + '</div></form>';
  if (!dialog.open) dialog.showModal();
  syncCampusAnimation();
}

function tileName({ x, y }) {
  const column = x < 0 ? '서쪽 ' + (-x) + '열' : (x + 1) + '열';
  const row = y < 0 ? '북쪽 ' + (-y) + '행' : (y + 1) + '행';
  return column + ' ' + row;
}

function stopName(stop) {
  return '제' + (stop.campus ?? 1) + '캠퍼스 정류장 · ' + tileName(stop);
}

function shuttleRoutesDialog(preferredId = 0) {
  const routes = state.shuttleRoutes ?? [];
  const stops = state.buildings.filter((building) => building.type === 'shuttleStop');
  const byId = new Map(stops.map((stop) => [stop.id, stop]));
  const used = new Set(routes.flatMap(({ first, second }) => [first, second]));
  const choices = [1, 2].map((campus) => stops.filter((stop) =>
    (stop.campus ?? 1) === campus && !used.has(stop.id) && game.shuttleStopStatus(state, stop) === 'ready'));
  const list = routes.length ? '<ul class="panel-list">' + routes.map(({ first, second }) => {
    const endpoints = [byId.get(first), byId.get(second)];
    const ready = endpoints.every((stop) => game.shuttleStopStatus(state, stop) === 'ready');
    return '<li><span><strong>' + endpoints.map(stopName).join(' ↔ ') + '</strong><br>' +
      (ready ? '운행 가능' : '운행 중지 · 정류장 차도 연결 필요') + '</span>' +
      btn('노선 해제', 'remove-shuttle-route', first) + '</li>';
  }).join('') + '</ul>' : '';
  const intro = '<p>각 캠퍼스에서 완공된 정류장 하나를 고르세요. 두 정류장의 승차 위치가 차도에 연결돼 있어야 합니다.</p>';
  if (!game.campusUnlocked(state, 2) || choices.some((options) => !options.length)) {
    const detail = game.campusUnlocked(state, 2)
      ? '등록 가능한 정류장 · 제1캠퍼스 ' + choices[0].length + '곳 · 제2캠퍼스 ' + choices[1].length + '곳'
      : '본관 Lv.' + SECOND_CAMPUS_LEVEL + '에서 제2캠퍼스가 열립니다.';
    showDialog('셔틀 노선', intro + list + '<p class="notice">' + detail + '</p>',
      () => ({ ok: true }), '닫기', '');
    return;
  }
  const fields = choices.map((options, i) =>
    '<label>제' + (i + 1) + '캠퍼스 정류장<select name="' + (i === 0 ? 'first' : 'second') + '">' + options.map((stop) =>
      '<option value="' + stop.id + '"' + (stop.id === preferredId ? ' selected' : '') + '>' +
      tileName(stop) + '</option>').join('') + '</select></label>').join('');
  showDialog('셔틀 노선', intro + list + fields,
    (values) => game.addShuttleRoute(state, Number(values.get('first')), Number(values.get('second'))), '노선 만들기');
}

function newGameDialog() {
  if (!state) return;
  try {
    slotChoices = slotIds.map(readSlot);
  } catch {
    return toast('브라우저 저장 공간을 열 수 없습니다.');
  }
  const rows = slotChoices.map(({ id, game: saved, raw }) => {
    const current = activeSlot.id === id;
    const year = saved?.campaignYear ? '운영 ' + saved.campaignYear + '년차' : '개교 준비';
    const summary = saved ? '<p>' + year + ' ' + calendar(saved.day) + ' · ' +
      (DIFFICULTIES[saved.difficulty]?.name ?? '난이도 미정') + ' · ' + cashText(saved.cash) +
      '</p><p>' + saved.colleges.slice(0, 3).map(c => COLLEGES[c.id].name).join(' · ') +
      (saved.colleges.length > 3 ? ' 외 ' + (saved.colleges.length - 3) + '곳' : '') + '</p>' :
      (raw === null ? ' · 비어 있음' : ' · 읽을 수 없는 저장');
    return '<section class="save-slot"><strong>' + id + '번' + (current ? ' · 플레이 중' : '') + '</strong>' +
      summary + '<div class="panel-actions">' +
      (saved && !current ? btn('이어하기', 'load-slot', id, 'primary') : '') +
      btn(raw === null ? '새 게임 시작' : '새 게임으로 교체', 'start-slot', id, raw === null ? 'primary' : 'secondary') +
      '</div></section>';
  });
  showDialog('저장 게임', '<p>이 브라우저에 최대 3개까지 저장됩니다. 플레이 중인 칸에 자동 저장합니다.</p>' +
    rows.join(''), null, '', '닫기');
}

function chooseSlot(id, resume) {
  const slot = slotChoices?.find(s => s.id === Number(id));
  if (!slot || (resume && !slot.game)) return;
  const select = () => {
    setSpeed(0);
    hideNewsAlert();
    currentTab = 'campus';
    showWorldRankings = false;
    elapsed = 0;
    choosing.clear();
    resetCampusView(1);
    walkCache.clear();
    if (resume) {
      activeSlot = slot;
      state = slot.game;
      lastNews = state.news[0];
    } else {
      pendingSlot = slot;
      previousGame = state;
      state = null;
      music.pause();
    }
    slotChoices = null;
    return { ok: true };
  };
  if (!resume && slot.raw !== null) {
    return showDialog(slot.id + '번 게임 교체', '<p>새 본관 위치를 확정하면 ' + slot.id +
      '번에 저장된 대학이 사라집니다. 다른 칸은 그대로 유지됩니다.</p>', select, '새 대학 설정');
  }
  select();
  dialog.close();
  render();
  if (state?.migration) migrationDialog();
  else if (state) {
    save();
    if (state.reviewPending) reviewDialog();
  }
}

function input(label, id, value, max, min = 0) {
  const maximum = max === undefined ? '' : ' max="' + max + '"';
  return '<label>' + label + '<input type="number" name="' + id + '" value="' + value +
    '" min="' + min + '"' + maximum + ' step="1" required></label>';
}

function exteriorDialog(id, single = false) {
  const members = game.buildingGroup(state, Number(id));
  const [building, ...others] = single ? members.filter(b => b.id === Number(id)) : members;
  if (!game.canChangeExterior(state, building)) return;
  const { exterior: current, mixed } = game.buildingExteriorSummary([building, ...others]);
  const quotes = new Map();
  const options = Object.entries(EXTERIORS).map(([style, spec]) => {
    const active = style === current;
    const quote = single ? { members: [building], cost: game.exteriorChangeCost(building, style) }
      : game.groupExteriorQuote(state, building.id, style);
    quotes.set(style, quote);
    const changeCount = quote.members.filter(({ exterior }) => exterior !== style).length;
    const costLabel = changeCount ? (others.length ? changeCount + '동 변경 · ' : '') +
      (quote.cost ? money(quote.cost) : '무료') : '현재 외관';
    return '<label class="radio-option exterior-option">' +
      '<input type="radio" name="exterior" value="' + style + '"' + (active ? ' checked' : '') + '>' +
      '<span class="exterior-swatch" aria-hidden="true" style="--wall:' + spec.walls[0] + ';--roof:' + spec.roof[1] + '"></span>' +
      '<span><strong>' + spec.name + '</strong><small>' + spec.shape + '</small><small>' +
      costLabel + ' · 동당 선호도 ' +
      (spec.preference ? '+' : '') + points(spec.preference) + '</small></span></label>';
  }).join('');
  showDialog((single ? tileName(building) : FACILITIES[building.type].name) + (others.length ? ' · ' + (1 + others.length) + '동 전체' : '') + ' 외관 변경',
    (single ? '<p>선택한 한 동만 변경합니다.</p>' : mixed ? '<p>연결된 모든 동에 같은 외관을 적용합니다.</p>' : '') +
    '<p>외관은 즉시 바뀌며, 선호도는 다음 입시의 등록 확률에 반영됩니다. 같은 유료 외관을 적용한 건물은 두 번째 동부터 동당 +' +
    points(EXTERIOR_COMBO_POINTS) + ' 콤보를 받습니다.</p>' + options,
    (form) => single ? game.changeExterior(state, building.id, form.get('exterior')) : game.changeGroupExterior(state, building.id, quotes.get(form.get('exterior'))), '적용');
}

function upgradeDialog(id) {
  const building = state.buildings.find((item) => item.id === Number(id));
  const next = game.nextUpgrade(state, building);
  if (!next) return;
  const upgraded = { ...building, level: next.level };
  const hospital = building.type === 'hospital' ? game.hospitalFinances(state, next.level) : null;
  const description = FACILITIES[building.type].group === 'landscape'
    ? '공사 중에는 현재 모습을 유지하고, 완료되면 외형과 시설 효과가 바뀝니다.'
    : '공사 중에도 현재 시설 효과가 유지됩니다.';
  const connected = game.buildingGroup(state, building.id).length > 1;
  const target = FACILITIES[building.type].group === 'landscape' ? '이 구역만' : '이 동만';
  showDialog(FACILITIES[building.type].name + ' 업그레이드',
    (connected ? line('공사 대상', tileName(building) + ' · ' + target) : '') +
    '<p>' + description + '</p>' +
    line('시설 레벨', 'Lv.' + (building.level ?? 1) + ' → Lv.' + next.level) +
    line('공사 비용', money(next.cost)) + line('공사 기간', next.duration + '일') +
    (hospital ? line('완료 후 월 예상 진료 수입', money(hospital.revenue)) :
      line('완료 후 효과', facilityEffect(upgraded, state.day + next.duration))) +
    (building.type === 'main' ? line('완료 후 시설 레벨 한도', 'Lv.' + next.level) : '') +
    (building.type === 'main' && next.level === SECOND_CAMPUS_LEVEL ? line('제2캠퍼스', '공사 완료 시 개방') : '') +
    (hospital ? line('완료 후 월 운영비 범위', operatingCostRange(hospital)) :
      line('완료 후 월 유지비', money(game.upkeep(state, game.facilityBenefits(upgraded, state.day + next.duration).upkeep)))),
  () => game.startUpgrade(state, building.id), '업그레이드 시작');
}

function maintenanceDialog(id) {
  const building = state.buildings.find((item) => item.id === Number(id));
  const order = game.nextMaintenance(state, building);
  if (!order) return;
  showDialog(FACILITIES[building.type].name + ' 보수', '<p>시설은 보수하는 동안에도 운영됩니다. 준공일에 시설 상태가 100%로 회복됩니다.</p>' +
    line('현재 시설 상태', rate(game.facilityCondition(building, state.day))) +
    line('보수비', money(order.cost)) + line('보수 기간', order.duration + '일'),
  () => game.startMaintenance(state, building.id), '보수 시작');
}

function batchMaintenanceDialog(buildings, grouped = false) {
  const candidates = buildings.map(building => ({ building, condition: game.facilityCondition(building, state.day),
    order: game.nextMaintenance(state, building) })).filter(item => item.order)
    .sort((a, b) => a.condition - b.condition || a.building.id - b.building.id);
  if (!candidates.length) return;
  const rows = candidates.map(({ building, condition, order }) =>
    '<label class="repair-row"><input type="checkbox" name="repair" value="' + building.id + '" checked>' +
    '<span>' + FACILITIES[building.type].name + ' · ' + rate(condition) +
    '<small>제' + (building.campus ?? 1) + '캠퍼스 · ' + tileName(building) + '</small></span>' +
    '<span>' + money(order.cost) + '<small>' + order.duration + '일</small></span></label>').join('');
  let quote;
  showDialog(grouped ? '연결 시설 일괄 보수' : '일괄 보수',
    '<p>선택한 시설은 오늘 함께 보수를 시작합니다. 보수 중에도 운영하며 각 시설의 완료일에 상태가 100%로 회복됩니다.</p>' +
    '<div class="repair-tools"><label><input type="checkbox" name="all" checked> 전체 선택</label>' +
    '<button type="button" class="secondary" id="repair-worn">상태 80% 이하만</button></div>' +
    '<div class="repair-list">' + rows + '</div><div id="repair-total" aria-live="polite"></div>',
    () => game.startBatchMaintenance(state, quote), '일괄 보수 시작');
  const all = dialog.querySelector('[name="all"]');
  const boxes = [...dialog.querySelectorAll('[name="repair"]')];
  function update() {
    const ids = boxes.filter(box => box.checked).map(box => Number(box.value));
    all.checked = ids.length === boxes.length;
    all.indeterminate = !!ids.length && !all.checked;
    quote = game.batchMaintenanceQuote(state, ids);
    const cost = quote?.cost ?? 0;
    const date = quote && game.gameDate(quote.completeDay);
    $('#repair-total').innerHTML = line('선택 ' + ids.length + '곳 · 총 보수비', money(cost)) +
      line('보유 현금', cashText(state.cash)) +
      (quote ? line('마지막 완료 예정일', date.year + '년 ' + calendar(quote.completeDay)) : '') +
      (cost > game.availableCash(state) ? '<p class="budget-alert">보수비가 ' + money(cost - state.cash) + ' 부족합니다.</p>' : '');
    dialog.querySelector('[type="submit"]').disabled = !quote || cost > game.availableCash(state);
  }
  all.addEventListener('change', () => {
    for (const box of boxes) box.checked = all.checked;
    update();
  });
  $('#repair-worn').addEventListener('click', () => {
    boxes.forEach((box, i) => { box.checked = candidates[i].condition <= 80; });
    update();
  });
  dialog.querySelector('.repair-list').addEventListener('change', update);
  update();
}

function groupUpgradeDialog(id) {
  const quote = game.groupUpgradeQuote(state, id);
  if (!quote.duration) return;
  const building = state.buildings.find((item) => item.id === id);
  const rows = quote.entries.map((entry) => '<li><span>' + tileName(entry) + ' · Lv.' + entry.current + '</span><strong>' +
    (entry.reason ? '제외 · ' + entry.reason : 'Lv.' + entry.level + ' · ' + entry.duration + '일') + '</strong></li>').join('');
  showDialog(FACILITIES[building.type].name + ' 일괄 업그레이드',
    '<p>업그레이드 가능한 시설은 같은 날 착공하며, 공사 중에도 현재 시설 효과를 유지합니다.</p>' +
    '<ul class="panel-list">' + rows + '</ul>' + line('총 공사비', money(quote.cost)) +
    line('마지막 완료 예정일', calendar(state.day + quote.duration)),
    () => game.startGroupUpgrade(state, id, quote), '일괄 업그레이드 시작');
}

function employmentDetail(college) {
  const labels = { base: '기본', legacy: '이전 실적', program: '프로그램', study: '학업', facilities: '전용시설',
    partnership: '산학협력', reputation: '평판' };
  const parts = Object.entries(college.employmentParts ?? {});
  if (!parts.length) return '';
  return '<details><summary>산정 내역</summary><small>인원 반올림 전<br>' +
    parts.map(([k,v]) => labels[k] + ' ' + decimal.format(v) + '%p').join('<br>') + '</small></details>';
}

function budgetDialog(id) {
  const c = state.colleges.find(item => item.id === id);
  const spec = COLLEGES[id];
  const count = game.enrollment(state, c);
  const graduating = c.cohorts.filter(group => group.years === 3).reduce((n, group) => n + group.count, 0);
  const data = values => Object.fromEntries([...values].map(([key, value]) => [key, Number(value)]));
  showDialog(spec.name + ' · ' + trackOf(spec).name,
    '<p>재학생 ' + people(count) + ' · 학생 1인당 매월 만 원 단위로 입력하세요. 학생 수에 따라 지출이 달라집니다.</p>' +
    '<div class="budget-fields">' +
    input('모집 정원 (명)', 'quota', c.quota, Math.max(c.quota, game.quotaLimit(state, id))) +
    input('연구비', 'research', c.research) + input('학생 지원비', 'support', c.support) +
    input(spec.program, 'program', c.program) + '</div><div id="budget-preview" aria-live="polite"></div>',
    values => game.editCollege(state, id, data(values)), '변경 적용');
  const form = dialog.querySelector('form');
  function preview() {
    const draft = { ...c, ...data(new FormData(form)) };
    const output = $('#budget-preview');
    if (!form.checkValidity()) {
      output.textContent = '정원 상한과 0 이상의 정수 입력을 확인하세요.';
      return;
    }
    const fx = game.investmentEffects(state, draft);
    const nextCount = count - graduating + draft.quota;
    const total = game.collegeCost(draft, nextCount);
    const current = game.collegeCost(c, count);
    const shortage = game.monthlyCosts(state).total - current + fx.cost - game.availableCash(state);
    output.innerHTML = line('현재 월 지출 → 변경 후', money(current) + ' → ' + money(fx.cost)) +
      line('연간 환산', money(fx.cost * 12)) +
      line('전원 등록 시 월 지출 · ' + people(nextCount), money(total)) +
      (shortage > 0 ? '<p class="budget-alert">대학 월 지출 기준 보유액 부족 ' + money(shortage) + '</p>' : '') +
      '<hr class="panel-divider"><p>현재 여건을 유지할 때의 예상 효과</p>' +
      line('지원·프로그램 만족도', '+' + points(fx.support + fx.happiness)) +
      line('프로그램 취업 기여', '+' + decimal.format(fx.jobs.program) + '%p') +
      line('월 학업 성취도', points(fx.study)) +
      line('학기 예상 논문', game.researchForecast(state, draft) + '건') +
      '<p>취업과 학업은 재학 기간 평균을 사용합니다. 논문은 매월 정산한 실적을 8월과 2월 말에 집계합니다.</p>';
  }
  form.addEventListener('input', preview);
  preview();
}

function partnershipDetails() {
  const activity = game.partnershipActivity(state);
  return '<small>활성도 ' + rate(activity * 100) + ' · 연구 및 기업 연계 프로그램 +' +
    rate(activity * 15) + ' · 취업 상승 여력의 ' + rate(activity * 15) + '</small>';
}

function ventureDialog(id) {
  const venture = VENTURES[id];
  const forecast = game.ventureProjection(state, id);
  if (forecast.status !== 'ready') return;
  showDialog(venture.name, '<p>' + venture.driver + '에 따라 수입이 달라집니다. 사업을 지속하면 최대 12개월에 걸쳐 수익이 늘어납니다. 예산 편성 시 매월 ' +
    rate(venture.downturnChance * 100) + ' 확률로 사업 실적이 저조해 운영비를 회수하지 못합니다.</p>' +
    input('월 운영 예산 (백만 원)', 'budget', forecast.budget),
  (values) => game.editVenture(state, id, Number(values.get('budget'))), '예산 적용');
}

function tuitionDialog() {
  showDialog('등록금 변경', '<p>새 금액은 다음 월 정산부터 적용됩니다. 등록금이 낮을수록 학생 선호도가 높아져 다음 입시에서 합격자의 등록 가능성이 올라갑니다.</p>' +
    input('학생 1인당 월 등록금 (만 원)', 'tuition', state.tuition),
  (values) => game.editTuition(state, Number.parseFloat(values.get('tuition'))), '변경 적용');
}

function loanDialog(repay) {
  const maximum = Math.floor(repay ? Math.min(state.debt, state.cash) : SETTINGS.loanLimit - state.debt);
  if (maximum < 1) {
    toast(repay ? '상환할 현금이 부족합니다.' : '대출 한도를 모두 사용했습니다.');
    return;
  }
  showDialog(repay ? '대출 상환' : '운영 자금 대출', '<p>' + (repay ? '상환 가능 ' : '대출 가능 ') + money(maximum) + '</p>' +
    input('금액 (백만 원)', 'amount', Math.min(maximum, 100), maximum, 1),
  (values) => game.changeLoan(state, Number(values.get('amount')) * (repay ? -1 : 1)), repay ? '상환' : '대출 받기');
}

function launchDialog() {
  const remaining = Object.entries(COLLEGES).filter(([id]) => !state.colleges.some((college) => college.id === id));
  if (!remaining.length) {
    toast('모든 단과대를 운영 중입니다.');
    return;
  }
  showDialog('단과대 신설', '<p>신설비 ' + money(SETTINGS.launchCost) + ' · 공용 강의 공간 50석 추가 필요</p>' +
    remaining.map(([key, college], i) =>
      '<label class="radio-option"><input type="radio" name="college" value="' + key + '"' + (i === 0 ? ' checked' : '') +
      '> ' + college.name + '</label>').join(''),
  (values) => game.openCollege(state, values.get('college')), '신설');
}

function reviewDialog() {
  const result = game.campaignAssessment(state.reports);
  if (!state.reviewPending || !result) return;
  const { report } = result;
  const status = (passed) => passed ? '달성' : '미달성';
  if (dialog.open) dialog.close();
  setSpeed(0);
  showDialog(DIFFICULTIES[state.difficulty].name + ' · ' + SETTINGS.campaignYears + '년차 성적표',
    '<p>' + (result.passed ? '100년 도전의 목표를 모두 달성했습니다.' : '100년 도전을 마쳤습니다.') + '</p>' +
    line('종합 ' + SETTINGS.targetRank + '위 이내', report.rank + '위 · ' + status(result.rankPassed)) +
    line('마지막 ' + SETTINGS.rankWindow + '년 중 ' + SETTINGS.topRankYears + '년 이상 상위권',
      result.topYears + '년 · ' + status(result.sustainedRankPassed)) +
    line('영역별 ' + SETTINGS.targetScore + '점 이상', status(result.scoresPassed)) +
    line('교육 · 연구 · 취업', [report.scores.education, report.scores.research, report.scores.employment].map(points).join(' / ')) +
    line('마지막 ' + SETTINGS.profitYears + '년 연속 흑자', status(result.profitPassed)) +
    line('연도별 운영수지', result.balances.map(money).join(' / ')),
  () => {
    game.continueCampaign(state);
    game.advanceDays(state, 1);
    return { ok: true };
  }, (state.campaignYear + (state.campaignYear === SETTINGS.campaignYears ? 1 : 0)) + '년차 운영 계속', '닫기');
}

function chooseCell(point, checkBuilding = false, event = null) {
  if (!state && !placement) return;
  if (expansion) {
    handleAction('toggle-parcel', parcelAt(point));
    return;
  }
  if (pavingEdit) {
    if (!pavingEdit.start || pavingEdit.end) {
      pavingEdit.start = point;
      pavingEdit.end = null;
    } else {
      pavingEdit.end = point;
    }
    hover = null;
  } else if (placement?.sites) {
    const existing = plannedSiteAt(point);
    if (existing) {
      placement.sites = placement.sites.filter(site => site !== existing);
    } else {
      const result = assessSite(point);
      if (!result.ok) return toast(result.message);
      placement.sites.push({ ...point, type: placement.type, rotation: placement.rotation });
    }
    hover = null;
  } else if (placement) {
    placement.point = point;
    hover = null;
  } else {
    const building = checkBuilding
      ? map.structureAt({ day: state.day, buildings: game.campusBuildings(state, activeCampus) }, event.clientX, event.clientY)
      : game.buildingAt(state, point.x, point.y, activeCampus);
    selected = building?.id ?? null;
    buildMenu = false;
  }
  renderCampus();
}

function resetCampusView(campus) {
  activeCampus = campus;
  selected = null;
  placement = null;
  pavingEdit = null;
  expansion = null;
  buildMenu = false;
  hover = null;
  keyboardCell = { x: 0, y: 0 };
  zoom = 1;
  pan = { x: 0, y: 0 };
  map?.controls?.reset();
}

function handleAction(action, id) {
  if (league?.active && ['new-game', 'load-slot', 'start-slot'].includes(action)) return;
  if (visitor && action !== 'switch-campus') return;
  if (league?.placing && action === 'cancel-build') return league.back();
  switch (action) {
    case 'difficulty':
      if (!state || state.migration) difficulty = id;
      if (state?.migration) return migrationDialog();
      if (!state && !placement) return updateChoices();
      break;
    case 'choose':
      if (choosing.has(id)) choosing.delete(id);
      else if (choosing.size < 3) choosing.add(id);
      return updateChoices();
    case 'place-main':
      if (state || choosing.size !== 3) return;
      placement = { type: 'main', point: null, rotation: 0 };
      render();
      window.scrollTo(0, 0);
      canvas.focus({ preventScroll: true });
      return;
    case 'begin':
      if (state || choosing.size !== 3 || !placement?.point || !assessSite(placement.point).ok) return;
      if (league?.placing) return league.back({ ...placement.point, rotation: placement.rotation });
      if (pendingSlot) {
        try {
          if (localStorage.getItem(slotKey(pendingSlot.id)) !== pendingSlot.raw)
            return toast('저장 내용이 바뀌었습니다. 기존 대학으로 돌아가 저장 칸을 다시 선택해 주세요.');
        } catch {
          return toast('브라우저 저장 공간을 열 수 없습니다.');
        }
        activeSlot = pendingSlot;
      }
      pendingSlot = null;
      state = game.createGame([...choosing], undefined, { ...placement.point, rotation: placement.rotation }, difficulty);
      sound.play('admission');
      elapsed = 0;
      resetCampusView(1);
      selected = game.mainBuilding(state).id;
      previousGame = null;
      choosing.clear();
      save();
      break;
    case 'inbox': openInbox(); return;
    case 'new-game': newGameDialog(); return;
    case 'load-slot': return chooseSlot(id, true);
    case 'start-slot': return chooseSlot(id, false);
    case 'restore-game':
      if (!previousGame) return;
      state = previousGame;
      pendingSlot = null;
      lastNews = state.news[0];
      elapsed = 0;
      resetCampusView(1);
      previousGame = null;
      choosing.clear();
      save();
      if (state.reviewPending) reviewDialog();
      break;
    case 'build':
      if (!state) return;
      currentTab = 'campus';
      expansion = null;
      pavingEdit = null;
      buildMenu = true;
      placement = null;
      selected = null;
      break;
    case 'paving':
    case 'paving-tool': {
      if (!state) return;
      const [layer, mode] = (id || 'walk').split('-');
      if (!Object.hasOwn(PAVING, layer)) return;
      currentTab = 'campus';
      pavingEdit = { layer, remove: mode === 'remove', start: null, end: null };
      expansion = placement = selected = hover = null;
      buildMenu = false;
      break;
    }
    case 'confirm-paving': {
      const selection = pavingEdit && pavingSelection();
      if (!selection?.ok || !selection.changes.size) return;
      const { layer, remove } = pavingEdit;
      const result = game.editPaving(state, selection.cells, layer, remove, activeCampus);
      if (!result.ok) { toast(result.message); return; }
      pavingEdit.start = pavingEdit.end = hover = null;
      save();
      const tool = PAVING[layer];
      toast(tool.name + (remove ? ' 철거 완료' : tool.decoration ? ' 설치 완료' : ' 포장 완료'));
      sound.play('build');
      break;
    }
    case 'close-paving':
      pavingEdit = hover = null;
      break;
    case 'cancel-build':
      buildMenu = false;
      placement = null;
      hover = null;
      if (!state) {
        render();
        $('[data-action="place-main"]').focus();
        return;
      }
      break;
    case 'facility':
      placement = { type: id, point: null, rotation: 0 };
      break;
    case 'toggle-batch': {
      if (!state || !placement) return;
      if (placement.sites) {
        const last = placement.sites.at(-1);
        placement.point = last ? { x: last.x, y: last.y } : null;
        if (last) placement.rotation = last.rotation;
        delete placement.sites;
      } else {
        const keep = placement.point && assessSite(placement.point).ok;
        placement.sites = keep ? [{ ...placement.point, type: placement.type, rotation: placement.rotation }] : [];
        placement.point = null;
      }
      hover = null;
      break;
    }
    case 'undo-site':
      placement?.sites?.pop();
      hover = null;
      break;
    case 'rotate-building':
      if (!placement) return;
      placement.rotation = (placement.rotation + 1) % 4;
      renderCampus();
      return;
    case 'demolish': {
      const target = state.buildings.find(item => item.id === Number(id));
      if (!target || target.type === 'main') return;
      const name = FACILITIES[target.type].name;
      const route = state.shuttleRoutes?.some(item => [item.first, item.second].includes(target.id));
      showDialog(name + ' 철거', '<p>' + tileName(target) + '의 ' + name + (FACILITIES[target.type].group === 'landscape' ? ' 한 구역' : ' 한 동') + '을 철거할까요?</p>' +
        '<p>부지는 즉시 비워지고 시설 효과와 진행 중인 공사가 사라집니다. 철거는 무료이며 공사비는 환불되지 않습니다.</p>' +
        (route ? '<p>연결된 셔틀 노선도 삭제됩니다.</p>' : ''), () => {
          const result = game.demolishBuilding(state, target.id);
          if (result.ok) {
            selected = null;
            toast(name + ' 철거 완료');
          }
          return result;
        }, '철거 확정');
      return;
    }
    case 'confirm-build': {
      if (!placement?.point && !placement?.sites?.length) return;
      const sites = placement.sites ?? [{ ...placement.point, rotation: placement.rotation }];
      const result = game.startBatchConstruction(state, placement.type, sites, activeCampus);
      if (!result.ok) { toast(result.message); return; }
      const last = result.buildings.at(-1);
      selected = last.id;
      placement = null;
      hover = null;
      buildMenu = false;
      save();
      toast(FACILITIES[last.type].name + (sites.length > 1 ? ' ' + sites.length + '개 일괄 착공' : ' 착공'));
      sound.play('build');
      break;
    }
    case 'switch-campus': {
      const campus = Number(id);
      if (!state || campus === activeCampus || !game.campusUnlocked(state, campus)) return;
      resetCampusView(campus);
      break;
    }
    case 'select-building': {
      const building = state.buildings.find((item) => item.id === Number(id));
      if (!building) return;
      const campus = building.campus ?? 1;
      if (campus !== activeCampus) resetCampusView(campus);
      selected = building.id;
      buildMenu = false;
      break;
    }
    case 'clear-selection': selected = null; break;
    case 'go-colleges': currentTab = 'colleges'; break;
    case 'go-admissions': currentTab = 'admissions'; break;
    case 'shuttle-routes': shuttleRoutesDialog(Number(id)); return;
    case 'remove-shuttle-route': {
      const result = game.removeShuttleRoute(state, Number(id));
      if (!result.ok) { toast(result.message); return; }
      save();
      render();
      shuttleRoutesDialog();
      return;
    }
    case 'expand':
      expansion = new Set();
      pavingEdit = null;
      buildMenu = false;
      placement = null;
      hover = null;
      selected = null;
      zoom = 1;
      pan = { x: 0, y: 0 };
      map?.controls?.reset();
      break;
    case 'toggle-parcel':
      if (!expansion || !game.availableParcels(state, activeCampus).some((parcel) => parcelKey(parcel) === id)) return;
      if (expansion.has(id)) expansion.delete(id);
      else expansion.add(id);
      break;
    case 'purchase-land': {
      if (!expansion) return;
      const selection = game.availableParcels(state, activeCampus).filter((parcel) => expansion.has(parcelKey(parcel)));
      const result = game.expandCampus(state, selection, activeCampus);
      if (!result.ok) { toast(result.message); return; }
      expansion = null;
      zoom = 1;
      pan = { x: 0, y: 0 };
      map?.controls?.reset();
      save();
      break;
    }
    case 'cancel-expansion': expansion = null; break;
    case 'upgrade': upgradeDialog(id); return;
    case 'upgrade-group': groupUpgradeDialog(Number(id)); return;
    case 'maintain': maintenanceDialog(id); return;
    case 'maintain-all': batchMaintenanceDialog(state.buildings); return;
    case 'maintain-group': batchMaintenanceDialog(game.buildingGroup(state, Number(id)), true); return;
    case 'exterior-single': exteriorDialog(id, true); return;
    case 'exterior': exteriorDialog(id); return;
    case 'budget': budgetDialog(id); return;
    case 'support-budget': budgetDialog(id); return;
    case 'venture': ventureDialog(id); return;
    case 'tuition': tuitionDialog(); return;
    case 'loan': loanDialog(false); return;
    case 'repay': loanDialog(true); return;
    case 'launch': launchDialog(); return;
    case 'rank-world': showWorldRankings = true; break;
    case 'rank-domestic': showWorldRankings = false; break;
    case 'review': reviewDialog(); return;
    case 'close-dialog': dialog.close(); return;
    default: return;
  }
  render();
}

document.addEventListener('click', (event) => {
  const button = event.target.closest('button');
  if (!button || button.disabled) return;
  const { tab, speed: rate, action, id } = button.dataset;
  if (tab || rate !== undefined || action === 'inbox' || button.id === 'build-button') sound.play('tap');
  if (tab) {
    currentTab = tab;
    showWorldRankings = false;
    render();
  } else if (rate !== undefined) setSpeed(Number(rate));
  else if (action) handleAction(action, id);
});

// Run after the click handler so starting or restoring a campus also starts music.
document.addEventListener('click', syncMusic);
document.addEventListener('visibilitychange', syncCampusAnimation);
reducedMotion.addEventListener('change', () => {
  if (currentTab === 'campus') drawMap();
  else syncCampusAnimation();
});
dialog.addEventListener('cancel', event => { if (state?.migration) event.preventDefault(); });
dialog.addEventListener('close', syncCampusAnimation);
lightingButton.addEventListener('click', () => {
  lightingEnabled = !lightingEnabled;
  try {
    localStorage.setItem(lightingKey, lightingEnabled ? 'on' : 'off');
  } catch {
    // Lighting still works for this session when browser storage is unavailable.
  }
  drawMap();
});
dialog.addEventListener('submit', (event) => {
  event.preventDefault();
  if (!dialogSubmit) return;
  const result = dialogSubmit(new FormData(event.target));
  if (!result.ok) {
    const error = $('#dialog-error');
    error.hidden = false;
    error.textContent = result.message;
    return;
  }
  dialog.close();
  if (state?.news[0] === lastNews) sound.play('confirm');
  save();
  render();
  if (state?.reviewPending) reviewDialog();
});

$('#build-button').addEventListener('click', () => handleAction('build'));
function changeZoom(value, anchor = { x: 0, y: 0 }) {
  if (map?.controls) return map.controls.zoom(value / zoom);
  const next = Math.max(.55, Math.min(2.8, value));
  pan = zoomPan(pan, anchor, next / zoom);
  zoom = next;
  drawMap();
}
$('#zoom-out').addEventListener('click', () => changeZoom(zoom / 1.2));
$('#zoom-reset').addEventListener('click', () => { map?.controls?.reset(); zoom = 1; pan = { x: 0, y: 0 }; drawMap(); });
$('#zoom-in').addEventListener('click', () => changeZoom(zoom * 1.2));
mapFrame.addEventListener('wheel', (event) => {
  event.preventDefault();
  if (!event.deltaY) return;
  const rect = canvas.getBoundingClientRect();
  const delta = event.deltaY * (event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? rect.height : 1);
  const step = Math.exp(-Math.max(-100, Math.min(100, delta)) * .00076);
  if (map?.controls) return map.controls.zoom(step, event.clientX, event.clientY);
  changeZoom(zoom * step, {
    x: event.clientX - rect.left - rect.width / 2,
    y: event.clientY - rect.top - rect.height / 2,
  });
}, { passive: false });
// Claim strokes starting on purchasable land before the camera begins panning.
// Capture on the frame so release doesn't also click the canvas or a marker.
mapFrame.addEventListener('pointerdown', event => {
  if (!map || !expansion || event.button !== 0 || event.shiftKey || !event.isPrimary || parcelDrag) return;
  const marker = event.target.closest('.parcel-marker');
  if (!marker && event.target !== canvas) return;
  const available = new Set(mapScene.options.parcels.map(parcelKey));
  const key = marker?.dataset.id ?? parcelAt(map.cell(event.clientX, event.clientY));
  if (!available.has(key)) return;
  event.preventDefault();
  event.stopPropagation();
  mapFrame.setPointerCapture(event.pointerId);
  const add = !expansion.has(key);
  parcelDrag = { id: event.pointerId, x: event.clientX, y: event.clientY, add, available,
    selection: expansion, before: new Set(expansion), moved: false };
  if (add) expansion.add(key);
  else expansion.delete(key);
  renderCampus();
}, true);

function extendParcelDrag(event) {
  const stroke = parcelDrag;
  if (stroke?.id !== event.pointerId || stroke.selection !== expansion) return;
  const dx = event.clientX - stroke.x, dy = event.clientY - stroke.y;
  const distance = Math.hypot(dx, dy);
  if (!stroke.moved && distance < 5) return;
  stroke.moved = true;
  const count = expansion.size;
  // Sample between events so fast strokes don't skip small plots at low zoom.
  const steps = Math.ceil(distance / 4);
  for (let i = 1; i <= steps; i++) {
    const key = parcelAt(map.cell(stroke.x + dx * i / steps, stroke.y + dy * i / steps));
    if (!stroke.available.has(key)) continue;
    if (stroke.add) expansion.add(key);
    else expansion.delete(key);
  }
  stroke.x = event.clientX;
  stroke.y = event.clientY;
  if (count !== expansion.size) renderCampus();
}
mapFrame.addEventListener('pointermove', extendParcelDrag);
mapFrame.addEventListener('pointerup', event => {
  if (parcelDrag?.id !== event.pointerId) return;
  extendParcelDrag(event);
  parcelDrag = null;
});
function cancelParcelDrag(event) {
  if (parcelDrag?.id !== event.pointerId) return;
  const { selection, before } = parcelDrag;
  parcelDrag = null;
  if (selection === expansion) {
    expansion = before;
    renderCampus();
  }
}
mapFrame.addEventListener('pointercancel', cancelParcelDrag);
mapFrame.addEventListener('lostpointercapture', cancelParcelDrag);

mapFrame.addEventListener('pointerdown', (event) => {
  if (map?.controls || event.button !== 1) return;
  event.preventDefault();
  drag = { id: event.pointerId, x: event.clientX, y: event.clientY };
  mapFrame.setPointerCapture(event.pointerId);
  canvas.classList.add('is-panning');
});
mapFrame.addEventListener('pointermove', (event) => {
  if (drag?.id === event.pointerId) {
    pan = { x: pan.x + event.clientX - drag.x, y: pan.y + event.clientY - drag.y };
    drag.x = event.clientX;
    drag.y = event.clientY;
    drawMap();
  }
});
canvas.addEventListener('pointermove', (event) => {
  if (!map || map.controls?.moving || event.pointerType === 'touch' || drag || (!placement && !pavingEdit)) return;
  const cell = map.cell(event.clientX, event.clientY);
  if (hover?.x === cell.x && hover?.y === cell.y) return;
  hover = cell;
  drawMap();
});
function endPan(event) {
  if (drag?.id !== event.pointerId) return;
  drag = null;
  canvas.classList.remove('is-panning');
  if (mapFrame.hasPointerCapture(event.pointerId)) mapFrame.releasePointerCapture(event.pointerId);
}
mapFrame.addEventListener('pointerup', (event) => { if (event.button === 1) endPan(event); });
mapFrame.addEventListener('pointercancel', endPan);
mapFrame.addEventListener('lostpointercapture', endPan);
mapFrame.addEventListener('auxclick', (event) => { if (event.button === 1) event.preventDefault(); });
canvas.addEventListener('pointerleave', () => {
  if (!hover) return;
  hover = null;
  drawMap();
});
canvas.addEventListener('click', (event) => {
  if (map && event.button === 0) chooseCell(map.cell(event.clientX, event.clientY), true, event);
});
canvas.addEventListener('focus', drawMap);
canvas.addEventListener('blur', drawMap);
document.addEventListener('keydown', event => {
  if (!placement || currentTab !== 'campus' || dialog.open || event.repeat ||
    event.ctrlKey || event.metaKey || event.altKey || event.code !== 'KeyR' ||
    event.target.matches('input, textarea, select, [contenteditable]')) return;
  event.preventDefault();
  handleAction('rotate-building');
});

canvas.addEventListener('keydown', (event) => {
  const shifts = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };
  if (event.key === 'Enter') {
    event.preventDefault();
    chooseCell(keyboardCell);
  } else if (shifts[event.key]) {
    event.preventDefault();
    const [dx, dy] = shifts[event.key];
    const grid = game.campusGrid(state, expansion ? game.availableParcels(state, activeCampus) : [], activeCampus);
    const { left = 0, top = 0 } = grid;
    keyboardCell = {
      x: Math.max(left, Math.min(left + grid.width - 1, keyboardCell.x + dx)),
      y: Math.max(top, Math.min(top + grid.height - 1, keyboardCell.y + dy)),
    };
    if (placement || pavingEdit) hover = keyboardCell;
    drawMap();
  }
});

function pendingGameTime(now) {
  if (league?.active) return 0;
  if (!state || !speed || state.reviewPending || dialog.open || document.hidden) return 0;
  return Math.max(0, Math.min(400, now - lastGameTick)) * speed;
}

function advanceGameClock(now) {
  elapsed += pendingGameTime(now);
  lastGameTick = now;
  const days = Math.floor(elapsed / gameDayMs);
  if (!days) return;
  elapsed %= gameDayMs;
  game.advanceDays(state, days);
  save(true);
  render();
  if (state.reviewPending) reviewDialog();
}

new ResizeObserver(drawMap).observe(canvas);
setInterval(() => advanceGameClock(performance.now()), 80);

league = multiplayer({
  toast,
  pause() { setSpeed(0); },
  begin(room) {
    state = previousGame = null;
    currentTab = 'campus';
    difficulty = room.difficulty;
    choosing = new Set(room.colleges);
    resetCampusView(1);
    handleAction('place-main');
  },
  cancel() {
    state = load();
    choosing.clear();
    resetCampusView(1);
    currentTab = 'campus';
    render();
  },
  update(data, guest) {
    if (!match || visitor?.id !== guest?.id || (data.done && !match.done)) {
      dialog.close();
      currentTab = 'campus';
      resetCampusView(1);
      walkCache.clear();
    }
    match = data;
    visitor = guest;
    const oldNews = state?.news[0];
    state = guest ? { ...data.state, ...data.visit } : data.state;
    if (oldNews && oldNews.day === state.news[0]?.day && oldNews.title === state.news[0].title) lastNews = state.news[0];
    speed = data.done ? 0 : data.speed;
    document.body.classList.add('online');
    document.body.classList.toggle('visiting',!!guest);
    document.body.classList.toggle('finished',!!data.done);
    render();
    syncMusic();
  },
});

render();
if (state?.migration) migrationDialog();
else if (state) {
  save();
  if (state.reviewPending) reviewDialog();
}
