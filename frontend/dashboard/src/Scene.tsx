// The dashboard's own pop-ups and full-page messages, in Rahyaab's look (never the browser's grey boxes):
// `Scene` is Hudhud with a title, a sentence and one way on; `Confirm` asks before something that matters.

import { useEffect, useRef, useState, type ReactNode } from 'react';

import curious from '../../../design/brand/mascot/svg/hudhud-curious.svg';
import curiousDark from '../../../design/brand/mascot/svg/hudhud-curious-dark.svg';
import sleeping from '../../../design/brand/mascot/svg/hudhud-sleeping.svg';
import sleepingDark from '../../../design/brand/mascot/svg/hudhud-sleeping-dark.svg';
import thinking from '../../../design/brand/mascot/svg/hudhud-thinking.svg';
import thinkingDark from '../../../design/brand/mascot/svg/hudhud-thinking-dark.svg';
import { useI18n } from './i18n';

const BIRDS = { curious: [curious, curiousDark], sleeping: [sleeping, sleepingDark], thinking: [thinking, thinkingDark] } as const;

export function Scene({ bird, title, body, alert = false, children }: { bird: keyof typeof BIRDS; title?: string; body: string; alert?: boolean; children?: ReactNode }) {
  const [light, dark] = BIRDS[bird];
  return (
    <div className="card scene" role={alert ? 'alert' : undefined}>
      <picture>
        <source srcSet={dark} media="(prefers-color-scheme: dark)" />
        <img src={light} alt="" width={104} height={104} />
      </picture>
      {title ? <h1 className="h2">{title}</h1> : null}
      <p>{body}</p>
      {children ? <div className="actions">{children}</div> : null}
    </div>
  );
}

/** An address that is not a page (a mistyped or old link). `home` is where the button goes. */
export function NotFound({ home }: { home: string }) {
  const { t } = useI18n();
  return (
    <Scene bird="curious" title={t('missing.title')} body={t('missing.body')}>
      <a className="btn primary" href={home}>
        {t('missing.home')}
      </a>
    </Scene>
  );
}

/** A message in the middle of the page that waits for OK (an email that is not valid or is already used). */
export function Popup({ title, text, onClose }: { title: string; text: string; onClose: () => void }) {
  const { t } = useI18n();
  const box = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    if (!box.current?.open) box.current?.showModal();
  }, []);
  return (
    <dialog ref={box} className="ask" role="alertdialog" aria-labelledby="popup-title" aria-describedby="popup-text" onClose={onClose}>
      <h2 id="popup-title" className="h2">
        {title}
      </h2>
      <p id="popup-text">{text}</p>
      <div className="actions">
        <button type="button" className="btn primary" autoFocus onClick={() => box.current?.close()}>
          {t('emailPopup.ok')}
        </button>
      </div>
    </dialog>
  );
}

/** The pop-up for an email that was refused. */
export function EmailPopup({ text, onClose }: { text: string | null; onClose: () => void }) {
  const { t } = useI18n();
  return text ? <Popup title={t('emailPopup.title')} text={text} onClose={onClose} /> : null;
}

/** A question in the middle of the page; the rest waits. Escape and "No" both go back. */
export function Confirm({ text, yes, onYes, onNo }: { text: string; yes?: string; onYes: () => Promise<unknown>; onNo: () => void }) {
  const { t } = useI18n();
  const box = useRef<HTMLDialogElement>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (!box.current?.open) box.current?.showModal();
  }, []);
  return (
    <dialog
      ref={box}
      className="ask"
      role="alertdialog"
      aria-labelledby="ask-text"
      onCancel={(e) => {
        e.preventDefault();
        if (!busy) onNo();
      }}
    >
      <p id="ask-text">{text}</p>
      <div className="actions">
        <button type="button" className="btn secondary" autoFocus disabled={busy} onClick={onNo}>
          {t('school.confirm.no')}
        </button>
        <button
          type="button"
          className="btn primary"
          disabled={busy}
          onClick={() => {
            setBusy(true);
            void onYes().finally(() => setBusy(false));
          }}
        >
          {yes ?? t('school.confirm.yes')}
        </button>
      </div>
    </dialog>
  );
}
