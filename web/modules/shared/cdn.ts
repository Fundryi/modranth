export function onCdn(url: string | null | undefined): url is string {
  try {
    const { protocol, host } = new URL(url ?? '')
    return protocol === 'https:' && host === 'cdn.modrinth.com'
  } catch {
    return false
  }
}
