# Release 2.4

Planned for Friday, March 13, at 14:00. Everything is ready, all checks are green.

What is new:

- People can upload photos of the damage.
- The address of a parcel has its own fields for street, city and country.
- `GET /api/parcels` gives back pages of 50 instead of the whole list.
- The list of parcels opens faster.

Steps:

1. Run `migrations/031-address.sql`.
2. Put the new version on both servers.
3. Open the start page and look whether it is there.

If something is wrong, we put version 2.3 back on both servers. That takes five minutes.

The migration was tried on the test server with 200 parcels and took less than a second.
