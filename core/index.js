// Public API of the shared core. Platforms import from here only.
// Nothing in core/ uses the browser (document, window, localStorage, Web Bluetooth): it runs the
// same in a web page, a Capacitor or React Native iOS app, and Node for tests.

// orchestration
export { AppCore } from './AppCore.js';
export { AccountCore } from './AccountCore.js';

// ports (platform plug-in points) + in-memory versions for tests
export { MemoryStore, FakeBleTransport } from './ports.js';

// settings and shared text
export * from './config.js';
export { MESSAGES } from './strings.js';
export { EventEmitter } from './events.js';

// glove
export { GloveSource } from './glove/GloveSource.js';
export { SimulatedGlove } from './glove/SimulatedGlove.js';
export { BleGlove } from './glove/BleGlove.js';
export { BluetoothUnavailableError, NoDeviceSelectedError } from './glove/errors.js';
export * as protocol from './glove/protocol.js';

// exercise + analytics
export { EXERCISES, exerciseName, getExercise, openTargets } from './domain/exercises.js';
export { ExerciseSession } from './domain/ExerciseSession.js';
export { OpenHandCheck } from './domain/OpenHandCheck.js';
export { HAND_QUESTIONS, openingPlan, startingLevel, fingerLimits } from './domain/openingLimits.js';
export { summarizeSession } from './analytics/SessionSummarizer.js';
export { RecoveryCurve, projectToGoal } from './analytics/RecoveryModel.js';
export { ProgressService, recoveryValue } from './analytics/ProgressService.js';

// data + cloud sync
export { SessionRepository, ProfileRepository, SettingsRepository } from './data/repositories.js';
export { generateExampleSessions } from './data/exampleSessions.js';
export { LEARN_CARDS } from './data/learnCards.js';
export { CloudService } from './sync/CloudService.js';
export { SyncedSessionRepository, SyncedProfileRepository } from './sync/SyncedRepositories.js';

// view models: screen-ready data for any UI
export * from './viewmodels/format.js';
export { setupViewModel, runningViewModel, summaryViewModel } from './viewmodels/exerciseViewModel.js';
export { liveFingersViewModel } from './viewmodels/liveViewModel.js';
export { progressViewModel, projectionMessage, rangeChartModel, fingerLabel } from './viewmodels/progressViewModel.js';
export { headerViewModel, gloveStatusViewModel, calibrationViewModel, readingsViewModel, openingPlanViewModel, setupChecklistViewModel } from './viewmodels/gloveViewModel.js';
export { accountViewModel, loginViewModel, validateCredentials } from './viewmodels/accountViewModel.js';

// one-call setup for a platform
export { createRehabCore } from './createRehabCore.js';
