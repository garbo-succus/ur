import { useLayoutEffect, useRef } from 'react';
import { options, usePanel, type Settings } from './store';
import css from './runner.css?inline';

function Log() {
  const lines = usePanel((s) => s.lines);
  const log = useRef<HTMLDivElement>(null);
  const pinned = useRef(true);
  useLayoutEffect(() => {
    const el = log.current!;
    if (pinned.current) el.scrollTop = el.scrollHeight;
  }, [lines]);
  return (
    <div
      ref={log}
      role="log"
      aria-label="Game messages"
      tabIndex={0}
      onScroll={({ currentTarget: el }) => {
        pinned.current = el.scrollHeight - el.scrollTop - el.clientHeight < 4;
      }}
    >
      {lines.map((line, i) => (
        <p key={i}>{line}</p>
      ))}
    </div>
  );
}

function Setup() {
  const settings = usePanel((s) => s.settings);
  const configure = usePanel((s) => s.configure);
  return (
    <div>
      {(Object.keys(options) as (keyof Settings)[]).map((name) => (
        <label key={name}>
          {name}
          <select
            name={name}
            value={settings[name]}
            onChange={(e) => configure(name, e.target.value)}
          >
            {Object.keys(options[name]).map((value) => (
              <option key={value}>{value}</option>
            ))}
          </select>
        </label>
      ))}
    </div>
  );
}

export function Panel() {
  const actions = usePanel((s) => s.actions);
  const select = usePanel((s) => s.select);
  return (
    <>
      <style>{css}</style>
      <Log />
      {actions.some((action) => action.id === 'Start') && <Setup />}
      <div>
        {actions.map(({ id, label }) => (
          <button key={id} type="button" onClick={() => select(id)}>
            {label}
          </button>
        ))}
      </div>
    </>
  );
}
