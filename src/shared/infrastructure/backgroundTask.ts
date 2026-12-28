import { after } from "next/server";

/**
 * Let work that has already started outlive the response, so the user does not wait for a slow third party. Serverless
 * hosts may freeze the process once the response is sent, and after() asks them to wait for the task. Best effort: a
 * failure is logged and never reaches the caller.
 */
export function finishInBackground(task: Promise<unknown>): void {
  const settled = task.catch((error) => console.warn("Background task failed:", error));
  try {
    after(() => settled);
  } catch {
    // Outside a request, such as in tests, the process stays alive by itself.
  }
}
