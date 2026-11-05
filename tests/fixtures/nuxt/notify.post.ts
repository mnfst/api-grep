// a Nitro server route: $fetch is a global there too
export default defineEventHandler(async (event) => {
  const body = await readBody(event);
  return $fetch("https://hooks.example-harbor.com/notify", { method: "POST", body: { text: body.text } });
});
