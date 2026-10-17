import { test } from 'node:test'
import assert from 'node:assert/strict'
import { publicSettings } from './public-settings.js'
test('public deployment requires HTTPS and enables secure sessions automatically', () => {
  assert.deepEqual(publicSettings('https://atlas.elidolney.dev/'), {
    publicOrigin: 'https://atlas.elidolney.dev',
    secureCookies: true,
  })
  assert.equal(publicSettings('http://localhost:8080').secureCookies, false)
  for (const value of [
    'http://atlas.elidolney.dev',
    'https://example.com/path',
    'https://name:password@example.com',
    'https://example.com?x=1',
  ])
    assert.throws(() => publicSettings(value))
})
