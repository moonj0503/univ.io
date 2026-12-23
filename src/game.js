import { ADMISSION_PREFERENCE, DIFFICULTIES, TRACKS, AMENITIES, buildingSpec, CAMPUS_EXPANSION, COLLEGES, DEFAULT_EXTERIOR, EXTERIOR_COMBO_POINTS, EXTERIORS, FACILITIES, FACILITY_AGE, GRID, LIBRARY_EFFECT, PAVING, RIVALS, WORLD_RIVALS, SATISFACTION, SECOND_CAMPUS_LEVEL, SETTINGS, transportEntrance, TUITION, UNIVERSITY_COUNT, UPGRADE_LEVELS, VENTURES } from './catalog.js';

const DAY_MS = 86400000;
const firstDay = Date.UTC(SETTINGS.startYear, 2, 1);
const options = ['research', 'support', 'program'];
const limit = (number, min, max) => Math.max(min, Math.min(max, number));
// Only the local sandbox server enables this flag. Never serialize Infinity.
export const unlimitedFunds = import.meta.unlimitedFunds === true;
export const availableCash = state => unlimitedFunds ? Infinity : state.cash;

function recordCapital(state, cost) {
  if (!unlimitedFunds) state.cash = round(state.cash - cost);
  state.current.capital = round(state.current.capital + cost);
}

const round = (number) => Math.round(number * 100) / 100;
const sum = (values) => values.reduce((total, value) => total + value, 0);
const success = { ok: true };
const failure = (message) => ({ ok: false, message });
const validAmount = (amount) => Number.isSafeInteger(amount) && amount >= 0;

const newLedger = () => ({
  revenue: 0, tuition: 0, grants: 0, staff: 0, facilities: 0,
  programs: 0, interest: 0, capital: 0, spending: 0,
  ventureRevenue: 0, ventureCosts: 0, ventures: {},
});

function newCollege(id) {
  return { id, quota: 50, research: 0, support: 0, program: 0, cohorts: [],
    publications: 0, annualPublications: 0, grants: 0, graduated: 0, hired: 0, employment: null };
}

const validRotation = rotation => [0, 1, 2, 3].includes(rotation);

export function assessMainPlacement(x, y, rotation = 0) {
  if (!validRotation(rotation)) return failure('건물 방향을 확인해 주세요.');
  return fitsGrid(FACILITIES.main, GRID, x, y) ? success : failure('본관 전체가 캠퍼스 부지 안에 들어와야 합니다.');
}

const rules = state => DIFFICULTIES[state?.difficulty ?? 'hard'];

export function createGame(ids, seed = Date.now(), mainPosition, difficulty = 'hard') {
  if (!Object.hasOwn(DIFFICULTIES, difficulty)) throw new Error('난이도를 선택해 주세요.');
  if (ids.length !== 3 || new Set(ids).size !== 3 || ids.some((id) => !Object.hasOwn(COLLEGES, id))) {
    throw new Error('개교할 단과대 3곳을 골라 주세요.');
  }
  if (mainPosition !== undefined) {
    const result = assessMainPlacement(mainPosition?.x, mainPosition?.y, mainPosition?.rotation);
    if (!result.ok) throw new Error(result.message);
  }
  const state = {
    version: 2, difficulty, day: 0, campaignYear: 0, rng: (seed >>> 0) || 1, cash: DIFFICULTIES[difficulty].cash,
    debt: 0, tuition: TUITION.defaultAmount, nextBuilding: 1, parcels: [], colleges: ids.map(newCollege), buildings: [],
    current: newLedger(), admissions: [], reports: [], researchTerms: [], ventures: {}, ventureResults: {},
    rivalRng: ((seed >>> 0) ^ 0x7e2d14a3) >>> 0,
    news: [], reviewPending: false, campaignReviewed: false,
  };
  addMainBuilding(state, mainPosition);
  return state;
}

export function gameDate(day) {
  const date = new Date(firstDay + day * DAY_MS);
  return { year: date.getUTCFullYear(), month: date.getUTCMonth() + 1, day: date.getUTCDate() };
}

export function readSave(value) {
  try {
    const state = JSON.parse(value);
    if (![1, 2].includes(state?.version) ||
      (state.version === 2 && !Object.hasOwn(DIFFICULTIES, state.difficulty)) || !Number.isInteger(state.day) || state.day < 0 ||
      !Number.isInteger(state.campaignYear) || !Number.isInteger(state.rng) ||
      (state.expansionLevel !== undefined && (!Number.isInteger(state.expansionLevel) ||
        state.expansionLevel < 0 || state.expansionLevel > 6)) ||
      (state.parcels !== undefined && (!Array.isArray(state.parcels) || state.parcels.some((parcel) => !validParcel(parcel)))) ||
      (state.secondaryParcels !== undefined &&
        (!Array.isArray(state.secondaryParcels) || state.secondaryParcels.some((parcel) => !validParcel(parcel)))) ||
      (state.paving !== undefined && (!Array.isArray(state.paving) || state.paving.some((cell) =>
        !cell || ![1, 2].includes(cell.campus) || !validPavingPoint(cell) ||
        typeof cell.walk !== 'boolean' || typeof cell.road !== 'boolean' || (!cell.walk && !cell.road) ||
        (cell.streetlight !== undefined && cell.streetlight !== true) ||
        (cell.banner !== undefined && cell.banner !== true)))) ||
      !Number.isFinite(state.cash) || !Number.isFinite(state.debt) ||
      (state.tuition !== undefined && !validAmount(state.tuition)) ||
      !Array.isArray(state.colleges) || state.colleges.length < 3 ||
      state.colleges.some((college) => !Object.hasOwn(COLLEGES, college.id) || !Array.isArray(college.cohorts) ||
        options.some(key => !validAmount(college[key]))) ||
      !Array.isArray(state.buildings) || state.buildings.some((building) => !validSavedBuilding(building)) ||
      (state.shuttleRoutes !== undefined && !validShuttleRoutes(state)) ||
      !Array.isArray(state.admissions) || !Array.isArray(state.reports) ||
      (state.researchTerms !== undefined && !Array.isArray(state.researchTerms)) ||
      !Array.isArray(state.news) || !state.current || !Number.isInteger(state.nextBuilding)) return null;
    for (const report of state.reports) {
      if (report.rankings?.length === UNIVERSITY_COUNT) continue;
      report.rankings = universityRankings(report.score, report.year, rules(state), report.investments);
      report.rank = report.rankings.find((entry) => entry.id === 'player').rank;
      const notice = state.news.find((entry) => entry.kind === 'report' && entry.title === report.year + '년차 대학평가');
      if (notice) notice.detail = '종합 ' + report.rank + '위 · 연례 결산을 확인해 주세요.';
    }
    for (const building of state.buildings) {
      if (building.type === 'hospital') building.footprintHeight ??= 2;
      building.conditionDay ??= Math.max(state.day, building.completeDay);
      if (building.exterior === 'green') building.exterior = 'brick';
      if (Object.hasOwn(EXTERIORS, building.exterior) && FACILITIES[building.type].group !== 'landscape') continue;
      building.exterior = DEFAULT_EXTERIOR;
    }
    if (state.campaignReviewed === undefined) {
      state.campaignReviewed = false;
      state.reviewPending = state.reports.some((report) => report.year === SETTINGS.campaignYears);
    }
    state.tuition ??= TUITION.defaultAmount;
    if (!mainBuilding(state)) addMainBuilding(state);
    if (state.version === 1) {
      state.version = 2;
      state.difficulty = 'hard';
      state.migration = { before: 0, after: 0 };
      for (const c of state.colleges) {
        const count = enrollment(state, c) || c.quota || 50;
        for (const key of options) {
          state.migration.before += c[key];
          c[key] = Math.round(c[key] * 100 / count);
        }
        state.migration.after = round(state.migration.after + collegeCost(c, count));
        for (const cohort of c.cohorts) {
          const base = 46 * COLLEGES[c.id].careers;
          const old = (cohort.career ?? 0) + facilityStrength(state, c.id) * 4 * cohort.months;
          cohort.components = { legacy: Math.min(old, (97 - base) * cohort.months) };
          delete cohort.career;
        }
      }
    }
    return state;
  } catch {
    return null;
  }
}

function validSavedBuilding(building) {
  if (!building || !Object.hasOwn(FACILITIES, building.type)) return false;
  if (building.rotation !== undefined && !validRotation(building.rotation)) return false;
  if (building.footprintHeight !== undefined &&
    (building.type !== 'hospital' || ![2, FACILITIES.hospital.height].includes(building.footprintHeight))) return false;
  if (building.campus !== undefined && ![1, 2].includes(building.campus)) return false;
  if (building.type === 'main' && building.campus === 2) return false;
  const level = building.level ?? 1;
  if (!Number.isInteger(level) || level < 1 || level > UPGRADE_LEVELS.length) return false;
  const upgrade = building.upgrade;
  const maintenance = building.maintenance;
  if (building.conditionDay !== undefined && !Number.isInteger(building.conditionDay)) return false;
  if (maintenance !== undefined && (upgrade || !maintenance || !Number.isInteger(maintenance.startDay) ||
    !Number.isInteger(maintenance.completeDay) || maintenance.completeDay <= maintenance.startDay)) return false;
  return upgrade === undefined || (upgrade && upgrade.level === level + 1 &&
    upgrade.level <= UPGRADE_LEVELS.length && Number.isInteger(upgrade.startDay) &&
    Number.isInteger(upgrade.completeDay) && upgrade.completeDay > upgrade.startDay);
}

export function selectDifficulty(state, difficulty) {
  if (!state.migration || !Object.hasOwn(DIFFICULTIES, difficulty)) return failure('난이도를 변경할 수 없습니다.');
  state.difficulty = difficulty;
  delete state.migration;
  const date = gameDate(state.day);
  const months = (date.month + 9) % 6 + 1;
  if (state.campaignYear && !(months === 6 && gameDate(state.day + 1).day === 1)) {
    for (const c of state.colleges) accumulateResearch(c, investmentEffects(state, c), months);
  }
  return success;
}

