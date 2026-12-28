/**
 * Removes credentials from text the CLI prints: every error message passes through here before it reaches stdout or
 * stderr, so a token that ends up in an argument, a URL or an exception from a library is never shown or logged.
 */
const patterns: readonly (readonly [RegExp, string])[] = [
  // ProjectFlare API tokens.
  [/\bpft_[A-Za-z0-9_-]+/g, "pft_[redacted]"],
  // Authorization header values.
  [/\b(Bearer|Basic)\s+[^\s"',;]+/gi, "$1 [redacted]"],
  // user:password@ in URLs.
  [/(\/\/)[^/\s:@]+:[^/\s@]+@/g, "$1[redacted]@"],
  // token=..., access_token=..., PASSWORD: ... in query strings, options, JSON and environment assignments.
  [
    /\b([\w-]*(?:token|secret|password|passwd|api[_-]?key|access[_-]?key))(["']?\s*[=:]\s*["']?)[^\s"'&,;]+/gi,
    "$1$2[redacted]",
  ],
];

export function redact(text: string): string {
  return patterns.reduce((result, [pattern, replacement]) => result.replace(pattern, replacement), text);
}
