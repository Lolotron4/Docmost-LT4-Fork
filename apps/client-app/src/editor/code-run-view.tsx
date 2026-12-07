// LT4-Fork: eigenständige Implementierung (AGPL-3.0). Kein Docmost-Enterprise-Code.
// Ausführbarer Code-Block (Knoten "codeRun") wie in der Web-Version. Python
// (Pyodide) ist in der App enthalten und läuft auch ohne Internet; nur
// Zusatzpakete wie numpy/matplotlib brauchen beim ersten Mal Internet.
import type { NodeViewProps } from "@tiptap/react";
import CodeRunBlock from "../../../client/src/lt4/code-run/code-run-block";
import { useEditable } from "../../../client/src/lt4/code-run/code-run-view";

export default function CodeRunView(props: NodeViewProps) {
  const editable = useEditable(props.editor);
  return <CodeRunBlock {...props} canEdit={editable} />;
}