function nextRandom(state, field = 'rng') {
  const seed = state[field] ?? (state.rng ^ 0x9e3779b9);
  state[field] = (Math.imul(1664525, seed) + 1013904223) >>> 0;
  return state[field] / 4294967296;
}

function notify(state, kind, title, detail) {
  state.news.unshift({ kind, title, detail, day: state.day, unread: true });
  if (state.news.length > 30) state.news.pop();
}

export function markNewsRead(state) {
  for (const message of state.news) message.unread = false;
}

function finished(state, type) {
  return state.buildings.filter((building) => building.type === type && building.completeDay <= state.day);
}

export function libraryEffects(state) {
  const strength = Math.min(LIBRARY_EFFECT.maximumStrength,
    facilityStrength(state, 'library'));
  return { research: strength * LIBRARY_EFFECT.research, learning: strength * LIBRARY_EFFECT.learning,
    education: strength * LIBRARY_EFFECT.education };
}

export function campusCapacity(state) {
  return facilityCapacity(state, 'hall') + facilityCapacity(state, 'main');
}

function facilityStrength(state, type) {
  return sum(finished(state, type).map((building) => facilityBenefits(building, state.day).strength));
}

function facilityCapacity(state, type) {
  return sum(finished(state, type).map((building) => facilityBenefits(building, state.day).capacity));
}

export function administrationCapacity(state) {
  const sharedCapacity = sum(state.buildings
    .filter((building) => building.completeDay <= state.day && FACILITIES[building.type].administration)
    .map((building) => facilityBenefits(building, state.day).administration));
  return facilityCapacity(state, 'administration') + sharedCapacity;
}

export function admissionOutlook(state, afterGraduation = false) {
  const teaching = campusCapacity(state);
  const administration = administrationCapacity(state);
  const graduating = afterGraduation ? sum(state.colleges.flatMap((college) => college.cohorts
    .filter((cohort) => cohort.years === 3).map((cohort) => cohort.count))) : 0;
  const returning = enrollment(state) - graduating;
  const available = Math.max(0, Math.min(teaching, administration) - returning);
  const planned = sum(state.colleges.map((college) => Math.min(college.quota, quotaLimit(state, college.id))));
  const pressure = planned ? limit(1 - available * .8 / planned, 0, 1) : 0;
  return { teaching, administration, returning, available, planned, pressure };
}

export function mainBuilding(state) {
  return state?.buildings.find((building) => building.type === 'main');
}

export function campusUnlocked(state, campus) {
  return campus === 1 || (campus === 2 && (mainBuilding(state)?.level ?? 1) >= SECOND_CAMPUS_LEVEL);
}

export function campusBuildings(state, campus = 1) {
  return (state?.buildings ?? []).filter((building) => (building.campus ?? 1) === campus);
}

export const isBuildingStructure = (type) => !['landscape', 'transport'].includes(FACILITIES[type].group);

function sharesBuildingEdge(first, second) {
  const a = buildingSpec(first);
  const b = buildingSpec(second);
  const right = first.x + a.width;
  const front = first.y + a.height;
  const otherRight = second.x + b.width;
  const otherFront = second.y + b.height;
  return ((right === second.x || otherRight === first.x) && first.y < otherFront && second.y < front) ||
    ((front === second.y || otherFront === first.y) && first.x < otherRight && second.x < right);
}

export function buildingLinks(buildings, day) {
  const complete = buildings.filter(({ type, completeDay }) => FACILITIES[type].group !== 'transport' && completeDay <= day);
  const origin = (building, x, y) => `${building.campus ?? 1}:${building.type}:${x},${y}`;
  const byOrigin = new Map(complete.map((building) => [origin(building, building.x, building.y), building]));
  const links = [];
  for (const first of complete) {
    const { x, y, type } = first;
    const { width, height } = buildingSpec(first);
    const span = Math.max(FACILITIES[type].width, FACILITIES[type].height);
    for (let offset = 1 - span; offset < height; offset++) {
      const second = byOrigin.get(origin(first, x + width, y + offset));
      if (second && sharesBuildingEdge(first, second)) {
        links.push({ first, second, aligned: offset === 0, side: 'right', opposite: 'left' });
      }
    }
    for (let offset = 1 - span; offset < width; offset++) {
      const second = byOrigin.get(origin(first, x + offset, y + height));
      if (second && sharesBuildingEdge(first, second)) links.push({ first, second, aligned: offset === 0, side: 'front', opposite: 'back' });
    }
  }
  return links;
}

// Visual joins use the completed level. Management still groups every adjacent wing.
export const joinsWalls = (a, b) => (a.level ?? 1) === (b.level ?? 1);

export function buildingGroups(buildings, day, visual = false) {
  const neighbors = new Map(buildings.map((building) => [building, []]));
  for (const { first, second } of buildingLinks(buildings, day)) {
    if (visual && isBuildingStructure(first.type) && !joinsWalls(first, second)) continue;
    neighbors.get(first).push(second);
    neighbors.get(second).push(first);
  }
  const groups = [];
  const visited = new Set();
  for (const building of buildings) {
    if (visited.has(building)) continue;
    const group = [building];
    visited.add(building);
    for (const member of group) {
      for (const next of neighbors.get(member)) {
        if (visited.has(next)) continue;
        visited.add(next);
        group.push(next);
      }
    }
    groups.push(group.sort((a, b) => a.id - b.id));
  }
  return groups;
}

export function buildingGroup(state, id) {
  const anchor = state?.buildings.find((building) => building.id === id);
  if (!anchor) return [];
  return buildingGroups(campusBuildings(state, anchor.campus ?? 1), state.day)
    .find((group) => group.includes(anchor));
}

function addMainBuilding(state, position) {
  const { width, height } = FACILITIES.main;
  const grid = campusGrid(state);
  const { left = 0, top = 0 } = grid;
  for (let y = top + grid.height - height; y >= top && !position; y--) {
    for (let x = left + grid.width - width; x >= left && !position; x--) {
      const cells = Array.from({ length: width * height }, (_, i) => [x + i % width, y + Math.floor(i / width)]);
      if (cells.every(([column, row]) => ownsCampusCell(state, column, row) && !buildingAt(state, column, row))) {
        position = { x, y };
      }
    }
  }
  if (!position) {
    position = availableParcels(state)[0];
    if (position) state.parcels = [...campusParcels(state, 1), position];
    // A fully purchased campus can still receive the main building without moving any facility.
    position ??= { x: CAMPUS_EXPANSION.width, y: 0 };
  }
  const { x, y } = position;
  const level = Math.max(1, ...state.buildings.map((building) => building.upgrade?.level ?? building.level ?? 1));
  state.buildings.unshift({ id: state.nextBuilding++, type: 'main', x, y, rotation: position.rotation ?? 0,
    startDay: state.day, completeDay: state.day, conditionDay: state.day, level, exterior: DEFAULT_EXTERIOR });
}

function originalLand(state, campus) {
  if (campus === 2) return GRID;
  // Version 1 saves bought a larger rectangle rather than individual plots.
  const extra = (state?.expansionLevel ?? 0) * CAMPUS_EXPANSION.size;
  return { width: GRID.width + extra, height: GRID.height + extra };
}

function campusParcels(state, campus) {
  return (campus === 2 ? state?.secondaryParcels : state?.parcels) ?? [];
}

export function campusGrid(state, preview = [], campus = 1) {
  const original = originalLand(state, campus);
  const parcels = [...campusParcels(state, campus), ...preview];
  const main = campus === 1 ? mainBuilding(state) : null;
  const { size } = CAMPUS_EXPANSION;
  const left = Math.min(0, ...parcels.map(p => p.x));
  const top = Math.min(0, ...parcels.map(p => p.y));
  return {
    ...(left ? { left } : {}), ...(top ? { top } : {}),
    width: Math.max(original.width, main ? main.x + FACILITIES.main.width : 0, ...parcels.map(({ x }) => x + size)) - left,
    height: Math.max(original.height, main ? main.y + FACILITIES.main.height : 0, ...parcels.map(({ y }) => y + size)) - top,
  };
}

export function ownsCampusCell(state, x, y, campus = 1) {
  const original = originalLand(state, campus);
  if (x >= 0 && y >= 0 && x < original.width && y < original.height) return true;
  if (campus === 1 && x >= CAMPUS_EXPANSION.width && buildingAt(state, x, y)?.type === 'main') return true;
  const { size } = CAMPUS_EXPANSION;
  return campusParcels(state, campus).some((parcel) => x >= parcel.x && x < parcel.x + size &&
    y >= parcel.y && y < parcel.y + size);
}

function validParcel(parcel) {
  if (!parcel) return false;
  const { x, y } = parcel;
  const { size, width, height } = CAMPUS_EXPANSION;
  return Number.isInteger(x) && Number.isInteger(y) && x >= CAMPUS_EXPANSION.min && y >= CAMPUS_EXPANSION.min &&
    x % size === 0 && y % size === 0 && x + size <= width && y + size <= height;
}

export function expansionLimit(state) {
  const level = mainBuilding(state)?.level ?? 1;
  const reach = CAMPUS_EXPANSION.reach[level - 1];
  return { level, reach, next: CAMPUS_EXPANSION.reach[level],
    width: GRID.width + reach * 2, height: GRID.height + reach * 2 };
}

export function availableParcels(state, campus = 1) {
  if (!campusUnlocked(state, campus)) return [];
  const { size } = CAMPUS_EXPANSION;
  const { reach } = expansionLimit(state);
  const original = originalLand(state, campus);
  const purchased = new Set(campusParcels(state, campus).map(({ x, y }) => x + ',' + y));
  const owns = (x, y) => (x >= 0 && y >= 0 && x < original.width && y < original.height) ||
    purchased.has(x + ',' + y);
  const result = [];
  for (let y = -reach; y < GRID.height + reach; y += size) {
    for (let x = -reach; x < GRID.width + reach; x += size) {
      if (!owns(x, y) && (owns(x - size, y) || owns(x + size, y) || owns(x, y - size) || owns(x, y + size))) {
        result.push({ x, y });
      }
    }
  }
  return result;
}

