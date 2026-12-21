import { parseFragment, type DefaultTreeAdapterMap } from 'parse5';

export type ExerciseValidation = {
  kind: 'html';
  elements: Array<{ tag: string; textIncludes?: string; requireClosingTag?: boolean }>;
};
type Node = DefaultTreeAdapterMap['childNode'];
type Element = DefaultTreeAdapterMap['element'];

function elementsIn(nodes: Node[]): Element[] {
  const result: Element[] = [];
  const pending = [...nodes];
  while (pending.length) {
    const node = pending.pop()!;
    if ('tagName' in node) {
      result.push(node);
      for (const child of node.childNodes) pending.push(child);
    }
  }
  return result;
}

function visibleText(node: Element): string {
  const parts: string[] = [];
  const pending: Node[] = [node];
  while (pending.length) {
    const child = pending.pop()!;
    if (child.nodeName === '#text' && 'value' in child) parts.push(child.value);
    else if ('tagName' in child && !['script', 'style', 'template'].includes(child.tagName)) {
      // Stack traversal preserves document order without recursive calls on deeply nested markup.
      for (let i = child.childNodes.length - 1; i >= 0; i--) pending.push(child.childNodes[i]);
    }
  }
  return parts.join(''); // HTML comments are not learner-visible text.
}

/** Optional HTML rules check actual parsed elements; other requirements remain simple text checks. */
export function checkExercise(required: readonly string[], code: string, validation?: ExerciseValidation): { passed: boolean; missing: string[] } {
  const text = code.toLowerCase();
  const rules = validation?.kind === 'html' ? validation.elements : [];
  const missing = required.filter((item) => {
    const token = item.toLowerCase();
    const tag = /^<(\/)?([a-z][a-z0-9-]*)>$/.exec(token);
    // A structural rule is stronger than an exact substring (and allows attributes).
    if (tag && rules.some((rule) => rule.tag === tag[2] && (!tag[1] || rule.requireClosingTag))) return false;
    if (rules.some((rule) => rule.textIncludes?.toLowerCase() === token)) return false;
    return !text.includes(token);
  });

  if (rules.length) {
    // parse5 is an inert parser; it does not run code or fetch resources.
    const root = parseFragment(code, { sourceCodeLocationInfo: true });
    const nodes = elementsIn(root.childNodes);
    for (const rule of rules) {
      const found = nodes.some((node) => node.tagName === rule.tag &&
        (!rule.requireClosingTag || !!node.sourceCodeLocation?.endTag) &&
        (!rule.textIncludes || visibleText(node).toLowerCase().includes(rule.textIncludes.toLowerCase())));
      if (!found) {
        const textHint = rule.textIncludes ? ` containing “${rule.textIncludes}”` : '';
        const closingHint = rule.requireClosingTag ? ` with a closing </${rule.tag}> tag` : '';
        missing.push(`<${rule.tag}> element${textHint}${closingHint}`);
      }
    }
  }
  return { passed: missing.length === 0, missing };
}
