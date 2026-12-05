-- Botón de WhatsApp de la página principal (configurable por SUPERADMIN)
ALTER TABLE "platform_settings"
  ADD COLUMN "whatsapp_number" VARCHAR(15),
  ADD COLUMN "whatsapp_message" VARCHAR(200);
