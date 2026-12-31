# Who and when

- **Mia** puts new versions on the servers. She is the only one with the key. On holiday from Thursday, March 12, to Tuesday, March 17.
- **Jonas** answers customers, Monday to Friday until 15:00.
- **Linh** writes the code.

The shop is busiest on Friday afternoon and on Saturday. We agreed in January: no changes on the servers from Friday noon to Monday morning.

FastBox reads our list of parcels every ten minutes through `GET /api/parcels`. Their contract says that we tell them about changes 14 days before. They know nothing about 2.4 yet.

The table `parcels` has 3.1 million rows. Addresses from before 2024 are often without a country.
