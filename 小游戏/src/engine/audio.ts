class CyberAudioEngine {
  private ctx: AudioContext | null = null;
  public muted = false;

  public setEnabled(val: boolean): void {
    this.muted = !val;
  }

  private getCtx(): AudioContext | null {
    if (this.muted || typeof window === 'undefined') return null;
    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return null;
      this.ctx = new AudioCtx();
    }
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  private playTone(
    freq: number,
    duration: number,
    type: OscillatorType = 'sine',
    gainVal = 0.12,
    delay = 0,
    endFreq?: number,
  ): void {
    const ctx = this.getCtx();
    if (!ctx) return;

    const startTime = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, startTime);
    if (endFreq !== undefined) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(20, endFreq), startTime + duration);
    }

    gain.gain.setValueAtTime(0.001, startTime);
    gain.gain.linearRampToValueAtTime(gainVal, startTime + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.0008, startTime + duration);

    osc.connect(gain).connect(ctx.destination);
    osc.start(startTime);
    osc.stop(startTime + duration + 0.02);
  }

  /** 1. 抽牌 / 悬停：清脆纸牌摩擦声 */
  public playCardTick(): void {
    const ctx = this.getCtx();
    if (!ctx) return;
    const now = ctx.currentTime;
    const bufferSize = Math.floor(ctx.sampleRate * 0.04);
    const buffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < bufferSize; i += 1) {
      data[i] = (Math.random() * 2 - 1) * (1 - i / bufferSize);
    }

    const noise = ctx.createBufferSource();
    noise.buffer = buffer;

    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(2200, now);

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.12, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.04);

    noise.connect(filter).connect(gain).connect(ctx.destination);
    noise.start(now);
  }

  /** 2. 炼蛊成功：上升和弦（超频时追加高八度叮声） */
  public playRefineSuccess(isOverclocked = false): void {
    const ctx = this.getCtx();
    if (!ctx) return;
    const now = ctx.currentTime;
    const notes = isOverclocked
      ? [523.25, 659.25, 783.99, 1046.5]
      : [523.25, 659.25, 783.99];

    notes.forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = isOverclocked ? 'triangle' : 'sine';
      osc.frequency.setValueAtTime(freq, now + idx * 0.06);

      gain.gain.setValueAtTime(0.001, now + idx * 0.06);
      gain.gain.linearRampToValueAtTime(0.16, now + idx * 0.06 + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.001, now + idx * 0.06 + 0.35);

      osc.connect(gain).connect(ctx.destination);
      osc.start(now + idx * 0.06);
      osc.stop(now + idx * 0.06 + 0.36);
    });
  }

  /** 3. 炸炉 / 过热：低频锯齿波下潜 + 爆破噪点 */
  public playExplode(): void {
    const ctx = this.getCtx();
    if (!ctx) return;
    const now = ctx.currentTime;

    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(140, now);
    osc.frequency.exponentialRampToValueAtTime(32, now + 0.32);

    gain.gain.setValueAtTime(0.25, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.34);

    osc.connect(gain).connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.35);

    const bufferSize = Math.floor(ctx.sampleRate * 0.24);
    const buffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < bufferSize; i += 1) {
      data[i] = (Math.random() * 2 - 1) * (1 - i / bufferSize);
    }
    const noise = ctx.createBufferSource();
    noise.buffer = buffer;

    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(900, now);
    filter.frequency.exponentialRampToValueAtTime(140, now + 0.22);

    const nGain = ctx.createGain();
    nGain.gain.setValueAtTime(0.16, now);
    nGain.gain.exponentialRampToValueAtTime(0.001, now + 0.24);

    noise.connect(filter).connect(nGain).connect(ctx.destination);
    noise.start(now);
  }

  /** 4. Boss 受击：拳拳到肉的低音冲击 */
  public playHit(isHeavy = false): void {
    const ctx = this.getCtx();
    if (!ctx) return;
    const now = ctx.currentTime;

    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(isHeavy ? 180 : 140, now);
    osc.frequency.exponentialRampToValueAtTime(38, now + (isHeavy ? 0.18 : 0.11));

    gain.gain.setValueAtTime(isHeavy ? 0.35 : 0.22, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + (isHeavy ? 0.2 : 0.12));

    osc.connect(gain).connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.22);
  }

  /** 5. BAN 盖章大招：重低音砸地 + 警报金属余韵 */
  public playBanStamp(): void {
    this.playHit(true);
    const ctx = this.getCtx();
    if (!ctx) return;
    const now = ctx.currentTime;

    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'square';
    osc.frequency.setValueAtTime(880, now + 0.04);
    osc.frequency.exponentialRampToValueAtTime(440, now + 0.28);

    gain.gain.setValueAtTime(0.09, now + 0.04);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.3);

    osc.connect(gain).connect(ctx.destination);
    osc.start(now + 0.04);
    osc.stop(now + 0.32);
  }

  /** 6. 甩锅转移技术债：连续电子跃迁音 */
  public playDebtTransfer(stacks = 3): void {
    const ctx = this.getCtx();
    if (!ctx) return;
    const now = ctx.currentTime;
    const count = Math.min(Math.max(1, stacks), 6);

    for (let i = 0; i < count; i += 1) {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'square';
      osc.frequency.setValueAtTime(320 + i * 75, now + i * 0.055);
      gain.gain.setValueAtTime(0.08, now + i * 0.055);
      gain.gain.exponentialRampToValueAtTime(0.001, now + i * 0.055 + 0.08);
      osc.connect(gain).connect(ctx.destination);
      osc.start(now + i * 0.055);
      osc.stop(now + i * 0.055 + 0.09);
    }
  }

  public playWoodenFish(): void {
    this.playTone(460, 0.09, 'triangle', 0.12, 0, 220);
    this.playTone(920, 0.05, 'sine', 0.05, 0, 480);
  }

  public playSlotIn(): void {
    this.playTone(520, 0.08, 'sine', 0.09, 0, 760);
    this.playTone(780, 0.09, 'triangle', 0.06, 0.03, 1040);
  }

  public playSlotOut(): void {
    this.playTone(620, 0.08, 'sine', 0.07, 0, 380);
  }

  public playLockToggle(): void {
    this.playTone(740, 0.05, 'square', 0.05, 0, 980);
    this.playTone(1180, 0.07, 'triangle', 0.07, 0.03);
  }

  public playRefineCharge(): void {
    this.playTone(180, 0.16, 'sawtooth', 0.06, 0, 520);
  }

  public playOverclockSuccess(): void {
    this.playRefineSuccess(true);
  }

  public playExplosion(): void {
    this.playExplode();
  }

  public playOverheatExplosion(): void {
    this.playExplode();
    this.playTone(260, 0.3, 'sawtooth', 0.14, 0.05, 45);
  }

  public playAttack(): void {
    this.playHit(false);
  }

  public playShield(): void {
    this.playTone(392, 0.14, 'sine', 0.1, 0, 587);
    this.playTone(587, 0.18, 'triangle', 0.07, 0.05);
  }

  public playHeal(): void {
    this.playTone(523.25, 0.16, 'sine', 0.09, 0);
    this.playTone(659.25, 0.18, 'sine', 0.09, 0.07);
    this.playTone(783.99, 0.24, 'sine', 0.09, 0.14);
  }

  public playBanSlam(): void {
    this.playBanStamp();
  }

  public playBossAttack(): void {
    this.playTone(150, 0.24, 'sawtooth', 0.14, 0, 52);
  }

  public playVictory(): void {
    [523.25, 659.25, 783.99, 1046.5].forEach((f, i) => {
      this.playTone(f, 0.35, 'triangle', 0.1, i * 0.09);
    });
  }

  public playGameOver(): void {
    [392, 349.23, 311.13, 261.63].forEach((f, i) => {
      this.playTone(f, 0.32, 'sawtooth', 0.08, i * 0.12);
    });
  }
}

export const sfx = new CyberAudioEngine();
export const audioEngine = sfx;
