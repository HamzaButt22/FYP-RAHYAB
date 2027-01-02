/**
 * Sound effects and haptics for Valley Explorer. Optional and decorative: every call is wrapped so a sound
 * problem can never stop the game, and every sound has something to see on screen as well.
 * Follows the app's accessibility settings (sound, haptics), passed in through the adapter.
 * The sounds are files the app already ships for Apna Mela and Naya Shehar, so the games sound like one app.
 */
import { loadAudio, loadHaptics, type PlayerLike } from '../../mela/app/native.ts';
import { cueForEvent, type SoundCue } from '../game/cues.ts';
import type { AssessmentEvent } from '../contract/events.ts';
import { JOURNEY } from '../core/journey.ts';

/** finishing this one finishes the journey */
export const LAST_STOP: string = JOURNEY[JOURNEY.length - 1].id;

/** what the reward layer shows when a stop is finished */
export interface Celebration { levelId: string; key: number }

const SOURCES: Record<SoundCue | 'tap' | 'step' | 'cheer' | 'chirp' | 'firework' | 'medal', { src: () => unknown; volume: number }> = {
  tap: { src: () => require('../../../../assets/shehar/sounds/tap.wav'), volume: 0.3 },
  choice: { src: () => require('../../../../assets/shehar/sounds/select.wav'), volume: 0.6 },
  attempt: { src: () => require('../../../../assets/shehar/sounds/blip.wav'), volume: 0.55 },
  coin: { src: () => require('../../../../assets/mela/audio/sfx/sfx_visit_complete.m4a'), volume: 0.7 },
  step: { src: () => require('../../../../assets/mela/audio/sfx/sfx_light_earned.m4a'), volume: 0.5 },
  cheer: { src: () => require('../../../../assets/mela/audio/sfx/sfx_cheer.m4a'), volume: 0.7 },
  chirp: { src: () => require('../../../../assets/mela/audio/sfx/sfx_hudhud_chirp_02.m4a'), volume: 0.6 },
  firework: { src: () => require('../../../../assets/mela/audio/sfx/sfx_firework_pop.m4a'), volume: 0.7 },
  medal: { src: () => require('../../../../assets/mela/audio/sfx/sfx_medallion_reveal.m4a'), volume: 0.7 },
  stop_complete: { src: () => require('../../../../assets/shehar/sounds/fanfare.wav'), volume: 0.75 },
  page: { src: () => require('../../../../assets/shehar/sounds/page.wav'), volume: 0.5 },
};
type Name = keyof typeof SOURCES;

/** a soft tune under the whole game; quiet enough to talk and read aloud over */
const MUSIC = { src: () => require('../../../../assets/mela/audio/music/mus_stall_focus.m4a'), volume: 0.16 };

const A = loadAudio();
const H = loadHaptics();

class ValleyFx {
  private players = new Map<Name, PlayerLike>();
  private soundOn = true;
  private hapticsOn = true;
  private modeSet = false;
  /** the app's "reduce motion" setting: animations become simple fades or are skipped */
  reducedMotion = false;
  private listeners = new Set<(c: Celebration) => void>();
  private coinListeners = new Set<(e: AssessmentEvent) => void>();
  private celebrations = 0;
  private pending: Celebration | null = null;
  private music: PlayerLike | null = null;
  private musicWanted = false;
  private jobListeners = new Set<(key: number) => void>();
  private jobs = 0;
  private timers = new Set<ReturnType<typeof setTimeout>>();

  configure({ sound, haptics, reducedMotion }: { sound?: boolean; haptics?: boolean; reducedMotion?: boolean }) {
    if (sound !== undefined) this.soundOn = sound;
    if (haptics !== undefined) this.hapticsOn = haptics;
    if (reducedMotion !== undefined) this.reducedMotion = reducedMotion;
    if (!this.soundOn) this.pauseMusic();
  }

  /** Starts (or goes on with) the background tune; silent when sound is off. */
  startMusic() {
    this.musicWanted = true;
    if (!this.soundOn || !A) return;
    try {
      this.quietMode();
      this.music ??= A.createAudioPlayer(MUSIC.src());
      this.music.loop = true;
      this.music.volume = MUSIC.volume;
      this.music.play();
    } catch {
      /* sound is decorative */
    }
  }

