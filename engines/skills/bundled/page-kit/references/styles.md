# Choosing a style

Pages made by machines look alike because nobody decided anything: small icons with labels, a gradient with violet,
cream paper with a serif, rounded cards. A named style decides hundreds of small things at once.

## How to find it

1. **Write down what the subject is made of:** its materials, tools, place, time, sounds, prices, signs, packaging. A
   night bus has route numbers, reflectors, a timetable, wet asphalt. This list gives the colours and the picture.
2. **Look for a style with a reason.** Same place, same time, same material, same mood, or a deliberate clash: a
   chess club as a boxing poster.
3. **Offer three directions that differ in kind**, not in colour. One led by type, one by a picture, one by a
   technique. One sentence each: style, picture, colours, font. If the user wants to see something at once, take
   the strongest, name the other two, and go on.
4. **Write the choice into `data-style`:** school, place, years, technique. "Modern", "clean", "bold", "retro" and
   "minimal" are not styles.
5. **Test it.** Cover the logo and the words. Could this page be for any other subject? Then the idea is missing.

Follow the rules of a school. Never copy one existing poster, and do not name a living artist as the model.

## Colours

- Take them from the subject, with two or three inks and the paper. Look at real things: the enamel of the pot, the
  tiles, the ticket.
- Decide light and dark first. One dark, one light, one strong. The check compares every text with what is behind it.
- The strong colour covers half of the page or a hundredth. Never a fifth here and a fifth there.
- Cream, violet and navy with gold are what everybody gets. Take them only when the subject brings them.

## Fonts

One family is enough, two are the limit. `page.mjs fonts "TEXT"` shows which fonts of this computer have all letters of
the text. Many have none for Vietnamese and fall back to another font in the middle of a word. `page.mjs font DIR NAME`
brings one of 24 free fonts that have them all. `--all` shows those, too.

- Large type gets less space between letters (-0.02 to -0.04em) and between lines (0.85 to 1). In Vietnamese the marks
  need room: 0.95 to 1.1, and look whether they touch.
- Capitals only for few words. Small capitals get 0.04 to 0.1em more space.
- Weight and size are contrast. So one bold and one regular, and nothing in between.

## Styles

**Swiss style**, Zurich and Basel, 1955 to 1965. Offset in two inks. A grid of 2 to 6 columns, one grotesque in two sizes,
flush left, often all lower case. The picture is a construction: arcs, lines, a cut photograph. Archivo. For music,
science, architecture, exhibitions. Wrong with: centred text, three fonts, decoration.

**Object poster**, Berlin 1906 to Basel 1950. Lithograph. One thing painted large on a flat ground, its name, nothing else.
Sprayed shadows. Bricolage Grotesque or Archivo in heavy weights. For food, shops, tools, tips. Wrong with: a scene, a
second object, small print in the middle.

**Constructivism**, Moscow, 1923 to 1929. Letterpress, red and black on raw paper. Everything on one diagonal, bars, wedges,
circles, words as shouts in different sizes. League Gothic, Anton. For debates, sport, calls to join. Wrong with: balance.

**Bauhaus**, Dessau, 1925 to 1930. Letterpress. Thick rules, squares and circles, red, yellow, blue and black, a round
geometric sans, words turned by 90 degrees. Josefin Sans, Unbounded. For workshops, design, toys. Wrong with: shapes as
wallpaper. Each one has to carry or point.

**Art Deco**, Paris, 1925 to 1937. Lithograph with airbrush. A giant machine, building or figure seen from below,
symmetrical, long gradients in steps, thin gold lines. Josefin Sans, Philosopher. For travel, hotels, bars, premieres. Wrong
with: small things.

**Art Nouveau**, Paris and Vienna, 1895 to 1910. Colour lithograph. A frame, plants whose lines grow into the letters, muted
green, rose and ochre, dark outlines. Yeseva One, Philosopher. For tea, flowers, theatre. Wrong with: straight corners.

**Wood type bill**, America and England, 1840 to 1890. Letterpress. Every line set to the full width in another face, centred,
with rules and pointing hands. One or two inks, uneven black. Alfa Slab One, League Gothic, Rokkitt. `data-fit` does the
work. For markets, fairs, concerts, menus. Wrong with: a picture larger than the words.

**Screen print of the parks**, America, 1936 to 1942. Five to eight flat inks. A landscape in layers from dark in front to
light behind, one tree or animal, a band with the name. Archivo in capitals, Rokkitt. For places, hikes, nature. Wrong
with: outlines.

**Cut paper**, Europe and America, 1948 to 1962. Shapes cut with scissors, slightly crooked, bright on white or black, one
script or brush face. Calistoga, Bricolage Grotesque. For children, food, summer. Wrong with: perfect circles.

**Polish school**, Warsaw, 1955 to 1970. Gouache and collage. A visual joke that joins two things: a violin that is a bird.
Lettering by hand. Phudu, Patrick Hand, Calistoga. For film, theatre, circus. Wrong with: an explanation.

**Op art**, Milan and New York, 1960 to 1968. Screen print. Black lines or circles whose distance changes, until the
surface swells. One more colour. Archivo, small. For electronic music, light, mathematics. Wrong with: more than one pattern.

**Psychedelic**, San Francisco, 1966 to 1968. Screen print. Letters fill the shape of a head, a flame, a wave, in colours of
equal brightness that flicker. Unbounded, Fraunces. The facts stand calm at the edge. For parties. Wrong with: long texts.

**Japanese modern**, Tokyo, 1960 to 1980. Offset. One flat shape, a horizon, three quarters empty, a very exact edge. Small
type in one corner. Be Vietnam Pro, Spectral. For craft, tea, silence, technology. Wrong with: filling the emptiness.

**Photocopy**, London and New York, 1976 to 1982. Black, hard contrast, torn strips, typewriter, one fluorescent colour.
IBM Plex Mono, Anton. For bands, protest, zines. Wrong with: clean edges.

**Dong Ho woodcut**, northern Vietnam, 17th century until today. Mineral red, ochre, leaf green and white from separate
blocks on brushed shell paper, a thick black line last. Animals with spirals, children, blossoms. Phudu. For Tet,
markets, food, children. Wrong with: fine shading.

**Painted street sign**, Saigon, 1960 to 1990. Enamel on metal. Capitals with a hard shadow, bent words, red, blue and
yellow, the thing sold painted next to it, a telephone number. Phudu, Bungee. For food stalls, repair, menus. Wrong
with: modesty.

**Linocut workshop**, Mexico, 1937 to 1960. White cuts out of a black block. Hands, tools, faces of nobody in particular.
One red. Alfa Slab One, Anton. For work, harvest, solidarity. Wrong with: grey areas. Draw the light instead.

**Scientific plate**, about 1880. Engraving. Numbered parts around one thing, hair lines, a caption with Fig. 1. Old Standard
TT, EB Garamond. For plants, coffee, bicycles, how things work. Wrong with: decoration that explains nothing.

**Timetable and manual**, 1960 to 1980. Narrow sans, thin rules, tabular figures, one signal colour, arrows and numbers.
IBM Plex Sans Condensed, IBM Plex Mono. For a CV, instructions, programmes. Wrong with: rows that are not aligned.

**Risograph**, today. Two or three inks such as pink, blue and yellow, overprinted, with grain and a small shift. Bricolage
Grotesque, Fraunces. For zines, cafés, small events. Wrong with: more than three inks.

How to draw grain, dots, overprint and cuts: [printing.md](printing.md).
