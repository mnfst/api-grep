import { createClient } from "@supabase/supabase-js";
import axios from "axios";

function makeDb() {
  const url = process.env.DB_URL;
  const key = process.env.DB_ANON_KEY;
  if (!url || !key) throw new Error("db settings missing");
  return createClient(url, key, { auth: { persistSession: true } });
}

let instance: ReturnType<typeof makeDb> | undefined;

// built on first use, so a page that never reads it needs no settings
export const db = new Proxy({} as ReturnType<typeof makeDb>, {
  get(_, prop, receiver) {
    if (!instance) instance = makeDb();
    return Reflect.get(instance, prop, receiver);
  },
});

// a proxy around a client it is given forwards to that client
export const shop = new Proxy(axios.create({ baseURL: "https://api.example-shop.com" }), {});
