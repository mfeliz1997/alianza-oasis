'use client';

import { useState } from 'react';
import { Camera, Check, Gift, HandHeart, MessageCircle, MousePointerClick, Search, Wrench } from 'lucide-react';
import { Modal } from '@/components/entre-hermanos/modal';
import { useLanguage } from '@/components/entre-hermanos/language-provider';

type Topic = 'services' | 'volunteers' | 'gifts';
type Icon = typeof Search;
const guide: Record<Topic, { label: string; icon: Icon; steps: { icon: Icon; text: string }[] }> = {
  services: { label: 'Servicios', icon: Wrench, steps: [
    { icon: MousePointerClick, text: 'Toca Servicios.' },
    { icon: Search, text: 'Escribe lo que necesitas, por ejemplo plomería, y toca Buscar.' },
    { icon: MessageCircle, text: 'Toca Escribir por WhatsApp o Llamar. Es la persona que te va a ayudar.' },
    { icon: Check, text: '¿Tienes un oficio? Toca Ofrecer mi servicio y sigue los 3 pasos.' },
  ] },
  volunteers: { label: 'Voluntarios', icon: HandHeart, steps: [
    { icon: MousePointerClick, text: 'Toca Voluntarios.' },
    { icon: HandHeart, text: '¿Puedes ayudar? Toca Quiero ayudar. ¿Necesitas algo? Toca Necesito ayuda.' },
    { icon: Check, text: 'Escribe qué es y toca Publicar ahora.' },
    { icon: MessageCircle, text: 'Para hablar con alguien, toca su botón verde. Se abre WhatsApp con el mensaje listo.' },
  ] },
  gifts: { label: 'Donar', icon: Gift, steps: [
    { icon: MousePointerClick, text: 'Toca Donar.' },
    { icon: Camera, text: 'Toca Tengo algo para donar, sube una foto y escribe qué es.' },
    { icon: MessageCircle, text: '¿Quieres algo que vieron? Toca Lo quiero. Se abre WhatsApp.' },
    { icon: Check, text: 'Cuando ya lo donaste, toca Ya se donó.' },
  ] },
};

/** Ayuda paso a paso: una pestaña por sección, pasos cortos con dibujo y número. */
export function HelpGuide({ start, close }: { start: Topic; close: () => void }) {
  const { t } = useLanguage();
  const [topic, setTopic] = useState<Topic>(start);
  const current = guide[topic];
  return <Modal title={t('¿Cómo se usa?')} close={close}>
    <div className="help-tabs" role="tablist" aria-label={t('¿Cómo se usa?')}>
      {(Object.keys(guide) as Topic[]).map(k => { const Icon = guide[k].icon; return <button key={k} type="button" role="tab" aria-selected={topic === k} className={topic === k ? 'active' : ''} onClick={() => setTopic(k)}><Icon size={20} aria-hidden="true" />{t(guide[k].label)}</button>; })}
    </div>
    <ol className="help-steps" role="tabpanel">
      {current.steps.map((s, i) => { const Icon = s.icon; return <li key={s.text}><span className="help-num" aria-hidden="true">{i + 1}</span><span className="help-text">{t(s.text)}</span><Icon size={30} className="help-icon" aria-hidden="true" /></li>; })}
    </ol>
    <p className="help-tip">{t('¿Todavía no puedes? Pídele a un hermano que se siente contigo y lo hagan juntos.')}</p>
    <p className="help-legal">{t('Todo es entre hermanos. La iglesia no se hace responsable de los trabajos, ayudas ni donaciones.')}</p>
    <button type="button" className="button primary" onClick={close}>{t('Entendido')}</button>
  </Modal>;
}
