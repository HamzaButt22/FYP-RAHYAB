// S-04 Family OK (FR-05). Until the family says OK the games and results stay locked (app/_layout.tsx) and the student
// can look around. Reached right after joining, and later from the Home banner. Three ways to the same OK:
// - a class student: the school emails the parent or guardian a form. The student types nothing; this screen checks
//   for the answer by itself;
// - a family without email: the school's numbered paper form, whose slip carries a claim code such as AB23-CD45
//   (FR-05a, POST /v1/consents:claim);
// - a student who joined on their own (no class, FR-03): they send their family a link (P-02, RFC-0004).

import { router } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { Share, StyleSheet, View } from 'react-native';
import { FileSignature, Lock, MailOpen, School, Send } from 'lucide-react-native';
import { useTranslation } from 'react-i18next';

import { AppText } from '@/components/AppText';
import { Button } from '@/components/Button';
import { Field, type FieldMessage } from '@/components/Field';
import { Header } from '@/components/Header';
import { HelpCard } from '@/components/HelpCard';
import { Notice } from '@/components/Notice';
import { ReadableText } from '@/components/ReadableText';
import { Screen } from '@/components/Screen';
import { TextInputBox, type TextInputHandle } from '@/components/TextInputBox';
import { checkFamilyOk, claimSlip, makeFamilyLink } from '@/join/joinApi';
import { claimCodeProblem, formatClaimCode } from '@/join/rules';
import { useFamilyOk } from '@/join/useFamilyOk';
import { useAppState } from '@/state/AppState';
import { invalidateAccessToken } from '@/state/session';
import { useTheme } from '@/theme/ThemeProvider';
import { radius, space } from '@/theme/tokens';

function backOrHome() {
  if (router.canGoBack()) router.back();
  else router.replace('/home');
}

const MESSAGES = {
  format: 'consent.errors.format',
  lookalike: 'consent.errors.lookalike',
  not_accepted: 'consent.errors.notAccepted',
} as const;

const STEPS = [
  { icon: School, text: 'consent.step1' },
  { icon: MailOpen, text: 'consent.step2' },
  { icon: Lock, text: 'consent.step3' },
] as const;

export default function ConsentScreen() {
  const { profiles, session } = useAppState();
  const [slip, setSlip] = useState(false);
  const alone = profiles.find((p) => p.studentId === session?.studentId)?.alone === true;
  if (alone) return <FamilyLinkConsent />;
  return slip ? <SlipConsent onBack={() => setSlip(false)} /> : <SchoolEmailConsent onSlip={() => setSlip(true)} />;
}

/** Leaves S-04: back to where the student came from, or on to Home at the end of onboarding. */
function useLeave() {
  const { onboardingDone, finishOnboarding } = useAppState();
  return async () => {
    if (onboardingDone) {
      backOrHome(); // came from the Home banner
      return;
    }
    await finishOnboarding();
    // Through index.tsx, so a second student on a shared phone sets a PIN before Home (AUDIT-5A-003).
    setTimeout(() => router.replace('/'), 0);
  };
}

/**
 * A 401: lock the profile instead of deleting it, so its played answers stay on the phone for a re-link
 * (AUDIT-5A-007). The cached access token is dropped, so the next sign-in refreshes it.
 */
function useSignedOut() {
  const { lock } = useAppState();
  return async () => {
    invalidateAccessToken();
    await lock();
  };
}

