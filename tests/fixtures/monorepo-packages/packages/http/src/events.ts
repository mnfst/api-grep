export const track = (name: string) => fetch("https://events.example-lantern.com/v1/track", { method: "POST", body: JSON.stringify({ name }) });
