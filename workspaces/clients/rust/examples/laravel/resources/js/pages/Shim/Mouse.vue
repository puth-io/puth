<script setup>
import { Head } from '@inertiajs/vue3';
import { onMounted, onUnmounted, reactive } from 'vue';

const state = reactive({ clicks: 0, double: 0, right: 0, control: 0, held: 'no', hovered: 'no', point: '', dropped: 'no', delta: '' });
let start = null;

function point(event) {
    state.point = `${event.clientX},${event.clientY}`;
}

function release() {
    start = null;
}

function move(event) {
    if (start) {
        state.delta = `${Math.round(event.clientX - start.x)},${Math.round(event.clientY - start.y)}`;
    }
}

onMounted(() => {
    document.addEventListener('click', point);
    document.addEventListener('mousemove', move);
    document.addEventListener('mouseup', release);
});
onUnmounted(() => {
    document.removeEventListener('click', point);
    document.removeEventListener('mousemove', move);
    document.removeEventListener('mouseup', release);
});
</script>

<template>
    <Head title="Mouse" />
    <h1>Mouse</h1>
    <button
        id="target"
        type="button"
        @click="$event.ctrlKey ? state.control++ : state.clicks++"
        @dblclick="state.double++"
        @contextmenu.prevent="state.right++"
        @mousedown="state.held = 'yes'"
        @mouseup="state.held = 'no'"
    >
        Target
    </button>
    <a id="link" href="#clicked">Click me</a>
    <span id="hover" @mouseover="state.hovered = 'yes'">Hover me</span>
    <p id="clicks">Clicks: {{ state.clicks }}</p>
    <p id="double">Double clicks: {{ state.double }}</p>
    <p id="right">Right clicks: {{ state.right }}</p>
    <p id="control">Control clicks: {{ state.control }}</p>
    <p id="held">Held: {{ state.held }}</p>
    <p id="hovered">Hovered: {{ state.hovered }}</p>
    <p id="point">Point: {{ state.point }}</p>

    <div
        id="handle"
        style="width: 40px; height: 40px; background: #888; margin: 100px 0 0 200px; user-select: none"
        @mousedown="start = { x: $event.clientX, y: $event.clientY }"
    ></div>
    <p id="delta">Delta: {{ state.delta }}</p>

    <div id="draggable" draggable="true" style="width: 60px; height: 30px; background: #88f" @dragstart="$event.dataTransfer.setData('text/plain', 'card')">Card</div>
    <div id="dropzone" style="width: 120px; height: 60px; background: #8f8" @dragover.prevent @drop.prevent="state.dropped = 'yes'">Drop here</div>
    <p id="dropped">Dropped: {{ state.dropped }}</p>
</template>
