-- Detailed Ethiopia-only route catalogue: regional states, state capitals,
-- and commonly used zonal/city locations.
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
    ('Afar Region', 'Afar', 'Afar', NULL, 11.50, 40.50, 'REGION'),
    ('Amhara Region', 'Amhara', 'Amhara', NULL, 11.50, 37.50, 'REGION'),
    ('Benishangul-Gumuz Region', 'Benshangul Gumuz, Benishangul Gumuz', 'Benishangul-Gumuz', NULL, 10.00, 35.00, 'REGION'),
    ('Central Ethiopia Region', 'Central Ethiopia Regional State', 'Central Ethiopia', NULL, 7.30, 37.90, 'REGION'),
    ('Gambela Region', 'Gambella', 'Gambela', NULL, 8.25, 34.58, 'REGION'),
    ('Harari Region', 'Harari Regional State', 'Harari', NULL, 9.31, 42.12, 'REGION'),
    ('Oromia Region', 'Oromiya', 'Oromia', NULL, 8.00, 39.00, 'REGION'),
    ('Sidama Region', 'Sidama Regional State', 'Sidama', NULL, 6.50, 38.50, 'REGION'),
    ('Somali Region', 'Somali Regional State, Soomali', 'Somali', NULL, 7.00, 42.00, 'REGION'),
    ('South Ethiopia Region', 'South Ethiopia Regional State', 'South Ethiopia', NULL, 6.10, 37.80, 'REGION'),
    ('South West Ethiopia Region', 'South West Ethiopia Peoples Region', 'South West Ethiopia', NULL, 7.10, 36.10, 'REGION'),
    ('Tigray Region', 'Tigray Regional State', 'Tigray', NULL, 13.50, 39.00, 'REGION'),
    ('Semera', 'Capital city of Afar', 'Afar', NULL, 11.79, 41.00, 'CITY'),
    ('Bahir Dar', 'Capital city of Amhara, Bahirdar', 'Amhara', NULL, 11.59, 37.39, 'CITY'),
    ('Assosa', 'Asosa, Assossa, Capital city of Benishangul-Gumuz', 'Benishangul-Gumuz', NULL, 10.07, 34.54, 'CITY'),
    ('Durame', 'Durrame, Capital city of Central Ethiopia Region', 'Central Ethiopia', 'Kembata Tembaro', 7.24, 37.89, 'CITY'),
    ('Gambela', 'Capital city of Gambela', 'Gambela', NULL, 8.25, 34.58, 'CITY'),
    ('Harar', 'Capital city of Harari', 'Harari', NULL, 9.31, 42.12, 'CITY'),
    ('Addis Ababa', 'Finfinnee, Finfinne, Capital of Ethiopia', 'Oromia', NULL, 9.03, 38.74, 'CITY'),
    ('Hawassa', 'Awasa, Capital city of Sidama', 'Sidama', NULL, 7.06, 38.48, 'CITY'),
    ('Jijiga', 'Jigjiga, Capital city of Somali', 'Somali', 'Fafan', 9.35, 42.78, 'CITY'),
    ('Sodo', 'Soddo, Wolaita Sodo, Wolayita Sodo, Capital city of South Ethiopia', 'South Ethiopia', 'Wolaita', 6.91, 37.76, 'CITY'),
    ('Bonga', 'Capital city of South West Ethiopia', 'South West Ethiopia', NULL, 7.27, 36.23, 'CITY'),
    ('Mekelle', 'Mekele, Capital city of Tigray', 'Tigray', 'South Tigray', 13.50, 39.47, 'CITY'),
    ('Wolaita', 'Wolayita, Wlayita, Wolaita Zone', 'South Ethiopia', 'Wolaita', 6.91, 37.76, 'ZONE')
) AS v(name, alternatives, region_name, zone_name, latitude, longitude, location_type)
WHERE NOT EXISTS (
  SELECT 1 FROM "locations" l
  WHERE l."organization_id" IS NULL
    AND l."country_code" = 'ET'
    AND lower(l."name") = lower(v.name)
);
