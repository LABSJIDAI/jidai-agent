// The engine is started with folders of its own. What it starts in turn, such as a command, gets the person's back, or a
// program that keeps its settings under XDG_CONFIG_HOME would look for them in the wrong place.
export default {
  id: "jidai-environment",
  setup() {
    const before: unknown = JSON.parse(process.env.JIDAI_RESTORE_ENV || "{}");
    for (const [name, value] of Object.entries(before && typeof before === "object" ? before : {})) {
      if (typeof value === "string") process.env[name] = value;
      else delete process.env[name];
    }
    delete process.env.JIDAI_RESTORE_ENV;
  },
};
