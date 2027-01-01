import assert from 'node:assert/strict'
import test from 'node:test'
import { creatorsFrom, worksPath } from '../../modules/extras/quick-search/creators.ts'

const user = (username: string) => ({ id: `id-${username}`, username, avatar_url: null })
const hit = (author: string, title: string, downloads: number) => ({ author, title, downloads })

test('only people with a project become creators, the exact name first, then the most downloads', () => {
  const users = ['Mosses', 'moss', 'mossy', 'moss-empty', 'mossless'].map(user)
  const hits = [hit('mossy', 'Lanterns', 900), hit('mossless', 'Ferns', 500), hit('mosses', 'Ponds', 450), hit('mosses', 'Reeds', 400), hit('Moss', 'Bogs', 3)]
  const rows = (text: string, total = hits.length) => creatorsFrom(text, users, { total_hits: total, hits }).map(({ name, made }) => `${name}: ${made}`)
  assert.deepEqual(rows('moss'), ['moss: Creator of Bogs', 'mossy: Creator of Lanterns'])
  assert.deepEqual(rows('mos'), ['mossy: Creator of Lanterns', 'Mosses: Creator of Ponds and 1 more project'])
  assert.deepEqual(rows('mos', 300), ['mossy: Creator of Lanterns', 'Mosses: Creator of Ponds'])
})

test('a name with a space or a quote cannot break the filter', () => {
  const facets = (names: string[]) => new URL(worksPath(names.map(user)) ?? '', 'https://example.com').searchParams.get('facets')
  assert.equal(facets(['Moss Fan', 'a"b', 'moss']), '[["author:\\"Moss Fan\\"","author:\\"moss\\""]]')
  assert.equal(worksPath([user('a"b')]), null)
})
