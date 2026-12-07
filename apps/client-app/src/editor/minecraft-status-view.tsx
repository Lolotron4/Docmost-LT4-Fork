// LT4-Fork: eigenständige Implementierung (AGPL-3.0). Kein Docmost-Enterprise-Code.
// Minecraft-Server-Status (Knoten "minecraftStatus") wie in der Web-Version.
// Die App fragt den Minecraft-Server selbst ab (Rust-Befehl minecraft_ping),
// ganz ohne LT4-Server – auch Server im eigenen Netz. SRV-Einträge werden
// hier nicht ausgewertet, dann den Port mit angeben.
import { useCallback } from "react";
import type { NodeViewProps } from "@tiptap/react";
import {
  type McErrorCode,
  type McStatusResult,
  MC_DEFAULT_PORT,
  emptyMcResult,
  parseMcBedrockPong,
  parseMcJavaStatus,
} from "@docmost/editor-ext";
import MinecraftStatusBlock, {
  type McFetch,
} from "../../../client/src/lt4/minecraft-status/minecraft-status-block";
import { minecraft } from "../lib/native";

const cache = new Map<string, { at: number; result: McStatusResult }>();
const CODES: McErrorCode[] = ["invalid", "not_found", "blocked", "refused", "timeout", "protocol", "unavailable"];

export default function MinecraftStatusView(props: NodeViewProps) {
  const fetchStatus: McFetch = useCallback(async (a, force) => {
    const edition = a.edition === "bedrock" ? "bedrock" : "java";
    const port = Number(a.port) || MC_DEFAULT_PORT[edition];
    const key = `${edition}|${a.host}|${port}`;
    const hit = cache.get(key);
    if (hit && Date.now() - hit.at < (force ? 5_000 : 20_000)) return hit.result;
    let result: McStatusResult;
    try {
      const raw = await minecraft.ping(a.host, port, edition);
      const meta = { host: a.host, port: raw.port, latencyMs: raw.latencyMs };
      if (edition === "bedrock") {
        result = parseMcBedrockPong(raw.text, meta);
      } else {
        let json: unknown = null;
        try {
          json = JSON.parse(raw.text);
        } catch {
          json = null;
        }
        result = parseMcJavaStatus(json, meta);
      }
      if (result.error) result = { ...result, online: false };
    } catch (e) {
      const code = String(e) as McErrorCode;
      result = emptyMcResult(edition, a.host, port, CODES.includes(code) ? code : "unavailable");
    }
    cache.set(key, { at: Date.now(), result });
    return result;
  }, []);

  return <MinecraftStatusBlock {...props} fetchStatus={fetchStatus} canEdit={props.editor.isEditable} />;
}
