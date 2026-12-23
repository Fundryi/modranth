import assert from 'node:assert/strict'
import { test } from 'node:test'
import { withoutPrivate } from '../src/ui/report.ts'

test('a report line keeps the fault and loses paths, names and ids', () => {
  const cases: Array<[string, string]> = [
    ['activity: releases not loaded (api.modrinth.com answered 404 for /v2/project/AbCd1234/version?limit=5)', 'activity: releases not loaded (api.modrinth.com answered 404 for /v2/project/…/version)'],
    ['quick-search: navigation to /user/Some-Name failed (aborted)', 'quick-search: navigation to /user/… failed (aborted)'],
    ['x: failed (https://api.modrinth.com/v3/user/Some-Name)', 'x: failed (https://api.modrinth.com/v3/user/…)'],
    ['x: failed (C:\\Users\\Some Name\\file.txt)', 'x: failed ([path]'],
    ['x: failed (/home/some name/file)', 'x: failed ([path]'],
    ['news: strategy empty-feed skipped, text https://modrinth.com/news/feed/articles.json', 'news: strategy empty-feed skipped, text https://modrinth.com/news/feed/articles.json'],
    ['x: strategy a skipped, documentStart failed: /project/AbCd1234', 'x: strategy a skipped, documentStart failed: /project/…'],
  ]
  for (const [line, wanted] of cases) assert.equal(withoutPrivate(line), wanted)
})
