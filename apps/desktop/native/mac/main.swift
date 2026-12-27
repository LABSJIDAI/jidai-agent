// The person's calendar, for the server and the engine: jidai-mac calendar '{"do":"find",…}'. One question, one answer, no window.
// macOS counts this program as part of the app it lies in, so the leave it asks for is the app's.
import EventKit
import Foundation

struct Trouble: Error { let why: String; init(_ why: String) { self.why = why } }

private func times(_ format: String) -> DateFormatter {
  let f = DateFormatter()
  f.calendar = Calendar(identifier: .gregorian)
  f.locale = Locale(identifier: "en_US_POSIX")
  f.dateFormat = format
  f.isLenient = false
  return f
}
private let minute = times("yyyy-MM-dd HH:mm"), day = times("yyyy-MM-dd")

/// "2026-12-25 14:00", or a whole day.
private func moment(_ v: Any?) throws -> (at: Date, whole: Bool)? {
  guard let s = (v as? String)?.replacingOccurrences(of: "T", with: " "), !s.isEmpty else { return nil }
  if s.count > 10, let d = minute.date(from: String(s.prefix(16))) { return (d, false) }
  if let d = day.date(from: s) { return (d, true) }
  throw Trouble("\(s) is no day or time I understand. It has to look like 2026-12-25 14:00.")
}

private let closed = "macOS doesn't allow it. It can be switched on under System Settings › Privacy & Security › Calendars › jidai-agent, with full access."

private func allowed(_ store: EKEventStore, asking: Bool) throws {
  switch EKEventStore.authorizationStatus(for: .event) {
  case .fullAccess: return
  case .notDetermined where asking:
    let wait = DispatchSemaphore(value: 0)
    var yes = false
    store.requestFullAccessToEvents { ok, _ in yes = ok; wait.signal() }
    wait.wait()
    if !yes { throw Trouble(closed) }
  case .notDetermined: throw Trouble("Calendar has not been switched on under Abilities yet.")
  default: throw Trouble(closed)
  }
}

private func holds(_ words: Any?, _ all: String?...) -> Bool {
  guard let w = words as? String, !w.isEmpty else { return true }
  return all.contains { $0?.localizedCaseInsensitiveContains(w) == true }
}

private func calendar(_ q: [String: Any]) throws -> [String: Any] {
  let store = EKEventStore()
  try allowed(store, asking: q["do"] as? String == "check")
  switch q["do"] as? String {
  case "check":
    return ["calendars": store.calendars(for: .event).count]
  case "find":
    guard let from = try moment(q["from"]), let until = try moment(q["until"]) else { throw Trouble("Say from which day until which.") }
    let end = Calendar.current.date(byAdding: .day, value: 1, to: Calendar.current.startOfDay(for: until.at))!
    guard end > from.at else { throw Trouble("The last day lies before the first.") }
    // The calendar itself looks at no more than four years at once and would leave out the rest without a word.
    guard end.timeIntervalSince(from.at) < 4 * 365 * 86400 else { throw Trouble("That is more than four years. Ask for a shorter time.") }
    let most = q["limit"] as? Int ?? 100
    let all = store.events(matching: store.predicateForEvents(withStart: from.at, end: end, calendars: nil))
      .filter { holds(q["words"], $0.title, $0.location, $0.notes) }.sorted { $0.startDate < $1.startDate }
    let events = all.prefix(most).map { e -> [String: Any] in
      let f = e.isAllDay ? day : minute
      var r: [String: Any] = ["title": e.title ?? "", "start": f.string(from: e.startDate), "end": f.string(from: e.endDate), "calendar": e.calendar?.title ?? ""]
      if let place = e.location, !place.isEmpty { r["place"] = place }
      if let notes = e.notes?.trimmingCharacters(in: .whitespacesAndNewlines), !notes.isEmpty { r["notes"] = String(notes.prefix(600)) }
      if e.status == .canceled { r["cancelled"] = true }
      return r
    }
    return all.count > most ? ["events": Array(events), "more": all.count - most] : ["events": Array(events)]
  case "add":
    guard let title = q["title"] as? String, !title.isEmpty else { throw Trouble("Say what it is called.") }
    guard let start = try moment(q["start"]) else { throw Trouble("Say when it begins.") }
    guard let into = store.defaultCalendarForNewEvents else { throw Trouble("There is no calendar to put it into.") }
    let e = EKEvent(eventStore: store)
    e.title = title
    e.isAllDay = start.whole
    e.startDate = start.at
    e.endDate = try moment(q["end"])?.at ?? (start.whole ? start.at : start.at.addingTimeInterval(3600))
    guard e.endDate >= e.startDate else { throw Trouble("It would end before it begins.") }
    e.location = q["place"] as? String
    e.notes = q["notes"] as? String
    e.calendar = into
    try store.save(e, span: .thisEvent)
    // It counts when the calendar gives it back.
    guard let id = e.eventIdentifier, store.event(withIdentifier: id) != nil else { throw Trouble("The calendar took it, but it isn't there.") }
    return ["added": into.title]
  default: throw Trouble("Nobody knows what that is.")
  }
}

private func json(_ o: [String: Any]) -> String {
  guard let d = try? JSONSerialization.data(withJSONObject: o, options: [.sortedKeys]) else { return "{\"trouble\":\"The answer can't be written down.\"}" }
  return String(decoding: d, as: UTF8.self)
}

let words = CommandLine.arguments
guard words.count == 3, words[1] == "calendar", let q = (try? JSONSerialization.jsonObject(with: Data(words[2].utf8))) as? [String: Any] else {
  print(json(["trouble": "Ask like this: jidai-mac calendar '{\"do\":\"check\"}'"]))
  exit(0)
}
do { print(json(try calendar(q))) } catch let t as Trouble { print(json(["trouble": t.why])) } catch { print(json(["trouble": error.localizedDescription])) }
