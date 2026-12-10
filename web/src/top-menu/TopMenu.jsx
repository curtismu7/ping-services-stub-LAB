import React, { useCallback, useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import ReleaseNotes from "./ReleaseNotes.jsx";
import { installPageScroll } from "./pageScroll.js";

/**
 * TopMenu: the tools of the one top menu (criterion 28, owner-approved 2026-12-06;
 * spec docs/specs/2026-12-06-top-menu-standard.md, mock docs/final-ui-standard/after-top-menu-2026-12-06.html).
 * Draw the whole bar with ShellBar (brand, nav, then this). TopMenu on its own still works for a lab that has not moved.
 *
 * The tools, in this order; each is prop-gated, and a lab that omits one keeps the order of the rest (CATALOGUE below):
 *   T1  mode       Mock | Real segmented control (Real locked, with a lock and its hint, when not configured)
 *   T2  demoStory  Demo | Story segmented control; one Story toggle on a narrow bar
 *   T3  present    toggle, "Present" (shortcut P)
 *   T4  talkTrack  toggle, "Talk track"
 *   T5  onReset    button, "Reset" (the lab asks "Reset the lab?" itself)
 *   T6  extra      one allowlisted lab control ({ node, sheet }; a bare node still works)
 *   T7  help       Help menu: Help for this lab, What's new in <version>, Download Postman collection
 *   T8  View menu  Theme (System, Light, Dark), Text size (Small, Medium, Large), Business (T9, the vertical)
 *   T10 Sign in    a neutral button (Real only, when the lab needs it); signed in, a menu with Sign out
 *   T11 returnTo   link, "Back to <label>"
 *   T12 shelf      link to the Demo Shelf, new tab
 *   T13 Menu       the phone sheet: every tool the bar hides, in the same order, then the View body
 *
 * Props:
 *   mode         { value: 'mock'|'real', onChange(v), realAvailable, realHint, realHintAlways? }; omit for mock-only labs
 *   demoStory    { value: 'demo'|'story', onChange(v), disabledReason? }; wire with shared/story's useStoryView(prefix)
 *   present      { active, onToggle }
 *   talkTrack    { active, onToggle }
 *   onReset      fn; return exactly false to cancel the shared Start over event (a cancelled confirmation); undefined preserves it
 *   extra        { node, sheet } (or a bare node, drawn in the row only)
 *   help         { href?, onClick?, label?, title? }; with href the item opens it in a new tab, else it calls onClick (default #readme)
 *   version      string, e.g. "v1.4.2"; the Help menu's "What's new in v1.4.2"
 *   onVersion    fn; omit it and that item opens the shared release-notes dialog (ReleaseNotes.jsx)
 *   postman      { repo, slug }: the Help menu's "Download Postman collection" (collection and variables file from the lab repo)
 *   theme        { value: 'auto'|'light'|'dark', onChange }
 *   fontSize     { value: 'S'|'M'|'L', onChange }; S/M/L map to 14/16/18px root (applyFontSize)
 *   vertical     { value, onChange, options: [{ id, label }] or [id] }: "Business" in the View menu
 *   showSignIn   bool: true only when Real is active and the lab needs a sign-in
 *   signedIn     { subject, onSignIn, onSignOut }
 *   returnTo     { href, label }: the lab was opened from another app (shared/return-link's target)
 *   shelfUrl     the Shelf link's URL
 *   shelf        optional; true or { apiUrl?, headers?, credentials? }: when shelfUrl is not given, TopMenu asks
 *                 GET apiUrl (default "/api/shelf", shared/shelf-link-server) once and renders the Shelf link when it
 *                 returns { shelfUrl }; no answer, no link. Explicit-path labs pass their own apiUrl; native Docker
 *                 keeps the default. headers is an object or a function returning one (a lab that sends
 *                 X-Workspace-Id or traceparent on every request passes it here); credentials defaults to "same-origin"
 *                 (without an apiUrl the lab-proxy routes /api by the lab cookie, so the lab itself answers).
 *   nav          { items: [{ id, label, href? }], current, onSelect }: set by ShellBar, for the phone sheet
 *   children     deprecated: a lab's own nav. Without nav it is drawn in the row and the sheet (the old place);
 *                 with nav, ignored. Move to ShellBar's nav.
 *
 * State (theme, fontSize, mode, the Story view) lives in the app; TopMenu is controlled. Styles: the vendored top-menu.css
 * and the shared sheet's shell-bar block (.seg, .tbtn, .pop, .sheet, container queries).
 */
export const CATALOGUE = [
  { id: "B1", name: "Brand", type: "link", testid: "shell-brand", prop: "ShellBar brand" },
  { id: "N1", name: "Nav tabs", type: "links", testid: "nav-<id>", prop: "ShellBar nav" },
  { id: "T1", name: "Mode", type: "segmented", testid: "mode-seg", prop: "mode" },
  { id: "T2", name: "Demo | Story", type: "segmented", testid: "story-toggle", prop: "demoStory" },
  { id: "T3", name: "Present", type: "toggle", testid: "presenter", prop: "present" },
  { id: "T4", name: "Talk track", type: "toggle", testid: "talk-track-toggle", prop: "talkTrack" },
  { id: "T5", name: "Reset", type: "button", testid: "reset", prop: "onReset" },
  { id: "T6", name: "Lab extra", type: "button", testid: "extra-*", prop: "extra" },
  { id: "T7", name: "Help", type: "menu", testid: "help-menu", prop: "help, version, postman" },
  { id: "T8", name: "View", type: "menu", testid: "view-menu", prop: "theme, fontSize" },
  { id: "T9", name: "Business", type: "segmented in View", testid: "vertical-select", prop: "vertical" },
  { id: "T10", name: "Sign in", type: "button or menu", testid: "sign-in", prop: "showSignIn, signedIn" },
  { id: "T11", name: "Back to", type: "link", testid: "return-link", prop: "returnTo" },
  { id: "T12", name: "Shelf", type: "link", testid: "shelf-link", prop: "shelf, shelfUrl" },
  { id: "T13", name: "Menu", type: "menu", testid: "menu-button", prop: "(always)" },
];

const FONT_STEPS = { S: "14px", M: "16px", L: "18px" };
export const applyFontSize = (step) => {
  const px = FONT_STEPS[step] || FONT_STEPS.M;
  document.documentElement.style.setProperty("--fs", px);
};

// The overflow guard (spec §4): apply steps 0..5 until the row fits. 1 = the long labels go (extra, Sign in, Back to),
// 2 = every label goes, 3 = Demo | Story becomes one Story toggle, 4 = nav to the sheet, 5 = the phone layout.
export const FIT_MAX = 5;
export function chooseFit(apply, fits) {
  for (let f = 0; f <= FIT_MAX; f++) { apply(f); if (fits()) return f; }
  return FIT_MAX;
}

// Icons: the paths of docs/final-ui-standard/assets/icons.svg (24x24 grid, stroke 1.75, currentColor).
const Icon = ({ d, label }) => (
  <svg className="ic" aria-hidden={label ? undefined : true} aria-label={label} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" width="1.25em" height="1.25em">
    {d}
  </svg>
);
const ICONS = {
  play: <path d="M8 5.5v13l10.5-6.5z" />,
  help: <><circle cx="12" cy="12" r="9" /><path d="M9.6 9.3a2.5 2.5 0 0 1 4.8 1c0 1.7-2.4 2.2-2.4 3.7" /><path d="M12 17.2v.01" /></>,
  view: <><circle cx="12" cy="12" r="8.5" /><path d="M12 3.5v17" /><path d="M12 3.5a8.5 8.5 0 0 1 0 17z" fill="currentColor" stroke="none" /></>,
  out: <><path d="M14 4h6v6" /><path d="M20 4l-9 9" /><path d="M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5" /></>,
  menu: <path d="M4 7h16M4 12h16M4 17h16" />,
  close: <path d="M6 6l12 12M18 6L6 18" />,
  talk: <path d="M5 5h14a1 1 0 0 1 1 1v9a1 1 0 0 1-1 1h-7l-4 4v-4H5a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1z" />,
  reset: <><path d="M4.5 12a7.5 7.5 0 1 0 2.2-5.3" /><path d="M4 4.5v4h4" /></>,
  prev: <path d="M15 6l-6 6 6 6" />,
  user: <><circle cx="12" cy="8.5" r="3.8" /><path d="M4.5 20.5c1-3.8 4-5.8 7.5-5.8s6.5 2 7.5 5.8" /></>,
  lock: <><rect x="5" y="10.5" width="14" height="10" rx="2" /><path d="M8 10.5V7.5a4 4 0 0 1 8 0v3" /><path d="M12 14.5v2" /></>,
};

async function downloadPostman(postman) {
  const base = `https://raw.githubusercontent.com/${postman.repo}/main/postman`;
  const files = [`${postman.slug}.postman_collection.json`, `${postman.slug}.live.environment.example.json`];
  for (const f of files) {
    // fetch + blob: a.download is ignored for cross-origin URLs, so download via a blob URL
    const res = await fetch(`${base}/${f}`);
    if (!res.ok) { console.error(`postman download failed: ${f} (${res.status})`); continue; }
    const blob = new Blob([await res.text()], { type: "application/json" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = f;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(a.href);
  }
}

// A menu (Help, the signed-in menu): focus moves to the first item on open; arrows, Home and End move; Esc closes and returns focus.
function useMenu(open, setOpen, btnRef, menuRef) {
  useEffect(() => {
    if (!open) return undefined;
    menuRef.current?.querySelector('[role="menuitem"]')?.focus();
    const onOutside = (e) => { if (!menuRef.current?.contains(e.target) && !btnRef.current?.contains(e.target)) setOpen(false); };
    document.addEventListener("pointerdown", onOutside, true);
    return () => document.removeEventListener("pointerdown", onOutside, true);
  }, [open]);
  return (e) => {
    const items = [...(menuRef.current?.querySelectorAll('[role="menuitem"]') || [])];
    const i = items.indexOf(document.activeElement);
    const go = (n) => { e.preventDefault(); items[(n + items.length) % items.length]?.focus(); };
    if (e.key === "ArrowDown") go(i + 1);
    else if (e.key === "ArrowUp") go(i - 1);
    else if (e.key === "Home") go(0);
    else if (e.key === "End") go(items.length - 1);
    else if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); setOpen(false); btnRef.current?.focus(); }
    else if (e.key === "Tab") setOpen(false);
  };
}

export default function TopMenu({
  mode,
  demoStory,
  present,
  talkTrack,
  onReset,
  extra,
  help,
  version,
  onVersion,
  postman,
  theme,
  fontSize,
  vertical,
  showSignIn = false,
  signedIn,
  returnTo,
  shelfUrl,
  shelf,
  nav,
  children,
}) {
  const themeValue = theme?.value ?? "auto";
  const fontValue = fontSize?.value ?? "M";
  // Rule (owner, 2026-11-17): the version item never does nothing. With onVersion the lab decides what the click does;
  // without it the item opens the shared release-notes dialog itself.
  const [notesOpen, setNotesOpen] = useState(false);
  const [viewOpen, setViewOpen] = useState(false);
  const [helpOpen, setHelpOpen] = useState(false);
  const [whoOpen, setWhoOpen] = useState(false);
  const [sheetOpen, setSheetOpen] = useState(false);
  const rootRef = useRef(null);
  const viewPop = useRef(null);
  const viewBtn = useRef(null);
  const helpBtn = useRef(null);
  const helpMenu = useRef(null);
  const whoBtn = useRef(null);
  const whoMenu = useRef(null);
  const menuBtn = useRef(null);
  const sheetRef = useRef(null);
  const sheetId = `top-menu-sheet-${useId().replace(/[^a-zA-Z0-9_-]/g, "")}`;
  // Desktop and phone both run the lab Reset and the agent's Start-over bridge exactly once.
  const reset = () => {
    if (onReset?.() === false) return;
    try { window.dispatchEvent(new CustomEvent("lab:top-menu-reset")); } catch { /* a headless test DOM may not dispatch */ }
  };
  const onVersionClick = onVersion || (() => setNotesOpen(true));
  const helpKeys = useMenu(helpOpen, setHelpOpen, helpBtn, helpMenu);
  const whoKeys = useMenu(whoOpen, setWhoOpen, whoBtn, whoMenu);

  // One page-scroll gesture on every page (criterion 27, owner 2026-12-06): hold left, then right, and drag or turn the wheel.
  useEffect(() => installPageScroll(), []);

  // Shelf link (owner, 2026-12-03): a lab that passes shelf (and no shelfUrl) gets the link from its own
  // GET /api/shelf, asked once with the lab's request headers; no answer means no link, never a broken one.
  const [fetchedShelf, setFetchedShelf] = useState(null);
  const askShelf = Boolean(shelf) && !shelfUrl;
  useEffect(() => {
    if (!askShelf || typeof fetch !== "function") return undefined;
    let alive = true;
    const opts = typeof shelf === "object" ? shelf : {};
    const extra = typeof opts.headers === "function" ? opts.headers() : opts.headers;
    fetch(opts.apiUrl || "/api/shelf", { credentials: opts.credentials || "same-origin", headers: { Accept: "application/json", ...(extra || {}) } })
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => { if (alive && typeof d?.shelfUrl === "string" && d.shelfUrl) setFetchedShelf(d.shelfUrl); })
      .catch(() => { /* no shelf, no link */ });
    return () => { alive = false; };
  }, [askShelf]);
  const shelfHref = shelfUrl || (askShelf ? fetchedShelf : null);

  // The View popover closes on any click or key outside it; focus returns to its button.
  useEffect(() => {
    if (!viewOpen) return undefined;
    const onOutside = (e) => {
      if (viewPop.current?.contains(e.target) || viewBtn.current?.contains(e.target)) return;
      setViewOpen(false);
    };
    const onKey = (e) => { if (e.key === "Escape") { setViewOpen(false); viewBtn.current?.focus(); } };
    document.addEventListener("pointerdown", onOutside, true);
    document.addEventListener("keydown", onKey);
    return () => { document.removeEventListener("pointerdown", onOutside, true); document.removeEventListener("keydown", onKey); };
  }, [viewOpen]);

  // The phone sheet closes on Escape (focus returns to the Menu button) and on a click outside it.
  useEffect(() => {
    if (!sheetOpen) return undefined;
    const onOutside = (e) => {
      if (sheetRef.current?.contains(e.target) || menuBtn.current?.contains(e.target)) return;
      setSheetOpen(false);
    };
    const onKey = (e) => { if (e.key === "Escape") { setSheetOpen(false); menuBtn.current?.focus(); } };
    document.addEventListener("pointerdown", onOutside, true);
    document.addEventListener("keydown", onKey);
    return () => { document.removeEventListener("pointerdown", onOutside, true); document.removeEventListener("keydown", onKey); };
  }, [sheetOpen]);

  // The signed-in menu never reopens by itself: it closes when the sign-in goes away by another route.
  useEffect(() => { if (!(showSignIn && signedIn?.subject)) setWhoOpen(false); }, [showSignIn, signedIn?.subject]);

  // The overflow guard (criterion 28): only inside ShellBar's bar. It measures the last visible tool against the row's
  // padded edge (scrollWidth misses a flex row's end padding, which is how the Shelf link got cut) and the brand name.
  const fit = useCallback(() => {
    const bar = rootRef.current?.closest(".shell-bar--std");
    const row = bar?.querySelector(".shell-bar__in");
    if (!bar || !row) return;
    const name = bar.querySelector(".shell-brand__name");
    chooseFit((f) => { bar.dataset.fit = String(f); }, () => {
      const r = row.getBoundingClientRect();
      if (!r.width) return true;
      const pr = parseFloat(getComputedStyle(row).paddingRight) || 0;
      const tools = [...rootRef.current.querySelectorAll(".top-menu__row > *")].filter((e) => e.getClientRects().length);
      const last = tools[tools.length - 1];
      const roomy = row.scrollWidth <= row.clientWidth + 1 && (!last || last.getBoundingClientRect().right <= r.right - pr + 1);
      return roomy && (!name || name.scrollWidth <= name.clientWidth + 1 || name.clientWidth >= 120);
    });
  }, []);
  // Re-measure when what is drawn changes (not on every render: each pass forces layouts). The observer also watches the
  // tools and the nav, whose widths follow their content, so a Text size change applied after this render still refits.
  const drawn = [mode?.value, mode?.realAvailable, demoStory?.value, present?.active, Boolean(talkTrack), Boolean(onReset), Boolean(extra),
    Boolean(help || version || postman), showSignIn && signedIn ? signedIn.subject || "-" : "", returnTo?.label, shelfUrl, (nav?.items || []).length].join("|");
  useLayoutEffect(() => { fit(); }, [fit, drawn]);
  useEffect(() => {
    const bar = rootRef.current?.closest(".shell-bar--std");
    if (!bar) return undefined;
    let ro;
    let raf = 0;
    if (typeof ResizeObserver === "function") {
      // Refit on the next frame: a refit resizes .top-menu, which this observer also watches ("ResizeObserver loop" otherwise).
      ro = new ResizeObserver(() => { cancelAnimationFrame(raf); raf = requestAnimationFrame(fit); });
      ro.observe(bar);
      ro.observe(rootRef.current);
      const navEl = bar.querySelector(".shell-bar__nav");
      if (navEl) ro.observe(navEl);
    }
    document.fonts?.ready?.then(() => fit());
    return () => { ro?.disconnect(); cancelAnimationFrame(raf); };
  }, [fit]);

  const closeSheet = (fn) => () => { setSheetOpen(false); fn?.(); };
  // Criterion 25: Top Menu Reset also starts over the agent chat. A lab's exact false is its cancelled
  // confirmation, not a second reset: preserve the conversation and any pending approval on both surfaces.
  const helpAction = help && (help.onClick || (() => { window.location.hash = "#readme"; }));
  const hasHelpMenu = Boolean(help || version || (postman?.repo && postman?.slug));
  const verticalOpts = (vertical?.options || []).map((o) => (typeof o === "object" ? o : { id: o, label: o }));
  const extraNode = extra && typeof extra === "object" && "node" in extra ? extra.node : extra;
  const extraSheet = extra && typeof extra === "object" && "sheet" in extra ? extra.sheet : null;
  const navItems = nav?.items || [];
  const signIn = showSignIn && signedIn;

  // The View menu body (theme, text size, Business), shared by the popover and the phone sheet.
  const seg = (idPrefix, key, label, opts, cur, onPick, testid) => (
    <div className="pop__row">
      <span className="section-label" id={`${idPrefix}-${key}`}>{label}</span>
      <div className="seg" role="group" aria-labelledby={`${idPrefix}-${key}`} data-testid={testid}>
        {opts.map(([v, l]) => (
          <button key={v} type="button" aria-pressed={cur === v} data-testid={`${idPrefix}-${key}-${v}`} onClick={() => onPick?.(v)}>{l}</button>
        ))}
      </div>
    </div>
  );
  const viewBody = (idPrefix) => (
    <>
      {seg(idPrefix, "theme", "Theme", [["auto", "System"], ["light", "Light"], ["dark", "Dark"]], themeValue, theme?.onChange)}
      {seg(idPrefix, "font", "Text size", [["S", "Small"], ["M", "Medium"], ["L", "Large"]], fontValue, fontSize?.onChange)}
      {verticalOpts.length > 0 && seg(idPrefix, "vertical", "Business", verticalOpts.map((o) => [o.id, o.label]), vertical.value, vertical.onChange, idPrefix === "view" ? "vertical-select" : "sheet-vertical-select")}
    </>
  );

  const helpItems = [
    help && (help.href
      ? <a key="h" role="menuitem" tabIndex={-1} href={help.href} target="_blank" rel="noreferrer" onClick={() => { setHelpOpen(false); helpBtn.current?.focus(); help.onClick?.(); }} title={help.title || "Open this lab's documentation"} data-testid="help-link">{help.label || "Help for this lab"}</a>
      : <button key="h" type="button" role="menuitem" tabIndex={-1} onClick={() => { setHelpOpen(false); helpBtn.current?.focus(); helpAction(); }} title={help.title || "Open this lab's documentation"} data-testid="help-link">{help.label || "Help for this lab"}</button>),
    version && <button key="v" type="button" role="menuitem" tabIndex={-1} onClick={() => { setHelpOpen(false); helpBtn.current?.focus(); onVersionClick(); }} data-testid="version">What's new in {version}</button>,
    postman?.repo && postman?.slug && <button key="p" type="button" role="menuitem" tabIndex={-1} onClick={() => { setHelpOpen(false); helpBtn.current?.focus(); downloadPostman(postman); }} title="Download this lab's Postman collection and its variables file" data-testid="postman-download">Download Postman collection</button>,
  ].filter(Boolean);

  return (
    <span className="top-menu shell-right" data-testid="top-menu" ref={rootRef}>
      <span className="top-menu__row">
        {mode && (
          <span className="seg" role="group" aria-label="Mode" data-testid="mode-seg" data-cat="T1">
            <button type="button" aria-pressed={mode.value === "mock"} data-testid="mode-mock" onClick={() => mode.value !== "mock" && mode.onChange("mock")}>Mock</button>
            <button
              type="button"
              aria-pressed={mode.value === "real"}
              aria-disabled={mode.realAvailable === false}
              data-testid="mode-real"
              title={mode.realAvailable === false ? (mode.realHint || "Real is not configured. Mock keeps working.") : (mode.realHintAlways ? (mode.realHint || undefined) : undefined)}
              onClick={() => { if (mode.realAvailable !== false && mode.value !== "real") mode.onChange("real"); }}
            >
              Real{mode.realAvailable === false && <Icon d={ICONS.lock} />}
            </button>
          </span>
        )}
        {demoStory && (
          <span className="seg top-menu__story-seg hide-sm" role="group" aria-label="Demo or Story" data-testid="story-toggle" data-cat="T2">
            {[["demo", "Demo"], ["story", "Story"]].map(([v, l]) => (
              <button key={v} type="button" aria-pressed={demoStory.value === v} aria-disabled={demoStory.disabledReason ? true : undefined} title={demoStory.disabledReason || undefined} data-testid={`story-toggle-${v}`} onClick={() => { if (!demoStory.disabledReason && demoStory.value !== v) demoStory.onChange(v); }}>{l}</button>
            ))}
          </span>
        )}
        {demoStory && (
          <button type="button" className="tbtn top-menu__story-one hide-sm" aria-pressed={demoStory.value === "story"} aria-disabled={demoStory.disabledReason ? true : undefined} title={demoStory.disabledReason || "Story (off: Demo)"} data-testid="story-toggle-one" data-cat="T2" onClick={() => { if (!demoStory.disabledReason) demoStory.onChange(demoStory.value === "story" ? "demo" : "story"); }}>Story</button>
        )}
        {present && (
          <button type="button" className="tbtn tbtn--squeeze hide-sm" aria-pressed={present.active} aria-keyshortcuts="P" data-testid="presenter" data-cat="T3" onClick={present.onToggle} title="Present (P)">
            <Icon d={ICONS.play} /><span className="tbtn__label">{present.active ? "Exit present" : "Present"}</span>
          </button>
        )}
        {talkTrack && (
          <button type="button" className="tbtn tbtn--squeeze hide-sm" aria-pressed={talkTrack.active} data-testid="talk-track-toggle" data-cat="T4" title="Talk track: the presenter script" onClick={talkTrack.onToggle}>
            <Icon d={ICONS.talk} /><span className="tbtn__label">Talk track</span>
          </button>
        )}
        {onReset && (
          <button type="button" className="tbtn tbtn--squeeze hide-sm" data-testid="reset" data-cat="T5" onClick={reset} aria-label="Reset the lab" title="Reset the lab"><Icon d={ICONS.reset} /><span className="tbtn__label">Reset</span></button>
        )}
        {extraNode && <span className="top-menu__extra tbtn--lp hide-sm" data-cat="T6">{extraNode}</span>}
        {hasHelpMenu && (
          <button type="button" className="tbtn tbtn--icon hide-sm" ref={helpBtn} aria-haspopup="menu" aria-expanded={helpOpen} aria-label="Help" title="Help" data-testid="help-menu" data-cat="T7" onClick={() => setHelpOpen((o) => !o)}>
            <Icon d={ICONS.help} />
          </button>
        )}
        <button
          type="button"
          className="tbtn tbtn--icon hide-sm"
          ref={viewBtn}
          aria-expanded={viewOpen}
          aria-haspopup="true"
          aria-label="View: theme and text size"
          title="View: theme and text size"
          data-testid="view-menu"
          data-cat="T8"
          onClick={() => setViewOpen((o) => !o)}
        >
          <Icon d={ICONS.view} />
        </button>
        {signIn && (signedIn.subject
          ? (
            <button type="button" className="tbtn tbtn--squeeze tbtn--lp hide-sm" ref={whoBtn} aria-haspopup="menu" aria-expanded={whoOpen} title={`Signed in as ${signedIn.subject}`} data-testid="who" data-cat="T10" onClick={() => setWhoOpen((o) => !o)}>
              <Icon d={ICONS.user} /><span className="tbtn__label">{signedIn.subject}</span>
            </button>
          )
          : (
            <button type="button" className="tbtn tbtn--squeeze tbtn--lp hide-sm" title="Sign in (Real mode)" data-testid="sign-in" data-cat="T10" onClick={signedIn.onSignIn}>
              <Icon d={ICONS.user} /><span className="tbtn__label">Sign in</span>
            </button>
          ))}
        {returnTo?.href && (
          <a className="tbtn tbtn--squeeze tbtn--lp hide-sm" href={returnTo.href} title={`Back to ${returnTo.label}`} data-testid="return-link" data-cat="T11">
            <Icon d={ICONS.prev} /><span className="tbtn__label">Back to {returnTo.label}</span>
          </a>
        )}
        {shelfHref && (
          <a className="tbtn tbtn--squeeze hide-sm" href={shelfHref} target="_blank" rel="noreferrer" title="Open the Demo Shelf" data-testid="shelf-link" data-cat="T12">
            <Icon d={ICONS.out} /><span className="tbtn__label">Shelf</span>
          </a>
        )}
        <button
          type="button"
          className="tbtn tbtn--icon shell__menu"
          ref={menuBtn}
          aria-expanded={sheetOpen}
          aria-controls={sheetOpen ? sheetId : undefined}
          aria-haspopup="true"
          aria-label="Menu"
          data-testid="menu-button"
          data-cat="T13"
          onClick={() => setSheetOpen((o) => !o)}
        >
          <Icon d={sheetOpen ? ICONS.close : ICONS.menu} />
        </button>
        {!navItems.length && children}
      </span>
      {/* View popover: theme, text size and Business in one panel (placed against the bar's positioned ancestor) */}
      {viewOpen && (
        <div className="pop" role="group" aria-label="View: theme and text size" ref={viewPop} data-testid="view-pop">
          {viewBody("view")}
        </div>
      )}
      {helpOpen && (
        <div className="pop top-menu__menu" role="menu" aria-label="Help" ref={helpMenu} onKeyDown={helpKeys} data-testid="help-pop">
          {helpItems}
        </div>
      )}
      {whoOpen && signIn && signedIn.subject && (
        <div className="pop top-menu__menu" role="menu" aria-label="Account" ref={whoMenu} onKeyDown={whoKeys}>
          <span className="top-menu__menu-note">Signed in as {signedIn.subject}</span>
          <button type="button" role="menuitem" tabIndex={-1} data-testid="sign-out" onClick={() => { setWhoOpen(false); signedIn.onSignOut?.(); }}>Sign out</button>
        </div>
      )}
      {/* Phone menu sheet: the nav, then every tool in the bar's order, then the View body */}
      {sheetOpen && (
        <nav className="sheet" id={sheetId} ref={sheetRef} aria-label="Menu" data-testid="menu-sheet" onClick={(event) => { if (event.target.closest("[data-top-menu-close]")) { setSheetOpen(false); menuBtn.current?.focus(); } }}>
          {navItems.length > 0
            ? (
              <div className="sheet__nav">
                {navItems.map((it) => (
                  <a key={it.id} href={it.href || `#${it.id}`} aria-current={nav.current === it.id ? "page" : undefined} data-testid={`sheet-nav-${it.id}`} onClick={(e) => { setSheetOpen(false); if (nav.onSelect) { e.preventDefault(); nav.onSelect(it.id); } }}>{it.label}</a>
                ))}
              </div>
            )
            : children}
          {mode && (
            <div className="pop__row">
              <span className="section-label" id="sheet-mode">Mode</span>
              <div className="seg" role="group" aria-labelledby="sheet-mode" data-testid="sheet-mode-seg">
                <button type="button" aria-pressed={mode.value === "mock"} data-testid="sheet-mode-mock" onClick={() => mode.value !== "mock" && mode.onChange("mock")}>Mock</button>
                <button
                  type="button"
                  aria-pressed={mode.value === "real"}
                  aria-disabled={mode.realAvailable === false}
                  data-testid="sheet-mode-real"
                  title={mode.realAvailable === false ? (mode.realHint || "Real is not configured. Mock keeps working.") : (mode.realHintAlways ? (mode.realHint || undefined) : undefined)}
                  onClick={() => { if (mode.realAvailable !== false && mode.value !== "real") mode.onChange("real"); }}
                >Real{mode.realAvailable === false && <Icon d={ICONS.lock} />}</button>
              </div>
            </div>
          )}
          {demoStory && (
            <div className="pop__row">
              <span className="section-label" id="sheet-story">Demo or Story</span>
              <div className="seg" role="group" aria-labelledby="sheet-story" data-testid="sheet-story-toggle">
                {[["demo", "Demo"], ["story", "Story"]].map(([v, l]) => (
                  <button key={v} type="button" aria-pressed={demoStory.value === v} aria-disabled={demoStory.disabledReason ? true : undefined} onClick={() => { if (!demoStory.disabledReason && demoStory.value !== v) demoStory.onChange(v); }}>{l}</button>
                ))}
              </div>
            </div>
          )}
          <div className="sheet__tools">
            {present && <button type="button" className="tbtn" aria-pressed={present.active} data-testid="sheet-present" onClick={closeSheet(present.onToggle)}>{present.active ? "Exit present" : "Present"}</button>}
            {talkTrack && <button type="button" className="tbtn" aria-pressed={talkTrack.active} data-testid="sheet-talk-track" onClick={closeSheet(talkTrack.onToggle)}>Talk track</button>}
            {onReset && <button type="button" className="tbtn" data-testid="sheet-reset" onClick={closeSheet(reset)}>Reset</button>}
            {extraSheet}
            {help && (help.href
              ? <a className="tbtn" href={help.href} target="_blank" rel="noreferrer" data-testid="sheet-help-link" onClick={closeSheet(help.onClick)}>{help.label || "Help for this lab"}</a>
              : <button type="button" className="tbtn" data-testid="sheet-help-link" onClick={closeSheet(helpAction)}>{help.label || "Help for this lab"}</button>)}
            {version && <button type="button" className="tbtn" data-testid="sheet-version" onClick={closeSheet(onVersionClick)}>What's new in {version}</button>}
            {postman?.repo && postman?.slug && <button type="button" className="tbtn" data-testid="sheet-postman-download" onClick={closeSheet(() => downloadPostman(postman))}>Download Postman collection</button>}
            {signIn && (signedIn.subject
              ? <button type="button" className="tbtn" data-testid="sheet-sign-out" onClick={closeSheet(signedIn.onSignOut)}>Sign out ({signedIn.subject})</button>
              : <button type="button" className="tbtn" data-testid="sheet-sign-in" onClick={closeSheet(signedIn.onSignIn)}>Sign in</button>)}
            {returnTo?.href && <a className="tbtn" href={returnTo.href} data-testid="sheet-return-link">Back to {returnTo.label}</a>}
            {shelfHref && <a className="tbtn" href={shelfHref} target="_blank" rel="noreferrer" data-testid="sheet-shelf-link">Shelf</a>}
          </div>
          {viewBody("sheet")}
        </nav>
      )}
      {!onVersion && notesOpen && <ReleaseNotes version={version || ""} onClose={() => setNotesOpen(false)} />}
    </span>
  );
}
