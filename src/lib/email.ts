import { z } from "zod";

const emailSchema = z.object({
  to: z.string().email(),
  subject: z.string().min(1),
  text: z.string().optional(),
  html: z.string().optional(),
});

export type EmailInput = z.infer<typeof emailSchema>;
export type EmailResult = { sent: boolean; simulated: boolean };

/**
 * Envía un email transaccional vía Resend.
 *
 * Mientras no haya `RESEND_API_KEY` y `EMAIL_ENABLED=true`, **simula** el envío
 * (loguea) y no contacta a ningún proveedor. Así la app funciona en desarrollo
 * y staging sin mandar emails reales (A-10).
 */
export async function sendEmail(input: EmailInput): Promise<EmailResult> {
  const parsed = emailSchema.safeParse(input);
  if (!parsed.success) {
    throw new Error(`Email inválido: ${parsed.error.message}`);
  }

  const apiKey = process.env.RESEND_API_KEY;
  const enabled = process.env.EMAIL_ENABLED === "true";

  if (!apiKey || !enabled) {
    console.log(
      `[email simulado] → ${parsed.data.to}: "${parsed.data.subject}"`,
    );
    return { sent: false, simulated: true };
  }

  const from = process.env.EMAIL_FROM ?? "La Giraldilla <onboarding@resend.dev>";

  const response = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${apiKey}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      from,
      to: [parsed.data.to],
      subject: parsed.data.subject,
      text: parsed.data.text,
      html: parsed.data.html,
    }),
  });

  if (!response.ok) {
    const detail = await response.text();
    throw new Error(`Resend falló (${response.status}): ${detail}`);
  }

  return { sent: true, simulated: false };
}
