import { summarizeSession } from './analytics/SessionSummarizer.js';
import { MODES, TIMING } from './config.js';
import { ExerciseSession } from './domain/ExerciseSession.js';
import { openingPlan } from './domain/openingLimits.js';
import { EventEmitter } from './events.js';
import { BluetoothUnavailableError, NoDeviceSelectedError } from './glove/errors.js';
import { MESSAGES } from './strings.js';

/**
 * The app's behaviour with no user interface: which glove is in use, the running exercise,
 * the unsaved summary, calibration and the patient profile. A platform's UI calls the methods
 * below when the person taps something, and redraws when an event fires.
 *
 * Events
 *   'glove'        (glove)          glove switched, connected, or its status changed
 *   'calibration'  ({open, fist, savedAt})
 *   'session'      ({type, session}) type: 'start' | 'update' (new phase or rep) | 'end'
 *   'summary'      (summary | null) a finished session waiting to be saved (null = none)
 *   'profile'      (profile)
 *   'progress'     ()               saved sessions or progress settings changed
 *   'notice'       ({text, tone})   a short message for the person (tone: 'info' | 'warn')
 *   'bluetoothHelp' ()              Bluetooth can't run here: show setup help
 *   'tick'         ({reading, session}) about 20 times a second, for live displays
 */
export class AppCore extends EventEmitter {
  #glove = null;
  #gloveSubs = [];
  #session = null;
  #summary = null;
  #calibration = { open: false, fist: false };
  #lastTick = null;
  #lastTargetSend = 0;

  /**
   * @param gloves  { demo: () => GloveSource, ble: () => GloveSource }
   * @param repos   { sessions, profile, settings }  (see core/data and core/sync)
   */
  constructor({ gloves, repos }) {
    super();
    this.gloves = gloves;
    this.repos = repos;
    repos.sessions.on?.('change', () => this.emit('progress'));
    repos.profile.on?.('change', (p) => this.emit('profile', p));
  }

