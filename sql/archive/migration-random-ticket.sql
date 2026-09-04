-- Migration: random ticket_code (non-sequential, unpredictable)
-- Jalankan di Supabase SQL Editor

-- 1. Hapus default sequential & sequence
ALTER TABLE tickets ALTER COLUMN ticket_code DROP DEFAULT;
DROP SEQUENCE IF EXISTS ticket_seq;

-- 2. Update existing ticket codes ke format baru (TK-XXXX random)
-- Biarkan existing codes apa adanya, hanya buat ke depannya pakai random
