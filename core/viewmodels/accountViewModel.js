import { DASH, plural } from './format.js';

const SYNC_TEXT = {
  local: 'Not signed in',
  syncing: 'Syncing…',
  synced: 'Up to date',
  pending: 'Waiting to upload',
  error: 'Could not sync',
};

/** Message shown when cloud backup can't be used, or null. */
export function cloudNotice(cloudStatus) {
  if (cloudStatus === 'not-configured') {
    return { title: 'Cloud backup is not set up yet.',
      body: 'Sessions are saved on this device only. To turn it on, create a free Supabase project and add its address and key to the cloud settings (steps in SUPABASE_SETUP.md).' };
  }
  if (cloudStatus === 'unavailable') {
    return { title: 'Can\u2019t reach the cloud database from here.',
      body: 'Check the internet connection, or open the app from its own address. Sessions are still saved on this device.' };
  }
  return null;
}

/** Header pill. tone: '' | 'sync-ok' | 'sync-busy' | 'sync-error' */
export function syncPill(signedIn, syncStatus) {
  if (!signedIn) return { text: 'On this device', tone: '' };
  if (syncStatus === 'synced') return { text: 'Backed up', tone: 'sync-ok' };
  if (syncStatus === 'syncing') return { text: 'Syncing…', tone: 'sync-busy' };
  if (syncStatus === 'error') return { text: 'Sync failed', tone: 'sync-error' };
  return { text: 'Not backed up yet', tone: 'sync-busy' };
}

/** Offer to move sessions saved before sign-in into the account. */
export function moveOffer(signedIn, deviceOnly) {
  if (!signedIn || deviceOnly <= 0) return { visible: false, text: '' };
  const verb = deviceOnly === 1 ? 'was' : 'were';
  return {
    visible: true,
    text: `${plural(deviceOnly, 'session')} ${verb} saved on this device before you signed in. Only add them if they belong to this person.`,
  };
}

/** Account screen and header sync pill, from AccountCore.snapshot. */
export function accountViewModel({ cloudStatus, user, syncState, pending, deviceOnly }) {
  const signedIn = cloudStatus === 'signed-in';
  const status = syncState?.status;
  return {
    notice: cloudNotice(cloudStatus),
    showSignInForm: cloudStatus === 'signed-out',
    showAccount: signedIn,
    who: user?.email ?? 'Signed in',
    syncText: SYNC_TEXT[status] ?? status ?? DASH,
    pendingText: String(pending ?? 0),
    lastSyncedText: syncState?.lastSyncedAt ? new Date(syncState.lastSyncedAt).toLocaleString() : DASH,
    syncError: signedIn && status === 'error' ? `${syncState.error} Your sessions are safe on this device; try Sync now.` : '',
    move: moveOffer(signedIn, deviceOnly),
    pill: syncPill(signedIn, status),
  };
}

/**
 * Sign-in screen, shown before the app until someone signs in.
 *   locked        true = show the sign-in screen and hide the app
 *   checking      looking for a saved sign-in (show a short wait message, not the form)
 *   showForm      email/password form (cloud backup works)
 *   notice        why sign-in isn't possible here, or null
 *   showOnDevice  offer "Use on this device" (only when sign-in isn't possible)
 */
export function loginViewModel({ cloudStatus, ready, onDevice }) {
  const canSignIn = cloudStatus === 'signed-out' || cloudStatus === 'signed-in';
  return {
    locked: cloudStatus !== 'signed-in' && !onDevice,
    checking: !ready,
    showForm: ready && cloudStatus === 'signed-out',
    notice: ready ? cloudNotice(cloudStatus) : null,
    showOnDevice: ready && !canSignIn,
  };
}

/** Basic form check before contacting the server. Returns an error message or ''. */
export function validateCredentials(email, password) {
  if (!/^\S+@\S+\.\S+$/.test(email)) return 'Enter a valid email address.';
  if ((password ?? '').length < 6) return 'The password needs at least 6 characters.';
  return '';
}
