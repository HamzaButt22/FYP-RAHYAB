/** Music + sound effects with expo-audio. Every call is wrapped so a sound problem can never crash the game. */
import { loadAudio, type PlayerLike } from './native.ts';
import { AUDIO } from '../assets/registry.ts';
import type { Settings } from './settings.ts';

const A = loadAudio(); // null when expo-audio is not in this build: the game is then silent

export class AudioManager {
  private music: PlayerLike | null = null;
  private musicName: string | null = null;
  private sfxPlayers: Record<string, PlayerLike> = {};
  private fadeTimer: ReturnType<typeof setInterval> | null = null;
  private suspended = false;

  private getSettings: () => Settings;

  constructor(getSettings: () => Settings) {
    this.getSettings = getSettings;
    A?.setAudioModeAsync({ playsInSilentMode: false, interruptionMode: 'mixWithOthers', shouldPlayInBackground: false }).catch(() => undefined);
  }

  private get musicVol() {
    const s = this.getSettings();
    return s.music_on ? s.music_volume * 0.55 : 0;
  }

  playMusic(name: string | null | undefined) {
    if (!name || name === this.musicName) return;
    this.musicName = name;
    try {
      const src = AUDIO[name];
      if (!src || !A) return;
      if (!this.music) {
        this.music = A.createAudioPlayer(src);
      } else {
        this.music.replace(src);
      }
      this.music.loop = true;
      this.music.volume = 0;
      if (!this.suspended && this.musicVol > 0) this.music.play();
      this.fadeTo(this.musicVol);
    } catch {
      /* ignore */
    }
  }

  private fadeTo(target: number) {
    if (this.fadeTimer) clearInterval(this.fadeTimer);
    const p = this.music;
    if (!p) return;
    const start = p.volume ?? 0;
    let k = 0;
    this.fadeTimer = setInterval(() => {
      k += 1;
      try {
        p.volume = start + (target - start) * Math.min(1, k / 8);
      } catch {
        /* ignore */
      }
      if (k >= 8 && this.fadeTimer) {
        clearInterval(this.fadeTimer);
        this.fadeTimer = null;
      }
    }, 50);
  }

  /** Called after settings change. */
  apply() {
    try {
      if (!this.music) return;
      if (this.musicVol <= 0) this.music.pause();
      else if (!this.suspended) {
        this.music.volume = this.musicVol;
        this.music.play();
      }
    } catch {
      /* ignore */
    }
  }

  play(name: string, vol = 1) {
    const s = this.getSettings();
    if (!s.sfx_on || this.suspended) return;
    try {
      const src = AUDIO[name];
      if (!src || !A) return;
      let p = this.sfxPlayers[name];
      if (!p) {
        p = A.createAudioPlayer(src);
        this.sfxPlayers[name] = p;
      }
      p.volume = Math.max(0, Math.min(1, vol * s.sfx_volume));
      p.seekTo(0).catch(() => undefined);
      p.play();
    } catch {
      /* ignore */
    }
  }

  /** The game closed: stop everything and free the native players (each visit used to leave its own behind). */
  dispose() {
    if (this.fadeTimer) clearInterval(this.fadeTimer);
    this.fadeTimer = null;
    for (const p of [this.music, ...Object.values(this.sfxPlayers)]) {
      try {
        p?.pause();
        p?.remove();
      } catch {
        /* ignore */
      }
    }
    this.music = null;
    this.musicName = null;
    this.sfxPlayers = {};
  }

  /** App went to the background / came back. */
  suspend(v: boolean) {
    this.suspended = v;
    try {
      if (v) this.music?.pause();
      else if (this.music && this.musicVol > 0) this.music.play();
    } catch {
      /* ignore */
    }
  }
}
