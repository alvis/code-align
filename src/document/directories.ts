interface Ban {
  when: string;
  then: 'never';
  unless?: { folder: string[] };
}

const literal = (path: string): boolean =>
  path
    .split('/')
    .every((p) => /^[a-z0-9._@=-]+$/i.test(p) && p !== '.' && p !== '..');

const forbid = (folder: string): Ban => ({
  when: 'file(' + folder + '/{leaf}/**)',
  then: 'never',
});

/**
 * Recognize explicit instructions about folders with tracked descendants.
 * Keep the sentence under manual review as it may have other requirements.
 * @param sentence Original rendered text
 * @param previous Immediately preceding sentence in the same paragraph
 * @returns A structural consequence or no proposal
 */
export function directoryBan(sentence: string, previous: string): Ban | null {
  if (
    /\b(?:unless|except|if|when|but|excluding|apart from)\b/i.test(sentence)
  ) {
    return null;
  }
  const root =
    /^no (?:checkout|repository|project) (?:holds|contains|may contain) an? `([^`]+)\/` (?:folder|directory)(?:, no .+)?\.$/i.exec(
      sentence,
    );
  if (root && literal(root[1]!)) {
    return forbid(root[1]!);
  }
  const walk =
    /^walk `([^`]+)\/` and flag (?:any|every|each) (?:folder|directory) named `([^/`]+)`(?: \(or any other [^()]+\))?\.$/i.exec(
      sentence,
    );
  if (walk && literal(walk[1]!) && literal(walk[2]!)) {
    return forbid(walk[1]! + '/**/' + walk[2]!);
  }

  const closed =
    /^the (?:allowed|permitted) (?:subfolders|subdirectories) are a closed set: (`[^/`]+\/`(?:, `[^/`]+\/`)+)\.$/i.exec(
      sentence,
    );
  const parent = /^`([^`]+)\/` is (?:organized|organised) by [^`]+\.$/i.exec(
    previous,
  );
  if (!closed || !parent || !literal(parent[1]!)) {
    return null;
  }
  const suffixLength = '/`'.length;
  const names = closed[1]!
    .split(', ')
    .map((name) => name.slice(1, -suffixLength));

  return names.every(literal)
    ? { ...forbid(parent[1]! + '/{folder}'), unless: { folder: names } }
    : null;
}
