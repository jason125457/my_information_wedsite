export interface LineMessage {
  accessToken: string;
  targetUserId: string;
  text: string;
  /** A UUID. LINE accepts one request per key for 24 hours. */
  retryKey?: string;
}

export async function sendLineMessage(message: LineMessage, fetchImplementation: typeof fetch = fetch) {
  const response = await fetchImplementation("https://api.line.me/v2/bot/message/push", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${message.accessToken}`,
      "Content-Type": "application/json",
      ...(message.retryKey ? { "X-Line-Retry-Key": message.retryKey } : {}),
    },
    body: JSON.stringify({
      to: message.targetUserId,
      messages: [{ type: "text", text: message.text }],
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
