/**
 * 聖誕音效與多曲目八音盒引擎（純 Web Audio API 合成，零外部音檔依賴）
 * 內建 5 首經典聖誕名曲：鈴兒響叮噹、祝你聖誕快樂、平安夜、聖誕樹、歡樂聖誕
 */

// 音名對應頻率表（Hz）
const N = {
  R: 0,
  C4: 261.63, D4: 293.66, E4: 329.63, F4: 349.23, Fs4: 369.99, G4: 392.00, A4: 440.00, Bb4: 466.16, B4: 493.88,
  C5: 523.25, D5: 587.33, E5: 659.25, F5: 698.46, Fs5: 739.99, G5: 783.99, A5: 880.00, Bb5: 932.33, B5: 987.77,
  C6: 1046.50
};

export const CHRISTMAS_SONGS = [
  {
    id: 'jingle',
    title: '鈴兒響叮噹 (Jingle Bells)',
    tempoMs: 250,
    notes: [
      [N.E5, 1], [N.E5, 1], [N.E5, 2],
      [N.E5, 1], [N.E5, 1], [N.E5, 2],
      [N.E5, 1], [N.G5, 1], [N.C5, 1.5], [N.D5, 0.5], [N.E5, 4],
      [N.F5, 1], [N.F5, 1], [N.F5, 1.5], [N.F5, 0.5],
      [N.F5, 1], [N.E5, 1], [N.E5, 1], [N.E5, 0.5], [N.E5, 0.5],
      [N.E5, 1], [N.D5, 1], [N.D5, 1], [N.E5, 1], [N.D5, 2], [N.G5, 2],
      [N.E5, 1], [N.E5, 1], [N.E5, 2],
      [N.E5, 1], [N.E5, 1], [N.E5, 2],
      [N.E5, 1], [N.G5, 1], [N.C5, 1.5], [N.D5, 0.5], [N.E5, 4],
      [N.F5, 1], [N.F5, 1], [N.F5, 1.5], [N.F5, 0.5],
      [N.F5, 1], [N.E5, 1], [N.E5, 1], [N.E5, 0.5], [N.E5, 0.5],
      [N.G5, 1], [N.G5, 1], [N.F5, 1], [N.D5, 1], [N.C5, 4]
    ]
  },
  {
    id: 'wish',
    title: '祝你聖誕快樂 (We Wish You)',
    tempoMs: 285,
    notes: [
      [N.G4, 1], [N.C5, 1], [N.C5, 0.5], [N.D5, 0.5], [N.C5, 0.5], [N.B4, 0.5],
      [N.A4, 1], [N.A4, 1], [N.A4, 1],
      [N.D5, 1], [N.D5, 0.5], [N.E5, 0.5], [N.D5, 0.5], [N.C5, 0.5],
      [N.B4, 1], [N.G4, 1], [N.G4, 1],
      [N.E5, 1], [N.E5, 0.5], [N.F5, 0.5], [N.E5, 0.5], [N.D5, 0.5],
      [N.C5, 1], [N.A4, 1], [N.G4, 0.5], [N.G4, 0.5],
      [N.A4, 1], [N.D5, 1], [N.B4, 1], [N.C5, 3],
      [N.G4, 1], [N.C5, 1], [N.C5, 1], [N.C5, 1], [N.B4, 2],
      [N.B4, 1], [N.C5, 1], [N.B4, 1], [N.A4, 1], [N.G4, 2],
      [N.D5, 1], [N.E5, 1], [N.D5, 1], [N.C5, 1], [N.G5, 1], [N.G4, 1],
      [N.G4, 0.5], [N.G4, 0.5], [N.A4, 1], [N.D5, 1], [N.B4, 1], [N.C5, 3]
    ]
  },
  {
    id: 'silent',
    title: '平安夜 (Silent Night)',
    tempoMs: 360,
    notes: [
      [N.G4, 1.5], [N.A4, 0.5], [N.G4, 1], [N.E4, 3],
      [N.G4, 1.5], [N.A4, 0.5], [N.G4, 1], [N.E4, 3],
      [N.D5, 2], [N.D5, 1], [N.B4, 3],
      [N.C5, 2], [N.C5, 1], [N.G4, 3],
      [N.A4, 2], [N.A4, 1], [N.C5, 1.5], [N.B4, 0.5], [N.A4, 1],
      [N.G4, 1.5], [N.A4, 0.5], [N.G4, 1], [N.E4, 3],
      [N.A4, 2], [N.A4, 1], [N.C5, 1.5], [N.B4, 0.5], [N.A4, 1],
      [N.G4, 1.5], [N.A4, 0.5], [N.G4, 1], [N.E4, 3],
      [N.D5, 2], [N.D5, 1], [N.F5, 1.5], [N.D5, 0.5], [N.B4, 1],
      [N.C5, 3], [N.E5, 3],
      [N.C5, 1], [N.G4, 1], [N.E4, 1], [N.G4, 1.5], [N.F4, 0.5], [N.D4, 1], [N.C4, 4]
    ]
  },
  {
    id: 'tannenbaum',
    title: '聖誕樹 (O Christmas Tree)',
    tempoMs: 310,
    notes: [
      [N.C5, 1], [N.F5, 1.5], [N.F5, 0.5], [N.F5, 1], [N.G5, 1],
      [N.A5, 1.5], [N.A5, 0.5], [N.A5, 2],
      [N.A5, 0.5], [N.G5, 0.5], [N.A5, 1], [N.Bb5, 1], [N.E5, 1], [N.G5, 1], [N.F5, 2],
      [N.C5, 1], [N.F5, 1.5], [N.F5, 0.5], [N.F5, 1], [N.G5, 1],
      [N.A5, 1.5], [N.A5, 0.5], [N.A5, 2],
      [N.A5, 0.5], [N.G5, 0.5], [N.A5, 1], [N.Bb5, 1], [N.E5, 1], [N.G5, 1], [N.F5, 2],
      [N.C6, 0.5], [N.C6, 0.5], [N.A5, 1], [N.D5, 1], [N.C6, 1], [N.Bb5, 1], [N.Bb5, 1], [N.Bb5, 2],
      [N.Bb5, 0.5], [N.Bb5, 0.5], [N.G5, 1], [N.C6, 1], [N.Bb5, 1], [N.A5, 1], [N.A5, 1], [N.A5, 2],
      [N.C5, 1], [N.F5, 1.5], [N.F5, 0.5], [N.F5, 1], [N.G5, 1],
      [N.A5, 1.5], [N.A5, 0.5], [N.A5, 2],
      [N.A5, 0.5], [N.G5, 0.5], [N.A5, 1], [N.Bb5, 1], [N.E5, 1], [N.G5, 1], [N.F5, 3]
    ]
  },
  {
    id: 'deck',
    title: '歡樂聖誕 (Deck the Halls)',
    tempoMs: 245,
    notes: [
      [N.G5, 1.5], [N.F5, 0.5], [N.E5, 1], [N.D5, 1],
      [N.C5, 1], [N.D5, 1], [N.E5, 1], [N.C5, 1],
      [N.D5, 0.5], [N.E5, 0.5], [N.F5, 0.5], [N.D5, 0.5], [N.E5, 1.5], [N.D5, 0.5], [N.C5, 1], [N.B4, 1], [N.C5, 2],
      [N.G5, 1.5], [N.F5, 0.5], [N.E5, 1], [N.D5, 1],
      [N.C5, 1], [N.D5, 1], [N.E5, 1], [N.C5, 1],
      [N.D5, 0.5], [N.E5, 0.5], [N.F5, 0.5], [N.D5, 0.5], [N.E5, 1.5], [N.D5, 0.5], [N.C5, 1], [N.B4, 1], [N.C5, 2],
      [N.D5, 1.5], [N.E5, 0.5], [N.F5, 1], [N.D5, 1],
      [N.E5, 1.5], [N.F5, 0.5], [N.G5, 1], [N.D5, 1],
      [N.E5, 0.5], [N.Fs5, 0.5], [N.G5, 1], [N.A5, 0.5], [N.B5, 0.5], [N.C6, 1], [N.B5, 1], [N.A5, 1], [N.G5, 2],
      [N.G5, 1.5], [N.F5, 0.5], [N.E5, 1], [N.D5, 1],
      [N.C5, 1], [N.D5, 1], [N.E5, 1], [N.C5, 1],
      [N.A5, 0.5], [N.A5, 0.5], [N.A5, 0.5], [N.A5, 0.5], [N.G5, 1.5], [N.F5, 0.5], [N.E5, 1], [N.D5, 1], [N.C5, 3]
    ]
  }
];

