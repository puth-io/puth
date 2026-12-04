<script setup>
import { Head } from '@inertiajs/vue3';
import { ref } from 'vue';

const late = ref(false);
const busy = ref(false);
const emitter = ref(null);

// Everything on this page happens a moment after its button is pressed.
const DELAY = 200;

function start() {
    setTimeout(() => {
        late.value = true;
        window.ready = true;
        // The events repeat, so a test that starts to wait late still gets one.
        setInterval(() => {
            window.dispatchEvent(new CustomEvent('ready-now'));
            emitter.value?.dispatchEvent(new CustomEvent('pinged', { bubbles: true }));
        }, DELAY);
    }, DELAY);
}

function go() {
    setTimeout(() => (window.location.href = '/shim/elements?from=waiting'), DELAY);
}

function work() {
    busy.value = true;
    setTimeout(() => (busy.value = false), DELAY);
}
</script>

<template>
    <Head title="Waiting" />
    <h1>Waiting</h1>
    <button type="button" @click="start">Start</button>
    <button type="button" @click="go">Go</button>
    <button id="work" type="button" :disabled="busy" @click="work">Work</button>

    <p id="status" :data-state="late ? 'done' : 'waiting'">{{ late ? 'Done' : 'Waiting' }}</p>
    <p v-if="!late" id="early">Leaving soon</p>
    <p v-show="!late" id="fading">Fading soon</p>
    <p id="emitter" ref="emitter">Emitter</p>
    <button id="slow" type="button" :disabled="!late">Slow</button>
    <button id="fast" type="button" :disabled="late">Fast</button>
    <template v-if="late">
        <p id="late">Arrived</p>
        <a href="/shim/elements">Late link</a>
        <input name="late_input">
    </template>
</template>
