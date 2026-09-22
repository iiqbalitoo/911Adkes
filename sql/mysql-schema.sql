-- ============================================================
-- 911Adkes — MySQL SCHEMA (Rumahweb Shared Hosting)
-- Ported from canonical-schema.sql (PostgreSQL/Supabase)
-- ============================================================
-- Jalankan file ini di phpMyAdmin atau MySQL CLI.
-- Ganti DB_NAME di bawah sesuai database di cPanel.
-- ============================================================

SET NAMES utf8mb4;
SET FOREIGN_KEY_CHECKS = 0;

-- ============================================================
-- A. TABLES
-- ============================================================

CREATE TABLE IF NOT EXISTS `tickets` (
  `id` CHAR(36) NOT NULL DEFAULT (UUID()),
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  `updated_by` VARCHAR(255) DEFAULT NULL,
  `ticket_code` VARCHAR(20) NOT NULL,
  `full_name` VARCHAR(100) NOT NULL,
  `email` VARCHAR(150) DEFAULT NULL,
  `faculty` VARCHAR(20) NOT NULL,
  `study_program` VARCHAR(120) NOT NULL,
  `category` ENUM('AKADEMIK','UKT_FINANSIAL','FASILITAS','KEAMANAN_DIGITAL','ASPIRASI_GENERAL') NOT NULL,
  `title` VARCHAR(200) NOT NULL,
  `description` TEXT NOT NULL,
  `attachment_url` VARCHAR(500) DEFAULT NULL,
  `status` ENUM('PENDING','IN_REVIEW','AUDIENSI','RESOLVED','REJECTED') NOT NULL DEFAULT 'PENDING',
  `admin_notes` TEXT DEFAULT NULL,
  `verification_code` VARCHAR(6) NOT NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_tickets_ticket_code` (`ticket_code`),
  KEY `idx_tickets_status` (`status`),
  KEY `idx_tickets_created_at` (`created_at` DESC),
  KEY `idx_tickets_ticket_code` (`ticket_code`),
  KEY `idx_tickets_email_created` (`email`, `created_at` DESC)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `messages` (
  `id` CHAR(36) NOT NULL DEFAULT (UUID()),
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `ticket_code` VARCHAR(20) NOT NULL,
  `sender_type` ENUM('student','admin','ai') NOT NULL,
  `sender_name` VARCHAR(100) DEFAULT NULL,
  `message` TEXT NOT NULL,
  PRIMARY KEY (`id`),
  KEY `idx_messages_ticket_code` (`ticket_code`),
  KEY `idx_messages_ticket_sender_created` (`ticket_code`, `sender_type`, `created_at` DESC),
  CONSTRAINT `fk_messages_ticket_code` FOREIGN KEY (`ticket_code`) REFERENCES `tickets` (`ticket_code`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `ticket_access_attempts` (
  `id` CHAR(36) NOT NULL DEFAULT (UUID()),
  `ticket_code` VARCHAR(20) NOT NULL,
  `attempted_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `idx_attempts_code_attempted` (`ticket_code`, `attempted_at` DESC)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `admin_users` (
  `id` CHAR(36) NOT NULL DEFAULT (UUID()),
  `email` VARCHAR(255) NOT NULL,
  `password_hash` VARCHAR(255) NOT NULL,
  `role` ENUM('admin','superadmin') NOT NULL DEFAULT 'admin',
  `last_seen` DATETIME DEFAULT NULL,
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_admin_users_email` (`email`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `instagram_feeds` (
  `id` CHAR(36) NOT NULL DEFAULT (UUID()),
  `ig_id` VARCHAR(100) NOT NULL,
  `permalink` VARCHAR(500) NOT NULL,
  `caption` TEXT DEFAULT NULL,
  `thumbnail_url` VARCHAR(500) NOT NULL,
  `created_at_ig` DATETIME NOT NULL,
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_instagram_feeds_ig_id` (`ig_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `public_documents` (
  `id` CHAR(36) NOT NULL DEFAULT (UUID()),
  `type` ENUM('bank_isu','se_irama','policy_brief') NOT NULL,
  `title` VARCHAR(500) NOT NULL,
  `description` TEXT DEFAULT NULL,
  `url` VARCHAR(500) NOT NULL,
  `is_active` TINYINT(1) NOT NULL DEFAULT 1,
  `sort_order` INT NOT NULL DEFAULT 0,
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_public_documents_url` (`url`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `login_attempts` (
  `id` CHAR(36) NOT NULL DEFAULT (UUID()),
  `email` VARCHAR(255) NOT NULL,
  `attempted_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `idx_login_attempts_email_at` (`email`, `attempted_at` DESC)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

SET FOREIGN_KEY_CHECKS = 1;

-- ============================================================
-- B. SEED DATA
-- ============================================================

-- Seed admin (WAJIB ganti hash sebelum import!)
-- Generate hash baru: echo password_hash('password-anda', PASSWORD_BCRYPT);
-- Jangan deploy dengan hash placeholder — login admin akan gagal.
INSERT INTO `admin_users` (`id`, `email`, `password_hash`, `role`) VALUES
  (UUID(), 'admin@kemahasiswaan.tech', '$2y$10$PLACEHOLDER_HASH_GANTI_SEBELUM_DEPLOY', 'superadmin')
ON DUPLICATE KEY UPDATE `email` = `email`;

INSERT INTO `public_documents` (`type`, `title`, `description`, `url`, `sort_order`) VALUES
  ('bank_isu', 'Inventaris Isu Fakultas UPNVJ',
   'Spreadsheet inventaris isu per fakultas (Akademik, UKT/Finansial, Fasilitas, Layanan, Administrasi, Kebijakan, Transparansi). Dikelola perwakilan tiap fakultas.',
   'https://docs.google.com/spreadsheets/d/1XmixY-Z6Sk8yqVrGJjF95uGTttKEPbROrfGUAFTBCp8/edit', 1),
  ('policy_brief', 'Policy Brief UPNVJ 2026',
   'Policy brief resmi BEM UPNVJ Kabinet Gelora Juang, kajian kebijakan berbasis data untuk pengawalan isu kampus.',
   'https://drive.google.com/file/d/1K07YaWHODma-i7shwXuYnwpGJSbixvcy/view', 1),
  ('se_irama', 'Edisi 1 · Paradoks Modernisasi Parkir di Tengah Realitas Keterbatasan Lahan Parkir UPNVJ',
   'Kajian SeIRAMA (Sentra Isu Mahasiswa) tentang sistem parkir berbasis keanggotaan UPNVJ: analisis kebijakan, respons 516 responden mahasiswa, dan perbandingan antar kampus.',
   'https://docs.google.com/document/d/1vR5-dn7RXu6GtrcByB6ojo609yjvOy_yy84dI9pm0AY/edit', 1),
  ('se_irama', 'Edisi 2 · Disorientasi Fasilitas dan Kelumpuhan Digital UPNVJ',
   'Kajian SeIRAMA (Sentra Isu Mahasiswa) hasil Gelora Suara: pemetaan isu lintas 7 fakultas soal fasilitas, sistem digital, akademik, UKT, dan kesejahteraan mahasiswa.',
   'https://docs.google.com/document/d/1tMY3fDcheRkeWh8cws56fC1DTF5iEs2hT_HBZ8L-kv8/edit', 2)
ON DUPLICATE KEY UPDATE `title` = VALUES(`title`);
