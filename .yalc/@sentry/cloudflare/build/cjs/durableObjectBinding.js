Object.defineProperty(exports, Symbol.toStringTag, { value: 'Module' });

const core = require('@sentry/core');

const patchedNamespaces = new WeakSet();

/**
 * Instruments a Cloudflare Durable Object stub to propagate Sentry trace context.
 *
 * Wraps the `fetch` method to:
 * - Inject `sentry-trace` and `baggage` headers for distributed tracing
 * - Create spans for DO fetch calls
 *
 * RPC methods (any method other than `fetch`) are also wrapped to create spans,
 * but trace propagation is not possible for RPC as they use Cap'n Proto internally.
 *
 * @param stub - The DurableObjectStub to instrument
 * @param name - Optional name for the DO instance (for better span names)
 * @returns An instrumented DurableObjectStub
 */
function instrumentDurableObjectStub(stub, name) {
  const stubWithId = stub ;
  const doName = name || stubWithId.name || stubWithId.id?.toString()?.slice(0, 8) || 'unknown';

  return new Proxy(stub, {
    get(target, prop, receiver) {
      const original = Reflect.get(target, prop, receiver);

      if (prop === 'fetch' && typeof original === 'function') {
        return function ( ...args) {
          return instrumentStubFetch(target, original , args, doName);
        };
      }

      // Wrap RPC methods (any function that isn't fetch, id, or name)
      if (typeof original === 'function' && prop !== 'id' && prop !== 'name') {
        const methodName = String(prop);
        return function ( ...args) {
          return core.startSpan(
            {
              name: `DO ${doName}.${methodName}`,
              op: 'rpc',
              attributes: {
                [core.SEMANTIC_ATTRIBUTE_SENTRY_ORIGIN]: 'auto.rpc.cloudflare.durable_object',
                [core.SEMANTIC_ATTRIBUTE_SENTRY_SOURCE]: 'component',
                'durable_object.name': doName,
                'durable_object.method': methodName,
              },
            },
            () => {
              return (original ).apply(target, args);
            },
          );
        };
      }

      return original;
    },
  });
}

/**
 * Instruments a stub.fetch() call with trace propagation and span creation.
 */
function instrumentStubFetch(
  stub,
  originalFetch,
  args,
  doName,
) {
  return core.startSpan(
    {
      name: `DO ${doName} fetch`,
      op: 'http.client',
      attributes: {
        [core.SEMANTIC_ATTRIBUTE_SENTRY_ORIGIN]: 'auto.http.cloudflare.durable_object',
        [core.SEMANTIC_ATTRIBUTE_SENTRY_SOURCE]: 'component',
        'durable_object.name': doName,
      },
    },
    async span => {
      const modifiedArgs = injectTraceHeaders(args);
      const response = await originalFetch.apply(stub, modifiedArgs );

      // Set HTTP status on span
      if (response && typeof response.status === 'number') {
        span.setAttribute('http.response.status_code', response.status);
      }

      return response;
    },
  );
}

/**
 * Injects sentry-trace and baggage headers into fetch arguments.
 *
 * Handles various fetch argument patterns:
 * - fetch(url)
 * - fetch(url, init)
 * - fetch(request)
 * - fetch(request, init)
 */
function injectTraceHeaders(args) {
  const traceData = core.getTraceData();
  const sentryTrace = traceData['sentry-trace'];
  const baggage = traceData.baggage;

  if (!sentryTrace) {
    return args;
  }

  const [firstArg, secondArg] = args;

  // Case: fetch(request) or fetch(request, init) where firstArg is a Request
  if (isRequest(firstArg)) {
    const newHeaders = new Headers(firstArg.headers);
    if (!newHeaders.has('sentry-trace')) {
      newHeaders.set('sentry-trace', sentryTrace);
    }
    if (baggage && !newHeaders.has('baggage')) {
      newHeaders.set('baggage', baggage);
    }

    // Create a new Request with updated headers
    const newRequest = new Request(firstArg, {
      headers: newHeaders,
    });

    return secondArg !== undefined ? [newRequest, secondArg] : [newRequest];
  }

  // Case: fetch(url) or fetch(url, init) where firstArg is string/URL
  const init = (secondArg ) || {};
  const existingHeaders = init.headers;
  const newHeaders = existingHeaders ? new Headers(existingHeaders) : new Headers();

  if (!newHeaders.has('sentry-trace')) {
    newHeaders.set('sentry-trace', sentryTrace);
  }
  if (baggage && !newHeaders.has('baggage')) {
    newHeaders.set('baggage', baggage);
  }

  return [firstArg, { ...init, headers: newHeaders }];
}

/**
 * Type guard to check if a value is a Request object.
 */
function isRequest(value) {
  return typeof Request !== 'undefined' && value instanceof Request;
}

/**
 * Instruments a Cloudflare Durable Object Namespace to automatically
 * instrument all stubs created from it.
 *
 * Wraps `.get()` and `.getByName()` methods to return instrumented stubs.
 *
 * @param namespace - The DurableObjectNamespace to instrument
 * @returns An instrumented DurableObjectNamespace
 *
 * @example
 * ```ts
 * // In your worker fetch handler:
 * const instrumentedCounter = instrumentDurableObjectNamespace(env.COUNTER);
 * const id = instrumentedCounter.idFromName('my-counter');
 * const stub = instrumentedCounter.get(id);
 *
 * // Now stub.fetch() will automatically propagate traces
 * return stub.fetch(request);
 * ```
 */
function instrumentDurableObjectNamespace(namespace) {
  if (patchedNamespaces.has(namespace)) {
    return namespace;
  }

  const instrumented = new Proxy(namespace, {
    get(target, prop, receiver) {
      const original = Reflect.get(target, prop, receiver);

      if (prop === 'get' && typeof original === 'function') {
        return function ( id, options) {
          const stub = (original ).call(target, id, options);
          return instrumentDurableObjectStub(stub);
        };
      }

      // Note: 'getByName' may not exist on all versions, but we handle it if present
      if (prop === 'getByName' && typeof original === 'function') {
        return function ( name, options) {
          const stub = (original ).call(
            target,
            name,
            options,
          );
          return instrumentDurableObjectStub(stub, name);
        };
      }

      if (typeof original === 'function') {
        return (original ).bind(target);
      }

      return original;
    },
  }) ;

  patchedNamespaces.add(instrumented);

  return instrumented;
}

// Type for the options parameter of .get() and .getByName()

exports.instrumentDurableObjectNamespace = instrumentDurableObjectNamespace;
exports.instrumentDurableObjectStub = instrumentDurableObjectStub;
//# sourceMappingURL=durableObjectBinding.js.map
