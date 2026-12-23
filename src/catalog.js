export const GRID = { width: 12, height: 8 };
const expansionReach = [4, 6, 8, 10, 12];
export const CAMPUS_EXPANSION = {
  size: 2, cost: 60, reach: expansionReach,
  min: -expansionReach.at(-1),
  width: GRID.width + expansionReach.at(-1), height: GRID.height + expansionReach.at(-1),
};
export const PAVING = {
  walk: { name: '보행로', cost: 1 },
  road: { name: '차도', cost: 3 },
  streetlight: { name: '가로등', cost: 0, decoration: true },
  banner: { name: '휘장', cost: 0, decoration: true },
};
export const SECOND_CAMPUS_LEVEL = 4;
export const UPGRADE_LEVELS = [
  { multiplier: 1, costRate: 0, durationRate: 0 },
  { multiplier: 1.5, costRate: 0.55, durationRate: 0.5 },
  { multiplier: 2, costRate: 0.8, durationRate: 0.75 },
  { multiplier: 2.5, costRate: 1.2, durationRate: 1 },
  { multiplier: 3, costRate: 1.7, durationRate: 1.25 },
];
export const AMENITIES = ['welfare', 'lake', 'garden', 'forest', 'plaza', 'flowerbed', 'union'];
export const DEFAULT_EXTERIOR = 'concrete';
export const EXTERIOR_COMBO_POINTS = .1;
export const EXTERIORS = {
  concrete: { name: '콘크리트형', shape: '엇갈린 테라스 · 깊은 현관 · 옥상 정원', costPerTile: 0, preference: 0,
    walls: ['#a6a49e', '#787b7d', '#b8b6ad'], roof: ['#727678', '#555c60', '#8e9290'] },
  glass: { name: '유리형', shape: '직선형 유리 외벽 · 은빛 창틀 · 평지붕', costPerTile: 10, preference: .1,
    walls: ['#89a9b8', '#7294a5', '#b9cfd7'], roof: ['#9bb5bf', '#809eac', '#91acb6'] },
  brick: { name: '벽돌형', shape: '쌍박공 · 원형 창 · 벽돌 굴뚝', costPerTile: 20, preference: .2,
    walls: ['#aa6954', '#854f3d', '#c68b6b'], roof: ['#86483c', '#63342e', '#a06149'] },
  stone: { name: '석조형', shape: '아치 현관 · 석탑 · 사면 경사지붕', costPerTile: 30, preference: .3,
    walls: ['#dfd0b1', '#ac9a80', '#eee2c8'], roof: ['#5c5d66', '#3f414a', '#747782'] },
};
export const FACILITY_GROUPS = {
  teaching: '공용 강의',
  administration: '행정',
  college: '단과대 전용',
  academic: '학습·연구',
  housing: '주거',
  welfare: '학생 복지',
  venture: '수익 사업 시설',
  transport: '교통 시설',
  landscape: '조경',
};
export const LIBRARY_EFFECT = { research: 20, learning: 6, education: 4, maximumStrength: 3 };
export const SETTINGS = {
  startYear: 2027,
  cash: 9500,
  constructionMultiplier: 5,
  constructionStep: 10,
  constructionStepPercent: 10,
  loanLimit: 1000,
  annualInterest: 0.06,
  baseQuota: 60,
  launchCost: 210,
  campaignYears: 100,
  targetRank: 3,
  worldUnlockYears: 3,
  researchBase: 12,
  researchPointsPerPaper: .55,
  worldScoreWeight: .8,
  worldBaseReputation: 8,
  worldHistoryYears: 12,
  worldPodiumPoints: [1, .75, .5],
  targetScore: 85,
  profitYears: 3,
  rankWindow: 10,
  topRankYears: 7,
  studentStaffCost: .24,
  researchWindow: 5,
};

// Monthly tuition amounts are in units of ten thousand won per student.
export const TUITION = { defaultAmount: 57, preferencePointsPerUnit: .5 };
export const ADMISSION_PREFERENCE = {
  average: { baseline: 75, step: 5, cap: 5 },
  fillPercent: { baseline: 70, step: 10, cap: 3 },
};

export const FACILITY_AGE = { graceDays: 8 * 365, wearPerYear: 4, minimum: 55 };
export const SATISFACTION = {
  base: 40, teaching: 20, administration: 15, housing: 10, housingTarget: .4, support: 15, amenities: 10,
  safeScore: 70, highRiskScore: 60, withdrawalRate: .05, highWithdrawalRate: .10,
};

