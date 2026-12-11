import UIKit
import MobileVLCKit
import Shared

final class VlcPlayerViewController: UIViewController {
    private let player = VLCMediaPlayer()
    private let media: VLCMedia
    private let overlay = UIView()
    private let slider = UISlider()
    private let timeLabel = UILabel()
    private let playButton = UIButton(type: .system)
    private let closeButton = UIButton(type: .system)
    private var timer: Timer?
    private var controlsVisible = true

    init(url: String, userAgent: String?, referrer: String?) {
        guard let parsed = URL(string: url) else {
            fatalError("URL non valido")
        }
        media = VLCMedia(url: parsed)
        super.init(nibName: nil, bundle: nil)
        var options: [String: Any] = [
            ":network-caching": 2500,
            ":clock-jitter": 0,
            ":clock-synchro": 0
        ]
        if let ua = userAgent, !ua.isEmpty { options[":http-user-agent"] = ua }
        if let ref = referrer, !ref.isEmpty { options[":http-referrer"] = ref }
        media.addOptions(options)
        player.media = media
    }

    required init?(coder: NSCoder) {
        fatalError("init(coder:) non supportato")
    }

    override func viewDidLoad() {
        super.viewDidLoad()
        view.backgroundColor = .black
        player.drawable = view
        setupControls()
        player.play()
        timer = Timer.scheduledTimer(withTimeInterval: 0.5, repeats: true) { [weak self] _ in
            self?.update()
        }
    }

    override func viewDidLayoutSubviews() {
        super.viewDidLayoutSubviews()
        player.drawable = view
        layoutControls()
    }

    override var supportedInterfaceOrientations: UIInterfaceOrientationMask { .landscape }
    override var preferredInterfaceOrientationForPresentation: UIInterfaceOrientation { .landscapeRight }
    override var prefersStatusBarHidden: Bool { true }

    private func setupControls() {
        overlay.backgroundColor = .clear
        view.addSubview(overlay)

        closeButton.setTitle("✕", for: .normal)
        closeButton.setTitleColor(.white, for: .normal)
        closeButton.titleLabel?.font = .boldSystemFont(ofSize: 22)
        closeButton.addTarget(self, action: #selector(close), for: .touchUpInside)
        overlay.addSubview(closeButton)

        playButton.setTitle("❚❚", for: .normal)
        playButton.setTitleColor(.white, for: .normal)
        playButton.titleLabel?.font = .boldSystemFont(ofSize: 26)
        playButton.addTarget(self, action: #selector(togglePlay), for: .touchUpInside)
        overlay.addSubview(playButton)

        slider.minimumValue = 0
        slider.maximumValue = 1
        slider.addTarget(self, action: #selector(seek), for: .valueChanged)
        overlay.addSubview(slider)

        timeLabel.textColor = .white
        timeLabel.font = .monospacedDigitSystemFont(ofSize: 12, weight: .medium)
        overlay.addSubview(timeLabel)

        let tap = UITapGestureRecognizer(target: self, action: #selector(toggleControls))
        view.addGestureRecognizer(tap)
    }

    private func layoutControls() {
        let width = view.bounds.width
        let height = view.bounds.height
        overlay.frame = view.bounds
        closeButton.frame = CGRect(x: 16, y: 16, width: 44, height: 44)
        playButton.frame = CGRect(x: width / 2 - 30, y: height / 2 - 30, width: 60, height: 60)
        slider.frame = CGRect(x: 24, y: height - 50, width: width - 130, height: 30)
        timeLabel.frame = CGRect(x: width - 100, y: height - 50, width: 80, height: 30)
    }

    private func update() {
        guard player.isPlaying else {
            playButton.setTitle("▶", for: .normal)
            return
        }
        playButton.setTitle("❚❚", for: .normal)
        slider.value = player.position
        let current = Int((player.time?.intValue ?? 0) / 1000)
        let total = Int((player.length?.intValue ?? 0) / 1000)
        timeLabel.text = "\(format(current)) / \(format(total))"
    }

    private func format(_ seconds: Int) -> String {
        let minutes = max(0, seconds) / 60
        let secs = max(0, seconds) % 60
        return String(format: "%d:%02d", minutes, secs)
    }

    @objc private func togglePlay() {
        if player.isPlaying { player.pause() } else { player.play() }
    }

    @objc private func seek() {
        player.position = slider.value
    }

    @objc private func toggleControls() {
        controlsVisible.toggle()
        overlay.isHidden = !controlsVisible
    }

    @objc private func close() {
        player.stop()
        timer?.invalidate()
        IosVlcBridge.shared.onClosed?()
        dismiss(animated: true)
    }

    deinit {
        timer?.invalidate()
        player.stop()
    }
}

final class VlcPresenter {
    static let shared = VlcPresenter()
    private weak var presented: VlcPlayerViewController?

    func present(url: String, userAgent: String?, referrer: String?) {
        DispatchQueue.main.async {
            guard let root = UIApplication.shared.connectedScenes
                .compactMap({ ($0 as? UIWindowScene)?.keyWindow })
                .first?.rootViewController else { return }
            var top = root
            while let presented = top.presentedViewController {
                top = presented
            }
            let controller = VlcPlayerViewController(url: url, userAgent: userAgent, referrer: referrer)
            controller.modalPresentationStyle = .fullScreen
            self.presented = controller
            top.present(controller, animated: true)
        }
    }

    func dismiss() {
        DispatchQueue.main.async {
            self.presented?.dismiss(animated: true)
        }
    }
}
