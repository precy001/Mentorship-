/**
 * Lagos State LGA / LCDA pairings (the original service-area list, based on the LASIEC listing).
 * Single source for prisma/seed.ts and for the restore migration
 * 20261114120000_restore_service_areas. Keep the migration's INSERT rows in sync with this list;
 * api/test/service-areas.data.spec.ts fails if they drift apart.
 */
export type ServiceAreaSeed = readonly [state: string, lga: string, lcda: string];

export const SERVICE_AREAS: readonly ServiceAreaSeed[] = [
  ['Lagos', 'Agege', 'Orile Agege LCDA'],
  ['Lagos', 'Ajeromi-Ifelodun', 'Ifelodun LCDA'],
  ['Lagos', 'Alimosho', 'Agbado-Oke Odo LCDA'], ['Lagos', 'Alimosho', 'Ayobo-Ipaja LCDA'], ['Lagos', 'Alimosho', 'Egbe-Idimu LCDA'], ['Lagos', 'Alimosho', 'Mosan-Okunola LCDA'], ['Lagos', 'Alimosho', 'Igando-Ikotun LCDA'],
  ['Lagos', 'Amuwo-Odofin', 'Oriade LCDA'],
  ['Lagos', 'Apapa', 'Apapa Iganmu LCDA'],
  ['Lagos', 'Badagry', 'Olorunda LCDA'], ['Lagos', 'Badagry', 'Badagry West LCDA'],
  ['Lagos', 'Epe', 'Eredo LCDA'], ['Lagos', 'Epe', 'Ikosi-Ejirin LCDA'],
  ['Lagos', 'Eti-Osa', 'Ikoyi-Obalende LCDA'], ['Lagos', 'Eti-Osa', 'Iru/Victoria Island LCDA'],
  ['Lagos', 'Ibeju-Lekki', 'Lekki LCDA'],
  ['Lagos', 'Ifako-Ijaiye', 'Ojokoro LCDA'],
  ['Lagos', 'Ikeja', 'Onigbongbo LCDA'], ['Lagos', 'Ikeja', 'Ojodu LCDA'],
  ['Lagos', 'Ikorodu', 'Igbogbo-Baiyeku LCDA'], ['Lagos', 'Ikorodu', 'Ijede LCDA'], ['Lagos', 'Ikorodu', 'Imota LCDA'], ['Lagos', 'Ikorodu', 'Ikorodu North LCDA'], ['Lagos', 'Ikorodu', 'Ikorodu West LCDA'],
  ['Lagos', 'Kosofe', 'Agboyi-Ketu LCDA'], ['Lagos', 'Kosofe', 'Ikosi-Isheri LCDA'],
  ['Lagos', 'Lagos Island', 'Lagos Island East LCDA'],
  ['Lagos', 'Lagos Mainland', 'Yaba LCDA'],
  ['Lagos', 'Mushin', 'Odi-Olowo/Ojuwoye LCDA'],
  ['Lagos', 'Ojo', 'Iba LCDA'], ['Lagos', 'Ojo', 'Oto-Awori LCDA'],
  ['Lagos', 'Oshodi-Isolo', 'Ejigbo LCDA'], ['Lagos', 'Oshodi-Isolo', 'Isolo LCDA'],
  ['Lagos', 'Shomolu', 'Bariga LCDA'],
  ['Lagos', 'Surulere', 'Coker-Aguda LCDA'], ['Lagos', 'Surulere', 'Itire-Ikate LCDA'],
  ['Lagos', 'Other / not listed', 'Other LCDA'],
];

/**
 * The 20 LGAs' own council areas (the part of each LGA that isn't in one of its LCDAs, e.g. Ikorodu town). With the
 * 37 LCDAs (the 36 above plus MISSING_LCDAS) they make Lagos's 57 LGAs/LCDAs, all shown in one list at sign-up.
 * Added by migration 20261230090000_lga_council_areas; keep the two in sync (api/test/review-update.spec.ts checks).
 */
export const councilAreaName = (lga: string) => `${lga} Local Government`;
export const LGA_COUNCIL_AREAS: readonly ServiceAreaSeed[] = [
  'Agege', 'Ajeromi-Ifelodun', 'Alimosho', 'Amuwo-Odofin', 'Apapa', 'Badagry', 'Epe', 'Eti-Osa', 'Ibeju-Lekki', 'Ifako-Ijaiye',
  'Ikeja', 'Ikorodu', 'Kosofe', 'Lagos Island', 'Lagos Mainland', 'Mushin', 'Ojo', 'Oshodi-Isolo', 'Shomolu', 'Surulere',
].map((lga) => ['Lagos', lga, councilAreaName(lga)] as const);

/** A real LCDA that the original list left out (Eti-Osa has three: Ikoyi-Obalende, Iru/Victoria Island, Eti-Osa East). */
export const MISSING_LCDAS: readonly ServiceAreaSeed[] = [['Lagos', 'Eti-Osa', 'Eti-Osa East LCDA']];

/** Everything a person can live in, for the sign-up list: the 57 LGAs/LCDAs (not "Other / not listed"). */
export const SIGN_UP_AREAS: readonly ServiceAreaSeed[] = [...LGA_COUNCIL_AREAS, ...SERVICE_AREAS.filter(([, lga]) => lga !== 'Other / not listed'), ...MISSING_LCDAS];

/**
 * LGAs that have partnered with Dabyles. Only these are open for sign-up on a new database; every other area is
 * created switched off. On a live database the Super Admin switches areas on and off in the app instead.
 */
export const PARTNER_LGAS: readonly (readonly [state: string, lga: string])[] = [['Lagos', 'Ikorodu']];

export const isPartnerLga = (state: string, lga: string) =>
  PARTNER_LGAS.some(([s, l]) => s.toLowerCase() === state.trim().toLowerCase() && l.toLowerCase() === lga.trim().toLowerCase());

/**
 * Two options from the earlier static list that were grouped under the wrong LGA.
 * They are retired (isActive=false), never deleted.
 */
export const RETIRED_SERVICE_AREAS: readonly ServiceAreaSeed[] = [
  ['Lagos', 'Eti-Osa', 'Lekki LCDA'],
  ['Lagos', 'Lagos Mainland', 'Odi-Olowo/Ojuwoye LCDA'],
];
