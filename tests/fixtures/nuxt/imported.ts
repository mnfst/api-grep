import { ofetch } from "ofetch";

export const search = (q: string) => ofetch("/v1/search", { baseURL: "https://search.example-harbor.com", query: { q } });
