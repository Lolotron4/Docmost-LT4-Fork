// LT4-Fork: eigenständige Implementierung (AGPL-3.0). Kein Docmost-Enterprise-Code.
/**
 * Text in Eingabefeldern von LT4-Blöcken (Code-Block, Freitext, Lückentext …)
 * markieren und ziehen.
 *
 * Ziehen Lesende markierten Text in einem <textarea>/<input> eines Blocks, löst
 * der Browser "dragstart" aus. Bisher gaben die NodeViews dieses Ereignis an
 * ProseMirror weiter: das machte daraus ein Verschieben des ganzen Blocks
 * (halbdurchsichtige Kopie des Blocks hing am Mauszeiger, beim Loslassen im
 * Feld wurde der Block verschoben oder doppelt eingefügt). Jetzt bleibt so ein
 * Ziehen beim Browser: Text lässt sich im Feld normal markieren und verschieben.
 */

const TEXT_FIELDS = 'input, textarea, [contenteditable="true"], [contenteditable=""]';

let fieldDragActive = false;

function resetFieldDrag() {
  fieldDragActive = false;
}

/** Liegt das Ziel in einem Eingabefeld (Textauswahl gehört dem Browser)? */
export function lt4IsInTextField(target: EventTarget | null): boolean {
  const el = (target as Node | null)?.nodeType === 3 ? (target as Node).parentElement : (target as Element | null);
  return !!el?.closest?.(TEXT_FIELDS);
}

/**
 * Für stopEvent der NodeViews: true = ProseMirror ignoriert das Ereignis,
 * null = nicht zuständig (normale Regeln des Blocks gelten).
 */
export function lt4FieldDragStop(event: Event): boolean | null {
  const type = event.type;
  if (type !== 'drop' && !type.startsWith('drag')) return null;
  const inField = lt4IsInTextField(event.target);
  if (type === 'dragstart') {
    fieldDragActive = inField;
    if (inField && typeof document !== 'undefined') {
      document.addEventListener('dragend', resetFieldDrag, { once: true, capture: true });
    }
    return inField ? true : null;
  }
  if (!fieldDragActive) return null;
  if (type === 'dragend') {
    resetFieldDrag();
    return true;
  }
  // Ablegen im Feld macht der Browser selbst (Text einfügen/verschieben)
  return inField ? true : null;
}

/**
 * Für NodeViewWrapper mit data-drag-handle (onDragStartCapture): Tiptap würde
 * sonst beim Ziehen von markiertem Text den ganzen Block als Zieh-Bild nehmen
 * und auswählen. Im Capture gestoppt erreicht das Ereignis weder Tiptap noch
 * ProseMirror; der Browser verschiebt nur den Text.
 */
export function stopFieldDragStart(event: { target: EventTarget | null; stopPropagation(): void }) {
  if (lt4IsInTextField(event.target)) event.stopPropagation();
}
