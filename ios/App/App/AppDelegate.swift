import UIKit
import WebKit
import Capacitor

@UIApplicationMain
class AppDelegate: UIResponder, UIApplicationDelegate {

    var window: UIWindow?

    func application(_ application: UIApplication, didFinishLaunchingWithOptions launchOptions: [UIApplication.LaunchOptionsKey: Any]?) -> Bool {
        // Override point for customization after application launch.
        return true
    }

    func application(_ application: UIApplication, configurationForConnecting connectingSceneSession: UISceneSession, options: UIScene.ConnectionOptions) -> UISceneConfiguration {
        return UISceneConfiguration(name: "Default Configuration", sessionRole: connectingSceneSession.role)
    }

    func applicationWillResignActive(_ application: UIApplication) {
        // Sent when the application is about to move from active to inactive state. This can occur for certain types of temporary interruptions (such as an incoming phone call or SMS message) or when the user quits the application and it begins the transition to the background state.
        // Use this method to pause ongoing tasks, disable timers, and invalidate graphics rendering callbacks. Games should use this method to pause the game.
    }

    func applicationDidEnterBackground(_ application: UIApplication) {
        // Use this method to release shared resources, save user data, invalidate timers, and store enough application state information to restore your application to its current state in case it is terminated later.
        // If your application supports background execution, this method is called instead of applicationWillTerminate: when the user quits.
    }

    func applicationWillEnterForeground(_ application: UIApplication) {
        // Called as part of the transition from the background to the active state; here you can undo many of the changes made on entering the background.
    }

    func applicationDidBecomeActive(_ application: UIApplication) {
        // Restart any tasks that were paused (or not yet started) while the application was inactive. If the application was previously in the background, optionally refresh the user interface.
    }

    func applicationWillTerminate(_ application: UIApplication) {
        // Called when the application is about to terminate. Save data if appropriate. See also applicationDidEnterBackground:.
    }

    func application(_ app: UIApplication, open url: URL, options: [UIApplication.OpenURLOptionsKey: Any] = [:]) -> Bool {
        // Called when the app was launched with a url. Feel free to add additional processing here,
        // but if you want the App API to support tracking app url opens, make sure to keep this call
        return ApplicationDelegateProxy.shared.application(app, open: url, options: options)
    }

    func application(_ application: UIApplication, continue userActivity: NSUserActivity, restorationHandler: @escaping ([UIUserActivityRestoring]?) -> Void) -> Bool {
        // Called when the app was launched with an activity, including Universal Links.
        // Feel free to add additional processing here, but if you want the App API to support
        // tracking app url opens, make sure to keep this call
        return ApplicationDelegateProxy.shared.application(application, continue: userActivity, restorationHandler: restorationHandler)
    }

}

import Network

class PrinterController: CAPBridgeViewController {
    override func capacitorDidLoad() {
        bridge?.registerPluginInstance(ThermalPlugin())
    }
}

@objc(ThermalPlugin)
public final class ThermalPlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "ThermalPlugin"
    public let jsName = "Thermal"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "send", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "system", returnType: CAPPluginReturnPromise)
    ]
    private let queue = DispatchQueue(label: "com.krunalsales.receipts")
    private var busy = false

    @objc func system(_ call: CAPPluginCall) {
        DispatchQueue.main.async {
            guard let view = self.bridge?.webView, UIPrintInteractionController.isPrintingAvailable else {
                call.resolve(["status":"FAILED"]); return
            }
            let sheet = UIPrintInteractionController.shared
            let info = UIPrintInfo(dictionary:nil)
            info.jobName = "Krunal Sales"
            info.outputType = .grayscale
            sheet.printInfo = info
            sheet.printFormatter = view.viewPrintFormatter()
            let presented = sheet.present(from: CGRect(x:view.bounds.midX,y:view.bounds.midY,width:1,height:1), in:view, animated:true) { _,_,error in
                call.resolve(["status":error == nil ? "DIALOG":"UNCERTAIN"])
            }
            if !presented { call.resolve(["status":"FAILED"]) }
        }
    }

    @objc func send(_ call: CAPPluginCall) {
        let host = call.getString("host") ?? ""
        let parts = host.split(separator:".").compactMap { UInt8($0) }
        guard parts.count == 4, parts.map({String($0)}).joined(separator:".") == host,
              parts[0] == 10 || (parts[0] == 192 && parts[1] == 168) || (parts[0] == 172 && (16...31).contains(parts[1])) else {
            call.resolve(["status":"UNREACHABLE"]);return
        }
        let raw = call.getString("data")
        let data = raw.flatMap { Data(base64Encoded:$0) }
        if raw != nil && !(10...1200000).contains(data?.count ?? 0) {
            call.resolve(["status":"SIZE"]);return
        }
        queue.async {
            guard !self.busy else { call.resolve(["status":"BUSY"]);return }
            self.busy = true
            let conn = NWConnection(host:NWEndpoint.Host(host),port:9100,using:.tcp)
            var started = false
            var done = false
            func finish(_ state: String) {
                guard !done else {return}
                done = true
                conn.stateUpdateHandler = nil
                conn.cancel()
                self.busy = false
                call.resolve(["status":state])
            }
            self.queue.asyncAfter(deadline:.now()+20) {finish(started ? "UNCERTAIN":"UNREACHABLE")}
            conn.stateUpdateHandler = { state in
                guard !done else {return}
                switch state {
                case .ready:
                    guard !started else {return}
                    guard let bytes = data else {finish("CONNECTED");return}
                    started = true
                    conn.send(content:bytes,contentContext:.finalMessage,isComplete:true,completion:.contentProcessed { error in
                        if error != nil {finish("UNCERTAIN");return}
                        self.queue.asyncAfter(deadline:.now()+0.3) {finish("SENT")}
                    })
                case .failed, .cancelled: finish(started ? "UNCERTAIN":"UNREACHABLE")
                default: break
                }
            }
            conn.start(queue:self.queue)
        }
    }
}
