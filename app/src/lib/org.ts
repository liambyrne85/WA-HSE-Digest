import type { DirectoryEntry } from './types';

/** Everyone below a person in the reporting line (mirrors team_ids() in the database). */
export function teamOf(people: Pick<DirectoryEntry, 'id' | 'manager_id'>[], uid: string | null | undefined): string[] {
  if (!uid) return [];
  const out: string[] = [];
  let frontier = [uid];
  for (let depth = 0; depth < 25 && frontier.length; depth += 1) {
    frontier = people.filter((p) => p.manager_id && frontier.includes(p.manager_id) && p.id !== uid && !out.includes(p.id)).map((p) => p.id);
    out.push(...frontier);
  }
  return out;
}

export function directReports<T extends Pick<DirectoryEntry, 'manager_id'>>(people: T[], uid: string | null | undefined): T[] {
  return uid ? people.filter((p) => p.manager_id === uid) : [];
}

/** The chain above a person, nearest first. */
export function reportingLine<T extends Pick<DirectoryEntry, 'id' | 'manager_id'>>(people: T[], uid: string | null | undefined): T[] {
  const out: T[] = [];
  let cur = people.find((p) => p.id === uid);
  for (let i = 0; i < 25 && cur?.manager_id; i += 1) {
    const next = people.find((p) => p.id === cur!.manager_id);
    if (!next || out.includes(next)) break;
    out.push(next);
    cur = next;
  }
  return out;
}
