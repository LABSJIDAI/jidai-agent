// Draws the icon: the footprint of the house gecko on the blue of now, in dots. swift app/icon.swift MARK.json OUT.iconset
import AppKit
let marks = try! JSONSerialization.jsonObject(with: Data(contentsOf: URL(fileURLWithPath: CommandLine.arguments[1]))) as! [String: [[Double]]]
let out = URL(fileURLWithPath: CommandLine.arguments[2])
try! FileManager.default.createDirectory(at: out, withIntermediateDirectories: true)
func colour(_ r: Double, _ g: Double, _ b: Double, _ a: Double = 1) -> CGColor { CGColor(srgbRed: r / 255, green: g / 255, blue: b / 255, alpha: a) }
func draw(_ px: Int) -> Data {
  let c = CGContext(data: nil, width: px, height: px, bitsPerComponent: 8, bytesPerRow: 0, space: CGColorSpace(name: CGColorSpace.sRGB)!, bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue)!
  let k = Double(px) / 1024
  c.scaleBy(x: k, y: k)
  // Apple's own grid: a rounded square of 824 in a field of 1024.
  let box = CGRect(x: 100, y: 100, width: 824, height: 824)
  c.addPath(CGPath(roundedRect: box, cornerWidth: 186, cornerHeight: 186, transform: nil))
  c.clip()
  c.setFillColor(colour(39, 71, 184))
  c.fill(box)
  if px >= 64 {
    let gap = px >= 256 ? 32.0 : 64.0
    for y in stride(from: 100 + gap / 2, to: 924, by: gap) {
      for x in stride(from: 100 + gap / 2, to: 924, by: gap) {
        let far = hypot(x - 800, y - 830) / 560, light = max(0, 1 - far)
        let r = gap * (0.09 + 0.25 * light * light)
        c.setFillColor(colour(71 + 71 * light, 102 + 64 * light, 210 + 32 * light))
        c.fillEllipse(in: CGRect(x: x - r, y: y - r, width: 2 * r, height: 2 * r))
      }
    }
  }
  let dots = marks[px >= 64 ? "big" : "small"]!
  let left = dots.map { $0[0] - $0[2] }.min()!, right = dots.map { $0[0] + $0[2] }.max()!, top = dots.map { $0[1] - $0[2] }.min()!, low = dots.map { $0[1] + $0[2] }.max()!
  let s = (px >= 64 ? 560.0 : 680.0) / max(right - left, low - top)
  c.setFillColor(colour(255, 194, 60))
  for d in dots {
    let x = 512 + (d[0] - (left + right) / 2) * s, y = 512 - (d[1] - (top + low) / 2) * s, r = d[2] * s
    c.fillEllipse(in: CGRect(x: x - r, y: y - r, width: 2 * r, height: 2 * r))
  }
  return NSBitmapImageRep(cgImage: c.makeImage()!).representation(using: .png, properties: [:])!
}
for size in [16, 32, 128, 256, 512] {
  try! draw(size).write(to: out.appendingPathComponent("icon_\(size)x\(size).png"))
  try! draw(size * 2).write(to: out.appendingPathComponent("icon_\(size)x\(size)@2x.png"))
}
