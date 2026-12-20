-- Én rad per synkkode. id er SHA-256 av koden, blob er kryptert på klienten.
CREATE TABLE IF NOT EXISTS vaults (
  id TEXT PRIMARY KEY,
  blob TEXT NOT NULL,
  updated INTEGER NOT NULL,
  created INTEGER NOT NULL
);
