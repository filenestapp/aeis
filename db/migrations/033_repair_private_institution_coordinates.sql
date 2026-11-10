-- Repair the historical GeoJSON coordinate-order bug in the private education
-- institution collector. GeoJSON stores [longitude, latitude], while the
-- database columns are named latitude and longitude.
UPDATE institution_profiles
SET latitude = longitude,
    longitude = latitude
WHERE extra_json->>'providerType' = 'private_education_institution'
  AND latitude BETWEEN 100 AND 110
  AND longitude BETWEEN 0 AND 10;

INSERT INTO schema_migrations(version) VALUES ('033_repair_private_institution_coordinates')
ON CONFLICT DO NOTHING;
