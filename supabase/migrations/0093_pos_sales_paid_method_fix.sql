-- 0093 · Corrección de 0092: al anular una venta (pagada o QR pendiente) el
-- método de pago se conserva como registro; la constraint debe permitirlo.

alter table public.pos_sales
  drop constraint pos_sales_paid_method;

alter table public.pos_sales
  add constraint pos_sales_paid_method check (
    (status = 'paid' and payment_method is not null)
    or (status = 'pending_payment' and payment_method = 'qr')
    or (status = 'charged' and payment_method is null)
    or (status = 'voided')
  );
