import {
  TIMING, accountViewModel, loginViewModel, calibrationViewModel, gloveStatusViewModel, headerViewModel, liveFingersViewModel, openingPlanViewModel, setupChecklistViewModel,
  progressViewModel, readingsViewModel, runningViewModel, summaryViewModel,
} from '../core/index.js';

/**
 * Web shell: forwards taps from the components to the core, and redraws components from
 * core events through the shared view models. No app logic lives here. The iOS app has its
 * own shell with the same job.
 */
export class WebApp {
  #progressFinger = 'avg';
  #tickCount = 0;
  #timer = null;

  /** Takes the core objects and the screen components. */
  constructor({ core, views }) {
    this.core = core;          // { app, account, progress }
    this.views = views;
  }

  /** Connects the core and the screens, starts the core, and starts the 50 ms clock. */
  start() {
    const { app, account } = this.core;
    this.#showCoreChanges(app, account);
    this.#forwardTaps(app, account);
    this.views.exercise.showIdle();
    app.start('demo');
    this.views.tabs.restoreFromHash();
    account.start();
    this.#timer = setInterval(() => app.tick(performance.now()), TIMING.tickMs);
  }

  /** Stops the clock. */
  stop() { clearInterval(this.#timer); }

  // ---------------------------------------------------------------- core -> screen
  /** Subscribes to core events so each screen area redraws itself. */
  #showCoreChanges(app, account) {
    this.#showGloveChanges(app);
    this.#showExerciseChanges(app);
    this.#showLiveReadings(app);
    this.#showAccountChanges(account);
  }

  /** Redraws the header and Glove tab when the glove, calibration or profile change. */
  #showGloveChanges(app) {
    const v = this.views;
    app.on('glove', (glove) => {
      this.#renderHeader();
      v.glove.renderStatus(gloveStatusViewModel(glove));
      v.glove.renderCalibration(calibrationViewModel(app.calibration));   // the glove may report a saved calibration
      this.#renderOpeningPlan();
    });
    app.on('calibration', (c) => { v.glove.renderCalibration(calibrationViewModel(c)); this.#renderOpeningPlan(); });
    app.on('profile', (p) => { this.#renderHeader(); v.hand.setHand(p.hand); v.glove.setProfile(p); this.#renderOpeningPlan(); this.#renderProgressIfVisible(); });
    app.on('progress', () => { this.#renderOpeningPlan(); this.#renderProgressIfVisible(); });
    app.on('notice', ({ text }) => v.toast.show(text));
    app.on('bluetoothHelp', () => v.glove.showBluetoothHelp());
  }

  /** Switches the exercise panel between setup, running and summary. */
  #showExerciseChanges(app) {
    const { exercise } = this.views;
    app.on('session', ({ type, session }) => {
      if (type === 'start') exercise.showRunning(runningViewModel(session));
      else if (type === 'update') exercise.updateRunning(runningViewModel(session));
      else if (type === 'end') exercise.showIdle();   // the summary (if any) replaces this right after
    });
    app.on('summary', (summary) => (summary ? exercise.showSummary(summaryViewModel(summary)) : exercise.showIdle()));
  }

  /** On every tick, updates the running timer and the live bars (or the sensor table on the Glove tab). */
  #showLiveReadings(app) {
    app.on('tick', ({ reading, session }) => {
      if (session) this.views.exercise.updateProgress(runningViewModel(session));
      if (this.views.tabs.current === 'live') this.#renderLive(reading, session);
      else if (this.views.tabs.current === 'glove' && ++this.#tickCount % TIMING.gloveViewRefreshTicks === 0) {
        this.views.glove.renderReadings(readingsViewModel(reading));
      }
    });
  }

  /** Shows the sign-in screen or the app, redraws the Account tab and sync pill, and shows account messages. */
  #showAccountChanges(account) {
    const v = this.views;
    account.on('change', (snapshot) => {
      v.login.render(loginViewModel(snapshot));
      const vm = accountViewModel(snapshot);
      v.account.render(vm);
      v.header.renderSync(vm.pill);
    });
    account.on('user', () => v.tabs.select('live'));   // each person starts on the Exercise tab
    account.on('notice', ({ text }) => v.toast.show(text));
    account.on('error', (message) => { v.login.showError(message); v.account.showError(message); });
    account.on('busy', (busy) => { v.login.setBusy(busy); v.account.setBusy(busy); });
  }

  // ---------------------------------------------------------------- screen -> core
  /** Subscribes to taps so each one calls the right core method. */
  #forwardTaps(app, account) {
    this.#forwardTabChanges();
    this.#forwardExerciseTaps(app);
    this.#forwardProgressTaps(app);
    this.#forwardGloveTaps(app);
    this.#forwardLoginTaps(account);
    this.#forwardAccountTaps(account);
  }

  /** Sends sign-in screen buttons to the account core. */
  #forwardLoginTaps(account) {
    const { login } = this.views;
    login.on('signIn', ({ email, password }) => account.signIn(email, password));
    login.on('signUp', ({ email, password }) => account.signUp(email, password));
    login.on('useOnDevice', () => account.useOnThisDevice());
  }

  /** Draws the Progress or Glove tab when it's opened. */
  #forwardTabChanges() {
    this.views.tabs.on('change', (name) => {
      if (name === 'progress') this.#renderProgress();
      if (name === 'glove') this.#renderGloveTab();
    });
  }

