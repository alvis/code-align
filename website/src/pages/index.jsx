import React, { useEffect, useRef, useState } from 'react';
import Link from '@docusaurus/Link';
import Layout from '@theme/Layout';
import useBrokenLinks from '@docusaurus/useBrokenLinks';
import { Copy, Film, Icon } from '../components/Actions';
import { Prism, Tide, Bands } from '../components/Optics';
import Playground from '../components/Playground';
import fail from '../data/fail.json';
import pass from '../data/pass.json';
import imports from '../data/imports.json';

const stages = [
  [
    'Possible',
    'Allow the search package.',
    'The team wants to keep a search entry point possible, even if the repository is empty.',
    'packages/search/index.ts',
  ],
  [
    'Required',
    'Follow the requirement.',
    'The package decision means every entry point needs a guide. Search now needs one too.',
    'docs/search/index.md',
  ],
  [
    'Forbidden',
    'Find the contradiction.',
    'A second decision bans every guide. The same file is required and forbidden. Changing code alone can never fix that.',
    'docs/search/index.md',
  ],
];
function Reasoning() {
  const [at, set] = useState(2);
  return (
    <section id="how-it-works" className="logic wrap section">
      <div data-in="">
        <div className="kicker">
          <span>02</span> How it works
        </div>
        <h2>
          Trace a <em>contradiction.</em>
        </h2>
        <p>
          Start with everything that must remain possible. Add what each decision requires until
          nothing changes. If a ban applies, you have a proof.
        </p>
        <Link className="textlink" to="/docs/lean/">
          Explore the Lean proof <Icon name="forward" size={17} />
        </Link>
      </div>
      <div className="steps" data-in="">
        {stages.map(([verb, title, desc, path], i) => (
          <button
            key={i}
            className={'step s' + i}
            aria-expanded={i === at}
            onClick={() => set(at === i ? -1 : i)}
          >
            <span className="branch-icon">
              <Icon name={['file', 'pass', 'cross'][i]} size={20} />
            </span>
            <span className="nodeLabel">
              {verb}
              <strong>{path}</strong>
            </span>
            <span className="stepIcon" aria-hidden="true">
              {at === i ? '−' : '+'}
            </span>
            <span className="desc" aria-hidden={at !== i}>
              <span>
                <b>{title}</b> {desc}
              </span>
            </span>
          </button>
        ))}
      </div>
    </section>
  );
}
function Review() {
  const [fixed, fix] = useState(false),
    [mode, set] = useState(0);
  const report = mode ? imports : fixed ? pass : fail;
  const error = report.findings[0];
  const fact = error?.evidence?.[0] || fail.findings[0].evidence[0];
  const source =
    report.rules.find((r) => r.key[1] === (error || fail.findings[0]).match.rule[1]) ||
    report.rules[0];
  const command = 'code-align check --base main';
  return (
    <section className="review-section section wrap">
      <div className="terminal" data-in="">
        <div className="t-header">
          <div>
            <Icon name="branch" size={17} /> Sample pull request
          </div>
          <Copy value={command} />
        </div>
        <div className="t-content">
          <div className="prompt">
            <i>$</i> {command}
          </div>
          <div
            key={mode + ':' + fixed}
            className={'outcome ' + (error ? 'fault' : 'ok')}
            role="status"
          >
            <strong>
              <Icon name={error ? 'cross' : 'pass'} size={17} />
              {error ? 'Check failed' : 'Check passed'}
            </strong>
            <div className="origin">
              {source.key[0]} · line {source.line}
            </div>
            <p>“{source.states}”</p>
            <div className="evidence-line">
              {fact.locations[0].path}
              {mode ? ':' + fact.locations[0].line : ''}
            </div>
            <div className="finding">
              {mode
                ? 'Imports ' + fact.fact[2]
                : (error ? 'Missing ' : 'Found ') + fail.findings[0].match.expected[1]}
            </div>
          </div>
        </div>
        <div className="t-footer">
          <span>
            Exit {report.exitCode} · {report.changes.introduced.length} new
          </span>
          {mode ? (
            <button onClick={() => set(0)}>
              Back to guide <Icon name="redo" size={14} />
            </button>
          ) : (
            <button className="restore" onClick={() => fix(!fixed)}>
              {fixed ? 'Remove guide' : 'Restore guide'}
              <Icon name={fixed ? 'line' : 'redo'} size={15} />
            </button>
          )}
        </div>
      </div>
      <div data-in="">
        <div className="kicker">
          <span>03</span> Pull requests
        </div>
        <h2>
          Catch the <em>change.</em>
        </h2>
        <p>
          A pull request can delete a guide without touching the package that needs it. Code-align
          checks the whole repository and shows what changed against your base branch.
        </p>
        <div className="compare" role="group" aria-label="Recorded CLI example">
          {['Package guide', 'Forbidden import'].map((s, i) => (
            <button key={s} aria-pressed={i === mode} onClick={() => set(i)}>
              {s}
            </button>
          ))}
        </div>
        <Link className="textlink" to="/docs/ci/">
          Set up pull request checks <Icon name="forward" size={17} />
        </Link>
      </div>
    </section>
  );
}

