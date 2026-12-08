import * as Effect from "effect/Effect";
import * as SqlClient from "effect/sql/SqlClient";

// Null means the project has no coordinator thread and no goal.
export default Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient;
  yield* sql`ALTER TABLE projection_projects ADD COLUMN coordinator_thread_id TEXT`;
  yield* sql`ALTER TABLE projection_projects ADD COLUMN goal TEXT`;
});
