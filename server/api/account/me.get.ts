import { requireAccount, toAccountSummary } from '../../utils/account-auth'

export default defineEventHandler(async (event) => {
  const account = await requireAccount(event, { allowDisabled: true })
  return toAccountSummary(account.user, account.profile)
})
