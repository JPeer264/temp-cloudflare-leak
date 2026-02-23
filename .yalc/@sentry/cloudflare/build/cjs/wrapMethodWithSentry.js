Object.defineProperty(exports, Symbol.toStringTag, { value: 'Module' });

const core = require('@sentry/core');
const instrument = require('./instrument.js');
const sdk = require('./sdk.js');
const traceLinks = require('./utils/traceLinks.js');

/** Extended DurableObjectState with originalStorage exposed by instrumentContext */

/**
 * Wraps a method with Sentry error tracking and optional tracing.
 * Supports starting new traces and linking to previous invocations via Durable Object storage.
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
      const { startNewTrace, linkPreviousTrace } = wrapperOptions;

      // For startNewTrace, always use withIsolationScope to ensure a fresh scope
      // Otherwise, use existing client's scope or isolation scope
      const currentClient = core.getClient();
      const sentryWithScope = startNewTrace ? core.withIsolationScope : currentClient ? core.withScope : core.withIsolationScope;

      const wrappedFunction = (scope) => {
        // In certain situations, the passed context can become undefined.
        // For example, for Astro while prerendering pages at build time.
        // see: https://github.com/getsentry/sentry-javascript/issues/13217
        const context = wrapperOptions.context;

        const waitUntil = context?.waitUntil?.bind?.(context);
        const storage = context && 'originalStorage' in context ? context.originalStorage : undefined;

        if (startNewTrace) {
          const client = sdk.init({ ...wrapperOptions.options, ctx: context  });
          scope.setClient(client);
        } else {
          const currentClient = scope.getClient();
          if (!currentClient) {
            const client = sdk.init({ ...wrapperOptions.options, ctx: context  });
            scope.setClient(client);
          }
        }

        const methodName = wrapperOptions.spanName || 'unknown';

        const teardown = async () => {
          if (linkPreviousTrace && storage) {
            await traceLinks.storeSpanContext(storage, methodName);
          }
          await core.flush(2000);
        };

        if (!wrapperOptions.spanName) {
          try {
            if (callback) {
              callback(...args);
            }
            const result = Reflect.apply(target, thisArg, args);

            if (core.isThenable(result)) {
              return result.then(
                (res) => {
                  waitUntil?.(teardown());
                  return res;
                },
                (e) => {
                  core.captureException(e, {
                    mechanism: {
                      type: 'auto.faas.cloudflare.durable_object',
                      handled: false,
                    },
                  });
                  waitUntil?.(teardown());
                  throw e;
                },
              );
            } else {
              waitUntil?.(teardown());
              return result;
            }
          } catch (e) {
            core.captureException(e, {
              mechanism: {
                type: 'auto.faas.cloudflare.durable_object',
                handled: false,
              },
            });
            waitUntil?.(teardown());
            throw e;
          }
        }

        const spanName = wrapperOptions.spanName || methodName;
        const attributes = wrapperOptions.spanOp
          ? {
              [core.SEMANTIC_ATTRIBUTE_SENTRY_OP]: wrapperOptions.spanOp,
              [core.SEMANTIC_ATTRIBUTE_SENTRY_ORIGIN]: 'auto.faas.cloudflare.durable_object',
            }
          : {};

        const executeSpan = () => {
          return core.startSpan({ name: spanName, attributes }, span => {
            // When linking to previous trace, fetch the stored context and add links asynchronously
            // This avoids blocking the response while fetching from storage
            if (linkPreviousTrace && storage) {
              waitUntil?.(
                traceLinks.getStoredSpanContext(storage, methodName).then(storedContext => {
                  if (storedContext) {
                    span.addLinks(traceLinks.buildSpanLinks(storedContext));
                    // TODO: Remove this once EAP can store span links. We currently only set this attribute so that we
                    // can obtain the previous trace information from the EAP store. Long-term, EAP will handle
                    // span links and then we should remove this again. Also throwing in a TODO(v11), to remind us
                    // to check this at v11 time :)
                    const sampledFlag = storedContext.sampled ? '1' : '0';
                    span.setAttribute(
                      'sentry.previous_trace',
                      `${storedContext.traceId}-${storedContext.spanId}-${sampledFlag}`,
                    );
                  }
                }),
              );
            }

            try {
              const result = Reflect.apply(target, thisArg, args);

              if (core.isThenable(result)) {
                return result.then(
                  (res) => {
                    waitUntil?.(teardown());
                    return res;
                  },
                  (e) => {
                    core.captureException(e, {
                      mechanism: {
                        type: 'auto.faas.cloudflare.durable_object',
                        handled: false,
                      },
                    });
                    waitUntil?.(teardown());
                    throw e;
                  },
                );
              } else {
                waitUntil?.(teardown());
                return result;
              }
            } catch (e) {
              core.captureException(e, {
                mechanism: {
                  type: 'auto.faas.cloudflare.durable_object',
                  handled: false,
                },
              });
              waitUntil?.(teardown());
              throw e;
            }
          });
        };

        if (startNewTrace) {
          return core.startNewTrace(() => executeSpan());
        }

        return executeSpan();
      };

      return sentryWithScope(wrappedFunction);
    },
  });
}

exports.wrapMethodWithSentry = wrapMethodWithSentry;
//# sourceMappingURL=wrapMethodWithSentry.js.map
