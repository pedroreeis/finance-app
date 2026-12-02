"use client";

export function ConfirmSubmit({ label, message, className = "button danger small" }: { label: string; message: string; className?: string }) {
  return <button className={className} type="submit" onClick={(event) => { if (!window.confirm(message)) event.preventDefault(); }}>{label}</button>;
}
