import Foundation

/// Append-only JSONL log of completed donations (same line format as the Android app), used for the
/// settings page totals and the CSV export the treasurer reconciles against the SumUp dashboard.
/// No donor data is stored — only amount, category, time, transaction code and the test flag.
final class DonationLog {
    struct Entry: Codable, Equatable {
        var ts: Int            // ms since epoch
        var amountCents: Int
        var category: String
        var txCode: String
        var test: Bool
        var foreignId: String?
    }

    let fileURL: URL
    private let queue = DispatchQueue(label: "kiosk.donationlog")

    init(fileURL: URL) { self.fileURL = fileURL }

    static func inDocuments() -> DonationLog {
        let docs = FileManager.default.urls(for: .documentDirectory, in: .userDomainMask)[0]
        return DonationLog(fileURL: docs.appendingPathComponent("donations.jsonl"))
    }

    func append(_ entry: Entry) {
        queue.sync {
            guard let data = try? JSONEncoder().encode(entry) else { return }
            var line = data
            line.append(0x0A)
            if let handle = try? FileHandle(forWritingTo: fileURL) {
                defer { try? handle.close() }
                _ = try? handle.seekToEnd()
                try? handle.write(contentsOf: line)
            } else {
                try? line.write(to: fileURL)
            }
        }
    }

    func entries() -> [Entry] {
        queue.sync {
            guard let data = try? Data(contentsOf: fileURL), let text = String(data: data, encoding: .utf8) else { return [] }
            let decoder = JSONDecoder()
            return text.split(separator: "\n").compactMap { line in
                try? decoder.decode(Entry.self, from: Data(line.utf8))
            }
        }
    }

    /// Newest first, as JSON text for the settings page.
    func recentJSON(limit: Int) -> String {
        let recent = Array(entries().suffix(max(1, min(limit, 50000))).reversed())
        let data = (try? JSONEncoder().encode(recent)) ?? Data("[]".utf8)
        return String(data: data, encoding: .utf8) ?? "[]"
    }

    struct Totals: Equatable { var todayCents = 0; var allCents = 0; var count = 0 }

    func totals(now: Date = Date(), calendar: Calendar = .current) -> Totals {
        let dayStart = Int(calendar.startOfDay(for: now).timeIntervalSince1970 * 1000)
        var t = Totals()
        for e in entries() where !e.test {
            t.allCents += e.amountCents; t.count += 1
            if e.ts >= dayStart { t.todayCents += e.amountCents }
        }
        return t
    }

    func totalsJSON() -> String {
        let t = totals()
        return "{\"todayCents\":\(t.todayCents),\"allCents\":\(t.allCents),\"count\":\(t.count)}"
    }

    /// Semicolon-separated CSV (German Excel default), amounts with comma decimals.
    func csv(timeZone: TimeZone = .current) -> String {
        let fmt = DateFormatter()
        fmt.dateFormat = "yyyy-MM-dd HH:mm"
        fmt.timeZone = timeZone
        var out = "datum;betrag_eur;kategorie;tx_code;foreign_id;test\n"
        for e in entries() {
            let date = fmt.string(from: Date(timeIntervalSince1970: TimeInterval(e.ts) / 1000))
            let amount = String(format: "%d,%02d", e.amountCents / 100, e.amountCents % 100)
            out += "\(date);\(amount);\(csvEscape(e.category));\(csvEscape(e.txCode));\(csvEscape(e.foreignId ?? ""));\(e.test ? "ja" : "nein")\n"
        }
        return out
    }

    private func csvEscape(_ s: String) -> String {
        s.contains(";") || s.contains("\"") || s.contains("\n") ? "\"" + s.replacingOccurrences(of: "\"", with: "\"\"") + "\"" : s
    }
}
