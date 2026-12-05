import { MessageCircle } from 'lucide-react';

/** Enlace a un chat de WhatsApp (wa.me). El número viene de los ajustes de la plataforma, solo dígitos. */
export function whatsappUrl(number: string, message?: string | null) {
  return `https://wa.me/${number}${message ? `?text=${encodeURIComponent(message)}` : ''}`;
}

/** Botón flotante de contacto por WhatsApp (página principal). Sin número configurado no se muestra. */
export function WhatsAppButton({ number, message }: { number: string | null; message?: string | null }) {
  if (!number) return null;
  return (
    <a
      href={whatsappUrl(number, message)}
      target="_blank"
      rel="noopener noreferrer"
      aria-label="Escríbenos por WhatsApp (se abre en una pestaña nueva)"
      className="fixed bottom-5 right-5 z-40 inline-flex items-center gap-2 rounded-full bg-[#25D366] px-4 py-3 text-sm font-semibold text-[#063b1d] shadow-lg shadow-black/30 transition hover:brightness-110 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#25D366] sm:bottom-6 sm:right-6"
    >
      <MessageCircle className="size-5" aria-hidden />
      <span>WhatsApp</span>
    </a>
  );
}
