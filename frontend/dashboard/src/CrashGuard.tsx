// The dashboard's last net: if a page fails while drawing, staff see what to do instead of a white window.
// `resetKey` is the page's address, so going to another page clears the message.

import { Component, type ReactNode } from 'react';

import { lookup } from './i18n';
import { Scene } from './Scene';

type Props = { children: ReactNode; resetKey?: string };

export class CrashGuard extends Component<Props, { failed: boolean }> {
  override state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  override componentDidCatch(error: unknown) {
    console.error('page crashed', error);
  }

  override componentDidUpdate(before: Props) {
    if (this.state.failed && before.resetKey !== this.props.resetKey) this.setState({ failed: false });
  }

  override render() {
    if (!this.state.failed) return this.props.children;
    // A page inside the menu already has a <main> around it.
    const Place = this.props.resetKey === undefined ? 'main' : 'div';
    return (
      <Place className={this.props.resetKey === undefined ? 'auth' : undefined}>
        <Scene bird="thinking" alert title={lookup('crash.title')} body={lookup('crash.body')}>
          <button type="button" className="btn primary" onClick={() => window.location.reload()}>
            {lookup('crash.reload')}
          </button>
        </Scene>
      </Place>
    );
  }
}
