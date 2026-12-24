import bcrypt from "bcryptjs";
import { PrismaClient } from "@prisma/client";

const prisma = new PrismaClient();

const permissionModules = [
  "pos",
  "nalozi",
  "robno",
  "kalkulacije",
  "izlazni_racuni",
  "ulazni_racuni",
  "izvodi",
  "plate",
  "osnovna_sredstva",
  "pdv",
  "zavrsni_racun",
  "izvjestaji"
];

async function seedPermissionsIfMissing({ agencijaId, korisnikId, firmaId, actions }) {
  const existing = await prisma.korisnikPravo.count({
    where: {
      agencija_id: agencijaId,
      korisnik_id: korisnikId,
      firma_id: firmaId
    }
  });

  if (existing > 0) {
    return;
  }

  await prisma.korisnikPravo.createMany({
    data: permissionModules.flatMap((modul) =>
      actions.map((akcija) => ({
        agencija_id: agencijaId,
        korisnik_id: korisnikId,
        firma_id: firmaId,
        modul,
        akcija,
        dozvoljeno: true
      }))
    )
  });
}

async function main() {
  const demoPassword = process.env.DEMO_SEED_PASSWORD;
  if (!demoPassword || [...demoPassword.trim()].length < 16 || Buffer.byteLength(demoPassword) > 72) {
    throw Error("Za demo naloge postavite DEMO_SEED_PASSWORD od najmanje 16 znakova i najviše 72 bajta.");
  }
  const lozinkaHash = await bcrypt.hash(demoPassword, 12);

  const agencija = await prisma.agencija.upsert({
    where: {
      pib: "00000001"
    },
    update: {},
    create: {
      naziv: "Demo agencija",
      pib: "00000001",
      grad: "Podgorica",
      email: "agencija@example.com"
    }
  });

  const firma = await prisma.firma.upsert({
    where: {
      id: "00000000-0000-0000-0000-000000000001"
    },
    update: {},
    create: {
      id: "00000000-0000-0000-0000-000000000001",
      agencija_id: agencija.id,
      naziv: "Demo firma",
      pib: "00000002",
      grad: "Podgorica"
    }
  });

  if (firma.agencija_id !== agencija.id) throw Error("Pogrešna demo firma.");

  const agencijskiKorisnik = await prisma.korisnik.upsert({
    where: {
      korisnicko_ime: "agencija"
    },
    update: {},
    create: {
      korisnicko_ime: "agencija",
      lozinka_hash: lozinkaHash,
      rola: "admin_agencije",
      agencija_id: agencija.id
    }
  });

  const radnikAgencije = await prisma.korisnik.upsert({
    where: {
      korisnicko_ime: "radnik"
    },
    update: {},
    create: {
      korisnicko_ime: "radnik",
      lozinka_hash: lozinkaHash,
      rola: "korisnik_agencije",
      agencija_id: agencija.id
    }
  });

  const klijent = await prisma.korisnik.upsert({
    where: {
      korisnicko_ime: "klijent"
    },
    update: {},
    create: {
      korisnicko_ime: "klijent",
      lozinka_hash: lozinkaHash,
      rola: "klijent",
      agencija_id: agencija.id
    }
  });

  for (const [user, role] of [[agencijskiKorisnik, "admin_agencije"], [radnikAgencije, "korisnik_agencije"], [klijent, "klijent"]]) {
    if (user.agencija_id !== agencija.id || user.rola !== role || user.is_deleted) {
      throw Error("Demo korisnik već pripada drugom kontekstu.");
    }
  }

  await prisma.korisnikFirma.upsert({
    where: {
      korisnik_id_firma_id: {
        korisnik_id: agencijskiKorisnik.id,
        firma_id: firma.id
      }
    },
    update: {},
    create: {
      korisnik_id: agencijskiKorisnik.id,
      firma_id: firma.id
    }
  });

  await prisma.korisnikFirma.upsert({
    where: {
      korisnik_id_firma_id: {
        korisnik_id: radnikAgencije.id,
        firma_id: firma.id
      }
    },
    update: {},
    create: {
      korisnik_id: radnikAgencije.id,
      firma_id: firma.id
    }
  });

  await prisma.korisnikFirma.upsert({
    where: {
      korisnik_id_firma_id: {
        korisnik_id: klijent.id,
        firma_id: firma.id
      }
    },
    update: {},
    create: {
      korisnik_id: klijent.id,
      firma_id: firma.id
    }
  });

  await seedPermissionsIfMissing({
    agencijaId: agencija.id,
    korisnikId: radnikAgencije.id,
    firmaId: firma.id,
    actions: ["view", "create", "update"]
  });

  await seedPermissionsIfMissing({
    agencijaId: agencija.id,
    korisnikId: klijent.id,
    firmaId: firma.id,
    actions: ["view"]
  });

  console.log("Demo korisnici su spremni.");
}

main()
  .catch((error) => {
    console.error(error);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
