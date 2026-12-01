/**
 * The review bar sizes its decision control (`.ib-rv-decide`) to one row
 * height, but DecisionControl renders its menu and note composer inside that
 * same span. A rule that sizes every descendant `button` there squashes the
 * two-line menu rows to the bar's 28/36 px, so the title and subtitle spill
 * out above and below each row.
 *
 * What this catches: an inbox.css rule that gives a bare descendant `button`
 * of `.ib-rv-decide` a height. Direct children (`> button`) and the split
 * button's own segments (`[data-decision-primary]`, `[data-decision-caret]`)
 * are the bar's buttons and may be sized.
 */
import { describe, expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const CODE = readFileSync(join(import.meta.dir, '..', 'inbox.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, ' ');

/** Every innermost `selector { declarations }` rule, @media blocks included. */
function rules(code: string): { selector: string; body: string }[] {
  const out: { selector: string; body: string }[] = [];
  const re = /([^{}]+)\{([^{}]*)\}/g;
  for (let m = re.exec(code); m; m = re.exec(code)) out.push({ selector: m[1]!.trim(), body: m[2]! });
  return out;
}

/** A descendant `button` of `.ib-rv-decide` with nothing narrowing it to the bar's own buttons. */
const UNSCOPED = /\.ib-rv-decide\s+button(?![\w:[.-])/;

describe('the review bar sizes its decision buttons, never the decision menu rows', () => {
  test('no rule gives every button inside .ib-rv-decide a height', () => {
    const offenders = rules(CODE)
      .filter(({ body }) => /(^|[;\s])(min-|max-)?(height|block-size)\s*:/.test(body))
      .flatMap(({ selector }) => selector.split(',').map((s) => s.trim()))
      .filter((s) => UNSCOPED.test(s));
    expect(offenders).toEqual([]);
  });

  test('the bar still sizes the split button segments', () => {
    const sized = rules(CODE).some(({ selector, body }) =>
      /\.ib-rv-decide\s+button:where\(\[data-decision-primary\], \[data-decision-caret\]\)/.test(selector)
      && /height:\s*var\(--ib-prp-h\)/.test(body));
    expect(sized).toBe(true);
  });
});
