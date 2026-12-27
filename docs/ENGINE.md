# The engine

The app doesn't think or act by itself. A program beside it does: it speaks with the model, reads and writes files, runs commands and keeps the
conversations. It is the engine of [jidai-code](https://github.com/LABSJIDAI/jidai-code), the same one in both, and is called `jidai-engine`.

## Getting one

Build it in jidai-code, which takes a few minutes:

```bash
git clone https://github.com/LABSJIDAI/jidai-code
cd jidai-code
app/engine-only.sh
```

Then say here where it stands, in the environment or in `app/local.env`, which git leaves alone:

```bash
JIDAI_ENGINE=/path/to/jidai-code/dist/jidai-engine
```

`pnpm build` puts it into the app and says which version it is. Another program than an engine of ours is refused, and so is one built
from another release than the one the app was tried with (`engineV2Version` in `constants.json`).

## For giving away

An engine built with `JIDAI_SIGNINS=all` contains sign-ins that its builder may use and may not pass on. Its version ends in `.own`. With
`JIDAI_RELEASE=1` such an engine is refused, so set that for every build that others will get.

## How the app uses it

The server starts it with folders of its own under `~/.local/share/jidai-agent/engine`, and gives your own folders back to the commands the
agent runs, so that they find your settings as they would in a terminal.

In jidai-code a project can bring settings, skills and plugins of its own. Here the engine is told to leave them alone
(`JIDAI_CODE_CONFIG_PROJECT_DISABLE`), and to take the folder somebody opened for the folder, also if it lies in a larger project (`JIDAI_FOLDER_ONLY`).
Your skills are in `~/.config/jidai-agent/skills`, and hold in every folder.

The app speaks with the engine through packages that the makers of its source publish (`@opencode-ai/sdk`, `@opencode/…`), so their names stand
where these are asked for. The few other names of theirs that the engine goes by are in one place, `packages/paths`.
