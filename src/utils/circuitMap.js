'use strict';

/* Circuits */
const CIRCUIT_MAP = {
  Melbourne: {
    svgFile: 'melbourne.svg',
    circuitName: 'Albert Park Circuit',
    country: 'Australia',
    city: 'Melbourne',
  },
  Sakhir: {
    svgFile: 'bahrain.svg',
    circuitName: 'Bahrain International Circuit',
    country: 'Bahrain',
    city: 'Sakhir',
  },
  Jeddah: {
    svgFile: 'jeddah.svg',
    circuitName: 'Jeddah Corniche Circuit',
    country: 'Saudi Arabia',
    city: 'Jeddah',
  },
  Suzuka: {
    svgFile: 'suzuka.svg',
    circuitName: 'Suzuka Circuit',
    country: 'Japan',
    city: 'Suzuka',
  },
  Shanghai: {
    svgFile: 'shanghai.svg',
    circuitName: 'Shanghai International Circuit',
    country: 'China',
    city: 'Shanghai',
  },
  Miami: {
    svgFile: 'miami.svg',
    circuitName: 'Miami International Autodrome',
    country: 'USA',
    city: 'Miami',
  },
  // no SVG for Imola
  Imola: {
    svgFile: null,
    circuitName: 'Autodromo Enzo e Dino Ferrari',
    country: 'Italy',
    city: 'Imola',
  },
  Monaco: {
    svgFile: 'monaco.svg',
    circuitName: 'Circuit de Monaco',
    country: 'Monaco',
    city: 'Monte Carlo',
  },
  Barcelona: {
    svgFile: 'catalunya.svg',
    circuitName: 'Circuit de Barcelona-Catalunya',
    country: 'Spain',
    city: 'Barcelona',
  },
  Montreal: {
    svgFile: 'montreal.svg',
    circuitName: 'Circuit Gilles Villeneuve',
    country: 'Canada',
    city: 'Montreal',
  },
  Spielberg: {
    svgFile: 'spielberg.svg',
    circuitName: 'Red Bull Ring',
    country: 'Austria',
    city: 'Spielberg',
  },
  Silverstone: {
    svgFile: 'silverstone.svg',
    circuitName: 'Silverstone Circuit',
    country: 'Great Britain',
    city: 'Silverstone',
  },
  Budapest: {
    svgFile: 'hungaroring.svg',
    circuitName: 'Hungaroring',
    country: 'Hungary',
    city: 'Budapest',
  },
  'Spa-Francorchamps': {
    svgFile: 'spa-francorchamps.svg',
    circuitName: 'Circuit de Spa-Francorchamps',
    country: 'Belgium',
    city: 'Spa-Francorchamps',
  },
  Zandvoort: {
    svgFile: 'zandvoort.svg',
    circuitName: 'Circuit Zandvoort',
    country: 'Netherlands',
    city: 'Zandvoort',
  },
  Monza: {
    svgFile: 'monza.svg',
    circuitName: 'Autodromo Nazionale Monza',
    country: 'Italy',
    city: 'Monza',
  },
  Baku: {
    svgFile: 'baku.svg',
    circuitName: 'Baku City Circuit',
    country: 'Azerbaijan',
    city: 'Baku',
  },
  Singapore: {
    svgFile: 'marina-bay.svg',
    circuitName: 'Marina Bay Street Circuit',
    country: 'Singapore',
    city: 'Singapore',
  },
  Austin: {
    svgFile: 'austin.svg',
    circuitName: 'Circuit of the Americas',
    country: 'USA',
    city: 'Austin',
  },
  'Mexico City': {
    svgFile: 'mexico-city.svg',
    circuitName: 'Autodromo Hermanos Rodriguez',
    country: 'Mexico',
    city: 'Mexico City',
  },
  'São Paulo': {
    svgFile: 'interlagos.svg',
    circuitName: 'Autodromo Jose Carlos Pace',
    country: 'Brazil',
    city: 'São Paulo',
  },
  'Las Vegas': {
    svgFile: 'las-vegas.svg',
    circuitName: 'Las Vegas Strip Street Circuit',
    country: 'USA',
    city: 'Las Vegas',
  },
  Lusail: {
    svgFile: 'lusail.svg',
    circuitName: 'Lusail International Circuit',
    country: 'Qatar',
    city: 'Lusail',
  },
  'Abu Dhabi': {
    svgFile: 'yas-marina.svg',
    circuitName: 'Yas Marina Circuit',
    country: 'UAE',
    city: 'Abu Dhabi',
  },
  // Madrid circuit added for 2026
  Madrid: {
    svgFile: 'madring.svg',
    circuitName: 'Circuit de Madrid',
    country: 'Spain',
    city: 'Madrid',
  },
};

function getCircuitInfo(location, circuitShortName) {
  if (location && CIRCUIT_MAP[location]) return CIRCUIT_MAP[location];
  if (circuitShortName) {
    const lower = circuitShortName.toLowerCase();
    const found = Object.values(CIRCUIT_MAP).find(
      (c) => c.circuitName.toLowerCase().includes(lower)
        || lower.includes(c.city.toLowerCase()),
    );
    if (found) return found;
  }
  return null;
}

module.exports = { getCircuitInfo };
