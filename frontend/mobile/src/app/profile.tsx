// S-05 "Your details" with the class check-in (S-31; FR-08, FR-101, FR-104): the class, the board, the current
// group, the student's situation and optional marks, which the results use (a Matric group with or without
// Biology opens or closes doors; marks add a little to the fit, 10%, and never close a door). A new class
// keeps the group only if that class can have it; when Home asked for a check-in, saving confirms the class.
// Saved with a merge patch; the next result is ranked for the new details, the old results kept.

import { router } from 'expo-router';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { StyleSheet, View, useWindowDimensions } from 'react-native';
import { useTranslation } from 'react-i18next';

import { AppText } from '@/components/AppText';
import { Button } from '@/components/Button';
import { IdentityCard } from '@/components/IdentityCard';
import { LoadingNote } from '@/components/LoadingNote';
import { Field, type FieldMessage } from '@/components/Field';
import { Header } from '@/components/Header';
import { Screen } from '@/components/Screen';
import { SelectBox, type SelectOption } from '@/components/SelectBox';
import { TextInputBox } from '@/components/TextInputBox';
import { STREAMS } from '@/library/data';
import {
  BOARDS,
  CLASSES,
  MARKS_SUBJECTS,
  SITUATIONS,
  parseMark,
  changedFields,
  groupKind,
  groupLabelKey,
  groupsFor,
  saveWithCheckIn,
  withClass,
  type Details,
  type Marks,
  type Profile,
  type Subject,
} from '@/profile/profile';
import { cachedProfile, loadProfile, saveDetails } from '@/profile/profileApi';
import { useAppState } from '@/state/AppState';
import { getKv } from '@/sync/runtime';
import { useTheme } from '@/theme/ThemeProvider';
import { space } from '@/theme/tokens';

const NONE = '__none__'; // the "Not sure yet" / "None of these" option

type Loaded = { kind: 'loading' } | { kind: 'offline' } | { kind: 'problem' } | { kind: 'ready'; profile: Profile };

const goBack = () => (router.canGoBack() ? router.back() : router.replace('/you'));

/** Keys built at run time (group, board, situation ids); profile.test.ts checks every one exists. */
function useTx(): (key: string, options?: Record<string, unknown>) => string {
  const { t } = useTranslation();
  return t as unknown as (key: string, options?: Record<string, unknown>) => string;
}

