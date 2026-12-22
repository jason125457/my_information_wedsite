/** A Flex Message: LINE draws `contents`; `altText` is what the notification shows. */
export interface FlexMessage {
  type: "flex";
  altText: string;
  contents: object;
}

export interface LinePush {
  accessToken: string;
  targetUserId: string;
  message: FlexMessage;
  /** A UUID. LINE accepts one request per key for 24 hours. */
  retryKey?: string;
}

const RETRY_DELAYS_MS = [5_000, 30_000];
const TIMEOUT_MS = 20_000;

/**
 * Sends the message, trying again after a network failure or a LINE server
 * error. Every try carries the same retry key, so LINE delivers it only once;
 * 409 means an earlier try with this key did arrive.
 */
export async function sendLineMessage(
  push: LinePush,
  fetchImplementation: typeof fetch = fetch,
  retryDelaysMs: number[] = RETRY_DELAYS_MS,
) {
  const retryKey = push.retryKey ?? crypto.randomUUID();
  for (let attempt = 0; ; attempt += 1) {
    let failure: string;
    let retryable = true;
    try {
      const response = await fetchImplementation("https://api.line.me/v2/bot/message/push", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${push.accessToken}`,
          "Content-Type": "application/json",
          "X-Line-Retry-Key": retryKey,
        },
        body: JSON.stringify({ to: push.targetUserId, messages: [push.message] }),
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
      if (response.ok || response.status === 409) return;
      failure = `LINE push failed with HTTP ${response.status}.`;
      retryable = response.status >= 500;
    } catch {
      failure = "LINE push failed: could not reach LINE.";
    }
    if (!retryable || attempt >= retryDelaysMs.length) throw new Error(failure);
    await new Promise((resolve) => setTimeout(resolve, retryDelaysMs[attempt]));
  }
}

/** The LINE settings, or null when any of them is missing (LINE is optional). */
export function getLineConfiguration() {
  const accessToken = process.env.LINE_CHANNEL_ACCESS_TOKEN;
  const targetUserId = process.env.LINE_TARGET_USER_ID;
  const appUrl = process.env.APP_URL;
  return accessToken && targetUserId && appUrl ? { accessToken, targetUserId, appUrl } : null;
}
