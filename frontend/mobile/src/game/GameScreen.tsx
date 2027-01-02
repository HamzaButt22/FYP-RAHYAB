// Shows one game module for one run. Whoever starts the run (the week loop, the game lab) creates it with
// createRun() and owns it: its onFinish hears when the module finishes, the student leaves (run.abandon())
// or the module crashes. This screen starts the run, gives the module its host, and closes the run with
// quit if it is taken off screen before the module finished. A crashing module shows a calm message
// with a way on (try again, home) instead of a crashed app or a dead end.

import { Component, useEffect, type ReactNode } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { useTranslation } from 'react-i18next';

import { EmptyState } from '@/components/EmptyState';
import { useTheme } from '@/theme/ThemeProvider';
import { space } from '@/theme/tokens';
import type { GameContext, GameMenu, GameModule } from './contract.ts';
import type { Run } from './run.ts';

export interface CrashAction {
  label: string;
  onPress: () => void;
}

interface Props {
  run: Run;
  module: GameModule;
  context: GameContext;
  crashMessage: string;
  /** Shown under the crash message, so the student is never stuck on it. */
  crashActions?: CrashAction[];
  menu?: GameMenu;
}

export function GameScreen({ run, module, context, crashMessage, crashActions = [], menu }: Props) {
  useEffect(() => {
    run.start();
    return () => run.abandon(); // does nothing if the run already ended
  }, [run]);

  const Screen = module.Screen;
  return (
    <ModuleBoundary fallback={<Crashed message={crashMessage} actions={crashActions} />} onCrash={() => run.abandon()}>
      <Screen context={context} host={run.host} saved={run.saved} menu={menu} />
    </ModuleBoundary>
  );
}

class ModuleBoundary extends Component<
  { children: ReactNode; fallback: ReactNode; onCrash: () => void },
  { crashed: boolean }
> {
  state = { crashed: false };

  static getDerivedStateFromError() {
    return { crashed: true };
  }

  componentDidCatch(error: unknown) {
    if (__DEV__) console.error('game module crashed', error);
    this.props.onCrash();
  }

  render() {
    return this.state.crashed ? this.props.fallback : this.props.children;
  }
}

function Crashed({ message, actions }: { message: string; actions: CrashAction[] }) {
  const { colors } = useTheme();
  const { t } = useTranslation();
  return (
    <ScrollView style={{ backgroundColor: colors.bg }} contentContainerStyle={styles.crash}>
      <View style={styles.card} accessibilityLiveRegion="assertive">
        <EmptyState title={t('crash.title')} body={message} action={actions[0]} second={actions[1]} />
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  crash: { flexGrow: 1, justifyContent: 'center', alignItems: 'center', padding: space[4] },
  card: { width: '100%', maxWidth: 480 },
});
