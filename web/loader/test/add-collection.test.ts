import assert from 'node:assert/strict'
import { test } from 'node:test'
import { collectionId } from '../../modules/own/add-collection/collection.ts'

test('a collection is found by its link or its ID', () => {
  for (const text of ['AbCdEf12', ' AbCdEf12 ', 'https://modrinth.com/collection/AbCdEf12', 'modrinth.com/collection/AbCdEf12?sort=x', 'https://modrinth.com/collection/AbCdEf12/mods']) assert.equal(collectionId(text), 'AbCdEf12', text)
  for (const text of ['', 'hello there', 'AbCdEf123', 'https://modrinth.com/mod/AbCdEf12', 'https://modrinth.com/collection/AbCdEf123']) assert.equal(collectionId(text), null, text)
})
