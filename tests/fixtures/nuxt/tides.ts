// a composable's client: ofetch's instance with a base URL and headers
const tides = $fetch.create({ baseURL: "https://tides.example-harbor.com/v1", headers: { authorization: "Bearer token" } });

export const listStations = (region: string) => tides("/stations", { query: { region } });
export const stationRaw = (id: string) => tides.raw(`/stations/${id}`);
