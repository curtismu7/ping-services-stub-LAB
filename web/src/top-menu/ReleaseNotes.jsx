import React, { useEffect, useRef } from "react";

// ReleaseNotes: what the version button opens when the lab passes no onVersion. A small modal dialog that names the
// version and says where to read about it; it carries no lab's own release content (it once held Token Workbench's
// notes, which every other lab then showed as its own). A lab with real notes passes its own onVersion and dialog.
// Esc and the Close button dismiss it, a click on the backdrop does not (so a stray click during a demo cannot close it).
export default function ReleaseNotes({ version, onClose }) {
  const closeRef = useRef(null);
  useEffect(() => {
    const onKey = (e) => { if (e.key === "Escape") onClose(); };
    document.addEventListener("keydown", onKey);
    closeRef.current?.focus();
    return () => document.removeEventListener("keydown", onKey);
  }, [onClose]);
  return (
    <div className="rn-backdrop" data-testid="release-notes">
      <dialog className="rn-dialog" open aria-label={`Release notes for version ${version}`}>
        <h2>Version {version}</h2>
        <p>No release notes are bundled with this lab. Its README in the repository says what the lab does.</p>
        <button type="button" ref={closeRef} onClick={onClose} data-testid="release-notes-close">Close</button>
      </dialog>
    </div>
  );
}
