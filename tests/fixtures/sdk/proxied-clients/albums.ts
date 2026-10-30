import { db, shop } from "./db";

export async function addAlbum(title: string) {
  const { error } = await db.from("albums").insert({ title });
  if (error) throw error;
  await db.storage.from("covers").upload(`${title}.png`, new Blob());
  return shop.get("/orders");
}
