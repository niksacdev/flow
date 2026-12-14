// Draw Flow's two strokes from public/logo.svg with a transparent macOS icon margin.
import AppKit

let folder = URL(fileURLWithPath: CommandLine.arguments[1], isDirectory: true)
for points in [16, 32, 128, 256, 512] {
    for scale in [1, 2] {
        let size = points * scale
        let bitmap = NSBitmapImageRep(bitmapDataPlanes: nil, pixelsWide: size, pixelsHigh: size,
            bitsPerSample: 8, samplesPerPixel: 4, hasAlpha: true, isPlanar: false,
            colorSpaceName: .deviceRGB, bytesPerRow: 0, bitsPerPixel: 0)!
        let canvas = NSGraphicsContext(bitmapImageRep: bitmap)!.cgContext
        let side = CGFloat(size)
        canvas.clear(CGRect(x: 0, y: 0, width: side, height: side))
        canvas.translateBy(x: side / 2, y: side / 2)
        canvas.scaleBy(x: side / 48, y: -side / 48)
        canvas.addPath(CGPath(roundedRect: CGRect(x: -20, y: -20, width: 40, height: 40),
            cornerWidth: 9, cornerHeight: 9, transform: nil))
        canvas.clip()
        let colors = [CGColor(red: 0.26, green: 0.21, blue: 0.39, alpha: 1),
                      CGColor(red: 0.09, green: 0.07, blue: 0.16, alpha: 1)]
        let gradient = CGGradient(colorsSpace: CGColorSpaceCreateDeviceRGB(),
            colors: colors as CFArray, locations: nil)!
        canvas.drawLinearGradient(gradient, start: CGPoint(x: -20, y: -20),
            end: CGPoint(x: 20, y: 20), options: [])
        canvas.rotate(by: -14 * .pi / 180)
        canvas.setLineWidth(4.7)
        canvas.setLineCap(.round)
        canvas.setStrokeColor(CGColor(red: 0.83, green: 0.78, blue: 1, alpha: 1))
        for y in [CGFloat(-3), CGFloat(8)] {
            canvas.move(to: CGPoint(x: -12, y: y))
            canvas.addQuadCurve(to: CGPoint(x: 0, y: y - 3), control: CGPoint(x: -6, y: y - 9))
            canvas.addQuadCurve(to: CGPoint(x: 12, y: y - 5), control: CGPoint(x: 6, y: y + 3))
        }
        canvas.strokePath()
        let suffix = scale == 2 ? "@2x" : ""
        let file = folder.appendingPathComponent("icon_\(points)x\(points)\(suffix).png")
        try bitmap.representation(using: .png, properties: [:])!.write(to: file)
    }
}
