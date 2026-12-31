import { FINGERS, OPENING_LIMIT } from '../config.js';
import { DASH, shortDateText } from './format.js';

/** '87%', or '–' when the battery level is unknown. */
const batteryText = (b) => (b == null ? DASH : `${b}%`);

/** Header pill and banner. tone: 'on' | 'warn' | 'bad' */
export function headerViewModel(glove, profile) {
  const { connected, estop, battery } = glove.status;
  const demo = glove.kind === 'demo';
  let text, tone;
  if (estop) { text = 'Emergency stop'; tone = 'bad'; }
  else if (demo) { text = 'Demo glove'; tone = 'on'; }
  else if (connected) { text = 'Glove connected'; tone = 'on'; }
  else { text = 'Glove not connected'; tone = 'warn'; }
  return {
    patientLine: `${profile.name || 'Patient'} · ${profile.hand} hand`,
    connection: { text, tone },
    battery: { text: batteryText(battery), visible: connected },
    showDemoBanner: demo,
  };
}

/** Glove tab status block. */
export function gloveStatusViewModel(glove) {
  const { connected, battery, estop, stallMask } = glove.status;
  const stalled = FINGERS.filter((_, i) => stallMask & (1 << i));
  return {
    source: glove.kind,
    showConnectButton: glove.kind === 'ble' && !connected,
    statusText: glove.kind === 'demo' ? 'Demo glove running' : connected ? 'Connected over Bluetooth' : 'Not connected',
    batteryText: batteryText(battery),
    estopText: estop ? 'PRESSED' : 'Not pressed',
    stalledText: stalled.length ? stalled.join(', ') : 'None',
  };
}

/** Which calibration steps are done, and the note under them. Once saved, the glove keeps its calibration. */
export function calibrationViewModel({ open, fist, savedAt, onGlove = false }) {
  const done = !!savedAt || onGlove;
  let note = 'Not calibrated yet. Do this before the first exercise.';
  if (savedAt) note = `Calibrated ${shortDateText(savedAt)}. The glove keeps this, so only redo it if a sensor moves.`;
  else if (onGlove) note = 'The glove already has a saved calibration. Only redo it if a sensor moves.';
  return { open: open || done, fist: fist || done, note, needed: !done };
}

/** Live sensor table rows. */
export function readingsViewModel({ raw, bend }) {
  return FINGERS.map((name, i) => ({
    finger: name,
    raw: String(raw[i]),
    bend: `${Math.round(bend[i])}%`,
  }));
}

/**
 * Text for the hand questions panel and the exercise setup.
 *   levelText   the starting level, or a reminder to answer the questions
 *   warning     see-a-therapist or ask-your-doctor text (null when none)
 *   limitsText  how far the glove opens each finger in the next exercise
 *   tone        'ok' | 'warn' | 'bad', for colouring the panel
 */
export function openingPlanViewModel(plan) {
  const levelText = plan.complete
    ? `Starting level ${plan.level}: the glove opens the fingers up to ${OPENING_LIMIT.levels[plan.level]}% at first.`
    : `Answer all four questions. Until then the glove uses level ${plan.level} and opens the fingers only up to ${OPENING_LIMIT.levels[plan.level]}%.`;
  return {
    levelText,
    warning: planWarning(plan),
    limitsText: plan.stop
      ? 'The glove won\u2019t move the fingers. Use On my own mode to measure only.'
      : `Glove opens up to: ${FINGERS.map((f, i) => `${f} ${plan.limits[i]}%`).join(' \u00b7 ')}`,
    tone: plan.stop ? 'bad' : (plan.needsOk || !plan.complete ? 'warn' : 'ok'),
  };
}

/** The safety message for the answers, if any. */
function planWarning(plan) {
  if (plan.stop) return 'Don\u2019t use the glove\u2019s motors yet: the fingers can\u2019t be opened or opening them hurts. See a therapist first.';
  if (plan.needsOk) return 'The stroke was less than 3 months ago, so get a doctor\u2019s or therapist\u2019s OK before using the glove.';
  return null;
}

/**
 * The "Before the first exercise" checklist on the Exercise tab. Shown until every step is done.
 * Each step: { id ('calibrate'|'questions'), title, detail, done, action (button text) }
 */
export function setupChecklistViewModel({ plan, calibration, demo }) {
  const calibrated = demo || !!calibration.savedAt || !!calibration.onGlove;
  const steps = [
    {
      id: 'calibrate', title: 'Calibrate the glove', done: calibrated, action: 'Calibrate now',
      detail: calibrationDetail(calibrated, demo, calibration.savedAt),
    },
    {
      id: 'questions', title: 'Answer the hand questions', done: plan.complete, action: 'Answer now',
      detail: plan.complete
        ? `Starting level ${plan.level}.`
        : `Sets how far the glove opens the fingers. Until then it opens them only to ${OPENING_LIMIT.levels[plan.level]}%.`,
    },
  ];
  return { visible: steps.some((s) => !s.done), steps };
}

/** One line about calibration for the checklist. */
function calibrationDetail(calibrated, demo, savedAt) {
  if (demo) return 'Not needed for the demo glove.';
  if (calibrated) return savedAt ? `Done ${shortDateText(savedAt)}.` : 'Done. The glove has a saved calibration.';
  return 'Needed before the glove can move the fingers. It tells the glove what open and closed mean for this hand.';
}
