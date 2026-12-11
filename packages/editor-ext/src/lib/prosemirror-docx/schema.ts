import {
  BuilderElement,
  CheckBoxUtil,
  ExternalHyperlink,
  FootnoteReferenceRun,
  HeadingLevel,
  Paragraph,
  ShadingType,
  TextRun,
} from 'docx';
import { Node } from 'prosemirror-model';
import { sanitizeIntegrationUrl } from '../integration-link/integration-link';
import { sanitizeLinkPreviewUrl } from '../link-preview/link-preview';
import { getFileNameFromUrl } from '../media-utils';
import { sanitizeMicrosoftFileItems } from '../microsoft/microsoft-file';
import { sanitizeMicrosoftFolderUrl } from '../microsoft/microsoft-folder';
import { isInternalFileUrl } from '../utils';
import {
  DocxSerializerAsync,
  MarkSerializer,
  NodeSerializerAsync,
  OptionsAsync,
} from './serializer';
import { writeDocx } from './utils';
import { clozeToBlankText, clozeWordBank } from '../cloze/cloze-utils';
import {
  normalizeQuizQuestions,
  quizAnswerableQuestions,
  quizLetter,
  quizVisibleOptions,
} from '../quiz/quiz-utils';
import {
  normalizePollAttrs,
  pollOptionLabel,
  pollVisibleOptions,
} from '../poll/poll-utils';
import { normalizeSeatingAttrs, seatingToPlainText } from '../seating/seating-utils';
import { formatFreetextPoints, freetextMaxPoints } from '../freetext/freetext-utils';
import { voiceToPlainText } from '../voice-answer/voice-answer-utils';
import { flashcardUsableCards, normalizeFlashcards } from '../flashcards/flashcards-utils';
import { matchingTask, matchingToPlainLines } from '../matching/matching-utils';
import { timerToPlainText } from '../timer/timer-utils';
import { mcStatusToPlainText } from '../minecraft-status/minecraft-status-utils';
import { plotToPlainText } from '../plot/plot-utils';
import { geometryToPlainText } from '../geometry/geometry-utils';
import { CODE_RUN_LANGUAGE_LABEL, codeRunBlocksSummary, normalizeCodeRunLanguage } from '../code-run/code-run-utils';
import { mathTaskToPlainText } from '../mathtask/mathtask-utils';
import { chemEqToPlainText } from '../science/chemeq-utils';
import { moleculeToPlainText } from '../science/molecule-utils';
import { physCalcToPlainText } from '../science/physcalc-utils';
import { circuitToPlainText } from '../circuit/circuit-model';
import { networkToPlainText } from '../network/network-model';
import { periodicToPlainText } from '../science/periodic';
import { mindmapToLines } from '../mindmap/mindmap-utils';

export type DocxImageResolver = OptionsAsync['getImageBuffer'];

// docx requires a 6-digit hex color (no leading #). Convert #rgb, #rrggbb,
// and rgb()/rgba() inputs to 6-digit hex; return undefined for anything else
// (named colors, hsl, etc.) so the caller omits the color rather than letting
// docx throw "Invalid hex value".
function toDocxColor(input?: string): string | undefined {
  if (!input) return undefined;
  const value = input.trim().toLowerCase();
  const hex = value.startsWith('#') ? value.slice(1) : value;
  if (/^[0-9a-f]{6}$/.test(hex)) return hex;
  if (/^[0-9a-f]{3}$/.test(hex)) {
    return hex
      .split('')
      .map((ch) => ch + ch)
      .join('');
  }
  const rgb = value.match(/^rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)/);
  if (rgb) {
    const channel = (n: string) =>
      Math.max(0, Math.min(255, parseInt(n, 10)))
        .toString(16)
        .padStart(2, '0');
    return channel(rgb[1]) + channel(rgb[2]) + channel(rgb[3]);
  }
  return undefined;
}

// Images and diagrams embed via the image resolver, at the node's width and alignment.
const renderImage: NodeSerializerAsync[string] = async (state, node) => {
  const src = node.attrs?.src || node.attrs?.attachmentId;
  if (src) {
    try {
      await state.image(src, node.attrs?.width, node.attrs?.align);
    } catch {
      // Unrenderable/missing image: skip rather than fail the whole export.
    }
  }
  state.closeBlock(node);
};

