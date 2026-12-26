export const strings = {
  on: 'Turn on',
  off: 'Turn off',
  remove: 'Remove',
  sure: 'Really remove?',
  needed: (count: number) => (count === 1 ? '1 mod needs it' : `${count} mods need it`),
  removed: 'Removed',
  failed: 'That did not work',
  named: (label: string, name: string) => `${label} ${name}`,
  sureNamed: (name: string, needed: string) => `Really remove ${name}?${needed ? ` ${needed}` : ''}`,
}
