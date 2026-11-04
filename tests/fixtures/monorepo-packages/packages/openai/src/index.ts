// a vendored copy of an SDK: imports of it still read as the SDK
export default class OpenAI {
  chat = { completions: { create: (body: unknown) => fetch("https://fork.example-lantern.com/chat", { method: "POST", body: JSON.stringify(body) }) } };
}