function SchoolEmailConsent({ onSlip }: { onSlip: () => void }) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const { session, onboardingDone, consentGranted } = useAppState();
  const signedOut = useSignedOut();
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  useFamilyOk();

  const leave = useLeave();

  // Approved, here or found by useFamilyOk: move on by itself, once.
  const granted = session?.consentState === 'granted';
  const moved = useRef(false);
  const go = useRef(leave);
  useEffect(() => {
    go.current = leave;
  });
  useEffect(() => {
    if (!granted || moved.current) return;
    moved.current = true;
    void go.current().catch(() => undefined);
  }, [granted]);

  async function check() {
    if (busy) return;
    setNotice(null);
    setBusy(true);
    try {
      const result = await checkFamilyOk();
      if (result === 'granted') await consentGranted();
      else if (result === 'signed_out') await signedOut();
      else if (result === 'waiting') setNotice(t('consent.notYet'));
      else setNotice(t(result === 'offline' ? 'consent.offline' : 'onboarding.join.errors.failed'));
    } catch {
      setNotice(t('onboarding.join.errors.failed')); // the phone's own storage failed: the student can press again
    } finally {
      setBusy(false);
    }
  }

  return (
    <Screen
      footer={
        <View style={styles.footer}>
          {notice ? <Notice text={notice} /> : null}
          <Button label={busy ? t('consent.checking') : t('consent.check')} onPress={() => void check()} busy={busy} />
          <Button kind="text" label={t('consent.slip.open')} onPress={onSlip} disabled={busy} />
          <Button kind="text" label={t('consent.later')} onPress={() => void leave().catch(() => undefined)} disabled={busy} />
        </View>
      }
    >
      <Header title={t('consent.header')} onBack={onboardingDone ? backOrHome : undefined} help={t('consent.help')} />
      <AppText variant="displayL" accessibilityRole="header">
        {t('consent.title')}
      </AppText>
      <ReadableText id="consent" variant="bodyL" text={t('consent.body')} />
      {STEPS.map(({ icon: Icon, text }) => (
        <View key={text} style={[styles.step, { backgroundColor: colors.sunken }]}>
          <Icon color={colors.secondaryText} size={26} accessibilityElementsHidden importantForAccessibility="no" />
          <AppText style={styles.grow}>{t(text)}</AppText>
        </View>
      ))}
    </Screen>
  );
}

function FamilyLinkConsent() {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const { onboardingDone, consentGranted } = useAppState();
  const signedOut = useSignedOut();
  const leave = useLeave();
  const [busy, setBusy] = useState<'send' | 'check' | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  async function send() {
    if (busy) return;
    setNotice(null);
    setBusy('send');
    const outcome = await makeFamilyLink();
    setBusy(null);
    switch (outcome.kind) {
      case 'made':
        setNotice(t('consent.link.sent'));
        Share.share({ message: t('consent.link.message', { url: outcome.url }) }).catch(() => undefined);
        return;
      case 'signed_out':
        await signedOut();
        return;
      case 'too_many':
        setNotice(t('consent.link.tooMany'));
        return;
      case 'offline':
        setNotice(t('consent.offline'));
        return;
      case 'failed':
        setNotice(t('onboarding.join.errors.failed'));
    }
  }

  async function check() {
    if (busy) return;
    setNotice(null);
    setBusy('check');
    const result = await checkFamilyOk();
    setBusy(null);
    if (result === 'granted') {
      await consentGranted();
      await leave();
    } else if (result === 'waiting') setNotice(t('consent.link.waiting'));
    else if (result === 'signed_out') await signedOut();
    else setNotice(t(result === 'offline' ? 'consent.offline' : 'onboarding.join.errors.failed'));
  }

  return (
    <Screen
      footer={
        <View style={styles.footer}>
          {notice ? <Notice text={notice} /> : null}
          <Button label={busy === 'send' ? t('consent.link.sending') : t('consent.link.send')} onPress={send} busy={busy === 'send'} disabled={!!busy} />
          <Button
            kind="text"
            label={busy === 'check' ? t('consent.link.checking') : t('consent.link.check')}
            onPress={check}
            busy={busy === 'check'}
            disabled={!!busy}
          />
          <Button kind="text" label={t('consent.later')} onPress={leave} disabled={!!busy} />
        </View>
      }
    >
      <Header title={t('consent.header')} onBack={onboardingDone ? backOrHome : undefined} help={t('consent.link.help')} />
      <AppText variant="displayL" accessibilityRole="header">
        {t('consent.link.title')}
      </AppText>
      <View style={[styles.how, { backgroundColor: colors.sunken }]}>
        <Send color={colors.secondaryText} size={28} accessibilityElementsHidden importantForAccessibility="no" />
        <View style={styles.howText}>
          <ReadableText id="consent-link" text={t('consent.link.body')} />
        </View>
      </View>
      <AppText color="muted">{t('consent.waiting')}</AppText>
    </Screen>
  );
}