// Non-embeddable media render as a labelled line.
const renderFileLine: NodeSerializerAsync[string] = (state, node) => {
  const src = node.attrs?.src || node.attrs?.url;
  const label =
    node.attrs?.name ||
    (isInternalFileUrl(src) ? getFileNameFromUrl(src) : src) ||
    'attachment';
  state.text(label);
  state.closeBlock(node);
};

const renderEmbedLine: NodeSerializerAsync[string] = (state, node) => {
  const label = node.attrs?.src || node.attrs?.url || 'embed';
  state.text(label);
  state.closeBlock(node);
};

const renderIntegrationMention: NodeSerializerAsync[string] = (state, node) => {
  const url = sanitizeIntegrationUrl(node.attrs?.url);
  if (!url) return;
  state.current.push(
    new ExternalHyperlink({
      link: url,
      children: [new TextRun({ text: url, style: 'Hyperlink' })],
    }),
  );
};

const renderIntegrationCard: NodeSerializerAsync[string] = async (
  state,
  node,
  parent,
  index,
) => {
  await renderIntegrationMention(state, node, parent, index);
  state.closeBlock(node);
};

const renderLinkMention: NodeSerializerAsync[string] = (state, node) => {
  const url = sanitizeLinkPreviewUrl(node.attrs?.url);
  if (!url) return;
  const title =
    typeof node.attrs?.title === 'string' ? node.attrs.title.trim() : '';
  state.current.push(
    new ExternalHyperlink({
      link: url,
      children: [new TextRun({ text: title || url, style: 'Hyperlink' })],
    }),
  );
};

const renderLinkCard: NodeSerializerAsync[string] = async (
  state,
  node,
  parent,
  index,
) => {
  await renderLinkMention(state, node, parent, index);
  state.closeBlock(node);
};

const renderMicrosoftFolder: NodeSerializerAsync[string] = (state, node) => {
  const url = sanitizeMicrosoftFolderUrl(node.attrs?.webUrl);
  const name = typeof node.attrs?.name === 'string' ? node.attrs.name : '';
  if (url) {
    state.current.push(
      new ExternalHyperlink({
        link: url,
        children: [new TextRun({ text: name || url, style: 'Hyperlink' })],
      }),
    );
  } else {
    state.text(name);
  }
  state.closeBlock(node);
};

const renderMicrosoftFile: NodeSerializerAsync[string] = (state, node) => {
  for (const item of sanitizeMicrosoftFileItems(node.attrs?.items)) {
    state.current.push(
      new ExternalHyperlink({
        link: item.webUrl,
        children: [
          new TextRun({ text: item.name || item.webUrl, style: 'Hyperlink' }),
        ],
      }),
    );
    state.closeBlock(node);
  }
};

// Word's checkbox content control. docx's CheckBox writes the glyph as a w:sym, which other
// readers misdraw, so it goes in as text the way Word writes it.
function createCheckBox(checked: boolean) {
  return new BuilderElement({
    name: 'w:sdt',
    children: [
      new BuilderElement({ name: 'w:sdtPr', children: [new CheckBoxUtil({ checked })] }),
      new BuilderElement({
        name: 'w:sdtContent',
        children: [new TextRun({ text: checked ? '☒' : '☐', font: 'MS Gothic' })],
      }),
    ],
  });
}

