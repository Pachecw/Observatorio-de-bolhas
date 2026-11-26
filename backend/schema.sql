CREATE DATABASE IF NOT EXISTS observatorio_bolhas CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
USE observatorio_bolhas;

CREATE TABLE IF NOT EXISTS videos (
  video_id VARCHAR(11) CHARACTER SET ascii COLLATE ascii_bin PRIMARY KEY,
  titulo VARCHAR(255) NOT NULL,
  categoria VARCHAR(80) NOT NULL
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS eventos (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  tipo ENUM('video','clique','pesquisa') NOT NULL,
  site VARCHAR(80) NOT NULL,
  categoria VARCHAR(80) NOT NULL DEFAULT 'Outros',
  titulo VARCHAR(255) DEFAULT NULL,
  video_id VARCHAR(11) CHARACTER SET ascii COLLATE ascii_bin DEFAULT NULL,
  duracao_segundos INT UNSIGNED NOT NULL DEFAULT 0,
  criado_em DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  INDEX idx_criado (criado_em),
  INDEX idx_tipo_criado (tipo, criado_em),
  INDEX idx_categoria_criado (categoria, criado_em),
  CONSTRAINT fk_eventos_video FOREIGN KEY (video_id)
    REFERENCES videos (video_id) ON DELETE CASCADE
) ENGINE=InnoDB;