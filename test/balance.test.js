import test from 'node:test';
import assert from 'node:assert/strict';
import * as game from '../src/game.js';

const ids = ['business', 'law', 'information'];
function simulate(difficulty, strategy) {
  const state = game.createGame(ids, 9876, undefined, difficulty);
  const sites = [['hall',0,0], ['administration',3,0], ['business',5,0], ['law',7,0],
    ['information',9,0], ['library',0,2], ['dorm',3,2], ['partnershipCenter',6,2]];
  game.editTuition(state, 105);
  if (strategy !== 'none') {
    for (const id of ids) assert.ok(game.editCollege(state, id, { support: 3 }).ok);
  }
  let low = state.cash;
  for (let step = 0; !state.reviewPending && step < 220; step++) {
    if (state.campaignYear >= 5) {
      const [research, support, program] = { balanced: [5,5,27], research: [37,0,0], career: [0,0,37], none: [0,0,0] }[strategy];
      for (const id of ids) assert.ok(game.editCollege(state, id, {research, support, program}).ok);
    }
    for (const [type,x,y] of sites) {
      if (state.buildings.some(b => b.type === type)) continue;
      if (state.cash < game.constructionCost(type,state) + 1200) break;
      assert.ok(game.startBuilding(state,type,x,y).ok, type);
    }
    for (const b of state.buildings) {
      if (state.cash < 1400) break;
      if (game.nextMaintenance(state,b)) game.startMaintenance(state,b.id);
      else if (game.nextUpgrade(state,b)) game.startUpgrade(state,b.id);
    }
    if (strategy !== 'none' && game.ventureProjection(state, 'partnership').status === 'ready') {
      assert.ok(game.editVenture(state, 'partnership', 40).ok);
    }
    game.advanceDays(state,183);
    low = Math.min(low,state.cash);
  }
  const result = game.campaignAssessment(state.reports);
  assert.ok(low >= 0);
  return result;
}

for (const difficulty of ['impossible','hard','easy']) {
  test(difficulty + ' campaign', () => {
    const balanced = simulate(difficulty, 'balanced');
    const none = simulate(difficulty, 'none');
    const research = simulate(difficulty, 'research');
    const career = simulate(difficulty, 'career');
    assert.ok(research.report.researchAverage > career.report.researchAverage);
    if (career.report.scores.research === 100) assert.equal(research.report.scores.research, 100);
    else assert.ok(research.report.scores.research > career.report.scores.research);
    assert.ok(career.report.scores.employment > research.report.scores.employment);
    assert.equal(none.passed, false);
    assert.ok(balanced.report.score > none.report.score);
    assert.equal(balanced.passed, true);
  });
}

const mixed = ['business', 'science', 'education'];
const fresh = difficulty => game.createGame(mixed, 327, undefined, difficulty);
const reload = state => game.readSave(JSON.stringify(state));

test('rival growth changes independently of the initial difficulty offset', () => {
  const changes = ['easy', 'hard', 'impossible'].map(difficulty => {
    const s = fresh(difficulty);
    const initial = game.rankingRows(s).find(r => r.id === 'rival-4').score;
    game.advanceDays(s, 365 * 21);
    return s.reports.at(-1).rankings.find(r => r.id === 'rival-4').score - initial;
  });
  assert.ok(changes[0] < changes[1] && changes[1] < changes[2]);
});

test('a lower-ranked school can climb to the top nine and keeps its trajectory after reload', () => {
  const s = game.createGame(ids, 9876);
  while (!s.reviewPending && !s.reports.at(-1)?.investments.length) game.advanceDays(s, 365);
  const report = s.reports.at(-1);
  const [project] = report.investments;
  assert.ok(project.from > 25);
  assert.equal(s.reports.at(-2).rankings.find(r => r.id === project.id).rank, project.from);
  assert.ok(report.rankings.find(r => r.id === project.id).rank > 9);
  const restored = reload(s);
  game.rankingRows(restored);
  game.advanceDays(s, 365 * 32);
  game.advanceDays(restored, 365 * 32);
  assert.deepEqual(restored.reports, s.reports);
  assert.equal(restored.rivalRng, s.rivalRng);
  const peak = s.reports[project.peak - 1].rankings.find(r => r.id === project.id);
  assert.ok(peak.rank <= 9);
  assert.equal(peak.score, project.target);
  assert.ok(!s.reports[project.end - 1].investments.some(p => p.start === project.start));
});

test('difficulty controls costs, productivity and revenue and cannot change after opening', () => {
  const easy = fresh('easy'), hard = fresh('hard'), extreme = fresh('impossible');
  assert.deepEqual([easy.cash, hard.cash, extreme.cash], [15000, 9500, 7000]);
  for (const s of [easy, hard, extreme]) {
    assert.equal(game.selectDifficulty(s, 'easy').ok, false);
    const price = game.constructionCost('hall', s);
    const cash = s.cash;
    assert.ok(game.startBuilding(s, 'hall', 0, 0).ok);
    assert.equal(s.cash, cash - price);
    assert.ok(game.changeLoan(s, 1000).ok);
    game.advanceDays(s, 366);
    assert.equal(reload(s).difficulty, s.difficulty);
  }
  for (const measure of [
    s => game.constructionCost('hall', s), s => game.monthlyCosts(s).facilities,
    s => game.monthlyCosts(s).interest, s => -game.hospitalFinances(s, 1).revenue,
    s => -game.investmentEffects(s, s.colleges[0]).papers,
  ]) assert.ok(measure(easy) < measure(hard) && measure(hard) < measure(extreme));
});

