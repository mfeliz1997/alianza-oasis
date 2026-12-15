'use client';

import { useEffect, useId, useState } from 'react';
import { ChevronDown } from 'lucide-react';

/** Tarjeta que se abre y se cierra. En el celular empieza cerrada para no hacer la página larguísima; en pantalla grande, abierta. */
export function Fold({ title, count, children, open: initial, className = '' }: { title: React.ReactNode; count?: number; children: React.ReactNode; open?: boolean; className?: string }) {
  const [open, setOpen] = useState(initial ?? true);
  const id = useId();
  useEffect(() => { if (initial === undefined) setOpen(window.matchMedia('(min-width: 801px)').matches); }, [initial]);
  return <section className={`admin-card fold${open ? ' is-open' : ''} ${className}`}>
    <h2><button type="button" className="fold-head" aria-expanded={open} aria-controls={id} onClick={() => setOpen(o => !o)}><span>{title}</span>{count !== undefined && <em className="fold-count">{count}</em>}<ChevronDown size={24} aria-hidden="true" /></button></h2>
    <div id={id} className="fold-body" hidden={!open}>{children}</div>
  </section>;
}
