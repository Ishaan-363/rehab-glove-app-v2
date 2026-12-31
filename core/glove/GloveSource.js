import { FINGER_COUNT } from '../config.js';
import { EventEmitter } from '../events.js';
import { zeros } from '../util.js';
import { Commands } from './protocol.js';

/**
 * Common interface for anything that supplies finger readings: the simulated
 * demo glove or the real ESP32 glove over Bluetooth.
 *
 * Events:
 *   'status'  (status)            connection, battery or safety flags changed
 *   'fault'   ({estop, stallMask}) the glove stopped itself for safety
 *   'disconnected'                link lost
 *
 * `reading` = { bend[5], patient[5], raw[5] }, bend and patient in % of calibrated range.
 */
export class GloveSource extends EventEmitter {
  /** Starts with zero readings and a disconnected status. */
  constructor(kind) {
    super();
    this.kind = kind;
    this.reading = { bend: zeros(FINGER_COUNT), patient: zeros(FINGER_COUNT), raw: zeros(FINGER_COUNT) };
    this.status = { connected: false, battery: null, estop: false, calibrated: false, stallMask: 0 };
  }

  /** True while the glove is connected. */
  get isConnected() { return this.status.connected; }
  /** Connected and the emergency stop is not pressed. */
  get isReady() { return this.status.connected && !this.status.estop; }

  /** Open the connection. Subclasses override. */
  async connect() {}

  /** Close the connection. Subclasses override. */
  disconnect() {}

  /** Send one text command to the glove. Subclasses override. */
  send(_command) {}

  /**
   * Called every app tick.
   * @param {number} dt seconds since the last tick
   * @param {object|null} exercise { mode, phase, phaseTime, targets } while an exercise runs, else null
   */
  tick(_dt, _exercise) {}

  // ---- semantic commands (shared by every glove) ----
  setMode(modeCode) { this.send(Commands.mode(modeCode)); }
  /** Tells the glove to stop helping and relax. */
  goIdle() { this.send(Commands.idle()); }
  /** Sends the target bend (%) for each finger. */
  sendTargets(targets) { this.send(Commands.targets(targets)); }
  /** Stops the exercise and releases the strings. */
  stop() { this.send(Commands.stop()); }
  /** Records the open ('open') or fist ('fist') position on the glove. */
  calibrate(which) { this.send(Commands.calibrate(which)); }
  /** Clears the stall and emergency-stop flags. */
  resetFlags() { this.send(Commands.reset()); }

  // ---- helpers for subclasses ----
  updateStatus(patch) {
    const before = this.status;
    this.status = { ...before, ...patch };
    const changed = Object.keys(patch).some((k) => before[k] !== this.status[k]);
    if (changed) this.emit('status', this.status);
    const newFault = (this.status.estop && !before.estop) || (this.status.stallMask && this.status.stallMask !== before.stallMask);
    if (newFault) this.emit('fault', { estop: this.status.estop, stallMask: this.status.stallMask });
  }
}