  private pauseMusic() {
    try { this.music?.pause(); } catch { /* ignore */ }
  }

  /** The app went to the background, or came back. */
  suspend(away: boolean) {
    if (away) this.pauseMusic();
    else if (this.musicWanted) this.startMusic();
  }

  /** The game closed: stop everything and free the native players. */
  dispose() {
    this.musicWanted = false;
    this.timers.forEach(clearTimeout);
    this.timers.clear();
    for (const p of [this.music, ...this.players.values()]) {
      try { p?.pause(); p?.remove(); } catch { /* ignore */ }
    }
    this.music = null;
    this.players.clear();
  }

  /** a sound a little later, so two do not fall on top of each other */
  private later(name: Name, ms: number) {
    const t = setTimeout(() => { this.timers.delete(t); this.play(name); }, ms);
    this.timers.add(t);
  }

  /** a job was ended (the same for every job, and whether or not it was finished, like its coins) */
  onJobEnd(l: (key: number) => void) {
    this.jobListeners.add(l);
    return () => { this.jobListeners.delete(l); };
  }

  /** Called for every recorded event: plays its cue, or holds the celebration when a stop is finished.
   * Never throws. */
  onEvent(e: AssessmentEvent): void {
    try {
      const c = cueForEvent(e);
      if (!c) return;
      // A stop is finished while its last result sheet or message is still open (a sheet is a pop-up window
      // above the game), so its celebration and fanfare wait until the student leaves the stop.
      if (c.celebrate) this.pending = { levelId: e.level_id, key: ++this.celebrations };
      else this.cue(c.sound);
      if (c.sound === 'coin') this.jobListeners.forEach((l) => l(++this.jobs));
      if (c.coinBump) this.coinListeners.forEach((l) => l(e));
    } catch {
      /* feedback is decorative */
    }
  }

  /** events that may change the coin count (so the top bar can update while a stop is played) */
  onCoinEvent(l: (e: AssessmentEvent) => void) {
    this.coinListeners.add(l);
    return () => { this.coinListeners.delete(l); };
  }

  /** Shows the waiting celebration, if any (called when the screen changes after a stop). */
  flushCelebration() {
    const cel = this.pending;
    if (!cel) return;
    this.pending = null;
    this.cue('stop_complete');
    this.later('cheer', 700);
    if (cel.levelId === LAST_STOP) { this.later('medal', 1500); [2000, 2500, 3000].forEach((ms) => this.later('firework', ms)); } else this.later('chirp', 1900);
    this.listeners.forEach((l) => l(cel));
  }

  onCelebrate(l: (c: Celebration) => void) {
    this.listeners.add(l);
    return () => { this.listeners.delete(l); };
  }

  play(name: Name) {
    if (!this.soundOn || !A) return;
    try {
      this.quietMode();
      let p = this.players.get(name);
      if (!p) {
        p = A.createAudioPlayer(SOURCES[name].src());
        this.players.set(name, p);
      }
      p.volume = SOURCES[name].volume;
      p.seekTo(0).catch(() => undefined);
      p.play();
    } catch {
      /* sound is decorative */
    }
  }

  /** follow the phone's silent switch, and never stop the student's own music */
  private quietMode() {
    if (this.modeSet || !A) return;
    this.modeSet = true;
    A.setAudioModeAsync({ playsInSilentMode: false, interruptionMode: 'mixWithOthers', shouldPlayInBackground: false }).catch(() => undefined);
  }

  /** a short buzz to go with the sound */
  buzz(kind: 'select' | 'light' | 'success') {
    if (!this.hapticsOn || !H) return;
    try {
      if (kind === 'select') void H.selectionAsync().catch(() => undefined);
      else if (kind === 'light') void H.impactAsync(H.ImpactFeedbackStyle.Light).catch(() => undefined);
      else void H.notificationAsync(H.NotificationFeedbackType.Success).catch(() => undefined);
    } catch {
      /* ignore */
    }
  }

  cue(sound: SoundCue) {
    this.play(sound);
    if (sound === 'choice') this.buzz('select');
    else if (sound === 'coin') this.buzz('light');
    else if (sound === 'stop_complete') this.buzz('success');
  }

  tap() { this.play('tap'); }
}

export const valleyFx = new ValleyFx();
