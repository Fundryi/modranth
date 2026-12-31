export function onCdn(url: string | null | undefined): url is string {
  try {
    const { protocol, host } = new URL(url ?? '')
    return protocol === 'https:' && host === 'cdn.modrinth.com'
  } catch {
    return false
  }
}

export function iconUrl(path?: string | null): string | null {
  if (!path || /^(https?|data|blob|asset):/.test(path)) return path || null
  return (window as Window & { __TAURI_INTERNALS__?: { convertFileSrc?(path: string, protocol: string): string } }).__TAURI_INTERNALS__?.convertFileSrc?.(path, 'asset') ?? null
}
