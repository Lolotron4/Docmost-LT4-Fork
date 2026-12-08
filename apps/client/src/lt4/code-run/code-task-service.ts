// LT4-Fork: eigenständige Implementierung (AGPL-3.0). Kein Docmost-Enterprise-Code.
// Programmieraufgaben: API zum Server (nur Web).
import api from "@/lib/api-client";
import type {
  CodeRunLanguage,
  CodeTaskHidden,
  CodeTaskSecret,
  CodeTaskStatus,
  CodeTestResult,
} from "@docmost/editor-ext";
import type { CodeTaskServerApi, GroupRef } from "./code-task-types";
import { getClozeGroups } from "../cloze/cloze-service";

export type CodeTaskScope = "person" | "group";

export interface ICodeSubmission {
  codeId: string;
  scopeKey: string;
  language: CodeRunLanguage;
  code: string;
  status: CodeTaskStatus;
  submittedAt: string | null;
  selfResults: CodeTestResult[] | null;
  results: CodeTestResult[] | null;
  autoPoints: number | null;
  checkedAt: string | null;
  points: number | null;
  maxPoints: number | null;
  feedback: string | null;
  gradedAt: string | null;
  gradedByName: string | null;
  updatedAt: string;
  updatedByName: string | null;
}

export interface ICodeSubmissionRow extends ICodeSubmission {
  kind: CodeTaskScope;
  label: string | null;
  avatarUrl: string | null;
}

export interface ICodeTaskResults {
  found: boolean;
  mode: CodeTaskScope;
  title: string;
  language: CodeRunLanguage;
  maxPoints: number;
  hiddenReadable: boolean;
  rows: ICodeSubmissionRow[];
  missing: { id: string; name: string | null }[];
}

async function post<T>(url: string, body?: unknown): Promise<T> {
  const req = await api.post<T>(url, body);
  return req.data;
}

export const getMyCodeSubmissions = (pageId: string) =>
  post<{ canEdit: boolean; groups: GroupRef[]; toCheck: Record<string, number>; items: ICodeSubmission[] }>(
    "/code-task/mine",
    { pageId },
  );

export const saveCodeSubmission = (data: {
  pageId: string;
  codeId: string;
  scope: CodeTaskScope;
  groupId?: string | null;
  language: CodeRunLanguage;
  code: string;
  selfResults?: CodeTestResult[];
  submit?: boolean;
}) =>
  post<ICodeSubmission>("/code-task/save", data).then((r) => {
    if (data.submit && typeof window !== "undefined") {
      window.dispatchEvent(new CustomEvent("lt4:answers-saved", { detail: { pageId: data.pageId } }));
    }
    return r;
  });

export const withdrawCodeSubmission = (data: { pageId: string; codeId: string; scope: CodeTaskScope; groupId?: string | null }) =>
  post<ICodeSubmission>("/code-task/withdraw", data);

export const gradeCodeSubmission = (data: {
  pageId: string;
  codeId: string;
  scopeKey: string;
  action: "check" | "grade" | "return" | "reopen" | "comment";
  code?: string;
  results?: CodeTestResult[];
  points?: number | null;
  feedback?: string | null;
  notify?: boolean;
}) => post<ICodeSubmission>("/code-task/grade", data);

export const resetCodeSubmission = (data: { pageId: string; codeId: string; scopeKey: string }) =>
  post<{ success: boolean }>("/code-task/reset", data);

export const getCodeTaskResults = (pageId: string, codeId: string) =>
  post<ICodeTaskResults>("/code-task/results", { pageId, codeId });

export const codeTaskMineKey = (pageId: string) => ["lt4-code-task-mine", pageId];
export const codeTaskResultsKey = (pageId: string, codeId: string) => ["lt4-code-task-results", pageId, codeId];

/** Server-Anbindung für den (mit der App geteilten) Code-Block. */
export function createCodeTaskServerApi(pageId: string): CodeTaskServerApi {
  return {
    seal: (secret: CodeTaskSecret) => post<CodeTaskHidden>("/code-task/seal", { pageId, secret }),
    unseal: (codeId: string, sealed: string) =>
      post<CodeTaskSecret & { unreadable?: boolean }>("/code-task/unseal", { pageId, codeId, sealed }).then((r) => {
        if (r.unreadable) throw new Error("unreadable");
        return { tests: r.tests ?? [], solution: r.solution ?? "" };
      }),
    loadGroups: () => getClozeGroups(),
  };
}

export const CODE_STATUS_INFO: Record<CodeTaskStatus, { label: string; color: string }> = {
  draft: { label: "Draft", color: "gray" },
  submitted: { label: "Submitted", color: "blue" },
  returned: { label: "In revision", color: "orange" },
  graded: { label: "Graded", color: "green" },
};
