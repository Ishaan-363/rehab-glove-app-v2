import { FINGER_COUNT, OPENING_LIMIT } from '../config.js';
import { clamp } from '../util.js';

/**
 * The hand questions and the opening limits they lead to.
 *
 * Each answer points to a starting level, and the most cautious answer wins. The level sets how far
 * the glove may open the fingers at first (OPENING_LIMIT.levels). After that, each finger's limit is
 * its own opening from the last open-hand check plus a small step, so the limit rises as the finger
 * recovers. These levels are the project's own cautious design, not a medical standard.
 */
export const HAND_QUESTIONS = Object.freeze([
  { id: 'since', text: 'How long ago did you have your stroke?',
    options: [['under3', 'Less than 3 months'], ['3to12', '3 to 12 months'], ['over12', 'More than a year']] },
  { id: 'stiffness', text: 'When someone gently opens your fingers, how does it feel?',
    options: [['easy', 'Easy, they open freely'], ['some', 'Some tightness'], ['very', 'Very tight, hard to open'], ['cannot', 'They can\u2019t be opened']] },
  { id: 'opening', text: 'How far can you open your hand on your own?',
    options: [['full', 'All the way or almost'], ['half', 'About halfway'], ['little', 'Only a little'], ['none', 'Not at all']] },
  { id: 'pain', text: 'Does it hurt when your fingers are opened?',
    options: [['no', 'No'], ['little', 'A little'], ['yes', 'Yes']] },
]);

/** Highest level each answer allows. Answers not listed don't limit the level. */
const OPENING_LEVEL = { full: 4, half: 3, little: 2, none: 1 };
const STIFFNESS_CAP = { some: 3, very: 2 };
const PAIN_CAP = { little: 2 };

/** Keeps only known questions with known answers; returns null if nothing valid is left. */
export function normalizeAnswers(answers) {
  if (!answers || typeof answers !== 'object') return null;
  const clean = {};
  for (const q of HAND_QUESTIONS) {
    if (q.options.some(([value]) => value === answers[q.id])) clean[q.id] = answers[q.id];
  }
  return Object.keys(clean).length ? clean : null;
}

/** True when every question has an answer. */
export const answersComplete = (answers) => HAND_QUESTIONS.every((q) => answers?.[q.id] != null);

/** True when the glove's motors shouldn't be used yet: the fingers can't be opened, or opening them hurts. */
export const motorsNotAdvised = (answers) => answers?.stiffness === 'cannot' || answers?.pain === 'yes';

/** True when the stroke was less than 3 months ago, so a doctor's or therapist's OK is needed first. */
export const needsDoctorOk = (answers) => answers?.since === 'under3';

/** Starting level 1–4 from complete answers: the most cautious answer wins; a stroke over a year ago lowers it by one. */
export function startingLevel(answers) {
  let level = Math.min(OPENING_LEVEL[answers.opening], STIFFNESS_CAP[answers.stiffness] ?? 4, PAIN_CAP[answers.pain] ?? 4);
  if (answers.since === 'over12') level -= 1;
  return Math.max(1, level);
}

/** Opening % each finger may be opened to: last check + step, never below the starting level, never above the max. */
export function fingerLimits(level, lastOpening) {
  const start = OPENING_LIMIT.levels[level];
  return Array.from({ length: FINGER_COUNT }, (_, i) => {
    const own = lastOpening?.[i];
    const grown = own == null ? start : Math.round(own) + OPENING_LIMIT.step;
    return clamp(grown, start, OPENING_LIMIT.max);
  });
}

/** The open-hand check result of the most recent saved session (example sessions don't count), or null. */
export function latestHandOpening(sessions) {
  const withCheck = sessions.filter((s) => !s.example && Array.isArray(s.handOpening));
  return withCheck.length ? withCheck[withCheck.length - 1].handOpening : null;
}

/**
 * Everything the app needs about opening limits for this person:
 *   complete  all four questions answered
 *   stop      motors not advised (the exercise can still run in On my own mode)
 *   needsOk   stroke less than 3 months ago
 *   level     starting level (the cautious default until the questions are answered)
 *   limits    opening % per finger for the next exercise
 */
export function openingPlan(answers, sessions) {
  const complete = answersComplete(answers);
  const level = complete ? startingLevel(answers) : OPENING_LIMIT.unanswered;
  return {
    complete,
    stop: complete && motorsNotAdvised(answers),
    needsOk: complete && needsDoctorOk(answers),
    level,
    limits: fingerLimits(level, latestHandOpening(sessions)),
  };
}
