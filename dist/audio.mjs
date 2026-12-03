export function parseLrc(source) {
  const offset = Number(source.match(/\[offset\s*:\s*([+-]?\d+)\]/i)?.[1] || 0) / 1000;
  const lines = [];
  for (const row of source.split(/\r?\n/)) {
    const stamps = [...row.matchAll(/\[(\d+):(\d{2})(?:[.:](\d{1,3}))?\]/g)];
    if (!stamps.length) continue;
    const text = row.slice(stamps.at(-1).index + stamps.at(-1)[0].length).trim();
    for (const [, minute, second, fraction] of stamps) {
      const time = Number(minute) * 60 + Number(second) + Number(`0.${fraction || '0'}`) + offset;
      lines.push({ time, text });
    }
  }
  return lines.sort((a, b) => a.time - b.time);
}

export function lyricIndex(lines, time) {
  let first = 0;
  let end = lines.length;
  while (first < end) {
    const middle = Math.floor((first + end) / 2);
    if (time >= lines[middle].time) first = middle + 1;
    else end = middle;
  }
  return first - 1;
}

export class Soundtrack {
  constructor(audio, button, config, lines) {
    this.audio = audio;
    this.button = button;
    this.status = button.querySelector('span');
    this.lines = lines;
    this.config = config;
    this.lyrics = [];
    this.currentLine = null;
    this.audio.src = new URL(config.src, document.baseURI).href;
    this.button.title = config.title;
    this.updateButton();
    button.addEventListener('click', () => this.toggle());
    audio.addEventListener('playing', () => {
      if (!this.started) this.currentLine = null;
      this.started = true;
      this.updateButton();
      this.read();
    });
    audio.addEventListener('seeked', () => this.read());
    audio.addEventListener('pause', () => this.updateButton());
    audio.addEventListener('ended', () => {
      if (this.started) {
        audio.currentTime = 0;
        audio.play().catch(() => this.updateButton());
      }
    });
    audio.addEventListener('error', () => this.updateButton('重试音乐'));
    document.addEventListener('visibilitychange', () => {
      if (!document.hidden && !audio.paused) this.context?.resume().catch(() => {});
    });

    if (config.lrc) {
      fetch(new URL(config.lrc, document.baseURI)).then((response) => {
        if (!response.ok) throw new Error(`LRC ${response.status}`);
        return response.text();
      }).then((source) => {
        this.lyrics = parseLrc(source);
        this.currentLine = null;
        this.read();
      }).catch(() => {});
    }
    this.read();
  }

  updateButton(label = this.audio.paused ? '开启音乐' : '暂停音乐') {
    this.status.textContent = label;
    this.button.setAttribute('aria-pressed', String(!this.audio.paused));
  }

  toggle() {
    if (!this.audio.paused) {
      this.audio.pause();
      return;
    }
    if (this.audio.error) this.audio.load();
    if (!this.context) {
      const AudioContext = window.AudioContext || window.webkitAudioContext;
      if (AudioContext) {
        try {
          this.context = new AudioContext();
          this.analyser = this.context.createAnalyser();
          this.analyser.fftSize = 2048;
          this.analyser.smoothingTimeConstant = .72;
          this.analyser.minDecibels = -94;
          this.analyser.maxDecibels = -24;
          this.bins = new Uint8Array(this.analyser.frequencyBinCount);
          this.context.createMediaElementSource(this.audio).connect(this.analyser);
          this.analyser.connect(this.context.destination);
        } catch {
          this.analyser = null;
        }
      }
    }
    this.context?.resume().catch(() => {});
    this.audio.play().catch(() => this.updateButton('重试音乐'));
  }

  read() {
    const index = this.started ? lyricIndex(this.lyrics, this.audio.currentTime) : -1;
    if (index !== this.currentLine) {
      this.currentLine = index;
      const current = this.started ? this.lyrics[index]?.text ?? '' : this.config.idleLyric;
      this.lines[0].textContent = index >= 0 && current ? this.lyrics[index - 1]?.text ?? '' : '';
      this.lines[1].textContent = current;
      this.lines[2].textContent = index >= 0 && current ? this.lyrics[index + 1]?.text ?? '' : '';
    }
    if (this.audio.paused || !this.analyser || this.context.state !== 'running') return null;
    this.analyser.getByteFrequencyData(this.bins);
    return this.bins;
  }
}
