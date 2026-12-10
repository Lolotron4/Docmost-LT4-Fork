// LT4-Fork: eigenständige Implementierung (AGPL-3.0). Kein Docmost-Enterprise-Code.
// Netzwerk-Simulator wie in der Web-Version. In der App bleiben Antworten auf diesem Gerät.
import type { NodeViewProps } from "@tiptap/react";
import NetworkBlock from "../../../client/src/lt4/network/network-block";
import { useLocalTask } from "./science-views";

export default function NetworkView(props: NodeViewProps) {
  const a = props.node.attrs as any;
  const task = useLocalTask(a.networkId || "", a.saveMode);
  return <NetworkBlock {...props} canControl={props.editor.isEditable} task={task} />;
}
