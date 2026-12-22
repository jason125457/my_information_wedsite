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

export async function sendLineMessage(push: LinePush, fetchImplementation: typeof fetch = fetch) {
  const response = await fetchImplementation("https://api.line.me/v2/bot/message/push", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${push.accessToken}`,
      "Content-Type": "application/json",
      ...(push.retryKey ? { "X-Line-Retry-Key": push.retryKey } : {}),
    },
    body: JSON.stringify({
      to: push.targetUserId,
      messages: [push.message],
    }),
  });

  if (!response.ok) {
    throw new Error(`LINE push failed with HTTP ${response.status}.`);
  }
}

/** The LINE settings, or null when any of them is missing (LINE is optional). */
export function getLineConfiguration() {
  const accessToken = process.env.LINE_CHANNEL_ACCESS_TOKEN;
  const targetUserId = process.env.LINE_TARGET_USER_ID;
  const appUrl = process.env.APP_URL;
  return accessToken && targetUserId && appUrl ? { accessToken, targetUserId, appUrl } : null;
}
