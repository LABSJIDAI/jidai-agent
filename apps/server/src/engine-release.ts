import constants from "../../../constants.json" with { type: "json" };

/** The release our engine is built from. What it adds after a plus sign is ours and changes with every build. */
export const ENGINE_RELEASE = constants.engineV2Version;

/** Some parts lean on what is inside the engine, so they only work with the release they were tried with. */
export function isTriedEngine(version: string | undefined): boolean {
  return version?.trim().replace(/^v/, "").split("+")[0] === ENGINE_RELEASE;
}
