import OpenAI from "openai";
import { createApi, createClient, getJson } from "@lantern/http";
import { track } from "@lantern/http/events";

export const listLamps = () => getJson("/lamps");
export const renameLamp = (token: string, id: string, name: string) => createClient(token).patch(`/lamps/${id}`, { name });
export const opened = () => track("lamps_opened");
export const describeLamp = (name: string) => new OpenAI().chat.completions.create({ model: "gpt-4o-mini", messages: [{ role: "user", content: name }] });

const status = createApi({ baseURL: "https://status.example-lantern.com/v1", retries: 2 });
export const health = () => status.get("/health");
