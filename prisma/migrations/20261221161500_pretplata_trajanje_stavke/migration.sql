-- Samo stavke preuzete iz ponude automatski prate trajanje i vrstu paketa.
-- Ne zaključivati po datumu jer odvojeni GRATIS može isteći istog dana.
ALTER TABLE agencija_pretplata_stavke
  ADD COLUMN prati_pretplatu BOOLEAN NOT NULL DEFAULT false;
