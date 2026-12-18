# Printer setup and acceptance tests

## Before buying

Ask the dealer for an **80 mm thermal receipt printer with Ethernet or Wi-Fi, raw TCP port 9100, ESC/POS GS v 0 raster graphics and a documented printable dot width**. The app offers 576 or 512 dots for 80 mm, or 384 for 58 mm. Choose the actual dot width from the self-test sheet. Request an automatic cutter if desired. For paper and lid checks, ask specifically about bidirectional DLE EOT 1 and 2 over TCP. Do not rely on a Bluetooth label alone for both phones.

Take the two phones to the dealer and test the exact unit. Compare the paper to [this Gujarati raster example](previews/raster.png). The example is decoded from the app's print data. It is not a photo of a physical print.

## Recommended shared setup

1. Connect the printer to the same trusted LAN as the shop server. A wired Ethernet printer can still serve phones using Wi-Fi. Reserve its IP address in the router. Check the printer self-test for its IP, port, paper and command mode.
2. On the Mac running the server, sign in as owner through the loopback address. In **Printer → Shop server · LAN**, enter the printer's private IPv4 address and save. This route is designed for one shared printer on one shop server. The server must be able to reach the printer. A remote cloud server cannot reach a private shop address by default.
3. If configured through the server environment instead, set PRINTER_IP and optionally PRINTER_STATUS=true, then restart. Environment settings take precedence over the owner screen. Only enable status checks on a compatible model. The server checks paper, cover and offline state before sending the receipt. A missing or invalid reply stops the job. See [Epson's DLE EOT reference](https://download4.epson.biz/sec_pubs/pos/reference_en/escpos/dle_eot.html).
4. On each device choose **Shop server · LAN**, select the width and leave the cutter off until verified. Use **Check connection**, then **Print test receipt**. On a Gujarati device use પ્રિન્ટર → દુકાનનું સર્વર → કનેક્શન તપાસો → પરીક્ષણ પ્રિન્ટ કરો. A test does not record a sale. The connection opens fresh for each job. Device settings are stored separately.
5. For multiple cashiers, route every phone through that single server. Concurrent jobs receive a busy notice. Check the prior job and retry manually. No background replay runs.

## Other routes

- **System print / PDF** opens the browser or native print sheet. Select an available printer and matching page size. Confirm margins and turn off browser headers and footers. Printer lists, paper sizes and physical job completion depend on the installed print service. A canceled dialog can still produce a reprint prompt.
- **Direct Wi-Fi / LAN** in the Android and iPhone projects sends raster data from the phone to the printer. Allow local network access. Put the phone on the same LAN. This route can work with a hosted shop server. It does not perform the shop bridge's paper and cover checks or coordinate separate phones.
- **Paired Bluetooth** in the Android project uses Classic SPP. First pair in Android settings, allow Nearby Devices, choose the bonded printer and test. BLE-only devices and proprietary printer protocols need their own adapter. For iPhone use network printing or a compatible system print service. See [Android Bluetooth connection guide](https://developer.android.com/develop/connectivity/bluetooth/connect-bluetooth-devices) and [Apple print controller](https://developer.apple.com/documentation/uikit/uiprintinteractioncontroller).

## Verify the actual machine

- Print a short and long item list, loose quantities, Gujarati conjuncts, rupee symbols and a long payer name. Verify the right edge and totals, line spacing, paper feed, density and cutter. Repeat on both phones.
- Print with the printer off. Turn it on and explicitly retry the same bill. Repeat after restarting the router. Inspect the bill register for a single entry.
- With optional server status checks enabled, open the lid and remove the paper in separate tests. Confirm a specific warning and no receipt bytes until the fault is corrected.
- Interrupt a long test receipt after transmission begins. Inspect the paper and queued jobs before authorizing another copy. Socket acceptance alone cannot prove paper output. If an incomplete bitmap leaves the printer waiting for more bytes, follow the printer manual to clear the buffer before a test.
- Submit two jobs close together from different devices and check that receipts stay separate. Confirm saved receipts still open after a device restart. Print attempts and duplicate warnings are local to that device. Coordinate reprints across devices.
- If a status check fails on a printer without DLE EOT support, verify the model first. Enable only documented functions. Recheck settings after a reset or device change.
