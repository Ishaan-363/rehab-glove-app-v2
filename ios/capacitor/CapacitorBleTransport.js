// BleTransport for the iOS app built with Capacitor (see ios/README.md).
// Uses the @capacitor-community/bluetooth-le plugin, which wraps Apple's CoreBluetooth.
// Same interface as web/adapters/WebBluetoothTransport.js (see core/ports.js), so the core's
// BleGlove works unchanged. NOT TESTED YET: it needs a real iPhone and the plugin installed.
import { BleClient } from '@capacitor-community/bluetooth-le';
import { BluetoothUnavailableError, NoDeviceSelectedError } from '../../core/index.js';

export class CapacitorBleTransport {
  #initialized = false;

  /** Bluetooth is always present in the iOS app (permission is asked on first connect). */
  isAvailable() { return true; }

  /** Shows the iOS device picker, connects to the glove, and returns a connection object. */
  async connect({ serviceUuid, onDisconnect }) {
    await this.#initialize();
    const device = await pickDevice(serviceUuid);
    await BleClient.connect(device.deviceId, () => onDisconnect?.());
    return connectionFor(device.deviceId, serviceUuid);
  }

  /** Starts the Bluetooth plugin once; this is when iOS asks for permission. */
  async #initialize() {
    if (this.#initialized) return;
    try {
      await BleClient.initialize();
      this.#initialized = true;
    } catch (err) {
      throw new BluetoothUnavailableError(err?.message);
    }
  }
}

/** Opens the iOS device picker filtered to the glove; turns plugin errors into app errors. */
async function pickDevice(serviceUuid) {
  try {
    return await BleClient.requestDevice({ services: [serviceUuid] });
  } catch (err) {
    if (/cancel/i.test(err?.message ?? '')) throw new NoDeviceSelectedError();
    throw new BluetoothUnavailableError(err?.message);
  }
}

/** Wraps a connected device in the BleConnection interface (subscribe, write, disconnect). */
function connectionFor(deviceId, serviceUuid) {
  return {
    subscribe: (uuid, onData) => BleClient.startNotifications(deviceId, serviceUuid, uuid, onData),
    write: (uuid, bytes) => BleClient.writeWithoutResponse(deviceId, serviceUuid, uuid, new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)),
    disconnect: () => { BleClient.disconnect(deviceId).catch(() => {}); },
  };
}
