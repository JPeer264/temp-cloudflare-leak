import { DurableObjectNamespace, DurableObjectStub } from '@cloudflare/workers-types';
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
export declare function instrumentDurableObjectStub(stub: DurableObjectStub, name?: string): DurableObjectStub;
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
export declare function instrumentDurableObjectNamespace<T extends DurableObjectNamespace>(namespace: T): T;
//# sourceMappingURL=instrumentDurableObjectNamespace.d.ts.map
