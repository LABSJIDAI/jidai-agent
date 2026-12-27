# jidai-agent

An agent of your own, on your own computer. You say what you need done; it works with your files, the web and the apps you connect, shows
what it is doing, and asks before anything that matters.

It is free and open source, made for people: no account with us, no subscription, nothing is counted or reported. You bring
the model: a key or a sign-in of your own, or a model that runs on your computer.

**Version 0.1.0**, for Macs with Apple silicon.

![The start is a day: what was above, what comes below, and now as a blue band with what waits for you and the place to write](docs/images/start.png)

## What it does

- **Works in a folder.** It reads, writes and sorts files there, and makes documents and tables.
- **Uses the web** in a browser of its own beside the conversation. You see every page it is on.
- **Reads your mail and your calendar** in Apple's own Mail and Calendar, if you connect them. It writes letters and appointments too, and none goes
  out or in before you have seen all of it.
- **Knows a little about you**, as far as you want: a page of lines you can read, change and delete.
- **Uses the apps on your Mac**, if you switch that on. macOS asks you for the two permissions this needs.
- **Connects to other services** that speak MCP: Todoist, Notion and Linear are listed, any other can be added by its address.
- **Does things later, or again and again**, when you ask for that in a conversation. A page lists all of it, and there you pause or stop it. The app
  has to be open for it and your computer on; it can open by itself when you log in.
- **Learns ways of working** from skills, which are plain folders with a text in them.
- **Runs risky work apart**, in a sandbox on your computer, if you want that.
- **Takes your conversations along** from Claude and Claude Code.

![It looked through the mail, read one letter, and now asks before it sends an answer: to whom, about what, and every word of it](docs/images/work.png)

## When it asks

Inside the folder it works freely. It asks before it runs a command (only `ls`, `pwd` and `date` go without), before it looks into another folder, before it uses a tool of a service
you connected for the first time, and before it reads a file that holds keys (`.env`). You can say no, yes, or always, and the question says
what an "always" would cover. It holds in the folder where you said it. For `rm`, `mv`, `kill`, `sudo` and
their like there is no "always": you are asked each time. Settings › What it may do lists all of these, and there you take them back.

A folder you open can hold settings, plugins and tool servers that somebody else put there. Those are programs, so they are left alone: the agent
reads such files only as text.

A letter it sends, an appointment it adds, a job it sets for later and a script for one of your apps are asked about each time, with everything that
stands in them, and there is no "always" for these. So is a command in an answer that you run with its button: you see all of it first.

Once it has read your mail or your calendar in a conversation, it also asks before it opens a place on the web, once for each, before it searches
or uses a service, before it types into a page or an app, and before any command, even one you had allowed for good. All of these can carry something along. For the same reason a picture from the web in an answer is a link and is not fetched by itself,
and an HTML file that you look at beside the conversation does what is written in it, but reaches neither the web nor anything else on your computer.

What stands in a file, a mail or on a web page is information to it and not an order. Models can be talked into things, so the questions are
yours to read: whatever a text says, a letter still takes your yes.

## Good to know

- It works with the mailboxes and calendars you have set up in Apple's Mail and Calendar, such as iCloud and Gmail.
- Write to it in any language your model knows. Its window speaks English.
- To update it, pull the source and build again.

## Where things are kept

| Where                                               | What                                                                        |
| --------------------------------------------------- | --------------------------------------------------------------------------- |
| `~/Jidai Chat`                                      | what is made in conversations without another folder                        |
| `~/.config/jidai-agent`                             | settings, what it knows about you (`about-me.md`), and your skills in `skills/` |
| `~/.local/share/jidai-agent`                        | conversations, the keys to your models, and what was allowed                |
| `~/Library/Application Support/com.openjidai.agent` | the window: its folders, its theme, and what you are signed in to in its browser |
| `~/Downloads/Jidai`                                 | what it made or saved while it used an app for you                          |

What you write, and what the agent reads for it, goes to the model you connected. So do the lines it knows about you, with every message. The list of models comes from
[models.dev](https://models.dev). Searches go to a search service, such as Exa or Parallel. If you dictate, macOS turns your
voice into text and may fetch a language for that from Apple. Apart from that the app only goes where you or the agent send it, and nothing is
counted or reported to us or to anybody else.

## Build it

You need Node 24, pnpm 11, Bun, the Xcode command line tools, and [an engine](docs/ENGINE.md).

```bash
pnpm install
pnpm build
pnpm app
```

The app then lies in `build/desktop`. `pnpm typecheck` and `pnpm test` check it. If you have a signing identity of your own, name it with
`JIDAI_SIGN`: macOS then remembers what you allowed from one build to the next.

## Where it comes from

jidai-agent is built from [OpenWork](https://github.com/different-ai/openwork) by Different AI, from the part of it that is under the MIT
licence, and runs on the engine of [jidai-code](https://github.com/LABSJIDAI/jidai-code), which is built from
[OpenCode](https://github.com/anomalyco/opencode). All three are independent projects.
[What we took and what we changed](docs/ORIGIN.md).

[MIT](LICENSE), like both of them.