export function expandCampus(state, parcels, campus = 1) {
  if (!campusUnlocked(state, campus)) return failure('본관 4레벨에서 제2캠퍼스가 열립니다.');
  if (!Array.isArray(parcels) || !parcels.length) return failure('매입할 부지를 선택해 주세요.');
  const key = ({ x, y }) => x + ',' + y;
  const available = new Set(availableParcels(state, campus).map(key));
  if (parcels.some((parcel) => !validParcel(parcel) || !available.has(key(parcel))) ||
    new Set(parcels.map(key)).size !== parcels.length) return failure('선택할 수 없는 부지가 포함돼 있습니다.');
  const cost = parcels.length * CAMPUS_EXPANSION.cost;
  if (availableCash(state) < cost) return failure('캠퍼스 부지 매입비가 부족합니다.');
  recordCapital(state, cost);
  const landKey = campus === 2 ? 'secondaryParcels' : 'parcels';
  state[landKey] = [...campusParcels(state, campus), ...parcels.map(({ x, y }) => ({ x, y }))];
  notify(state, 'expansion', '캠퍼스 확장', '부지 ' + parcels.length + '곳을 매입했습니다.');
  return success;
}

export function residentCapacity(state) {
  return facilityCapacity(state, 'dorm');
}

export function enrollment(state, college) {
  const colleges = college ? [college] : state.colleges;
  return sum(colleges.flatMap((item) => item.cohorts.map((cohort) => cohort.count)));
}

export function quotaLimit(state, id) {
  return SETTINGS.baseQuota + facilityCapacity(state, id);
}

export function facilityCondition(building, day) {
  const started = building.conditionDay ?? building.completeDay;
  if (!Number.isFinite(day) || !Number.isFinite(started)) return 100;
  const age = Math.max(0, day - started - FACILITY_AGE.graceDays);
  return Math.max(FACILITY_AGE.minimum, 100 - Math.floor(age / 365 * FACILITY_AGE.wearPerYear));
}

export function facilityBenefits(building, day = building.completeDay) {
  const spec = FACILITIES[building.type];
  const { multiplier } = UPGRADE_LEVELS[(building.level ?? 1) - 1];
  const condition = facilityCondition(building, day) / 100;
  return {
    capacity: Math.round((spec.capacity ?? 0) * multiplier * condition),
    administration: Math.round((spec.administration ?? 0) * multiplier * condition),
    preference: (spec.preference ?? 0) * multiplier * condition,
    upkeep: Math.round(spec.upkeep * multiplier * (1 + (1 - condition) * .50)),
    strength: multiplier * condition,
  };
}

export function buildingAt(state, x, y, campus = 1) {
  return state?.buildings.find((building) => {
    if ((building.campus ?? 1) !== campus) return false;
    const spec = buildingSpec(building);
    return x >= building.x && y >= building.y && x < building.x + spec.width && y < building.y + spec.height;
  });
}

const pavingKey = ({ x, y }) => x + ',' + y;
const validPavingPoint = (point) => point && Number.isInteger(point.x) && Number.isInteger(point.y) &&
  point.x >= CAMPUS_EXPANSION.min && point.y >= CAMPUS_EXPANSION.min &&
  point.x < CAMPUS_EXPANSION.width && point.y < CAMPUS_EXPANSION.height;

export function pavingForCampus(state, campus = 1) {
  return (state?.paving ?? []).filter((cell) => cell.campus === campus);
}

function stopById(state, id) {
  return state.buildings.find((building) => building.id === id && building.type === 'shuttleStop');
}

function validShuttleRoutes(state) {
  if (!Array.isArray(state.shuttleRoutes)) return false;
  const used = new Set();
  for (const route of state.shuttleRoutes) {
    if (!route || !Number.isInteger(route.first) || !Number.isInteger(route.second) ||
      used.has(route.first) || used.has(route.second)) return false;
    const first = stopById(state, route.first), second = stopById(state, route.second);
    if (!first || (first.campus ?? 1) !== 1 || second?.campus !== 2) return false;
    used.add(first.id);
    used.add(second.id);
  }
  return true;
}

export function roadConnected(state, building) {
  const { x, y } = transportEntrance(building);
  return pavingForCampus(state, building.campus ?? 1).some((cell) => cell.road && cell.x === x && cell.y === y);
}

export function shuttleStopStatus(state, stop) {
  if (stop?.type !== 'shuttleStop' || stop.completeDay > state.day) return 'unfinished';
  return roadConnected(state, stop) ? 'ready' : 'unconnected';
}

export function addShuttleRoute(state, stopId, otherId) {
  if (!campusUnlocked(state, 2)) return failure('제2캠퍼스가 개방되면 셔틀 노선을 만들 수 있습니다.');
  const a = stopById(state, stopId), b = stopById(state, otherId);
  const campusA = a?.campus ?? 1, campusB = b?.campus ?? 1;
  if (!a || !b || campusA === campusB) return failure('각 캠퍼스에서 정류장을 한 곳씩 선택해 주세요.');
  if (shuttleStopStatus(state, a) !== 'ready' || shuttleStopStatus(state, b) !== 'ready') {
    return failure('완공된 두 정류장의 출입구를 차도에 연결해 주세요.');
  }
  const routes = state.shuttleRoutes ?? [];
  if (routes.some(({ first, second }) => [first, second].includes(stopId) || [first, second].includes(otherId))) {
    return failure('이미 노선에 등록된 정류장입니다.');
  }
  state.shuttleRoutes = [...routes, { first: campusA === 1 ? a.id : b.id, second: campusA === 1 ? b.id : a.id }];
  return success;
}

export function removeShuttleRoute(state, firstStopId) {
  const routes = state.shuttleRoutes ?? [];
  const remaining = routes.filter(({ first }) => first !== firstStopId);
  if (routes.length === remaining.length) return failure('삭제할 셔틀 노선을 찾을 수 없습니다.');
  state.shuttleRoutes = remaining;
  return success;
}

export function pavingLine(start, end) {
  if (!validPavingPoint(start) || !validPavingPoint(end)) return [];
  const { x, y } = start;
  const horizontal = Array.from({ length: Math.abs(end.x - x) + 1 }, (_, i) => ({
    x: x + i * Math.sign(end.x - x), y,
  }));
  const vertical = Array.from({ length: Math.abs(end.y - y) }, (_, i) => ({
    x: end.x, y: y + (i + 1) * Math.sign(end.y - y),
  }));
  return [...horizontal, ...vertical];
}

export function assessPaving(state, points, layer, remove = false, campus = 1) {
  if (!campusUnlocked(state, campus)) return failure('잠겨 있는 캠퍼스에는 포장할 수 없습니다.');
  if (!Object.hasOwn(PAVING, layer) || !Array.isArray(points) || !points.length) return failure('포장할 구간을 선택해 주세요.');
  const tool = PAVING[layer];
  const existing = new Map(pavingForCampus(state, campus).map((cell) => [pavingKey(cell), cell]));
  const changes = new Map();
  for (const point of points) {
    if (!validPavingPoint(point) || !ownsCampusCell(state, point.x, point.y, campus)) {
      return failure('매입한 부지 안의 구간을 선택해 주세요.');
    }
    const { x, y } = point;
    if (buildingAt(state, x, y, campus)) return failure('건물이나 공사 부지와 겹칩니다.');
    const key = pavingKey(point);
    const current = existing.get(key) ?? { x, y, campus, walk: false, road: false };
    if (tool.decoration && !remove && !current.walk && !current.road) {
      return failure('가로등과 휘장은 포장된 보행로나 차도에 설치할 수 있습니다.');
    }
    if (Boolean(current[layer]) !== remove) continue;
    const replacement = { ...current, [layer]: !remove };
    if (tool.decoration && remove) delete replacement[layer];
    changes.set(key, replacement);
  }
  const cost = remove ? 0 : changes.size * tool.cost;
  if (cost && availableCash(state) < cost) return { ...failure('포장에 필요한 현금이 부족합니다.'), cost, changes };
  return { ok: true, cost, changes };
}

export function editPaving(state, points, layer, remove = false, campus = 1) {
  const result = assessPaving(state, points, layer, remove, campus);
  if (!result.ok || !result.changes.size) return result;
  const { changes, cost } = result;
  const updated = [];
  for (const cell of state.paving ?? []) {
    const key = pavingKey(cell);
    if (cell.campus !== campus || !changes.has(key)) {
      updated.push(cell);
      continue;
    }
    const replacement = changes.get(key);
    if (replacement.walk || replacement.road) updated.push(replacement);
    changes.delete(key);
  }
  updated.push(...changes.values());
  state.paving = updated;
  if (cost) {
    recordCapital(state, cost);
  }
  return success;
}

export function constructionTier(state, planned = 0) {
  const count = (state?.buildings ?? []).reduce((n, b) => n + Number(isBuildingStructure(b.type)), planned);
  const percent = Math.floor(count / SETTINGS.constructionStep) * SETTINGS.constructionStepPercent;
  return { count, percent };
}

export function constructionCost(type, state, precedingSites = 0) {
  const spec = FACILITIES[type];
  const base = spec.baseConstructionCost ?? spec.cost * SETTINGS.constructionMultiplier * rules(state).build;
  const { percent } = constructionTier(state, isBuildingStructure(type) ? precedingSites : 0);
  return round(base * (100 + percent) / 100);
}

function fitsGrid(spec, { left = 0, top = 0, width, height }, x, y) {
  return Number.isInteger(x) && Number.isInteger(y) && x >= left && y >= top &&
    x + spec.width <= left + width && y + spec.height <= top + height;
}

export function constructionRestriction(state, type) {
  const { college, requiresCollege } = FACILITIES[type];
  const required = requiresCollege ?? college;
  if (required && !state.colleges.some((item) => item.id === required)) {
    return '먼저 ' + COLLEGES[required].name + '를 열어 주세요.';
  }
  return null;
}

