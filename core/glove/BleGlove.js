import { BLE_UUID, TIMING } from '../config.js';
import { GloveSource } from './GloveSource.js';
import { Commands, decodeFingerPacket, decodeStatusPacket, encodeCommand } from './protocol.js';

/**
 * The real ESP32-C6 glove over Bluetooth Low Energy.
 * Talks to the radio only through a BleTransport (see core/ports.js), so the same class
 * works with Web Bluetooth in a browser and with CoreBluetooth / a Capacitor plugin on iOS.
 * Safety logic (bend limit, stall detection, e-stop, watchdog) lives on the glove.
 */
export class BleGlove extends GloveSource {
  #transport;
  #timers;
  #connection = null;
  #writeQueue = Promise.resolve();
  #pingTimer = null;

  /** Takes this platform's Bluetooth transport (and timers, so tests can control time). */
  constructor({ transport, timers = globalThis } = {}) {
    super('ble');
    this.#transport = transport;
    this.#timers = timers;
  }

  /** True when this device can use Bluetooth. */
  get isSupported() { return !!this.#transport?.isAvailable(); }

  /** Connects through the transport, listens for finger and status packets, and starts the keep-alive ping. */
  async connect() {
    const connection = await this.#transport.connect({
      serviceUuid: BLE_UUID.service,
      onDisconnect: () => this.#handleDisconnect(),
    });
    await connection.subscribe(BLE_UUID.fingerData, (view) => {
      const packet = decodeFingerPacket(view);
      if (packet) this.reading = packet;
    });
    await connection.subscribe(BLE_UUID.status, (view) => {
      const status = decodeStatusPacket(view);
      if (status) this.updateStatus({ battery: status.battery, estop: status.estop, calibrated: status.calibrated, stallMask: status.stallMask });
    });
    this.#connection = connection;
    this.#startPing();
    this.updateStatus({ connected: true });
  }

  /** Stops the ping and closes the Bluetooth connection. */
  disconnect() {
    this.#stopPing();
    try { this.#connection?.disconnect(); } catch { /* already gone */ }
    this.#connection = null;
    this.updateStatus({ connected: false });
  }

  /** Queues a text command for the glove; writes go out one at a time. */
  send(command) {
    const connection = this.#connection;
    if (!connection) return;
    const bytes = encodeCommand(command);
    // writes must not overlap, so they run one after another
    this.#writeQueue = this.#writeQueue
      .then(() => connection.write(BLE_UUID.command, bytes))
      .catch((err) => console.warn('Glove write failed', command, err));
  }

  /** Called when the glove drops the connection: marks it disconnected and tells the app. */
  #handleDisconnect() {
    this.#stopPing();
    this.#connection = null;
    this.updateStatus({ connected: false });
    this.emit('disconnected');
  }

  /** Sends PING every 500 ms so the glove's watchdog knows the app is still connected. */
  #startPing() {
    this.#stopPing();
    this.#pingTimer = this.#timers.setInterval(() => this.send(Commands.ping()), TIMING.pingMs);
  }

  /** Stops the keep-alive ping. */
  #stopPing() {
    if (this.#pingTimer) this.#timers.clearInterval(this.#pingTimer);
    this.#pingTimer = null;
  }
}
