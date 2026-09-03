// https://nuxt.com/docs/api/configuration/nuxt-config
export default defineNuxtConfig({
  compatibilityDate: '2025-07-15',
  devtools: { enabled: true },
  runtimeConfig: {
    supabaseServiceRoleKey: '',
    dailyBatchSecret: '',
    fugleApiKey: '',
    finmindToken: '',
    alphaVantageApiKey: '',
    fredApiKey: '',
    newsApiKey: '',
    geminiApiKey: '',
    geminiModel: 'gemini-2.5-flash',
    public: {
      supabaseUrl: '',
      supabasePublishableKey: '',
    },
  },
})
