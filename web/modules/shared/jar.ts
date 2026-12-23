export function primaryJar<F extends { filename: string; primary: boolean }>(files: F[]): F | null {
  const file = files.find((f) => f.primary) ?? files[0]
  return file?.filename.toLowerCase().endsWith('.jar') ? file : null
}

export function modsrcUrl(projectId: string, ...fileIds: string[]): string {
  return `https://modsrc.dev/1/${[projectId, ...fileIds].map(encodeURIComponent).join('/')}`
}
