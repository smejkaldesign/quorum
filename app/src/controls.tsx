import { useEffect, useState, type ReactNode } from 'react';
import { FOCUSABLE, trapTarget } from './focusTrap';
import { IconBack } from './icons';

export function Row({ icon, title, desc, hint, children, busy }: { icon: ReactNode; title: ReactNode; desc: ReactNode; hint?: string; children?: ReactNode; busy?: boolean }) {
  return (
    <div className="set-row" aria-busy={busy || undefined}>
      <span className="set-icon">{icon}</span>
      <div className="set-text"><strong>{title}</strong><span title={hint}>{desc}</span></div>
      {children && <div className="set-ctrl">{children}</div>}
    </div>
  );
}

export function Toggle({ on, onChange, disabled, label }: { on: boolean; onChange: (v: boolean) => void; disabled?: boolean; label?: string }) {
  return (
    <label className={`switch ${disabled ? 'off' : ''}`}>
      <input type="checkbox" checked={on} disabled={disabled} aria-label={label} onChange={(e) => onChange(e.target.checked)} />
      <span className="track"><span className="thumb" /></span>
    </label>
  );
}

// a small ••• or + dropdown that closes on any outside click
export function useMenu() {
  const [open, setOpen] = useState(false);
  useEffect(() => {
    if (!open) return;
    const close = () => setOpen(false);
    window.addEventListener('click', close);
    return () => window.removeEventListener('click', close);
  }, [open]);
  return [open, setOpen] as const;
}

// a centered sheet over a dimmed scrim. A press on the scrim or Escape calls onClose; locked ignores both while work runs.
// escape={false} is for sheets that listen for Escape on the window themselves
// onBack: a step after the first one; a back arrow sits left of the title and goes to the step before
export function Modal({ titleId, title, className, role = 'dialog', describedBy, onClose, onBack, backLabel = 'Back', escape = true, locked, children }: {
  titleId: string; title: ReactNode; className?: string; role?: 'dialog' | 'alertdialog'; describedBy?: string;
  onClose?: () => void; onBack?: () => void; backLabel?: string; escape?: boolean; locked?: boolean; children?: ReactNode;
}) {
  return (
    <div className="palette-scrim" onMouseDown={onClose && ((e) => { if (e.target === e.currentTarget && !locked) onClose(); })}
      onKeyDown={onClose && escape ? (e) => { if (e.key === 'Escape' && !locked) { e.stopPropagation(); onClose(); } } : undefined}>
      {/* Tab stays inside the dialog (focusTrap.ts) */}
      <div className={className ? `modal ${className}` : 'modal'} role={role} aria-modal="true" aria-labelledby={titleId} aria-describedby={describedBy}
        onKeyDown={(e) => {
          if (e.key !== 'Tab') return;
          const items = [...e.currentTarget.querySelectorAll<HTMLElement>(FOCUSABLE)];
          const next = trapTarget(items, document.activeElement as HTMLElement | null, e.shiftKey);
          if (next) { e.preventDefault(); next.focus(); }
        }}>
        {onBack
          ? <div className="modal-head"><button className="icon-btn modal-back" aria-label={backLabel} data-tip={backLabel} disabled={locked} onClick={onBack}><IconBack width={18} height={18} /></button><h2 id={titleId} tabIndex={-1} autoFocus>{title}</h2></div>
          : <h2 id={titleId}>{title}</h2>}
        {children}
      </div>
    </div>
  );
}

// the button row under a Modal: an optional start slot (a link or a destructive action) and the main actions at the end
export function ModalActions({ start, children }: { start?: ReactNode; children: ReactNode }) {
  return <div className="modal-actions">{start ?? <span />}<span className="modal-actions-end">{children}</span></div>;
}

// the card a settings list shows when it has nothing in it yet: an icon, a title, then a line and an action as children
export function EmptyState({ icon, title, children }: { icon: ReactNode; title: ReactNode; children?: ReactNode }) {
  return <div className="set-card set-zero"><span className="set-zero-icon">{icon}</span><strong>{title}</strong>{children}</div>;
}

export type SegOption<T extends string> = { id: T; label: ReactNode; ariaLabel?: string; tip?: string };

// the rounded segmented switch (.seg). kind sets the ARIA pattern: tabs for a view switch, radio inside a form,
// pressed for a pair of toggle buttons
export function Segmented<T extends string>({ options, value, onChange, kind, label, className, disabled, inline }: {
  options: SegOption<T>[]; value: T; onChange: (id: T) => void; kind: 'tabs' | 'radio' | 'pressed';
  label: string; className?: string; disabled?: boolean; inline?: boolean;
}) {
  const Wrap = inline ? 'span' : 'div';
  const role = kind === 'tabs' ? 'tablist' : kind === 'radio' ? 'radiogroup' : 'group';
  return (
    <Wrap className={className ? `seg ${className}` : 'seg'} role={role} aria-label={label}>
      {options.map((o) => {
        const on = o.id === value;
        const state = kind === 'tabs' ? { role: 'tab', 'aria-selected': on } : kind === 'radio' ? { role: 'radio', 'aria-checked': on } : { 'aria-pressed': on };
        return <button key={o.id} type="button" {...state} disabled={disabled} aria-label={o.ariaLabel} data-tip={o.tip} className={on ? 'on' : ''} onClick={() => onChange(o.id)}>{o.label}</button>;
      })}
    </Wrap>
  );
}

// a settings page or card while its first read is out: a heading bar and rows of bars in the page's own layout
export function SettingsSkeleton({ rows = 3, heading = true }: { rows?: number; heading?: boolean }) {
  return (
    <div className="set-skeleton" aria-busy="true" aria-label="Loading">
      {heading && <span className="skel skel-h" />}
      <div className="set-card">
        {Array.from({ length: rows }, (_, i) => (
          <div key={i} className="set-row skel-row">
            <span className="skel skel-icon" />
            <div className="set-text"><span className="skel skel-line-title" /><span className="skel skel-line-desc" /></div>
          </div>
        ))}
      </div>
    </div>
  );
}
