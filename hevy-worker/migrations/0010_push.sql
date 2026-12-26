-- Aparelhos que pediram lembretes no iPhone ou no navegador. Só cria uma tabela nova: não altera nenhuma outra.
-- times_json: minutos da semana no fuso da pessoa (domingo 0:00 é zero). O texto do aviso fica só no aparelho.
CREATE TABLE IF NOT EXISTS push_devices (
  owner_id TEXT NOT NULL,
  endpoint TEXT NOT NULL,
  times_json TEXT NOT NULL,
  zone TEXT NOT NULL,
  saved_at TEXT NOT NULL,
  PRIMARY KEY (owner_id, endpoint)
);
