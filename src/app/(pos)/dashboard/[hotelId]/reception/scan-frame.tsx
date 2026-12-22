/**
 * Marco del visor de escaneo (etapa 5): esquinas blancas, línea central de
 * lectura y la leyenda «Apuntá al QR del huésped» sobre el video en vivo
 * (o sobre el fondo oscuro cuando la cámara todavía no abre).
 */
export function ScanFrameOverlay() {
  return (
    <div aria-hidden="true" className="pointer-events-none absolute inset-0">
      <span className="absolute top-4 left-4 h-10 w-10 rounded-tl-[20px] border-t-4 border-l-4 border-white/90" />
      <span className="absolute top-4 right-4 h-10 w-10 rounded-tr-[20px] border-t-4 border-r-4 border-white/90" />
      <span className="absolute bottom-4 left-4 h-10 w-10 rounded-bl-[20px] border-b-4 border-l-4 border-white/90" />
      <span className="absolute right-4 bottom-4 h-10 w-10 rounded-br-[20px] border-r-4 border-b-4 border-white/90" />
      <span className="absolute top-1/2 right-[16%] left-[16%] h-0.5 -translate-y-1/2 bg-[#7FD1C4]" />
      <span className="absolute inset-x-0 bottom-5 text-center text-sm font-medium text-white/90">
        Apuntá al QR del huésped
      </span>
    </div>
  );
}
