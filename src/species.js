// The logbook. Figures come from MBARI, the Monterey Bay Aquarium, NOAA and the papers listed
// in the README. Where no figure was confirmed, the entry gives none.
//
// Each entry also says where this game puts the animal, so the logbook can tell a pilot which dive to make:
//   on, at   what it sits on, and the dive sites where it is within reach of the target (life.js, targets.js)
//   band     for an animal of the open water, the depths the game lets it drift at (life.js), in metres;
//            `home` is then the range the sources give, which is what the logbook prints
//   target   the dive this thing is the target of
import { SITES } from './sites.js';

const EVERYWHERE = SITES.map((s) => s.id);
export const SPECIES = {
  seapig: { name: 'Sea pig', latin: 'Scotoplanes', on: 'on the mud', at: ['container', 'whalefall'],
    fact: 'A sea cucumber that walks on tube feet and eats fresh marine snow off the mud. Lives from 1,000 to 6,000 m. Where food has fallen they gather in herds, sometimes hundreds together.' },
  brittle: { name: 'Brittle star', latin: 'Ophiuroidea', on: 'on the mud', at: EVERYWHERE,
    fact: 'Five snaking arms around a small disc. Recorded at both the lost container and the whale fall.' },
  pompom: { name: 'Pom-pom anemone', latin: 'Liponema brevicorne', on: 'on the mud', at: EVERYWHERE,
    fact: 'It is not fixed to anything, so a current can roll it across the mud like a tumbleweed. Found from 100 to 4,100 m, up to 30 cm across.' },
  seapen: { name: 'Droopy sea pen', latin: 'Umbellula', on: 'on the mud', at: EVERYWHERE,
    fact: 'A colony of polyps on one tall stalk, holding its feeding arms out into the current. Found from 200 to 6,300 m.' },
  crab: { name: 'Tanner crab', latin: 'Chionoecetes', on: 'on the seabed', at: ['wall', 'clamfield', 'container'],
    fact: 'Long-legged and orange-red. Seen on the lost container and around the cold seep.' },
  thorny: { name: 'Shortspine thornyhead', latin: 'Sebastolobus alascanus', on: 'resting on the seabed', at: ['wall', 'clamfield', 'container'],
    fact: 'Bright red, spiny and very still: it waits on the bottom for food to come to it. Lives down to 1,500 m and can reach 80 cm.' },
  rattail: { name: 'Rattail', latin: 'Macrouridae', on: 'just over the seabed', at: EVERYWHERE,
    fact: 'Big head, big blue eyes, whip tail. Found from 200 to 4,000 m and up to a metre long.' },
  clam: { name: 'Seep clam', latin: 'Calyptogena kilmeri', on: 'in the cold seep', at: ['clamfield'],
    fact: 'Bacteria in its gills turn sulphide from the seep into food. The whole community runs on chemistry, not sunlight.' },
  mat: { name: 'Bacterial mat', latin: 'Beggiatoa', on: 'in white patches', at: ['clamfield', 'whalefall'],
    fact: 'White threads of bacteria growing where sulphide leaks out of the black mud.' },
  osedax: { name: 'Bone-eating worm', latin: 'Osedax', on: 'on the bones', at: ['whalefall'],
    fact: 'No mouth and no stomach. Green roots grow into the bone and bacteria inside them digest it. Females are 2 to 7 cm with red plumes; the dwarf males live inside the females. Described in 2004 from this whale.' },
  tubeworm: { name: 'Tube worm', latin: 'Serpulidae', on: 'on the steel', at: ['container'],
    fact: 'Chalky tubes cemented to the steel. On a seabed that is nearly all mud, the container was a rare hard place to settle.' },
  scallop: { name: 'Scallop', latin: 'Pectinidae', on: 'on the steel', at: ['container'],
    fact: 'One of the animals that moved onto the container in the seven years between its loss and the 2011 survey.' },
  whelk: { name: 'Neptune whelk', latin: 'Neptunea', on: 'on the steel', at: ['container'],
    fact: 'A large sea snail. Surveyors found both the snails and their egg cases on the container walls.' },
  sponge: { name: 'Glass sponge', latin: 'Hexactinellida', on: 'on bare rock', at: ['wall', 'clamfield'],
    fact: 'Its skeleton is a lattice of glass needles. It pumps water through its wall and strains out food, and it needs bare rock to grow on.' },
  featherstar: { name: 'Feather star', latin: 'Crinoidea', on: 'on bare rock', at: ['wall', 'clamfield'],
    fact: 'A relative of sea stars. It grips the rock and holds feathery arms into the current to catch what drifts past.' },
  nettle: { name: 'Sea nettle', latin: 'Chrysaora fuscescens', home: 'near the surface', band: [2, 90],
    fact: 'Common in the sunlit water of Monterey Bay. Its trailing tentacles sting and stun small prey.' },
  larvacean: { name: 'Giant larvacean', latin: 'Bathochordaeus', home: '100 to 400 m', band: [100, 400],
    fact: 'An animal 3 to 10 cm long that builds a mucus house more than a metre wide to filter the water. When the house clogs it is dropped, and it sinks, carrying food down to the seafloor.' },
  nanomia: { name: 'Common siphonophore', latin: 'Nanomia bijuga', home: 'surface to 700 m', band: [30, 700],
    fact: 'Not one animal but a colony of specialised bodies on one stem. A main predator of krill in Monterey Bay. Up to 30 cm long.' },
  praya: { name: 'Giant siphonophore', latin: 'Praya dubia', home: '300 to 1,000 m, the twilight zone', band: [300, 1000],
    fact: 'A colony that can reach 40 m, longer than a blue whale, and thin as a broomstick. It flashes blue when something touches it.' },
  comb: { name: 'Bloody-belly comb jelly', latin: 'Lampocteis cruentiventer', home: '250 to 1,500 m', band: [250, 1500],
    fact: 'Red light does not reach this deep, so red is as good as black. The blood-red gut hides the glow of anything it has just eaten. Up to 16 cm.' },
  lampfish: { name: 'Northern lampfish', latin: 'Stenobrachius leucopsarus', home: '700 to 1,000 m by day', band: [700, 1000],
    fact: 'A lanternfish with light organs along its sides and belly. It spends the day down here; at night most of them swim up to feed near the surface. Up to 12 cm.' },
  vampire: { name: 'Vampire squid', latin: 'Vampyroteuthis infernalis', home: '600 to 900 m', band: [600, 900],
    fact: 'Neither squid nor octopus. Dark red-brown, about 30 cm, with arm tips that glow blue. It lives where there is almost no oxygen.' },
  atolla: { name: 'Deep-sea crown jelly', latin: 'Atolla', home: '500 to 5,000 m', band: [500, 3300],
    fact: 'When attacked it lights up in blue pinwheel flashes. About 15 cm across, deep red, with one tentacle far longer than the rest.' },
  helmet: { name: 'Helmet jelly', latin: 'Periphylla periphylla', home: 'below 350 m by day', band: [350, 3300],
    fact: 'Red pigment, stiff tentacles, and a bright blue flash. It avoids sunlight, so by day it stays deep.' },
  container: { name: 'Shipping container', latin: 'lost February 2004', target: 'container',
    fact: 'One of 24 lost from the Med Taipei in a storm. It is 12.2 m long and holds 1,159 steel-belted tyres. MBARI found it in June 2004 and surveyed the life on it in 2011.' },
  whale: { name: 'Gray whale skeleton', latin: 'Eschrichtius robustus', target: 'whalefall',
    fact: 'About 10 m long, found on 6 February 2002. A carcass like this is decades of food on a seabed that normally gets only falling snow.' },
  seep: { name: 'Cold seep', latin: 'Clam Field', target: 'clamfield',
    fact: 'Fluid carrying sulphide and methane leaks from the canyon wall. Patches of clams 0.1 to 3 m across mark where it comes out.' },
  wall: { name: 'Canyon wall', latin: 'Monterey Canyon', target: 'wall',
    fact: 'Monterey Canyon is about as deep and as wide as the Grand Canyon. Its walls rise as much as 1,700 m.' },
};

