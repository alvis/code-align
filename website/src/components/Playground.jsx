import React, { useState, useMemo } from 'react';
import Link from '@docusaurus/Link';
import { Icon, Copy } from './Actions';
import { convert } from '../proof/convert.mjs';
const req = 'Every package with an entry point must have a guide.';
const pos = 'A package named search must be allowed to have an entry point.';
const ban = 'No package may have a guide.';
const entry = ['file', 'packages/search/index.ts'],
  guide = ['file', 'docs/search/index.md'];
const edge = ['imports', 'src/cli/run.ts', 'src/adapters/http.ts'];
const samples = [
  ['Conflict', [req, pos, ban], []],
  ['Missing guide', [req, pos], [entry]],
  ['Forbidden import', ['Files in src/cli must not import from src/adapters.'], [edge]],
];
const facts = [entry, guide, edge];
function Lens({ text }) {
  return (
    <pre className="sourcecode" tabIndex={0} aria-label="Generated source">
      <code>
        {text
          .split(
            /("[^\n"]*"|--[^\n]*|\b(?:theorem|def|inductive|where|by|exact|some|none|have|abbrev|structure|deriving|open|when|then|never|possible)\b|\b(?:Fact|Rule|List|String|entry|guide|Type|Repr)\b)/g,
          )
          .map((s, i) =>
            i % 2 ? (
              <span
                key={i}
                className={
                  s.startsWith('"')
                    ? 'str'
                    : s.startsWith('--')
                      ? 'cm'
                      : /^(?:[A-Z]|entry|guide)/.test(s)
                        ? 'type'
                        : 'kw'
                }
              >
                {s}
              </span>
            ) : (
              s
            ),
          )}
      </code>
    </pre>
  );
}
function download(program) {
  const url = URL.createObjectURL(new Blob([program], { type: 'text/plain;charset=utf-8' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = 'Decision.lean';
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 8000);
}
export default function Playground() {
  const [index, choose] = useState(0);
  const [value, update] = useState(samples[0][1].join('\n'));
  const [observed, observe] = useState([]);
  const [tab, show] = useState(0);
  const [full, expand] = useState(false);
  function select(i) {
    choose(i);
    update(samples[i][1].join('\n'));
    observe(samples[i][2]);
    expand(false);
  }
  const result = useMemo(
    () => convert(value.split(/\n+|(?<=\.)\s+/u), observed),
    [value, observed],
  );
  const review = result.unsupported.length > 0;
  const blocked = review || !!result.error;
  const rules = result.rules
    .map((r) =>
      r.possible ? 'possible   ' + r.possible : 'when   ' + r.when + '\nthen   ' + r.then,
    )
    .join('\n\n');
  const shown = tab === 1 ? rules : full ? result.program : result.snippet;
  const noData = !!result.error || !value.trim();
  const issue = result.issues[0],
    conflict = result.conflicts[0];
  const message = review
    ? 'Unrecognized sentence · ' + result.unsupported[0]
    : noData
      ? result.error
      : result.conflict
        ? conflict.fact.slice(1).join(' → ') + ' is both required and forbidden.'
        : result.broken
          ? issue.missing
            ? 'Missing ' + issue.missing[1]
            : 'Forbidden ' + issue.fact.slice(1).join(' → ')
          : result.required.length
            ? 'The selected facts satisfy these checks.'
            : 'No violations in this sample. No facts were required to stay possible.';
  return (
    <section id="playground" className="section wrap lab">
      <div className="intro" data-in="">
        <div>
          <div className="kicker">
            <span>01</span> Playground
          </div>
          <h2>
            From English to <em>Lean.</em>
          </h2>
        </div>
        <p>
          Edit a sentence. Code-align generates the checks and the Lean program automatically. Try
          removing the last sentence to resolve the conflict.
        </p>
      </div>
      <div className="workshop" data-in="">
        <div className="presets" role="group" aria-label="Example">
          {samples.map(([name], i) => (
            <button key={name} aria-pressed={i === index} onClick={() => select(i)}>
              {name}
            </button>
          ))}
          <button
            className="reset"
            aria-label="Reset example"
            title="Reset example"
            onClick={() => select(index)}
          >
            <Icon name="redo" size={15} /> <span>Reset</span>
          </button>
        </div>
        <div className="window">
          <div className="editor">
            <div className="windowbar">
              <Icon name="file" size={16} />
              <label htmlFor="sentences">Decisions.md</label>
              <span className="edit">Editable</span>
            </div>
            <textarea
              id="sentences"
              value={value}
              spellCheck="false"
              onChange={(e) => update(e.target.value)}
              maxLength={3800}
              aria-describedby="try-help"
              placeholder="Enter a supported decision…"
            />
            <fieldset className="factbox">
              <legend>Observed in the repository</legend>
              {facts.map((f, i) => (
                <label key={i}>
                  <input
                    type="checkbox"
                    checked={observed.includes(f)}
                    onChange={(e) =>
                      observe(e.target.checked ? [...observed, f] : observed.filter((x) => x !== f))
                    }
                  />
                  <span>{f.slice(1).join(' → ')}</span>
                </label>
              ))}
            </fieldset>
          </div>
          <div className="emitter">
            <Icon name="forward" size={19} />
          </div>
          <div className="output">
            <div className="windowbar">
              <button aria-pressed={tab === 0} onClick={() => show(0)}>
                Decision.lean
              </button>
              <button aria-pressed={tab === 1} onClick={() => show(1)}>
                Checks
              </button>
              {!!shown && !blocked && (
                <Copy
                  label={tab ? 'Copy checks' : 'Copy Lean program'}
                  value={tab ? rules : result.program}
                />
              )}
            </div>
            <div className="listing" key={index + ':' + tab + ':' + full}>
              {noData ? (
                <p>
                  {review
                    ? 'This sentence needs review. Try an example above to see the supported wording.'
                    : result.error}
                </p>
              ) : (
                <Lens text={shown} />
              )}
            </div>
            <div className="savebar">
              {!tab && !noData && (
                <button onClick={() => expand(!full)}>
                  {full ? 'Show excerpt' : 'Full program'}
                </button>
              )}
              <button className="save" disabled={blocked} onClick={() => download(result.program)}>
                <svg
                  viewBox="0 0 20 20"
                  width="16"
                  height="16"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.6"
                  aria-hidden="true"
                >
                  <path d="M10 2v11m-5-5 5 5 5-5M2 13v4h16v-4" />
                </svg>
                Download .lean
              </button>
            </div>
          </div>
        </div>
        <div
          className={
            'verdict ' + (blocked ? 'review' : result.conflict || result.broken ? 'fault' : 'ok')
          }
          role="status"
        >
          <i />
          <strong>
            {blocked
              ? 'Review needed'
              : result.conflict
                ? 'Contradiction'
                : result.broken
                  ? 'Broken rule'
                  : 'Checks passed'}
          </strong>
          <span>{message}</span>
          {!blocked && (
            <small>
              {result.conflicts.length} {result.conflicts.length === 1 ? 'conflict' : 'conflicts'} ·{' '}
              {result.issues.length} {result.issues.length === 1 ? 'violation' : 'violations'}
            </small>
          )}
        </div>
      </div>
      <div className="notes" id="try-help">
        <div>
          <details>
            <summary>How are words mapped to files?</summary>
            <p>
              This example maps “entry point” to <code>packages/&#123;name&#125;/index.ts</code> and
              “guide” to <code>docs/&#123;name&#125;/index.md</code>. A project sets its vocabulary
              once. Unsupported sentences need review.
            </p>
            <Link to="/docs/rules/">Supported sentences →</Link>
          </details>
        </div>
        <p>
          Preview runs in JavaScript. Verify the program with <code>lean Decision.lean</code>.
        </p>
      </div>
    </section>
  );
}
