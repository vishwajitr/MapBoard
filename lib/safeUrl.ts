/**
 * Defence in depth for links that came from shops: only http(s) URLs are
 * rendered. Anything else (javascript:, data:, relative paths) becomes null.
 */
export function safeUrl(value: string | null | undefined): string | null {
  if (!value) return null;
  try {
    const u = new URL(value);
    return u.protocol === 'https:' || u.protocol === 'http:' ? u.href : null;
  } catch {
    return null;
  }
}
