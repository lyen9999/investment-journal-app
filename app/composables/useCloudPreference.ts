import { shallowRef } from 'vue'

/**
 * Shared reactive status for any "local-first, cloud-when-signed-in" piece of
 * per-user state: layouts, quote-source preferences, AI preferences, and the
 * theme preference all track the same five things (loading/saving/where the
 * value currently lives/the last message/the last error). Pulling this out
 * stops each preference kind from redeclaring the same five refs and the same
 * "登入後・雲端保存" / "目前裝置保存" label ternary.
 */
export function useSyncStatus() {
  const loading = shallowRef(false)
  const saving = shallowRef(false)
  const persistence = shallowRef<'local' | 'cloud'>('local')
  const message = shallowRef('')
  const error = shallowRef('')

  function reset(): void {
    persistence.value = 'local'
    message.value = ''
    error.value = ''
  }

  return { loading, saving, persistence, message, error, reset }
}

export interface CloudPreferenceHandlers<T> {
  /** Read the last-known value for this device (and, once signed in, this user). */
  readLocal: (userId: string | null) => T
  /** Persist a value for this device/user so it survives a reload before the cloud read completes. */
  persistLocal: (userId: string | null, value: T) => void
  /** Read the cloud copy. Return null when no row exists yet (first login) rather than throwing. */
  readCloud: (userId: string) => Promise<T | null>
  /** Write the cloud copy. Throw on failure — the caller falls back to local persistence. */
  writeCloud: (userId: string, value: T) => Promise<void>
  /** Whether a cloud client is configured at all. */
  isCloudAvailable: () => boolean
}

/**
 * The single-row "one value per user" cloud-preference pattern shared by
 * quote-source preferences, AI preferences, and the theme preference: local
 * storage is the immediate source of truth, a signed-in active account syncs
 * it to Supabase, and any read/write failure quietly falls back to local
 * storage instead of surfacing a hard error.
 *
 * Layouts follow the same *status* shape (see `useSyncStatus`) but manage a
 * list of named saved layouts plus an active draft rather than one value, so
 * they use `useSyncStatus` directly instead of this wrapper.
 */
export function useCloudPreference<T>(createDefault: () => T) {
  const status = useSyncStatus()
  const value = shallowRef<T>(createDefault())

  function loadLocal(handlers: CloudPreferenceHandlers<T>, userId: string | null): void {
    value.value = handlers.readLocal(userId)
    status.reset()
  }

  async function loadCloud(handlers: CloudPreferenceHandlers<T>, userId: string, loadErrorMessage: string): Promise<void> {
    if (!handlers.isCloudAvailable()) {
      loadLocal(handlers, userId)
      return
    }

    status.loading.value = true
    status.error.value = ''
    try {
      const cloudValue = await handlers.readCloud(userId)
      const next = cloudValue ?? handlers.readLocal(userId)
      value.value = next
      handlers.persistLocal(userId, next)
      status.persistence.value = 'cloud'
    } catch {
      value.value = handlers.readLocal(userId)
      status.persistence.value = 'local'
      status.error.value = loadErrorMessage
    } finally {
      status.loading.value = false
    }
  }

  async function save(
    handlers: CloudPreferenceHandlers<T>,
    userId: string | null,
    next: T,
    messages: { success: string; error: string },
  ): Promise<void> {
    value.value = next
    if (userId) handlers.persistLocal(userId, next)
    status.message.value = ''
    status.error.value = ''
    status.saving.value = true
    try {
      if (handlers.isCloudAvailable() && userId) {
        await handlers.writeCloud(userId, next)
        status.persistence.value = 'cloud'
      } else {
        status.persistence.value = 'local'
      }
      status.message.value = messages.success
    } catch {
      status.persistence.value = 'local'
      status.error.value = messages.error
    } finally {
      status.saving.value = false
    }
  }

  return {
    value,
    loading: status.loading,
    saving: status.saving,
    persistence: status.persistence,
    message: status.message,
    error: status.error,
    loadLocal,
    loadCloud,
    save,
  }
}
