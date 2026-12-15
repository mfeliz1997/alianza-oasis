'use client';

import { Info } from 'lucide-react';
import { useLanguage } from '@/components/entre-hermanos/language-provider';

export type DisclaimerTopic = 'services' | 'volunteers' | 'gifts';
const short: Record<DisclaimerTopic, string> = {
  services: 'Cada servicio es un acuerdo entre hermanos. La iglesia no se hace responsable de los trabajos ni de los pagos.',
  volunteers: 'La ayuda voluntaria es entre hermanos. La iglesia no se hace responsable de lo que pase al ayudar o recibir ayuda.',
  gifts: 'Las donaciones son entre hermanos. La iglesia no revisa ni se hace responsable de lo que se dona.',
};
const more: Record<DisclaimerTopic, string[]> = {
  services: ['Pon de acuerdo el trabajo, el precio y la fecha directamente con la persona.', 'La iglesia no contrata, no recomienda ni garantiza a nadie, y no responde por daños, pérdidas ni desacuerdos.', 'Para trabajos grandes, pide referencias y deja lo acordado por escrito. No pagues todo por adelantado.'],
  volunteers: ['La iglesia solo conecta a los hermanos. No supervisa la ayuda ni responde por daños, accidentes ni pérdidas.', 'Cuida tu seguridad: la primera vez, encuéntrate en un lugar conocido o ve acompañado.', 'Nunca compartas contraseñas, códigos ni datos de tu banco.'],
  gifts: ['La iglesia no revisa el estado, la seguridad ni el origen de lo que se dona, y no responde por ello.', 'Revisa lo que recibes antes de usarlo, sobre todo cosas de bebés o aparatos eléctricos.', 'Para recoger o entregar, escojan un lugar conocido. Nadie debe pedir dinero por algo donado.'],
};

/** Aviso discreto: una línea, y "Leer más" para el detalle. No bloquea nada. */
export function Disclaimer({ topic, className = '' }: { topic: DisclaimerTopic; className?: string }) {
  const { t } = useLanguage();
  return <details className={`disclaimer ${className}`}>
    <summary><Info size={16} aria-hidden="true" /><span>{t(short[topic])}</span><em>{t('Leer más')}</em></summary>
    <ul>{more[topic].map(x => <li key={x}>{t(x)}</li>)}<li>{t('Tu nombre y teléfono solo los ven los hermanos de la iglesia.')}</li></ul>
  </details>;
}