export function assessPlacement(state, type, x, y, campus = 1, rotation = 0) {
  if (!Object.hasOwn(FACILITIES, type)) return failure('시설을 선택해 주세요.');
  if (type === 'main') return failure('본관은 기본 시설이며 추가로 지을 수 없습니다.');
  if (!campusUnlocked(state, campus)) return failure('본관 4레벨에서 제2캠퍼스가 열립니다.');
  if (!validRotation(rotation)) return failure('건물 방향을 확인해 주세요.');
  const spec = buildingSpec({ type, rotation });
  const restriction = constructionRestriction(state, type);
  if (restriction) return failure(restriction);
  const grid = campusGrid(state, [], campus);
  const paved = new Set(pavingForCampus(state, campus).map(pavingKey));
  if (!fitsGrid(spec, grid, x, y)) {
    return failure('건물이 캠퍼스 바깥으로 나갑니다.');
  }
  for (let column = x; column < x + spec.width; column++) {
    for (let row = y; row < y + spec.height; row++) {
      if (!ownsCampusCell(state, column, row, campus)) return failure('아직 매입하지 않은 부지가 포함돼 있습니다.');
      if (buildingAt(state, column, row, campus)) return failure('이미 시설이 있는 위치입니다.');
      if (paved.has(pavingKey({ x: column, y: row }))) return failure('먼저 보행로나 차도를 철거해 주세요.');
    }
  }
  if (type === 'hospital') {
    const hospitals = campusBuildings(state, campus).filter(building => building.type === type);
    if (hospitals.length && !hospitals.some(building => sharesBuildingEdge({ type, x, y }, building))) {
      return failure('이 캠퍼스의 기존 대학병원과 변을 한 칸 이상 맞대어 지어 주세요.');
    }
  }
  if (availableCash(state) < constructionCost(type, state)) return failure('공사비가 부족합니다.');
  return success;
}

export function startBuilding(state, type, x, y, campus = 1, rotation = 0) {
  const validation = assessPlacement(state, type, x, y, campus, rotation);
  if (!validation.ok) return validation;
  const spec = FACILITIES[type];
  const cost = constructionCost(type, state);
  recordCapital(state, cost);
  const completeDay = state.day + spec.duration;
  const building = { id: state.nextBuilding++, type, x, y, rotation, level: 1, startDay: state.day, completeDay,
    conditionDay: completeDay, exterior: DEFAULT_EXTERIOR, campus };
  if (type === 'hospital') building.footprintHeight = spec.height;
  state.buildings.push(building);
  return { ok: true, building };
}

// Stage in placement order so later hospital wings can connect to earlier ones.
// startBuilding mutates only the new records, the ledger and these top-level fields.
export function assessBatchConstruction(state, type, sites, campus = 1) {
  if (!Array.isArray(sites) || !sites.length) return failure('건설할 위치를 선택해 주세요.');
  const trial = { ...state, current: { ...state.current }, buildings: [...state.buildings] };
  const buildings = [];
  for (const site of sites) {
    const result = startBuilding(trial, type, site?.x, site?.y, campus, site?.rotation);
    if (!result.ok) return result;
    buildings.push(result.building);
  }
  return { ok: true, buildings, cost: round(trial.current.capital - state.current.capital) };
}

export function startBatchConstruction(state, type, sites, campus = 1) {
  const result = assessBatchConstruction(state, type, sites, campus);
  if (!result.ok) return result;
  recordCapital(state, result.cost);
  state.nextBuilding += result.buildings.length;
  state.buildings.push(...result.buildings);
  return result;
}

export function demolishBuilding(state, id) {
  const index = state.buildings.findIndex(building => building.id === id);
  if (index < 0) return failure('철거할 시설을 찾을 수 없습니다.');
  if (state.buildings[index].type === 'main') return failure('본관은 철거할 수 없습니다.');
  state.buildings.splice(index, 1);
  if (state.shuttleRoutes) {
    state.shuttleRoutes = state.shuttleRoutes.filter(route => route.first !== id && route.second !== id);
  }
  return success;
}

export function canChangeExterior(state, building) {
  return Boolean(building && building.completeDay <= state.day &&
    !['landscape', 'transport'].includes(FACILITIES[building.type].group));
}

export function exteriorChangeCost(building, exterior) {
  if (exterior === (building.exterior ?? DEFAULT_EXTERIOR)) return 0;
  const { width, height } = buildingSpec(building);
  return width * height * EXTERIORS[exterior].costPerTile;
}

export function buildingExteriorSummary(buildings) {
  const materials = new Map();
  for (const { id, exterior = DEFAULT_EXTERIOR } of buildings) {
    const material = materials.get(exterior) ?? { count: 0, earliest: id };
    material.count++;
    material.earliest = Math.min(material.earliest, id);
    materials.set(exterior, material);
  }
  const [dominant] = [...materials].sort(([, a], [, b]) => b.count - a.count || a.earliest - b.earliest);
  return { exterior: dominant?.[0] ?? DEFAULT_EXTERIOR, mixed: materials.size > 1 };
}

export function groupExteriorQuote(state, id, exterior) {
  if (!Object.hasOwn(EXTERIORS, exterior)) return null;
  const group = buildingGroup(state, id);
  if (!group.length || !group.every((building) => canChangeExterior(state, building))) return null;
  const members = group.map((building) => ({ id: building.id, exterior: building.exterior ?? DEFAULT_EXTERIOR,
    cost: exteriorChangeCost(building, exterior) }));
  return { exterior, members, cost: sum(members.map(({ cost }) => cost)) };
}

export function changeGroupExterior(state, id, approvedQuote) {
  const quote = groupExteriorQuote(state, id, approvedQuote?.exterior);
  if (!quote || JSON.stringify(quote) !== JSON.stringify(approvedQuote)) {
    return failure('외관 변경 대상이나 비용이 바뀌었습니다. 창을 닫고 새 견적을 확인해 주세요.');
  }
  const members = buildingGroup(state, id).filter((building) => (building.exterior ?? DEFAULT_EXTERIOR) !== quote.exterior);
  return applyExterior(state, members, quote.exterior, quote.cost);
}

export function changeExterior(state, id, exterior) {
  const building = state.buildings.find((item) => item.id === id);
  if (!canChangeExterior(state, building)) return failure('준공한 건물의 외관만 바꿀 수 있습니다.');
  if (!Object.hasOwn(EXTERIORS, exterior)) return failure('외관을 골라 주세요.');
  if (exterior === (building.exterior ?? DEFAULT_EXTERIOR)) return success;
  return applyExterior(state, [building], exterior, exteriorChangeCost(building, exterior));
}

function applyExterior(state, buildings, exterior, cost) {
  if (cost > 0 && availableCash(state) < cost) return failure('외관 변경 비용이 부족합니다.');
  if (cost) {
    recordCapital(state, cost);
  }
  for (const building of buildings) building.exterior = exterior;
  return success;
}

export function maximumBuildingLevel(state, building) {
  if (building.type === 'main') return UPGRADE_LEVELS.length;
  const spec = FACILITIES[building.type];
  if (!spec.upgradable && ['venture', 'transport'].includes(spec.group)) return 1;
  return mainBuilding(state)?.level ?? 1;
}

export function nextUpgrade(state, building) {
  if (!building || building.completeDay > state.day || building.upgrade || building.maintenance) return null;
  const current = building.level ?? 1;
  if (current >= maximumBuildingLevel(state, building)) return null;
  const tier = UPGRADE_LEVELS[current];
  if (!tier) return null;
  const spec = FACILITIES[building.type];
  return {
    level: current + 1,
    cost: Math.ceil(spec.cost * tier.costRate * rules(state).build),
    duration: Math.ceil(spec.duration * tier.durationRate),
  };
}

export function startUpgrade(state, id) {
  const building = state.buildings.find((item) => item.id === id);
  const next = nextUpgrade(state, building);
  if (!next) return failure(building
    ? '현재 시설은 업그레이드할 수 없습니다. 현재 최대 레벨은 ' + maximumBuildingLevel(state, building) + '입니다.'
    : '업그레이드할 시설을 찾을 수 없습니다.');
  if (availableCash(state) < next.cost) return failure('시설 업그레이드 비용이 부족합니다.');
  scheduleUpgrades(state, [{ building, ...next }], next.cost);
  return success;
}

function scheduleUpgrades(state, orders, cost) {
  recordCapital(state, cost);
  for (const { building, level, duration } of orders) {
    building.upgrade = { level, startDay: state.day, completeDay: state.day + duration };
  }
}

export function groupUpgradeQuote(state, id) {
  const entries = buildingGroup(state, id).map((building) => {
    const { id, x, y, maintenance, upgrade } = building;
    const current = building.level ?? 1;
    const next = nextUpgrade(state, building);
    if (next) return { id, x, y, current, ...next };
    const reason = building.completeDay > state.day ? '공사 중' : maintenance ? '보수 중' :
      upgrade ? '업그레이드 중' : '최고 레벨';
    return { id, x, y, current, reason };
  });
  return { entries, cost: sum(entries.map(({ cost }) => cost ?? 0)),
    duration: Math.max(0, ...entries.map(({ duration }) => duration ?? 0)) };
}

export function startGroupUpgrade(state, id, approvedQuote) {
  const quote = groupUpgradeQuote(state, id);
  if (JSON.stringify(quote) !== JSON.stringify(approvedQuote)) {
    return failure('업그레이드 대상이나 비용이 바뀌었습니다. 창을 닫고 새 견적을 확인해 주세요.');
  }
  if (!quote.duration) return failure('지금 업그레이드할 수 있는 시설이 없습니다.');
  if (availableCash(state) < quote.cost) return failure('일괄 업그레이드 비용이 부족합니다.');
  const byId = new Map(state.buildings.map((building) => [building.id, building]));
  const orders = quote.entries.filter(({ level }) => level).map((entry) => ({ ...entry, building: byId.get(entry.id) }));
  scheduleUpgrades(state, orders, quote.cost);
  return success;
}

export function maintenanceInfo(state, building) {
  const since = building.conditionDay ?? building.completeDay;
  const firstWearDay = since + FACILITY_AGE.graceDays + Math.ceil(365 / FACILITY_AGE.wearPerYear);
  const condition = facilityCondition(building, state.day);
  const quote = maintenanceQuote(building, facilityCondition(building, Math.max(firstWearDay, state.day)));
  return { condition, ageDays: Math.max(0, state.day - building.completeDay),
    daysUntilWear: Math.max(0, firstWearDay - state.day), quote };
}

