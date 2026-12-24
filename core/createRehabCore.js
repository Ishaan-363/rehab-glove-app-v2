import { AccountCore } from './AccountCore.js';
import { AppCore } from './AppCore.js';
import { ProgressService } from './analytics/ProgressService.js';
import { generateExampleSessions } from './data/exampleSessions.js';
import { ProfileRepository, SettingsRepository } from './data/repositories.js';
import { BleGlove } from './glove/BleGlove.js';
import { SimulatedGlove } from './glove/SimulatedGlove.js';
import { CloudService } from './sync/CloudService.js';
import { SyncedProfileRepository, SyncedSessionRepository } from './sync/SyncedRepositories.js';

/** Storage for sessions, profile and settings: on the device, synced to the cloud when signed in. */
export function createRepositories(store, cloud) {
  return {
    sessions: new SyncedSessionRepository({ storage: store, cloud }),
    profile: new SyncedProfileRepository({ local: new ProfileRepository(store), cloud, storage: store }),
    settings: new SettingsRepository(store),
  };
}

/** The two glove types the app can switch between. */
export function createGloveFactories(bleTransport) {
  return {
    demo: () => new SimulatedGlove(),
    ble: () => new BleGlove({ transport: bleTransport }),
  };
}

/**
 * Build the whole core in one call. A platform passes its adapters and gets back ready objects.
 *
 * @param store         KeyValueStore
 * @param bleTransport  BleTransport (or null where Bluetooth isn't available)
 * @param cloud         { url, anonKey, createClient, emailRedirectTo } (url/key empty = on-device only)
 */
export function createRehabCore({ store, bleTransport = null, cloud = {} }) {
  const cloudService = new CloudService(cloud);
  const repos = createRepositories(store, cloudService);
  const progress = new ProgressService({ sessionRepository: repos.sessions, exampleSessions: generateExampleSessions(), settings: repos.settings });
  const app = new AppCore({ gloves: createGloveFactories(bleTransport), repos });
  const account = new AccountCore({ cloud: cloudService, sessions: repos.sessions, profile: repos.profile });
  account.on('user', () => app.resetForUser());       // a different person: start clean
  return { app, account, progress, repos, cloud: cloudService };
}
