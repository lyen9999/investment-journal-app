export function selectQuoteSources(
  sources: Record<string, string>,
  keys: Iterable<string>,
): Record<string, string> {
  const selectedKeys = new Set(keys)
  return Object.fromEntries(
    Object.entries(sources).filter(([key]) => selectedKeys.has(key)),
  )
}