export function nextMaintenance(state, building) {
  if (!building || building.completeDay > state.day || building.upgrade || building.maintenance) return null;
  const condition = facilityCondition(building, state.day);
  return condition >= 100 ? null : maintenanceQuote(building, condition);
}

function maintenanceQuote(building, condition) {
  const wear = 100 - condition;
  const cost = FACILITIES[building.type].cost * (.18 + wear * .0032) * (1 + .2 * ((building.level ?? 1) - 1));
  return { cost: Math.ceil(cost), duration: 35 + Math.floor(wear * 1.15) };
}

export function batchMaintenanceQuote(state, ids) {
  if (!Array.isArray(ids) || !ids.length || new Set(ids).size !== ids.length) return null;
  const byId = new Map(state.buildings.map(b => [b.id, b]));
  const entries = [];
  for (const id of ids) {
    const building = byId.get(id);
    const order = nextMaintenance(state, building);
    if (!order) return null;
    entries.push({ id, ...order });
  }
  return { entries, cost: sum(entries.map(entry => entry.cost)),
    completeDay: state.day + Math.max(...entries.map(entry => entry.duration)) };
}

export function startBatchMaintenance(state, approved) {
  const ids = Array.isArray(approved?.entries) ? approved.entries.map(entry => entry?.id) : null;
  const quote = batchMaintenanceQuote(state, ids);
  if (!quote || JSON.stringify(quote) !== JSON.stringify(approved)) {
    return failure('보수 대상이나 견적이 바뀌었습니다. 다시 선택해 주세요.');
  }
  if (availableCash(state) < quote.cost) return failure('시설 보수비가 부족합니다.');
  const byId = new Map(state.buildings.map(b => [b.id, b]));
  recordCapital(state, quote.cost);
  for (const { id, duration, cost } of quote.entries) {
    byId.get(id).maintenance = { startDay: state.day, completeDay: state.day + duration, cost };
  }
  return success;
}

export function startMaintenance(state, id) {
  const quote = batchMaintenanceQuote(state, [id]);
  if (!quote) return failure('지금은 이 시설의 보수를 시작할 수 없습니다.');
  return startBatchMaintenance(state, quote);
}

export function editCollege(state, id, change) {
  const college = state.colleges.find((item) => item.id === id);
  if (!college) return failure('운영 중인 단과대를 선택해 주세요.');
  const next = { ...college, ...Object.fromEntries(['quota', ...options]
    .filter((key) => Object.hasOwn(change, key)).map((key) => [key, change[key]])) };
  if (!Number.isInteger(next.quota) || next.quota < 0 ||
    (next.quota !== college.quota && next.quota > quotaLimit(state, id))) {
    return failure('현재 정원 상한 안에서 모집 정원을 입력해 주세요.');
  }
  if (next.quota > college.quota) {
    const otherQuotas = sum(state.colleges.filter((item) => item !== college).map((item) => item.quota));
    const expectedGraduates = sum(state.colleges.flatMap((item) => item.cohorts
      .filter((cohort) => cohort.years === 3).map((cohort) => cohort.count)));
    const required = enrollment(state) - expectedGraduates + otherQuotas + next.quota;
    if (required > campusCapacity(state)) return failure('다음 모집 인원을 수용할 공용 강의 공간이 부족합니다.');
    if (required > administrationCapacity(state)) return failure('다음 모집 인원을 감당할 행정 처리 정원이 부족합니다.');
  }
  if (options.some((key) => !validAmount(next[key]))) {
    return failure('월 예산은 백만 원 단위로 0 이상의 정수를 입력해 주세요.');
  }
  const count = enrollment(state, college) || next.quota;
  const increase = collegeCost(next, count) - collegeCost(college, count);
  if (increase > 0 && availableCash(state) < monthlyCosts(state).total + increase) {
    return failure('현금이 부족해 월 운영 예산을 늘릴 수 없습니다.');
  }
  Object.assign(college, next);
  return success;
}

export function openCollege(state, id) {
  if (!Object.hasOwn(COLLEGES, id) || state.colleges.some((college) => college.id === id)) {
    return failure('신설 가능한 단과대를 골라 주세요.');
  }
  if (state.campaignYear < 1) return failure('개교 이후에 단과대를 신설할 수 있습니다.');
  const quotas = sum(state.colleges.map((college) => college.quota));
  if (campusCapacity(state) - enrollment(state) - quotas < 50) {
    return failure('신입생 50명을 수용할 추가 강의 공간이 필요합니다.');
  }
  if (availableCash(state) < SETTINGS.launchCost) return failure('단과대 신설비가 부족합니다.');
  recordCapital(state, SETTINGS.launchCost);
  state.colleges.push(newCollege(id));
  notify(state, 'college', COLLEGES[id].name + ' 신설', '다음 입시부터 신입생을 모집합니다.');
  return success;
}

export function editTuition(state, amount) {
  if (!validAmount(amount)) return failure('월 등록금은 만 원 단위로 0 이상의 정수를 입력해 주세요.');
  state.tuition = amount;
  return success;
}

export function changeLoan(state, amount) {
  if (unlimitedFunds) return failure('무제한 자금 모드에서는 대출을 사용하지 않습니다.');
  if (!Number.isInteger(amount) || amount === 0) return failure('백만 원 단위의 금액을 입력해 주세요.');
  if (amount > 0 && state.debt + amount > SETTINGS.loanLimit) return failure('대출 한도를 넘었습니다.');
  if (amount < 0 && (-amount > state.debt || -amount > availableCash(state))) return failure('상환할 대출 잔액이나 현금이 부족합니다.');
  state.debt += amount;
  state.cash = round(state.cash + amount);
  return success;
}

function ventureState(state, id) {
  return state.ventures?.[id] ?? { budget: 0, months: 0 };
}

function ventureFacility(state, id) {
  const type = VENTURES[id].facility;
  if (finished(state, type).length) return { status: 'ready' };
  const construction = state.buildings.filter((building) => building.type === type);
  return construction.length
    ? { status: 'building', completionDay: Math.min(...construction.map((building) => building.completeDay)) }
    : { status: 'missing' };
}

export function alumniOutcomes(state) {
  const classes = state.reports.filter((report) => report.graduates > 0).slice(-5);
  const graduates = sum(classes.map((report) => report.graduates));
  if (!graduates) return { graduates: 0, employment: null, achievement: null, quality: 0 };
  const employment = sum(classes.map((report) => report.employed)) / graduates * 100;
  const graded = classes.filter((report) => Number.isFinite(report.achievement));
  const assessed = sum(graded.map((report) => report.graduates));
  const achievement = assessed
    ? sum(graded.map((report) => report.achievement * report.graduates)) / assessed : null;
  const quality = achievement === null ? employment : employment * .6 + achievement * .4;
  return { graduates, employment: round(employment), achievement: achievement === null ? null : round(achievement), quality };
}

export function hospitalFinances(state, ...levels) {
  const { facility, operatingCost, baseRevenue, revenuePerStudent, maxStudents } = VENTURES.hospital;
  const medicalCollege = state.colleges.find(({ id }) => id === FACILITIES[facility].requiresCollege);
  const students = medicalCollege ? enrollment(state, medicalCollege) : 0;
  const multiplier = sum(levels.map((level) => UPGRADE_LEVELS[level - 1].multiplier));
  const revenue = round(rules(state).revenue * (baseRevenue + Math.min(maxStudents, students) * revenuePerStudent) * multiplier);
  return { revenue, minCost: operatingCost.min * multiplier, maxCost: operatingCost.max * multiplier };
}

export function ventureProjection(state, id) {
  const venture = VENTURES[id];
  const { budget, months } = ventureState(state, id);
  const facility = ventureFacility(state, id);
  if (facility.status !== 'ready') {
    return { ...facility, budget, months, cost: 0, revenue: 0, normalRevenue: 0, badRevenue: 0,
      downturnChance: 0, lossChance: 0, active: false };
  }
  if (venture.operatingCost) {
    const hospitals = finished(state, venture.facility);
    const finances = hospitalFinances(state, ...hospitals.map((hospital) => hospital.level ?? 1));
    return { ...facility, ...finances, budget: 0, months: 0, cost: (finances.minCost + finances.maxCost) / 2,
      normalRevenue: finances.revenue,
      badRevenue: 0, downturnChance: 0, lossChance: 0, active: false };
  }
  const maturity = Math.min(1, (months + 1) / 12);
  const alumni = id === 'alumni' ? alumniOutcomes(state) : null;
  const reach = id === 'extension' ? Math.min(1, enrollment(state) / 1100) :
    id === 'partnership' ? partnershipReach(state) :
      Math.min(1, alumni.graduates / 1000) * Math.max(0, (alumni.quality - 35) / 65);
  const effectiveBudget = Math.min(40, budget) +
    Math.min(35, Math.max(0, budget - 40)) * .40 + Math.max(0, budget - 75) * .16;
  const normalRevenue = round(rules(state).revenue * (alumni ? reach * (62 + effectiveBudget * maturity * 2.5) :
    effectiveBudget * (.36 + maturity * (.79 + reach * 1.75))));
  const downturnChance = budget > 0 ? venture.downturnChance : 0;
  const badRevenue = round(Math.min(normalRevenue * .45, budget * .75));
  const revenue = round(normalRevenue * (1 - downturnChance) + badRevenue * downturnChance);
  const lossChance = budget > normalRevenue ? 1 : downturnChance;
  return { ...facility, budget, cost: budget, revenue, normalRevenue, badRevenue, downturnChance, lossChance, months,
    active: budget > 0 };
}

export function editVenture(state, id, budget) {
  const venture = Object.hasOwn(VENTURES, id) ? VENTURES[id] : null;
  if (venture?.operatingCost) return failure('대학병원은 준공 후 자동 운영되며 월 운영비는 정산 때 결정됩니다.');
  if (!venture || !validAmount(budget)) {
    return failure('사업 예산은 백만 원 단위로 0 이상의 정수를 입력해 주세요.');
  }
  if (ventureFacility(state, id).status !== 'ready') {
    return failure(FACILITIES[VENTURES[id].facility].name + '이(가) 준공된 뒤 사업 예산을 편성할 수 있습니다.');
  }
  const project = ventureState(state, id);
  const increase = budget - project.budget;
  if (increase > 0 && availableCash(state) < monthlyCosts(state).total + increase) return failure('사업 예산을 늘릴 현금이 부족합니다.');
  (state.ventures ??= {})[id] = { ...project, budget };
  return success;
}

