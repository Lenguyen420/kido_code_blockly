export function omitCredentialKeys(key: string, value: unknown) {
  return /^(?:password|passwd|passphrase|credentials?|api[_-]?key|secret|token|access[_-]?token|private[_-]?key|wifi[_-]?password)$/i.test(key) ? undefined : value;
}
