import axios from "axios";

const BASE = "https://api.example-lantern.com/v2";

export const createClient = (token: string) => axios.create({ baseURL: BASE, headers: { Authorization: `Bearer ${token}` } });

export async function getJson<T>(path: string): Promise<T> {
  const res = await fetch(`${BASE}${path}`);
  return (await res.json()) as T;
}

/** The app's options pass through: the base URL is the caller's. */
export const createApi = (config?: { baseURL?: string; headers?: Record<string, string>; retries?: number }) => {
  const { retries, ...axiosConfig } = config ?? {};
  const instance = axios.create({ ...axiosConfig, timeout: 10_000 });
  return instance;
};