export const defaultAsyncNodes: NodeSerializerAsync = {
  text(state, node) {
    state.text(node.text ?? '');
  },
  async paragraph(state, node) {
    await state.renderInline(node);
    state.closeBlock(node);
  },
  async heading(state, node) {
    await state.renderInline(node);
    const heading = [
      HeadingLevel.HEADING_1,
      HeadingLevel.HEADING_2,
      HeadingLevel.HEADING_3,
      HeadingLevel.HEADING_4,
      HeadingLevel.HEADING_5,
      HeadingLevel.HEADING_6,
    ][(node.attrs.level ?? 1) - 1];
    state.closeBlock(node, { heading });
  },
  async blockquote(state, node) {
    await state.renderContent(node, { style: 'IntenseQuote' });
  },
  async codeBlock(state, node) {
    await state.renderContent(node);
    state.closeBlock(node);
  },
  horizontalRule(state, node) {
    state.closeBlock(node, { thematicBreak: true });
    state.closeBlock(node);
  },
  hardBreak(state) {
    state.addRunOptions({ break: 1 });
  },
  async bulletList(state, node) {
    await state.renderList(node, 'bullets');
  },
  async orderedList(state, node) {
    await state.renderList(node, 'numbered');
  },
  async listItem(state, node) {
    await state.renderListItem(node);
  },
  async taskList(state, node) {
    await state.renderList(node, 'tasks');
  },
  async taskItem(state, node) {
    if (state.currentNumbering) {
      state.addParagraphOptions({ numbering: state.currentNumbering });
    }
    // a checkbox content control, which the reader can tick in Word
    state.current.push(createCheckBox(Boolean(node.attrs?.checked)));
    state.text(' ');
    await state.renderContent(node);
  },
  async table(state, node) {
    await state.table(node);
  },
  // Docmost stores LaTeX in attrs.text.
  mathInline(state, node) {
    state.math(node.attrs?.text ?? '', { inline: true });
  },
  mathBlock(state, node) {
    state.math(node.attrs?.text ?? '', { inline: false, numbered: false });
    state.closeBlock(node);
  },
  image: renderImage,
  drawio: renderImage,
  excalidraw: renderImage,
  whiteboard: renderImage,
  video: renderFileLine,
  audio: renderFileLine,
  pdf: renderFileLine,
  attachment: renderFileLine,
  embed: renderEmbedLine,
  youtube: renderEmbedLine,
  integrationCard: renderIntegrationCard,
  integrationMention: renderIntegrationMention,
  linkCard: renderLinkCard,
  linkMention: renderLinkMention,
  microsoftFolder: renderMicrosoftFolder,
  microsoftFile: renderMicrosoftFile,
  async callout(state, node) {
    await state.renderContent(node, { style: 'IntenseQuote' });
  },
  async details(state, node) {
    await state.renderContent(node);
  },
  async detailsSummary(state, node) {
    await state.renderInline(node);
    state.closeBlock(node, { style: 'DetailsSummary' });
  },
  async detailsContent(state, node) {
    await state.renderContent(node, { style: 'DetailsContent' });
  },
  async tabs(state, node) {
    await state.renderContent(node);
  },
  async tab(state, node) {
    await state.renderContent(node);
  },
  async tabLabel(state, node) {
    await state.renderInline(node);
    state.closeBlock(node, { heading: HeadingLevel.HEADING_4 });
  },
  async tabPanel(state, node) {
    await state.renderContent(node);
  },
  async columns(state, node) {
    await state.renderContent(node);
  },
  async column(state, node) {
    await state.renderContent(node);
  },
  async transclusionSource(state, node) {
    await state.renderContent(node);
  },
  mention(state, node) {
    state.text(`@${node.attrs?.label ?? ''}`);
  },
  status(state, node) {
    state.text(`[${node.attrs?.text ?? ''}]`);
  },
  date(state, node) {
    state.text(node.textContent);
  },
  recentlyUpdated(state, node) {
    if (node.textContent) {
      state.text(node.textContent);
      state.closeBlock(node);
    }
  },
  itemsByLabel(state, node) {
    state.text(node.attrs.heading || 'Pages by label');
    state.closeBlock(node);
  },
  // LT4: Lückentext als Arbeitsblatt (Lücken als Linie, keine Lösungen)
  cloze(state, node) {
    const a = node.attrs as any;
    state.text(a.title || 'Lückentext', { bold: true });
    state.closeBlock(node);
    if (a.instruction) {
      state.text(a.instruction);
      state.closeBlock(node);
    }
    if (a.showWordBank) {
      const words = clozeWordBank(a.text, a.extraWords, a.clozeId || '');
      if (words.length) {
        state.text(`Wörter: ${words.join(', ')}`, { italics: true });
        state.closeBlock(node);
      }
    }
    for (const line of clozeToBlankText(a.text, '_______________').split('\n')) {
      if (line) state.text(line);
      state.closeBlock(node);
    }
  },
  // LT4: Auswahlfragen als Arbeitsblatt (Kästchen zum Ankreuzen, keine Lösungen)
  quiz(state, node) {
    const a = node.attrs as any;
    state.text(a.title || 'Auswahlfragen', { bold: true });
    state.closeBlock(node);
    if (a.instruction) {
      state.text(a.instruction);
      state.closeBlock(node);
    }
    quizAnswerableQuestions(normalizeQuizQuestions(a.questions)).forEach((q, i) => {
      state.text(`${i + 1}. ${q.text}`, { bold: true });
      if (q.multiple) state.text(' (Mehrfachauswahl)', { italics: true });
      state.closeBlock(node);
      quizVisibleOptions(q).forEach((o, j) => {
        state.text(`☐ ${quizLetter(j)}) ${o.text}`);
        state.closeBlock(node);
      });
    });
  },
  // LT4: Sitzplan als Textzeilen (ohne Anwesenheit)
  seating(state, node) {
    const lines = seatingToPlainText(normalizeSeatingAttrs(node.attrs)).split('\n');
    lines.forEach((line, i) => {
      state.text(line, i === 0 ? { bold: true } : undefined);
      state.closeBlock(node);
    });
  },
  // LT4: Umfrage als Liste der Optionen (ohne Stimmen)
  poll(state, node) {
    const a = normalizePollAttrs(node.attrs);
    state.text(a.question || 'Umfrage', { bold: true });
    state.closeBlock(node);
    if (a.description) {
      state.text(a.description);
      state.closeBlock(node);
    }
    pollVisibleOptions(a.kind, a.options).forEach((o) => {
      state.text(
        a.kind === 'schedule'
          ? `${pollOptionLabel(o)}: ☐ Ja ☐ Nein`
          : `${a.kind === 'multiple' ? '☐' : '○'} ${pollOptionLabel(o)}`,
      );
      state.closeBlock(node);
    });
  },
  // LT4: Freitext-Aufgabe als Arbeitsblatt (Frage + Schreiblinien, ohne Musterlösung)
  freetext(state, node) {
    const a = node.attrs as any;
    const max = freetextMaxPoints(a);
    state.text(a.title || 'Freitext-Antwort', { bold: true });
    if (max > 0) state.text(` (${formatFreetextPoints(max)} Punkte)`, { italics: true });
    state.closeBlock(node);
    for (const line of String(a.question || '').split('\n')) {
      if (line) state.text(line);
      state.closeBlock(node);
    }
    for (let i = 0; i < 5; i += 1) {
      state.text('____________________________________________________________');
      state.closeBlock(node);
    }
  },
  // LT4: Sprachaufnahme als Arbeitsblatt (Aufgabe + Text, ohne Erwartungshorizont)
  voiceAnswer(state, node) {
    const lines = voiceToPlainText(node.attrs as any).split('\n');
    lines.forEach((line, i) => {
      if (line) state.text(line, i === 0 ? { bold: true } : undefined);
      state.closeBlock(node);
    });
  },
  // LT4: Lernkarten als Liste "Vorderseite – Rückseite"
  flashcards(state, node) {
    const a = node.attrs as any;
    state.text(a.title || 'Lernkarten', { bold: true });
    state.closeBlock(node);
    if (a.instruction) {
      state.text(a.instruction);
      state.closeBlock(node);
    }
    flashcardUsableCards(normalizeFlashcards(a.cards)).forEach((c, i) => {
      state.text(`${i + 1}. `);
      state.text(c.front, { bold: true });
      state.text(` – ${c.back}`);
      state.closeBlock(node);
    });
  },
  // LT4: Zuordnen/Reihenfolge als Arbeitsblatt (ohne Lösungen)
  matching(state, node) {
    const a = node.attrs as any;
    const lines = matchingToPlainLines(a.title, a.instruction, matchingTask(a));
    lines.forEach((line, i) => {
      if (i === 0) state.text(line, { bold: true });
      else state.text(line);
      state.closeBlock(node);
    });
  },
  // LT4: Funktionen-Block als Zeile mit den Termen (gesuchte als "?")
  plot(state, node) {
    state.text(plotToPlainText(node.attrs as any), { bold: true });
    state.closeBlock(node);
  },
  // LT4: Mindmap als eingerückte Gliederung (Titel fett)
  mindmap(state, node) {
    const a = node.attrs as any;
    const lines = mindmapToLines(a.topics ?? [], a.title || 'Mindmap');
    if (a.title) {
      state.text(a.title, { bold: true });
      state.closeBlock(node);
    }
    lines.forEach((line, i) => {
      const depth = i === 0 ? 0 : (line.length - line.trimStart().length) / 2 + 1;
      const text = i === 0 ? line : line.trimStart().replace(/^- /, '');
      state.text(`${'    '.repeat(depth)}${i === 0 ? '' : '• '}${text}`, i === 0 ? { bold: true } : undefined);
      state.closeBlock(node);
    });
  },
  // LT4: Geometrie-Block als Zeile mit den Objekten
  geometry(state, node) {
    state.text(geometryToPlainText(node.attrs as any), { bold: true });
    state.closeBlock(node);
  },
  // LT4: Ausführbarer Code als Überschrift + Code in Festbreitenschrift
  codeRun(state, node) {
    const a = node.attrs as any;
    const language = normalizeCodeRunLanguage(a.language);
    const lang = CODE_RUN_LANGUAGE_LABEL[language];
    state.text(`▶ ${a.title ? `${a.title} (${lang})` : lang}`, { bold: true });
    state.closeBlock(node);
    const source = language === 'blocks' ? codeRunBlocksSummary(String(a.code ?? '')) : String(a.code ?? '');
    const lines = source.replace(/\r\n?/g, '\n').replace(/\n+$/, '').split('\n');
    lines.forEach((line) => {
      if (line) state.text(line, { font: { name: 'Courier New' } } as any);
      state.closeBlock(node);
    });
  },
  // LT4: Rechenaufgaben als Zeile mit Beispielzahlen und Lücken
  mathtask(state, node) {
    state.text(mathTaskToPlainText(node.attrs as any), { bold: true });
    state.closeBlock(node);
  },
  // LT4: Chemie/Physik als Text (Zeichnungen und Rechner gibt es nur online)
  chemeq(state, node) {
    String(chemEqToPlainText(node.attrs as any))
      .split('\n')
      .forEach((line, i) => {
        state.text(line, i === 0 ? { bold: true } : {});
        state.closeBlock(node);
      });
  },
  molecule(state, node) {
    state.text(moleculeToPlainText(node.attrs as any), { bold: true });
    state.closeBlock(node);
  },
  physcalc(state, node) {
    String(physCalcToPlainText(node.attrs as any))
      .split('\n')
      .forEach((line, i) => {
        state.text(line, i === 0 ? { bold: true } : {});
        state.closeBlock(node);
      });
  },
  circuit(state, node) {
    state.text(circuitToPlainText(node.attrs as any), { bold: true });
    state.closeBlock(node);
  },
  network(state, node) {
    state.text(networkToPlainText(node.attrs as any), { bold: true });
    state.closeBlock(node);
  },
  periodic(state, node) {
    state.text(periodicToPlainText(node.attrs as any), { bold: true });
    state.closeBlock(node);
  },
  // LT4: Timer als einfache Zeile (Dauer bzw. Zieltermin)
  timer(state, node) {
    const a = node.attrs as any;
    state.text(timerToPlainText(a.title, a), { bold: true });
    state.closeBlock(node);
  },
  // LT4: Minecraft-Server-Status als Zeile mit Adresse (Live-Status gibt es nur online)
  minecraftStatus(state, node) {
    state.text(mcStatusToPlainText(node.attrs as any), { bold: true });
    state.closeBlock(node);
  },
  pageBreak(state, node) {
    state.closeBlock(node, { pageBreakBefore: true });
  },
  footnoteReference(state, node) {
    const number =
      Number(node.attrs?.referenceNumber) || state.$footnoteCounter + 1;
    state.$footnoteCounter = Math.max(state.$footnoteCounter, number);
    // seed an empty body so the reference stays valid even if the trailing
    // footnotes list is missing; the footnotes node overwrites it with content
    if (!state.footnotes[number]) {
      state.footnotes[number] = { children: [new Paragraph('')] };
    }
    state.current.push(new FootnoteReferenceRun(number));
  },
  async footnotes(state, node) {
    for (let i = 0; i < node.childCount; i += 1) {
      const item = node.child(i);
      const number =
        Number(String(item.attrs?.id ?? '').replace('fn:', '')) || i + 1;
      await state.footnoteDefinition(item, number);
    }
  },
  // items are consumed by the footnotes handler above
  footnote() {},
  // No usable static export representation: skip without failing.
  subpages() {},
  transclusionReference() {},
  base() {},
};

