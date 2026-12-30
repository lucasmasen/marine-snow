# Marine Snow

[![Marine Snow: a giant larvacean in its mucus house, lit by the sub's lamps](og.jpg)](https://lucasmasen.github.io/marine-snow/)

Pilot a three-person research submersible into Monterey Canyon, off the coast of California.

**Play it:** https://lucasmasen.github.io/marine-snow/ (needs WebGL 2). It opens straight into
the quick dive, on a phone and on a computer: one thumb, or a mouse and the space bar, and the seabed in under a
minute. The chart, with all four dives and the full dive flown from a keyboard, is behind "Leave for the chart" on
the pause sheet and "The chart" on the card at the end of a dive (on a computer that one says "Chart and full
dive"), or add `?chart` to the address.

You launch from a chart of the bay, vent your ballast tanks, and sink through the sunlight, twilight and
midnight zones to one of four places: a stretch of canyon wall, and three spots scientists have
documented: a cold seep, a shipping container lost in a storm, and the skeleton of a gray whale 2,891
metres down. On the bottom
you fly by sonar and lamp light, photograph what lives there, then drop your weights and come home.

There are no enemies and no timer. The point is to be there.

## Two ways to dive

**The quick dive** is about a minute and needs one thumb. It goes under by itself, into a ball of anchovies:
drag a thumb across the glass and the fish make way along the line you are looking down. Sea lions, dolphins or a
shark come through them, and then a humpback whale comes up from underneath with its mouth open. Tap it for its
picture, or hold to stay beside it. (Once that whale is in your logbook the dive opens this way seven times in
ten; add `?frenzy=0` to the address and it never does.) The sub stops at the first animal;
tap and the camera takes its picture, which goes into your logbook. At some of the stops the flash brings something:
a whale, a seal, a shark or dolphins swim round behind the animal, and a tap on one is its picture too. Swipe up and
the sub falls to the next one. Swipe again while it is falling and the rest of that fall goes half as fast again,
straight through the next stop (not the fall in the dark, the one with the sperm whale or the last one onto the seabed, which keep
their own time).
Things go past on the way down, shoals, squid, whales: tap one as it goes and you have its picture too. When it is a
giant, hold your thumb down: for two seconds the sub falls beside it instead of past it, and lifting your thumb
takes the picture. (If your device is set to reduce motion, it waits at the surface for a swipe or a tap instead.)
Part of the way down the lamps go out. With them out, almost nothing shines until something moves: then the animals
the sub disturbs light up, one after another, and go past by their own light. Tap one and it flares, and that is
your picture of it. And on the three deeper dives something may start to click out there, louder each time: tap the
dark, and the camera's flash shows what is coming. The dive stops in the dark once, for an animal that makes its own
light. The dive ends on the seabed at the thing the site is named for, with a few close looks at what lives around
it. Then the sub lifts off, turns to the open water, and something big comes out of the dark to look at it: a shark,
or on the deepest dive a pair of whales. On a computer: `Space` or the scroll wheel to fall, click to photograph, hold the button to stay beside a giant.

The picture is drawn with at most about 1.6 million pixels, whatever the size of the window, so a big monitor
costs a graphics chip no more than a laptop does (a 1440p window used to be drawn with 8.3 million). Add
`?pixels=4` to the address for up to four million.

On the seabed, where a frame costs the most, two things are no longer done when they would not show. The lamps'
shadows are redrawn in turn, one lamp a frame, while the sub keeps still (all of them every frame again as soon as
it moves, when fish swim past, and for every photograph). And the mud's textures are read only from the sides that
face the camera's way enough to count. The pictures match the old ones to within a few brightness levels in 255.

**The full dive** is the whole descent, flown from a keyboard: ballast, trim, weights, sonar, lamps. At
the sub's real pace the way down takes from about 11 minutes (the canyon wall) to about 70 (the whale fall), with
nothing to do in most of it. So the clock runs fast by itself through the open water, 16 times on the wall dive
and 64 on the others, and drops back to the real pace 25 metres above the seabed: about a minute and a half to
two from venting the tanks to holding over the mud. The way up is run fast the same way once an ascent
weight has been dropped: one to three minutes to the last 45 metres, which are at the real pace. Any flight key
gives you the real pace while it is down and for two seconds after, a photograph gives you six and the weights key
four. `T` gives the real pace back for good; after that it runs the clock at 4, 16 or 64 times, and the dive leaves
the clock to you. (If your device is set to reduce motion, the clock is yours from the
start, as it used to be for everyone.)

Both are the same water and the same seabed, and an animal met on both is met at the same depths. Twenty of
the twenty-six kinds that go past the window are on the quick dive only.

## Controls (the full dive)

| Key | What it does |
| --- | --- |
| `W` `S` | forward and back |
| `A` `D` | turn |
| `Q` `E` | slide sideways |
| `R` `F` (or `Space`, `Shift`) | up and down |
| `H` | hold this depth |
| `[` `]` | pump the trim tank: lighter, heavier |
| `V` | vent the ballast tanks (dive) |
| `B` | blow the ballast tanks (only works above 40 m) |
| `G` | drop a weight: two to slow the descent, two to start the ascent |
| `L` | lamps: off, floods, floods and spot |
| `P` or click | photograph what is in the brackets |
| `N`, `O` | sonar range, sonar on and off |
| `C` | outside camera |
| `T` | change how fast the clock runs: 1, 4, 16 or 64 times (open water only) |
| `M`, `Esc` | sound, pause |

Drag the mouse to look around.

## What is real

- **The seabed.** Depths come from NOAA's National Centers for Environmental Information: a 3 arc-second
  grid (about 90 m) of the whole bay and a 1/3 arc-second grid (about 10 m) around each dive site. The
  chart on the title screen is drawn from the same numbers. `tools/fetch_bathy.mjs` downloads them.
- **The water.** Pressure, density (the UNESCO EOS-80 equation of state), temperature, salinity and the
  speed of sound are computed for the depth you are at. Sunlight fades colour by colour, red first.
  Your lamps lose red over distance the same way, which is why far things look blue-green. The
  picture then settles part of the way toward that light, as a pilot's eye does after a minute.
- **The sub's behaviour.** Buoyancy comes from the sub's weight against the weight of water it pushes
  aside, so it changes with depth. You sink on steel weights and drop them to stop, the way real
  research subs do. Ballast tanks cannot be blown at depth. If the battery dies, the weights release.
- **The places.** The whale was found on 6 February 2002 at 2,891 m. The container fell from the
  *Med Taipei* in February 2004 and was found at 1,281 m. Clam Field is a seep at 875 to 920 m.
- **The animals.** Every living thing in the logbook is one recorded in Monterey Bay or, for the
  bloody-belly comb jelly, along this coast (MBARI gives its range as Canada to Baja California). Nearly
  half the entries are a group (a genus, family or class), not one species; the second line of each
  card says which. Each open-water animal is put into the water only inside the depth range its source
  gives (the sources for the sea nettle, the northern anchovy, the blue whale and the humpback whale give none: see below), and the tests hold it there. The facts in the
  logbook come from the sources listed below and were checked against them in December 2026. Two listed
  sources were not opened in that check: the Rouse paper and the canyon poster.
- **The sonar.** Each beam is traced over the real terrain, so slopes that face you echo brightly and
  objects throw acoustic shadows. The echo you hear is delayed by the true two-way travel time.

## What is made up

- The submersible (*DSV Otter*) and its ship (*Tidewater*) are fictional. The sub's numbers are chosen
  to sit among published figures for real three-person subs.
- Detail finer than the survey (smaller than about 10 m) is generated: ripples, rocks, ledges.
- The reports give the container's depth and region but no coordinates, so it sits at the right depth on
  Smooth Ridge. Its markings are invented. The whale skeleton's layout is a reconstruction.
- The canyon wall dive is a spot the game picked on the real chart: no published dive is behind it.
  Sponges and crinoids (the feather stars' group) do live on this canyon's rock walls, but glass sponges
  and feather stars are placed on the wall and at Clam Field by their depth range, not from a record at
  those two spots.
- Brittle stars lie on the mud at all four dives. The papers listed below record them at the seeps, the
  container and the whale fall; on the canyon wall they rest only on the group living from shallow water
  to the deep sea. The white mats at the whale fall are shown under the seeps' name for theirs,
  *Beggiatoa*: the whale-fall paper says only that a mat of bacteria grew there.
- The sea nettle is kept between 2 and 90 m. That band is the game's choice: the sources say it lives at
  the surface and give no depth figure.
- Where each animal sits, and how many there are, is the game's choice. Midwater animals turn up far
  more often than they would on a real dive.
- The water-column strip on the left shows sunlight on a compressed (logarithmic) scale so it can be
  read. Real sunlight is gone much sooner than the strip suggests.
- The clock runs fast through the open water unless you set it yourself. A real descent to the whale takes well
  over an hour, and a real pilot sits through all of it.
- The ship asks for the descent weights 15 metres above the seabed, so that the slow last stretch is short. A real
  pilot drops them higher up.
- The quick dive carries the sub down in falls of about two to four seconds (four and a half for the one in the
  ball of fish), most of them hundreds of metres at a time, and puts
  each animal in front of the window. No sub moves like that and no dive is that lucky. The depths the
  animals are met at are depths they really keep to.
- Each of those falls but the last, onto the seabed, is played 1.3 times as fast as it was laid out, the sub and
  everything swimming past it together, and twice as fast when you swipe again. Nothing in the sea speeds up because you are in a hurry.
- What goes past in those falls is real and is sent past only between the depths printed for it, but it is brought
  close, slowed to a speed the eye can follow, and far more often than the sea would. Giants most of all: a real
  sub can go years without meeting one. The northern anchovy, the blue whale and the humpback whale are kept above
  200 m; that line is the game's choice. So is the whale's steep climb past the window, and the roll its wake gives the sub; the speed
  it is laid out to climb at is the one NOAA gives for a blue whale travelling, and it is then played 1.3 times as
  fast with the rest of the fall.
- The ball of fish the quick dive opens in is staged. Humpback whales do lunge through schools of anchovies off
  California, Monterey Bay included, and the fish do react too late (the Cade paper below). That it comes from
  straight below, rolled on its side, is the game's choice. But a real school would
  not keep level with a sinking sub, as this one does for about three seconds, and would not sit a few metres from its
  window. Fish do not part for a thumb. The hunters and the whale come on cue, the whale five or six metres off.
  A real humpback opens its jaws only at the last moment, which is why it catches fish at all; this one is drawn
  with its mouth open all the way up, because the model cannot move its jaw. It takes about a fifth of the school;
  the paper puts a real mouthful at as much as 30 to 60 percent. The whale is 14 m long, the average the National
  Park Service gives for a grown male; how fast it comes up is the game's guess.
- The elephant seal and the Cuvier's beaked whales that dive alongside the sub do dive that deep, but not with a sub, and
  not that fast: both go down at about 1.5 m a second. The dive the whale's depth comes from was off southern California;
  in Monterey Bay the whale is a rare sight.
- The rush of water as an animal swims by, the patter of a shoal, and the roll a passing animal gives the sub are the
  game's own, and far stronger than a real sub of several tonnes would hear or feel. Asking your device for less motion
  turns the roll off.
- The visitor at the end of every quick dive is staged: that one comes at all, that it swims straight at the window, and
  how close it turns. The sixgill shark, the Pacific sleeper shark and Cuvier's beaked whale are each sent only to dives
  within the depths printed for them. The sharks are drawn at 4.5 m and 4.2 m, near the largest on record (4.8 m and
  4.65 m); the three sleeper sharks tagged south of Monterey were 1.5 to 1.8 m. None of them comes that fast: the same paper
  gives a sleeper shark about 0.2 m a second, and none would keep level with a sub on its way up. The camera also darkens as they come near.
- What comes by at some of the stops after the camera's flash is staged: that it comes at all, that the flash is what brings
  it, how close it swims (3 to 8 m off) and how fast (up to 4.6 m a second at its nearest, and up to about 7 as it comes
  in). No source here says that any of them comes to a flash. Each is sent only to stops within the depths
  printed for it.
- The falling snow is drawn out into streaks, and swept along by passing animals, much more than the eye would see.
- With the lamps out there are far more animals, and far closer, than a sub would meet, and they light one after another
  for the eye. In the dives this is drawn from, most of the light was glowing clouds let go by animals nobody could name.
- The sperm whale that comes clicking out of the dark is staged. Sperm whales are heard off Monterey in every month
  and seldom seen, and no record was found of one coming up to a crewed sub. It comes faster than a sperm whale
  cruises (about 1.5 m/s), its clicks are laid out half a second apart, the quick end of what is measured (half a
  second to two) and the pace of a smaller whale, and are then played 1.3 times as fast with the rest of the fall,
  about 0.4 seconds apart, quicker than anything measured; a big male's are nearly a second apart or more. The sparks along its skin
  are drawn for the eye: small life does flash where the water is stirred, but no source here describes it on a
  whale at this depth. The clicks are what a microphone on the hull would pick up. Lights worn by tagged whales had
  no clear effect on how they dive; what they make of a sub's lamps or a camera's flash is not known.
- In the quick dive's close looks four kinds take fright at the camera's flash: thornyheads, Tanner crabs, brittle stars
  and bone worms. Bone worms do pull back into their tubes when they are disturbed, and brittle stars do row themselves
  along with their arms. The rest is the game's own: that a flash sets them off, that it runs from one worm to the next,
  and how far and how fast each animal goes. A real thornyhead would most likely have stayed where it was: off central
  California none of 70 moved for a crewed sub, and 10 of 246 did for a robot one. No study of Tanner crabs was found.
- The rattails that sweep past as the sub comes down on the quick dive are staged: that they come in a string of nine or
  more, that others follow a few seconds later, how near they pass, and that the flash sends them off. They swim at about
  3.4 m a second, and faster still after the flash; no speed for this fish was found, and rattails are generally filmed
  drifting along slowly. (Asked for less motion, three to six of them come, at under half that speed.) The giant grenadier
  is drawn at 1.2 to 2 m, the big end of its kind (FishBase gives 2.1 m at the most, MBARI's guide 2.2 m; 85 cm is common).
  It is sent only to the three dives inside the range MBARI's guide prints for it, 140 to 2,189 m. FishBase prints down to
  3,500 m, so it may well live at the whale fall too; the game keeps to the narrower range, and ordinary rattails come there.
- Holding a thumb down beside a giant slows the fall to a tenth of itself for about two seconds, and the giant with it,
  though its tail beats as before. No sub can do that with a whale; it is there so that you can look.
- In the quick dive a thumb dragged across the dark leaves blue sparks. Small animals that flash when the
  water is disturbed are real, and animals that make their own light live at every depth the dive
  reaches, but nobody stirs the sea through a window: the sparks are there for the hand. They are not
  drawn in daylight, where such light could not be seen.

## Run it yourself

It is a static site with no build step.

```bash
python3 -m http.server 8961
```

Then open http://localhost:8961/.

```bash
npm test
```

runs the checks: the physics (sea-water equations against published check values, buoyancy, descent
rate, landing, battery fail-safe), the quick dive (how a dive is planned, the fall, the lens, what the flash brings, how the sub
comes at an animal on a cliff, a dive ended early, and one whole dive run start to seabed with nothing
drawn) and the seabed's textures (the same pixels whether they are made on the page or on a second
thread, and what happens when that thread fails or never answers).

## Sources

Seabed data: NOAA National Centers for Environmental Information, DEM mosaic image service
(`gis.ngdc.noaa.gov/arcgis/rest/services/DEM_mosaics/DEM_all/ImageServer`). Public domain.

Places and animals:

- MBARI, "Whale carcass yields bone-devouring worms": https://www.mbari.org/whale-carcass-yields-bone-devouring-worms/
- Goffredi and others, "Unusual benthic fauna associated with a whale fall in Monterey Canyon, California",
  *Deep-Sea Research I*, 2004 (the day it was found, its length, and what lived beside it):
  https://sanctuarysimon.org/regional_docs/monitoring_projects/100167_manuscript1.pdf
- MBARI, the whale fall in 2002: https://www.mbari.org/?p=86401
- Rouse, Goffredi and Vrijenhoek, "Osedax: bone-eating marine worms with dwarf males", *Science*, 2004
- MBARI, Monterey Canyon poster (2012): https://www.mbari.org/wp-content/uploads/2016/02/MontereyCanyonPoster2012.pdf
- Barry and others, "Biologic and geologic characteristics of cold seeps in Monterey Bay, California",
  *Deep-Sea Research*, 1996: https://www.mbari.org/wp-content/uploads/2015/11/Barry-et-al-1996-DSR.pdf
- MBARI animal pages: [sea pig](https://www.mbari.org/animal/sea-pig/),
  [pom-pom anemone](https://www.mbari.org/animal/pom-pom-anemone/),
  [rattail](https://www.mbari.org/animal/rattail-fish/),
  [vampire squid](https://www.mbari.org/animal/vampire-squid/),
  [bloody-belly comb jelly](https://www.mbari.org/animal/bloody-belly-comb-jelly/),
  [deep-sea crown jelly](https://www.mbari.org/animal/deep-sea-crown-jelly/),
  [common siphonophore](https://www.mbari.org/animal/common-siphonophore/)
- What lights up when a sub passes, and that a camera saw no light at all while it kept still (100 to 560 m), from dives
  in this canyon in 1985:
  Widder and others, "Bioluminescence in the Monterey Submarine Canyon", *Marine Biology* 100, 1989:
  https://www.polarpelagic.com/wp-content/uploads/2016/05/Widder-et-al.-1989.pdf
- What the seabed's animals do when disturbed: bone worms, the MBARI page above and
  [Smithsonian Ocean](https://ocean.si.edu/ocean-life/invertebrates/zombie-worms-crave-bone); how a brittle star rows:
  [Astley, 2012](https://archive2.news.brown.edu/2007-2015/articles/2012/05/brittlestar.html); thornyheads and subs: Laidig,
  Krigsman and Yoklavich, *Fishery Bulletin* 111, 2013: https://spo.nmfs.noaa.gov/sites/default/files/laidig.pdf
- Light that runs over crown jellies and helmet jellies: Herring and Widder, 2004: https://nora.nerc.ac.uk/id/eprint/114887/
- The gossamer worm's yellow light: *Luminescence*, 2014: https://doi.org/10.1002/bio.2671
- What goes past in the falls. MBARI: [giant phantom jelly](https://www.mbari.org/animal/giant-phantom-jelly/),
  [gossamer worm](https://www.mbari.org/animal/gossamer-worm/),
  [armhook squid](https://www.mbari.org/animal/armhook-squid/),
  [black seadevil](https://www.mbari.org/news/amazing-black-sea-devil-anglerfish-observed-in-monterey-bay/) (its range and
  its light: [Fishes of Australia](https://fishesofaustralia.net.au/Home/species/3586)), [sperm whales heard off Monterey](https://www.mbari.org/?p=127855),
  [in every month of the year](https://par.nsf.gov/servlets/purl/10586197), [how long between their clicks](https://pmc.ncbi.nlm.nih.gov/articles/PMC1691849/),
  [how they dive](https://doi.org/10.3389/fmars.2022.914397), [one that circled a robot sub at 598 m](https://nautiluslive.org/video/2015/04/15/rare-sperm-whale-encounter-rov),
  [Pacific viperfish](https://www.mbari.org/animal/pacific-viperfish/) (records of it from the bay:
  [GBIF](https://api.gbif.org/v1/occurrence/search?scientificName=Chauliodus%20macouni&decimalLatitude=36.5,37&decimalLongitude=-122.6,-121.8&occurrenceStatus=PRESENT&limit=20)).
  Northern elephant seal: [NOAA](https://www.fisheries.noaa.gov/species/northern-elephant-seal),
  [how deep](https://journals.plos.org/plosone/article?id=10.1371/journal.pone.0036728), and
  [how it sleeps](https://news.ucsc.edu/2023/04/sleeping-seals/). Cuvier's beaked whale:
  [NOAA](https://www.fisheries.noaa.gov/species/cuviers-beaked-whale),
  [the 2,992 m dive](https://journals.plos.org/plosone/article?id=10.1371/journal.pone.0092633),
  [the dive of 3 hours 42 minutes](https://nicholas.duke.edu/news/new-study-documents-record-breaking-whale-dive-3-hours-42-minutes), and
  [seen in Monterey Bay](https://www.foxweather.com/earth-space/cuviers-beaked-whales-monterey-california).
  Pacific white-sided dolphin: [NOAA](https://www.fisheries.noaa.gov/species/pacific-white-sided-dolphin),
  [how deep](https://oceana.ca/en/marine-life/pacific-white-sided-dolphin/),
  with killer whales ([the university](https://news.ubc.ca/2025/12/orcas-and-dolphins-seen-hunting-together-for-the-first-time/),
  [the paper](https://www.nature.com/articles/s41598-025-22718-4)), and
  [when it is in the bay](https://montereybay.noaa.gov/visitor/seasons.html). Risso's dolphin:
  [NOAA](https://www.fisheries.noaa.gov/species/rissos-dolphin),
  [the Aquarium](https://www.montereybayaquarium.org/animals/animals-a-to-z/rissos-dolphin), and
  [the deepest tagged dive](https://www.frontiersin.org/articles/10.3389/fmars.2022.873548/full), off southern
  California. Blue shark: [Florida Museum](https://www.floridamuseum.ufl.edu/discover-fish/species-profiles/blue-shark/),
  [its litters](https://www.marlin.ac.uk/species/detail/2183), and
  [seen off Monterey](https://montereybaywhalewatch.com/other-species/blue-shark/).
  Bluntnose sixgill shark: [Florida Museum](https://www.floridamuseum.ufl.edu/discover-fish/species-profiles/bluntnose-sixgill-shark/).
  Pacific sleeper shark: [tagged south of Monterey](https://journal.wildlife.ca.gov/2024/06/06/short-term-movement-patterns-of-the-pacific-sleeper-shark-off-california/)
  (California Fish and Wildlife Journal, 2024), [the seals and whales it eats](https://doi.org/10.1111/j.1095-8649.2006.01096.x), and [its size](https://en.wikipedia.org/wiki/Pacific_sleeper_shark).
  Humpback whale: [its flippers, and the size of a grown male](https://www.nps.gov/kefj/learn/nature/humpback-whale.htm)
  (National Park Service); [how it catches anchovies](https://pmc.ncbi.nlm.nih.gov/articles/PMC6955359/) (Cade and others, PNAS, 2020).
  NOAA Fisheries: [blue whale](https://www.fisheries.noaa.gov/species/blue-whale),
  [humpback whale](https://www.fisheries.noaa.gov/species/humpback-whale) (up to about 18 m; krill and small fish),
  [sperm whale](https://www.fisheries.noaa.gov/species/sperm-whale),
  [Baird's beaked whale](https://www.fisheries.noaa.gov/species/bairds-beaked-whale) and
  [the 81.7-minute dive](https://repository.library.noaa.gov/view/noaa/49130),
  [northern anchovy](https://www.fisheries.noaa.gov/species/northern-anchovy),
  [Pacific hake](https://www.fisheries.noaa.gov/species/pacific-whiting). California sea lion: that it lives in
  Monterey Bay, [the Aquarium](https://www.montereybayaquarium.org/animals/animals-a-to-z/california-sea-lion); how it
  swims and how deep, [SeaWorld](https://seaworld.org/animals/all-about/california-sea-lion/adaptations/). Wikipedia, for the depth of the
  [sperm whale](https://en.wikipedia.org/wiki/Sperm_whale)
- MBARI, "Meet the siphonophores" (the giant siphonophore's depth): https://artsandculture.google.com/story/IQVx-CzUeGW3Ig
- MBARI on giant larvaceans: [where they live](https://www.mbari.org/news/midwater-ecology-expedition-2018-log-4/),
  [the house](https://www.mbari.org/news/sinkers-provide-missing-piece-in-deep-sea-puzzle/); Sherlock and
  others, *Marine Biology*, 2016: https://pmc.ncbi.nlm.nih.gov/articles/PMC5159439
- Sea nettle: [MBARI expedition log](https://www.mbari.org/news/midwater-ecology-expedition-fall-2019-log-4/),
  [NOAA sanctuaries](https://sanctuaries.noaa.gov/earthisblue/wk320-pacific-sea-nettles.html)
- MBARI on the vampire squid: [what it eats](https://www.mbari.org/news/mbari-researchers-discover-what-vampire-squids-eat-its-not-what-you-think/),
  [looking for it in Monterey Canyon](https://www3.mbari.org/expeditions/Midwater2011/logbook/day5.htm)
- Helmet jelly: [Woods Hole Oceanographic Institution](https://www.whoi.edu/ocean-learning-hub/ocean-facts/helmet-jellyfish),
  [Animal Diversity Web](https://animaldiversity.org/accounts/Periphylla_periphylla/)
- MBARI, bioluminescence: https://www.mbari.org/project/bioluminescence-and-fluorescence/
- Light made when the water is disturbed: Letendre and others, *Frontiers in Marine Science*, 2024:
  https://www.frontiersin.org/articles/10.3389/fmars.2023.1299602/full
- Marine snow and the ocean's light zones: NOAA Ocean Service,
  https://oceanservice.noaa.gov/facts/marinesnow.html and https://oceanservice.noaa.gov/facts/light_travel.html
- Siphonophores in MBARI's own dive records around Monterey Bay: Jaffe, MBARI intern report, 2013:
  https://www.mbari.org/wp-content/uploads/2015/10/Jaffe.pdf
- Crown and helmet jellies seen in Monterey Canyon: Osborn and others, *Deep-Sea Research I*, 2007,
  doi 10.1016/j.dsr.2007.04.015 (its summary only)
- The chalky tubes of this family of tube worms: Smithsonian Environmental Research Center,
  https://invasions.si.edu/nemesis/species_summary/-170
- Monterey Bay Aquarium animal pages:
  [giant siphonophore](https://www.montereybayaquarium.org/animals-the-ocean/animals-a-to-z/giant-siphonophore),
  [helmet jelly](https://www.montereybayaquarium.org/animals-the-ocean/animals-a-to-z/helmet-jelly),
  [northern lampfish](https://www.montereybayaquarium.org/animals-the-ocean/animals-a-to-z/northern-lampfish),
  [droopy sea pen](https://www.montereybayaquarium.org/animals-the-ocean/animals-a-to-z/droopy-sea-pen),
  [sea nettle](https://www.montereybayaquarium.org/animals-the-ocean/animals-a-to-z/sea-nettle),
  [blue-tailed giant larvacean](https://www.montereybayaquarium.org/animals-the-ocean/animals-a-to-z/blue-tailed-giant-larvacean),
  [feather star](https://www.montereybayaquarium.org/animals-the-ocean/animals-a-to-z/feather-star),
  [longspine thornyhead](https://www.montereybayaquarium.org/animals-the-ocean/animals-a-to-z/longspine-thornyhead)
- NOAA Fisheries, shortspine thornyhead: https://www.fisheries.noaa.gov/species/shortspine-thornyhead
- Glass sponges: [NOAA Ocean Service](https://oceanservice.noaa.gov/facts/glass-sponge.html),
  [MBARI, fingered goblet sponge](https://www.mbari.org/animal/fingered-goblet-sponge/)
- Feather star (how it holds on, how deep): Walla Walla University, https://inverts.wallawalla.edu/Echinodermata/Class_Crinoidea/Florometra_serratissima.html
- Brittle stars: University of California Museum of Paleontology, https://ucmp.berkeley.edu/echinodermata/ophiuroidea.html
- Giant grenadier: MBARI Deep-Sea Guide (depths), https://dsg.mbari.org/dsg/view/concept/Albatrossia%20pectoralis
  (not answering in December 2026; a copy: http://web.archive.org/web/20230924173222/http://dsg.mbari.org/dsg/view/concept/Albatrossia%20pectoralis );
  FishBase (length, food, age), https://www.fishbase.se/summary/8435
- Rattails (the family's shape): Museums Victoria, https://fishesofaustralia.net.au/Home/family/264
- Northern lampfish (a lanternfish): FishBase, https://www.fishbase.se/summary/Stenobrachius-leucopsarus
- Why deep-sea animals are red: NOAA Ocean Exploration, https://oceanexplorer.noaa.gov/facts/red-color.html
- MBARI, the lost shipping container (the loss, the tyres): https://www.mbari.org/?p=86235
- What settled on the container: Taylor and others, "Deep-sea faunal communities associated with a lost
  intermodal shipping container in the Monterey Bay National Marine Sanctuary, CA", *Marine Pollution
  Bulletin*, 2014: https://research.nhm.org/dataimages/monterey/TaylorEtAl2014.pdf ; MBARI's account of
  it: https://www.mbari.org/?p=86178 ; NOAA's 2023 report on the same container (Smooth Ridge):
  https://repository.library.noaa.gov/view/noaa/50841/noaa_50841_DS1.pdf
- MBARI, the canyon's size: https://www.mbari.org/canyon-up-close-new-animation-drains-monterey-bay-to-uncover-the-beauty-of-its-geology/
- Monterey Bay National Marine Sanctuary, condition report (the oxygen minimum zone):
  https://sanctuaries.noaa.gov/science/condition/monterey-bay-2015/state-offshore.html

Submersibles (for the sub's numbers):

- Woods Hole Oceanographic Institution, HOV *Alvin*: https://ndsf.whoi.edu/alvin/capabilities/ and
  https://www.whoi.edu/what-we-do/explore/underwater-vehicles/hov-alvin/faqs/

Code: [three.js](https://threejs.org/) r160 (MIT licence), included in `vendor/`. Fonts: B612 and
B612 Mono (made for aircraft cockpit displays) and Libre Caslon Text, loaded from Google Fonts.

All sound is synthesised in the browser. All models and textures are generated by the code in `src/`. The
seabed's textures are several seconds of arithmetic on a slow phone, so they are made on a second thread
(`src/texworker.js`) while the dive starts, and on the page itself where a browser has no such thread.
