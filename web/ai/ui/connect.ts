export interface Way {
  name: string
  how: 'howTerminal' | 'howCursor' | 'howVscode' | 'howClaudeDesktop' | 'howLmStudio'
  text: string
}

const isWindowsPath = (program: string) => /^[A-Za-z]:[\\/]|^\\\\/.test(program)

export function quoted(program: string): string {
  if (isWindowsPath(program)) return /^[\w.:\\/-]+$/.test(program) ? program : `"${program}"`
  return /^[\w./-]+$/.test(program) ? program : `'${program.replace(/'/g, `'\\''`)}'`
}

const lines = (root: string, program: string, more: Record<string, string> = {}) =>
  JSON.stringify({ [root]: { modranth: { ...more, command: program, args: ['mcp'] } } }, null, 2).replace(/\[\s+"mcp"\s+\]/, '["mcp"]')

export function ways(program: string): Way[] {
  const run = `${quoted(program)} mcp`
  return [
    { name: 'Claude Code', how: 'howTerminal', text: `claude mcp add --scope user modranth -- ${run}` },
    { name: 'Codex', how: 'howTerminal', text: `codex mcp add modranth -- ${run}` },
    { name: 'Cursor', how: 'howCursor', text: lines('mcpServers', program) },
    { name: 'VS Code', how: 'howVscode', text: lines('servers', program, { type: 'stdio' }) },
    { name: 'Claude Desktop', how: 'howClaudeDesktop', text: lines('mcpServers', program) },
    { name: 'OpenCode', how: 'howTerminal', text: `opencode mcp add modranth --global -- ${run}` },
    { name: 'LM Studio', how: 'howLmStudio', text: lines('mcpServers', program) },
  ]
}
