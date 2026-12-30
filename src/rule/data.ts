import {
  LineCounter,
  parseDocument,
  visit,
  isAlias,
  isScalar,
  isNode,
} from 'yaml';

/**
 * Decode a single document while retaining positions and rejecting aliases.
 * @param text UTF-8 document contents
 * @param json Require strict JSON syntax before checking duplicate keys
 * @returns Decoded value and source line lookup
 */
export function data(
  text: string,
  json = false,
): { value: unknown; line: (path: Array<number | string>) => number } {
  if (json) {
    JSON.parse(text);
  }
  const lineCounter = new LineCounter();
  const doc = parseDocument(text, { lineCounter, uniqueKeys: true });
  if (doc.errors.length > 0 || doc.warnings.length > 0) {
    throw new Error(String([...doc.errors, ...doc.warnings][0]));
  }
  visit(doc, (key, node) => {
    if (
      isAlias(node) ||
      (isNode(node) && (node.tag || node.anchor)) ||
      (key === 'key' &&
        (!isScalar(node) ||
          typeof node.value !== 'string' ||
          node.value === '<<'))
    ) {
      throw new Error('Invalid key, tag or alias');
    }
  });

  return {
    value: json ? JSON.parse(text) : doc.toJS(),
    line: (path: Array<number | string>) => {
      const node = doc.getIn(path, true);

      return isNode(node) && node.range
        ? lineCounter.linePos(node.range[0]).line
        : 1;
    },
  };
}
