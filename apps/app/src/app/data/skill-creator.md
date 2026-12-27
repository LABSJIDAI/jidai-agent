---
name: skill-creator
description: Create or update a skill. Triggers on "make a skill", "remember how to do this", "turn this into a skill".
---

# Skill Creator

A skill is a set of instructions for one kind of task, written down once and used again.

## Where it lives

One folder per skill, `~/.config/jidai-agent/skills/<skill-name>/`, with a `SKILL.md` in it. It is then there in every folder the person works in. Skills inside the folder in work are not loaded.

1. Look into `~/.config/jidai-agent/skills/` for one that already does this. If there is one, change it rather than writing a second.
2. Write or update exactly one `SKILL.md`. The person sees it and says yes before it is saved.
3. Read it again and check that it says what was wanted.

## What makes a good one

- It says when to use it and what comes out.
- It names what it needs: programs, accounts, permissions.
- It can be followed on another computer.
- No passwords, keys or private details in it.
- What can't be undone is asked about first.

## Structure

```
~/.config/jidai-agent/skills/
  my-skill/
    SKILL.md
    templates/   if it needs any
    scripts/     if it needs any
```

The name has small letters, digits and hyphens only, and is the same as the folder's.

## The description decides when it is used

Say what it does, and give two or three phrases somebody would really say.

Too vague: "Use when working with content"

Better: "Use when the person says 'content pipeline', 'add to the content database' or 'schedule a post'"

## Template

```yaml
---
name: my-skill
description: |
  [What it does, in one sentence]

  Triggers when the person says:
  - "[phrase 1]"
  - "[phrase 2]"
---
```

Below it: what it is for, the steps in order, and at least two real examples.
