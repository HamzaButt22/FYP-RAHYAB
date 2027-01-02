import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { useColorScheme } from 'react-native';
import { useReducedMotion } from 'react-native-reanimated';
import { GameEngine } from '../game/engine/GameEngine.ts';
import { type SaveGame } from '../game/engine/saveGame.ts';
import { type ThemeColors, dark, light } from '../ui/tokens.ts';
import { audio } from '../services/audio.ts';
import { feedback } from '../services/feedback.ts';

interface GameCtx {
  engine: GameEngine;
  s: SaveGame;
  /** Run an engine action and re-render. Errors are reported, never crash the game. */
  act: <T>(fn: (e: GameEngine) => T) => T | undefined;
  /** What the characters call the student: the name in their Rahyaab profile (never saved by the game). */
  nick: string;
}

interface ThemeCtx { c: ThemeColors; isDark: boolean; scale: number; reducedMotion: boolean }

const Game = createContext<GameCtx | null>(null);
const Theme = createContext<ThemeCtx>({ c: light, isDark: false, scale: 1, reducedMotion: false });

// Rahyaab: the module (modules/nayaShehar.tsx) builds the engine on the app's encrypted storage and passes it
// in. The game's own class sync is not part of the app: the app's outbox sends the events.
export function GameProvider({ children, engine: injected, playerName }: { children: React.ReactNode; engine: GameEngine; playerName?: string }) {
  const [engine] = useState(injected);
  const [s, setS] = useState<SaveGame>(engine.state);

  const act = useCallback(<T,>(fn: (e: GameEngine) => T) => {
    try {
      const r = fn(engine);
      setS(engine.state);
      return r;
    } catch (err) {
      console.warn('[NayaShehar] action failed:', err);
      setS(engine.state);
      return undefined;
    }
  }, [engine]);

  useEffect(() => { audio.setEnabled(s.settings.sound); }, [s.settings.sound]);
  useEffect(() => { feedback.setHaptics(s.settings.haptics); }, [s.settings.haptics]);
  useEffect(() => () => { audio.dispose(); }, []);

  const scheme = useColorScheme();
  const systemReduced = useReducedMotion();
  const theme = useMemo<ThemeCtx>(() => {
    const isDark = s.settings.theme === 'dark' || (s.settings.theme === 'system' && scheme === 'dark');
    const reducedMotion = s.settings.reducedMotion === 'on' || (s.settings.reducedMotion === 'system' && systemReduced);
    return { c: isDark ? dark : light, isDark, scale: s.settings.textScale, reducedMotion };
  }, [s.settings.theme, s.settings.reducedMotion, s.settings.textScale, scheme, systemReduced]);

  const nick = playerName?.trim() || 'friend';
  const value = useMemo(() => ({ engine, s, act, nick }), [engine, s, act, nick]);
  return (
    <Game.Provider value={value}>
      <Theme.Provider value={theme}>{children}</Theme.Provider>
    </Game.Provider>
  );
}

export function useGame() {
  const g = useContext(Game);
  if (!g) throw new Error('useGame outside GameProvider');
  return g;
}

export const useTheme = () => useContext(Theme);
