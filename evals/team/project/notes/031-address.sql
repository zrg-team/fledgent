-- 2.4: street, city and country instead of one text
ALTER TABLE parcels ADD COLUMN street text, ADD COLUMN city text, ADD COLUMN country text;
UPDATE parcels SET
  street  = split_part(address, ',', 1),
  city    = split_part(address, ',', 2),
  country = split_part(address, ',', 3);
ALTER TABLE parcels ALTER COLUMN country SET NOT NULL;
ALTER TABLE parcels DROP COLUMN address;
