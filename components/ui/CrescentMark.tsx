/**
 * Las dos medialunas del logo (azul y arena), sin texto.
 * Animación solo con CSS (transform/opacity): entran girando y luego "respiran".
 */
export function CrescentMark({ width = 132 }: { width?: number }) {
  const height = Math.round((width * 320) / 360);
  return (
    <div className="relative" style={{ width, height }} aria-hidden>
      <span className="crescent-in-sand absolute inset-0">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/images/loader-sand.png" alt="" width={360} height={320} fetchPriority="high" decoding="async" className="crescent-idle-sand h-full w-full select-none" draggable={false} />
      </span>
      <span className="crescent-in-blue absolute inset-0">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/images/loader-blue.png" alt="" width={360} height={320} fetchPriority="high" decoding="async" className="crescent-idle-blue h-full w-full select-none" draggable={false} />
      </span>
    </div>
  );
}
