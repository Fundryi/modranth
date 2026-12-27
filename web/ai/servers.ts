const ADDRESS = '{SERVER_ADDRESS}'
const JOINED = /\bConnecting to ([^\s,{]{1,255}), \d+/g
const OWN = 'localhost'

function hostOf(address: string): string {
  const host = address.trim().replace(/^(\[.*\]|[^:]+):\d+$/, '$1').replace(/\.$/, '')
  return host.toLowerCase() === OWN ? '' : host
}
const escaped = (host: string) => host.replace(/[\\^$.*+?()[\]{}|]/g, '\\$&')

export function withoutServer(text: string, address: string): string {
  const host = hostOf(address)
  if (!host) return text
  const literal = escaped(host)
  return text.replace(new RegExp(`(?<![\\w-])${literal}(?::\\d+)?(?![\\w-])`, 'gi'), ADDRESS)
}

const IN_NAME = /(?<!\d|\d\.)\d{1,3}(?:\.\d{1,3}){3}(?!\d|\.\d)/g

export const nameWithoutServers = (name: string, addresses: string[]): string =>
  addresses.map(hostOf).filter(Boolean).reduce((now, host) => now.replace(new RegExp(escaped(host).replaceAll('\\.', '[._-]'), 'gi'), ADDRESS), name).replace(IN_NAME, ADDRESS)

export const withoutJoined = (text: string, whole: string): string => [...new Set([...whole.matchAll(JOINED)].map(([, host = '']) => host))].reduce(withoutServer, text)
