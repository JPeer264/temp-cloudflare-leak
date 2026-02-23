Object.defineProperty(exports, Symbol.toStringTag, { value: 'Module' });

const api = require('@opentelemetry/api');
const core = require('@sentry/core');
const instrument = require('./instrument.js');
const sdk = require('./sdk.js');

/** Storage key for the span context that links consecutive alarms */
const SENTRY_ALARM_TRACE_LINK_KEY = '__SENTRY_ALARM_TRACE_LINK__';

/** Extended DurableObjectState with originalStorage exposed by instrumentContext */

/**
 * Stores the current alarm's span context in Durable Object storage.
 * This should be called at the end of an alarm handler to enable span linking
 * for the next alarm execution.
 *
 * Uses the original uninstrumented storage to avoid creating spans for internal operations.
 */
async function storeAlarmSpanContext(originalStorage) {
  const activeSpan = core.getActiveSpan();
  if (activeSpan) {
    const spanContext = activeSpan.spanContext();
    const storedContext = {
      traceId: spanContext.traceId,
      spanId: spanContext.spanId,
    };
    await originalStorage.put(SENTRY_ALARM_TRACE_LINK_KEY, storedContext);
  }
}

/**
 * Wraps an alarm handler to ensure each alarm invocation gets its own trace.
 * This is different from wrapMethodWithSentry because alarms are independent
 * invocations triggered by Cloudflare's scheduler, not as part of an existing request.
 *
 * If a previous alarm stored its span context, a span link will be created
 * connecting the new alarm trace to the previous alarm's trace.
 *
 * After execution, the current alarm's span context is stored so the next
 * alarm can link back to it, creating a chain of linked alarm traces.
 */
function wrapAlarmWithSentry(
  wrapperOptions,
  handler,
) {
  if (instrument.isInstrumented(handler)) {
    return handler ;
  }

  instrument.markAsInstrumented(handler);

  return new Proxy(handler, {
    apply(target, thisArg, args) {
      // Always use withIsolationScope to ensure each alarm gets a fresh scope
      return core.withIsolationScope(async isolationScope => {
        const context = wrapperOptions.context ;
        const waitUntil = context?.waitUntil?.bind?.(context);
        // Use originalStorage (uninstrumented) for internal Sentry operations to avoid creating spans
        const originalStorage = context?.originalStorage;

        // Always initialize a fresh client for each alarm
        // Cast context to ExecutionContext for init() compatibility
        const client = sdk.init({ ...wrapperOptions.options, ctx: context  });
        isolationScope.setClient(client);

        let links;
        let storedContext;

        // Read and consume the stored span context from the previous alarm
        if (originalStorage) {
          try {
            storedContext = await originalStorage.get(SENTRY_ALARM_TRACE_LINK_KEY);
          } catch {
            // Ignore errors reading stored context
          }
        }

        if (storedContext) {
          links = [
            {
              context: {
                traceId: storedContext.traceId,
                spanId: storedContext.spanId,
                traceFlags: api.TraceFlags.SAMPLED,
              },
              attributes: {
                'sentry.link.type': 'previous_trace',
              },
            },
          ];
        }

        const attributes = {
          [core.SEMANTIC_ATTRIBUTE_SENTRY_OP]: 'function',
          [core.SEMANTIC_ATTRIBUTE_SENTRY_ORIGIN]: 'auto.faas.cloudflare.durable_object',
        };

        // Use continueTrace with empty headers to start a new trace
        return core.continueTrace({ sentryTrace: '', baggage: '' }, () => {
          return core.startSpan({ name: 'alarm', attributes, links }, async span => {
            if (storedContext) {
              // TODO: Remove this once EAP can store span links. We currently only set this attribute so that we
              // can obtain the previous trace information from the EAP store. Long-term, EAP will handle
              // span links and then we should remove this again. Also throwing in a TODO(v11), to remind us
              // to check this at v11 time :)
              span.setAttribute(
                'sentry.previous_trace',
                `${storedContext.traceId}-${storedContext.spanId}-1`,
              );
            }
            try {
              const result = Reflect.apply(target, thisArg, args);

              if (core.isThenable(result)) {
                return result.then(
                  async (res) => {
                    // Store the current alarm's span context for the next alarm
                    if (originalStorage) {
                      await storeAlarmSpanContext(originalStorage);
                    }
                    waitUntil?.(core.flush(2000));
                    return res;
                  },
                  async (e) => {
                    core.captureException(e, {
                      mechanism: {
                        type: 'auto.faas.cloudflare.durable_object',
                        handled: false,
                      },
                    });
                    // Still store span context on error so chain continues
                    if (originalStorage) {
                      await storeAlarmSpanContext(originalStorage);
                    }
                    waitUntil?.(core.flush(2000));
                    throw e;
                  },
                );
              } else {
                // Store the current alarm's span context for the next alarm
                if (originalStorage) {
                  await storeAlarmSpanContext(originalStorage);
                }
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
              // Still store span context on error so chain continues
              if (originalStorage) {
                await storeAlarmSpanContext(originalStorage);
              }
              waitUntil?.(core.flush(2000));
              throw e;
            }
          });
        });
      });
    },
  }) ;
}

exports.wrapAlarmWithSentry = wrapAlarmWithSentry;
//# sourceMappingURL=durableobject-alarm.js.map
