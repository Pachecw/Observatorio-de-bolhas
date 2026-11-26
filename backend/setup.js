require('dotenv').config();
const fs = require('fs');
const path = require('path');
const mysql = require('mysql2/promise');

async function configurarBanco() {
  const db = await mysql.createConnection({
    host: process.env.DB_HOST || 'localhost',
    port: Number(process.env.DB_PORT || 3306),
    user: process.env.DB_USER || 'root',
    password: process.env.DB_PASSWORD || '',
    multipleStatements: true
  });

  try {
    const schema = fs.readFileSync(path.join(__dirname, 'schema.sql'), 'utf8');
    await db.query(schema);

    const [colunas] = await db.query("SHOW COLUMNS FROM eventos LIKE 'video_id'");
    if (colunas.length === 0) {
      await db.query(`
        ALTER TABLE eventos
          ADD COLUMN video_id VARCHAR(11) CHARACTER SET ascii COLLATE ascii_bin
            DEFAULT NULL AFTER titulo,
          ADD CONSTRAINT fk_eventos_video FOREIGN KEY (video_id)
            REFERENCES videos (video_id) ON DELETE CASCADE
      `);
    }

    console.log('Banco de dados configurado!');
  } finally {
    await db.end();
  }
}

configurarBanco().catch(error => {
  console.error(error.message);
  process.exitCode = 1;
});