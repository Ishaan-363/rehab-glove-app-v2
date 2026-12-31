// Bluetooth message formats shared with RehabGlove.ino. Pure functions, no browser APIs.
import { BLE_UUID, FINGER_COUNT } from '../config.js';
import { clamp } from '../util.js';

export const FINGER_PACKET_BYTES = 20;
export const STATUS_PACKET_BYTES = 4;
export const BATTERY_UNKNOWN = 255;

/** Text commands written to the command characteristic. */
export const Commands = Object.freeze({
  mode: (code) => `MODE:${code}`,
  idle: () => 'MODE:I',
  targets: (targets) => `T:${targets.map((v) => Math.round(clamp(v, 0, 100))).join(',')}`,
  stop: () => 'STOP',
  reset: () => 'RESET',
  calibrate: (which) => (which === 'open' ? 'CAL:OPEN' : 'CAL:FIST'),
  ping: () => 'PING',
});

/** Turns a text command into bytes for a Bluetooth write. */
export const encodeCommand = (text) => new TextEncoder().encode(text);

/**
 * Finger packet, little-endian:
 *   [0..4] bend %, [5..9] own effort %, [10..19] raw ADC (5 x uint16)
 */
export function decodeFingerPacket(view) {
  if (!view || view.byteLength < FINGER_PACKET_BYTES) return null;
  const bend = [], patient = [], raw = [];
  for (let i = 0; i < FINGER_COUNT; i++) {
    bend.push(view.getUint8(i));
    patient.push(view.getUint8(FINGER_COUNT + i));
    raw.push(view.getUint16(2 * FINGER_COUNT + 2 * i, true));
  }
  return { bend, patient, raw };
}

/** Status packet: [0] battery % (255 unknown), [1] mode, [2] flags (bit0 e-stop, bit1 calibrated), [3] stalled-finger bitmask. */
export function decodeStatusPacket(view) {
  if (!view || view.byteLength < STATUS_PACKET_BYTES) return null;
  const battery = view.getUint8(0);
  return {
    battery: battery === BATTERY_UNKNOWN || battery > 100 ? null : battery,
    gloveMode: view.getUint8(1),
    estop: (view.getUint8(2) & 1) === 1,
    calibrated: (view.getUint8(2) & 2) === 2,   // the glove has a saved open + fist calibration
    stallMask: view.getUint8(3),
  };
}

/** Builders for the same packets, used by tests and any future emulator. */
export function encodeFingerPacket({ bend, patient, raw }) {
  const view = new DataView(new ArrayBuffer(FINGER_PACKET_BYTES));
  for (let i = 0; i < FINGER_COUNT; i++) {
    view.setUint8(i, Math.round(bend[i]));
    view.setUint8(FINGER_COUNT + i, Math.round(patient[i]));
    view.setUint16(2 * FINGER_COUNT + 2 * i, Math.round(raw[i]), true);
  }
  return view;
}

/** Human-readable protocol reference shown on the Glove tab. */
export function describeProtocol() {
  return `Service        ${BLE_UUID.service}
Finger data    ${BLE_UUID.fingerData}   notify, 20 bytes, ~20 times a second
  [0..4]   bend %        thumb..pinky, 0-100 (from calibration)
  [5..9]   own effort %  bend reached before the glove started helping
  [10..19] raw ADC       5 x uint16, little-endian
Status         ${BLE_UUID.status}   notify, 4 bytes, every 500 ms
  [0] battery % (255 = unknown)  [1] mode 0 idle,1 passive,3 on-my-own
  [2] flags bit0 = emergency stop pressed, bit1 = calibrated   [3] stalled-finger bitmask
Commands       ${BLE_UUID.command}   write, UTF-8 text
  MODE:I | MODE:P | MODE:A | MODE:R     T:t,i,m,r,p  (targets 0-100)
  STOP   RESET   CAL:OPEN   CAL:FIST   PING (every 500 ms; glove idles after 1.5 s of silence)`;
}
