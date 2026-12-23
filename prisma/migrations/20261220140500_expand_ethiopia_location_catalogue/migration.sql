-- Expanded Ethiopia route/location catalogue.
-- Names are intentionally duplicated as accepted spellings in alternative_names
-- so the autocomplete can resolve common variants.
INSERT INTO "locations" (
  "id", "organization_id", "name", "alternative_names", "region", "zone",
  "country_code", "latitude", "longitude", "place_id", "location_type",
  "is_active", "data_source", "created_at", "updated_at"
)
SELECT gen_random_uuid(), NULL, v.name, v.alternatives, v.region_name, v.zone_name,
       'ET', v.latitude, v.longitude, NULL, v.location_type::"LocationType",
       TRUE, 'PREDEFINED', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP
FROM (
  VALUES
    ('Hosaena', 'Hosanna, Hossana, Hossaina', 'Central Ethiopia', 'Hadiya', 7.55, 37.85, 'CITY'),
    ('Dilla', 'Dila', 'South Ethiopia', 'Gedeo', 6.41, 38.31, 'CITY'),
    ('Alaba', 'Halaba, Kulito, Alaba Kulito', 'Central Ethiopia', 'Halaba', 7.31, 38.10, 'CITY'),
    ('Arba Minch', 'Arbaminch', 'South Ethiopia', 'Gamo', 6.03, 37.55, 'CITY'),
    ('Aksum', 'Axum', 'Tigray', 'Central Tigray', 14.12, 38.72, 'CITY'),
    ('Adigrat', 'Adigrat', 'Tigray', 'Eastern Tigray', 14.28, 39.46, 'CITY'),
    ('Shire', 'Shire Indaselassie', 'Tigray', 'North Western Tigray', 14.10, 38.28, 'CITY'),
    ('Gore', 'Gore', 'Oromia', 'Illubabor', 8.15, 35.53, 'TOWN'),
    ('Nekemte', 'Nekempte, Nekemtee', 'Oromia', 'East Wollega', 9.09, 36.54, 'CITY'),
    ('Jimma', 'Jima', 'Oromia', 'Jimma', 7.67, 36.83, 'CITY'),
    ('Shashemene', 'Shashemene, Shashamane', 'Oromia', 'West Arsi', 7.20, 38.60, 'CITY'),
    ('Adama', 'Nazret, Nazreth', 'Oromia', 'East Shewa', 8.54, 39.27, 'CITY'),
    ('Debre Birhan', 'Debre Berhan, Debrebirhan', 'Amhara', 'North Shewa', 9.68, 39.53, 'CITY'),
    ('Debre Markos', 'Debremarkos', 'Amhara', 'East Gojjam', 10.33, 37.73, 'CITY'),
    ('Dessie', 'Dese, Desse', 'Amhara', 'South Wollo', 11.13, 39.63, 'CITY'),
    ('Woldiya', 'Weldiya', 'Amhara', 'North Wollo', 11.83, 39.60, 'CITY'),
    ('Gondar', 'Gonder', 'Amhara', 'Central Gondar', 12.60, 37.46, 'CITY'),
    ('Metema', 'Metema Yohannes', 'Amhara', 'North Gondar', 12.95, 36.15, 'TOWN'),
    ('Wolkite', 'Welkite', 'Central Ethiopia', 'Gurage', 8.29, 37.78, 'CITY'),
    ('Butajira', 'Butajira', 'Central Ethiopia', 'East Gurage', 8.12, 38.37, 'CITY'),
    ('Worabe', 'Wirabe', 'Central Ethiopia', 'Silte', 7.84, 38.20, 'CITY'),
    ('Areka', 'Areka', 'South Ethiopia', 'Wolaita', 7.07, 37.71, 'TOWN'),
    ('Boditi', 'Boditi', 'South Ethiopia', 'Wolaita', 6.96, 37.87, 'TOWN'),
    ('Jinka', 'Jinka', 'South Ethiopia', 'South Omo', 5.78, 36.56, 'CITY'),
    ('Sawla', 'Sawula', 'South Ethiopia', 'Gofa', 6.31, 36.89, 'CITY'),
    ('Chencha', 'Chencha', 'South Ethiopia', 'Gamo', 6.25, 37.56, 'TOWN'),
    ('Kemba', 'Kemba', 'South Ethiopia', 'Gamo', 6.04, 36.96, 'TOWN'),
    ('Kibre Mengist', 'Kebri Mengist, Shakiso', 'Oromia', 'East Guji', 5.88, 38.98, 'TOWN'),
    ('Negele Borena', 'Negele Borana, Negelle Borena', 'Oromia', 'Borena', 5.33, 39.58, 'CITY'),
    ('Yabelo', 'Yabello', 'Oromia', 'Borena', 4.89, 38.09, 'TOWN'),
    ('Robe', 'Robe Bale', 'Oromia', 'Bale', 7.12, 40.00, 'CITY'),
    ('Goba', 'Goba', 'Oromia', 'Bale', 7.00, 39.98, 'CITY'),
    ('Ambo', 'Hagere Hiwot', 'Oromia', 'West Shewa', 8.98, 37.86, 'CITY'),
    ('Ziway', 'Zeway, Batu', 'Oromia', 'East Shewa', 7.93, 38.72, 'CITY'),
    ('Bishoftu', 'Debre Zeyit', 'Oromia', 'East Shewa', 8.75, 38.98, 'CITY'),
    ('Burayu', 'Burayu', 'Oromia', 'Finfinne Special Zone', 9.03, 38.66, 'CITY'),
    ('Sebeta', 'Sabeta', 'Oromia', 'Finfinne Special Zone', 8.92, 38.62, 'CITY'),
    ('Mojo', 'Mojo', 'Oromia', 'East Shewa', 8.59, 39.12, 'TOWN'),
    ('Asella', 'Assela', 'Oromia', 'Arsi', 7.95, 39.13, 'CITY'),
    ('Fiche', 'Fiche, Fiche', 'Oromia', 'North Shewa', 9.80, 38.73, 'TOWN'),
    ('Bedele', 'Bedelle', 'Oromia', 'Buno Bedele', 8.46, 36.35, 'TOWN'),
    ('Metu', 'Mettu', 'Oromia', 'Illubabor', 8.30, 35.58, 'CITY'),
    ('Chiro', 'Asebe Teferi', 'Oromia', 'West Hararghe', 9.08, 40.87, 'CITY'),
    ('Dembi Dollo', 'Dembidolo', 'Oromia', 'West Wollega', 8.53, 34.80, 'CITY'),
    ('Kombolcha', 'Combolcha', 'Amhara', 'South Wollo', 11.08, 39.74, 'CITY'),
    ('Dawuro', 'Dawuro Zone, Tercha', 'South West Ethiopia', 'Dawuro', 7.14, 37.16, 'ZONE'),
    ('Tercha', 'Tarcha, Dawuro capital', 'South West Ethiopia', 'Dawuro', 7.15, 37.16, 'CITY'),
    ('Agaro', 'Agaro', 'Oromia', 'Jimma', 7.85, 36.65, 'TOWN'),
    ('Bule Hora', 'Bulehora, Hagere Mariam', 'Oromia', 'West Guji', 5.62, 38.24, 'TOWN'),
    ('Dire Dawa', 'Dire Direwa', 'Dire Dawa', NULL, 9.59, 41.86, 'CITY'),
    ('Logiya', 'Logia', 'Afar', 'Zone 1', 11.72, 40.97, 'TOWN'),
    ('Duhun', 'Duhun', 'Somali', 'Korahe', 6.62, 44.43, 'TOWN'),
    ('Kebri Dahar', 'Kebri Dehar', 'Somali', 'Korahe', 6.74, 44.27, 'CITY'),
    ('Gode', 'Gode', 'Somali', 'Shabelle', 5.95, 43.56, 'CITY'),
    ('Degehabur', 'Dhagaxbuur', 'Somali', 'Jarar', 8.22, 43.57, 'CITY'),
    ('Wellega', 'Welega, Wollega', 'Oromia', 'West Wollega', 9.09, 36.54, 'ZONE')
) AS v(name, alternatives, region_name, zone_name, latitude, longitude, location_type)
WHERE NOT EXISTS (
  SELECT 1 FROM "locations" l
  WHERE l."organization_id" IS NULL
    AND l."country_code" = 'ET'
    AND lower(l."name") = lower(v.name)
);
