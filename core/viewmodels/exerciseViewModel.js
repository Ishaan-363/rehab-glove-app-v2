import { FINGERS, MODES } from '../config.js';
import { EXERCISES } from '../domain/exercises.js';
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

/** Running screen for an ExerciseSession. */
export function runningViewModel(session) {
  const finger = session.exercise.setsPerFinger ? ` · ${FINGERS[session.focus]}` : '';
  return {
    label: `Rep ${session.currentRep} of ${session.totalReps}${finger}`,
    prompt: session.prompt,
    progress: session.phaseProgress,          // 0..1 through the current phase
    timeText: durationText(session.elapsed),
    modeName: session.mode.name,
    repsDone: session.repsDone,
  };
}

/** Summary card after a session finishes. */
export function summaryViewModel(summary) {
  const avg = average(summary.activeRange);
  return {
    title: `${EXERCISES[summary.exercise].name} · ${MODES[summary.mode].name}${summary.stoppedEarly ? ' (stopped early)' : ''}`,
    repsText: String(summary.reps),
    timeText: durationText(summary.durationSec),
    averageText: avg == null ? DASH : percentText(avg),
    rows: FINGERS.map((name, i) => ({ finger: name, rangeText: percentText(summary.activeRange[i]), helpText: percentText(summary.assistPct[i]) })),
    note: summary.independence != null
      ? `Finger independence: ${summary.independence}/100. Higher means the other fingers stayed still while one finger moved.`
      : 'Active range is the furthest each finger bent from the patient\u2019s own effort.',
  };
}
