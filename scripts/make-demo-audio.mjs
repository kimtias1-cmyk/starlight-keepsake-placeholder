import { writeFileSync } from 'node:fs';

const rate = 24000;
const beat = .58;
const chords = [
  [48, 55, 59, 64], [45, 52, 55, 60], [41, 48, 52, 57], [43, 50, 55, 59],
  [48, 55, 60, 67], [45, 52, 57, 64], [41, 48, 53, 60], [43, 50, 55, 62],
  [48, 55, 59, 64], [45, 52, 55, 60], [41, 48, 52, 57], [43, 50, 55, 59],
];
const melody = [[72, 76, 74], [72, 69, 67], [69, 72, 76], [74, 71, 67],
  [76, 79, 76], [72, 76, 81], [79, 76, 72], [74, 71, 74], [76, 74, 72],
  [69, 72, 76], [77, 76, 72], [74, 71, 67]];
const length = chords.length * 4 * beat;
const samples = Math.round(length * rate);
const signal = new Float32Array(samples);

function note(midi, at, amount, bass = false) {
  const frequency = 440 * 2 ** ((midi - 69) / 12);
  const omega = 2 * Math.PI * frequency;
  const decay = bass ? 2.3 : 3.6;
  const start = Math.round(at * rate);
  const duration = Math.round((bass ? 2.5 : 1.9) * rate);
  for (let frame = 0; frame < duration && start + frame < samples; frame++) {
    const time = frame / rate;
    const envelope = (1 - Math.exp(-time * 190)) * Math.exp(-decay * time);
    const fundamental = Math.sin(omega * time);
    const harmonics = .23 * Math.sin(omega * 2.002 * time) * Math.exp(-time * 4.5) +
      .095 * Math.sin(omega * 3.008 * time) * Math.exp(-time * 8);
    signal[start + frame] += amount * envelope * (fundamental + harmonics);
  }
}

chords.forEach((chord, bar) => {
  const at = bar * 4 * beat;
  note(chord[0] - 12, at, .24, true);
  note(chord[0], at + beat * 2, .12, true);
  const arpeggio = [1, 2, 3, 2, 1, 2, 3, 1];
  arpeggio.forEach((tone, index) => {
    note(chord[tone], at + index * beat / 2, index % 2 ? .075 : .115);
  });
  melody[bar].forEach((midi, index) => note(midi, at + [.5, 1.75, 3][index] * beat, .135));
});

const wav = Buffer.alloc(44 + samples * 2);
wav.write('RIFF', 0);
wav.writeUInt32LE(wav.length - 8, 4);
wav.write('WAVEfmt ', 8);
wav.writeUInt32LE(16, 16);
wav.writeUInt16LE(1, 20);
wav.writeUInt16LE(1, 22);
wav.writeUInt32LE(rate, 24);
wav.writeUInt32LE(rate * 2, 28);
wav.writeUInt16LE(2, 32);
wav.writeUInt16LE(16, 34);
wav.write('data', 36);
wav.writeUInt32LE(samples * 2, 40);
const echo = Math.round(.21 * rate);
for (let i = 0; i < samples; i++) {
  const fade = Math.min(1, i / (rate * .025), (samples - i - 1) / (rate * .62));
  const wet = signal[i] + .17 * (signal[i - echo] || 0) + .066 * (signal[i - echo * 2] || 0);
  wav.writeInt16LE(Math.round(Math.tanh(wet * 1.7) * fade * 28000), 44 + i * 2);
}
writeFileSync(new URL('../dist/assets/starlight.wav', import.meta.url), wav);
