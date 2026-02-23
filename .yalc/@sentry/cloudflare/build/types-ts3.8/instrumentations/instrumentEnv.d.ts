/**
 * Instruments all Durable Object namespace bindings in the env object.
 *
 * This function iterates over all properties in the env object and wraps
 * any Durable Object namespaces with instrumentation for trace propagation.
 *
 * @param env - The environment object containing bindings
 * @returns A new env object with instrumented DO namespaces
 */
export declare function instrumentEnv<Env extends Record<string, unknown>>(env: Env): Env;
//# sourceMappingURL=instrumentEnv.d.ts.map
