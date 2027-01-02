// Apna Mela inside the Rahyaab app. This replaces the standalone game's App.tsx (its menu, "before we start"
// consent, reveal and results screens are not used here): the app starts, resumes, and ends each step, and the
// result system builds the results from the choices the game reports.
import { useEffect } from 'react';
import { Animated, AppState, StyleSheet, View } from 'react-native';
import { useFonts } from 'expo-font';
import { StatusBar } from 'expo-status-bar';

import { AppProvider, useApp, type MelaHost } from './app/AppContext.tsx';
import { LayoutProvider, useL } from './ui/layout.tsx';
import { Img, T, useAppear } from './ui/kit.tsx';
import { FxLayer, ToastLayer } from './ui/overlayLayers.tsx';
import { CREAM, INK2 } from './ui/theme.ts';
import { Avatar } from './screens/Menu.tsx';
import { DayIntro, Dialogue, Story } from './screens/Story.tsx';
import { Diary, HowCard, LovedIt, MapScreen, StallScreen, Summary, WhatCard } from './screens/Gameplay.tsx';
import { OverlayView } from './screens/Overlays.tsx';
import { useGameOrientation } from '../valley/game/orientation.ts';

export type { MelaHost } from './app/AppContext.tsx';

const FONT_FILES = {
  'Baloo2-Bold': require('../../../assets/mela/fonts/Baloo2-Bold.ttf'),
  'Baloo2-ExtraBold': require('../../../assets/mela/fonts/Baloo2-ExtraBold.ttf'),
  'Nunito-Regular': require('../../../assets/mela/fonts/Nunito-Regular.ttf'),
  'Nunito-SemiBold': require('../../../assets/mela/fonts/Nunito-SemiBold.ttf'),
  'Nunito-Bold': require('../../../assets/mela/fonts/Nunito-Bold.ttf'),
  'Nunito-ExtraBold': require('../../../assets/mela/fonts/Nunito-ExtraBold.ttf'),
};

export function MelaGame({ host }: { host: MelaHost }) {
  const [fontsLoaded, fontError] = useFonts(FONT_FILES);
  useGameOrientation('landscape');
  return (
    <>
      {/* Audit 07 (G07-G12): a full-screen landscape game; the clock and icons sat on top of the HUD */}
      <StatusBar hidden />
      {!fontsLoaded && !fontError ? (
        <View style={styles.root} />
      ) : (
        <LayoutProvider>
          <AppProvider host={host}>
            <Root />
          </AppProvider>
        </LayoutProvider>
      )}
    </>
  );
}

function Root() {
  const app = useApp();
  const L = useL();
  useEffect(() => {
    app.init().catch(() => undefined);
    return () => app.audio.dispose();
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    const sub = AppState.addEventListener('change', (st) => app.audio.suspend(st !== 'active'));
    return () => sub.remove();
  }, [app.audio]);
  if (!app.ready) return <View style={[styles.root, { backgroundColor: CREAM }]} />;
  return (
    <View style={styles.root}>
      <ScreenHost key={app.screen.key} />
      {app.overlays.map((o) => (
        <View key={o.key} style={StyleSheet.absoluteFill}>
          <OverlayView o={o} />
        </View>
      ))}
      <FxLayer />
      <ToastLayer />
      {L.portrait ? <RotateHint /> : null}
    </View>
  );
}

function ScreenHost() {
  const a = useAppear(0, 0);
  return (
    <Animated.View style={[StyleSheet.absoluteFill, { opacity: a }]}>
      <CurrentScreen />
    </Animated.View>
  );
}

function CurrentScreen() {
  const { screen: s, session } = useApp();
  // Every play screen reads the saved game; without one there is nothing to draw (never a crash).
  if (!session.active && s.name !== 'avatar') return <View style={{ flex: 1, backgroundColor: CREAM }} />;
  switch (s.name) {
    case 'avatar': return <Avatar consent={s.consent} />;
    case 'story': return <Story />;
    case 'dayIntro': return <DayIntro />;
    case 'dialogue': return <Dialogue lines={s.lines} bg={s.bg} onDone={s.onDone} music={s.music} crowd={s.crowd} gameplay={s.gameplay} />;
    case 'map': return <MapScreen />;
    case 'stall': return <StallScreen />;
    case 'what': return <WhatCard id={s.id} />;
    case 'loved': return <LovedIt id={s.id} />;
    case 'how': return <HowCard id={s.id} />;
    case 'diary': return <Diary />;
    case 'summary': return <Summary />;
    // 'handoff': the step is over and the app is closing the game; 'menu', 'beforeStart', 'reveal', 'results' and
    // 'ending' belong to the standalone game and are not used here.
    default: return <View style={{ flex: 1, backgroundColor: CREAM }} />;
  }
}

function RotateHint() {
  const L = useL();
  return (
    <View style={[StyleSheet.absoluteFill, { backgroundColor: CREAM, alignItems: 'center', justifyContent: 'center', padding: 40 * L.s }]}>
      <Img src="characters/portrait_hudhud_happy" style={{ width: 300 * L.s, height: 300 * L.s }} />
      <T size={60} font="baloo" align="center" fixed>Turn your phone sideways</T>
      <T size={40} font="nunito_x" color={INK2} align="center" fixed>Apna Mela is played in landscape.</T>
    </View>
  );
}

const styles = StyleSheet.create({ root: { flex: 1, backgroundColor: '#2C2260' } });
