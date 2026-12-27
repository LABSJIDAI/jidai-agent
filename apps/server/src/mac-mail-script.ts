/**
 * Runs inside macOS (osascript -l JavaScript). It talks to Mail, so it sees every account Mail has and no password. Mail itself
 * picks what fits, and nothing else leaves it. It looks into the inboxes and the sent mail, never into the rest.
 *
 * What is needed of many letters is asked for at once: one question for each letter takes minutes in a full inbox.
 */
export const MAIL_SCRIPT = String.raw`
function run(argv) {
  const q = JSON.parse(argv[0])
  const Mail = Application("Mail")
  if (!Mail.running()) { Mail.launch(); delay(q.do === "find" || q.do === "read" ? 4 : 1) }
  const two = (n) => String(n).padStart(2, "0")
  const when = (d) => d ? d.getFullYear() + "-" + two(d.getMonth() + 1) + "-" + two(d.getDate()) + " " + two(d.getHours()) + ":" + two(d.getMinutes()) : ""
  const one = (s) => String(s == null ? "" : s).replace(/\s+/g, " ").trim()
  // A day as the person means it: from midnight here, not in Greenwich.
  const day = (s, more) => { const p = String(s).slice(0, 10).split("-").map(Number); return new Date(p[0], p[1] - 1, p[2] + (more || 0)) }
  const box = (name) => name === "sent" ? Mail.sentMailbox : Mail.inbox
  const to = (m) => { try { return m.toRecipients.address() } catch (e) { return [] } }
  const has = (text, words) => String(text).toLowerCase().includes(String(words).toLowerCase())

  if (q.do === "check") return JSON.stringify({ accounts: Mail.accounts.name().length })

  if (q.do === "find") {
    const sent = q.box === "sent"
    const stamp = sent ? "dateSent" : "dateReceived"
    const all = [{ [stamp]: { _greaterThanEquals: day(q.since) } }]
    if (q.until) all.push({ [stamp]: { _lessThan: day(q.until, 1) } })
    if (q.from) all.push({ sender: { _contains: q.from } })
    if (q.subject) all.push({ subject: { _contains: q.subject } })
    if (q.unread) all.push({ readStatus: false })
    const hits = box(q.box).messages.whose(all.length > 1 ? { _and: all } : all[0])
    // Something may come in between two questions, and then the lists wouldn't belong together any more.
    let stamps, ids, senders, subjects, reads
    for (let n = 0; n < 3; n++) {
      ids = hits.messageId(); stamps = hits[stamp](); senders = hits.sender(); subjects = hits.subject(); reads = hits.readStatus()
      const again = hits.messageId()
      if (again.length === ids.length && again.every((id, i) => id === ids[i]) && [stamps, senders, subjects, reads].every((l) => l.length === ids.length)) break
      if (n === 2) return JSON.stringify({ trouble: "Mail is taking in new letters just now. Try it again in a moment." })
    }
    const order = ids.map((_, i) => i).sort((a, b) => stamps[b] - stamps[a])
    const most = Math.min(q.limit || 20, 50), looks = q.words || q.to ? 150 : most
    const found = []
    let looked = 0
    for (const i of order) {
      if (found.length >= most || looked >= looks) break
      looked++
      const m = box(q.box).messages.whose({ messageId: ids[i] })
      const names = q.to || sent ? to(m[0]) : []
      if (q.to && !names.some((a) => has(a, q.to))) continue
      let text = ""
      try { text = String(m[0].content() || "") } catch (e) {}
      if (q.words && !has(subjects[i] + " " + text, q.words)) continue
      found.push({ id: ids[i], when: when(stamps[i]), from: one(senders[i]), to: names.length ? names : undefined, subject: one(subjects[i]), begins: one(text).slice(0, 220), unread: sent ? undefined : !reads[i] })
    }
    return JSON.stringify({ found, more: order.length - looked || undefined })
  }

  if (q.do === "read") {
    for (const name of ["inbox", "sent"]) {
      const hits = box(name).messages.whose({ messageId: q.id })
      if (!hits.length) continue
      const m = hits[0]
      const text = String(m.content() || "")
      let files = []
      try { files = m.mailAttachments.name() } catch (e) {}
      return JSON.stringify({ when: when(name === "sent" ? m.dateSent() : m.dateReceived()), from: one(m.sender()), to: to(m), subject: one(m.subject()), text: text.slice(0, 40000), cut: text.length > 40000 || undefined, attachments: files.length ? files : undefined })
    }
    return JSON.stringify({ trouble: "This mail is no longer in the inbox or among the sent ones." })
  }

  if (q.do === "draft" || q.do === "send") {
    const m = Mail.OutgoingMessage({ subject: q.subject, content: q.text, visible: q.do === "draft" })
    Mail.outgoingMessages.push(m)
    for (const address of q.to) m.toRecipients.push(Mail.Recipient({ address }))
    for (const address of q.cc || []) m.ccRecipients.push(Mail.CcRecipient({ address }))
    if (q.do === "draft") { Mail.activate(); return JSON.stringify({ open: true }) }
    const start = new Date(Date.now() - 60000)
    m.send()
    // Handed over isn't sent. It counts when it lies among the sent mail.
    for (let n = 0; n < 15; n++) {
      delay(2)
      const there = Mail.sentMailbox.messages.whose({ _and: [{ dateSent: { _greaterThan: start } }, { subject: { _equals: q.subject } }] })
      if (there.length) return JSON.stringify({ sent: when(there[0].dateSent()) })
    }
    return JSON.stringify({ unsure: true })
  }
  return JSON.stringify({ trouble: "Nobody knows how to " + q.do + "." })
}
`;
