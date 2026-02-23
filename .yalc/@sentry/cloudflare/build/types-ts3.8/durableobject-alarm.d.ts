import { DurableObjectState } from '@cloudflare/workers-types';
import { CloudflareOptions } from './client';
type AlarmWrapperOptions = {
    options: CloudflareOptions;
    context: ExecutionContext | DurableObjectState;
};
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
export declare function wrapAlarmWithSentry(wrapperOptions: AlarmWrapperOptions, handler: () => void | Promise<void>): () => Promise<void>;
export {};
//# sourceMappingURL=durableobject-alarm.d.ts.map
