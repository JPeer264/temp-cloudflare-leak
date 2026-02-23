Object.defineProperty(exports, Symbol.toStringTag, { value: 'Module' });

const core = require('@sentry/core');
const instrument = require('./instrument.js');
const sdk = require('./sdk.js');

/**
 * Wraps a method with Sentry tracing.
 *
 * @param wrapperOptions - The options for the wrapper.
 * @param handler - The method to wrap.
 * @param callback - The callback to call.
 * @param noMark - Whether to mark the method as instrumented.
 * @returns The wrapped method.
 */
function wrapMethodWithSentry(
  wrapperOptions,
  handler,
  callback,
  noMark,
) {
  if (instrument.isInstrumented(handler)) {
    return handler;
  }

  if (!noMark) {
    instrument.markAsInstrumented(handler);
  }

  return new Proxy(handler, {
    apply(target, thisArg, args) {
      const currentClient = core.getClient();
      // if a client is already set, use withScope, otherwise use withIsolationScope
      const sentryWithScope = currentClient ? core.withScope : core.withIsolationScope;

      const wrappedFunction = (scope) => {
        // In certain situations, the passed context can become undefined.
        // For example, for Astro while prerendering pages at build time.
        // see: https://github.com/getsentry/sentry-javascript/issues/13217
        const context = wrapperOptions.context ;

        const waitUntil = context?.waitUntil?.bind?.(context);

        const currentClient = scope.getClient();
        if (!currentClient) {
          const client = sdk.init({ ...wrapperOptions.options, ctx: context });
          scope.setClient(client);
        }

        if (!wrapperOptions.spanName) {
          try {
            if (callback) {
              callback(...args);
            }
            const result = Reflect.apply(target, thisArg, args);

            if (core.isThenable(result)) {
              return result.then(
                (res) => {
                  waitUntil?.(core.flush(2000));
                  return res;
                },
                (e) => {
                  core.captureException(e, {
                    mechanism: {
                      type: 'auto.faas.cloudflare.durable_object',
                      handled: false,
                    },
                  });
                  waitUntil?.(core.flush(2000));
                  throw e;
                },
              );
            } else {
              waitUntil?.(core.flush(2000));
              return result;
            }
          } catch (e) {
            core.captureException(e, {
              mechanism: {
                type: 'auto.faas.cloudflare.durable_object',
                handled: false,
              },
            });
            waitUntil?.(core.flush(2000));
            throw e;
          }
        }

        const attributes = wrapperOptions.spanOp
          ? {
              [core.SEMANTIC_ATTRIBUTE_SENTRY_OP]: wrapperOptions.spanOp,
              [core.SEMANTIC_ATTRIBUTE_SENTRY_ORIGIN]: 'auto.faas.cloudflare.durable_object',
            }
          : {};

        return core.startSpan({ name: wrapperOptions.spanName, attributes }, () => {
          try {
            const result = Reflect.apply(target, thisArg, args);

            if (core.isThenable(result)) {
              return result.then(
                (res) => {
                  waitUntil?.(core.flush(2000));
                  return res;
                },
                (e) => {
                  core.captureException(e, {
                    mechanism: {
                      type: 'auto.faas.cloudflare.durable_object',
                      handled: false,
                    },
                  });
                  waitUntil?.(core.flush(2000));
                  throw e;
                },
              );
            } else {
              waitUntil?.(core.flush(2000));
              return result;
            }
          } catch (e) {
            core.captureException(e, {
              mechanism: {
                type: 'auto.faas.cloudflare.durable_object',
                handled: false,
              },
            });
            waitUntil?.(core.flush(2000));
            throw e;
          }
        });
      };

      return sentryWithScope(wrappedFunction);
    },
  });
}

exports.wrapMethodWithSentry = wrapMethodWithSentry;
//# sourceMappingURL=durableobject-method-wrapper.js.map
