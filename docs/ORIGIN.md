# Where jidai-agent comes from

## OpenWork

The app, its page and its server are those of [OpenWork](https://github.com/different-ai/openwork) 0.18.83 (commit `1ad0862`), by Different AI.
They were taken over without the folder `ee/`: that one is under another licence, and nothing of it is or may come in here. Their licence stands whole in [LICENSES/OpenWork.txt](../LICENSES/OpenWork.txt), and their notice in
[LICENSE](../LICENSE).

What we changed, in this order:

1. **Without their cloud.** Sign-in, organisations, shared libraries, models paid through them, and what only works with these: the
   connections to Google, Slack and Microsoft, dashboards, automations with a list, agents that several people share, and work handed to
   other computers. The code for these is out of the page.
2. **Without reports.** No usage figures, no crash reports, no survey.
3. **Our name** in place of theirs, everywhere.
4. **Our look.** Not only colours: the window is another one. No list at the side but one that opens from the footprint, no frames around the
   conversation, a day instead of a list (what was above, what comes below, and now as a band across the window), settings and abilities on pages of our own, signs on seven by seven dots, and the
   gecko. It lies in `apps/app/src/brand/`, and its drawings and letters in `brand/`.
5. **Our words.** A conversation, a folder, an ability. One language, whole, instead of ten in part.
6. **It asks.** What reaches beyond the folder is asked about (`apps/server/src/jidai-asks.ts`), and the question shows the whole command,
   letter or job. After mail or the calendar was read, everything is asked about that could carry some of it along. What a folder brings
   along in settings, plugins and tool servers is left alone, and no link from outside opens anything in the app.
7. **Mail, calendar and what it knows about you**, all on this computer (`apps/server/src/personal.ts`, the plugin `jidai-personal-v2.ts`, and
   `apps/desktop/native/mac/`).
8. **Nothing fetched on the side.** The pictures beside links, services and models came from Google and others, which so learned of every
   address in every answer. They lie in the app now, or there is none.
9. **Our engine** instead of the one they download, in folders of our own. The app starts no other, looks for no other on the computer, and
   takes nothing over from one. Their command for running the server by itself, which would have fetched an engine, is gone as well.

## Reading the source

The app was written around their cloud. In its page little more than the names of some errors is left of it. The server inside the app, its
engine plugins and the desktop part still know words such as `den` and types for organisations: there the cloud's rules and tools run
through code that also serves what is on this computer, such as the sandbox, the tool servers and the approvals. Nobody can sign in, so no
organisation is ever set, and these branches do not run. What had an address of theirs now has a name under `.invalid`, which by agreement
leads nowhere (RFC 2606), and the app asks nobody for such a name.

The calls that counted use are still in the page; they all go through one place, and that one answers no (`isAnalyticsEnabled`). The part
that would update the app is switched off in the same way: you update it by building it again.

`brand/identity.py` finds what is left of an old name, in the source or in a built app.

## The engine

See [ENGINE.md](ENGINE.md). It is that of jidai-code, built from [OpenCode](https://github.com/anomalyco/opencode) 2.6.7 (MIT, by Anomaly).

The marks of the model providers in `apps/app/public/providers/` are from there too. These, and those of the services in
`apps/app/public/ext-*.svg`, belong to the companies they stand for and are shown to name them.

## Letters

[Hanken Grotesk](https://github.com/marcologous/hanken-grotesk) and [DM Mono](https://github.com/googlefonts/dm-mono), both under the SIL Open
Font License. Their licences lie beside them in `brand/fonts/`.
