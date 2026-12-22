// Files that a shell command wrote. Claude often writes files with `cat > a.ts <<EOF`, `sed -i` or a small script and
// not with Write or Edit. Reading shell grammar would miss half of them, so: take every word of the command that looks like
// a file, and compare each one before and after the command. That sees a deleted and a moved file too.

import type { EngineInterface as $ } from 'claude-code'

const MAX_PATHS = 200 // two stats each
const FILE_WORD = /(?:[\w@%+.~-]|\\ |[\\/])*[\w@+~-]\.[a-zA-Z][a-zA-Z0-9]{0,9}(?![\w/])|(?:[\w@%+.~-]|[\\/])*(?:\b(?:Dockerfile|Makefile|Gemfile|Procfile)\b|(?<=^|[\s/\"'>])\.env\b)/g

const join = (base: string, path: string) => (/^([\\/]|[a-zA-Z]:[\\/])/.test(path) ? path : `${base.replace(/[\\/]+$/, '')}/${path.replace(/^(\.[\\/])+/, '')}`)

/** Where the command may have written: each file word against the session's folder and each folder it `cd`s to. */
export function shellPaths(command: string, cwd: string, home: string): string[] {
  const vars: Record<string, string> = { HOME: home, PWD: cwd }
  const fill = (text: string) => text.replace(/\$(?:\{(\w+)\}|(\w+))/g, (all, a, b) => vars[a ?? b] ?? all).replace(/(^|[\s"'=>(])~(?=\/)/g, `$1${home}`)
  for (const [, name, quoted, bare] of command.matchAll(/(?:^|[\s;&(])([A-Za-z_]\w*)=(?:["']([^"'\n]*)["']|([^\s;&|()"']+))/g)) vars[name!] = fill(quoted ?? bare ?? '')
  const text = fill(command)
  const folders = [cwd]
  for (const [, quoted, bare] of text.matchAll(/(?:^|[\s;&(])cd\s+(?:["']([^"'\n]+)["']|([^\s;&|()"']+))/g)) folders.push(join(folders.at(-1)!, quoted ?? bare ?? ''))
  // Quoted words may hold spaces, bare ones may not. The command line itself first: a long heredoc must not use up the limit.
  const wordsOf = (part: string) => [...(part.match(FILE_WORD) ?? []), ...[...part.matchAll(/["']([^"'\n]* [^"'\n]*\.[a-zA-Z][a-zA-Z0-9]{0,9})["']/g)].map(m => m[1]!)]
  const line = text.replace(/(<<-?\s*["']?(\w+)["']?[^\n]*\n)[\s\S]*?\n\s*\2(?=\s|$)/g, '$1')
  const words = [...new Set([...wordsOf(line), ...wordsOf(text)])]
  return [...new Set(words.flatMap(word => [...new Set(folders)].map(folder => join(folder, word))))]
}

type Seen = Map<string, string>

async function look($: $, paths: readonly string[]): Promise<Seen> {
  return new Map(
    await Promise.all(
      paths.map(path => $.fs.stat(path).then(s => [path, s.kind === 'file' ? `${s.mtimeMs} ${s.size}` : ''] as const, () => [path, ''] as const)),
    ),
  )
}

/** The wanted files a command names, as they are now. */
export async function filesBefore($: $, command: string, isWanted: (path: string, cwd: string) => boolean): Promise<Seen> {
  const [cwd, home] = await Promise.all([$.session.cwd(), $.env.get('HOME')])
  return look($, shellPaths(command, cwd, home ?? '').filter(path => isWanted(path, cwd)).slice(0, MAX_PATHS))
}

/** The files of `before` that the command wrote, moved or deleted. */
export async function filesChanged($: $, before: Seen): Promise<{ path: string; isGone: boolean }[]> {
  const after = await look($, [...before.keys()])
  return [...before].flatMap(([path, was]) => (after.get(path) === was ? [] : [{ path, isGone: !after.get(path) }]))
}
