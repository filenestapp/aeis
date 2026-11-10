package httpapi

import (
	"net/http"
	"strings"
)

func (a *API) listNearbySchools(w http.ResponseWriter, r *http.Request) {
	latitude, longitude, ok := mapCoordinates(w, r)
	if !ok {
		return
	}
	radius := boundedInt(r.URL.Query().Get("radius_in_meters"), 2000, 100, 50000)
	level := strings.TrimSpace(r.URL.Query().Get("level"))

	rows, err := a.db.Query(r.Context(), `
		WITH distances AS (
			SELECT i.id, i.slug, i.canonical_name, i.level, i.moe_school_code,
			       p.planning_area, p.zone, p.ownership_type, p.gender, p.address,
			       p.postal_code, p.website, p.latitude, p.longitude,
			       latest.score_high, latest.academic_year,
			       6371000.0 * 2.0 * asin(sqrt(
				       power(sin(radians(p.latitude::double precision - $1) / 2.0), 2.0) +
				       cos(radians($1)) * cos(radians(p.latitude::double precision)) *
				       power(sin(radians(p.longitude::double precision - $2) / 2.0), 2.0)
			       )) AS distance_meters
			FROM institutions i
			JOIN institution_profiles p ON p.institution_id = i.id
			LEFT JOIN LATERAL (
				SELECT score_high, academic_year
				FROM admission_cutoffs c
				WHERE (c.institution_id = i.id OR c.institution_id = COALESCE((p.extra_json->>'profileAliasOf')::bigint, 0))
				  AND c.score_high IS NOT NULL
				ORDER BY academic_year DESC, c.id DESC LIMIT 1
			) latest ON true
			WHERE p.latitude IS NOT NULL
			  AND p.longitude IS NOT NULL
			  AND ($3 = '' OR i.level = $3)
		)
		SELECT id, slug, canonical_name, level, moe_school_code,
		       planning_area, zone, ownership_type, gender, address,
		       postal_code, website, latitude, longitude,
		       score_high, academic_year, distance_meters
		FROM distances
		WHERE distance_meters <= $4
		ORDER BY distance_meters, canonical_name
		LIMIT 200`, latitude, longitude, level, float64(radius))
	if err != nil {
		writeError(w, http.StatusInternalServerError, "query nearby schools")
		return
	}
	defer rows.Close()

	schools := make([]School, 0, 32)
	for rows.Next() {
		var school School
		if err := rows.Scan(&school.ID, &school.Slug, &school.Name, &school.Level, &school.MOECode,
			&school.PlanningArea, &school.Zone, &school.OwnershipType, &school.Gender,
			&school.Address, &school.PostalCode, &school.Website, &school.Latitude, &school.Longitude,
			&school.LatestCutoff, &school.LatestCutoffYear, &school.DistanceMeters); err != nil {
			writeError(w, http.StatusInternalServerError, "scan nearby schools")
			return
		}
		schools = append(schools, school)
	}
	if err := rows.Err(); err != nil {
		writeError(w, http.StatusInternalServerError, "read nearby schools")
		return
	}

	writeJSON(w, http.StatusOK, map[string]any{
		"data": schools,
		"meta": map[string]any{
			"latitude":     latitude,
			"longitude":    longitude,
			"radiusMeters": radius,
			"count":        len(schools),
		},
	})
}
