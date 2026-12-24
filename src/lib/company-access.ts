import type { Rola } from "@prisma/client";
import { podgoricaBusinessDate } from "./direct-portal-policy";

export function assignmentOn(userId: string, day = podgoricaBusinessDate()) {
  return {
    korisnik_id: userId, is_deleted: false,
    AND: [
      { OR: [{ valid_from: null }, { valid_from: { lte: day } }] },
      { OR: [{ valid_to: null }, { valid_to: { gte: day } }] }
    ]
  };
}

export function accessibleCompanies(user: { id: string; agencija_id: string; rola: Rola }) {
  return {
    agencija_id: user.agencija_id, aktivan: true, is_deleted: false,
    ...(user.rola === "admin_agencije" ? {} : { korisnici: { some: assignmentOn(user.id) } })
  };
}