// A dive site's name as it reads in the middle of a sentence.
const called = (site) => (site.name.startsWith('The ') ? `the ${site.name.slice(4)}` : site.name);
const listed = (names) => (names.length < 2 ? names.join('') : `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`);

// Where to go to photograph it, to finish the line 'Look for it: '. For a thing on the seabed, the dives
// it is on. For an animal of the open water, the depths it keeps to, and then which dives put the sub
// among them: the ones whose seabed lies inside that band, and the deeper ones on the way down. A pilot
// who starts every dive near the bottom never passes a sea nettle, and this is where they are told so.
// ('Look for it: seafloor.' named no dive, and all four dives have a seafloor.)
export function whereToLook(id) {
  const sp = SPECIES[id], site = (sid) => SITES.find((s) => s.id === sid);
  if (sp.target) { const s = site(sp.target); return `the target of the ${s.name.replace(/^The /, '')} dive, ${s.targetDepth.toLocaleString('en-US')} m down.`; }
  if (sp.at) return `${sp.on} at ${sp.at.length === SITES.length ? 'every dive site' : listed(sp.at.map((sid) => called(site(sid))))}.`;
  const [lo, hi] = sp.band;
  const among = SITES.filter((s) => s.targetDepth >= lo && s.targetDepth <= hi), below = SITES.filter((s) => s.targetDepth > hi);
  let go;
  if (among.length === SITES.length) go = 'Near the bottom at every dive site.';
  else if (!among.length) go = below.length === SITES.length ? 'On the way down, on any dive from the surface.' : `On the way down to ${listed(below.map(called))}, from the surface.`;
  else go = `Near the bottom at ${listed(among.map(called))}${below.length ? `, and on the way down to ${below.length === 1 ? called(below[0]) : 'the deeper dives'}` : ''}.`;
  return `in open water, ${sp.home}. ${go}`;
}
