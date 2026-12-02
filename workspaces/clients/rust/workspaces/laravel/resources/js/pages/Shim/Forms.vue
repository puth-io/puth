<script>
import { Head } from '@inertiajs/vue3';
import { onMounted, reactive, ref } from 'vue';

// Not `<script setup>`: its state is not on the component in a production build, where Puth's Vue assertions
// read it.
export default {
    components: { Head },
    setup() {
        const name = ref('Taylor');
        const bio = ref('');
        const count = ref(3);
        const items = ref(['a', 'b']);
        const user = reactive({ role: 'admin' });
        const saved = ref('');
        const sent = ref('');
        const key = ref('');
        const partial = ref(null);

        onMounted(() => (partial.value.indeterminate = true));

        return { name, bio, count, items, user, saved, sent, key, partial };
    },
};
</script>

<template>
    <Head title="Forms" />
    <form id="profile" @submit.prevent="sent = 'Sent'">
        <h1>Forms</h1>
        <input id="name" v-model="name" name="name" @keydown="key = $event.key">
        <textarea v-model="bio" name="bio"></textarea>
        <input name="email" type="email">
        <input name="locked" value="Locked" disabled>

        <input type="checkbox" name="terms" value="yes">
        <input type="checkbox" name="newsletter" value="weekly" checked>
        <input id="partial" ref="partial" type="checkbox" name="partial">

        <input type="radio" name="plan" value="free">
        <input type="radio" name="plan" value="pro" checked>

        <select name="size">
            <option value="s">Small</option>
            <option value="m" selected>Medium</option>
            <option value="l">Large</option>
            <option value="xl" disabled>Extra large</option>
        </select>
        <select name="tags" multiple>
            <option value="a">A</option>
            <option value="b">B</option>
            <option value="c">C</option>
        </select>

        <button type="button" name="save" @click="saved = `Saved ${name}`; count++; items.push('c')">Save</button>
        <button type="button" name="archive" disabled>Archive</button>
        <input type="button" value="Reset" @click="name = ''">
        <input type="submit" name="send" value="Send">

        <p id="echo">{{ name }}</p>
        <p id="bio-echo">{{ bio }}</p>
        <p id="saved">{{ saved }}</p>
        <p id="sent">{{ sent }}</p>
        <p id="key">{{ key }}</p>
    </form>
</template>