export default function ProfileScreen() {
  const { t } = useTranslation();
  const tx = useTx();
  const { session } = useAppState();
  const studentId = session?.studentId ?? '';
  const [loaded, setLoaded] = useState<Loaded>({ kind: 'loading' });
  const [draft, setDraft] = useState<Details | null>(null);
  const [message, setMessage] = useState<FieldMessage>(null);
  const [groupError, setGroupError] = useState(false);
  const [saving, setSaving] = useState(false);
  /** What is typed in each marks box (a box can hold text that is not a mark yet). */
  const [typed, setTyped] = useState<Partial<Record<Subject, string>>>({});
  const { layout } = useTheme();
  const { fontScale } = useWindowDimensions();
  // Marks boxes: 4 a row on tablets, 2 on phones, 1 when the text is very large (labels would not line up).
  const markWidth = layout.columns > 1 ? '23%' : fontScale > 1.3 ? '100%' : '47%';

  const fetchProfile = useCallback(() => {
    const run = async () => {
      const kv = await getKv();
      const cached = cachedProfile(kv, studentId);
      if (cached) setLoaded({ kind: 'ready', profile: cached }); // show what we have while asking the server
      const r = await loadProfile(kv, studentId);
      if (r.kind === 'ready') setLoaded(r);
      else if (!cached) setLoaded({ kind: r.kind === 'offline' ? 'offline' : 'problem' });
    };
    void run().catch(() => setLoaded({ kind: 'problem' }));
  }, [studentId]);
  useEffect(fetchProfile, [fetchProfile]);
  const retry = () => {
    setLoaded({ kind: 'loading' });
    fetchProfile();
  };

  const profile = loaded.kind === 'ready' ? loaded.profile : null;
  const saved: Details | null = profile
    ? {
        grade: profile.grade,
        board: profile.board,
        current_group: profile.current_group,
        previous_group: profile.previous_group ?? null,
        situation: profile.situation,
        marks: profile.marks,
      }
    : null;
  const current = draft ?? saved;
  const grade = current?.grade ?? 8;

  const boardOptions: SelectOption<string>[] = useMemo(
    () => BOARDS.map((b) => ({ value: b, label: tx(`profile.boards.${b}`) })),
    [tx],
  );
  const classOptions: SelectOption<string>[] = useMemo(
    () => CLASSES.map((n) => ({ value: String(n), label: t('profile.classValue', { n }) })),
    [t],
  );
  const board = current?.board ?? null;
  // The class and board picked here, not the saved ones (the same rule the API checks, profile.py groups_for).
  const groupOptions: SelectOption<string>[] = useMemo(
    () => [
      ...groupsFor(STREAMS, grade, board).map((g) => ({ value: g, label: tx(groupLabelKey(grade, g)) })),
      { value: NONE, label: t('profile.notSure') },
    ],
    [grade, board, t, tx],
  );
  // Class 11-12: the Matric group from before says which streams the earlier subjects fit.
  const previousOptions: SelectOption<string>[] = useMemo(
    () => [
      ...groupsFor(STREAMS, 10, board).map((g) => ({ value: g, label: tx(groupLabelKey(10, g)) })),
      { value: NONE, label: t('profile.notSure') },
    ],
    [board, t, tx],
  );
  const situationOptions: SelectOption<string>[] = useMemo(
    () => [
      ...SITUATIONS.map((s) => ({ value: s, label: tx(`profile.situations.${s}`) })),
      { value: NONE, label: t('profile.situationNone') },
    ],
    [t, tx],
  );

  function change(next: Partial<Details>) {
    if (!current) return;
    setDraft({ ...current, ...next });
    setMessage(null);
    setGroupError(false);
  }

  const markText = (s: Subject) => typed[s] ?? (current?.marks?.[s] !== undefined ? String(current.marks[s]) : '');
  const badMarks = MARKS_SUBJECTS.filter((s) => parseMark(markText(s)) === 'invalid');

  function typeMark(subject: Subject, text: string) {
    setTyped((t0) => ({ ...t0, [subject]: text }));
    const value = parseMark(text);
    if (value === 'invalid' || !current) return; // shown under the box; saving waits until it is fixed
    const marks: Marks = { ...(current.marks ?? {}) };
    if (value === null) delete marks[subject];
    else marks[subject] = value;
    change({ marks });
  }

  async function save() {
    if (!saved || !current || saving) return;
    if (badMarks.length) {
      setMessage({ tone: 'error', text: t('profile.marks.invalid') });
      return;
    }
    const patch = saveWithCheckIn(changedFields(saved, current), current.grade, profile?.check_in_due === true);
    if (Object.keys(patch).length === 0) {
      setMessage({ tone: 'success', text: t('profile.saved') });
      return;
    }
    setSaving(true);
    try {
      const r = await saveDetails(await getKv(), studentId, patch);
      if (r.kind === 'ready') {
        setLoaded(r);
        setDraft(null);
        setTyped({});
        setMessage({ tone: 'success', text: t('profile.saved') });
      } else if (r.kind === 'invalid' && r.field === 'current_group') {
        setGroupError(true);
        setMessage({ tone: 'error', text: r.code === 'not_on_your_board' ? t('profile.notOnYourBoard') : t('profile.notForYourClass') });
      } else {
        setMessage({ tone: 'error', text: r.kind === 'offline' ? t('profile.offline') : t('profile.problem') });
      }
    } finally {
      setSaving(false);
    }
  }

  const kind = groupKind(grade);

  return (
    <Screen
      footer={
        profile ? (
          <>
            {/* Next to the button, so "Saved." is seen however long the form is. */}
            {message && !groupError ? (
              <AppText color={message.tone === 'success' ? 'success' : 'danger'} accessibilityLiveRegion="polite">
                {message.text}
              </AppText>
            ) : null}
            <Button label={saving ? t('profile.saving') : t('profile.save')} onPress={save} disabled={saving} />
          </>
        ) : null
      }
    >
      <Header title={t('profile.title')} onBack={goBack} help={t('profile.help')} />

      {loaded.kind === 'loading' ? <LoadingNote label={t('profile.loading')} /> : null}
      {loaded.kind === 'offline' || loaded.kind === 'problem' ? (
        <View style={styles.column}>
          <AppText>{loaded.kind === 'offline' ? t('profile.offline') : t('profile.problem')}</AppText>
          <Button kind="text" label={t('profile.retry')} onPress={retry} />
        </View>
      ) : null}

      {profile && current ? (
        <View style={styles.column}>
          <IdentityCard key={`${profile.name}:${profile.roll_number}`} profile={profile} studentId={studentId} onSaved={(p) => setLoaded({ kind: 'ready', profile: p })} />

          <Field label={t('profile.classLabel')} hint={t('profile.classHint')}>
            <SelectBox
              placeholder={t('profile.classLabel')}
              accessibilityLabel={t('profile.classLabel')}
              sheetTitle={t('profile.classLabel')}
              closeLabel={t('common.close')}
              options={classOptions}
              value={String(current.grade)}
              onChange={(n) => change(withClass(STREAMS, current, Number(n)))}
            />
          </Field>

          <Field label={t('profile.boardLabel')} hint={t('profile.boardHint')}>
            <SelectBox
              placeholder={t('profile.boardPlaceholder')}
              accessibilityLabel={t('profile.boardLabel')}
              sheetTitle={t('profile.boardLabel')}
              closeLabel={t('common.close')}
              options={boardOptions}
              value={current.board}
              onChange={(board) => change({ board })}
            />
          </Field>

          {kind === 'none' ? (
            <AppText color="muted">{t('profile.noGroupYet')}</AppText>
          ) : (
            <Field
              label={kind === 'matric' ? t('profile.matricGroupLabel') : t('profile.interGroupLabel')}
              hint={kind === 'matric' ? t('profile.matricGroupHint') : t('profile.interGroupHint')}
              message={groupError ? message : null}
            >
              <SelectBox
                placeholder={t('profile.groupPlaceholder')}
                accessibilityLabel={kind === 'matric' ? t('profile.matricGroupLabel') : t('profile.interGroupLabel')}
                sheetTitle={kind === 'matric' ? t('profile.matricGroupLabel') : t('profile.interGroupLabel')}
                closeLabel={t('common.close')}
                options={groupOptions}
                value={current.current_group ?? (draft ? NONE : null)}
                onChange={(g) => change({ current_group: g === NONE ? null : g })}
                invalid={groupError}
              />
            </Field>
          )}

          {kind === 'intermediate' ? (
            <Field label={t('profile.previousGroupLabel')} hint={t('profile.previousGroupHint')}>
              <SelectBox
                placeholder={t('profile.groupPlaceholder')}
                accessibilityLabel={t('profile.previousGroupLabel')}
                sheetTitle={t('profile.previousGroupLabel')}
                closeLabel={t('common.close')}
                options={previousOptions}
                value={current.previous_group ?? (draft ? NONE : null)}
                onChange={(g) => change({ previous_group: g === NONE ? null : g })}
              />
            </Field>
          ) : null}

          <Field label={t('profile.situationLabel')} hint={t('profile.situationHint')}>
            <SelectBox
              placeholder={t('profile.situationNone')}
              accessibilityLabel={t('profile.situationLabel')}
              sheetTitle={t('profile.situationLabel')}
              closeLabel={t('common.close')}
              options={situationOptions}
              value={current.situation ?? NONE}
              onChange={(s) => change({ situation: s === NONE ? null : (s as Details['situation']) })}
            />
          </Field>

          <View style={styles.column}>
            <AppText variant="title" accessibilityRole="header">
              {t('profile.marks.title')}
            </AppText>
            <AppText color="muted">{t('profile.marks.body')}</AppText>
            <View style={styles.marks}>
              {MARKS_SUBJECTS.map((s) => {
                const name = t(`profile.marks.subjects.${s}`);
                const bad = badMarks.includes(s);
                return (
                  <View key={s} style={{ width: markWidth, flexGrow: 1 }}>
                    <Field label={name} message={bad ? { tone: 'error', text: t('profile.marks.invalid') } : null}>
                      <TextInputBox
                        value={markText(s)}
                        onChangeText={(text) => typeMark(s, text)}
                        keyboardType="decimal-pad"
                        maxLength={6}
                        accessibilityLabel={t('profile.marks.label', { subject: name })}
                        invalid={bad}
                      />
                    </Field>
                  </View>
                );
              })}
            </View>
          </View>

        </View>
      ) : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  column: { gap: space[4] },
  marks: { flexDirection: 'row', flexWrap: 'wrap', gap: space[3] },
});