  // ---------------------------------------------------------------- read-only state
  get glove() { return this.#glove; }
  /** The running exercise, or null. */
  get session() { return this.#session; }
  /** The summary of a finished exercise that hasn't been saved or discarded yet. */
  get pendingSummary() { return this.#summary; }
  /**
   * Calibration state: which steps (open, fist) were done since the glove was picked, when it was last
   * fully calibrated on this device (savedAt), and whether the glove reports a saved calibration (onGlove).
   */
  get calibration() {
    return { ...this.#calibration, savedAt: this.repos.settings.calibratedAt, onGlove: !!this.#glove.status.calibrated };
  }
  /** True when the glove knows this hand's open and fist positions (the demo glove always does). */
  get isCalibrated() {
    return this.#glove.kind === 'demo' || !!this.repos.settings.calibratedAt || !!this.#glove.status.calibrated;
  }
  /** The patient's profile: name, hand and goal. */
  get profile() { return this.repos.profile.get(); }
  /** How far the glove may open each finger next exercise, from the hand questions and the last open-hand check. */
  get openingPlan() { return openingPlan(this.profile.answers, this.repos.sessions.list()); }
  /** Whether the Progress tab includes the example history. */
  get showExamples() { return this.repos.settings.showExamples; }

  // ---------------------------------------------------------------- lifecycle
  start(source = 'demo') {
    this.useSource(source);
    this.emit('profile', this.profile);
  }

  /** Advance time. The platform calls this about every 50 ms with a millisecond clock. */
  tick(nowMs) {
    const dt = this.#lastTick == null ? 0 : Math.min(0.1, (nowMs - this.#lastTick) / 1000);
    this.#lastTick = nowMs;
    if (this.#session) this.#session.advance(dt);
    const active = this.#session;                      // advance() may have finished it
    this.#glove.tick(dt, active ? active.gloveContext : null);
    if (active) {
      active.recordSample(this.#glove.reading);
      this.#sendTargetsIfDue(active, nowMs);
    }
    this.emit('tick', { reading: this.#glove.reading, session: active });
  }

  // ---------------------------------------------------------------- glove
  useSource(kind) {
    this.#session?.stop();
    if (this.#glove) {
      this.#gloveSubs.forEach((off) => off());
      this.#glove.disconnect();
    }
    const glove = this.gloves[kind]();
    this.#glove = glove;
    this.#gloveSubs = [
      glove.on('status', () => this.emit('glove', glove)),
      glove.on('fault', ({ estop }) => this.#abortSession(estop ? MESSAGES.estopDuringExercise : MESSAGES.stallDuringExercise)),
      glove.on('disconnected', () => this.#abortSession(MESSAGES.disconnectedDuringExercise)),
    ];
    this.#setCalibration({ open: false, fist: false });
    if (kind === 'demo') glove.connect();
    this.emit('glove', glove);
  }

  /** Connects the current glove; on failure shows why (and Bluetooth help if it isn't supported). */
  async connectGlove() {
    try {
      await this.#glove.connect();
      this.#notice(MESSAGES.gloveConnected);
    } catch (err) {
      if (err instanceof BluetoothUnavailableError || err?.name === 'BluetoothUnavailableError') this.emit('bluetoothHelp');
      else if (err instanceof NoDeviceSelectedError || err?.name === 'NoDeviceSelectedError') this.#notice(MESSAGES.noGloveSelected);
      else this.#notice(MESSAGES.couldNotConnect(err?.message ?? String(err)), 'warn');
    }
  }

  /** Records the open or fist position; the glove must be connected. */
  calibrate(which) {
    if (!this.#glove.isConnected) return this.#notice(MESSAGES.connectFirst, 'warn');
    this.#glove.calibrate(which);
    const steps = { ...this.#calibration, [which]: true };
    if (steps.open && steps.fist) this.repos.settings.calibratedAt = new Date().toISOString();   // the glove saves it too
    this.#setCalibration(steps);
    this.#notice(which === 'open' ? MESSAGES.openRecorded : MESSAGES.fistRecorded);
  }

  /** Clears the glove's stall and emergency-stop flags. */
  resetGloveFlags() {
    this.#glove.resetFlags();
    this.#notice(MESSAGES.flagsCleared);
  }

  // ---------------------------------------------------------------- exercise
  startExercise({ exerciseId, modeId, repsPerSet }) {
    const glove = this.#glove;
    if (!glove.isConnected) return this.#notice(MESSAGES.connectFirst, 'warn');
    if (glove.status.estop) return this.#notice(MESSAGES.estopPressed, 'warn');
    if (!this.isCalibrated && MODES[modeId]?.gloveHelps) return this.#notice(MESSAGES.calibrateFirst, 'warn');

    const plan = this.openingPlan;
    if (plan.stop && MODES[modeId]?.gloveHelps) return this.#notice(MESSAGES.motorsNotAdvised, 'warn');

    const session = new ExerciseSession({ exerciseId, modeId, repsPerSet, openingLimits: plan.limits });
    session.on('phase', (s) => this.emit('session', { type: 'update', session: s }));
    session.on('rep', (s) => this.emit('session', { type: 'update', session: s }));
    session.on('check', (s) => this.#startCheck(s));
    session.on('complete', (s) => this.#finishSession(s));
    this.#session = session;
    this.#setSummary(null);
    glove.setMode(session.mode.code);
    this.emit('session', { type: 'start', session });
  }

  /** Continue after unhooking the springs: starts the open-hand check. */
  continueCheck() { this.#session?.continueCheck(); }

  /** Stops the running exercise early (it still gets a summary). */
  stopExercise() { this.#session?.stop(); }

  /** Saves the finished exercise's summary to history. */
  saveSummary() {
    if (this.#summary) this.repos.sessions.add(this.#summary);
    this.#setSummary(null);
    this.#notice(MESSAGES.sessionSaved);
  }

  /** Throws away the finished exercise's summary. */
  discardSummary() { this.#setSummary(null); }

  /** A different person signed in or out: ends any exercise without saving and redraws for them. */
  resetForUser() {
    const running = this.#session;
    if (running) {
      this.#session = null;                          // so the stop below makes no summary
      running.stop();
      this.#glove.stop();
      this.emit('session', { type: 'end', session: running });
    }
    this.#setSummary(null);
    this.emit('profile', this.profile);
    this.emit('progress');
  }

  // ---------------------------------------------------------------- profile & settings
  updateProfile(patch) {
    const profile = this.repos.profile.update(patch);
    this.emit('profile', profile);
    if ('goal' in patch) this.emit('progress');
  }

  /** Shows or hides the example history and redraws Progress. */
  setShowExamples(show) {
    this.repos.settings.showExamples = show;
    this.emit('progress');
  }

  // ---------------------------------------------------------------- internals
  #finishSession(session) {
    if (this.#session !== session) return;
    this.#session = null;
    if (session.stoppedEarly) this.#glove.stop();
    else this.#glove.goIdle();
    this.emit('session', { type: 'end', session });
    const summary = summarizeSession(session);
    if (!summary) return this.#notice(MESSAGES.nothingRecorded);
    this.#setSummary(summary);
  }

  /** The open-hand check began: turn the motors off so the opening is the patient's own. */
  #startCheck(session) {
    this.#glove.setMode(MODES.active.code);
    this.emit('session', { type: 'update', session });
  }

  /** Stops the running exercise because of a problem and tells the user why. */
  #abortSession(message) {
    if (!this.#session) return;
    this.#session.stop();
    this.#notice(message, 'warn');
  }

  /** Sends finger targets to a real glove, at most every few hundred ms, when the mode uses the motors. */
  #sendTargetsIfDue(session, nowMs) {
    if (this.#glove.kind !== 'ble' || !session.motorsOn) return;
    if (nowMs - this.#lastTargetSend < TIMING.targetSendMs) return;
    this.#lastTargetSend = nowMs;
    this.#glove.sendTargets(session.targets);
  }

  /** Stores the calibration state and tells the screen. */
  #setCalibration(c) { this.#calibration = { open: c.open, fist: c.fist }; this.emit('calibration', this.calibration); }
  /** Stores the pending summary (or null) and tells the screen. */
  #setSummary(s) { this.#summary = s; this.emit('summary', s); }
  /** Sends a short message for the screen to show. */
  #notice(text, tone = 'info') { this.emit('notice', { text, tone }); }
}