export function collegeCost(college, count) {
  return round(sum(options.map(key => college[key])) * count / 100);
}

export function upkeep(state, amount) {
  return round(amount * rules(state).upkeep);
}

export function monthlyCosts(state, ventureCosts = sum(Object.keys(VENTURES).map((id) => ventureProjection(state, id).cost))) {
  const staff = round(rules(state).staff * (state.campaignYear
    ? round(27 + sum(state.colleges.map((college) => COLLEGES[college.id].cost)) + enrollment(state) * SETTINGS.studentStaffCost)
    : 15 + state.colleges.length * 3));
  const facilities = sum(state.buildings.filter((building) => building.completeDay <= state.day)
    .map((building) => upkeep(state, facilityBenefits(building, state.day).upkeep)));
  const programs = round(sum(state.colleges.map(c => collegeCost(c, enrollment(state, c)))));
  const interest = round(state.debt * rules(state).interest / 12);
  return { staff, facilities, programs, interest, ventureCosts, total: staff + facilities + programs + interest + ventureCosts };
}

function monthlyAccounting(state) {
  const partnership = partnershipActivity(state);
  const { current } = state;
  const income = enrollment(state) * state.tuition / 100;
  const ventures = current.ventures ??= {};
  let ventureRevenue = 0;
  let ventureCosts = 0;
  for (const id of Object.keys(VENTURES)) {
    const forecast = ventureProjection(state, id);
    if (forecast.status !== 'ready') continue;
    const { budget, months, minCost, maxCost } = forecast;
    const cost = minCost === undefined ? forecast.cost :
      round(minCost + (maxCost - minCost) * nextRandom(state, 'hospitalRng'));
    const downturn = forecast.active && nextRandom(state, 'financeRng') < forecast.downturnChance;
    const revenue = downturn ? forecast.badRevenue : forecast.normalRevenue;
    if (revenue || cost) {
      const record = ventures[id] ?? { revenue: 0, cost: 0 };
      ventures[id] = { revenue: round(record.revenue + revenue), cost: round(record.cost + cost) };
      (state.ventureResults ??= {})[id] = { day: state.day, revenue, cost, downturn };
    }
    if (budget || months) {
      (state.ventures ??= {})[id] = { budget, months: budget ? Math.min(12, months + 1) : Math.max(0, months - 1) };
    }
    ventureRevenue += revenue;
    ventureCosts += cost;
  }
  const costs = monthlyCosts(state, ventureCosts);
  current.ventureRevenue = round((current.ventureRevenue ?? 0) + ventureRevenue);
  current.ventureCosts = round((current.ventureCosts ?? 0) + costs.ventureCosts);
  current.tuition = round(current.tuition + income);
  current.revenue = round(current.revenue + income + ventureRevenue);
  for (const key of ['staff', 'facilities', 'programs', 'interest']) current[key] = round(current[key] + costs[key]);
  current.spending = round(current.spending + costs.total);
  const previousCash = state.cash;
  if (!unlimitedFunds) state.cash = round(state.cash + income + ventureRevenue - costs.total);
  if (previousCash >= 0 && availableCash(state) < 0) {
    notify(state, 'finance', '운영 자금 부족', '부족액 ' + -state.cash + '백만 원 · 예산을 줄이거나 대출을 신청하세요.');
  }
  if (!state.campaignYear) return;
  const students = enrollment(state);
  const common = students && campusSatisfaction(state, students);
  for (const c of state.colleges) {
    const effects = investmentEffects(state, c, partnership);
    accumulateResearch(c, effects);
    if (!enrollment(state, c)) continue;
    const { total = 0, months = 0 } = c.satisfaction ?? {};
    c.satisfaction = { total: round(total + collegeSatisfaction(state, common, c, effects).score), months: months + 1 };
    for (const cohort of c.cohorts) {
      const components = cohort.components ??= {};
      for (const [key, value] of Object.entries(effects.jobs)) components[key] = (components[key] ?? 0) + value;
      cohort.study = (cohort.study ?? 64 * cohort.months) + effects.study;
      cohort.months++;
    }
  }
}

function partnershipReach(state) {
  const papers = sum((state.researchTerms ?? []).slice(-2).flatMap(t => t.rows.map(r => r.publications)));
  return Math.min(1, papers / 120);
}

export function partnershipActivity(state) {
  const { budget, months } = ventureState(state, 'partnership');
  if (!budget || ventureFacility(state, 'partnership').status !== 'ready') return 0;
  return partnershipReach(state) * Math.min(1, (months + 1) / 12) * Math.min(1, budget / 40);
}

function programStrength(state, c, activity) {
  const linked = ['business', 'engineering', 'information'].includes(c.id);
  return c.program / (c.program + 8) * rules(state).program * (linked ? 1 + activity * .15 : 1);
}

// All student budgets are in 10,000 won. The ledger uses millions of won.
export function investmentEffects(state, c, activity = partnershipActivity(state)) {
  const spec = COLLEGES[c.id];
  const track = TRACKS[spec.track];
  const strength = programStrength(state, c, activity);
  const support = supportImpact(c.support);
  const count = enrollment(state, c);
  const students = Math.max(1, enrollment(state));
  const library = libraryEffects(state);
  const labs = facilityStrength(state, c.id);
  const seats = Math.min(10, campusCapacity(state) / Math.max(students, 180) * 4);
  const overload = Math.max(0, 1 - administrationCapacity(state) / students);
  const study = limit(56 + seats + support * 3 + strength * track.study * 30 + library.learning - overload * 24, 0, 100);
  const room = 99 - 46 * spec.careers;
  const jobs = {
    program: room * .4 * Math.min(1, strength * track.jobs),
    study: room * .2 * Math.min(1, study / 95),
    facilities: room * .15 * Math.min(1, labs / 3),
    partnership: room * .15 * activity,
    reputation: room * .1 * Math.min(1, (universityCount(state) - currentRank(state)) / (universityCount(state) - 3)),
  };
  const researchCost = round(c.research * count / 100);
  const papers = count ? (1 + Math.min(6, labs) * 1.5 + 2.5 * Math.sqrt(researchCost) + 4 * strength * track.papers)
    * spec.research * (1 + library.research / 100) * (1 + activity * .15) * rules(state).research : 0;
  return { jobs, study, papers, researchCost, cost: collegeCost(c, count),
    support: round(SATISFACTION.support * support), happiness: round(track.happiness * Math.min(1, strength)) };
}

function accumulateResearch(college, effects, months = 1) {
  const term = college.term ??= { papers: 0, investment: 0 };
  term.papers += months * effects.papers / 6;
  term.investment = round(term.investment + months * effects.researchCost);
}

export function researchForecast(state, c) {
  const date = gameDate(state.day);
  const monthsLeft = [2,8].includes(date.month) && gameDate(state.day + 1).day === 1
    ? 6 : 5 - (date.month + 9) % 6;
  return Math.round((c.term?.papers ?? 0) + investmentEffects(state, c).papers * monthsLeft / 6);
}

function evaluateResearch(state, term) {
  const rows = state.colleges.map((college) => {
    const labs = facilityStrength(state, college.id);
    const papers = Math.round(college.term?.papers ?? 0);
    const investment = college.term?.investment ?? 0;
    delete college.term;
    const grant = round(Math.min(papers, 14) * (2.55 + labs * .32) + Math.max(0, papers - 14) * 1.20);
    college.publications += papers;
    college.annualPublications += papers;
    college.grants = round(college.grants + grant);
    state.current.grants = round(state.current.grants + grant);
    state.current.revenue = round(state.current.revenue + grant);
    if (!unlimitedFunds) state.cash = round(state.cash + grant);
    return { id: college.id, publications: papers, grants: grant, investment };
  });
  (state.researchTerms ??= []).push({ year: state.campaignYear, term, rows });
}

function educationScore(state) {
  const learners = enrollment(state);
  const activity = partnershipActivity(state);
  const programs = sum(state.colleges.map(c => enrollment(state, c) * programStrength(state, c, activity)
    * TRACKS[COLLEGES[c.id].track].education)) / Math.max(1, learners);
  const labs = sum(state.buildings.filter((building) => FACILITIES[building.type].college && building.completeDay <= state.day)
    .map((building) => facilityBenefits(building, state.day).strength));
  const space = Math.min(26, campusCapacity(state) / Math.max(learners, 180) * 13);
  const housing = Math.min(12, residentCapacity(state) / Math.max(learners, 150) * 28);
  const overload = Math.max(0, 1 - Math.min(campusCapacity(state), administrationCapacity(state)) / Math.max(learners, 1));
  const recruitmentPressure = admissionOutlook(state, true).pressure;
  return Math.round(limit(34 + space + labs * 3 + programs * 18 + housing + libraryEffects(state).education -
    overload * 28 - recruitmentPressure * 8, 0, 100));
}

function cohortAchievement(cohort) {
  return cohort.months ? (cohort.study ?? 64 * cohort.months) / cohort.months : 64;
}

export function studentAchievement(state, college = null) {
  const cohorts = (college ? [college] : state.colleges).flatMap((item) => item.cohorts);
  const students = sum(cohorts.map((cohort) => cohort.count));
  return students ? round(sum(cohorts.map((cohort) => cohortAchievement(cohort) * cohort.count)) / students) : null;
}

function amenityContributions(state) {
  return AMENITIES.map((type) => ({
    type, points: round(sum(finished(state, type).map((building) => facilityBenefits(building, state.day).preference)
      .sort((a, b) => b - a).map((value, index) => value * .55 ** index))),
  }));
}

const supportImpact = (budget) => budget / (budget + 5);

