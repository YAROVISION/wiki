import Foundation
import Vision
import CoreGraphics
import ImageIO

guard CommandLine.arguments.count > 1 else {
    fputs("Usage: ocr_worker <image_path>\n", stderr)
    exit(1)
}

let path = CommandLine.arguments[1]
let url = URL(fileURLWithPath: path)

guard let source = CGImageSourceCreateWithURL(url as CFURL, nil),
      let cgImage = CGImageSourceCreateImageAtIndex(source, 0, nil) else {
    fputs("Failed to load image: \(path)\n", stderr)
    exit(1)
}

let request = VNRecognizeTextRequest()
request.recognitionLevel = .accurate
request.recognitionLanguages = ["uk-UA"]
request.usesLanguageCorrection = true

let handler = VNImageRequestHandler(cgImage: cgImage, options: [:])
do {
    try handler.perform([request])
    guard let results = request.results else {
        print("[]")
        exit(0)
    }
    
    var items: [[String: Any]] = []
    for obs in results {
        if let str = obs.topCandidates(1).first?.string {
            let b = obs.boundingBox
            let item: [String: Any] = [
                "text": str,
                "x": b.origin.x,
                "y": b.origin.y,
                "w": b.size.width,
                "h": b.size.height
            ]
            items.append(item)
        }
    }
    
    if let data = try? JSONSerialization.data(withJSONObject: items, options: []),
       let jsonString = String(data: data, encoding: .utf8) {
        print(jsonString)
    }
} catch {
    fputs("Error: \(error)\n", stderr)
    exit(1)
}
