const lastVersion = (date: Date) => `The last version came out in ${date.toLocaleDateString('en-US', { month: 'long', year: 'numeric' })}.`

export const strings = {
  archived: ['Archived'],
  archivedWhy: (last: Date | null) => `This project is archived and gets no more updates. ${last ? `${lastVersion(last)} ` : ''}It may still work fine.`,
  old: (years: number) => ['No update for ', `${years} years`],
  oldWhy: (last: Date) => `${lastVersion(last)} It may still work fine.`,
}