export const VENTURES = {
  extension: { name: '평생교육 사업', facility: 'extensionCenter', driver: '재학생 규모', downturnChance: .15 },
  partnership: { name: '산학협력 사업', facility: 'partnershipCenter', driver: '최근 논문 실적', downturnChance: .20 },
  alumni: { name: '동문·발전기금', facility: 'alumniCenter', driver: '졸업생 수·취업률·학업 성취도', downturnChance: .15 },
  hospital: { name: '대학병원 진료', facility: 'hospital', driver: '병원 레벨·의과대 재학생 수',
    operatingCost: { min: 25, max: 40 }, baseRevenue: 45, revenuePerStudent: .20, maxStudents: 200 },
};

export const DIFFICULTIES = {
  easy: { name: '쉬움', cash: 15000, build: .8, upkeep: .8, staff: .85, research: 1.2, program: 1.2,
    revenue: 1.2, applicants: 1.2, interest: .03, rival: -3, growth: .65, investmentChance: .08 },
  hard: { name: '어려움', cash: SETTINGS.cash, build: 1, upkeep: 1, staff: 1, research: 1, program: 1,
    revenue: 1, applicants: 1, interest: SETTINGS.annualInterest, rival: 0, growth: 1, investmentChance: .12 },
  impossible: { name: '불가능', cash: 7000, build: 1.15, upkeep: 1.2, staff: 1.15, research: .9, program: .9,
    revenue: .85, applicants: .85, interest: .09, rival: .5, growth: 1.35, investmentChance: .16 },
};

export const TRACKS = {
  research: { name: '연구형', focus: '논문 생산', papers: 1.8, jobs: .7, study: 1, education: .9, happiness: 0 },
  career: { name: '취업형', focus: '취업 역량', papers: .6, jobs: 1.6, study: .8, education: .8, happiness: 0 },
  teaching: { name: '교육형', focus: '학업·만족도', papers: .8, jobs: 1, study: 1.6, education: 1.5, happiness: 5 },
};

export const COLLEGES = {
  humanities: { track: 'research', name: '인문대', category: '언어·문화', facility: '인문관', program: '인문학 연구 펠로십', appeal: 64, research: 1.05, careers: 0.92, cost: 7, color: '#9d6850' },
  social: { track: 'teaching', name: '정경대', category: '정치·경제', facility: '정경관', program: '지역사회 조사', appeal: 69, research: 1.04, careers: 1.00, cost: 7, color: '#986352' },
  law: { track: 'career', name: '법대', category: '법·제도', facility: '법학관', program: '모의재판 프로그램', appeal: 76, research: 1.02, careers: 1.15, cost: 8, color: '#906356' },
  business: { track: 'career', name: '경영대', category: '경영·경제', facility: '경영관', program: '기업 연계 인턴십', appeal: 80, research: 0.88, careers: 1.25, cost: 8, color: '#91644c' },
  science: { track: 'research', name: '이과대', category: '기초과학', facility: '이학관', program: '학부생 연구 참여', appeal: 70, research: 1.35, careers: 0.96, cost: 9, color: '#9c6a55' },
  engineering: { track: 'career', name: '공과대', category: '공학·기술', facility: '공학관', program: '산학 공동 프로젝트', appeal: 76, research: 1.23, careers: 1.07, cost: 9, color: '#87604a' },
  information: { track: 'research', name: '정보대', category: '컴퓨팅·데이터', facility: '정보관', program: '소프트웨어 산학 프로젝트', appeal: 78, research: 1.18, careers: 1.18, cost: 9, color: '#986b5e' },
  health: { track: 'research', name: '생명과학대', category: '생명·바이오', facility: '생명과학관', program: '생명과학 현장실습', appeal: 78, research: 1.10, careers: 1.22, cost: 9, color: '#a37359' },
  arts: { track: 'teaching', name: '예술대', category: '예술·창작', facility: '예술관', program: '전시·공연 제작 지원', appeal: 72, research: 0.83, careers: 1.12, cost: 8, color: '#ab7356' },
  education: { track: 'teaching', name: '사범대', category: '교육·실습', facility: '교육관', program: '학교 현장실습', appeal: 68, research: 0.90, careers: 1.22, cost: 7, color: '#937451' },
  medicine: { track: 'research', name: '의과대', category: '의학·임상', facility: '의학관', program: '임상 실습 프로그램', appeal: 84, research: 1.30, careers: 1.25, cost: 12, color: '#8e7770' },
};