function campusSatisfaction(state, students) {
  return {
    base: SATISFACTION.base,
    teaching: round(SATISFACTION.teaching * Math.min(1, campusCapacity(state) / students)),
    administration: round(SATISFACTION.administration * Math.min(1, administrationCapacity(state) / students)),
    housing: round(SATISFACTION.housing * Math.min(1, residentCapacity(state) / (students * SATISFACTION.housingTarget))),
    amenities: round(Math.min(SATISFACTION.amenities, sum(amenityContributions(state).map((item) => item.points)))),
  };
}

function collegeSatisfaction(state, common, college, effects = investmentEffects(state, college)) {
  const { support, happiness } = effects;
  return { ...common, support, happiness, score: round(limit(sum(Object.values(common)) + support + happiness, 0, 100)) };
}

export function studentSatisfaction(state, college = null) {
  const students = enrollment(state);
  if (!students || (college && !enrollment(state, college))) return { score: null };
  const common = campusSatisfaction(state, students);
  if (college) return collegeSatisfaction(state, common, college);
  const weighted = sum(state.colleges.map((item) => collegeSatisfaction(state, common, item).score * enrollment(state, item)));
  return { score: round(weighted / students) };
}

export function studentRetention(college) {
  const { total = 0, months = 0 } = college.satisfaction ?? {};
  const average = months ? round(total / months) : null;
  const eligible = sum(college.cohorts.filter((cohort) => cohort.years < 3).map((cohort) => cohort.count));
  const withdrawalRate = average === null || average >= SATISFACTION.safeScore ? 0 :
    average >= SATISFACTION.highRiskScore ? SATISFACTION.withdrawalRate : SATISFACTION.highWithdrawalRate;
  return { average, eligible, expectedWithdrawals: Math.round(eligible * withdrawalRate) };
}

function applyWithdrawals(college, { expectedWithdrawals, eligible }) {
  if (expectedWithdrawals === 0) return;
  const shares = college.cohorts.map((cohort) => {
    const numerator = cohort.count * expectedWithdrawals;
    return { cohort, count: Math.floor(numerator / eligible), remainder: numerator % eligible };
  });
  const unassigned = expectedWithdrawals - sum(shares.map((share) => share.count));
  shares.sort((a, b) => b.remainder - a.remainder);
  for (const [index, share] of shares.entries()) {
    share.cohort.count -= share.count + Number(index < unassigned);
  }
  college.cohorts = college.cohorts.filter((cohort) => cohort.count > 0);
}

function exteriorPreference(state) {
  const counts = new Map();
  for (const building of state.buildings) {
    const { exterior } = building;
    if (!EXTERIORS[exterior]?.preference || !canChangeExterior(state, building)) continue;
    counts.set(exterior, (counts.get(exterior) ?? 0) + 1);
  }
  const styles = [...counts].map(([style, count]) => ({
    style, count, points: round((count - 1) * EXTERIOR_COMBO_POINTS),
  }));
  return {
    exterior: round(sum(styles.map(({ style, count }) => EXTERIORS[style].preference * count))),
    exteriorCombo: round(sum(styles.map(({ points }) => points))),
    exteriorCombos: styles.filter(({ points }) => points > 0),
  };
}

// admit() calculates every college's preference before appending the new intake.
function previousAdmissionPoints(row) {
  if (!row?.quota) return 0;
  const { average, fillPercent } = ADMISSION_PREFERENCE;
  const points = (value, rule) => limit((value - rule.baseline) / rule.step, -rule.cap, rule.cap);
  const score = Number.isFinite(row.avgScore) ? points(row.avgScore, average) : 0;
  return round(score + points(100 * row.enrolled / row.quota, fillPercent));
}

export function studentPreference(state, college = null) {
  const base = 39;
  const quality = (educationScore(state) - 45) * 0.25;
  const housing = Math.min(16, residentCapacity(state) / Math.max(220, enrollment(state)) * 26);
  const supportFor = (item) => 15 * supportImpact(item.support);
  const support = college ? supportFor(college) : sum(state.colleges.map(supportFor)) / state.colleges.length;
  const tuition = (TUITION.defaultAmount - state.tuition) * TUITION.preferencePointsPerUnit;
  const facilities = amenityContributions(state);
  const amenities = sum(facilities.map((item) => item.points));
  const exterior = exteriorPreference(state);
  const last = state.admissions.at(-1);
  const admissionFor = item => previousAdmissionPoints(last?.rows.find(row => row.id === item.id));
  const admission = college ? admissionFor(college) : round(sum(state.colleges.map(admissionFor)) / state.colleges.length);
  const raw = base + quality + housing + support + tuition + admission + amenities + exterior.exterior + exterior.exteriorCombo;
  const score = round(limit(raw - Math.max(0, raw - 72) * .42, 0, 100));
  return { score, base, quality: round(quality), housing: round(housing), support: round(support),
    tuition, admission, difficulty: round(score - raw), amenities, facilities, ...exterior };
}

function admit(state) {
  const outlook = admissionOutlook(state);
  let remaining = outlook.available;
  let remainingQuotas = outlook.planned;
  const reputation = (universityCount(state) - currentRank(state)) / (universityCount(state) - 1);
  const quality = educationScore(state);
  const preferences = state.colleges.map((college) => studentPreference(state, college));
  const rows = state.colleges.map((college, index) => {
    const quota = Math.min(college.quota, quotaLimit(state, college.id));
    const spots = remainingQuotas > 0 ? Math.min(quota, Math.round(remaining * quota / remainingQuotas)) : 0;
    remainingQuotas -= quota;
    const appeal = COLLEGES[college.id].appeal;
    const preference = preferences[index];
    const pool = Math.round((appeal * .61 + quality * .26 + reputation * 29.7 +
      preference.amenities * .5 + (nextRandom(state) - .5) * 12) *
      (1 + .3 * supportImpact(college.support)) * rules(state).applicants);
    const applicantScores = Array.from({ length: pool }, () => Math.round(limit(
      38 + quality * 0.24 + reputation * 14.3 + nextRandom(state) * 39, 0, 100))).sort((a, b) => b - a);
    const accepted = [];
    const yieldRate = limit(0.53 + reputation * 0.209 + (preference.score - 45) * 0.01 - outlook.pressure * .16, 0.25, 0.95);
    let enrolled = 0;
    for (const score of applicantScores) {
      if (enrolled >= spots) break;
      accepted.push(score);
      if (nextRandom(state) < yieldRate) enrolled++;
    }
    if (enrolled) {
      college.cohorts.push({ count: enrolled, years: 0, components: {}, months: 0 });
      remaining -= enrolled;
    }
    return { id: college.id, quota, applicants: pool, offers: accepted.length, enrolled,
      preference: preference.score, registrationChance: round(yieldRate * 100),
      avgScore: accepted.length ? round(sum(accepted) / accepted.length) : null,
      minScore: accepted.at(-1) ?? null };
  });
  state.admissions.push({ year: state.campaignYear, rows, outlook });
  const enrolled = sum(rows.map((row) => row.enrolled));
  notify(state, 'admission', state.campaignYear + '년차 입시 결과', '신입생 ' + enrolled + '명이 등록했습니다.');
}

function graduate(state) {
  for (const college of state.colleges) {
    college.graduated = 0;
    college.hired = 0;
    let achievement = 0;
    const breakdown = {};
    for (const cohort of college.cohorts) {
      cohort.years++;
      if (cohort.years < 4) continue;
      const base = 46 * COLLEGES[college.id].careers;
      const parts = { base };
      for (const [key, total] of Object.entries(cohort.components ?? {})) parts[key] = total / Math.max(1, cohort.months);
      for (const [key, value] of Object.entries(parts)) breakdown[key] = (breakdown[key] ?? 0) + value * cohort.count;
      const employment = limit(sum(Object.values(parts)), 0, 99);
      college.graduated += cohort.count;
      college.hired += Math.round(cohort.count * employment / 100);
      achievement += cohortAchievement(cohort) * cohort.count;
    }
    college.cohorts = college.cohorts.filter((cohort) => cohort.years < 4);
    college.employmentParts = Object.fromEntries(Object.entries(breakdown).map(([k,v]) => [k, round(v / college.graduated)]));
    college.employment = college.graduated ? Math.min(99, Math.round(college.hired / college.graduated * 100)) : null;
    college.graduateAchievement = college.graduated ? round(achievement / college.graduated) : null;
  }
}

// Only annual settlement draws randomness. Reading a ranking never changes future events.
function rivalInvestments(state) {
  const last = state.reports.at(-1);
  const active = (last?.investments ?? []).filter(project => state.campaignYear < project.end);
  if (!last || nextRandom(state, 'rivalRng') >= rules(state).investmentChance) return active;
  const candidates = last.rankings.filter(entry => entry.rank > 25 && entry.id.startsWith('rival-') &&
    !active.some(project => project.id === entry.id));
  if (!candidates.length) return active;
  const winner = candidates[Math.floor(nextRandom(state, 'rivalRng') * candidates.length)];
  const start = state.campaignYear;
  const peak = start + Math.ceil(10 / rules(state).growth) - 1;
  active.push({ id: winner.id, from: winner.rank, start, peak, end: peak + 20,
    target: round(92 + nextRandom(state, 'rivalRng') * 5) });
  return active;
}

function universityRankings(score, year, level, investments = []) {
  return [
    { id: 'player', name: '우리 대학', score },
    ...RIVALS.map(([name, base], i) => {
      const id = 'rival-' + i;
      const progress = 1 - Math.exp(-year * level.growth / (31 + i % 5 * 7));
      const gain = Math.min(16, (99.1 - base) * .90) * progress;
      const investmentCycle = Math.sin(year * .31 + i * 1.7) * (i < 4 ? .75 : 1.6);
      const normal = base + gain + investmentCycle;
      const project = investments.find(item => item.id === id);
      // Build up gradually, hold the gain for five years, then let it decay over fifteen.
      const weight = project ? Math.min(1, (year - project.start + 1) / (project.peak - project.start + 1),
        (project.end - year) / 15) : 0;
      const boost = project ? Math.max(0, project.target - normal) * weight : 0;
      return { id, name, score: round(limit(normal + boost + level.rival, 0, 99.8)) };
    }),
  ].sort((a, b) => b.score - a.score).map((entry, index) => ({ ...entry, rank: index + 1 }));
}

