<script setup>
import { Head } from '@inertiajs/vue3';
import { ref } from 'vue';

const result = ref('');

function open(kind) {
    if (kind === 'alert') {
        window.alert('Saved!');
        result.value = 'Alert closed';
    } else if (kind === 'confirm') {
        result.value = `Confirmed: ${window.confirm('Are you sure?')}`;
    } else {
        result.value = `Prompted: ${window.prompt('Your name?')}`;
    }
}
</script>

<template>
    <Head title="Dialogs" />
    <h1>Dialogs</h1>
    <button type="button" @click="open('alert')">Alert</button>
    <button type="button" @click="open('confirm')">Confirm</button>
    <button type="button" @click="open('prompt')">Prompt</button>
    <p id="result">{{ result }}</p>
</template>
