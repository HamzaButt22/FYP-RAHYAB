// S-03 Join, with the field help of S-03e (FR-03, FR-04, FR-100, FR-102, FR-103).
//
// The class code comes first and shows the school, class and teacher it belongs to (FR-116). Then the name and
// roll number (the teacher knows the student by them), an optional nickname, and the birth month and year. The
// class comes from the code; a student joining on their own picks it and needs a nickname. Each field is checked when the student
// leaves it and again on Next (never on every keystroke), and an error clears as soon as the value is
// right. The server checks everything again (backend/api/src/rahyaab_api/routers/student_auth.py).
// An under-13 birth date goes to a neutral stop screen and nothing is sent (FR-04).
// After joining: S-04 (the family's consent slip), or Home if a slip was already claimed.
// With `alone=1` (FR-03 individual path) there is no class code: S-04 then sends a family link instead.

import { router, useLocalSearchParams } from 'expo-router';
import { useRef, useState } from 'react';
import { AccessibilityInfo, StyleSheet, View } from 'react-native';
import { useTranslation } from 'react-i18next';

import { AppText } from '@/components/AppText';
import { Button } from '@/components/Button';
import { ChoiceRow } from '@/components/ChoiceRow';
import { Field, type FieldMessage } from '@/components/Field';
import { Header } from '@/components/Header';
import { HelpCard } from '@/components/HelpCard';
import { IdeaChips } from '@/components/IdeaChips';
import { Notice } from '@/components/Notice';
import { Screen } from '@/components/Screen';
import { SelectBox } from '@/components/SelectBox';
import { TextInputBox, type TextInputHandle } from '@/components/TextInputBox';
import { joinClass, lookUpClass, type ClassFound, type JoinField, type LookUpOutcome } from '@/join/joinApi';
import { nicknameIdeas, takenVariants } from '@/join/nicknameIdeas';
import {
  birthYears,
  classCodeProblem,
  CLASS_CODE_LENGTH,
  cleanName,
  cleanNickname,
  cleanRoll,
  formatClassCode,
  fullClassCode,
  isUnderMinimumAge,
  NAME_MAX,
  nameProblem,
  NICKNAME_MAX,
  nicknameProblem,
  ROLL_MAX,
  rollProblem,
} from '@/join/rules';
import { useAppState } from '@/state/AppState';
import { useTheme } from '@/theme/ThemeProvider';
import { radius, space } from '@/theme/tokens';

type FieldName = 'code' | 'name' | 'roll' | 'nickname' | 'grade' | 'birth';
const GRADES = [8, 9, 10, 11, 12] as const;
const HELP_AFTER_FAILURES = 2;

const CODE_MESSAGES = {
  required: 'onboarding.join.errors.codeFormat',
  format: 'onboarding.join.errors.codeFormat',
  lookalike: 'onboarding.join.errors.codeLookalike',
  not_accepted: 'onboarding.join.errors.codeNotAccepted',
  class_inactive: 'onboarding.join.errors.classInactive',
} as const;
const NAME_MESSAGES = {
  required: 'onboarding.join.errors.nameRequired',
  contains_phone: 'onboarding.join.errors.namePhone',
  format: 'onboarding.join.errors.nameFormat',
} as const;
const ROLL_MESSAGES = {
  required: 'onboarding.join.errors.rollRequired',
  format: 'onboarding.join.errors.rollFormat',
  taken: 'onboarding.join.errors.rollTaken',
} as const;
const NICKNAME_MESSAGES = {
  required: 'onboarding.join.errors.nicknameRequired',
  too_short: 'onboarding.join.errors.nicknameFormat',
  too_long: 'onboarding.join.errors.nicknameFormat',
  format: 'onboarding.join.errors.nicknameFormat',
  contains_phone: 'onboarding.join.errors.nicknamePhone',
  full_name: 'onboarding.join.errors.nicknameFullName',
  taken: 'onboarding.join.errors.nicknameTaken',
} as const;
const OTHER_MESSAGES = {
  grade: 'onboarding.join.errors.gradeRequired',
  birth: 'onboarding.join.errors.birthRequired',
} as const;

