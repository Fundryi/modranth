import assert from 'node:assert/strict'
import test from 'node:test'
import type { Version } from '../../modules/shared/content.ts'
import { markdown, type Piece } from '../../modules/own/changelogs/markdown.ts'
import { skipped } from '../../modules/own/changelogs/skipped.ts'

const date = (day: number) => `2026-12-${String(day).padStart(2, '0')}T10:00:00Z`
const version = (id: string, version_number: string, day: number, game_versions = ['26.4.1']): Version => ({ id, version_number, project_id: 'p', name: '', version_type: 'release', date_published: date(day), game_versions, loaders: ['fabric'] })
const ids = (versions: Version[], since: number, number: string, preferred?: string) => skipped(versions, date(since), number, preferred).map(({ id }) => id).join(' ')

test('only what lies between the installed and the chosen version counts, newest first', () => {
  const all = [version('b', '1.1', 2), version('e', '1.4', 5), version('a', '1.0', 1), version('d', '1.3', 4), version('c', '1.2', 3)]
  assert.equal(ids(all, 1, '1.4'), 'd c b')
  assert.equal(ids(all, 1, '1.3'), 'c b')
  assert.equal(ids(all, 4, '1.4'), '')
  assert.equal(ids(all, 5, '1.2'), '')
  assert.equal(ids(all, 1, '9.9'), '')
})

test('the same change for several Minecraft versions is there once', () => {
  const both = ['26.4', '26.4.1']
  const all = [version('d', '26.4.1-fabric-2.9.1', 9, both), version('c', 'mc26.4-2.9.1+fabric', 8, both), version('b', '26.4.1-fabric-2.9', 7, both), version('a', '26.4-fabric-2.9', 6, both), version('beta', '2.9-beta.1', 5)]
  assert.equal(ids(all, 1, '26.4.1-fabric-2.9.1'), 'b beta')
})

test('of two versions with one name the recommended one is the chosen one', () => {
  const all = [version('late', '1.2.0', 9), version('mid', '1.1.0', 7), version('early', '1.2.0', 5), version('old', '1.0.0', 3)]
  assert.equal(ids(all, 1, '1.2.0', 'early'), 'old')
  assert.equal(ids(all, 1, '1.2.0'), 'mid old')
})

const html = (pieces: Piece[]): string => pieces.map((piece) => (typeof piece === 'string' ? piece : `<${piece.tag}${piece.href ? ` ${piece.href}` : ''}>${html(piece.inside)}</${piece.tag}>`)).join('')
const read = (text: string) => html(markdown(text))

test('headings, lists, bold, code and links are read', () => {
  assert.equal(read('## Fixed ##\nA **bold *and* slanted** `a*b*` line\nand more'), '<h5>Fixed</h5><p>A <strong>bold <em>and</em> slanted</strong> <code>a*b*</code> line and more</p>')
  assert.equal(read('- one\n  still one\n  - inner\n- two\n\n1. first\n2. second'), '<ul><li>one still one<ul><li>inner</li></ul></li><li>two</li></ul><ol><li>first</li><li>second</li></ol>')
  assert.equal(read('```java\nif (a) {\n  <b>\n```\nafter'), '<pre><code>if (a) {\n  <b></code></pre><p>after</p>')
  assert.equal(read('[the log](https://example.com/a_(b)) and https://example.com/c.'), '<p><a https://example.com/a_(b)>the log</a> and <a https://example.com/c>https://example.com/c</a>.</p>')
  assert.equal(read('keep some_file_name and 2 * 3 * 4'), '<p>keep some_file_name and 2 * 3 * 4</p>')
  assert.equal(read('> quoted\n> more\n\n---'), '<blockquote><p>quoted more</p></blockquote><hr></hr>')
})

test('hostile text stays text, loads nothing and does not hang', () => {
  assert.equal(read('<img src=x onerror=alert(1)>![p](https://example.com/p.png)'), '')
  assert.equal(read('<script>alert(1)</script>'), '<p>alert(1)</p>')
  assert.equal(read('[a](javascript:alert(1)) [b](http://example.com) [c](/settings) [d](data:text/html,x)'), '<p>a b c d</p>')
  const start = Date.now()
  for (const piece of ['>', '- ', '*', '**a', '`', '[', '[a](', '__a', '<a ', '<!--', `${' '.repeat(9)}- a\n`, '~~a', '((', 'https://', '=', ' ']) markdown(piece.repeat(20000))
  assert.ok(Date.now() - start < 3000)
})