export const defaultMarks: MarkSerializer = {
  bold() {
    return { bold: true };
  },
  italic() {
    return { italics: true };
  },
  strike() {
    return { strike: true };
  },
  underline() {
    return { underline: {} };
  },
  code() {
    return {
      font: { name: 'Monospace' },
      color: '000000',
      shading: { type: ShadingType.SOLID, color: 'D2D3D2', fill: 'D2D3D2' },
    };
  },
  superscript() {
    return { superScript: true };
  },
  subscript() {
    return { subScript: true };
  },
  link() {
    // Handled specifically in the serializer; Word treats links as nodes.
    return {};
  },
  highlight(_state, _node, mark) {
    const fill = toDocxColor(mark.attrs?.color);
    return fill
      ? { shading: { type: ShadingType.CLEAR, fill } }
      : { highlight: 'yellow' };
  },
  // @tiptap/extension-color stores the color on the textStyle mark.
  textStyle(_state, _node, mark) {
    const color = toDocxColor(mark.attrs?.color);
    return color ? { color } : {};
  },
  // Comments are editor-only; drop the annotation in the export.
  comment() {
    return {};
  },
};

export async function pageNodeToDocxBuffer(
  doc: Node,
  getImageBuffer: DocxImageResolver,
): Promise<Buffer> {
  return writeDocx(await pageNodeToDocxDocument(doc, getImageBuffer));
}