function Footer() {
  return (
    <>
      <section className="outro">
        <div className="arc" aria-hidden="true">
          <div />
          <div />
          <div />
        </div>
        <div className="wrap" data-in="">
          <h2>
            Start with <em>one decision.</em>
          </h2>
          <p>Checks run locally in TypeScript. No AI service or Lean installation required.</p>
          <div className="choices">
            <Link className="action begin" to="/docs/quick-start/">
              Get started <Icon name="forward" size={18} />
            </Link>
            <Link className="action plain" to="/docs/cli/">
              CLI reference
            </Link>
          </div>
        </div>
      </section>
      <footer>
        <div className="wrap">
          <Link to="/" className="signature">
            <img src="/mark.svg" alt="" width="29" height="29" /> code-align
          </Link>
          <span>Open source · MIT</span>
          <Link to="/docs/quick-start/">Docs</Link>
          <Link to="/docs/lean/">Lean proof</Link>
          <a href="https://github.com/alvis/code-align">GitHub ↗</a>
        </div>
      </footer>
    </>
  );
}
function useMotion(root) {
  useEffect(() => {
    const main = root.current;
    if (!window.IntersectionObserver) return;
    const observer = new IntersectionObserver(
      (items) => {
        items.forEach((item) => {
          if (item.isIntersecting) {
            item.target.classList.add('in-view');
            observer.unobserve(item.target);
          }
        });
      },
      { rootMargin: '0px 0px 1% 0px' },
    );
    main.querySelectorAll('[data-in]').forEach((node) => {
      if (node.getBoundingClientRect().top > window.innerHeight) node.classList.add('reveal');
      observer.observe(node);
    });
    let tick = 0;
    const progress = () => {
      tick = 0;
      const full = document.documentElement.scrollHeight - window.innerHeight;
      main.style.setProperty('--position', Math.min(1, Math.max(0, window.scrollY / full)));
    };
    const scroll = () => {
      if (!tick) tick = requestAnimationFrame(progress);
    };
    window.addEventListener('scroll', scroll, { passive: true });
    progress();
    return () => {
      observer.disconnect();
      window.removeEventListener('scroll', scroll);
      cancelAnimationFrame(tick);
    };
  }, []);
}

export default function Home() {
  const root = useRef();
  useMotion(root);
  const { collectAnchor } = useBrokenLinks();
  ['playground', 'how-it-works'].forEach((id) => collectAnchor(id));
  return (
    <Layout
      title="Turn decisions into proof"
      description="Convert plain-English decisions into a Lean program. Check your code against those decisions, and trace contradictions before you merge."
      noFooter
    >
      <main className="optical" ref={root}>
        <div className="progression" aria-hidden="true" />
        <section className="opening" aria-labelledby="intro">
          <div className="lead">
            <h1 id="intro">
              Turn decisions{' '}
              <span>
                into <em>proof.</em>
              </span>
            </h1>
            <p>
              Convert plain-English decisions into a Lean program. Catch contradictions and broken
              rules before you merge.
            </p>
            <div className="choices">
              <a className="action begin" href="#playground">
                Try the playground <Icon name="forward" size={18} />
              </a>
              <Film />
            </div>
          </div>
          <Prism />
          <a href="#playground" className="dive" aria-label="Scroll to playground">
            <svg
              width="18"
              height="24"
              viewBox="0 0 18 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.4"
            >
              <path d="M9 0v22m-7-7 7 7 7-7" />
            </svg>
          </a>
        </section>
        <Playground />
        <Tide />
        <Reasoning />
        <Bands />
        <Review />
        <Footer />
      </main>
    </Layout>
  );
}
