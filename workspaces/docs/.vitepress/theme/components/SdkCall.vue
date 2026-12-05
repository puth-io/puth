<script setup lang="ts">
import { computed } from 'vue';
import { useSdk } from '../sdk';
import { clientCall, codeLanguage } from '../../lib/sdk';
const props = defineProps<{ php: string; laravel: string; spring?: string; rust?: string; go?: string }>();
const sdk = useSdk();
// Signatures differ between Laravel and the generated clients; Spring Boot, Rust and Go can name their own.
const call = computed(() => {
  if (sdk.value === 'laravel') return props.laravel;
  if (sdk.value === 'spring' && props.spring) return props.spring;
  if (codeLanguage(sdk.value) === 'rust' && props.rust) return props.rust;
  if (codeLanguage(sdk.value) === 'go' && props.go) return props.go;
  return clientCall(props.php, sdk.value);
});
</script>

<template><code>{{ call }}</code></template>
