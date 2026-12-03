import { z } from "zod";
import { messageKey } from "@/shared/application/errors";
import { hasValidPushKeys, isAllowedPushEndpoint, MAX_ENDPOINT_LENGTH } from "../domain/pushEndpoint";

const INVALID_SUBSCRIPTION = messageKey("notifications.invalidSubscription");

/**
 * A push subscription from the browser. The endpoint is a URL the server will later send requests to, so it must be an
 * https address on a known push service, and the keys must have the sizes the Web Push protocol defines.
 */
export const registerSubscriptionSchema = z
  .object(
    {
      endpoint: z
        .string({ error: INVALID_SUBSCRIPTION })
        .max(MAX_ENDPOINT_LENGTH, INVALID_SUBSCRIPTION)
        .refine(isAllowedPushEndpoint, INVALID_SUBSCRIPTION),
      keys: z.object(
        {
          p256dh: z.string({ error: INVALID_SUBSCRIPTION }).min(1, INVALID_SUBSCRIPTION),
          auth: z.string({ error: INVALID_SUBSCRIPTION }).min(1, INVALID_SUBSCRIPTION),
        },
        { error: INVALID_SUBSCRIPTION },
      ),
    },
    { error: INVALID_SUBSCRIPTION },
  )
  .refine((value) => hasValidPushKeys(value.keys), INVALID_SUBSCRIPTION);

/**
 * Skip requests with no endpoint or an empty body, matching previous behavior.
 * `all: true` removes every device of the signed-in user.
 */
export const unregisterSubscriptionSchema = z
  .object({ endpoint: z.string().optional().catch(undefined), all: z.boolean().optional().catch(undefined) })
  .nullish()
  .catch(undefined)
  .transform((v) => ({ endpoint: v?.endpoint || undefined, all: v?.all === true }));

/** Use the defaults when the title or body is empty or is not a string. */
export const testPushSchema = z
  .object({
    title: z.string().optional().catch(undefined),
    message: z.string().optional().catch(undefined),
  })
  .nullish()
  .catch(undefined)
  .transform((v) => ({ title: v?.title || undefined, message: v?.message || undefined }));

export interface RegisterSubscriptionInput {
  endpoint: string;
  keys: { p256dh: string; auth: string };
}

export interface UnregisterSubscriptionInput {
  endpoint?: string;
  /** Remove every device of the signed-in user. */
  all?: boolean;
}

export interface TestPushInput {
  title?: string;
  message?: string;
}
