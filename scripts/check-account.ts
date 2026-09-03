import assert from 'node:assert/strict'
import { hasDeleteConfirmation, isUuid, parseAdminMutation } from '../app/utils/account.ts'

function demo(): void {
  assert.deepEqual(parseAdminMutation({ action: 'disable', reason: '不再使用' }), { action: 'disable', reason: '不再使用' })
  assert.deepEqual(parseAdminMutation({ action: 'role', role: 'admin' }), { action: 'role', role: 'admin' })
  assert.equal(parseAdminMutation({ action: 'disable', reason: '   ' }), null)
  assert.equal(parseAdminMutation({ action: 'disable', reason: 'x'.repeat(501) }), null)
  assert.equal(parseAdminMutation({ action: 'role', role: 'owner' }), null)
  assert.equal(hasDeleteConfirmation({ confirmation: 'DELETE' }), true)
  assert.equal(hasDeleteConfirmation({ confirmation: 'delete' }), false)
  assert.equal(isUuid('00000000-0000-4000-8000-000000000000'), true)
  assert.equal(isUuid('not-a-user-id'), false)
  console.log('account rules: ok')
}

demo()
