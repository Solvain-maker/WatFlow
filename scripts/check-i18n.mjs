import { readdir, readFile } from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const file = await readFile(new URL('../src/i18n.tsx', import.meta.url), 'utf8')
const entries = [...file.matchAll(/^  '([^']+)': '([^']*)',$|^french\['([^']+)'] = '([^']*)'$/gm)]
const seen = new Set()
const duplicates = []
for (const entry of entries) {
  const key = entry[1] ?? entry[3]
  if (seen.has(key)) duplicates.push(key)
  seen.add(key)
}

if (duplicates.length) {
  console.error(`Found duplicate French translation keys: ${duplicates.length}`)
  duplicates.forEach(key => console.error(`- ${key}`))
  process.exit(1)
}

if (!entries.length) {
  console.error('No French translation entries found.')
  process.exit(1)
}

const translations = new Map(entries.map(entry => [entry[1] ?? entry[3], entry[2] ?? entry[4]]))
const sourceRoot = fileURLToPath(new URL('../src/', import.meta.url))
const sourceFiles = []
async function collectFiles(directory) {
  for (const entry of await readdir(directory, { withFileTypes: true })) {
    const fullPath = path.join(directory, entry.name)
    if (entry.isDirectory()) await collectFiles(fullPath)
    else if (/\.(tsx|ts)$/.test(entry.name) && !['i18n.tsx', 'Localized.tsx'].includes(entry.name)) sourceFiles.push(fullPath)
  }
}
await collectFiles(sourceRoot)

const missing = new Map()
const missingJsx = new Map()
const localizedAttributes = new Set(['title', 'subtitle', 'placeholder', 'aria-label', 'alt', 'label'])
const visibleTextSegments = value => {
  const segments = []
  let result = ''
  let depth = 0
  let quote = ''
  let escaped = false
  for (const char of value) {
    if (depth > 0) {
      if (quote) {
        if (escaped) escaped = false
        else if (char === '\\') escaped = true
        else if (char === quote) quote = ''
      } else if (char === "'" || char === '"' || char === '`') quote = char
      else if (char === '{') depth += 1
      else if (char === '}') depth -= 1
      continue
    }
    if (char === '{') { segments.push(result); result = ''; depth = 1 }
    else result += char
  }
  segments.push(result)
  return segments
}
for (const sourcePath of sourceFiles) {
  const sourceText = await readFile(sourcePath, 'utf8')
  const calls = /\btranslateText\s*\(/g
  for (const call of sourceText.matchAll(calls)) {
    let index = call.index + call[0].length
    let depth = 1
    let quote = ''
    let escaped = false
    const argumentStart = index
    for (; index < sourceText.length && depth > 0; index += 1) {
      const char = sourceText[index]
      if (quote) {
        if (escaped) escaped = false
        else if (char === '\\') escaped = true
        else if (char === quote) quote = ''
        continue
      }
      if (char === "'" || char === '"' || char === '`') quote = char
      else if (char === '(') depth += 1
      else if (char === ')') depth -= 1
      else if (char === ',' && depth === 1) break
    }
    const firstArgument = sourceText.slice(argumentStart, index)
    const line = sourceText.slice(0, call.index).split('\n').length
    const literals = /'((?:\\.|[^'\\])*)'|"((?:\\.|[^"\\])*)"|`([^`$]*)`/g
    for (const literal of firstArgument.matchAll(literals)) {
      const value = (literal[1] ?? literal[2] ?? literal[3]).replaceAll("\\'", "'").replaceAll('\\"', '"')
      if (/\p{Script=Arabic}/u.test(value) && !translations.has(value)) {
        missing.set(value, `${path.relative(sourceRoot, sourcePath)}:${line}`)
      }
    }
  }

  if (!sourcePath.endsWith('.tsx')) continue
  const checkText = (value, position) => {
    if (/\b(?:const|return|function|useState|set[A-Z]\w*|map|join)\b|=>|===|\bas const\b/.test(value)) return
    for (const segment of visibleTextSegments(value)) {
      const normalized = segment.replace(/\s+/g, ' ').trim()
      if (/\b(?:const|return|function|useState|set[A-Z]\w*|map|join)\b|=>|===|\bas const\b|[?;]/.test(normalized)) continue
      if (normalized && /\p{Script=Arabic}/u.test(normalized) && !translations.has(normalized)) {
        const line = sourceText.slice(0, position).split('\n').length
        missingJsx.set(normalized, `${path.relative(sourceRoot, sourcePath)}:${line}`)
      }
    }
  }
  const jsxText = />([^<>]*\p{Script=Arabic}[^<>]*)</gsu
  for (const match of sourceText.matchAll(jsxText)) checkText(match[1], match.index + 1)
  const translatedAttrs = /\b(title|subtitle|placeholder|aria-label|alt|label)\s*=\s*(['"])(.*?)\2/gsu
  for (const match of sourceText.matchAll(translatedAttrs)) {
    if (localizedAttributes.has(match[1])) checkText(match[3], match.index + match[0].indexOf(match[3]))
  }
}

if (missing.size) {
  console.error(`Found ${missing.size} Arabic translateText fallback(s) without French entries:`)
  for (const [key, location] of missing) console.error(`- ${location}: ${key}`)
  process.exit(1)
}

if (missingJsx.size) {
  console.error(`Found ${missingJsx.size} static JSX/translated-attribute text(s) without French entries:`)
  for (const [key, location] of [...missingJsx].slice(0, 50)) console.error(`- ${location}: ${key}`)
  process.exit(1)
}
console.log(`French translation check passed: ${entries.length} keyed entries, 0 duplicates, and all literal fallback, static JSX, and localized attribute strings are translated.`)
