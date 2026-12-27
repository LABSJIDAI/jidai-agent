import { readEngineConfigProblem, describeEngineConfigProblem } from "@jidai/types/engine-config-error";
import { ApiError } from "./errors.js";

export function engineConfigApiError(body: unknown, path: string): ApiError | null {
  const problem = readEngineConfigProblem(body);
  if (!problem) return null;
  return new ApiError(400, "engine_config_invalid", describeEngineConfigProblem(problem), {
    path,
    configPath: problem.path,
    problems: problem.problems,
  });
}
