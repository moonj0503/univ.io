// Frequencies in Hz, note spacing and decay in seconds, peak gain per note.
const cues = {
  tap: [[660], 0, .065, .032],
  build: [[196, 294], .075, .14, .075],
  confirm: [[523, 659], .07, .19, .055],
  construction: [[392, 523, 659], .085, .27, .062],
  admission: [[523, 659, 784, 1047], .105, .35, .055],
  report: [[392, 523, 659, 784, 1047], .145, .48, .065],
  finance: [[440, 330], .14, .22, .05],
};

export function createSound(AudioContext) {
  let context, output;
  let lastNotice = -Infinity;

  function play(name, notice = false) {
    if (!context || context.state === 'closed') return;
    const now = context.currentTime;
    if (notice && name !== 'report' && now - lastNotice < 1.5) return;
    if (notice) lastNotice = now;
    const [notes, spacing, decay, peak] = cues[name] ?? cues.confirm;
    notes.forEach((frequency, index) => {
      const start = now + index * spacing;
      const tone = context.createOscillator();
      const envelope = context.createGain();
      tone.type = name === 'build' || name === 'tap' ? 'triangle' : 'sine';
      tone.frequency.value = frequency;
      envelope.gain.setValueAtTime(0, start);
      envelope.gain.linearRampToValueAtTime(peak, start + .006);
      envelope.gain.exponentialRampToValueAtTime(.0001, start + decay);
      tone.connect(envelope);
      envelope.connect(output);
      tone.start(start);
      tone.stop(start + decay);
    });
  }

  return {
    unlock() {
      if (!AudioContext) return;
      try {
        if (!context) {
          context = new AudioContext();
          output = context.createGain();
          output.connect(context.destination);
        }
        if (context.state !== 'running') context.resume().catch(() => {});
      } catch {
        context = null;
      }
    },
    mute() {
      if (!context) return;
      output.disconnect();
      context.close().catch(() => {});
      context = null;
      lastNotice = -Infinity;
    },
    play,
  };
}
