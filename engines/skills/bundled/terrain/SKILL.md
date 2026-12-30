---
name: terrain
description: "Use when asked to build a heightmap, terrain mesh and contour preview from elevation data. City models currently assumes flat ground."
license: MIT
---

# Terrain from elevation

## Method

Read coordinate reference system, vertical units, resolution and nodata mask with rasterio.

Reproject to a local metric grid before meshing.

Keep the source origin and document any vertical exaggeration.

Sample shared borders once across tiles.

Preserve voids explicitly and compare heights at known control points.

## Review

Match the coordinate system, sample elevations and tile edges. Flag missing data.

## Example request

Make a terrain mesh from this GeoTIFF.
