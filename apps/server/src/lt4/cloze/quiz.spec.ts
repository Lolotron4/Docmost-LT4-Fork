// LT4-Fork: Tests für Auswahlfragen (Auswertung + HTML ohne Lösungen).
import {
  decodeQuizSelection,
  encodeQuizSelection,
  isQuizQuestionCorrect,
  normalizeQuizQuestions,
  scoreQuiz,
  shuffleQuizOptions,
} from '@docmost/editor-ext';
import { jsonToHtml, htmlToJson } from '../../collaboration/collaboration.util';

const questions = normalizeQuizQuestions([
  {
    id: 'q1',
    text: 'Hauptstadt von Frankreich?',
    multiple: false,
    options: [
      { id: 'a', text: 'Paris', correct: true },
      { id: 'b', text: 'Lyon', correct: false },
    ],
  },
  {
    id: 'q2',
    text: 'Primzahlen?',
    multiple: true,
    options: [
      { id: 'a', text: '2', correct: true },
      { id: 'b', text: '4', correct: false },
      { id: 'c', text: '7', correct: true },
      { id: 'd', text: '', correct: true }, // leere Zeile zählt nicht
    ],
  },
]);

describe('Auswahlfragen', () => {
  it('wertet Single und Multiple Choice aus', () => {
    expect(isQuizQuestionCorrect(questions[0], ['a'])).toBe(true);
    expect(isQuizQuestionCorrect(questions[0], ['b'])).toBe(false);
    expect(isQuizQuestionCorrect(questions[1], ['a', 'c'])).toBe(true);
    expect(isQuizQuestionCorrect(questions[1], ['a'])).toBe(false);
    expect(isQuizQuestionCorrect(questions[1], ['a', 'b', 'c'])).toBe(false);
    expect(isQuizQuestionCorrect(questions[1], [])).toBe(false);
  });

  it('kodiert Antworten und rechnet Punkte', () => {
    const encoded = encodeQuizSelection({ q1: ['a'], q2: ['c', 'a'] });
    expect(encoded).toEqual(['q1=a', 'q2=c,a']);
    expect(decodeQuizSelection(encoded)).toEqual({ q1: ['a'], q2: ['c', 'a'] });
    expect(scoreQuiz(questions, encoded)).toEqual({
      correct: 2,
      total: 2,
      filled: 2,
      results: [true, true],
    });
    expect(scoreQuiz(questions, ['q2=b', 'kaputt', 'q9=a'])).toEqual({
      correct: 0,
      total: 2,
      filled: 1,
      results: [false, false],
    });
  });

  it('mischt stabil', () => {
    const list = [1, 2, 3, 4, 5, 6];
    expect(shuffleQuizOptions(list, 'x')).toEqual(shuffleQuizOptions(list, 'x'));
    expect([...shuffleQuizOptions(list, 'x')].sort()).toEqual(list);
  });

  it('übersteht HTML hin und zurück, ohne Lösungen im Text', () => {
    const doc = {
      type: 'doc',
      content: [
        {
          type: 'quiz',
          attrs: { quizId: 'id-1', title: 'Test', questions, saveMode: 'group', groupIds: ['g1'] },
        },
      ],
    };
    const html = jsonToHtml(doc);
    expect(html).toContain('data-type="quiz"');
    expect(html).toContain('☐ A) Paris');
    const back = htmlToJson(html) as any;
    const node = back.content[0];
    expect(node.type).toBe('quiz');
    expect(node.attrs.quizId).toBe('id-1');
    expect(node.attrs.saveMode).toBe('group');
    expect(node.attrs.groupIds).toEqual(['g1']);
    expect(node.attrs.questions[1].options.filter((o: any) => o.correct).map((o: any) => o.text)).toEqual(['2', '7', '']);
  });
});
