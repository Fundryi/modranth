export function decodeBinary(raw: string): { text: string; guessed: boolean } {
  if (!/[\x80-\xff]/.test(raw)) return { text: raw, guessed: false }
  const bytes = Uint8Array.from(raw, (letter) => letter.charCodeAt(0))
  try {
    return { text: new TextDecoder('utf-8', { fatal: true }).decode(bytes), guessed: false }
  } catch {
    return { text: new TextDecoder('windows-1252').decode(bytes), guessed: true }
  }
}
