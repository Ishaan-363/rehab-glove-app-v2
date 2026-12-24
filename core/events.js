/** Minimal publish/subscribe base class used by models, glove drivers and views. */
export class EventEmitter {
  #handlers = new Map();

  /** Subscribe. Returns a function that unsubscribes. */
  on(event, handler) {
    if (!this.#handlers.has(event)) this.#handlers.set(event, new Set());
    this.#handlers.get(event).add(handler);
    return () => this.off(event, handler);
  }

  /** Stops calling a handler for an event. */
  off(event, handler) {
    this.#handlers.get(event)?.delete(handler);
  }

  /** Calls every handler for an event; one failing handler doesn't stop the others. */
  emit(event, ...args) {
    for (const handler of [...(this.#handlers.get(event) ?? [])]) {
      try {
        handler(...args);
      } catch (err) {
        console.error(`Error in "${event}" handler`, err);
      }
    }
  }
}
