import test from 'node:test';
import assert from 'node:assert/strict';
import { createSound } from '../src/sound.js';
import { createMusic } from '../src/music.js';

class TestContext {
  currentTime = 0;
  state = 'running';
  notes = [];
  constructor() { TestContext.latest = this; }
  createGain() {
    return {
      connect() {}, disconnect() {},
      gain: { setValueAtTime() {}, linearRampToValueAtTime() {}, exponentialRampToValueAtTime() {} },
    };
  }
  createOscillator() {
    const note = { frequency: {}, connect() {}, start(at) { this.begin = at; }, stop(at) { this.end = at; } };
    this.notes.push(note);
    return note;
  }
  async close() { this.state = 'closed'; }
  async suspend() { this.state = 'suspended'; }
  async resume() { this.state = 'running'; }
}

test('효과음은 사용자 조작 후 시작하고 음소거하면 예약된 음까지 종료한다', () => {
  const sound = createSound(TestContext);
  sound.play('tap');
  assert.equal(TestContext.latest, undefined);
  sound.unlock();
  sound.play('build');
  const audio = TestContext.latest;
  assert.equal(audio.notes.length, 2);
  assert.ok(audio.notes.every(note => note.end > note.begin));
  sound.mute();
  sound.play('confirm');
  assert.equal(audio.state, 'closed');
  assert.equal(audio.notes.length, 2);
  sound.unlock();
  sound.play('tap');
  assert.equal(TestContext.latest.notes.length, 1);
});

test('연속 알림은 간격을 두고 대학평가 알림은 즉시 재생한다', () => {
  const sound = createSound(TestContext);
  sound.unlock();
  const audio = TestContext.latest;
  sound.play('construction', true);
  sound.play('construction', true);
  assert.equal(audio.notes.length, 3);
  sound.play('report', true);
  assert.equal(audio.notes.length, 8);
  audio.currentTime += 2;
  sound.play('admission', true);
  assert.equal(audio.notes.length, 12);
});

test('오디오가 지원되지 않아도 게임을 실행할 수 있다', () => {
  const sound = createSound(undefined);
  sound.unlock();
  sound.play('tap');
  sound.mute();
  const music = createMusic(undefined);
  music.start();
  music.pause();
});

test('배경음악은 중복 재생 없이 멈춘 위치에서 이어지고 32마디 후 반복된다', t => {
  t.mock.timers.enable({ apis: ['setInterval'] });
  const music = createMusic(TestContext);
  music.start();
  const audio = TestContext.latest;
  const first = audio.notes.map(note => note.frequency.value);
  assert.ok(first.length > 0);
  music.start();
  music.pause();
  assert.equal(audio.state, 'suspended');
  t.mock.timers.tick(4000);
  music.start();
  assert.equal(audio.state, 'running');
  assert.equal(audio.notes.length, first.length);
  for (let bar = 1; bar <= 32; bar++) {
    const count = audio.notes.length;
    audio.currentTime = bar * 4 * 60 / 72;
    t.mock.timers.tick(400);
    const notes = audio.notes.slice(count);
    assert.ok(notes.length > 0);
    assert.ok(notes.every(n => n.frequency.value > 0 && n.end > n.begin));
    if (bar === 32) assert.deepEqual(notes.map(n => n.frequency.value), first);
  }
  music.pause();
});
