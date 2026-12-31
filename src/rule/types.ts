export type Fact = string[];
export interface Atom {
  rel: string;
  args: string[][];
}
export type Guard = Array<[string, string[][]]>;
export interface Rule {
  body: Atom[];
  head: Atom | null;
  guards: Guard[];
}
export type Key = [string, string];
export interface At {
  path: string;
  line: number | null;
}
export interface Match {
  rule: Key;
  premises: Fact[][];
  expected: Fact | null;
}
export interface Proof {
  steps: Array<{ rule: Key; fact: Fact; via: number[][] }>;
  rule: Key;
  via: number[][];
}
export interface Known {
  id: string;
  reason: string;
  broken?: Match;
  contradiction?: Proof;
  setAside?: Key;
}

export interface Notice {
  code: string;
  message: string;
  at: At | null;
  rule: Key | null;
}
export interface Issue extends Notice {
  record: Pick<Known, 'id' | 'reason'> | null;
}

export type Excuse = Pick<Known, 'id' | 'reason'>;
type Conflict = {
  code: 'contradiction';
  phase: 'full' | 'remaining';
  proof: Proof;
  known: Excuse | null;
};
type Broken = {
  code: 'forbidden' | 'loop' | 'missing-head';
  match: Match;
  evidence: Evidence[];
  known: Excuse | null;
};
export type Finding = Issue | Conflict | Broken;

export interface Evidence {
  fact: Fact;
  locations: At[];
}
export interface Report {
  schemaVersion: 2;
  command: 'check';
  base: string | null;
  replacement: string;
  exitCode: number;
  documents: Array<{
    path: string;
    status: string | null;
    number: string | null;
    active: boolean;
    scope: string[];
    covered: boolean;
    unchecked: string[];
  }>;
  rules: Array<{
    key: Key;
    expression: string;
    states: string;
    line: number;
    quoteLines: number[];
    state: string;
    relations: string[];
    forcedMatch: boolean | null;
  }>;
  findings: Finding[];
  suspended: Array<{ rule: Key; known: Excuse; proof: Proof }>;
  warnings: Notice[];
  unseen: Array<{ at: At; expression: string }>;
  changes: {
    paths: string[];
    affected: Key[];
    manual: Array<{ path: string; sentence: string }>;
    introduced: number[];
    existing: number[];
    unclassified: number[];
  } | null;
}
export interface Config {
  decisions: string[];
  vocabulary?: Record<string, Record<string, string>>;
  replacement: 'partial' | 'whole';
  sources: {
    file?: true;
    suffix?: true;
    tests?: { include: string[] };
    syntax?: { include: string[] };
    configuration?: { include: string[] };
    depends?: true;
    imports?: { include: string[] };
    command?: { argv: string[]; relations: Record<string, number> };
  };
}