  /** Sends Start, Stop, Continue, Save and Discard to the core. */
  #forwardExerciseTaps(app) {
    const { exercise } = this.views;
    exercise.on('start', (selection) => app.startExercise(selection));
    exercise.on('stop', () => app.stopExercise());
    exercise.on('continueCheck', () => app.continueCheck());
    exercise.on('save', () => app.saveSummary());
    exercise.on('discard', () => app.discardSummary());
    exercise.on('goTo', (id) => { this.views.tabs.select('glove'); this.views.glove.focusSection(id); });
  }

  /** Finger chips redraw the chart; goal and example changes go to the core. */
  #forwardProgressTaps(app) {
    const { progress } = this.views;
    progress.on('fingerChange', (finger) => { this.#progressFinger = finger; this.#renderProgress(); });
    progress.on('goalChange', (goal) => app.updateProfile({ goal }));
    progress.on('toggleExamples', (show) => app.setShowExamples(show));
  }

  /** Sends Glove tab buttons and profile edits to the core. */
  #forwardGloveTaps(app) {
    const { glove } = this.views;
    glove.on('sourceChange', (kind) => app.useSource(kind));
    glove.on('connect', () => app.connectGlove());
    glove.on('resetFlags', () => app.resetGloveFlags());
    glove.on('calibrate', (which) => app.calibrate(which));
    glove.on('profileChange', (patch) => app.updateProfile(patch));
  }

  /** Sends Account tab buttons to the account core; coming back online triggers a sync. */
  #forwardAccountTaps(account) {
    const { account: view } = this.views;
    view.on('signOut', () => account.signOut());
    view.on('syncNow', () => account.syncNow());
    view.on('moveDeviceSessions', () => account.moveDeviceSessions());
    globalThis.addEventListener?.('online', () => account.syncNow());
  }

  // ---------------------------------------------------------------- drawing helpers
  /** Shows how far the glove may open each finger and the setup checklist (calibration + hand questions). */
  #renderOpeningPlan() {
    const { app } = this.core;
    const plan = app.openingPlan;
    const vm = openingPlanViewModel(plan);
    this.views.glove.renderOpeningPlan(vm);
    this.views.exercise.renderOpeningPlan(vm);
    this.views.exercise.renderSetupChecklist(setupChecklistViewModel({ plan, calibration: app.calibration, demo: app.glove.kind === 'demo' }));
  }

  /** Draws the header pills and patient line. */
  #renderHeader() {
    const { app } = this.core;
    this.views.header.render(headerViewModel(app.glove, app.profile));
  }

  /** Draws the hand and the five live bars. */
  #renderLive(reading, session) {
    this.views.hand.render(reading.bend);
    this.views.bars.render(liveFingersViewModel(reading, session));
  }

  /** Draws the Glove tab's sensor table and status. */
  #renderGloveTab() {
    const { app } = this.core;
    this.views.glove.renderReadings(readingsViewModel(app.glove.reading));
    this.views.glove.renderStatus(gloveStatusViewModel(app.glove));
  }

  /** Redraws Progress only when that tab is open. */
  #renderProgressIfVisible() {
    if (this.views.tabs.current === 'progress') this.#renderProgress();
  }

  /** Builds the progress view model for the chosen finger and goal, and draws it. */
  #renderProgress() {
    const { app, progress } = this.core;
    const vm = progressViewModel(progress, { finger: this.#progressFinger, goal: app.profile.goal });
    this.views.progress.render(vm, { showExamples: app.showExamples });
  }
}
