import { describe, expect, test } from "bun:test";
import { foreignStorageExit, ManagedEngineExitError } from "../src/managed-engine.js";

const v2Owned = new ManagedEngineExitError(1, "Error: Unexpected error\nDatabase is not empty and has no session table", false);

describe("engine v1 on a database the engine already owns", () => {
  test("moves v1's database on the default path", () => {
    expect(foreignStorageExit(v2Owned, { HOME: "/home/a" })).toBe("database");
  });

  test("moves v1's database when JIDAI_CODE_DB is explicit (isolated test and preview profiles)", () => {
    // Jidai hands the same explicit path to its own v2 engine, so the collision happens there too.
    expect(foreignStorageExit(v2Owned, { JIDAI_CODE_DB: "/profile/engine1/data/engine.db" })).toBe("database");
  });

  test("leaves other exits alone", () => {
    expect(foreignStorageExit(new ManagedEngineExitError(1, "some other failure", false), {})).toBeNull();
    expect(foreignStorageExit(new ManagedEngineExitError(2, "Database is not empty and has no session table", false), {})).toBeNull();
    expect(foreignStorageExit(new Error("Database is not empty and has no session table"), {})).toBeNull();
  });
});
