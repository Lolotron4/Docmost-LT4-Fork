// LT4-Fork: eigenständige Implementierung (AGPL-3.0). Kein Docmost-Enterprise-Code.
import api from "@/lib/api-client";
import { useQuery } from "@tanstack/react-query";

export type GradeMode = "person" | "group" | "shared" | "none";
export type GradeScaleStep = { label: string; min: number };

export interface IGradeSpace {
  id: string;
  name: string | null;
  slug: string;
  logo: string | null;
  isPersonal: boolean;
}

export interface IGradeBlock {
  key: string;
  source: string;
  type: string;
  blockId: string;
  pageId: string;
  title: string;
  mode: GradeMode;
  groupIds: string[];
  maxPoints: number;
}

export interface IGradePage {
  id: string;
  title: string | null;
  icon: string | null;
  slugId: string;
  parentPageId: string | null;
  position: string | null;
  ancestorIds: string[];
  hasBlocks: boolean;
}

export interface IGradePerson {
  id: string;
  name: string | null;
  avatarUrl: string | null;
  deactivated: boolean;
  spaceRole: string | null;
  groupIds: string[];
}

export interface IGradeGroup {
  id: string;
  name: string;
  memberIds: string[];
  isSpaceMember: boolean;
}

export interface IGradeResult {
  blockKey: string;
  scopeKey: string;
  points: number | null;
  maxPoints: number | null;
  updatedAt: string | null;
}

export interface IGradeOverview {
  space: { id: string; name: string | null; slug: string; logo: string | null };
  canSeeAll: boolean;
  hiddenPages: number;
  scale: GradeScaleStep[];
  scaleIsDefault: boolean;
  pages: IGradePage[];
  blocks: IGradeBlock[];
  people: IGradePerson[];
  groups: IGradeGroup[];
  results: IGradeResult[];
}

async function post<T>(url: string, body?: unknown): Promise<T> {
  const req = await api.post<T>(url, body);
  return req.data;
}

export const getGradeSpaces = () =>
  post<{ canSeeAll: boolean; items: IGradeSpace[] }>("/grades/spaces");

export const getGradeOverview = (spaceId: string) =>
  post<IGradeOverview>("/grades/overview", { spaceId });

export const saveGradeScale = (spaceId: string, scale: GradeScaleStep[] | null) =>
  post<{ scale: GradeScaleStep[]; scaleIsDefault: boolean }>("/grades/scale", { spaceId, scale });

export const gradeSpacesKey = ["lt4-grade-spaces"];
export const gradeOverviewKey = (spaceId: string | null) => ["lt4-grade-overview", spaceId];

export function useGradeSpaces() {
  return useQuery({
    queryKey: gradeSpacesKey,
    queryFn: getGradeSpaces,
    staleTime: 5 * 60 * 1000,
  });
}
