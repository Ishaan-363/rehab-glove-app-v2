import { FINGERS } from '../config.js';
import { DASH } from './format.js';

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

/** Which calibration steps are done, and the note under them. */
export function calibrationViewModel({ open, fist }) {
  return { open, fist, note: open && fist ? 'Calibrated for this session.' : 'Not calibrated this session.' };
}

/** Live sensor table rows. */
export function readingsViewModel({ raw, bend, patient }) {
  return FINGERS.map((name, i) => ({
    finger: name,
    raw: String(raw[i]),
    bend: `${Math.round(bend[i])}%`,
    own: `${Math.round(Math.min(patient[i], bend[i]))}%`,
  }));
}
