// The four dives. Positions and depths come from published MBARI and NOAA sources (see README);
// where a source gives only a depth, the spot is the nearest place in the survey at that depth.
export const SITES = [
  {
    id: 'wall', grid: 'wall', name: 'The canyon wall', lon: -121.9275, lat: 36.7925,
    targetDepth: 424, region: 'Upper canyon, 13 km off Moss Landing',
    kicker: 'Twilight zone',
    brief: 'Near its head the canyon cuts into bedded rock. Find the wall, and photograph what lives on it.',
    start: { dx: -70, dz: 95 }, exact: false,
  },
  {
    id: 'clamfield', grid: 'clamfield', name: 'Clam Field', lon: -122.0333, lat: 36.7327,
    targetDepth: 900, region: 'Western canyon wall',
    kicker: 'Cold seep',
    brief: 'Fluid rich in sulphide and methane leaks from the wall here. Clams that farm bacteria inside their bodies live on it, in the dark, without the sun.',
    start: { dx: -117, dz: -68 }, exact: true,
  },
  {
    id: 'container', grid: 'container', name: 'The lost container', lon: -122.2746, lat: 36.6838,
    targetDepth: 1281, region: 'Smooth Ridge',
    kicker: 'Midnight zone',
    brief: 'In February 2004 the Med Taipei lost 24 containers in a storm. Four months later one was found here, upside down, with 1,159 tyres inside.',
    start: { dx: -130, dz: -90 }, exact: false,
  },
  {
    id: 'whalefall', grid: 'whalefall', name: 'The whale fall', lon: -122.4333, lat: 36.6133,
    targetDepth: 2891, region: 'Lower canyon axis',
    kicker: 'Midnight zone',
    brief: 'A gray whale came to rest on the canyon floor. Found in 2002, it gave science a new kind of animal: worms with no mouth and no stomach that eat bone.',
    start: { dx: 120, dz: 100 }, exact: true,
  },
];
export const siteById = (id) => SITES.find((s) => s.id === id) || SITES[0];
