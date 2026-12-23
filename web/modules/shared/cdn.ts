export function onCdn(url: string | null | undefined): url is string {
  try {
    return new URL(url ?? '').origin === 'https://cdn.modrinth.com'
  } catch {
    return false
  }
}
