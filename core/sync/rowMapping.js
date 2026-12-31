// Converts between the app's session objects and rows in the Postgres "sessions" table.
// Pure functions, so they can be tested without a database.

/** Rounds values to whole numbers, keeping missing ones as null. */
const toIntArray = (values) => values.map((v) => (v == null ? null : Math.round(v)));

/** App session to a database row for this user. */
export function sessionToRow(session, userId) {
  return {
    user_id: userId,
    client_id: session.id,
    recorded_at: session.date,
    exercise: session.exercise,
    mode: session.mode,
    reps: session.reps,
    duration_sec: Math.round(session.durationSec ?? 0),
    active_range: toIntArray(session.activeRange),
    assist_pct: toIntArray(session.assistPct),
    independence: session.independence == null ? null : Math.round(session.independence),
    stopped_early: !!session.stoppedEarly,
    hand_opening: session.handOpening ? toIntArray(session.handOpening) : null,
  };
}

/** Database row back to an app session (marked as synced). */
export function rowToSession(row) {
  return {
    id: row.client_id,
    date: new Date(row.recorded_at).toISOString(),
    exercise: row.exercise,
    mode: row.mode,
    reps: row.reps,
    durationSec: row.duration_sec,
    activeRange: row.active_range,
    assistPct: row.assist_pct,
    independence: row.independence,
    stoppedEarly: row.stopped_early,
    handOpening: row.hand_opening ?? null,
    example: false,
    synced: true,
  };
}

/** Profile to a database row for this user. */
export function profileToRow(profile, userId) {
  const row = { user_id: userId, display_name: profile.name, hand: profile.hand, goal: profile.goal, updated_at: new Date().toISOString() };
  if (profile.answers) row.hand_answers = profile.answers;   // only sent once answered (needs supabase/upgrade-2027-01.sql)
  return row;
}

/** Database row back to a profile. Answers are left out if the database has no hand_answers column yet. */
export function rowToProfile(row) {
  const profile = { name: row.display_name ?? '', hand: row.hand, goal: row.goal };
  if ('hand_answers' in row) profile.answers = row.hand_answers;
  return profile;
}
