const SECRET_PATTERNS: RegExp[] = [
  /\bsk-[A-Za-z0-9_-]{16,}/,
  /\bgh[pousr]_[A-Za-z0-9]{20,}/,
  /\bxox[abprs]-[A-Za-z0-9-]{10,}/,
  /\bAKIA[0-9A-Z]{16}\b/,
  /\beyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}/,
  /-----BEGIN [A-Z ]*PRIVATE KEY-----/,
  /\b(password|passwd|pwd|secret|token|api[_-]?key|access[_-]?key)\s*[=:]\s*\S{4,}/i,
  /\b[0-9a-f]{32,}\b/i,
  /\b[A-Z][A-Z0-9_]{2,}=\S{4,}/,
];

const BASE64_RUN = /[A-Za-z0-9+/_-]{32,}={0,2}/g;

export function looksSecret(text: string): boolean {
  if (SECRET_PATTERNS.some((p) => p.test(text))) return true;
  return (text.match(BASE64_RUN) ?? []).some((run) => /\d/.test(run) && /[A-Za-z]/.test(run));
}
