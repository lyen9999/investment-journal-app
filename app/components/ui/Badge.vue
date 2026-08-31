<script setup lang="ts">
withDefaults(defineProps<{
  variant?: 'default' | 'outline' | 'warm'
}>(), {
  variant: 'default',
})
</script>

<template>
  <span data-slot="badge" class="ui-badge" :class="`ui-badge-${variant}`">
    <slot />
  </span>
</template>
