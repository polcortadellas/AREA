// Package db embeds the SQL migrations, which the api applies when it starts.
// The queries are in sqlc.
package db

import (
	"embed"
	"errors"
	"io/fs"
	"log/slog"
	"strings"

	"github.com/golang-migrate/migrate/v4"
	_ "github.com/golang-migrate/migrate/v4/database/pgx/v5"
	"github.com/golang-migrate/migrate/v4/source/iofs"
)

//go:embed migrations/*.sql
var migrationsFS embed.FS

func newMigrator(databaseURL string) (*migrate.Migrate, error) {
	src, err := iofs.New(migrationsFS, "migrations")
	if err != nil {
		return nil, err
	}
	url := strings.Replace(databaseURL, "postgres://", "pgx5://", 1)
	return migrate.NewWithSourceInstance("iofs", src, url)
}

func Migrate(databaseURL string) error {
	m, err := newMigrator(databaseURL)
	if err != nil {
		return err
	}
	defer func() { _, _ = m.Close() }()
	err = m.Up()
	if errors.Is(err, fs.ErrNotExist) {
		// After a rollback the database is ahead of this release: a newer one migrated it.
		if version, dirty, verr := m.Version(); verr == nil && !dirty {
			slog.Warn("database schema is newer than this release", "version", version)
			return nil
		}
	}
	if err != nil && !errors.Is(err, migrate.ErrNoChange) {
		return err
	}
	return nil
}
