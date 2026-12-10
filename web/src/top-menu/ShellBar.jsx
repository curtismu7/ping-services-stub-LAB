import React from "react";
import TopMenu from "./TopMenu.jsx";

/**
 * ShellBar: the one top menu, whole (criterion 28, owner-approved 2026-12-06; spec docs/specs/2026-12-06-top-menu-standard.md).
 * Brand and nav on the left, TopMenu's tools on the right, one row that never wraps: the overflow guard in TopMenu
 * collapses it in fixed steps (top-menu.css, `.shell-bar--std[data-fit]`). Every other prop goes to TopMenu.
 *
 *   brand  { mark, name, href?, logo? }   the logo mark (2 to 4 letters) and the lab's name; href defaults to "#".
 *          Any view may pass a horizontal logo ({ src, alt, width?, height? }); Console reuses Details' caller-supplied brand.
 *   nav    { items: [{ id, label, href? }], current, onSelect(id) }   the lab's pages; omit for a one-page lab
 *
 * A lab never adds a control to the bar, never restyles it, and never edits this file: change it in shared/ and re-vendor.
 */
export default function ShellBar({ brand = {}, nav, ...menu }) {
  const items = nav?.items || [];
  return (
    <header className={`shell-bar shell-bar--std${items.length ? " shell-bar--nav" : ""}${brand.logo ? " shell-bar--console" : ""}`} data-testid="shell-bar">
      <div className="shell-bar__in">
        <a className="shell-brand" href={brand.href || "#"} title={brand.logo ? brand.logo.alt : brand.name} data-testid="shell-brand">
          {brand.logo ? <img className="shell-brand__logo" src={brand.logo.src} alt={brand.logo.alt} width={brand.logo.width || 138} height={brand.logo.height || 24} /> : <>
            {brand.mark && <span className="brand-mark" aria-hidden="true">{brand.mark}</span>}
            <span className="shell-brand__name">{brand.name}</span>
          </>}
        </a>
        {items.length > 0 && (
          <nav className="shell-bar__nav" aria-label="Lab sections">
            {items.map((it) => (
              <a
                key={it.id}
                href={it.href || `#${it.id}`}
                aria-current={nav.current === it.id ? "page" : undefined}
                data-testid={`nav-${it.id}`}
                onClick={(e) => { if (nav.onSelect) { e.preventDefault(); nav.onSelect(it.id); } }}
              >
                {it.label}
              </a>
            ))}
          </nav>
        )}
        <TopMenu {...menu} nav={items.length ? nav : undefined} />
      </div>
    </header>
  );
}
