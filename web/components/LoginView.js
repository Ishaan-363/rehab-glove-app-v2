import { validateCredentials } from '../../core/index.js';
import { elements, escapeHtml, View } from './dom.js';

/**
 * Sign-in screen, shown instead of the app until someone signs in. Draws loginViewModel().
 * Events: 'signIn' ({email, password}), 'signUp' ({email, password}), 'useOnDevice'
 */
export class LoginView extends View {
  /** Finds the sign-in screen's elements and listens for taps. */
  constructor() {
    super();
    this.el = elements({
      checking: 'loginChecking', notice: 'loginNotice', form: 'loginForm', email: 'loginEmail', pass: 'loginPass',
      error: 'loginError', signIn: 'loginSignIn', signUp: 'loginSignUp', onDevice: 'loginOnDevice',
    });
    this.el.form.addEventListener('submit', (e) => { e.preventDefault(); this.#submit('signIn'); });
    this.el.signUp.addEventListener('click', () => this.#submit('signUp'));
    this.el.onDevice.addEventListener('click', () => this.emit('useOnDevice'));
  }

  /** Checks the email and password, then sends 'signIn' or 'signUp', or shows what's wrong. */
  #submit(event) {
    const email = this.el.email.value.trim();
    const password = this.el.pass.value;
    const problem = validateCredentials(email, password);
    if (problem) return this.showError(problem);
    this.emit(event, { email, password });
  }

  /** Shows a message under the form ('' hides it). */
  showError(message) {
    this.el.error.hidden = !message;
    this.el.error.textContent = message || '';
  }

  /** Disables the buttons while signing in. */
  setBusy(busy) {
    for (const b of [this.el.signIn, this.el.signUp]) b.disabled = busy;
  }

  /** @param vm loginViewModel(snapshot) */
  render(vm) {
    const { el } = this;
    const wasLocked = document.body.classList.contains('locked');
    document.body.classList.toggle('locked', vm.locked);
    el.checking.hidden = !vm.checking;
    el.form.hidden = !vm.showForm;
    el.onDevice.hidden = !vm.showOnDevice;
    el.notice.hidden = !vm.notice;
    if (vm.notice) el.notice.innerHTML = `<b>${escapeHtml(vm.notice.title)}</b> ${escapeHtml(vm.notice.body)}`;
    if (vm.locked && !wasLocked) this.#clearForm();     // signed out: don't leave the password behind
  }

  /** Empties the password and any old error. */
  #clearForm() {
    this.el.pass.value = '';
    this.showError('');
  }
}