class ChristmasAudio {
  constructor() {
    this.ctx = null;
    this.sfxEnabled = true;
    this.musicPlaying = false;
    this.musicTimer = null;
    this.currentSongIndex = 0;
    this.noteIndex = 0;
  }

  get currentSong() {
    return CHRISTMAS_SONGS[this.currentSongIndex] || CHRISTMAS_SONGS[0];
  }

  /** 確保 AudioContext 已初始化並喚醒 */
  ensureContext() {
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) return null;
      this.ctx = new AudioCtx();
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume();
    }
    return this.ctx;
  }

  /** 切換互動音效 */
  toggleSfx() {
    this.sfxEnabled = !this.sfxEnabled;
    if (this.sfxEnabled) {
      this.playPlaceOrnament();
    }
    return this.sfxEnabled;
  }

  /** 切換播放／暫停八音盒音樂 */
  toggleMusic() {
    if (this.musicPlaying) {
      this.stopMusic();
      return false;
    } else {
      this.startMusic();
      return true;
    }
  }

  /** 切換指定曲目並開始播放 */
  selectSong(index, autoPlay = true) {
    const safeIdx = ((index % CHRISTMAS_SONGS.length) + CHRISTMAS_SONGS.length) % CHRISTMAS_SONGS.length;
    this.currentSongIndex = safeIdx;
    this.noteIndex = 0;
    if (autoPlay) {
      this.stopMusic();
      this.startMusic();
    }
    return this.currentSong;
  }

  nextSong() {
    return this.selectSong(this.currentSongIndex + 1, true);
  }

  prevSong() {
    return this.selectSong(this.currentSongIndex - 1, true);
  }

  startMusic() {
    const ctx = this.ensureContext();
    if (!ctx) return;
    this.musicPlaying = true;
    this.noteIndex = 0;
    this.scheduleNextNote();
  }

  stopMusic() {
    this.musicPlaying = false;
    if (this.musicTimer) {
      clearTimeout(this.musicTimer);
      this.musicTimer = null;
    }
  }

  scheduleNextNote() {
    if (!this.musicPlaying) return;
    const song = this.currentSong;
    const [freq, beats] = song.notes[this.noteIndex];
    if (freq > 0) {
      this.playMusicBoxTone(freq, beats * (song.tempoMs / 1000) * 1.15);
    }
    this.noteIndex = (this.noteIndex + 1) % song.notes.length;
    this.musicTimer = setTimeout(() => this.scheduleNextNote(), beats * song.tempoMs);
  }

  /** 八音盒清脆音色（基音 + 泛音） */
  playMusicBoxTone(freq, duration) {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;

    const osc = ctx.createOscillator();
    const overtone = ctx.createOscillator();
    const gain = ctx.createGain();

    osc.type = 'sine';
    osc.frequency.setValueAtTime(freq, now);

    overtone.type = 'triangle';
    overtone.frequency.setValueAtTime(freq * 2, now);

    const overtoneGain = ctx.createGain();
    overtoneGain.gain.setValueAtTime(0.028, now);
    overtoneGain.gain.exponentialRampToValueAtTime(0.0001, now + duration);

    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.095, now + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration + 0.25);

    osc.connect(gain);
    overtone.connect(overtoneGain);
    overtoneGain.connect(gain);
    gain.connect(ctx.destination);

    osc.start(now);
    overtone.start(now);
    osc.stop(now + duration + 0.3);
    overtone.stop(now + duration + 0.3);
  }

  /** 掛上裝飾品清脆叮咚聲 */
  playPlaceOrnament() {
    if (!this.sfxEnabled) return;
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const notes = [880, 1174.66, 1318.51];
    const freq = notes[Math.floor(Math.random() * notes.length)];

    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(freq, now);
    osc.frequency.exponentialRampToValueAtTime(freq * 1.25, now + 0.14);

    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.14, now + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.32);

    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.35);
  }

  /** 點擊樹頂大星星魔法琶音 */
  playStarMagic() {
    if (!this.sfxEnabled) return;
    const ctx = this.ensureContext();
    if (!ctx) return;
    const chord = [523.25, 659.25, 783.99, 1046.5, 1318.51, 1567.98];
    chord.forEach((freq, idx) => {
      const now = ctx.currentTime + idx * 0.055;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, now);

      gain.gain.setValueAtTime(0.001, now);
      gain.gain.linearRampToValueAtTime(0.11, now + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.6);

      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now);
      osc.stop(now + 0.65);
    });
  }

  /** 聖誕老人雪橇鈴鐺歡呼聲 */
  playSleighBells() {
    if (!this.sfxEnabled) return;
    const ctx = this.ensureContext();
    if (!ctx) return;
    const bells = [1318.51, 1567.98, 2093.0, 1760.0, 2093.0];
    bells.forEach((freq, idx) => {
      const now = ctx.currentTime + idx * 0.065;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, now);

      gain.gain.setValueAtTime(0.001, now);
      gain.gain.linearRampToValueAtTime(0.11, now + 0.01);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.32);

      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now);
      osc.stop(now + 0.36);
    });
  }

  /** 開啟禮物盒驚喜音效 */
  playGiftOpen() {
    if (!this.sfxEnabled) return;
    const ctx = this.ensureContext();
    if (!ctx) return;
    const notes = [587.33, 739.99, 880, 1174.66];
    notes.forEach((freq, i) => {
      const now = ctx.currentTime + i * 0.07;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, now);

      gain.gain.setValueAtTime(0.001, now);
      gain.gain.linearRampToValueAtTime(0.13, now + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.45);

      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now);
      osc.stop(now + 0.48);
    });
  }

  /** 3D 煙火綻放音效 */
  playFirework() {
    if (!this.sfxEnabled) return;
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;

    const bufferSize = ctx.sampleRate * 0.55;
    const buffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < bufferSize; i++) {
      data[i] = (Math.random() * 2 - 1) * Math.exp(-i / (ctx.sampleRate * 0.14));
    }

    const noise = ctx.createBufferSource();
    noise.buffer = buffer;

    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(1200, now);
    filter.frequency.exponentialRampToValueAtTime(320, now + 0.45);

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.22, now);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.52);

    noise.connect(filter);
    filter.connect(gain);
    gain.connect(ctx.destination);
    noise.start(now);
  }

  /** 吉祥物俏皮音效 */
  playMascotPop() {
    if (!this.sfxEnabled) return;
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;

    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(420, now);
    osc.frequency.exponentialRampToValueAtTime(860, now + 0.11);

    gain.gain.setValueAtTime(0.12, now);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.16);

    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.18);
  }
}

export const audioEngine = new ChristmasAudio();
