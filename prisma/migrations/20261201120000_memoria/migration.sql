-- Etapa 7 — Memória: novos tipos de nota, caixa de entrada, código, fonte e arquivos.
ALTER TYPE "NoteType" ADD VALUE IF NOT EXISTS 'SNIPPET';
ALTER TYPE "NoteType" ADD VALUE IF NOT EXISTS 'PROMPT';
ALTER TYPE "NoteType" ADD VALUE IF NOT EXISTS 'SUMMARY';
ALTER TYPE "NoteType" ADD VALUE IF NOT EXISTS 'GLOSSARY';
ALTER TYPE "NoteType" ADD VALUE IF NOT EXISTS 'VOICE';

ALTER TABLE "notes"
  ADD COLUMN "in_inbox" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN "language" VARCHAR(30),
  ADD COLUMN "source_ref" TEXT,
  ADD COLUMN "file_key" TEXT,
  ADD COLUMN "mime_type" VARCHAR(120),
  ADD COLUMN "size_bytes" INTEGER;

CREATE INDEX "notes_user_id_in_inbox_idx" ON "notes"("user_id", "in_inbox");

-- arquivo: no máximo 10 MB
ALTER TABLE "notes" ADD CONSTRAINT "notes_size_bytes_check" CHECK ("size_bytes" IS NULL OR ("size_bytes" >= 0 AND "size_bytes" <= 10485760));
