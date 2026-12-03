// 素材路径相对于 dist/，相册 A 与 B 可以使用不同数量的照片。
const placeholders = (count, second = false) => Array.from({ length: count }, (_, index) => ({
  src: '',
  reveal: '',
  color: (index + (second ? 3 : 0)) % 7,
  alt: `相册 ${second ? 'B' : 'A'} · 照片 ${index + 1}`,
}));

export default {
  timer: { reference: '2026-12-01T19:59:16+08:00', initialDays: 66 },
  photos: { a: placeholders(50), b: placeholders(50, true) },
  audio: {
    src: './assets/baobei-in-the-night.mp3',
    lrc: './assets/baobei-in-the-night.lrc',
    title: '张悬 · 宝贝 (in the night)',
    idleLyric: '我们把日子攒成星光',
  },
  letter: {
    title: '×××',
    paragraphs: ['×××', '×××', '×××'],
    signature: '×××',
    illustration: { src: '', color: 0 },
    characterDelayMs: 170,
    paragraphPauseMs: 430,
  },
  // 可选背景。两个路径都设置后，封面保留在视频下方。
  background: { video: '', poster: '' },
};
