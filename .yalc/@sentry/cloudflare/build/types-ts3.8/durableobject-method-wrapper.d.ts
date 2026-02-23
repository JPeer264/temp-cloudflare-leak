import { CloudflareOptions } from './client';
export type MethodWrapperOptions = {
    spanName?: string;
    spanOp?: string;
    options: CloudflareOptions;
    context: ExecutionContext | DurableObjectState;
    /**
     * If true, starts a fresh trace instead of inheriting from a parent trace.
     * Useful for scheduled/independent invocations like alarms.
     * @default false
     */
    startNewTrace?: boolean;
    /**
     * If true, stores the current span context and links to the previous invocation's span.
     * Requires `startNewTrace` to be true. Uses Durable Object storage to persist the link.
     * @default false
     */
    linkPreviousTrace?: boolean;
};
export type UncheckedMethod = (...args: any[]) => any;
type OriginalMethod = UncheckedMethod;
/**
 * Wraps a method with Sentry error tracking and optional tracing.
 *
 * Supports starting new traces and linking to previous invocations via Durable Object storage.
 */
export declare function wrapMethodWithSentry<T extends OriginalMethod>(wrapperOptions: MethodWrapperOptions, handler: T, callback?: (...args: Parameters<T>) => void, noMark?: true): T;
export {};
//# sourceMappingURL=durableobject-method-wrapper.d.ts.map