// Annual reports are the source of truth, including saves from before world rankings.
export function worldRankingProgress(state) {
  let streak = 0, unlockedYear = null, previousYear;
  for (const { year, rank } of state.reports) {
    if (year !== previousYear + 1 || rank !== 1) streak = 0;
    if (rank === 1) streak++;
    if (streak === SETTINGS.worldUnlockYears && unlockedYear === null) unlockedYear = year;
    previousYear = year;
  }
  return { streak, unlockedYear };
}

function worldStandings(reports, report, unlockedYear) {
  // All domestic universities start with the same international reputation.
  // Only prior seasons in the world competition count toward the rolling bonus.
  const bonuses = new Map();
  for (const past of reports) {
    if (past.year < unlockedYear || past.year >= report.year ||
        report.year - past.year > SETTINGS.worldHistoryYears) continue;
    for (const entry of past.rankings.slice(0, SETTINGS.worldPodiumPoints.length)) {
      const points = SETTINGS.worldPodiumPoints[entry.rank - 1] ?? 0;
      bonuses.set(entry.id, (bonuses.get(entry.id) ?? 0) + points);
    }
  }
  const domestic = report.rankings.map(entry => {
    const reputation = SETTINGS.worldBaseReputation + (bonuses.get(entry.id) ?? 0);
    return { ...entry, country: '대한민국', domesticScore: entry.score, reputation,
      score: round(entry.score * SETTINGS.worldScoreWeight + reputation) };
  });
  const overseas = WORLD_RIVALS.map(([name, country, base], i) => {
    const cycle = Math.sin(report.year * .53 + i * 1.73) * (.18 + (i % 10) * .045);
    return { id: 'world-' + i, name, country, score: round(base + cycle) };
  });
  return [...domestic, ...overseas]
    .sort((a, b) => b.score - a.score)
    .map((entry, index) => ({ ...entry, rank: index + 1 }));
}

export function worldRankingRows(state) {
  const { unlockedYear } = worldRankingProgress(state);
  if (unlockedYear === null) return [];
  const last = state.reports.at(-1), previous = state.reports.at(-2);
  const prior = new Map(previous && previous.year >= unlockedYear && previous.year === last.year - 1
    ? worldStandings(state.reports, previous, unlockedYear).map(entry => [entry.id, entry.rank]) : []);
  return worldStandings(state.reports, last, unlockedYear).map(entry => ({ ...entry,
    change: prior.has(entry.id) ? prior.get(entry.id) - entry.rank : null }));
}

export function universityCount(state) {
  return state.universityCount ?? UNIVERSITY_COUNT;
}

export function currentRank(state) {
  return state.reports.at(-1)?.rank ?? universityCount(state);
}

export function rankingRows(state) {
  const rankings = state.reports.at(-1)?.rankings ?? universityRankings(0, 0, rules(state));
  return state.universityCount ? (state.reports.length ? rankings : []) : rankings.filter((entry) => entry.rank <= 9 || entry.id === 'player');
}

export function campaignAssessment(reports) {
  const cutoff = SETTINGS.campaignYears;
  const report = reports.find((item) => item.year === cutoff);
  if (!report) return null;
  const balances = Array.from({ length: SETTINGS.profitYears }, (_, i) =>
    reports.find((item) => item.year === cutoff - (SETTINGS.profitYears - i - 1))?.balance ?? 0);
  const rankPassed = report.rank <= SETTINGS.targetRank;
  const topYears = reports.filter((item) => item.year > cutoff - SETTINGS.rankWindow &&
    item.year <= cutoff && item.rank <= SETTINGS.targetRank).length;
  const sustainedRankPassed = topYears >= SETTINGS.topRankYears;
  const scoresPassed = ['education', 'research', 'employment'].every((key) => report.scores[key] >= SETTINGS.targetScore);
  const profitPassed = balances.every((balance) => balance > 0);
  return { report, balances, rankPassed, topYears, sustainedRankPassed, scoresPassed, profitPassed,
    passed: rankPassed && sustainedRankPassed && scoresPassed && profitPassed };
}

export function researchScore(average) {
  return Math.min(100, Math.round(SETTINGS.researchBase + average * SETTINGS.researchPointsPerPaper));
}

export function researchAssessment(reports, currentPublications) {
  const recent = reports.slice(-(SETTINGS.researchWindow - 1)).map((report) =>
    report.publications ?? sum((report.colleges ?? []).map((college) => college.publications)));
  return round(sum([...recent, currentPublications]) / (recent.length + 1));
}

function annualReview(state) {
  const retention = state.colleges.map(studentRetention);
  graduate(state);
  const collegeResults = state.colleges.map((college, index) => {
    const outlook = retention[index];
    applyWithdrawals(college, outlook);
    delete college.satisfaction;
    return { id: college.id, publications: college.annualPublications, graduates: college.graduated,
      employment: college.employment, achievement: college.graduateAchievement,
      satisfaction: outlook.average, withdrawals: outlook.expectedWithdrawals };
  });
  const withdrawals = sum(collegeResults.map((college) => college.withdrawals));
  const graduates = sum(state.colleges.map((college) => college.graduated));
  const employed = sum(state.colleges.map((college) => college.hired));
  const publications = sum(state.colleges.map((college) => college.annualPublications));
  const researchAverage = researchAssessment(state.reports, publications);
  const core = state.buildings.filter((building) => building.completeDay <= state.day &&
    ['main', 'hall', 'administration', 'library'].includes(building.type));
  const condition = core.length ? sum(core.map((building) => facilityCondition(building, state.day))) / core.length : 100;
  const scores = {
    education: Math.round(educationScore(state) * (.5 + .005 * condition)),
    research: researchScore(researchAverage),
    employment: graduates ? Math.min(99, Math.round(employed / graduates * 100)) : 0,
  };
  const score = round(sum(Object.values(scores)) / 3);
  const balance = round(state.current.revenue - state.current.spending);
  const report = { year: state.campaignYear, scores, score, graduates, employed, withdrawals, publications, researchAverage,
    achievement: graduates ? round(sum(state.colleges.map((college) => college.graduateAchievement * college.graduated)) /
      graduates) : null,
    balance, cash: state.cash, debt: state.debt, accounts: { ...state.current },
    colleges: collegeResults,
  };
  if (state.universityCount) {
    state.pendingReport = report;
    return;
  }
  const investments = rivalInvestments(state);
  finishReport(state, report, universityRankings(score, state.campaignYear, rules(state), investments), investments);
}

// All campuses finish February before any campus can admit the next class.
export function finishLeagueYear(players) {
  const first = players[0].state;
  const investments = rivalInvestments(first);
  const rivals = universityRankings(0, first.campaignYear, rules(first), investments).filter(e => e.id !== 'player');
  const entries = players.map(({ id, name, state }) => ({ id, name, score: state.pendingReport.score }));
  const rows = [...entries, ...rivals].sort((a,b) => b.score - a.score || a.id.localeCompare(b.id));
  let rank = 1;
  rows.forEach((row,i) => {
    if (i && row.score !== rows[i-1].score) rank = i + 1;
    row.rank = rank;
  });
  for (const { id, state } of players) {
    state.rivalRng = first.rivalRng;
    finishReport(state, state.pendingReport, rows.map(e => e.id === id ? { ...e, id: 'player' } : e), investments);
    delete state.pendingReport;
  }
}

function finishReport(state, report, rankings, investments) {
  const rank = rankings.find(e => e.id === 'player').rank;
  state.reports.push({ ...report, rank, rankings, investments });
  notify(state, 'report', state.campaignYear + '년차 대학평가', '종합 ' + rank + '위 · 연례 결산을 확인해 주세요.');
  if (rank === 1 && worldRankingProgress(state).unlockedYear === state.campaignYear) {
    notify(state, 'report', '세계 대학평가 해금', '국내 ' + SETTINGS.worldUnlockYears +
      '년 연속 1위를 달성했습니다. 대학평가에서 세계 순위를 확인하세요.');
  }
  for (const college of state.colleges) college.annualPublications = 0;
  if (!state.universityCount && state.campaignYear === SETTINGS.campaignYears) state.reviewPending = true;
}

export function advanceDays(state, count) {
  for (let i = 0; i < count && !state.migration && !state.reviewPending; i++) {
    state.day++;
    const date = gameDate(state.day);
    for (const building of state.buildings.filter((item) => item.completeDay === state.day)) {
      notify(state, 'construction', FACILITIES[building.type].name + ' 준공', '이제 시설을 사용할 수 있습니다.');
    }
    for (const building of state.buildings.filter((item) => item.upgrade?.completeDay === state.day)) {
      building.level = building.upgrade.level;
      delete building.upgrade;
      notify(state, 'construction', FACILITIES[building.type].name + ' Lv.' + building.level + ' 업그레이드 완료',
        '향상된 시설 효과와 유지비가 적용됩니다.');
      if (building.type === 'main' && building.level === SECOND_CAMPUS_LEVEL) {
        notify(state, 'campus', '제2캠퍼스 개방', '캠퍼스 지도에서 제2캠퍼스로 이동해 시설을 건설할 수 있습니다.');
      }
    }
    for (const building of state.buildings.filter((item) => item.maintenance?.completeDay === state.day)) {
      building.conditionDay = state.day;
      delete building.maintenance;
      notify(state, 'construction', FACILITIES[building.type].name + ' 보수 완료', '시설 상태가 100%로 회복되었습니다.');
    }
    if (date.day === 1) {
      if (date.month === 3) {
        state.campaignYear++;
        state.current = newLedger();
        admit(state);
      }
      monthlyAccounting(state);
    }
    const tomorrow = gameDate(state.day + 1);
    if (state.campaignYear && tomorrow.day === 1) {
      if (date.month === 8) evaluateResearch(state, 1);
      if (date.month === 2) evaluateResearch(state, 2);
      if (date.month === 2) annualReview(state);
    }
  }
  return state;
}

export function continueCampaign(state) {
  if (state.reviewPending) state.campaignReviewed = true;
  state.reviewPending = false;
}
