Object.defineProperty(exports, Symbol.toStringTag, { value: 'Module' });

const instrumentDurableObjectNamespace = require('./instrumentDurableObjectNamespace.js');

/**
 * Detects if an object is a Durable Object Namespace binding.
 *
 * We detect DO namespaces by checking for the presence of characteristic methods.
 * This is a heuristic approach since Cloudflare doesn't expose a reliable way to check binding types at runtime.
 */
function isDurableObjectNamespace(value) {
  if (!value || typeof value !== 'object') {
    return false;
  }

  const obj = value ;

  // DurableObjectNamespace has these characteristic methods
  return (
    typeof obj.get === 'function' &&
    typeof obj.idFromName === 'function' &&
    typeof obj.idFromString === 'function' &&
    typeof obj.newUniqueId === 'function'
  );
}

/**
 * Instruments all Durable Object namespace bindings in the env object.
 *
 * This function iterates over all properties in the env object and wraps
 * any Durable Object namespaces with instrumentation for trace propagation.
 *
 * @param env - The environment object containing bindings
 * @returns A new env object with instrumented DO namespaces
 */
function instrumentEnv(env) {
  const instrumentedEnv = { ...env };

  for (const key of Object.keys(env)) {
    const binding = env[key];

    if (isDurableObjectNamespace(binding)) {
      (instrumentedEnv )[key] = instrumentDurableObjectNamespace.instrumentDurableObjectNamespace(binding);
    }
  }

  return instrumentedEnv;
}

exports.instrumentEnv = instrumentEnv;
//# sourceMappingURL=instrumentEnv.js.map
