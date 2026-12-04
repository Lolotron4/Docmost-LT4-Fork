const ATTACHMENT_NODE_TYPES = [
  'attachment',
  'image',
  'video',
  'audio',
  'pdf',
  'excalidraw',
  'drawio',
  // LT4: Whiteboard speichert sein Bild als Anhang
  'whiteboard',
];

export function isAttachmentNode(nodeType: string): boolean {
  return ATTACHMENT_NODE_TYPES.includes(nodeType);
}
