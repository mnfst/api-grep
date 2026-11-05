<script setup lang="ts">
// Nuxt imports useFetch, useLazyFetch and $fetch by itself: no import here
const route = useRoute();
const { data: plans } = await useFetch("/api/plans", { query: { limit: 20 } });
const { data: plan } = await useFetch(() => `/api/plans/${route.params.id}`);
const members = useLazyFetch("/api/members", { params: { plan: route.params.id } });

async function savePlan(title: string) {
  await $fetch("/api/plans", { method: "POST", body: { title } });
}

// VueUse's useFetch takes its verb after the call: not Nuxt's
const legacy = useFetch("https://legacy.example-harbor.com/plans").post({ title: "x" }).json();
</script>

<template>
  <button @click="savePlan('new')">Save</button>
</template>
