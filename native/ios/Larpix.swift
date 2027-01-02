import SwiftUI
import WebKit

@main struct Larpix: App {
    var body: some Scene {
        WindowGroup {
            ChatView().preferredColorScheme(.dark)
        }
    }
}

struct ChatView: UIViewRepresentable {
    func makeCoordinator() -> Delegate { Delegate() }
    func makeUIView(context: Context) -> WKWebView {
        let view = WKWebView(frame: .zero)
        view.isOpaque = false
        view.backgroundColor = .black
        view.scrollView.contentInsetAdjustmentBehavior = .never
        view.navigationDelegate = context.coordinator
        view.uiDelegate = context.coordinator
        view.allowsBackForwardNavigationGestures = true
        view.load(URLRequest(url: URL(string:"https://larpixbot.vercel.app/mobile")!))
        return view
    }
    func updateUIView(_ view: WKWebView, context: Context) {}

    final class Delegate: NSObject, WKNavigationDelegate, WKUIDelegate {
        func webView(_ webView: WKWebView, decidePolicyFor action: WKNavigationAction,
                     decisionHandler: @escaping (WKNavigationActionPolicy) -> Void) {
            guard let url = action.request.url else { decisionHandler(.cancel); return }
            if url.scheme == "https", url.host == "larpixbot.vercel.app", url.path != "/api/mobile/bot",
               action.targetFrame != nil {
                decisionHandler(.allow)
            } else {
                decisionHandler(.cancel)
                if ["https","tg"].contains(url.scheme ?? "") { UIApplication.shared.open(url) }
            }
        }
        func webView(_ view: WKWebView, didFailProvisionalNavigation navigation: WKNavigation!, withError error: Error) {
            guard (error as NSError).code != NSURLErrorCancelled else { return }
            let alert = UIAlertController(title:"Нет соединения",message:"Проверь доступ к интернету.",preferredStyle:.alert)
            alert.addAction(UIAlertAction(title:"Повторить",style:.default){ _ in
                view.load(URLRequest(url: URL(string:"https://larpixbot.vercel.app/mobile")!))
            })
            view.window?.rootViewController?.present(alert,animated:true)
        }
        func webView(_ view: WKWebView, runJavaScriptConfirmPanelWithMessage message: String,
                     initiatedByFrame frame: WKFrameInfo, completionHandler: @escaping (Bool) -> Void) {
            guard let root = view.window?.rootViewController else { completionHandler(false); return }
            let alert = UIAlertController(title:"Larpix",message:message,preferredStyle:.alert)
            alert.addAction(UIAlertAction(title:"Отмена",style:.cancel){ _ in completionHandler(false) })
            alert.addAction(UIAlertAction(title:"OK",style:.default){ _ in completionHandler(true) })
            root.present(alert,animated:true)
        }
    }
}
