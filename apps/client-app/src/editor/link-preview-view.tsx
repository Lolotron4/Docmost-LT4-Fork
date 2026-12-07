// LT4-Fork: eigenständige Implementierung (AGPL-3.0). Kein Docmost-Enterprise-Code.
// Link-Vorschauen (Knoten "linkCard" und "linkMention" aus Docmost 0.98.1).
// Die App zeigt die gespeicherte Vorschau (Titel, Text, Bild, Symbol) an.
// Neue Vorschauen holt nur der Server; offline bleibt alles lesbar.
import { memo, useState } from "react";
import { NodeViewWrapper, type NodeViewProps } from "@tiptap/react";
import { Card, Group, Stack, Text } from "@mantine/core";
import { IconWorld } from "@tabler/icons-react";
import { isHttpUrl } from "@docmost/editor-ext";
import cardClasses from "../../../client/src/features/editor/components/link-preview/link-card-view.module.css";
import mentionClasses from "../../../client/src/features/editor/components/link-preview/link-mention-view.module.css";

function location(url: string): string {
  try {
    const u = new URL(url);
    const path = u.pathname === "/" ? "" : u.pathname;
    return `${u.hostname.replace(/^www\./, "")}${path}`;
  } catch {
    return url ?? "";
  }
}

function Favicon({ icon, size, className }: { icon: string | null; size: number; className?: string }) {
  const [failed, setFailed] = useState(false);
  if (!isHttpUrl(icon) || failed) {
    return <IconWorld size={size} stroke={1.5} className={className} />;
  }
  return (
    <img
      src={icon!}
      alt=""
      width={size}
      height={size}
      referrerPolicy="no-referrer"
      className={className}
      onError={() => setFailed(true)}
    />
  );
}

export const LinkCardView = memo(function LinkCardView({ node }: NodeViewProps) {
  const { url, title, description, image, icon } = node.attrs;
  const [imageFailed, setImageFailed] = useState(false);
  const safeUrl = isHttpUrl(url) ? url : undefined;
  return (
    <NodeViewWrapper data-drag-handle="">
      <Card
        className={cardClasses.card}
        withBorder
        padding="sm"
        radius="sm"
        orientation="horizontal"
        component="a"
        href={safeUrl}
        target="_blank"
        rel="noopener noreferrer"
        title={url}
      >
        <Stack gap={4} justify="center" className={cardClasses.body}>
          <Text size="sm" fw={600} truncate>
            {title || location(url)}
          </Text>
          {title && description && (
            <Text size="xs" c="dimmed" lineClamp={2}>
              {description}
            </Text>
          )}
          {title && (
            <Group gap={6} wrap="nowrap">
              <Favicon icon={icon} size={14} className={cardClasses.icon} />
              <Text size="xs" c="dimmed" truncate>
                {location(url)}
              </Text>
            </Group>
          )}
        </Stack>
        {title && isHttpUrl(image) && !imageFailed && (
          <Card.Section withBorder className={cardClasses.imageBox}>
            <img
              src={image}
              alt=""
              referrerPolicy="no-referrer"
              className={cardClasses.image}
              onError={() => setImageFailed(true)}
            />
          </Card.Section>
        )}
      </Card>
    </NodeViewWrapper>
  );
});

export const LinkMentionView = memo(function LinkMentionView({ node }: NodeViewProps) {
  const { url, title, icon } = node.attrs;
  return (
    <NodeViewWrapper as="span" style={{ display: "inline" }}>
      <a
        href={isHttpUrl(url) ? url : undefined}
        target="_blank"
        rel="noopener noreferrer"
        title={title ? `${title}\n${url}` : url}
        className={mentionClasses.mention}
      >
        <Favicon icon={title ? icon : null} size={14} className={mentionClasses.mentionIcon} />
        <span className={mentionClasses.mentionText}>{title || location(url)}</span>
      </a>
    </NodeViewWrapper>
  );
});
