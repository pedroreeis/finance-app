"use client";

import { X } from "lucide-react";
import { useEffect, useId, useRef, useState, type ReactNode } from "react";

export function ResponsiveSheet({
  trigger,
  title,
  description,
  children,
  triggerClassName = "button secondary",
  size = "default"
}: {
  trigger: ReactNode;
  title: string;
  description?: string;
  children: ReactNode;
  triggerClassName?: string;
  size?: "default" | "wide";
}) {
  const [open, setOpen] = useState(false);
  const titleId = useId();
  const triggerRef = useRef<HTMLButtonElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);
  const panelRef = useRef<HTMLElement>(null);

  useEffect(() => {
    if (!open) return;
    const previousOverflow = document.body.style.overflow;
    const trigger = triggerRef.current;
    document.body.style.overflow = "hidden";
    closeRef.current?.focus();

    function onKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        event.preventDefault();
        setOpen(false);
        return;
      }
      if (event.key !== "Tab" || !panelRef.current) return;
      const focusable = Array.from(
        panelRef.current.querySelectorAll<HTMLElement>(
          'button:not([disabled]), a[href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'
        )
      ).filter((element) => !element.hasAttribute("hidden"));
      if (!focusable.length) return;
      const first = focusable[0];
      const last = focusable.at(-1)!;
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    }

    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.body.style.overflow = previousOverflow;
      document.removeEventListener("keydown", onKeyDown);
      trigger?.focus();
    };
  }, [open]);

  return (
    <>
      <button
        ref={triggerRef}
        type="button"
        className={triggerClassName}
        onClick={() => setOpen(true)}
        aria-haspopup="dialog"
      >
        {trigger}
      </button>
      {open ? (
        <div className="sheet-layer" onMouseDown={() => setOpen(false)}>
          <section
            ref={panelRef}
            className={`sheet-panel ${size === "wide" ? "wide" : ""}`}
            role="dialog"
            aria-modal="true"
            aria-labelledby={titleId}
            onMouseDown={(event) => event.stopPropagation()}
          >
            <span className="sheet-grabber" aria-hidden="true" />
            <header className="sheet-head">
              <div>
                <h2 id={titleId}>{title}</h2>
                {description ? <p>{description}</p> : null}
              </div>
              <button
                ref={closeRef}
                type="button"
                className="sheet-close"
                onClick={() => setOpen(false)}
                aria-label="Fechar"
              >
                <X size={19} />
              </button>
            </header>
            <div
              className="sheet-body"
              onSubmit={(event) => {
                const form = event.target;
                if (
                  event.defaultPrevented ||
                  !(form instanceof HTMLFormElement) ||
                  !form.checkValidity()
                )
                  return;
                window.setTimeout(() => setOpen(false), 0);
              }}
            >
              {children}
            </div>
          </section>
        </div>
      ) : null}
    </>
  );
}