export const FACILITIES = {
  main: { group: 'administration', name: '본관', cost: 600, duration: 160, upkeep: 4, width: 2, height: 2, capacity: 120, administration: 120 },
  hall: { group: 'teaching', name: '교양관', cost: 520, duration: 145, upkeep: 9, width: 3, height: 2, capacity: 480, effect: '전체 강의 수용 인원 +480명', color: '#ac6c4f' },
  administration: { group: 'administration', name: '행정관', cost: 290, duration: 110, upkeep: 7, width: 2, height: 2, capacity: 240, effect: '학생 행정 수용 인원 +240명', color: '#746f60' },
  library: { group: 'academic', name: '도서관', cost: 360, duration: 120, upkeep: 8, width: 3, height: 2, color: '#9a7860' },
  dorm: { group: 'housing', name: '기숙사', cost: 430, duration: 160, upkeep: 8, width: 2, height: 2, capacity: 200, effect: '기숙사 200석 · 등록률 향상', color: '#b98760' },
  welfare: { group: 'welfare', name: '복지관', cost: 260, duration: 100, upkeep: 5, width: 2, height: 2, preference: 8, effect: '학생 선호도 +8점', color: '#aa8061' },
  lake: { group: 'landscape', name: '호수', cost: 160, duration: 80, upkeep: 2, width: 3, height: 2, preference: 5, effect: '학생 선호도 +5점', color: '#518086' },
  garden: { group: 'landscape', name: '정원', cost: 100, duration: 55, upkeep: 2, width: 2, height: 2, preference: 4, effect: '학생 선호도 +4점', color: '#729057' },
  forest: { group: 'landscape', name: '숲', cost: 120, duration: 65, upkeep: 1, width: 2, height: 2, preference: 4, effect: '학생 선호도 +4점', color: '#38664b' },
  flowerbed: { group: 'landscape', name: '화단', cost: 20, duration: 15, upkeep: 0, width: 1, height: 1, preference: 1, effect: '1×1 · 학생 선호도 +1점', color: '#be5665' },
  plaza: { group: 'landscape', name: '광장', cost: 140, duration: 70, upkeep: 2, width: 3, height: 2, preference: 6, effect: '학생 선호도 +6점', color: '#b5a78f' },
  union: { group: 'welfare', name: '학생회관', cost: 300, duration: 115, upkeep: 6, width: 3, height: 2, preference: 9, effect: '학생 선호도 +9점', color: '#a56853' },
  alumniCenter: { group: 'venture', name: '동문회관', cost: 160, duration: 90, upkeep: 2, width: 2, height: 2, effect: '동문·발전기금 운영 가능', color: '#82614d' },
  extensionCenter: { group: 'venture', name: '평생교육관', cost: 200, duration: 100, upkeep: 3, width: 2, height: 2, effect: '평생교육 사업 운영 가능', color: '#8e8054' },
  partnershipCenter: { group: 'venture', name: '산학관', cost: 240, duration: 120, upkeep: 4, width: 2, height: 2, effect: '산학협력 사업 운영 가능', color: '#677c7c' },
  hospital: { group: 'venture', name: '대학병원', cost: 500, baseConstructionCost: 10000, duration: 180, upkeep: 0, width: 3, height: 3,
    requiresCollege: 'medicine', upgradable: true, effect: '준공 후 매월 진료 수입', color: '#839b96' },
  parking: { group: 'transport', name: '주차장', cost: 60, duration: 45, upkeep: 1, width: 2, height: 2, spaces: 6, effect: '주차 6면 · 차도 연결 시 차량 진입', color: '#6e777d' },
  shuttleStop: { group: 'transport', name: '셔틀 정류장', cost: 30, duration: 30, upkeep: 1, width: 1, height: 1, effect: '차도 연결 시 캠퍼스 간 셔틀 운행', color: '#a58d62' },
  ...Object.fromEntries(Object.entries(COLLEGES).map(([id, college]) => [id, {
    group: 'college', name: college.facility, cost: 350 + college.cost * 9, duration: 125 + college.cost * 4,
    upkeep: 5, width: 2, height: 2, capacity: 35, administration: 60, color: college.color, college: id,
    effect: '단과대 정원 상한 +35명 · 전공 성과 향상',
  }])),
};

export function buildingSpec(building) {
  const spec = FACILITIES[building.type];
  const height = building.footprintHeight ?? spec.height;
  if (building.rotation % 2) return { ...spec, width: height, height: spec.width };
  return height === spec.height ? spec : { ...spec, height };
}

// Clockwise quarter turns in grid space, starting at the positive row axis.
export function facing({ rotation = 0 }) {
  return [{ dx: 0, dy: 1 }, { dx: -1, dy: 0 }, { dx: 0, dy: -1 }, { dx: 1, dy: 0 }][rotation];
}

