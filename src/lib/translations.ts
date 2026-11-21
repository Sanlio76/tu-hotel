export type Lang = "es" | "en";

const es = {
  reservar: "Reservar",
  verHabitaciones: "Ver habitaciones",
  habitaciones: "Habitaciones",
  servicios: "Servicios",
  galeria: "Galería",
  contacto: "Contacto",
  consultar: "Consultar",
  solicitarReserva: "Solicitar reserva",
  enviarSolicitud: "Enviar solicitud",
  porNoche: "por noche",
  sinDisponibilidad: "Sin disponibilidad",
  elegirFechas: "Elegí tus fechas para ver la disponibilidad.",
  completarFormulario: "Completá el formulario y te contactamos para confirmar.",
  ingreso: "Ingreso",
  salida: "Salida",
  nombreCompleto: "Nombre completo",
  email: "Email",
  telefono: "Teléfono",
  categoria: "Categoría",
  elegirHabitacion: "Elegí una habitación",
  proximamente: "Próximamente.",
  hasta: "Hasta",
  huespedes: "huéspedes",
  de: "de",
  libres: "libres",
} as const;

const en: Record<keyof typeof es, string> = {
  reservar: "Book",
  verHabitaciones: "View rooms",
  habitaciones: "Rooms",
  servicios: "Services",
  galeria: "Gallery",
  contacto: "Contact",
  consultar: "Check",
  solicitarReserva: "Request booking",
  enviarSolicitud: "Send request",
  porNoche: "per night",
  sinDisponibilidad: "No availability",
  elegirFechas: "Choose your dates to see availability.",
  completarFormulario: "Fill out the form and we'll contact you to confirm.",
  ingreso: "Check-in",
  salida: "Check-out",
  nombreCompleto: "Full name",
  email: "Email",
  telefono: "Phone",
  categoria: "Category",
  elegirHabitacion: "Choose a room",
  proximamente: "Coming soon.",
  hasta: "Up to",
  huespedes: "guests",
  de: "of",
  libres: "available",
} as const;

export const T = { es, en } as const;

export function parseLang(value?: string): Lang {
  return value === "en" ? "en" : "es";
}
