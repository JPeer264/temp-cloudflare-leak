Object.defineProperty(exports, Symbol.toStringTag, { value: 'Module' });

const core = require('@sentry/core');
const traceLinks = require('../utils/traceLinks.js');

const STORAGE_METHODS_TO_INSTRUMENT = ['get', 'put', 'delete', 'list', 'setAlarm', 'getAlarm', 'deleteAlarm'] ;

/**
 * Instruments DurableObjectStorage methods with Sentry spans.
 *
 * Wraps the following async methods:
 * - get, put, delete, list (KV API)
 * - setAlarm, getAlarm, deleteAlarm (Alarm API)
 *
 * When setAlarm is called, it also stores the current span context so that when
 * the alarm fires later, it can link back to the trace that called setAlarm.
 *
 * @param storage - The DurableObjectStorage instance to instrument
 * @param waitUntil - Optional waitUntil function to defer span context storage
 * @returns An instrumented DurableObjectStorage instance
 */
function instrumentDurableObjectStorage(
  storage,
  waitUntil,
) {
  return new Proxy(storage, {
    get(target, prop, receiver) {
      const original = Reflect.get(target, prop, receiver);

      if (typeof original !== 'function') {
        return original;
      }

      const methodName = prop ;
      if (!STORAGE_METHODS_TO_INSTRUMENT.includes(methodName )) {
        return (original ).bind(target);
      }

      return function ( ...args) {
        return core.startSpan(
          {
            // Use underscore naming to match Cloudflare's native instrumentation (e.g., "durable_object_storage_get")
            name: `durable_object_storage_${methodName}`,
            op: 'db',
            attributes: {
              [core.SEMANTIC_ATTRIBUTE_SENTRY_ORIGIN]: 'auto.db.cloudflare.durable_object',
              'db.system.name': 'cloudflare.durable_object.storage',
              'db.operation.name': methodName,
            },
          },
          () => {
            const teardown = async () => {
              // When setAlarm is called, store the current span context so that when the alarm
              // fires later, it can link back to the trace that called setAlarm.
              // We use the original (uninstrumented) storage (target) to avoid creating a span
              // for this internal operation. The storage is deferred via waitUntil to not block.
              if (methodName === 'setAlarm') {
                await traceLinks.storeSpanContext(target, 'alarm');
              }
            };

            const result = (original ).apply(target, args);

            if (!core.isThenable(result)) {
              waitUntil?.(teardown());

              return result;
            }

            return result.then(
              res => {
                waitUntil?.(teardown());
                return res;
              },
              e => {
                throw e;
              },
            );
          },
        );
      };
    },
  });
}

exports.instrumentDurableObjectStorage = instrumentDurableObjectStorage;
//# sourceMappingURL=instrumentDurableObjectStorage.js.map
