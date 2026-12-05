<script setup>
import { Head } from '@inertiajs/vue3';
</script>

<template>
    <Head title="Elements" />
    <main id="elements" data-role="page" aria-label="Elements page">
        <h1>Elements</h1>
        <p id="greeting">Hello   World</p>
        <p id="empty"></p>
        <p id="hidden" style="display: none">Hidden text</p>
        <ul id="list">
            <li>One</li>
            <li>Two</li>
            <li>Three</li>
        </ul>
        <nav>
            <a id="home-link" href="/">Home</a>
            <a href="/shim/forms">Forms</a>
            <a href="/shim/elements?page=2&sort=name#details">Details</a>
            <a id="new-tab" href="/shim/frame" target="_blank">New tab</a>
        </nav>
        <div id="box" class="card primary" data-state="open" aria-expanded="true" title="A box">Box</div>
        <button puth="marked" type="button">Marked</button>
        <section id="scoped"><p class="note">Scoped note</p></section>
        <p class="note">Outer note</p>
        <iframe id="frame" src="/shim/frame" width="300" height="80"></iframe>
        <p id="far" style="margin-top: 3000px">Far away</p>
    </main>
</template>
