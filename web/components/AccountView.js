import { elements, escapeHtml, View } from './dom.js';

/**
 * Account tab. Draws accountViewModel(). (Signing in happens on the sign-in screen: LoginView.)
 * Events: 'signOut', 'syncNow', 'moveDeviceSessions'
 */
export class AccountView extends View {
  /** Finds the Account tab's elements and listens for taps. */
  constructor() {
    super();
    this.el = elements({
      notice: 'acctNotice', signedIn: 'acctSignedIn', who: 'acctWho', sync: 'acctSync',
      pending: 'acctPending', last: 'acctLast', syncError: 'acctSyncError', syncNow: 'acctSyncNow', signOut: 'acctSignOut',
      moveBox: 'acctMoveBox', moveText: 'acctMoveText', move: 'acctMove',
    });
    this.el.signOut.addEventListener('click', () => this.emit('signOut'));
    this.el.syncNow.addEventListener('click', () => this.emit('syncNow'));
    this.el.move.addEventListener('click', () => this.emit('moveDeviceSessions'));
  }

  /** Shows a sync or sign-out problem ('' hides it). */
  showError(message) {
    this.el.syncError.hidden = !message;
    this.el.syncError.textContent = message || '';
  }

  /** Disables the buttons while an action is running. */
  setBusy(busy) {
    for (const b of [this.el.syncNow, this.el.signOut, this.el.move]) b.disabled = busy;
  }

  /** @param vm accountViewModel(snapshot) */
  render(vm) {
    const { el } = this;
    el.notice.hidden = !vm.notice;
    if (vm.notice) el.notice.innerHTML = `<b>${escapeHtml(vm.notice.title)}</b> ${escapeHtml(vm.notice.body)}`;
    el.signedIn.hidden = !vm.showAccount;
    el.who.textContent = vm.who;
    el.sync.textContent = vm.syncText;
    el.pending.textContent = vm.pendingText;
    el.last.textContent = vm.lastSyncedText;
    el.syncError.hidden = !vm.syncError;
    el.syncError.textContent = vm.syncError;
    el.moveBox.hidden = !vm.move.visible;
    el.moveText.textContent = vm.move.text;
  }
}