export function plotPoint(building, right, forward) {
  const { width, height } = buildingSpec(building);
  const { dx, dy } = facing(building);
  return { x: building.x + width / 2 + right * dy + forward * dx,
    y: building.y + height / 2 - right * dx + forward * dy };
}

export function transportEntrance(building) {
  const spec = FACILITIES[building.type];
  const point = plotPoint(building, spec.width % 2 ? 0 : .5, spec.height / 2 + .5);
  return { x: Math.floor(point.x), y: Math.floor(point.y) };
}

export const RIVALS = [
  ['한빛대학교', 96], ['정원대학교', 94], ['해담대학교', 91],
  ['서림대학교', 87], ['청운대학교', 82], ['가람대학교', 77],
  ['온누리대학교', 71], ['미래정원대학교', 66], ['푸른샘대학교', 60],
  ['솔담대학교', 54], ['도원대학교', 47],
  ...[
    '해림', '단솔', '너울', '여울', '별샘', '맑은뜰', '푸른담', '이음', '한결', '해오름',
    '초담', '다솔', '늘봄', '한울림', '새뜰', '은가람', '솔여울', '한마루', '가온뜰', '수림',
    '청연', '별마루', '다온', '소담', '온들', '새봄', '햇솔', '하늬', '바른샘', '해봄',
    '푸른마루', '노을', '서온', '온마루', '은솔', '한빛들', '해울', '새물결',
  ].map((name, index) => [name + '대학교', 45 - index * .72]),
];

export const UNIVERSITY_COUNT = RIVALS.length + 1;

// Fictional international peers: university, country, baseline annual score.
export const WORLD_RIVALS = [
  ['노스헤이븐 대학교', '미국', 99.15], ['웨스트브리지 대학교', '영국', 99],
  ['알펜호수 공과대학', '스위스', 98.82], ['세이란 대학교', '일본', 98.51],
  ['벨몽 과학대학', '프랑스', 98.2], ['린덴베르크 대학교', '독일', 97.93],
  ['메이플쇼어 대학교', '캐나다', 97.45], ['남십자성 대학교', '호주', 97.1],
  ['청운호 대학교', '중국', 96.72], ['오로라 공과대학', '스웨덴', 96.35],
  ['메리디언 대학교', '싱가포르', 95.9], ['델타하벤 대학교', '네덜란드', 95.42],
  ['몬테루체 대학교', '이탈리아', 94.8], ['솔마르 대학교', '스페인', 94.22],
  ['사하야 공과대학', '인도', 93.7], ['베르데 대학교', '브라질', 93.1],
  ['코랄베이 대학교', '뉴질랜드', 92.5], ['시에라아술 대학교', '멕시코', 91.6],
  ['케이프힐 대학교', '남아프리카공화국', 90.8], ['노르드피오르 대학교', '노르웨이', 90],
  ['라인펠트 공과대학', '독일', 98.4], ['브라이어포트 대학교', '미국', 97.6],
  ['하쿠요 대학교', '일본', 96.5], ['몽클레르 과학대학', '프랑스', 95.1],
  ['리버스톤 대학교', '캐나다', 94.5], ['에버힐 대학교', '영국', 93.5],
  ['단하 대학교', '중국', 92.2], ['발렌호프 대학교', '오스트리아', 90.4],
  ['루미사리 대학교', '핀란드', 88.9], ['코스타벨라 대학교', '이탈리아', 87.2],
  ['아줄 공과대학', '포르투갈', 86.4], ['하버릿지 대학교', '호주', 85.1],
  ['아르덴 대학교', '벨기에', 83.8], ['카스텔 대학교', '스페인', 82.4],
  ['메도우베이 대학교', '아일랜드', 81.2], ['시나르 과학대학', '말레이시아', 80.1],
  ['푸른솔 공과대학', '대만', 78.7], ['에스테라 대학교', '칠레', 77.4],
  ['라일라 대학교', '이집트', 76.2], ['프라야 과학대학', '태국', 74.5],
  ['바이칼숲 대학교', '몽골', 73.1], ['루미나 공과대학', '폴란드', 71.8],
  ['로사델수르 대학교', '아르헨티나', 70.2], ['네우스 대학교', '체코', 68.7],
  ['아카시아 대학교', '케냐', 67.1], ['그린사운드 대학교', '덴마크', 65.8],
  ['자바해양 대학교', '인도네시아', 64.3], ['엘리온 대학교', '그리스', 62.7],
  ['라구나 대학교', '필리핀', 61.5], ['사프란 공과대학', '인도', 60],
];
