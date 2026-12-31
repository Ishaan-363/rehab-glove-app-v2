// User-facing messages shared by every platform, so the web app and the iOS app say the same thing.
// Text that belongs to one screen's layout (button labels, headings) stays with that platform's UI.

export const MESSAGES = Object.freeze({
  connectFirst: 'Connect the glove first.',
  estopPressed: 'Emergency stop is pressed. Release it and clear the flag on the Glove tab.',
  estopDuringExercise: 'Emergency stop pressed.',
  stallDuringExercise: 'A finger stalled, so the glove stopped.',
  disconnectedDuringExercise: 'Glove disconnected. Exercise stopped.',
  gloveConnected: 'Glove connected.',
  noGloveSelected: 'No glove selected.',
  couldNotConnect: (reason) => `Could not connect: ${reason}`,
  openRecorded: 'Open hand recorded.',
  calibrateFirst: 'Calibrate the glove first (Glove tab), so it knows what open and closed mean for this hand.',
  fistRecorded: 'Fist recorded.',
  flagsCleared: 'Flags cleared.',
  sessionSaved: 'Saved. See it on the Progress tab.',
  motorsNotAdvised: 'From the hand questions, the glove shouldn\u2019t move your fingers yet. See a therapist first, or use On my own mode.',
  nothingRecorded: 'Stopped before a full repetition, so nothing was recorded.',
  signedIn: 'Signed in. Syncing your sessions…',
  signedOut: 'Signed out. Your sessions are safe in your account.',
  accountCreatedConfirm: 'Account created. Check your email for the confirmation link, then sign in.',
  accountCreated: 'Account created and signed in.',
  sessionsMoved: (n) => `Added ${n} ${n === 1 ? 'session' : 'sessions'} to this account.`,
});
