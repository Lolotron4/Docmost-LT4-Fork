// LT4-Fork: eigenständige Implementierung (AGPL-3.0). Kein Docmost-Enterprise-Code.
/** Gemeinsame Bibliothek eigener Bausteine (Server, nur Web). */
import api from "@/lib/api-client";
import type { ChipLibraryApi, ChipLibraryItem } from "./circuit-block";

export const webChipLibrary: ChipLibraryApi = {
  list: async () => {
    const res = await api.post<{ items: ChipLibraryItem[] }>(
      "/circuit-chips/list",
    );
    return res.data.items;
  },
  save: async (input) => {
    const res = await api.post<{ id: string; definition: any }>(
      "/circuit-chips/create",
      input,
    );
    return res.data.definition;
  },
  update: async (input) => {
    const res = await api.post<{ definition: any }>(
      "/circuit-chips/update",
      input,
    );
    return res.data.definition;
  },
  remove: async (id) => {
    await api.post("/circuit-chips/delete", { id });
  },
};
