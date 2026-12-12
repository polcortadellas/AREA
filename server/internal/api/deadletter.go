package api

import (
	"errors"
	"log/slog"
	"net/http"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/polcortadellas/AREA/server/internal/auth"
)

const maxDeadRuns = 100

type deadRunOut struct {
	runOut
	WorkflowName string  `json:"workflow_name"`
	FailedNodeID *string `json:"failed_node_id"`
	FailedError  *string `json:"failed_error"`
	Attempts     int32   `json:"attempts"`
}

// ListDeadRuns is the dead-letter store: the caller's runs that used up their retries.
func ListDeadRuns(pool *pgxpool.Pool) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		userID, _ := auth.UserID(r.Context())
		rows, err := pool.Query(r.Context(), `
			SELECT r.id, r.workflow_id, r.status, r.trigger_payload, r.error, r.created_at, r.started_at, r.finished_at,
			       w.name, s.key, s.error, coalesce(s.attempt, 0)
			FROM runs r JOIN workflows w ON w.id = r.workflow_id
			LEFT JOIN LATERAL (
				SELECT n.key, rs.error, rs.attempt
				FROM run_steps rs JOIN nodes n ON n.id = rs.node_id
				WHERE rs.run_id = r.id AND rs.status = 'FAILED'
				ORDER BY rs.finished_at DESC NULLS LAST LIMIT 1
			) s ON true
			WHERE w.user_id = $1 AND r.status = 'DEAD'
			ORDER BY r.finished_at DESC NULLS LAST LIMIT $2`, userID, maxDeadRuns)
		if err != nil {
			internalError(w, "list dead runs", err)
			return
		}
		runs, err := pgx.CollectRows(rows, pgx.RowToStructByPos[deadRunOut])
		if err != nil {
			internalError(w, "list dead runs", err)
			return
		}
		writeJSON(w, http.StatusOK, orEmptyList(runs))
	}
}

var errNotReplayable = errors.New("run not replayable")

// ReplayRun puts a DEAD or FAILED run back to PENDING. Its SUCCEEDED steps are
// kept, so the engine reuses their outputs and resumes at the step that failed,
// with the workflow as it is now. Publishes after the commit, like TriggerWorkflow.
func ReplayRun(pool *pgxpool.Pool, queue RunQueue) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		id, ok := pathID(w, r, "runId")
		if !ok {
			return
		}
		userID, _ := auth.UserID(r.Context())
		err := pgx.BeginFunc(r.Context(), pool, func(tx pgx.Tx) error {
			var status string
			if err := tx.QueryRow(r.Context(), `
				SELECT r.status FROM runs r JOIN workflows w ON w.id = r.workflow_id
				WHERE r.id = $1 AND w.user_id = $2 FOR UPDATE OF r`, id, userID,
			).Scan(&status); err != nil {
				return err
			}
			if status != "DEAD" && status != "FAILED" {
				return errNotReplayable
			}
			// The failed step and the ones never reached start again with fresh attempts.
			if _, err := tx.Exec(r.Context(),
				`DELETE FROM run_steps WHERE run_id = $1 AND status <> 'SUCCEEDED'`, id); err != nil {
				return err
			}
			_, err := tx.Exec(r.Context(), `
				UPDATE runs SET status = 'PENDING', error = NULL, finished_at = NULL, retry_at = NULL
				WHERE id = $1`, id)
			return err
		})
		switch {
		case errors.Is(err, pgx.ErrNoRows):
			notFound(w)
			return
		case errors.Is(err, errNotReplayable):
			writeJSON(w, http.StatusConflict, map[string]string{"error": "run_not_replayable"})
			return
		case err != nil:
			internalError(w, "replay run", err)
			return
		}

		if err := queue.Enqueue(r.Context(), id); err != nil {
			slog.Warn("replay: enqueue failed, the recovery sweep will retry", "run", id, "err", err)
		}
		writeJSON(w, http.StatusAccepted, map[string]string{"id": id.String()})
	}
}
