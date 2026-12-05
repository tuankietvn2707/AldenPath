import Foundation
import PDFKit

struct PageOut: Encodable {
  let page: Int
  let text: String
}

struct ExtractOut: Encodable {
  let pageCount: Int
  let nonEmptyPages: Int
  let pages: [PageOut]
}

let args = CommandLine.arguments
if args.count < 3 {
  fputs("Usage: pdfkit-helper <info|extract|split> <pdfPath> [args...]\n", stderr)
  exit(1)
}

let cmd = args[1]
let pdfPath = args[2]
let url = URL(fileURLWithPath: pdfPath)
guard let doc = PDFDocument(url: url) else {
  fputs("Cannot open PDF: \(pdfPath)\n", stderr)
  exit(2)
}

if cmd == "info" {
  let out = ["pageCount": doc.pageCount]
  let data = try JSONSerialization.data(withJSONObject: out)
  FileHandle.standardOutput.write(data)
} else if cmd == "extract" {
  var pages: [PageOut] = []
  var nonEmpty = 0
  for i in 0..<doc.pageCount {
    let raw = doc.page(at: i)?.string ?? ""
    let cleaned = raw.replacingOccurrences(of: "\r\n", with: "\n").trimmingCharacters(in: .whitespacesAndNewlines)
    if cleaned.count >= 15 { nonEmpty += 1 }
    pages.append(PageOut(page: i + 1, text: cleaned))
  }
  let res = ExtractOut(pageCount: doc.pageCount, nonEmptyPages: nonEmpty, pages: pages)
  let data = try JSONEncoder().encode(res)
  FileHandle.standardOutput.write(data)
} else if cmd == "split" {
  if args.count < 6 {
    fputs("Usage: pdfkit-helper split <pdfPath> <startPage1Based> <endPage1Based> <outPath>\n", stderr)
    exit(1)
  }
  let startP = max(1, Int(args[3]) ?? 1)
  let endP = min(doc.pageCount, Int(args[4]) ?? doc.pageCount)
  let outPath = args[5]
  if startP > endP {
    fputs("Invalid page range \(startP)..\(endP)\n", stderr)
    exit(3)
  }
  let sub = PDFDocument()
  for i in (startP - 1)...(endP - 1) {
    if let p = doc.page(at: i) {
      sub.insert(p, at: sub.pageCount)
    }
  }
  if !sub.write(to: URL(fileURLWithPath: outPath)) {
    fputs("Failed to write split PDF: \(outPath)\n", stderr)
    exit(4)
  }
  let attr = try FileManager.default.attributesOfItem(atPath: outPath)
  let size = (attr[.size] as? NSNumber)?.intValue ?? 0
  let out = ["ok": true, "startPage": startP, "endPage": endP, "size": size] as [String: Any]
  let data = try JSONSerialization.data(withJSONObject: out)
  FileHandle.standardOutput.write(data)
} else {
  fputs("Unknown command: \(cmd)\n", stderr)
  exit(1)
}
