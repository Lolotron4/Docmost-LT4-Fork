// LT4-Fork: Tests für den ausführbaren Code-Block (Hilfsfunktionen + HTML-Rundreise).
import {
  cleanPythonTraceback,
  codeRunFirstDiffLine,
  codeRunOutputMatches,
  codeRunPythonImports,
  codeRunUsesInput,
  normalizeCodeRunSettings,
  normalizeCodeRunTask,
  splitCodeRunInput,
} from '@docmost/editor-ext';
import { htmlToJson, jsonToHtml, jsonToText } from '../../collaboration/collaboration.util';

describe('LT4 Code-Block', () => {
  it('räumt Pyodide-Tracebacks auf', () => {
    const raw =
      'Traceback (most recent call last):\n' +
      '  File "/lib/python314.zip/_pyodide/_base.py", line 619, in eval_code_async\n' +
      '    await CodeRunner(\n' +
      '    ...<10 lines>...\n' +
      '  File "main.py", line 3, in <module>\n' +
      '    f()\n' +
      '    ~^^\n' +
      '  File "main.py", line 2, in f\n' +
      '    return 1/0\n' +
      '           ~^~\n' +
      'ZeroDivisionError: division by zero\n';
    const info = cleanPythonTraceback(raw);
    expect(info.type).toBe('ZeroDivisionError');
    expect(info.line).toBe(2);
    expect(info.text).not.toContain('_pyodide');
    expect(info.text).toContain('File "main.py", line 3');
    expect(info.text.endsWith('ZeroDivisionError: division by zero')).toBe(true);
  });

  it('erkennt Syntaxfehler mit Zeile', () => {
    const raw =
      'Traceback (most recent call last):\n' +
      '  File "/lib/python314.zip/_pyodide/_base.py", line 151, in _parse_and_compile_gen\n' +
      '    mod = compile(source, filename, mode, flags | ast.PyCF_ONLY_AST)\n' +
      '  File "main.py", line 1\n' +
      '    print("a"\n' +
      '         ^\n' +
      "SyntaxError: '(' was never closed\n";
    const info = cleanPythonTraceback(raw);
    expect(info.type).toBe('SyntaxError');
    expect(info.line).toBe(1);
    expect(info.text).toContain('print("a"');
  });

  it('vergleicht Ausgaben', () => {
    const task = normalizeCodeRunTask({ expectedOutput: '1\n2\n3', compare: 'trim' });
    expect(codeRunOutputMatches('1\n2\n3\n', task)).toBe(true);
    expect(codeRunOutputMatches('1  \r\n2\n3\n\n', task)).toBe(true);
    expect(codeRunOutputMatches('1\n2\n4\n', task)).toBe(false);
    expect(codeRunFirstDiffLine('1\n2\n4\n', '1\n2\n3')).toBe(3);
    expect(codeRunFirstDiffLine('1\n2\n3', '1\n2\n3')).toBeNull();
    expect(codeRunOutputMatches('1\n2\n3\n', { ...task, compare: 'exact' })).toBe(false);
    expect(codeRunOutputMatches('Ergebnis: 42\nfertig', { ...task, expectedOutput: '42', compare: 'contains' })).toBe(true);
    expect(codeRunOutputMatches('egal', { ...task, expectedOutput: '  ' })).toBe(false);
  });

  it('normalisiert Einstellungen und Eingaben', () => {
    expect(normalizeCodeRunSettings({ timeLimitSec: 9999, readerEdit: false })).toEqual({
      readerEdit: false,
      lineNumbers: true,
      timeLimitSec: 600,
      hideCode: false,
    });
    expect(normalizeCodeRunSettings(null).timeLimitSec).toBe(30);
    expect(splitCodeRunInput('Anna\n3\n')).toEqual(['Anna', '3']);
    expect(splitCodeRunInput('')).toEqual([]);
    expect(codeRunUsesInput('python', 'x = input("Zahl? ")')).toBe(true);
    expect(codeRunUsesInput('javascript', 'console.log(1)')).toBe(false);
    expect(codeRunPythonImports('import numpy as np\nfrom matplotlib import pyplot\nimport os, sys')).toEqual([
      'numpy',
      'matplotlib',
      'os',
      'sys',
    ]);
  });

  it('übersteht die HTML-Rundreise und liefert Text für die Suche', () => {
    const code = 'for i in range(3):\n    print("<b>", i)\n';
    const doc = {
      type: 'doc',
      content: [
        {
          type: 'codeRun',
          attrs: {
            codeId: 'c1',
            title: 'Schleife',
            language: 'python',
            code,
            stdin: 'Anna\n3',
            settings: { readerEdit: false, lineNumbers: true, timeLimitSec: 10, hideCode: true },
            task: { instruction: 'Zähle', expectedOutput: '<b> 0', compare: 'contains' },
          },
        },
      ],
    };
    const html = jsonToHtml(doc as any);
    expect(html).toContain('data-type="codeRun"');
    expect(html).toContain('class="language-python"');
    const back = htmlToJson(html) as any;
    const node = back.content[0];
    expect(node.type).toBe('codeRun');
    expect(node.attrs.code).toBe(code);
    expect(node.attrs.title).toBe('Schleife');
    expect(node.attrs.stdin).toBe('Anna\n3');
    expect(node.attrs.settings.hideCode).toBe(true);
    expect(node.attrs.task.expectedOutput).toBe('<b> 0');
    expect(jsonToText(doc as any)).toContain('print("<b>", i)');
  });
});
