const ADDRESS = '{SERVER_ADDRESS}'
const JOINED = /\bConnecting to ([^\s,{]{1,255}), \d+/g
const OWN = 'localhost'

export function withoutServer(text: string, address: string): string {
  const host = address.replace(/^(\[.*\]|[^:]+):\d+$/, '$1').replace(/\.$/, '')
  if (!host || host.toLowerCase() === OWN) return text
  const literal = host.replace(/[\\^$.*+?()[\]{}|]/g, '\\$&')
  return text.replace(new RegExp(`(?<![\\w-])${literal}(?::\\d+)?(?![\\w-])`, 'gi'), ADDRESS)
}

export const withoutJoined = (text: string, whole: string): string => [...new Set([...whole.matchAll(JOINED)].map(([, host = '']) => host))].reduce(withoutServer, text)
