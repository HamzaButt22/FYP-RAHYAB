// S-37a Electronics bench for one lab sheet (Skill Labs v3, FR-113). The screen itself is workbench/ui/BenchView.
import { Redirect, useLocalSearchParams, type Href } from 'expo-router';

import { useAppState } from '@/state/AppState';
import { SHEETS } from '@/workbench/sim/sheets';
import { BenchView } from '@/workbench/ui/BenchView';

export default function ElectronicsBench() {
  const { sheet: id } = useLocalSearchParams<{ sheet: string }>();
  const { session } = useAppState();
  const sheet = SHEETS.find((s) => s.id === id);
  if (!sheet) return <Redirect href={'/labs/circuits' as Href} />;
  return <BenchView key={sheet.id} sheet={sheet} seed={session?.studentId ?? 'guest'} />;
}
