import type { DependencyType } from './data.ts'

export const typeLabels: Record<DependencyType, string> = {
  required: 'Required',
  optional: 'Optional',
  incompatible: 'Incompatible',
  embedded: 'Embedded',
}

export const strings = {
  title: 'Dependencies',
  explore: 'Show graph',
  showAll: (count: number) => `Show all ${count}`,
  showLess: 'Show less',
  unknownProject: 'Unknown project',
  dialogTitle: 'Dependency graph',
  close: 'Close',
  loading: 'Loading dependencies',
  failed: 'The dependency graph could not be loaded.',
  retry: 'Try again',
  graphLabel: 'Dependency graph. The list next to it holds the same projects.',
  listLabel: 'Projects in the graph',
  count: (count: number) => (count === 1 ? '1 dependency' : `${count} dependencies`),
  shownOf: (shown: number, count: number) => `${shown} of ${count} dependencies`,
  filterLabel: 'Dependency types shown',
  lines: (count: number, type: string) => (count === 0 ? `No ${type.toLowerCase()} dependencies in this graph` : count === 1 ? `1 ${type.toLowerCase()} line` : `${count} ${type.toLowerCase()} lines`),
  only: 'Only',
  all: 'All',
  showOnly: (type: string) => `Show only ${type.toLowerCase()}`,
  showEvery: 'Show all types',
  cut: (nodes: number, depth: number) => `Not the whole tree: the graph stops at ${nodes} dependencies or ${depth} levels.`,
  thisProject: 'This project',
  typeAndLevel: (type: string, level: number) => (level <= 1 ? type : `${type}, ${level} levels deep`),
  open: 'Open project',
  openNamed: (name: string) => `Open project ${name}`,
  zoomIn: 'Zoom in',
  zoomOut: 'Zoom out',
  fit: 'Fit to view',
}
