// An address the app does not have, e.g. an old or mistyped link: say so, with the way home.

import { router } from 'expo-router';
import { useTranslation } from 'react-i18next';

import { EmptyState } from '@/components/EmptyState';
import { Screen } from '@/components/Screen';

export default function NotFoundScreen() {
  const { t } = useTranslation();
  return (
    <Screen>
      <EmptyState title={t('crash.notFound')} body={t('crash.notFoundBody')} action={{ label: t('crash.home'), onPress: () => router.replace('/') }} />
    </Screen>
  );
}
