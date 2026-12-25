import { FINGERS, MODES } from '../config.js';
import { EXERCISES, exerciseName } from '../domain/exercises.js';
import { average } from '../util.js';
import { DASH, durationText, percentText } from './format.js';

/**
 * Setup form: which modes can be picked for the chosen exercise.
 * @param preferredMode the mode the person last chose, restored when an exercise doesn't force one
 */
export function setupViewModel({ exerciseId, reps, preferredMode = 'assist' }) {
  const exercise = EXERCISES[exerciseId];
  const fixed = exercise.fixedMode;
  return {
    hint: exercise.hint,
    reps,
    repNote: exercise.setsPerFinger ? `per finger (${reps * FINGERS.length} total)` : '',
    modes: Object.values(MODES).map((m) => ({
      id: m.id,
      name: m.name,
      disabled: !!fixed && m.id !== fixed,
      selected: m.id === (fixed ?? preferredMode),
    })),
    exercises: Object.values(EXERCISES).map((e) => ({ id: e.id, name: e.name, selected: e.id === exerciseId })),
  };
}

/** Top line of the running screen: the rep, or the open-hand check try. */
export function runningLabel(session) {
  const { check } = session;
  if (check) return `Open-hand check · try ${check.currentTry} of ${check.tries}`;
  const finger = session.exercise.setsPerFinger ? ` · ${FINGERS[session.focus]}` : '';
  return `Rep ${session.currentRep} of ${session.totalReps}${finger}`;
}

/** Running screen for an ExerciseSession. */
export function runningViewModel(session) {
  return {
    label: runningLabel(session),
    prompt: session.prompt,
    progress: session.phaseProgress,          // 0..1 through the current phase
    timeText: durationText(session.elapsed),
    modeName: session.check ? 'Motors off' : session.mode.name,
    showContinue: !!session.check?.waiting,          // the check waits for the springs to be unhooked
    repsDone: session.repsDone,
  };
}

/** The line under the summary table. */
export function summaryNote(summary) {
  const parts = [];
  if (summary.independence != null) parts.push(`Finger independence: ${summary.independence}/100. Higher means the other fingers stayed still while one finger moved.`);
  parts.push(summary.handOpening
    ? 'Hand opening is how wide each finger opened on its own in the open-hand check. It is the number used to track recovery. Hook the springs back on before the next exercise.'
    : 'The open-hand check wasn\u2019t finished, so this session won\u2019t add a point to the recovery chart.');
  return parts.join(' ');
}

/** Summary card after a session finishes. */
export function summaryViewModel(summary) {
  const opening = summary.handOpening;
  return {
    title: `${exerciseName(summary.exercise)} · ${MODES[summary.mode].name}${summary.stoppedEarly ? ' (stopped early)' : ''}`,
    repsText: String(summary.reps),
    timeText: durationText(summary.durationSec),
    averageText: opening ? percentText(average(opening)) : DASH,
    rows: FINGERS.map((name, i) => ({
      finger: name,
      openingText: opening ? percentText(opening[i]) : DASH,
      rangeText: percentText(summary.activeRange[i]),
      helpText: percentText(summary.assistPct[i]),
    })),
    note: summaryNote(summary),
  };
}
