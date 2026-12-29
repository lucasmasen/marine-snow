// The logbook. Figures come from MBARI, the Monterey Bay Aquarium, NOAA and the papers listed
// in the README. Where no figure was confirmed, the entry gives none.
//
// Each entry also says where this game puts the animal, so the logbook can tell a pilot which dive to make:
//   on, at   what it sits on, and the dive sites where it is within reach of the target (life.js, targets.js)
//   band     for an animal of the open water, the depths the game lets it drift at (life.js), in metres;
//            `home` is then the range the sources give, which is what the logbook prints. A band is never
//            wider than that range (the tests hold each to it); it may be narrower, where the game keeps an
//            animal to the dark or clear of the surface
//   target   the dive this thing is the target of
import { SITES } from './sites.js';

const EVERYWHERE = SITES.map((s) => s.id);
export const SPECIES = {
  seapig: { name: 'Sea pig', latin: 'Scotoplanes', on: 'on the mud', at: ['container', 'whalefall'],
    fact: 'A sea cucumber that walks on tube feet and eats freshly sunk dead matter off the mud. Lives from 1,000 to 6,000 m. Huge groups gather where a whale has sunk.' },
  brittle: { name: 'Brittle star', latin: 'Ophiuroidea', on: 'on the mud', at: EVERYWHERE,
    fact: 'Five snaking arms around a small disc. Recorded at both the lost container and the whale fall.' },
  pompom: { name: 'Pom-pom anemone', latin: 'Liponema brevicorne', on: 'on the mud', at: EVERYWHERE,
    fact: 'It is not fixed to anything, so a current can roll it across the mud like a tumbleweed. Found from 100 to 4,100 m, up to 30 cm across.' },
  seapen: { name: 'Droopy sea pen', latin: 'Umbellula', on: 'on the mud', at: EVERYWHERE,
    fact: 'It pushes a strong stem into the mud and catches drifting plankton with feathery tentacles. Found from 200 to 6,300 m.' },
  crab: { name: 'Tanner crab', latin: 'Chionoecetes', on: 'on the seabed', at: ['wall', 'clamfield', 'container'],
    fact: 'Tanner crabs were counted on the mud around the lost container, and turn up now and then at the bay\'s cold seeps, where they can eat the clams.' },
  thorny: { name: 'Thornyhead', latin: 'Sebastolobus', on: 'resting on the seabed', at: ['wall', 'clamfield', 'container'],
    fact: 'Bright red and spiny. It lies on the seabed and eats shrimp, crabs and other bottom animals. The shortspine thornyhead lives down to 1,500 m and can reach 80 cm.' },
  rattail: { name: 'Rattail', latin: 'Macrouridae', on: 'just over the seabed', at: EVERYWHERE,
    fact: 'Big head, big blue eyes, whip tail. Found from 200 to 4,000 m. Most kinds stay under a metre long.' },
  clam: { name: 'Seep clam', latin: 'Calyptogena kilmeri', on: 'in the cold seep', at: ['clamfield'],
    fact: 'Bacteria living inside it turn sulphide from the seep into food. The clams and the white mats beside them run on chemistry, not sunlight.' },
  mat: { name: 'Bacterial mat', latin: 'Beggiatoa', on: 'in white patches', at: ['clamfield', 'whalefall'],
    fact: 'White threads of bacteria growing where sulphide leaks out of the black mud.' },
  osedax: { name: 'Bone-eating worm', latin: 'Osedax', on: 'on the bones', at: ['whalefall'],
    fact: 'No mouth and no stomach. Green roots grow into the bone, and bacteria in them digest its fats and oils. Females are 2 to 7 cm with red plumes; dwarf males live inside them. Described in 2004 from this whale.' },
  tubeworm: { name: 'Tube worm', latin: 'Serpulidae', on: 'on the steel', at: ['container'],
    fact: 'Chalky tubes fixed to the steel. On a seabed that is nearly all mud, the container was a rare hard place to settle.' },
  scallop: { name: 'Scallop', latin: 'Pectinidae', on: 'on the steel', at: ['container'],
    fact: 'One of the animals that moved onto the container in the seven years between its loss and the 2011 survey.' },
  whelk: { name: 'Neptune snail', latin: 'Neptunea', on: 'on the steel', at: ['container'],
    fact: 'A deep-sea snail. Surveyors found both the snails and their egg cases on the container.' },
  sponge: { name: 'Glass sponge', latin: 'Hexactinellida', on: 'on bare rock', at: ['wall', 'clamfield'],
    fact: 'Its skeleton is a lattice of glass needles. It strains its food from seawater, and most kinds grow fixed to something hard, such as bare rock.' },
  featherstar: { name: 'Feather star', latin: 'Crinoidea', on: 'on bare rock', at: ['wall', 'clamfield'],
    fact: 'A relative of sea stars. It grips the rock with small claws and holds out feathery arms to catch what drifts past.' },
  nettle: { name: 'Sea nettle', latin: 'Chrysaora fuscescens', home: 'near the surface', band: [2, 90],
    fact: 'Common in the sunlit water of Monterey Bay. Its trailing tentacles sting and stun small prey.' },
  larvacean: { name: 'Giant larvacean', latin: 'Bathochordaeus', home: 'about 50 to 300 m', band: [100, 300],
    fact: 'An animal 3 to 10 cm long that filters the water with a house of mucus that can be a metre wide. When the house clogs it is dropped, and it sinks, carrying food down to the seafloor.' },
  nanomia: { name: 'Common siphonophore', latin: 'Nanomia bijuga', home: 'surface to 700 m', band: [30, 700],
    fact: 'Not one animal but a colony of specialised bodies on one stem. A main predator of krill in Monterey Bay. Up to 30 cm long.' },
  praya: { name: 'Giant siphonophore', latin: 'Praya dubia', home: 'surface to 600 m', band: [300, 600],
    fact: 'A colony that can reach 40 m, longer than a blue whale. In this canyon a sub brushed the end of one, and all that could be seen of it glowed blue for more than 45 seconds.' },
  comb: { name: 'Bloody-belly comb jelly', latin: 'Lampocteis cruentiventer', home: '250 to 1,500 m', band: [250, 1500],
    fact: 'Red light does not reach this deep, so red is as good as black. The blood-red gut hides the glow of anything it has just eaten. Up to 16 cm.' },
  lampfish: { name: 'Northern lampfish', latin: 'Stenobrachius leucopsarus', home: '700 to 1,000 m', band: [700, 1000],
    fact: 'A lanternfish with light organs along its sides and belly. At night most of them swim up to feed near the surface. Up to 12 cm.' },
  vampire: { name: 'Vampire squid', latin: 'Vampyroteuthis infernalis', home: '600 to 900 m', band: [600, 900],
    fact: 'Neither squid nor octopus. Dark red-brown, up to 30 cm, with arm tips that glow blue. It lives where there is almost no oxygen.' },
  atolla: { name: 'Deep-sea crown jelly', latin: 'Atolla', home: '500 to 5,000 m', band: [500, 3300],
    fact: 'When attacked it lights up in blue pinwheel flashes. Up to 15 cm across, bright red, usually with one tentacle far longer than the rest.' },
  helmet: { name: 'Helmet jelly', latin: 'Periphylla periphylla', home: 'surface to 4,000 m', band: [350, 3300],
    fact: 'Red pigment, stiff tentacles, and a bright blue flash. It avoids sunlight.' },
  anchovy: { name: 'Northern anchovy', latin: 'Engraulis mordax', home: 'near the surface', band: [2, 200], passes: true,
    fact: 'If nobody fished, 45 to 55 percent of them would still die of natural causes each year.' },
  sealion: { name: 'California sea lion', latin: 'Zalophus californianus', home: 'near the surface', band: [2, 74], passes: true, stops: true,
    fact: 'It swims by beating its front flippers like wings, and can dive to about 274 m.' },
  whitesided: { name: 'Pacific white-sided dolphin', latin: 'Lagenorhynchus obliquidens', home: 'surface to more than 100 m', band: [2, 100], passes: true, stops: true,
    fact: 'Off Canada, killer whales have been seen following them down to hunt salmon, and the dolphins ate the scraps.' },
  blueshark: { name: 'Blue shark', latin: 'Prionace glauca', home: 'surface to 350 m', band: [2, 350], passes: true, stops: true,
    fact: 'It gives birth to live young, usually about 30 at a time, and as many as 135 have been counted.' },
  risso: { name: 'Risso\'s dolphin', latin: 'Grampus griseus', home: 'surface to 656 m', band: [200, 500], passes: true, stops: true,
    fact: 'Its skin fades from dark to almost white as it ages, and it is covered in scars, many from other dolphins\' teeth.' },
  seal: { name: 'Northern elephant seal', latin: 'Mirounga angustirostris', home: 'surface to 1,735 m', band: [450, 1500], passes: ['clamfield', 'container', 'whalefall'], stops: true,
    fact: 'It sleeps as it sinks. In naps of under 20 minutes it rolls upside down and drifts down like a falling leaf.' },
  cuvier: { name: 'Cuvier\'s beaked whale', latin: 'Ziphius cavirostris', home: 'surface to 2,992 m', band: [900, 2990], passes: ['container', 'whalefall'], stops: true,
    fact: 'One off southern California dived to 2,992 m. Another, off North Carolina, held its breath for 3 hours 42 minutes.' },
  sixgill: { name: 'Bluntnose sixgill shark', latin: 'Hexanchus griseus', home: 'surface to 2,000 m', band: [380, 520], passes: ['wall'], leaving: true,
    fact: 'Most sharks have five gill slits on each side. It has six. It hunts at night, and also eats dead seals and whales. Up to 4.8 m.' },
  sleeper: { name: 'Pacific sleeper shark', latin: 'Somniosus pacificus', home: 'surface to 2,000 m', band: [800, 1300], passes: ['clamfield', 'container'], leaving: true,
    fact: 'It eats whatever it finds: fish, squid, seals, dead whales. In 2022 three were tagged just south of Monterey. One tagged off California went down to 1,323 m.' },
  grenadier: { name: 'Giant grenadier', latin: 'Albatrossia pectoralis', home: '140 to 2,189 m', band: [140, 2189], passes: ['wall', 'clamfield', 'container'], landing: true,
    fact: 'The biggest rattail in the sea: up to 2.1 m. It eats squid, fish and shrimp. One was 56 years old.' },
  viperfish: { name: 'Pacific viperfish', latin: 'Chauliodus macouni', home: '200 to 1,500 m', band: [200, 1500], passes: true,
    fact: 'Two fangs rise from its bottom jaw past its own eyes, and its teeth close round prey like a cage.' },
  seadevil: { name: 'Black seadevil', latin: 'Melanocetus johnsonii', home: '100 to 4,500 m', band: [580, 2000], passes: ['clamfield', 'container', 'whalefall'],
    fact: 'One was filmed in Monterey Canyon in 2014, about 580 m down. Glowing bacteria light the lure on her head.' },
  hake: { name: 'Pacific hake', latin: 'Merluccius productus', home: '50 to 500 m', band: [50, 500], passes: true,
    fact: 'The inside of its mouth is black. At night it rises from the deep to hunt.' },
  armhook: { name: 'Armhook squid', latin: 'Gonatidae', home: 'surface to 2,000 m', band: [100, 2000], passes: true,
    fact: 'A mother carries her eggs in her arms for about nine months, and does not eat while she does.' },
  humpback: { name: 'Humpback whale', latin: 'Megaptera novaeangliae', home: 'near the surface', band: [2, 200], passes: true,
    fact: 'It takes a whole mouthful of fish and water at once. Its flippers are nearly a third as long as its body.' },
  blue: { name: 'Blue whale', latin: 'Balaenoptera musculus', home: 'near the surface', band: [2, 200], passes: true,
    fact: 'The largest animal on the planet. It lives mainly on krill, tiny animals like shrimps.' },
  baird: { name: 'Baird\'s beaked whale', latin: 'Berardius bairdii', home: '760 to 1,220 m', band: [760, 1220], passes: ['clamfield', 'container', 'whalefall'], stops: true,
    fact: 'One tagged off southern California stayed down for 81.7 minutes on a single feeding dive.' },
  phantom: { name: 'Giant phantom jelly', latin: 'Stygiomedusa gigantea', home: 'surface to 6,700 m', band: [1000, 3300], passes: ['container', 'whalefall'],
    fact: 'Four ribbon arms that can grow to more than 10 m long. MBARI\'s robots have seen it only nine times.' },
  sperm: { name: 'Sperm whale', latin: 'Physeter macrocephalus', home: '300 to 800 m', band: [300, 800], passes: true, stops: true,
    fact: 'The loudest animal on Earth. It clicks and listens for the echo to find squid in the dark. In 2015, in the Gulf of Mexico, one circled a robot sub 598 m down.' },
  gossamer: { name: 'Gossamer worm', latin: 'Tomopteris', home: 'surface to 3,700 m', band: [500, 3700], passes: ['clamfield', 'container', 'whalefall'],
    fact: 'Most glowing sea animals make blue light. Most of those tested from Monterey Bay glow yellow, from the tips of their paddles.' },
  container: { name: 'Shipping container', latin: 'lost February 2004', target: 'container',
    fact: 'One of 24 lost from the Med Taipei in a storm. It is 12.2 m long and holds 1,159 steel-belted tyres. MBARI found it in June 2004 and surveyed the life on it in 2011.' },
  whale: { name: 'Gray whale skeleton', latin: 'Eschrichtius robustus', target: 'whalefall',
    fact: 'About 10 m long, found on 6 February 2002. A carcass like this can be years, even decades, of food on a seabed that normally gets only falling snow.' },
  seep: { name: 'Cold seep', latin: 'Clam Field', target: 'clamfield',
    fact: 'Fluid carrying sulphide and methane leaks from the canyon wall. Patches of clams 0.1 to 3 m across mark where it comes out.' },
  wall: { name: 'Canyon wall', latin: 'Monterey Canyon', target: 'wall',
    fact: 'Monterey Canyon is about the size of the Grand Canyon. Its walls rise as much as 1,700 m.' },
};

