export default function PosLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  // Pantalla de venta a pantalla completa: sin menú lateral ni chrome del panel.
  return <div className="min-h-dvh bg-stone-100">{children}</div>;
}
