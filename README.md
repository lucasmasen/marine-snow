# Marine Snow

Pilot a three-person research submersible into Monterey Canyon, off the coast of California.

**Play it:** https://lucasmasen.github.io/marine-snow/ (needs WebGL 2). On a phone it opens straight into
the quick dive, played with one thumb. On a computer it opens on the chart, with both dives.

You launch from a chart of the bay, vent your ballast tanks, and sink through the sunlight, twilight and
midnight zones to one of four places scientists have really visited: a canyon wall, a cold seep, a
shipping container lost in a storm, and the skeleton of a gray whale 2,891 metres down. On the bottom
you fly by sonar and lamp light, photograph what lives there, then drop your weights and come home.

There are no enemies and no timer. The point is to be there.

## Two ways to dive

**The quick dive** is about two minutes and needs one thumb. It goes under by itself and stops at the
first animal; tap and the camera takes its picture, which goes into your logbook. Swipe up and the sub
falls to the next one. (If your device is set to reduce motion, it waits at the surface for a swipe or a
tap instead.) Once on every dive the lamps
go off for an animal that makes its own light: touch the dark and it flashes, and the camera takes it by
that light. The dive ends on the seabed at the thing the site is named for, with a few close looks at
what lives around it. On a computer: `Space` or the scroll wheel to fall, click to photograph.

**The full dive** is the whole descent, flown from a keyboard: ballast, trim, weights, sonar, lamps. At
the real pace it takes from about 12 minutes (the canyon wall) to about 85 (the whale fall), or a couple
with the clock run fast.

Both are the same water, the same animals at the same depths, and the same seabed.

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
| `T` | run the clock faster (open water only) |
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
- **The animals.** Every species in the logbook is one recorded in Monterey Bay, and each appears at
  depths its entry gives. The facts in the logbook come from the sources listed below.
- **The sonar.** Each beam is traced over the real terrain, so slopes that face you echo brightly and
  objects throw acoustic shadows. The echo you hear is delayed by the true two-way travel time.

## What is made up

- The submersible (*DSV Otter*) and its ship (*Tidewater*) are fictional. The sub's numbers are chosen
  to sit among published figures for real three-person subs.
- Detail finer than the survey (smaller than about 10 m) is generated: ripples, rocks, ledges.
- No coordinates have been published for the container, so it sits at the right depth on Smooth Ridge.
  Its markings are invented. The whale skeleton's layout and the wall's inhabitants are reconstructions.
- Where each animal sits, and how many there are, is the game's choice. Midwater animals turn up far
  more often than they would on a real dive.
- The water-column strip on the left shows sunlight on a compressed (logarithmic) scale so it can be
  read. Real sunlight is gone much sooner than the strip suggests.
- The clock can be run faster. A real descent to the whale takes about an hour and a half.
- The quick dive carries the sub down in falls of a second or two, hundreds of metres at a time, and puts
  each animal in front of the window. No sub moves like that and no dive is that lucky. The depths the
  animals are met at are depths they really keep to.
- In the quick dive a thumb dragged across the dark leaves blue sparks. Small animals that flash when the
  water is stirred are real and live at every depth, but nobody stirs the sea through a window: the
  sparks are there for the hand. They are not drawn in daylight, where such light could not be seen.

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
rate, landing, battery fail-safe), the quick dive (how a dive is planned, the fall, the lens, how the sub
comes at an animal on a cliff, a dive ended early, and one whole dive run start to seabed with nothing
drawn) and the seabed's textures (the same pixels whether they are made on the page or on a second
thread, and what happens when that thread fails or never answers).

## Sources

Seabed data: NOAA National Centers for Environmental Information, DEM mosaic image service
(`gis.ngdc.noaa.gov/arcgis/rest/services/DEM_mosaics/DEM_all/ImageServer`). Public domain.

Places and animals:

- MBARI, "Whale carcass yields bone-devouring worms": https://www.mbari.org/whale-carcass-yields-bone-devouring-worms/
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
- MBARI, bioluminescence: https://www.mbari.org/project/bioluminescence-and-fluorescence/
- Monterey Bay Aquarium animal pages:
  [giant siphonophore](https://www.montereybayaquarium.org/animals-the-ocean/animals-a-to-z/giant-siphonophore),
  [helmet jelly](https://www.montereybayaquarium.org/animals-the-ocean/animals-a-to-z/helmet-jelly),
  [northern lampfish](https://www.montereybayaquarium.org/animals-the-ocean/animals-a-to-z/northern-lampfish),
  [droopy sea pen](https://www.montereybayaquarium.org/animals-the-ocean/animals-a-to-z/droopy-sea-pen),
  [longspine thornyhead](https://www.montereybayaquarium.org/animals-the-ocean/animals-a-to-z/longspine-thornyhead)
- NOAA Fisheries, shortspine thornyhead: https://www.fisheries.noaa.gov/species/shortspine-thornyhead
- MBARI, the lost shipping container and what settled on it: https://www.mbari.org/?p=86235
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
