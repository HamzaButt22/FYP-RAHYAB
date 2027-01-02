import * as Haptics from 'expo-haptics';
import { Platform } from 'react-native';

let hapticsOn = true;

export const feedback = {
  setHaptics(on: boolean) { hapticsOn = on; },
  tap() { if (hapticsOn && Platform.OS !== 'web') Haptics.selectionAsync().catch(() => {}); },
  success() { if (hapticsOn && Platform.OS !== 'web') Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {}); },
  soft() { if (hapticsOn && Platform.OS !== 'web') Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {}); },
};
