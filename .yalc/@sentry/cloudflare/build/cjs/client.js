Object.defineProperty(exports, Symbol.toStringTag, { value: 'Module' });

const core = require('@sentry/core');
const debugBuild = require('./debug-build.js');

/**
 * The Sentry Cloudflare SDK Client.
 *
 * @see CloudflareClientOptions for documentation on configuration options.
 * @see ServerRuntimeClient for usage documentation.
 */
class CloudflareClient extends core.ServerRuntimeClient {

   __init() {this._pendingSpans = new Set();}
   __init2() {this._spanCompletionPromise = null;}
   __init3() {this._resolveSpanCompletion = null;}

  // Store unsubscribe functions for cleanup
   __init4() {this._unsubscribeSpanStart = null;}
   __init5() {this._unsubscribeSpanEnd = null;}

  /**
   * Creates a new Cloudflare SDK instance.
   * @param options Configuration options for this SDK.
   */
   constructor(options) {
    core.applySdkMetadata(options, 'cloudflare');
    options._metadata = options._metadata || {};
    const { flushLock, ...serverOptions } = options;

    const clientOptions = {
      ...serverOptions,
      platform: 'javascript',
      // TODO: Grab version information
      runtime: { name: 'cloudflare' },
      // TODO: Add server name
    };

    super(clientOptions);CloudflareClient.prototype.__init.call(this);CloudflareClient.prototype.__init2.call(this);CloudflareClient.prototype.__init3.call(this);CloudflareClient.prototype.__init4.call(this);CloudflareClient.prototype.__init5.call(this);    this._flushLock = flushLock;

    // Track span lifecycle to know when to flush
    // Store unsubscribe functions for cleanup in dispose()
    this._unsubscribeSpanStart = this.on('spanStart', span => {
      const spanId = span.spanContext().spanId;
      debugBuild.DEBUG_BUILD && core.debug.log('[CloudflareClient] Span started:', spanId);
      this._pendingSpans.add(spanId);

      if (!this._spanCompletionPromise) {
        this._spanCompletionPromise = new Promise(resolve => {
          this._resolveSpanCompletion = resolve;
        });
      }
    });

    this._unsubscribeSpanEnd = this.on('spanEnd', span => {
      const spanId = span.spanContext().spanId;
      debugBuild.DEBUG_BUILD && core.debug.log('[CloudflareClient] Span ended:', spanId);
      this._pendingSpans.delete(spanId);

      // If no more pending spans, resolve the completion promise
      if (this._pendingSpans.size === 0 && this._resolveSpanCompletion) {
        debugBuild.DEBUG_BUILD && core.debug.log('[CloudflareClient] All spans completed, resolving promise');
        this._resolveSpanCompletion();
        this._resetSpanCompletionPromise();
      }
    });
  }

  /**
   * Flushes pending operations and ensures all data is processed.
   * If a timeout is provided, the operation will be completed within the specified time limit.
   *
   * It will wait for all pending spans to complete before flushing.
   *
   * @param {number} [timeout] - Optional timeout in milliseconds to force the completion of the flush operation.
   * @return {Promise<boolean>} A promise that resolves to a boolean indicating whether the flush operation was successful.
   */
   async flush(timeout) {
    if (this._flushLock) {
      await this._flushLock.finalize();
    }

    if (this._pendingSpans.size > 0 && this._spanCompletionPromise) {
      debugBuild.DEBUG_BUILD &&
        core.debug.log('[CloudflareClient] Waiting for', this._pendingSpans.size, 'pending spans to complete...');

      const timeoutMs = timeout ?? 5000;
      const spanCompletionRace = Promise.race([
        this._spanCompletionPromise,
        new Promise(resolve =>
          setTimeout(() => {
            debugBuild.DEBUG_BUILD &&
              core.debug.log('[CloudflareClient] Span completion timeout after', timeoutMs, 'ms, flushing anyway');
            resolve(undefined);
          }, timeoutMs),
        ),
      ]);

      await spanCompletionRace;
    }

    return super.flush(timeout);
  }

  /**
   * Resets the span completion promise and resolve function.
   */
   _resetSpanCompletionPromise() {
    this._pendingSpans.clear();
    this._spanCompletionPromise = null;
    this._resolveSpanCompletion = null;
  }

  /**
   * Disposes of the client and releases all resources.
   *
   * This method clears all Cloudflare-specific state in addition to the base client cleanup.
   * It unsubscribes from span lifecycle events and clears pending span tracking.
   *
   * Call this method after flushing to allow the client to be garbage collected.
   * After calling dispose(), the client should not be used anymore.
   */
   dispose() {
    debugBuild.DEBUG_BUILD && core.debug.log('[CloudflareClient] Disposing client...');

    // Unsubscribe from span lifecycle events to break circular references
    if (this._unsubscribeSpanStart) {
      this._unsubscribeSpanStart();
      this._unsubscribeSpanStart = null;
    }
    if (this._unsubscribeSpanEnd) {
      this._unsubscribeSpanEnd();
      this._unsubscribeSpanEnd = null;
    }

    // Clear pending spans and completion promise
    this._resetSpanCompletionPromise();

    // Clear flushLock reference to break context retention
    (this )._flushLock = undefined;

    // Clear base client state to allow garbage collection
    // Access protected/private members via type assertion
    const self = this

;

    // Clear all hook callbacks to release closures and their captured variables
    for (const hookName of Object.keys(self._hooks)) {
      self._hooks[hookName]?.clear();
      delete self._hooks[hookName];
    }

    // Clear event processors which may hold references to integrations and client
    self._eventProcessors.length = 0;

    // Clear integration references
    for (const integrationName of Object.keys(self._integrations)) {
      delete self._integrations[integrationName];
    }

    // Clear transport reference to break the circular reference via recordDroppedEvent.bind(this)
    // The transport holds a bound function that retains the client
    self._transport = undefined;

    // Clear the promise buffer to release any pending promises
    self._promiseBuffer = undefined;

    // Clear outcomes tracking
    for (const key of Object.keys(self._outcomes)) {
      delete self._outcomes[key];
    }
  }
}

exports.CloudflareClient = CloudflareClient;
//# sourceMappingURL=client.js.map
