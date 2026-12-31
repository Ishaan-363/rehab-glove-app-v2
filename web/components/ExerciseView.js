import { REPS, setupViewModel } from '../../core/index.js';
import { checkedValue, elements, escapeHtml, View } from './dom.js';

/** Keeps the rep count within the allowed range. */
const clampReps = (n) => Math.max(REPS.min, Math.min(REPS.max, n));

/**
 * Exercise panel: setup form, running screen, summary. Draws the exercise view models.
 * Events: 'continueCheck', 'start' ({exerciseId, modeId, repsPerSet}), 'stop', 'save', 'discard',
 *         'goTo' ('calibrate'|'questions': a checklist button was tapped)
 */
export class ExerciseView extends View {
  #reps = REPS.default;
  #preferredMode = 'passive';

  /** Finds the panel's elements, listens for taps, and draws the setup form. */
  constructor() {
    super();
    this.el = elements({
      idle: 'vIdle', run: 'vRun', summary: 'vSum',
      exercise: 'exSel', hint: 'exHint', repOut: 'repOut', repNote: 'repNote', repDown: 'repDown', repUp: 'repUp', start: 'startBtn',
      runLabel: 'runLabel', prompt: 'prompt', phaseFill: 'phaseFill', runTime: 'runTime', runMode: 'runMode', runReps: 'runReps', stop: 'stopBtn',
      continueCheck: 'checkContinueBtn',
      sumTitle: 'sumTitle', sumReps: 'sumReps', sumTime: 'sumTime', sumAvg: 'sumAvg', sumTable: 'sumTable', sumNote: 'sumInd',
      save: 'saveBtn', discard: 'discardBtn', limitNote: 'limitNote', setupCard: 'setupCard', setupSteps: 'setupSteps',
    });
    this.modeInputs = [...document.querySelectorAll('input[name="mode"]')];
    this.#listenToSetupForm();
    this.#listenToButtons();
    this.#renderSetup();
  }

  /** Redraws the form when the exercise, mode or rep count changes. */
  #listenToSetupForm() {
    this.el.exercise.addEventListener('change', () => this.#renderSetup());
    this.modeInputs.forEach((input) => input.addEventListener('change', () => {
      if (!input.disabled) this.#preferredMode = input.value;
    }));
    this.el.repDown.addEventListener('click', () => this.#changeReps(-1));
    this.el.repUp.addEventListener('click', () => this.#changeReps(+1));
  }

  /** Turns Start, Stop, Continue, Save and Discard taps into events for the app. */
  #listenToButtons() {
    this.el.start.addEventListener('click', () => this.emit('start', this.#selection()));
    this.el.stop.addEventListener('click', () => this.emit('stop'));
    this.el.continueCheck.addEventListener('click', () => this.emit('continueCheck'));
    this.el.save.addEventListener('click', () => this.emit('save'));
    this.el.discard.addEventListener('click', () => this.emit('discard'));
    this.el.setupSteps.addEventListener('click', (e) => {
      const button = e.target.closest('button[data-goto]');
      if (button) this.emit('goTo', button.dataset.goto);
    });
  }

  /** The exercise, mode and reps currently chosen in the form. */
  #selection() {
    return { exerciseId: this.el.exercise.value, modeId: checkedValue('mode'), repsPerSet: this.#reps };
  }

  /** Adds or removes one rep, within the allowed range, and redraws the form. */
  #changeReps(delta) {
    this.#reps = clampReps(this.#reps + delta);
    this.#renderSetup();
  }

  /** Draws the setup form from setupViewModel: hint, reps, and which modes can be picked. */
  #renderSetup() {
    const vm = setupViewModel({ exerciseId: this.el.exercise.value, reps: this.#reps, preferredMode: this.#preferredMode });
    this.el.hint.textContent = vm.hint;
    this.el.repOut.textContent = vm.reps;
    this.el.repNote.textContent = vm.repNote;
    for (const input of this.modeInputs) {
      const m = vm.modes.find((x) => x.id === input.value);
      input.disabled = m.disabled;
      input.checked = m.selected;
    }
  }

  /** @param vm openingPlanViewModel(plan): shows how far the glove will open each finger, and any warning. */
  renderOpeningPlan(vm) {
    this.el.limitNote.textContent = `${vm.warning ? `${vm.warning} ` : ''}${vm.limitsText}. Change it with the hand questions on the Glove tab.`;
    this.el.limitNote.classList.toggle('limit-warn', vm.tone !== 'ok');
  }

  /** @param vm setupChecklistViewModel(): the setup steps, each with a tick or a button; hidden once all are done. */
  renderSetupChecklist(vm) {
    this.el.setupCard.hidden = !vm.visible;
    this.el.setupSteps.innerHTML = vm.steps.map((s, i) => `<li class="${s.done ? 'done' : ''}">`
      + `<span class="n">${s.done ? '\u2713' : i + 1}</span>`
      + `<span class="txt"><b>${escapeHtml(s.title)}</b><small>${escapeHtml(s.detail)}</small></span>`
      + (s.done ? '' : `<button class="btn primary" data-goto="${s.id}">${escapeHtml(s.action)}</button>`)
      + '</li>').join('');
  }

  /** Shows one pane: 'idle', 'run' or 'summary'. */
  #show(pane) {
    this.el.idle.hidden = pane !== 'idle';
    this.el.run.hidden = pane !== 'run';
    this.el.summary.hidden = pane !== 'summary';
  }

  /** Shows the setup form. */
  showIdle() { this.#show('idle'); }

  /** @param vm runningViewModel(session) */
  showRunning(vm) { this.#show('run'); this.updateRunning(vm); }

  /** Updates the rep label, prompt, mode, rep count and the Continue button of the open-hand check. */
  updateRunning(vm) {
    this.el.runLabel.textContent = vm.label;
    this.el.prompt.textContent = vm.prompt;
    this.el.runMode.textContent = vm.modeName;
    this.el.runReps.textContent = vm.repsDone;
    this.el.continueCheck.hidden = !vm.showContinue;
    this.updateProgress(vm);
  }

  /** Updates the phase bar and the timer. */
  updateProgress(vm) {
    this.el.phaseFill.style.width = `${(vm.progress * 100).toFixed(1)}%`;
    this.el.runTime.textContent = vm.timeText;
  }

  /** @param vm summaryViewModel(summary) */
  showSummary(vm) {
    this.#show('summary');
    this.el.sumTitle.textContent = vm.title;
    this.el.sumReps.textContent = vm.repsText;
    this.el.sumTime.textContent = vm.timeText;
    this.el.sumAvg.textContent = vm.averageText;
    this.el.sumTable.innerHTML = '<tr><th>Finger</th><th class="n">Hand opening</th></tr>'
      + vm.rows.map((r) => `<tr><td>${escapeHtml(r.finger)}</td><td class="n">${r.openingText}</td></tr>`).join('');
    this.el.sumNote.textContent = vm.note;
  }
}
