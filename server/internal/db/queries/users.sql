-- name: CreateUser :one
INSERT INTO users (email, password_hash)
VALUES ($1, $2)
RETURNING *;

-- name: GetUserByEmail :one
SELECT * FROM users WHERE email = $1;

-- name: GetUserByID :one
SELECT * FROM users WHERE id = $1;

-- name: SetPasswordHash :exec
UPDATE users SET password_hash = $2 WHERE id = $1;

-- name: MarkEmailVerified :exec
UPDATE users SET email_verified_at = now() WHERE id = $1 AND email_verified_at IS NULL;

-- name: GetUserByGoogleSub :one
SELECT * FROM users WHERE google_sub = sqlc.arg(google_sub)::text;

-- name: CreateGoogleUser :one
INSERT INTO users (email, google_sub, email_verified_at)
VALUES (sqlc.arg(email), sqlc.arg(google_sub)::text, now())
RETURNING *;

-- name: LinkGoogleAccount :exec
-- Google has confirmed the address. A password set while it was unconfirmed
-- may belong to someone else, so it is dropped.
UPDATE users
SET google_sub        = sqlc.arg(google_sub)::text,
    password_hash     = CASE WHEN email_verified_at IS NULL THEN NULL ELSE password_hash END,
    email_verified_at = COALESCE(email_verified_at, now())
WHERE id = sqlc.arg(id);