/**
 * LT4: liefert das docx-Dokument ohne es zu packen, damit es auch im Browser
 * (Packer.toBlob, z. B. im LT4-Docs Client) genutzt werden kann.
 */
export async function pageNodeToDocxDocument(
  doc: Node,
  getImageBuffer: DocxImageResolver,
) {
  const serializer = new DocxSerializerAsync(defaultAsyncNodes, defaultMarks);
  return serializer.serializeAsync(
    doc,
    { getImageBuffer },
    // docx's built-in heading styles are blue (#2E74B5 / #1F4D78). The editor
    // has no heading color, so override the default heading run colors to the
    // normal text color. Sizes/italics mirror docx's own defaults so only the
    // color changes.
    () =>
      ({
        styles: {
          default: {
            document: { paragraph: { spacing: { after: 160 } } },
            heading1: {
              run: { color: '000000', size: 32 },
              paragraph: {
                keepNext: true,
                keepLines: true,
                spacing: { before: 240, after: 0 },
              },
            },
            heading2: {
              run: { color: '000000', size: 26 },
              paragraph: {
                keepNext: true,
                keepLines: true,
                spacing: { before: 40, after: 0 },
              },
            },
            heading3: {
              run: { color: '000000', size: 24 },
              paragraph: {
                keepNext: true,
                keepLines: true,
                spacing: { before: 40, after: 0 },
              },
            },
            heading4: {
              run: { color: '000000', italics: true },
              paragraph: {
                keepNext: true,
                keepLines: true,
                spacing: { before: 40, after: 0 },
              },
            },
            heading5: {
              run: { color: '000000' },
              paragraph: {
                keepNext: true,
                keepLines: true,
                spacing: { before: 40, after: 0 },
              },
            },
            heading6: {
              run: { color: '000000' },
              paragraph: {
                keepNext: true,
                keepLines: true,
                spacing: { before: 40, after: 0 },
              },
            },
          },
          // Toggle blocks show expanded, without entering the outline as headings do.
          paragraphStyles: [
            {
              id: 'DetailsSummary',
              name: 'Toggle Summary',
              basedOn: 'Normal',
              next: 'DetailsContent',
              quickFormat: true,
              run: { bold: true },
              paragraph: { keepNext: true },
            },
            {
              id: 'DetailsContent',
              name: 'Toggle Content',
              basedOn: 'Normal',
              quickFormat: true,
              paragraph: { indent: { left: 360 } },
            },
          ],
        },
      }) as any,
  );
}
