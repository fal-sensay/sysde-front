import type { Invitee } from './planning.models';

/**
 * Participants de démonstration (données fictives) : saigneurs et planteurs d'un opérateur. En démo, la
 * recherche porte sur cette liste ; un participant créé s'y ajoute le temps de la session.
 */
export const DEMO_PARTICIPANTS: readonly Invitee[] = [
  { id: 'dp-01', lastName: 'KOUAME', firstName: 'Jean', phone: '07-48-12-35', village: 'Siporex' },
  { id: 'dp-02', lastName: 'TRAORE', firstName: 'Issa', phone: '07-59-30-71', village: 'Bonoua' },
  { id: 'dp-03', lastName: 'EHUI', firstName: 'Marcel', phone: '05-44-87-20', village: 'Yaokro' },
  {
    id: 'dp-04',
    lastName: 'N’GUESSAN',
    firstName: 'Valentin',
    phone: '78-85-55-58',
    village: 'Siporex',
  },
  { id: 'dp-05', lastName: 'TANOH', firstName: 'Yves', phone: '78-96-36-96', village: 'Bonoua' },
  { id: 'dp-06', lastName: 'ZADI', firstName: 'Gnagne', phone: '07-21-64-09', village: 'Yaokro' },
  { id: 'dp-07', lastName: 'BROU', firstName: 'Akissi', phone: '78-71-66-30', village: 'Bonoua' },
  { id: 'dp-08', lastName: 'KONAN', firstName: 'Brou', phone: '07-33-52-18', village: 'Yaokro' },
  {
    id: 'dp-09',
    lastName: 'ADJOUA',
    firstName: 'Brigitte',
    phone: '78-12-45-60',
    village: 'Bonoua',
  },
  { id: 'dp-10', lastName: 'YAO', firstName: 'Konan', phone: '78-33-21-87', village: 'Siporex' },
  { id: 'dp-11', lastName: 'TOURE', firstName: 'Mamadou', phone: '78-54-09-12', village: 'Yaokro' },
  {
    id: 'dp-12',
    lastName: 'AHIZI',
    firstName: 'Mathieu',
    phone: '07-66-18-40',
    village: 'Siporex',
  },
];
