import { parseFragment, type DefaultTreeAdapterMap } from 'parse5';
import * as cssTree from 'css-tree';

export type ExerciseValidation =
  | { kind: 'html'; elements: Array<{ tag: string; textIncludes?: string; requireClosingTag?: boolean }> }
  | { kind: 'css'; declarations: Array<{ selector: string; property: string; value: string }> };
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

type CssRequirement = Extract<ExerciseValidation, { kind: 'css' }>['declarations'][number];

/** Check top-level rules in real style elements without attaching CSS to the page or loading resources. */
function hasCssDeclaration(nodes: Element[], required: CssRequirement): boolean {
  for (const node of nodes) {
    if (node.tagName !== 'style') continue;
    const source = node.childNodes.map((child) => child.nodeName === '#text' && 'value' in child ? child.value : '').join('');
    let invalid = false;
    try {
      const sheet = cssTree.parse(source, { context: 'stylesheet', onParseError: () => { invalid = true; } });
      let found = false;
      if (sheet.type !== 'StyleSheet') continue;
      sheet.children.forEach((rule) => {
        if (rule.type !== 'Rule' || rule.prelude?.type !== 'SelectorList') return;
        let matchesSelector = false;
        rule.prelude.children.forEach((selector) => {
          if (cssTree.generate(selector).toLowerCase() === required.selector.toLowerCase()) matchesSelector = true;
        });
        if (!matchesSelector) return;
        rule.block.children.forEach((decl) => {
          if (decl.type === 'Declaration' && decl.property.toLowerCase() === required.property.toLowerCase() &&
              cssTree.generate(decl.value).toLowerCase() === required.value.toLowerCase()) found = true;
        });
      });
      if (!invalid && found) return true;
    } catch { /* Invalid CSS should not pass the exercise. */ }
  }
  return false;
}

/** Optional structural rules check parsed content; other requirements remain simple text checks. */
export function checkExercise(required: readonly string[], code: string, validation?: ExerciseValidation): { passed: boolean; missing: string[] } {
  const text = code.toLowerCase();
  const rules = validation?.kind === 'html' ? validation.elements : [];
  const cssRules = validation?.kind === 'css' ? validation.declarations : [];
  const missing = required.filter((item) => {
    const token = item.toLowerCase();
    const tag = /^<(\/)?([a-z][a-z0-9-]*)>$/.exec(token);
    // A structural rule is stronger than an exact substring (and allows attributes).
    if (tag && rules.some((rule) => rule.tag === tag[2] && (!tag[1] || rule.requireClosingTag))) return false;
    if (rules.some((rule) => rule.textIncludes?.toLowerCase() === token)) return false;
    if (cssRules.some((rule) => [rule.selector, rule.property, rule.value].some((part) => part.toLowerCase() === token))) return false;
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
  if (cssRules.length) {
    const nodes = elementsIn(parseFragment(code).childNodes);
    for (const rule of cssRules) {
      if (!hasCssDeclaration(nodes, rule)) missing.push(`${rule.selector} { ${rule.property}: ${rule.value}; }`);
    }
  }
  return { passed: missing.length === 0, missing };
}
