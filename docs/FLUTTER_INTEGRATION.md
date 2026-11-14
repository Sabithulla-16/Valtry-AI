# Flutter Integration Guide for Valtry WhatsApp AI

This guide explains how to connect and control Valtry WhatsApp AI using a Flutter application across Android, iOS, Windows, macOS, and Linux.

---

## 1. Prerequisites & Dependencies

In your Flutter `pubspec.yaml`, add the recommended packages:

```yaml
dependencies:
  flutter:
    sdk: flutter
  http: ^1.2.0
  socket_io_client: ^3.0.1
  flutter_secure_storage: ^9.0.0
  qr_flutter: ^4.1.0
  provider: ^6.1.1 # or riverpod / bloc
```

---

## 2. Base Configuration & Storage

Store the backend URL and authentication tokens securely:

```dart
import 'package:flutter_secure_storage/flutter_secure_storage.dart';

class AuthService {
  static const storage = FlutterSecureStorage();
  static String baseUrl = 'http://192.168.1.100:3000/api/v1';

  static Future<void> saveTokens(String access, String refresh) async {
    await storage.write(key: 'access_token', value: access);
    await storage.write(key: 'refresh_token', value: refresh);
  }

  static Future<String?> getAccessToken() => storage.read(key: 'access_token');
  static Future<String?> getRefreshToken() => storage.read(key: 'refresh_token');
  static Future<void> clearTokens() => storage.deleteAll();
}
```

---

## 3. Administrator Setup & Login

### First-Time Setup
If `/api/v1/auth/setup-status` returns `isSetupComplete: false`, display the setup screen asking for:
- Username
- Password
- One-time setup secret (found in console logs or `data/admin-setup-secret.txt`)

```dart
final response = await http.post(
  Uri.parse('${AuthService.baseUrl}/auth/setup'),
  headers: {'Content-Type': 'application/json'},
  body: jsonEncode({
    'username': username,
    'password': password,
    'setupSecret': setupSecret,
  }),
);
```

### Login & Storing Bearer Tokens
```dart
final response = await http.post(
  Uri.parse('${AuthService.baseUrl}/auth/login'),
  headers: {'Content-Type': 'application/json'},
  body: jsonEncode({
    'username': username,
    'password': password,
  }),
);

if (response.statusCode == 200) {
  final data = jsonDecode(response.body)['data'];
  await AuthService.saveTokens(data['accessToken'], data['refreshToken']);
}
```

### Refresh Token Handling
When any REST request returns HTTP `401 Unauthorized`, call `/auth/refresh`:
```dart
Future<bool> refreshToken() async {
  final refresh = await AuthService.getRefreshToken();
  if (refresh == null) return false;

  final response = await http.post(
    Uri.parse('${AuthService.baseUrl}/auth/refresh'),
    headers: {'Content-Type': 'application/json'},
    body: jsonEncode({'refreshToken': refresh}),
  );

  if (response.statusCode == 200) {
    final data = jsonDecode(response.body)['data'];
    await AuthService.saveTokens(data['accessToken'], data['refreshToken']);
    return true;
  }

  await AuthService.clearTokens();
  return false;
}
```

---

## 4. Realtime Socket.IO Connection

Connect to the Socket.IO server with the Bearer token in the handshake auth object:

```dart
import 'package:socket_io_client/socket_io_client.dart' as IO;

class SocketService {
  late IO.Socket socket;

  void connect(String token) {
    socket = IO.io('http://192.168.1.100:3000', <String, dynamic>{
      'transports': ['websocket'],
      'autoConnect': false,
      'auth': {'token': token},
    });

    socket.connect();

    socket.onConnect((_) {
      print('Connected to Valtry backend');
      // Subscribe to topics
      socket.emit('dashboard.subscribe');
      socket.emit('whatsapp.subscribe');
      socket.emit('contacts.subscribe');
    });

    socket.onConnectError((err) {
      print('Socket connection error: $err');
    });
  }

  void disconnect() {
    socket.disconnect();
  }
}
```

---

## 5. WhatsApp Pairing & QR Code Display

Listen for `whatsapp.qr` and render using `qr_flutter`:

```dart
socket.on('whatsapp.qr', (payload) {
  final qrData = payload['data']['qr'];
  final expiresAt = payload['data']['expiresAt'];
  // Update state with qrData
});
```

In your widget:
```dart
QrImageView(
  data: qrString,
  version: QrVersions.auto,
  size: 260.0,
);
```

Initiate connection:
```dart
await http.post(
  Uri.parse('${AuthService.baseUrl}/whatsapp/connect'),
  headers: {'Authorization': 'Bearer $token'},
);
```

---

## 6. Real-Time Contact Approval Flow

When an unknown sender messages the bot, the backend emits `contact.detected` and `contact.pending`.

Listen for pending contacts in Flutter:
```dart
socket.on('contact.pending', (payload) {
  final contact = payload['data'];
  // Display in Pending Requests tab
  // contact['pushName'], contact['phoneNumberMasked'], contact['contactId']
});
```

Approve or reject from Flutter:
```dart
Future<void> approveContact(String contactId) async {
  final token = await AuthService.getAccessToken();
  await http.post(
    Uri.parse('${AuthService.baseUrl}/contacts/$contactId/approve'),
    headers: {'Authorization': 'Bearer $token'},
  );
}

Future<void> rejectContact(String contactId) async {
  final token = await AuthService.getAccessToken();
  await http.post(
    Uri.parse('${AuthService.baseUrl}/contacts/$contactId/reject'),
    headers: {'Authorization': 'Bearer $token'},
  );
}
```

---

## 7. Dynamic AI Configuration Updates

Update system prompts or primary models at runtime without restarting the server:

```dart
Future<void> updateAiModel(String primaryModel, String systemPrompt) async {
  final token = await AuthService.getAccessToken();
  final response = await http.put(
    Uri.parse('${AuthService.baseUrl}/config/ai'),
    headers: {
      'Authorization': 'Bearer $token',
      'Content-Type': 'application/json',
    },
    body: jsonEncode({
      'textPrimaryModel': primaryModel,
      'systemPrompt': systemPrompt,
    }),
  );
}
```
