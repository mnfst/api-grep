<script setup lang="ts">
import { useFetch } from "#app";

const { data } = await useFetch("https://api.example-harbor.com/v2/forecast", { query: { days: 3 }, headers: { "x-api-key": "k" } });
</script>
