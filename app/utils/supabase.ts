import { createClient, type SupabaseClient } from '@supabase/supabase-js'

export function useInvestmentSupabase(): SupabaseClient | null {
  const config = useRuntimeConfig()

  if (!config.public.supabaseUrl || !config.public.supabasePublishableKey) {
    return null
  }

  return createClient(
    config.public.supabaseUrl,
    config.public.supabasePublishableKey,
  )
}
