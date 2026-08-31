<script setup lang="ts">
withDefaults(defineProps<{
  variant?: 'default' | 'outline' | 'ghost'
  size?: 'default' | 'sm'
}>(), {
  variant: 'default',
  size: 'default',
})
</script>

<template>
  <button
    data-slot="button"
    class="ui-button"
    :class="[`ui-button-${variant}`, `ui-button-${size}`]"
  >
    <slot />
  </button>
</template>
