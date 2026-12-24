import { BluetoothUnavailableError, NoDeviceSelectedError } from '../../core/index.js';

/**
 * BleTransport for browsers (Chrome/Edge on computers and Android) using Web Bluetooth.
 * See core/ports.js for the interface. iPhone browsers don't support Web Bluetooth; the iOS app
 * uses ios/capacitor/CapacitorBleTransport.js instead.
 */
export class WebBluetoothTransport {
  #bluetooth;

  /** Uses the browser's Bluetooth by default; tests can pass a fake. */
  constructor(bluetooth = globalThis.navigator?.bluetooth) {
    this.#bluetooth = bluetooth;
  }

  /** True when this browser has Web Bluetooth at all. */
  isAvailable() { return !!this.#bluetooth; }

  /** Shows the device picker, connects to the glove, and returns a connection object. */
  async connect({ serviceUuid, onDisconnect }) {
    if (!this.#bluetooth) throw new BluetoothUnavailableError();
    const device = await this.#pickDevice(serviceUuid);
    device.addEventListener('gattserverdisconnected', () => onDisconnect?.());
    const server = await device.gatt.connect();
    const service = await server.getPrimaryService(serviceUuid);
    return connectionFor(device, service);
  }

  /** Opens the browser's device picker, filtered to the glove; turns browser errors into app errors. */
  async #pickDevice(serviceUuid) {
    try {
      return await this.#bluetooth.requestDevice({ filters: [{ services: [serviceUuid] }] });
    } catch (err) {
      if (err?.name === 'NotFoundError') throw new NoDeviceSelectedError();
      if (err?.name === 'SecurityError' || err?.name === 'NotAllowedError') throw new BluetoothUnavailableError(err.message);
      throw err;
    }
  }
}

/** Wraps a connected Web Bluetooth service in the BleConnection interface (subscribe, write, disconnect). */
function connectionFor(device, service) {
  const characteristic = cachedCharacteristics(service);
  return {
    async subscribe(uuid, onData) {
      const c = await characteristic(uuid);
      c.addEventListener('characteristicvaluechanged', (e) => onData(e.target.value));
      await c.startNotifications();
    },
    async write(uuid, bytes) {
      const c = await characteristic(uuid);
      return c.writeValueWithoutResponse ? c.writeValueWithoutResponse(bytes) : c.writeValue(bytes);
    },
    disconnect() {
      try { if (device.gatt.connected) device.gatt.disconnect(); } catch { /* already gone */ }
    },
  };
}

/** Looks up each characteristic once and reuses it after that. */
function cachedCharacteristics(service) {
  const cache = new Map();
  return async (uuid) => {
    if (!cache.has(uuid)) cache.set(uuid, await service.getCharacteristic(uuid));
    return cache.get(uuid);
  };
}
