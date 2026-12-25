import { isPublicUrl } from "@projectflare/core/domain/outbound-url";

/**
 * POSTs JSON to a URL that a user set (webhooks, notification channels); throws unless it was taken. The URL is
 * checked again (it may have been saved before URLs were checked), waiting is limited, and the answer's body is not
 * read. Redirects are not followed, so a public address cannot pass the request on to another host: 302 and 303
 * mean it was taken and the result is elsewhere (Google Apps Script answers so); others ask to send it again there.
 */
export async function postToUserUrl(url: string, body: unknown, headers: Record<string, string> = {}): Promise<void> {
  if (!isPublicUrl(url)) throw new Error("webhook URL is not allowed");
  const response = await fetch(url, {
    method: "POST",
    headers: { "content-type": "application/json", ...headers },
    body: JSON.stringify(body),
    redirect: "manual",
    signal: AbortSignal.timeout(10_000),
  });
  await response.body?.cancel();
  if (!response.ok && response.status !== 302 && response.status !== 303) {
    throw new Error(`webhook answered ${response.status}`);
  }
}
