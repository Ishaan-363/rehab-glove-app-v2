/** Thrown when this device or page cannot use Bluetooth Low Energy. */
export class BluetoothUnavailableError extends Error {
  /** The optional message says why Bluetooth can't be used. */
  constructor(message = 'Bluetooth is not available here.') {
    super(message);
    this.name = 'BluetoothUnavailableError';
  }
}

/** Thrown when the person closes the device picker without choosing the glove. */
export class NoDeviceSelectedError extends Error {
  /** Fixed message: the person closed the device picker. */
  constructor() {
    super('No glove selected.');
    this.name = 'NoDeviceSelectedError';
  }
}
