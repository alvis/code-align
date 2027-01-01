import React, { useRef, useState } from 'react';

const symbols = {
  forward: 'M4 12h16m-6-6 6 6-6 6',
  play: 'M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0ZM10 8l6 4-6 4Z',
  copy: 'M9 8h11v13H9zM15 8V3H4v13h5',
  pass: 'm5 12 5 5L20 7',
  cross: 'M6 6l12 12M6 18 18 6',
  redo: 'M3 9A9 9 0 1 1 4 17M3 4v5h5',
  code: 'm4 6 6 6-6 6m9 0h7',
  branch: 'M6 3v12m0 0a3 3 0 1 0 .01 0M18 9a3 3 0 1 0-.01 0M6 15C6 9 18 15 18 9',
  file: 'M5 21V3h9l5 5v13ZM14 3v5h5M9 12h6m-6 4h5',
  book: 'M4 4Q7 2 12 5 17 2 20 4v15q-4-2-8 1-4-3-8-1ZM12 5v15',
  line: 'M5 12h14',
};
export function Icon({ name, size = 20 }) {
  return (
    <svg
      aria-hidden="true"
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d={symbols[name]} />
    </svg>
  );
}
export function Copy({ value, label = 'Copy command' }) {
  const [note, setNote] = useState('');
  const timeout = useRef();
  async function copy() {
    clearTimeout(timeout.current);
    try {
      await navigator.clipboard.writeText(value);
      setNote('Copied');
    } catch {
      const field = document.createElement('textarea');
      field.value = value;
      document.body.appendChild(field);
      field.select();
      let success = false;
      try {
        success = document.execCommand('copy');
      } catch {}
      field.remove();
      setNote(success ? 'Copied' : 'Select the command to copy');
    }
    timeout.current = setTimeout(() => setNote(''), 1900);
  }
  return (
    <button className="copy-action" title={label} aria-label={label} onClick={copy}>
      <Icon size={17} name={note === 'Copied' ? 'pass' : 'copy'} />
      <span role="status">{note}</span>
    </button>
  );
}
export function Film() {
  const el = useRef();
  const video = useRef();
  const [shown, set] = useState(false);
  function open() {
    set(true);
    el.current.showModal();
    video.current.play().catch(() => {});
  }
  return (
    <>
      <button type="button" className="action watch" onClick={open}>
        <Icon name="play" size={21} />
        Watch demo <small>1:30</small>
      </button>
      <dialog
        className="film"
        aria-label="A missing guide and the Lean proof"
        ref={el}
        onClick={(e) => {
          if (e.target === el.current) el.current.close();
        }}
        onClose={() => {
          video.current.pause();
          set(false);
        }}
      >
        <div>
          <header>
            Demo · From Markdown to Lean{' '}
            <button aria-label="Close demo" onClick={() => el.current.close()}>
              <Icon name="cross" size={23} />
            </button>
          </header>
          <video
            controls
            playsInline
            ref={video}
            src="/demo.mp4"
            preload="none"
            poster="/cover.png"
            aria-label="Narrated and captioned walkthrough of the missing guide and Lean proof, 90 seconds"
          />
          <nav aria-label="Demo chapters" className="chapters">
            {[
              [0, '0:00', 'The rule'],
              [22, '0:22', 'The check'],
              [39, '0:39', 'The conflict'],
              [54, '0:54', 'Lean proof'],
            ].map(([sec, stamp, label]) => (
              <button
                key={label}
                onClick={() => {
                  const v = video.current;
                  v.currentTime = sec;
                  v.play().catch(() => {});
                }}
              >
                <time>{stamp}</time> {label}
              </button>
            ))}
          </nav>
          {shown && (
            <details>
              <summary>Read transcript</summary>
              <p>
                One file disappeared. Why did this pull request fail? The search package is
                untouched. Its guide is gone. Here's the team's decision. Every package with an
                entry point must have a guide. Code-align generates the check. The package name
                links the two paths.
              </p>
              <p>
                Code-align reads tracked files from Git. Each path becomes a fact. Compare against
                main. The entry point still exists, but its guide is missing. Restore the guide and
                stage it. Now the check passes.
              </p>
              <p>
                Now add one sentence. No package may have a guide. We have to allow the search
                package. That means its guide is now both required and forbidden.
              </p>
              <p>
                The playground converts these decisions into a Lean program. Files become facts.
                Here, “some guide” requires the guide. In the second rule, “none” forbids it. Lean
                proves the decisions conflict. Even an empty repository has that contradiction.
              </p>
              <p>
                Your checks run locally in TypeScript, without AI. The results matched Lean on ten
                thousand test cases. Pick one decision your team already reviews. Run code-align
                init.
              </p>
              <small>Narration generated with ElevenLabs · Original score</small>
            </details>
          )}
        </div>
      </dialog>
    </>
  );
}
