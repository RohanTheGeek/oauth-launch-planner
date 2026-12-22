"use client";

import { useEffect, useId, useRef, useState, type KeyboardEvent, type ReactNode } from "react";

export type Choice = { key: string; label: string; note: string };

/**
 * What a text field and a menu button share: an open list, one highlighted row, and the keys that move it.
 * Focus stays on the field, and aria-activedescendant names the highlighted row.
 */
function useMenu(count: number, pick: (index: number) => void) {
  const id = useId();
  const box = useRef<HTMLSpanElement>(null);
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);
  const [fromRight, setFromRight] = useState(false);
  const shown = open && count > 0;
  const row = (index: number) => `${id}-${index}`;

  function show(index = -1) {
    const place = box.current?.getBoundingClientRect();
    if (place) setFromRight(place.left + 360 > window.innerWidth && place.right > 360);
    setActive(index);
    setOpen(true);
  }
  function choose(index: number) {
    setOpen(false);
    setActive(-1);
    pick(index);
  }
  function move(event: KeyboardEvent, to: number) {
    event.preventDefault();
    if (!shown) return show(to < 0 ? count - 1 : to);
    setActive(to);
  }

  useEffect(() => {
    if (shown && active >= 0) document.getElementById(row(active))?.scrollIntoView({ block: "nearest" });
  }, [shown, active]);

  /** Returns true when the key was meant for the list. */
  function onKey(event: KeyboardEvent): boolean {
    if (event.key === "ArrowDown") move(event, shown ? (active + 1) % count : Math.max(active, 0));
    else if (event.key === "ArrowUp") move(event, shown ? (active <= 0 ? count - 1 : active - 1) : -1);
    else if (event.key === "Escape" && shown) { event.preventDefault(); setOpen(false); }
    else if (event.key === "Enter" && shown && active >= 0) { event.preventDefault(); choose(active); }
    else return false;
    return true;
  }

  const field = {
    role: "combobox", "aria-expanded": shown, "aria-controls": `${id}-list`,
    "aria-activedescendant": shown && active >= 0 ? row(active) : undefined,
    onBlur: () => setOpen(false),
  } as const;
  const list = (choices: Choice[], label: string, selected?: string, footer?: ReactNode) => (shown || (open && footer)) && (
    // Pressing the mouse must not take focus from the field, or the list would close before the click arrives.
    <span className={`menu${fromRight ? " menu-right" : ""}${selected === undefined ? "" : " menu-stacked"}`} onMouseDown={(e) => e.preventDefault()}>
      <span id={`${id}-list`} role="listbox" aria-label={label} className="menu-list">
        {choices.map((c, i) => (
          <span key={c.key} id={row(i)} role="option" aria-selected={selected === undefined ? i === active : c.key === selected} className={`menu-row${i === active ? " menu-active" : ""}`} onMouseMove={() => setActive(i)} onClick={() => choose(i)}>
            <span className="menu-label">{c.label}</span>
            <span className="menu-note">{c.note}</span>
          </span>
        ))}
      </span>
      {footer && <span className="menu-footer" role="status">{footer}</span>}
    </span>
  );
  return { box, shown, active, show, choose, close: () => setOpen(false), setActive, onKey, field, list };
}

/** A text field that suggests, and never stands in the way of typing something else. */
export function SuggestField({ id, value, onChange, choices, footer, busy, placeholder }: {
  id: string; value: string; onChange: (value: string) => void; choices: Choice[]; footer?: ReactNode; busy: boolean; placeholder: string;
}) {
  const menu = useMenu(choices.length, (i) => onChange(choices[i]!.label));
  return (
    <span className="field" ref={menu.box}>
      <input
        id={id} value={value} placeholder={placeholder} required minLength={2} maxLength={100} readOnly={busy}
        autoComplete="off" autoCapitalize="off" spellCheck={false} enterKeyHint="go" aria-autocomplete="list" {...menu.field}
        onChange={(e) => { onChange(e.target.value); menu.show(); }}
        onClick={() => { if (!busy) menu.show(); }}
        onKeyDown={(e) => { if (!busy && !menu.onKey(e) && e.key === "Enter") menu.close(); }}
      />
      {!busy && menu.list(choices, "Suggested apps", undefined, footer)}
    </span>
  );
}

/** A menu button for one choice out of a few, with room for a line that explains each. */
export function ChoiceButton({ id, label, value, onChange, choices, busy }: {
  id: string; label: string; value: string; onChange: (key: string) => void; choices: Choice[]; busy: boolean;
}) {
  const menu = useMenu(choices.length, (i) => onChange(choices[i]!.key));
  const at = choices.findIndex((c) => c.key === value);
  function onKeyDown(event: KeyboardEvent) {
    if (busy) return;
    if (!menu.shown && ["ArrowDown", "ArrowUp"].includes(event.key)) { event.preventDefault(); return menu.show(at); }
    if (menu.onKey(event)) return;
    if (event.key === " " && menu.shown && menu.active >= 0) { event.preventDefault(); return menu.choose(menu.active); }
    if (event.key === "Home" || event.key === "End") { event.preventDefault(); return menu.show(event.key === "Home" ? 0 : choices.length - 1); }
    const typed = event.key.length === 1 ? choices.findIndex((c) => c.label.toLowerCase().startsWith(event.key.toLowerCase())) : -1;
    if (typed >= 0) menu.show(typed);
  }
  return (
    <span className="field" ref={menu.box}>
      <button id={id} type="button" className="choice" aria-haspopup="listbox" aria-label={`${label}: ${choices[at]!.label}`} aria-disabled={busy} {...menu.field}
        onClick={() => { if (!busy) { if (menu.shown) menu.close(); else menu.show(at); } }} onKeyDown={onKeyDown}>
        {choices[at]!.label.toLowerCase()}
      </button>
      {!busy && menu.list(choices, label, value)}
    </span>
  );
}
