-- Etapa 9: Notificações e Relatórios
ALTER TABLE "users" ADD COLUMN "briefing_time" VARCHAR(5) NOT NULL DEFAULT '07:00';
ALTER TABLE "users" ADD COLUMN "quiet_start" VARCHAR(5) DEFAULT '22:00';
ALTER TABLE "users" ADD COLUMN "quiet_end" VARCHAR(5) DEFAULT '07:00';
ALTER TABLE "users" ADD COLUMN "notified_at" TIMESTAMPTZ(3);
ALTER TABLE "users" ADD CONSTRAINT "users_briefing_time_fmt" CHECK ("briefing_time" ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$');
-- entrega por push: avisos pendentes são buscados por horário
CREATE INDEX "notifications_pending_push_idx" ON "notifications" ("scheduled_for") WHERE "sent_at" IS NULL AND "failed_at" IS NULL AND "channel" = 'PUSH';
