<script setup lang="ts">
defineOptions({ inheritAttrs: false })

withDefaults(defineProps<{
  as?: string
}>(), {
  as: 'div',
})
</script>

<template>
  <component :is="as" data-slot="card" class="ui-card" v-bind="$attrs">
    <slot />
  </component>
</template>