type Shown = Record<FieldName, string | null>;
const NONE: Shown = { code: null, name: null, roll: null, nickname: null, grade: null, birth: null };

export default function JoinScreen() {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const { signedIn, finishOnboarding } = useAppState();
  const alone = useLocalSearchParams<{ alone?: string }>().alone === '1';

  const [code, setCode] = useState('');
  const [found, setFound] = useState<{ code: string; cls: ClassFound } | null>(null);
  const [name, setName] = useState('');
  const [roll, setRoll] = useState('');
  const [nickname, setNickname] = useState('');
  const [grade, setGrade] = useState<number | null>(null);
  const [birthYear, setBirthYear] = useState<number | null>(null);
  const [birthMonth, setBirthMonth] = useState<number | null>(null);

  // The problem code shown under each field (set on leaving the field, on Next, or by the server).
  const [shown, setShown] = useState<Shown>(NONE);
  const [visited, setVisited] = useState({ code: false, name: false, roll: false, nickname: false });
  const [codeFailures, setCodeFailures] = useState(0);
  const [notice, setNotice] = useState<string | null>(null);
  const [ideas, setIdeas] = useState(() => nicknameIdeas());
  const [variants, setVariants] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);

  const codeRef = useRef<TextInputHandle>(null);
  const nameRef = useRef<TextInputHandle>(null);
  const rollRef = useRef<TextInputHandle>(null);
  const nicknameRef = useRef<TextInputHandle>(null);

  // ------------------------------------------------------------------------------ the rules, live
  const problems: Shown = {
    code: alone ? null : code ? classCodeProblem(code) : 'required',
    name: alone ? null : nameProblem(cleanName(name)),
    roll: alone ? null : rollProblem(cleanRoll(roll)),
    nickname: nickname.trim() ? nicknameProblem(cleanNickname(nickname)) : alone ? 'required' : null,
    grade: alone && grade === null ? 'required' : null, // in a class, the class has its own grade
    birth: birthYear === null || birthMonth === null ? 'required' : null,
  };

  function message(field: FieldName): string {
    const problem = shown[field] ?? 'required';
    if (field === 'code') return t(CODE_MESSAGES[problem as keyof typeof CODE_MESSAGES] ?? CODE_MESSAGES.format);
    if (field === 'name') return t(NAME_MESSAGES[problem as keyof typeof NAME_MESSAGES] ?? NAME_MESSAGES.format);
    if (field === 'roll') return t(ROLL_MESSAGES[problem as keyof typeof ROLL_MESSAGES] ?? ROLL_MESSAGES.format);
    if (field === 'nickname') {
      return t(NICKNAME_MESSAGES[problem as keyof typeof NICKNAME_MESSAGES] ?? NICKNAME_MESSAGES.format);
    }
    return t(OTHER_MESSAGES[field]);
  }

  function fieldMessage(field: FieldName, success = false): FieldMessage {
    if (shown[field]) return { tone: 'error', text: message(field) };
    if (success) return { tone: 'success', text: t('onboarding.join.looksRight') };
    return null;
  }

  /** On change: an error clears as soon as the value is right; a new error waits for blur or Next. */
  function changed(field: FieldName, problem: string | null) {
    setNotice(null);
    if (problem === null) setShown((s) => ({ ...s, [field]: null }));
  }

  /** Which class is this? Asked once per code. Null when it was found; else the answer to explain. */
  async function findClass(): Promise<Exclude<LookUpOutcome, { kind: 'found' }> | null> {
    const full = fullClassCode(code);
    if (found?.code === full) return null;
    const answer = await lookUpClass(full);
    if (answer.kind !== 'found') return answer;
    setFound({ code: full, cls: answer.found });
    AccessibilityInfo.announceForAccessibility(classLine(answer.found));
    return null;
  }

  function classLine(cls: ClassFound): string {
    const where = t('onboarding.join.classFound', { class: cls.class_name, school: cls.school });
    return cls.teachers.length ? `${where} ${t('onboarding.join.classTeacher', { names: cls.teachers.join(', ') })}` : where;
  }

  /** Leaving the code box: show the class when we can. Anything but a wrong code waits for Next. */
  function leftCode() {
    left('code');
    if (!alone && code && !classCodeProblem(code)) {
      void findClass().then((problem) => {
        if (problem?.kind === 'code_not_accepted') setShown((s) => ({ ...s, code: 'not_accepted' }));
        if (problem?.kind === 'class_inactive') setShown((s) => ({ ...s, code: 'class_inactive' }));
      }, () => undefined);
    }
  }

  function left(field: 'code' | 'name' | 'roll' | 'nickname') {
    setVisited((v) => ({ ...v, [field]: true }));
    const problem = problems[field];
    if (problem === 'required') {
      // Leaving an empty field is fine until Next; an error Next already showed stays until it is fixed.
      return;
    }
    setShown((s) => ({ ...s, [field]: problem }));
    if (field === 'code' && problem) setCodeFailures((n) => n + 1);
  }

  /** A tapped idea fills the box; it already passes the rules, so the error and the ideas go away. */
  function pickNickname(idea: string) {
    setNickname(idea);
    setVisited((v) => ({ ...v, nickname: true }));
    setShown((s) => ({ ...s, nickname: null }));
    setNotice(null);
  }

  function showFirst(next: Shown) {
    setShown(next);
    if (next.code) {
      setCodeFailures((n) => n + 1);
      codeRef.current?.focus();
    } else if (next.name) nameRef.current?.focus();
    else if (next.roll) rollRef.current?.focus();
    else if (next.nickname) nicknameRef.current?.focus();
    const first = (['code', 'name', 'roll', 'nickname', 'grade', 'birth'] as const).find((f) => next[f]);
    if (first) AccessibilityInfo.announceForAccessibility(t('onboarding.join.fixFields'));
  }

  // ------------------------------------------------------------------------------------ submit
  async function next() {
    try {
      await nextNow();
    } catch {
      // the phone's own storage failed: say so, and let the student press again
      setBusy(false);
      setNotice(t('onboarding.join.errors.failed'));
    }
  }

  async function nextNow() {
    if (busy) return;
    setNotice(null);
    if (Object.values(problems).some(Boolean)) {
      showFirst(problems);
      return;
    }
    if (isUnderMinimumAge(birthYear!, birthMonth!)) {
      router.replace('/age-stop'); // the form is dropped; nothing was sent
      return;
    }
    setBusy(true);
    const wrongClass = alone ? null : await findClass();
    const outcome = wrongClass ?? await joinClass({
      classCode: alone ? null : fullClassCode(code),
      name: cleanName(name),
      rollNumber: cleanRoll(roll),
      nickname: cleanNickname(nickname),
      grade: grade ?? 8, // in a class the server uses the class's own grade
      birthYear: birthYear!,
      birthMonth: birthMonth!,
      lang: 'en',
    });
    if (outcome.kind === 'joined') {
      // Navigation follows the new state (index.tsx): Home when a slip was already claimed, else S-04.
      if (outcome.session.consentState === 'granted') await finishOnboarding();
      await signedIn(outcome.session);
      return;
    }
    setBusy(false);
    switch (outcome.kind) {
      case 'age_stop':
        router.replace('/age-stop');
        return;
      case 'fields':
        if (outcome.errors.some((e) => e.field === 'nickname' && e.code === 'taken')) {
          setVariants(takenVariants(cleanNickname(nickname)));
        }
        showFirst(fromServer(outcome.errors));
        return;
      case 'code_not_accepted':
        showFirst({ ...NONE, code: 'not_accepted' });
        return;
      case 'class_inactive':
        showFirst({ ...NONE, code: 'class_inactive' });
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
        setNotice(t('onboarding.join.errors.offline'));
        return;
      case 'failed':
        setNotice(t('onboarding.join.errors.failed'));
    }
  }

  const months = t('onboarding.join.months', { returnObjects: true }) as string[];
  const monthOptions = months.map((label, i) => ({ value: i + 1, label }));
  const yearOptions = birthYears().map((y) => ({ value: y, label: String(y) }));

  return (
    <Screen
      footer={
        <View style={styles.footer}>
          {/* Next to the button, so it is seen without scrolling. */}
          {notice ? <Notice text={notice} /> : null}
          <Button
            label={busy ? t('onboarding.join.joining') : t('onboarding.join.next')}
            onPress={next}
            busy={busy}
          />
        </View>
      }
    >
      <Header
        title={t(alone ? 'onboarding.join.aloneHeader' : 'onboarding.join.header')}
        onBack={() => router.back()}
        help={t(alone ? 'onboarding.join.aloneHelp' : 'onboarding.join.help')}
      />
      <AppText variant="displayL" accessibilityRole="header">
        {t('onboarding.join.title')}
      </AppText>

      {alone ? <AppText color="muted">{t('onboarding.join.aloneNote')}</AppText> : (
      <Field label={t('onboarding.join.codeLabel')} hint={t('onboarding.join.codeHint')} message={fieldMessage('code', visited.code && !problems.code)}>
        <TextInputBox
          ref={codeRef}
          code
          value={code}
          onChangeText={(raw) => {
            const next = formatClassCode(raw);
            setCode(next);
            changed('code', classCodeProblem(next));
            setFound(null);
            if (shown.code === 'not_accepted' || shown.code === 'class_inactive') setShown((s) => ({ ...s, code: null }));
          }}
          onBlur={leftCode}
          autoCapitalize="characters"
          autoCorrect={false}
          autoComplete="off"
          spellCheck={false}
          maxLength={CLASS_CODE_LENGTH + 1}
          invalid={!!shown.code}
          accessibilityLabel={t('onboarding.join.codeLabel')}
          accessibilityHint={t('onboarding.join.codeHint')}
          returnKeyType="next"
          onSubmitEditing={() => nameRef.current?.focus()}
        />
      </Field>
      )}

      {codeFailures >= HELP_AFTER_FAILURES ? (
        <HelpCard title={t('onboarding.join.codeHelpTitle')} body={t('onboarding.join.codeHelpBody')} />
      ) : null}

      {alone ? null : (
        <>
          {found ? (
            <View style={[styles.privacy, { backgroundColor: colors.sunken }]} accessibilityLiveRegion="polite">
              <AppText>{classLine(found.cls)}</AppText>
            </View>
          ) : null}
          <Field
            label={t('onboarding.join.nameLabel')}
            hint={t('onboarding.join.nameHint')}
            message={fieldMessage('name', visited.name && !problems.name)}
          >
            <TextInputBox
              ref={nameRef}
              value={name}
              onChangeText={(raw) => {
                setName(raw);
                changed('name', nameProblem(cleanName(raw)));
              }}
              onBlur={() => left('name')}
              autoCorrect={false}
              autoComplete="off"
              autoCapitalize="words"
              maxLength={NAME_MAX + 10}
              invalid={!!shown.name}
              accessibilityLabel={t('onboarding.join.nameLabel')}
              accessibilityHint={t('onboarding.join.nameHint')}
              returnKeyType="next"
              onSubmitEditing={() => rollRef.current?.focus()}
            />
          </Field>
          <Field
            label={t('onboarding.join.rollLabel')}
            hint={t('onboarding.join.rollHint')}
            message={fieldMessage('roll', visited.roll && !problems.roll)}
          >
            <TextInputBox
              ref={rollRef}
              value={roll}
              onChangeText={(raw) => {
                setRoll(raw);
                changed('roll', rollProblem(cleanRoll(raw)));
              }}
              onBlur={() => left('roll')}
              autoCorrect={false}
              autoComplete="off"
              autoCapitalize="characters"
              maxLength={ROLL_MAX + 6}
              invalid={!!shown.roll}
              accessibilityLabel={t('onboarding.join.rollLabel')}
              accessibilityHint={t('onboarding.join.rollHint')}
              returnKeyType="next"
              onSubmitEditing={() => nicknameRef.current?.focus()}
            />
          </Field>
        </>
      )}

      <Field
        label={t(alone ? 'onboarding.join.nicknameLabel' : 'onboarding.join.nicknameOptional')}
        hint={t(alone ? 'onboarding.join.nicknameHint' : 'onboarding.join.nicknameOptionalHint')}
        message={fieldMessage('nickname', visited.nickname && !!nickname.trim() && !problems.nickname)}
      >
        <TextInputBox
          ref={nicknameRef}
          value={nickname}
          onChangeText={(raw) => {
            setNickname(raw);
            changed('nickname', raw.trim() ? nicknameProblem(cleanNickname(raw)) : alone ? 'required' : null);
          }}
          onBlur={() => left('nickname')}
          autoCorrect={false}
          autoComplete="off"
          autoCapitalize="none"
          maxLength={NICKNAME_MAX + 10}
          invalid={!!shown.nickname}
          accessibilityLabel={t(alone ? 'onboarding.join.nicknameLabel' : 'onboarding.join.nicknameOptional')}
          accessibilityHint={t(alone ? 'onboarding.join.nicknameHint' : 'onboarding.join.nicknameOptionalHint')}
        />
      </Field>

      {shown.nickname === 'taken' ? (
        <IdeaChips
          title={t('onboarding.join.takenIdeas')}
          ideas={variants}
          onPick={pickNickname}
          pickLabel={(idea) => t('onboarding.join.useIdea', { idea })}
        />
      ) : (alone && !nickname.trim()) || shown.nickname ? (
        <IdeaChips
          title={t('onboarding.join.ideas')}
          ideas={ideas}
          onPick={pickNickname}
          pickLabel={(idea) => t('onboarding.join.useIdea', { idea })}
          moreLabel={t('onboarding.join.moreIdeas')}
          onMore={() => setIdeas(nicknameIdeas())}
        />
      ) : null}

      {alone ? (
      <Field label={t('onboarding.join.gradeLabel')} message={fieldMessage('grade')} groupRole="radiogroup">
        <ChoiceRow
          options={GRADES}
          value={grade as (typeof GRADES)[number] | null}
          onChange={(g) => {
            setGrade(g);
            changed('grade', null);
          }}
          optionLabel={(g) => t('onboarding.join.gradeOption', { grade: g })}
          invalid={!!shown.grade}
        />
      </Field>
      ) : null}

      <Field label={t('onboarding.join.birthLabel')} hint={t('onboarding.join.birthHint')} message={fieldMessage('birth')}>
        <View style={styles.pair}>
          <View style={styles.month}>
            <SelectBox
              placeholder={t('onboarding.join.monthPlaceholder')}
              accessibilityLabel={t('onboarding.join.monthLabel')}
              sheetTitle={t('onboarding.join.monthLabel')}
              closeLabel={t('common.close')}
              options={monthOptions}
              value={birthMonth}
              onChange={(m) => {
                setBirthMonth(m);
                changed('birth', birthYear === null ? 'required' : null);
              }}
              invalid={!!shown.birth && birthMonth === null}
            />
          </View>
          <View style={styles.year}>
            <SelectBox
              placeholder={t('onboarding.join.yearPlaceholder')}
              accessibilityLabel={t('onboarding.join.yearLabel')}
              sheetTitle={t('onboarding.join.yearLabel')}
              closeLabel={t('common.close')}
              options={yearOptions}
              value={birthYear}
              onChange={(y) => {
                setBirthYear(y);
                changed('birth', birthMonth === null ? 'required' : null);
              }}
              invalid={!!shown.birth && birthYear === null}
            />
          </View>
        </View>
      </Field>

      <View style={[styles.privacy, { backgroundColor: colors.sunken }]}>
        <AppText color="muted">{t(alone ? 'onboarding.join.alonePrivacy' : 'onboarding.join.privacy')}</AppText>
      </View>

    </Screen>
  );
}

/** Field errors from the server (422) mapped onto the fields on screen. */
function fromServer(errors: { field: JoinField; code: string }[]): Shown {
  const shown: Shown = { ...NONE };
  for (const { field, code } of errors) {
    if (field === 'class_code') shown.code ??= code;
    else if (field === 'name') shown.name ??= code;
    else if (field === 'roll_number') shown.roll ??= code;
    else if (field === 'nickname') shown.nickname ??= code;
    else if (field === 'grade') shown.grade ??= code;
    else shown.birth ??= code;
  }
  return shown;
}

const styles = StyleSheet.create({
  pair: { flexDirection: 'row', gap: space[3] },
  month: { flex: 3 },
  year: { flex: 2 },
  privacy: { padding: space[4], borderRadius: radius.lg },
  footer: { gap: space[3] },
});
