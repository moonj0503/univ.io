// Campus walk · 4/4, 72 BPM. MIDI notes from bass to the top of each voicing.
const beat = 60 / 72;
const chords = {
  C: [36, 52, 55, 59, 62], G: [35, 50, 55, 59, 62],
  Am: [33, 48, 55, 59, 64], Em: [40, 52, 55, 59, 62],
  F: [41, 48, 57, 60, 64], Dm: [38, 50, 53, 57, 60],
  Gsus: [43, 50, 55, 60, 62], C6: [36, 52, 55, 57, 62],
};
const harmony = [
  'C', 'G', 'Am', 'Em', 'F', 'C', 'Dm', 'Gsus',
  'C', 'Em', 'F', 'G', 'Am', 'Em', 'F', 'Gsus',
  'F', 'G', 'Em', 'Am', 'Dm', 'Em', 'F', 'Gsus',
  'C', 'G', 'Am', 'Em', 'F', 'Dm', 'Gsus', 'C6',
];
// Half-beat slots. Empty bars let the accompaniment come forward.
const melody = [
  [, , 67, , 71, 72], [74, , , , 71], [, 69, 72, , 76], [74, , 71],
  [69, , , 67, 64], [, , 67], [65, , 69, , 72], [],
  [, , 64, , 67, 71], [74, , 71, , 67], [69, , , 72, 76], [74],
  [, , 72, 71, 69], [67, , , , 64], [65, , 67, , 69], [67],
  [72, , , 76, 79], [74, , , , 71], [, , 67, , 71, 74], [76, , 72],
  [69, , , 72, 77], [76, , , , 71], [72, , 69, , 67], [],
  [, , 67, , 71, 72], [74, , , , 67], [69, , 72, , 76], [71],
  [69, , , , 64], [65, , 69], [67, , , , 62], [60],
];

function measure(context, output, bar, time) {
  const chord = chords[harmony[bar]];
  function voice(note, offset, level, attack, length) {
    const start = time + offset * beat;
    const tone = context.createOscillator();
    const volume = context.createGain();
    tone.frequency.value = 440 * 2 ** ((note - 69) / 12);
    volume.gain.setValueAtTime(0, start);
    volume.gain.linearRampToValueAtTime(level, start + attack);
    volume.gain.exponentialRampToValueAtTime(.00001, start + length);
    tone.connect(volume);
    volume.connect(output);
    tone.start(start);
    tone.stop(start + length);
  }
  function piano(note, offset, level) {
    voice(note, offset, level, .018, 3.6);
    voice(note + 12, offset, level * .22, .009, 1.3);
    voice(note + 19, offset, level * .07, .006, .65);
  }
  voice(chord[0], 0, .037, .13, 5);
  for (const note of chord.slice(1, 4)) voice(note, 0, .009, 1.3, 5.7);
  const pattern = bar % 2 ? [1, 3, 2, 4] : [1, 2, 4, 3];
  pattern.forEach((index, i) => piano(chord[index], .5 + i * .75, .017 - i * .002));
  melody[bar].forEach((note, slot) => piano(note, slot / 2, slot % 2 ? .019 : .026));
}

export function createMusic(AudioContext) {
  let context, output, timer;
  let bar = 0, next = .06;
  function schedule() {
    const now = context.currentTime;
    if (next < now) next = now + .05;
    if (next > now + .8) return;
    measure(context, output, bar, next);
    next += 4 * beat;
    bar = (bar + 1) % harmony.length;
  }
  return {
    start() {
      if (!AudioContext) return;
      try {
        if (!context) {
          context = new AudioContext();
          output = context.createGain();
          output.gain.value = .5;
          output.connect(context.destination);
        }
        if (context.state !== 'running') context.resume().catch(() => {});
        if (timer !== undefined) return;
        schedule();
        timer = setInterval(schedule, 400);
      } catch {
        // Audio may be unavailable in a restricted browser.
      }
    },
    pause() {
      if (timer === undefined) return;
      clearInterval(timer);
      timer = undefined;
      context.suspend().catch(() => {});
    },
  };
}
