<script setup>
import { Head, useForm, usePage } from '@inertiajs/vue3';

defineProps({ members: Array });

const page = usePage();
const form = useForm({ name: '', email: '', age: '', terms: false });
</script>

<template>
    <Head title="Register" />
    <h1>Register</h1>
    <p v-if="page.flash.status" id="status" role="status">{{ page.flash.status }}</p>
    <form @submit.prevent="form.post('/register', { onSuccess: () => form.reset() })">
        <label>Name <input v-model="form.name" name="name"></label>
        <p v-if="form.errors.name" id="error-name" class="error">{{ form.errors.name }}</p>
        <label>Email <input v-model="form.email" name="email"></label>
        <p v-if="form.errors.email" id="error-email" class="error">{{ form.errors.email }}</p>
        <label>Age <input v-model="form.age" name="age"></label>
        <p v-if="form.errors.age" id="error-age" class="error">{{ form.errors.age }}</p>
        <label><input v-model="form.terms" type="checkbox" name="terms"> Accept the terms</label>
        <p v-if="form.errors.terms" id="error-terms" class="error">{{ form.errors.terms }}</p>
        <button type="submit" :disabled="form.processing">Register</button>
    </form>
    <ul id="members">
        <li v-for="member in members" :key="member.id">{{ member.name }} ({{ member.email }})</li>
    </ul>
</template>
