import UIKit
import PhotosUI

/// Picks a photo (no photo-library permission needed with PHPicker), downscales it and stores it in
/// Documents so the web UI can load it as /files/<name>. Logos stay PNG (transparency), slides JPEG.
@MainActor
final class ImageImporter: NSObject, PHPickerViewControllerDelegate {
    enum Kind: String { case logo, slide, background }

    private let filesDirectory: URL
    private var pending: (kind: Kind, completion: (String?) -> Void)?

    init(filesDirectory: URL) {
        self.filesDirectory = filesDirectory
    }

    func pick(_ kind: Kind, from host: UIViewController, completion: @escaping (String?) -> Void) {
        pending = (kind, completion)
        var config = PHPickerConfiguration()
        config.filter = .images
        config.selectionLimit = 1
        let picker = PHPickerViewController(configuration: config)
        picker.delegate = self
        host.present(picker, animated: true)
    }

    nonisolated func picker(_ picker: PHPickerViewController, didFinishPicking results: [PHPickerResult]) {
        Task { @MainActor in
            picker.dismiss(animated: true)
            guard let pending = self.pending else { return }
            self.pending = nil
            guard let provider = results.first?.itemProvider, provider.canLoadObject(ofClass: UIImage.self) else {
                pending.completion(nil); return
            }
            provider.loadObject(ofClass: UIImage.self) { object, _ in
                let image = object as? UIImage
                Task { @MainActor in
                    guard let image, let name = self.store(image, kind: pending.kind) else { pending.completion(nil); return }
                    pending.completion("/files/\(name)")
                }
            }
        }
    }

    /// Returns the stored file name. Max side 800 px for logos, 1920 px for slides.
    func store(_ image: UIImage, kind: Kind) -> String? {
        let maxSide: CGFloat = kind == .logo ? 800 : 1920
        let scaled = Self.downscale(image, maxSide: maxSide)
        let name: String
        switch kind {
        case .logo: name = "logo-\(Int(Date().timeIntervalSince1970)).png"
        case .background: name = "bg-\(Int(Date().timeIntervalSince1970)).jpg"
        case .slide: name = "slide-\(UUID().uuidString.lowercased()).jpg"
        }
        let data = kind == .logo ? scaled.pngData() : scaled.jpegData(compressionQuality: 0.88)
        guard let data else { return nil }
        do {
            try data.write(to: filesDirectory.appendingPathComponent(name), options: .atomic)
            return name
        } catch {
            return nil
        }
    }

    static func downscale(_ image: UIImage, maxSide: CGFloat) -> UIImage {
        let size = image.size
        let longest = max(size.width, size.height)
        guard longest > maxSide, longest > 0 else { return image }
        let scale = maxSide / longest
        let target = CGSize(width: floor(size.width * scale), height: floor(size.height * scale))
        let format = UIGraphicsImageRendererFormat.default()
        format.scale = 1
        return UIGraphicsImageRenderer(size: target, format: format).image { _ in image.draw(in: CGRect(origin: .zero, size: target)) }
    }

    func delete(name: String) {
        let clean = (name as NSString).lastPathComponent
        guard MediaFiles.isMedia(clean) else { return }   // never the donation log or other files
        try? FileManager.default.removeItem(at: filesDirectory.appendingPathComponent(clean))
    }
}
