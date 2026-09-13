import { createClient, type SupabaseClient } from '@supabase/supabase-js'

// Browser-side singleton. Supabase's GoTrueClient manages auth state (and
// token-refresh timers) against a shared localStorage key; creating more than
// one instance in the same tab races those refreshes against each other and
// can trip Supabase's refresh-token-reuse detection, which revokes the whole
// session server-side (every API call then 401s with "session_not_found"
// even though the cached JWT still looks unexpired). See:
// https://github.com/supabase/auth-js#multiple-instances-in-the-same-browser-context
// On the server we still create a fresh client per call — module scope there
// is process-wide, so caching would leak one request's session into another.
let browserClient: SupabaseClient | null | undefined

export function useInvestmentSupabase(): SupabaseClient | null {
  if (import.meta.client && browserClient !== undefined) {
    return browserClient
  }

  const config = useRuntimeConfig()

  const client = !config.public.supabaseUrl || !config.public.supabasePublishableKey
    ? null
    : createClient(
        config.public.supabaseUrl,
        config.public.supabasePublishableKey,
      )

  if (import.meta.client) {
    browserClient = client
  }

  return client
}