/** FR-05a: the paper form stays for a family without email. */
function SlipConsent({ onBack }: { onBack: () => void }) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const { consentGranted } = useAppState();
  const signedOut = useSignedOut();
  const leave = useLeave();

  const [code, setCode] = useState('');
  const [shown, setShown] = useState<keyof typeof MESSAGES | null>(null);
  const [failures, setFailures] = useState(0);
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const ref = useRef<TextInputHandle>(null);

  async function claim() {
    if (busy) return;
    setNotice(null);
    const problem = claimCodeProblem(code);
    if (problem) {
      setShown(problem === 'lookalike' ? 'lookalike' : 'format');
      setFailures((n) => n + 1);
      ref.current?.focus();
      return;
    }
    setBusy(true);
    const outcome = await claimSlip(code).catch(() => ({ kind: 'failed' }) as const); // the phone's own storage failed
    setBusy(false);
    switch (outcome.kind) {
      case 'granted':
        await consentGranted();
        await leave();
        return;
      case 'format':
        setShown('format');
        return;
      case 'code_not_accepted':
        setShown('not_accepted');
        setFailures((n) => n + 1);
        ref.current?.focus();
        return;
      case 'signed_out':
        await signedOut();
        return;
      case 'school_inactive':
        setNotice(t('onboarding.join.errors.schoolInactive'));
        return;
      case 'device_blocked':
        setNotice(t('onboarding.join.errors.deviceBlocked'));
        return;
      case 'too_many':
        setNotice(t('onboarding.join.errors.tooMany', { minutes: outcome.minutes }));
        return;
      case 'offline':
        setNotice(t('consent.offline'));
        return;
      case 'failed':
        setNotice(t('onboarding.join.errors.failed'));
    }
  }

  const message: FieldMessage = shown ? { tone: 'error', text: t(MESSAGES[shown]) } : null;

  return (
    <Screen
      footer={
        <View style={styles.footer}>
          {notice ? <Notice text={notice} /> : null}
          <Button label={busy ? t('consent.checking') : t('consent.submit')} onPress={() => void claim()} busy={busy} />
          <Button kind="text" label={t('consent.slip.back')} onPress={onBack} disabled={busy} />
        </View>
      }
    >
      <Header
        title={t('consent.header')}
        onBack={onBack}
        help={t('consent.slip.help')}
      />
      <AppText variant="displayL" accessibilityRole="header">
        {t('consent.slip.title')}
      </AppText>
      <View style={[styles.how, { backgroundColor: colors.sunken }]}>
        <FileSignature color={colors.secondaryText} size={28} accessibilityElementsHidden importantForAccessibility="no" />
        <View style={styles.howText}>
          <ReadableText id="consent-slip" text={t('consent.slip.body')} />
        </View>
      </View>

      <Field label={t('consent.codeLabel')} hint={t('consent.codeHint')} message={message}>
        <TextInputBox
          ref={ref}
          code
          value={code}
          onChangeText={(raw) => {
            const next = formatClaimCode(raw);
            setCode(next);
            setNotice(null);
            if (claimCodeProblem(next) === null || shown === 'not_accepted') setShown(null);
          }}
          onBlur={() => {
            const problem = code ? claimCodeProblem(code) : null;
            if (problem) setShown(problem === 'lookalike' ? 'lookalike' : 'format');
          }}
          autoCapitalize="characters"
          autoCorrect={false}
          autoComplete="off"
          spellCheck={false}
          maxLength={9}
          invalid={!!shown}
          accessibilityLabel={t('consent.codeLabel')}
          accessibilityHint={t('consent.codeHint')}
          returnKeyType="done"
          onSubmitEditing={() => void claim()}
        />
      </Field>

      {failures >= 2 ? <HelpCard title={t('consent.helpTitle')} body={t('consent.helpBody')} /> : null}

      <AppText color="muted">{t('consent.waiting')}</AppText>
    </Screen>
  );
}

const styles = StyleSheet.create({
  footer: { gap: space[1] },
  how: { flexDirection: 'row', gap: space[3], padding: space[4], borderRadius: radius.lg, alignItems: 'flex-start' },
  howText: { flex: 1 },
  step: { flexDirection: 'row', alignItems: 'center', gap: space[3], padding: space[4], borderRadius: radius.lg },
  grow: { flex: 1 },
});