// The depth a photograph goes into the logbook at. For an animal adrift in open water it is the animal's own depth,
// not the sub's (the camera reaches 20 m up or down), and it is kept to the animal's band: no card says an animal
// was met where its source does not put it.
export function depthToLog(id, subDepth, y) {
  const band = SPECIES[id] && SPECIES[id].band;
  return band && Number.isFinite(y) ? Math.min(band[1], Math.max(band[0], Math.round(-y))) : Math.round(subDepth);
}
// The depth a logbook entry is shown with, or null to show it by its dive alone: an entry made before a band was
// corrected to its source can lie outside it (a giant siphonophore was once logged at 917 m).
export function shownDepth(id, depth) {
  const band = SPECIES[id] && SPECIES[id].band;
  return band && (depth < band[0] || depth > band[1]) ? null : depth;
}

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
  // (an animal that is only ever met going past, in the falls of the quick dive, is not on the full dive at all)
  if (sp.passes) {
    const on = SITES.filter((s) => sp.passes === true || sp.passes.includes(s.id));
    if (sp.landing) return `over the seabed, ${sp.home}. It swims past as the sub comes down, on the quick dives to ${listed(on.map(called))}.`;
    return `in open water, ${sp.home}${(/^surface /.test(sp.home) ? lo >= 100 : lo >= 100 + parseInt(sp.home.replace(/,/g, ''), 10)) ? ` (in this game, below ${lo.toLocaleString('en-US')} m)` : ''}. ${sp.leaving ? 'It comes by as the sub leaves the seabed, on' : sp.stops ? 'It goes past in a fall, or at a stop after a photo, on' : 'It goes past the window as the sub falls, on'} ${on.length === SITES.length ? 'any quick dive' : `the quick dive${on.length > 1 ? 's' : ''} to ${listed(on.map(called))}`}.`;
  }
  const among = SITES.filter((s) => s.targetDepth >= lo && s.targetDepth <= hi), below = SITES.filter((s) => s.targetDepth > hi);
  let go;
  if (among.length === SITES.length) go = 'Near the bottom at every dive site.';
  else if (!among.length) go = below.length === SITES.length ? 'On the way down, on any dive from the surface.' : `On the way down to ${listed(below.map(called))}, from the surface.`;
  else go = `Near the bottom at ${listed(among.map(called))}${below.length ? `, and on the way down to ${below.length === 1 ? called(below[0]) : 'the deeper dives'}` : ''}.`;
  // (where the source's range starts at the surface and the game shows the animal only well below it, the line says
  // from where: a pilot told 'surface to 600 m' looked in the top 300 m and found none)
  const from = /^surface /.test(sp.home) && lo >= 100 ? ` (in this game, below ${lo.toLocaleString('en-US')} m)` : '';
  return `in open water, ${sp.home}${from}. ${go}`;
}
