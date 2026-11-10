package idempotency

import (
	"context"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"errors"
	"strings"

	"github.com/jackc/pgx/v5"
)

var (
	ErrKeyInvalid = errors.New("idempotency key is invalid")
	ErrKeyReused  = errors.New("idempotency key was reused with a different request")
)

type Replay struct {
	Status int
	Body   json.RawMessage
}

func RequestHash(payload []byte) string {
	digest := sha256.Sum256(payload)
	return hex.EncodeToString(digest[:])
}

func Claim(ctx context.Context, tx pgx.Tx, actorUserID, scope, key, requestHash string) (*Replay, error) {
	key = strings.TrimSpace(key)
	if key == "" || len(key) > 128 {
		return nil, ErrKeyInvalid
	}

	var storedHash string
	var responseStatus *int
	var responseJSON []byte
	err := tx.QueryRow(ctx, `
		INSERT INTO idempotency_keys(actor_user_id, scope, idempotency_key, request_hash, expires_at)
		VALUES ($1::uuid, $2, $3, $4, now() + interval '24 hours')
		ON CONFLICT (actor_user_id, scope, idempotency_key) DO UPDATE SET
			request_hash = CASE WHEN idempotency_keys.expires_at <= now() THEN EXCLUDED.request_hash ELSE idempotency_keys.request_hash END,
			response_status = CASE WHEN idempotency_keys.expires_at <= now() THEN NULL ELSE idempotency_keys.response_status END,
			response_json = CASE WHEN idempotency_keys.expires_at <= now() THEN NULL ELSE idempotency_keys.response_json END,
			completed_at = CASE WHEN idempotency_keys.expires_at <= now() THEN NULL ELSE idempotency_keys.completed_at END,
			locked_at = CASE WHEN idempotency_keys.expires_at <= now() THEN now() ELSE idempotency_keys.locked_at END,
			expires_at = CASE WHEN idempotency_keys.expires_at <= now() THEN EXCLUDED.expires_at ELSE idempotency_keys.expires_at END
		RETURNING request_hash, response_status, response_json`, actorUserID, scope, key, requestHash,
	).Scan(&storedHash, &responseStatus, &responseJSON)
	if err != nil {
		return nil, err
	}
	if storedHash != requestHash {
		return nil, ErrKeyReused
	}
	if responseStatus != nil && len(responseJSON) > 0 {
		return &Replay{Status: *responseStatus, Body: responseJSON}, nil
	}
	return nil, nil
}

func Complete(ctx context.Context, tx pgx.Tx, actorUserID, scope, key string, status int, response any) error {
	encoded, err := json.Marshal(response)
	if err != nil {
		return err
	}
	command, err := tx.Exec(ctx, `
		UPDATE idempotency_keys
		SET response_status = $4, response_json = $5::jsonb, completed_at = now()
		WHERE actor_user_id = $1::uuid AND scope = $2 AND idempotency_key = $3`,
		actorUserID, scope, strings.TrimSpace(key), status, encoded)
	if err != nil {
		return err
	}
	if command.RowsAffected() != 1 {
		return pgx.ErrNoRows
	}
	return nil
}
