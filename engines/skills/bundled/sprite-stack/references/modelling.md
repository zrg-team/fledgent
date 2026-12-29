# Modelling for stacks

## Sizes

One voxel is one pixel. Pick the size from the space the object has in the game, not from its real
size. Everything in one game has to share one scale.

| Object | Length x width | Layers |
| --- | --- | --- |
| Barrel, crate, bush | 12-16 x 12-16 | 10-16 |
| Person, seen from far away | 8-12 x 10-14 | 16-22 |
| Motorcycle | 20-24 x 8-10 | 12-14 |
| Car | 30-36 x 16-18 | 12-16 |
| Truck, bus | 44-64 x 18-22 | 18-26 |
| Tank | 36-44 x 26-30 | 14-18 |
| Boat | 40-60 x 16-22 | 14-24 |
| Tree | 24-32 x 24-32 | 28-44 |
| House | 40-64 x 40-64 | 32-56 |

More layers cost more to draw, so prefer the lower end for things that appear in large numbers. Use
an even length and width: the middle then lies between two pixels, and the turning stays calm.

## What makes a stack readable

- **The outline does the work.** The upper slices cover the lower ones, and only the edge of a slice
  that sticks out stays visible. A step of one pixel between two layers draws a clean line.
- **Details belong on the sides and the top.** The inside is never seen.
- **Tops are larger than you expect.** The camera looks down, so give the roof its own colour, a
  hatch, a stripe or a vent.
- **Contrast in brightness.** Windows next to paint need a clear step. Hue alone disappears.
- **Three to eight colours**, one of them bright and used little.
- **Exaggerate.** Larger wheels, thicker barrels and wider mirrors survive at this size. A detail
  that is one voxel wide flickers while it turns, so use two, except for lights.
- **Thin upright parts** such as antennas and poles become a dotted line with more spacing between
  the layers. Make them two voxels wide.
- **Overhangs work.** A tree crown can be wider than its trunk, because the lower slices show below.

## Recipes

**Vehicle.** Wheels first, as cylinders along `y` on both sides, half a radius above the ground.
Then the floor in a dark colour, two pixels shorter than the body. The body with `round: 3`. The hood
line one pixel narrower than the body. The cabin 55 to 65 percent of the length, shifted to the back,
as glass on all sides with thin pillars in the body colour. The roof one pixel smaller than the glass.
Lights as pairs at the front and the back in different colours, so the direction is easy to read.

**Tree.** A trunk of 3 to 5 voxels for the lowest third. The crown out of three or four balls of
different size and slightly different green, the brightest on top. Remove single voxels at the edge
with `v.each` and a fixed formula, never with a random number: the model has to stay the same in
every build.

**House.** Walls with a darker base of two layers. Windows and doors as `box` with a depth of one
voxel in the wall. The roof as layers that each get one or two voxels shorter on two sides, with
another colour for the last layer. A chimney makes the direction readable.

**Character.** Feet 2 layers, legs 5, body 6, head 6 to 7 and wider than the body. Arms as separate
columns with one voxel of space. A nose, a cap or a backpack shows where the front is.

**Round things.** `v.cylinder` with `top` for barrels, towers and rockets. Two darker rings at one
quarter and three quarters of the height make a barrel.

## Animation

Build one model for each frame with a number on the outside of `build`, and keep the size equal in
all of them. Four frames are enough for walking. For a turning turret or an open door, build it as a
model of its own and draw it on top with its own angle.
