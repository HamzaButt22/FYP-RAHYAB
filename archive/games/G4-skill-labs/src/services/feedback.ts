import * as Haptics from 'expo-haptics';
import { Platform } from 'react-native';

// Set by the store from the student's "Vibration" setting.
let enabled = true;
export function setHapticsEnabled(on: boolean): void {
  enabled = on;
}

type Kind = 'tap' | 'success' | 'error';

// Android: performAndroidHapticsAsync is the SDK 58 recommended path (no vibrator simulation).
const ANDROID: Record<Kind, Haptics.AndroidHaptics> = {
  tap: Haptics.AndroidHaptics.Segment_Tick,
  success: Haptics.AndroidHaptics.Confirm,
  error: Haptics.AndroidHaptics.Reject,
};

async function buzz(kind: Kind): Promise<void> {
  if (!enabled || Platform.OS === 'web') return;
  try {
    if (Platform.OS === 'android') return await Haptics.performAndroidHapticsAsync(ANDROID[kind]);
    if (kind === 'tap') return await Haptics.selectionAsync();
    await Haptics.notificationAsync(
      kind === 'success' ? Haptics.NotificationFeedbackType.Success : Haptics.NotificationFeedbackType.Warning,
    );
  } catch {
    // Some phones have no haptic motor.
  }
}

export const hapticTap = () => void buzz('tap');
export const hapticSuccess = () => void buzz('success');
export const hapticError = () => void buzz('error');