test('per-student cost follows headcount while individual benefits stay stable', () => {
  const s = fresh();
  const c = s.colleges[0];
  assert.ok(game.editCollege(s, c.id, { research: 5, support: 3, program: 8 }).ok);
  assert.equal(game.monthlyCosts(s).programs, 0);
  assert.equal(game.investmentEffects(s, c).papers, 0);
  c.cohorts.push({ count: 100, years: 0, months: 0 });
  const before = game.investmentEffects(s, c);
  assert.equal(before.cost, 16);
  assert.equal(before.support, 5.63);
  c.cohorts[0].count = 200;
  assert.equal(game.monthlyCosts(s).programs, 32);
  assert.equal(game.investmentEffects(s, c).jobs.program, before.jobs.program);
  assert.equal(game.investmentEffects(s, c).support, before.support);
});

test('student growth can trigger an unfunded payment without cutting the per-head budget', () => {
  const s = fresh();
  game.editCollege(s, 'business', { program: 100 });
  game.advanceDays(s, 365);
  s.cash = 1;
  game.advanceDays(s, 1);
  assert.ok(s.cash < 0);
  assert.equal(s.colleges[0].program, 100);
  assert.equal(s.current.programs, game.enrollment(s, s.colleges[0]));
  assert.ok(s.news.some(n => n.title === '운영 자금 부족'));
});

test('research uses six monthly payments and never the evaluation-day setting', () => {
  function term(startMonth) {
    let s = fresh();
    game.advanceDays(s, 364);
    while (!s.researchTerms.length) {
      const { month, day } = game.gameDate(s.day);
      if (month === startMonth && day === 28) assert.ok(game.editCollege(s, 'business', { research: 50 }).ok);
      if (month === 7 && day === 10) s = reload(s);
      game.advanceDays(s, 1);
    }
    const outcome = s.researchTerms[0].rows[0];
    const resumed = reload(s);
    game.advanceDays(resumed, 1);
    assert.equal(resumed.researchTerms.length, 1);
    assert.equal(resumed.colleges[0].term.investment, game.enrollment(s, s.colleges[0]) * s.colleges[0].research / 100);
    return outcome;
  }
  const full = term(2), last = term(7), late = term(8);
  assert.equal(full.investment, last.investment * 6);
  assert.ok(full.publications > last.publications);
  assert.deepEqual(late, term(0));
});

test('legacy budgets and career contributions migrate once without changing finances', () => {
  const s = fresh();
  game.advanceDays(s, 410);
  s.version = 1;
  delete s.difficulty;
  const c = s.colleges[0];
  delete c.term;
  c.cohorts[0].career = 16;
  c.research = 7;
  c.program = 3;
  const migrated = reload(s);
  assert.equal(migrated.migration.before, 10);
  assert.equal(migrated.colleges[0].research, Math.round(700 / game.enrollment(s, c)));
  assert.equal(migrated.colleges[0].cohorts[0].components.legacy, 16);
  game.advanceDays(migrated, 30);
  assert.equal(migrated.day, s.day);
  assert.ok(game.selectDifficulty(migrated, 'impossible').ok);
  assert.equal(migrated.cash, s.cash);
  assert.deepEqual(migrated.admissions, s.admissions);
  const resumed = reload(migrated);
  assert.equal(game.selectDifficulty(resumed, 'easy').ok, false);
  assert.deepEqual(resumed, migrated);
  assert.ok(resumed.colleges[0].term.investment > 0);
});

test('programs specialize by track and active partnership unlocks additional benefits', () => {
  const s = fresh();
  assert.ok(game.startBuilding(s, 'partnershipCenter', 0, 0).ok);
  game.advanceDays(s, 366);
  const [career, research, teaching] = s.colleges.map(c => {
    game.editCollege(s, c.id, { program: 8 });
    return game.investmentEffects(s, c);
  });
  assert.ok(career.jobs.program > research.jobs.program);
  assert.ok(research.papers > teaching.papers);
  assert.ok(teaching.study > career.study && teaching.happiness > 0);
  const c = s.colleges[0];
  s.researchTerms = [{ rows: [{ publications: 120 }] }];
  assert.ok(game.editVenture(s, 'partnership', 40).ok);
  assert.equal(game.partnershipActivity(s), 1 / 12);
  s.ventures.partnership.months = 11;
  assert.equal(game.partnershipActivity(s), 1);
  const linked = game.investmentEffects(s, c);
  assert.ok(linked.jobs.program > career.jobs.program && linked.jobs.partnership > 0);
  assert.ok(linked.papers > career.papers);
  assert.ok(game.editVenture(s, 'partnership', 0).ok);
  assert.deepEqual(game.investmentEffects(s, c), career);
});

test('even a huge internship budget cannot replace facilities, reputation and industry ties', () => {
  const s = fresh();
  assert.ok(game.editCollege(s, 'business', { program: 1000 }).ok);
  game.advanceDays(s, 366 * 5);
  const c = s.colleges[0];
  assert.ok(c.graduated > 0 && c.employment < 95);
  assert.equal(c.employmentParts.facilities, 0);
  assert.equal(c.employmentParts.partnership, 0);
  assert.equal(c.employmentParts.program, 16.6);
});

test('a legacy university with no students uses quota or 50 for conversion, with no immediate charges', () => {
  const s = fresh();
  s.version = 1;
  delete s.difficulty;
  s.colleges[0].quota = 0;
  s.colleges[1].quota = 40;
  for (const c of s.colleges) c.support = 10;
  const migrated = reload(s);
  assert.deepEqual(migrated.colleges.map(c => c.support), [20, 25, 20]);
  assert.ok(game.selectDifficulty(migrated, 'easy').ok);
  assert.equal(game.monthlyCosts(migrated).programs, 0);
  assert.equal(migrated.cash, s.cash);
});
