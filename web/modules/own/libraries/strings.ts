const MOST_NAMES = 6

const mods = (count: number) => (count === 1 ? '1 mod' : `${count} mods`)
const libraries = (count: number) => (count === 1 ? '1 library' : `${count} libraries`)
const names = (all: string[]) => {
  const more = all.length - MOST_NAMES
  if (more > 0) return `${all.slice(0, MOST_NAMES).join(', ')} and ${more} more`
  return all.length > 1 ? `${all.slice(0, -1).join(', ')} and ${all.at(-1)}` : (all[0] ?? '')
}

export const strings = {
  neededBy: (count: number) => `Needed by ${mods(count)}`,
  neededByWhy(users: Array<{ name: string; on: boolean }>) {
    if (users.some((user) => user.on)) return names(users.map((user) => (user.on ? user.name : `${user.name} (off)`)))
    return `Needed by ${mods(users.length)}, which ${users.length === 1 ? 'is' : 'are'} off: ${names(users.map((user) => user.name))}`
  },
  libraries,
  leftOver: (count: number) => ` may be left over. None of your mods needs ${count === 1 ? 'it' : 'them'}.`,
  show: (count: number) => (count === 1 ? 'Show it' : 'Show them'),
  close: 'Close',
  title: 'Libraries that may be left over',
  intro: 'No mod in this instance says that it needs these. Keep what you added on purpose.',
  unclear: (files: string[]) =>
    files.length === 1 ? `Modrinth does not know what ${files[0]} needs. It may need a library from this list.` : `Modrinth does not know what these need: ${names(files)}. They may need a library from this list.`,
  off: 'Off',
  turnOffFirst: 'Turn them off and start the game once. If all is well, delete them.',
  allOff: 'These are off. Start the game once. If all is well, delete them.',
  turnOff: 'Turn off',
  delete: 'Delete',
  cancel: 'Cancel',
  ask: (count: number, dependents: string[]) => `Delete ${libraries(count)} from this instance?${dependents.length ? ` Still needed by ${names(dependents)}.` : ''}`,
  size: (bytes: number) => (bytes < 1e6 ? `${Math.max(1, Math.round(bytes / 1e3))} KB` : `${(bytes / 1e6).toFixed(1)} MB`),
}
